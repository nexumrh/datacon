import { useEffect, useState } from 'react';
import { updatePassword, EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import QRCode from 'qrcode';
import { auth, msgAuth, api } from '../fb';
import { useSessao } from '../sessao';
import { Aviso, Campo, Topo, BotaoAcao, useToast, codigoEmpresa } from '../ui';

/** Minha conta: verificação em duas etapas (aplicativo autenticador, conferida pelo servidor DATACON) e troca de senha. */
export default function Seguranca({ obrigatorio }: { obrigatorio?: boolean }) {
  const s = useSessao(), toast = useToast();
  const [status, setStatus] = useState<{ ativo: boolean } | null>(null);
  const [segredo, setSegredo] = useState(''); const [qr, setQr] = useState(''); const [codigo, setCodigo] = useState(''); const [codDesl, setCodDesl] = useState('');
  const [atual, setAtual] = useState(''); const [nova, setNova] = useState(''); const [erro, setErro] = useState('');
  useEffect(() => { api<{ ativo: boolean }>('status2fa').then(setStatus).catch((e) => setErro(e.message)); }, []);
  const [mat, setMat] = useState('');
  useEffect(() => { if (!obrigatorio && (s.plat || s.tid)) api<{ matricula: string }>('minhaMatricula', { tid: s.tid }).then((r) => setMat(r.matricula)).catch(() => null); }, [s.tid, s.plat]);

  async function iniciar() {
    setErro('');
    try { const r = await api<{ segredo: string; url: string }>('iniciar2fa'); setSegredo(r.segredo); setQr(await QRCode.toDataURL(r.url, { margin: 1, width: 220 })); }
    catch (e: any) { setErro(e.message); }
  }
  async function confirmar() {
    await api('confirmar2fa', { codigo });
    await auth.currentUser!.getIdToken(true);
    setStatus({ ativo: true }); setSegredo(''); setCodigo('');
    toast('Verificação em duas etapas ativada. Nos próximos logins o código será pedido.');
  }
  async function desligar() {
    await api('desativar2fa', { codigo: codDesl });
    await auth.currentUser!.getIdToken(true);
    setStatus({ ativo: false }); setCodDesl(''); toast('Verificação em duas etapas desligada.');
  }
  async function trocarSenha() {
    if (!/^\d{6}$/.test(nova)) throw new Error('A nova senha precisa ter 6 números.');
    const u = auth.currentUser!;
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email!, atual)).catch((e) => { throw new Error(msgAuth(e)); });
    await updatePassword(u, nova); setAtual(''); setNova(''); toast('Senha alterada.');
  }
  return <div className="col">
    {mat && <div className="card linha entre" style={{ maxWidth: 720 }}><div><span className="peq mut">Sua matrícula</span><div className="mono" style={{ fontSize: 24, fontWeight: 800 }}>{mat}</div><span className="peq mut">Para entrar, digite só os números ({mat.replace(/^M/, '')}) no lugar do CPF ou do e-mail, com a sua senha.</span></div></div>}
    <Topo titulo="Minha conta e segurança" sub={s.user?.email?.endsWith('@cpf.datacon.app') ? 'Acesso por CPF' : s.user?.email || ''} />
    {s.empresa && <div className="card linha entre" style={{ flexWrap: 'wrap' }}><div className="col" style={{ gap: 2 }}><span className="peq mut">Empresa</span><b>{s.empresa.nome}</b></div><div className="col" style={{ gap: 2, textAlign: 'right' }}><span className="peq mut">Código da empresa</span><b className="mono" style={{ fontSize: 20, letterSpacing: 2 }}>{codigoEmpresa(s.tid, s.empresa.codigo)}</b></div></div>}
    {obrigatorio && <Aviso tipo="alerta">A administração da plataforma só funciona com a verificação em duas etapas. Cadastre o aplicativo autenticador para continuar.</Aviso>}
    <div className="card col">
      <h2>Verificação em duas etapas</h2>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {!status ? <p className="mut" style={{ margin: 0 }}>Carregando…</p> : status.ativo ? <>
        <Aviso tipo="ok">Ativada com o aplicativo autenticador.</Aviso>
        {!s.plat && <div className="linha">
          <input className="inp" inputMode="numeric" maxLength={6} placeholder="Código atual" value={codDesl} onChange={(e) => setCodDesl(e.target.value.replace(/\D/g, ''))} style={{ maxWidth: 160 }} aria-label="Código para desligar" />
          <BotaoAcao classe="btn sec" acao={desligar} desabilitado={codDesl.length !== 6}>Desligar</BotaoAcao>
        </div>}
      </> : !segredo ? <>
        <p className="mut" style={{ margin: 0 }}>Além da senha, o login pede um código do aplicativo autenticador do seu celular (Google Authenticator, Microsoft Authenticator ou outro).</p>
        <div><button className="btn" onClick={iniciar}>Ativar agora</button></div>
      </> : <>
        <p style={{ margin: 0 }}>1. No aplicativo autenticador, leia este QR Code (ou digite a chave).</p>
        <div className="linha"><img src={qr} alt="QR Code do autenticador" width={180} height={180} /><span className="mono" style={{ wordBreak: 'break-all', maxWidth: 260 }}>{segredo}</span></div>
        <Campo rotulo="2. Digite o código de 6 números que aparece no aplicativo"><input className="inp" inputMode="numeric" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} style={{ maxWidth: 180 }} /></Campo>
        <div><BotaoAcao acao={confirmar} desabilitado={codigo.length !== 6}>Confirmar</BotaoAcao></div>
      </>}
    </div>
    <div className="card col">
      <h2>Trocar senha</h2>
      <div className="grade g2">
        <Campo rotulo="Senha atual"><input className="inp" type="password" value={atual} onChange={(e) => setAtual(e.target.value)} /></Campo>
        <Campo rotulo="Nova senha" dica="6 números."><input className="inp" type="password" inputMode="numeric" maxLength={6} value={nova} onChange={(e) => setNova(e.target.value.replace(/\D/g, '').slice(0, 6))} /></Campo>
      </div>
      <div><BotaoAcao acao={trocarSenha} desabilitado={!atual || !nova}>Salvar nova senha</BotaoAcao></div>
    </div>
  </div>;
}
