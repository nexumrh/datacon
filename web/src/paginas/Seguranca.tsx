import { useState } from 'react';
import { multiFactor, TotpMultiFactorGenerator, TotpSecret, updatePassword, EmailAuthProvider, reauthenticateWithCredential } from 'firebase/auth';
import QRCode from 'qrcode';
import { auth, msgAuth } from '../fb';
import { useSessao } from '../sessao';
import { Aviso, Campo, Topo, BotaoAcao, useToast } from '../ui';

/** Minha conta: verificação em duas etapas (aplicativo autenticador) e troca de senha. */
export default function Seguranca({ obrigatorio }: { obrigatorio?: boolean }) {
  const s = useSessao(), toast = useToast();
  const [segredo, setSegredo] = useState<TotpSecret | null>(null); const [qr, setQr] = useState(''); const [codigo, setCodigo] = useState('');
  const [atual, setAtual] = useState(''); const [nova, setNova] = useState(''); const [erro, setErro] = useState('');
  const fatores = s.user ? multiFactor(s.user).enrolledFactors : [];

  async function iniciar() {
    setErro('');
    try {
      const sessao = await multiFactor(auth.currentUser!).getSession();
      const sg = await TotpMultiFactorGenerator.generateSecret(sessao);
      setSegredo(sg); setQr(await QRCode.toDataURL(sg.generateQrCodeUrl(auth.currentUser!.email || 'DATACON', 'DATACON'), { margin: 1, width: 220 }));
    } catch (e: any) { setErro(e?.code === 'auth/operation-not-allowed' ? 'A verificação em duas etapas ainda não foi ligada no Firebase (Identity Platform > MFA > TOTP).' : msgAuth(e)); }
  }
  async function confirmar() {
    await multiFactor(auth.currentUser!).enroll(TotpMultiFactorGenerator.assertionForEnrollment(segredo!, codigo), 'Aplicativo autenticador');
    toast('Verificação em duas etapas ativada. Entre de novo para continuar.');
    setTimeout(() => s.sair(), 1500);
  }
  async function trocarSenha() {
    if (nova.length < 8 || !/[A-Za-z]/.test(nova) || !/\d/.test(nova)) throw new Error('A nova senha precisa ter ao menos 8 caracteres, com letras e números.');
    const u = auth.currentUser!;
    await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email!, atual)).catch((e) => { throw new Error(msgAuth(e)); });
    await updatePassword(u, nova); setAtual(''); setNova(''); toast('Senha alterada.');
  }
  return <div className="col">
    <Topo titulo="Minha conta e segurança" sub={s.user?.email?.endsWith('@cpf.datacon.app') ? 'Acesso por CPF' : s.user?.email || ''} />
    {obrigatorio && <Aviso tipo="alerta">A administração da plataforma só funciona com a verificação em duas etapas. Cadastre o aplicativo autenticador e entre de novo.</Aviso>}
    <div className="card col">
      <h2>Verificação em duas etapas</h2>
      {fatores.length ? <Aviso tipo="ok">Ativada com {fatores.map((f) => f.displayName || 'autenticador').join(', ')}.</Aviso> : !segredo ? <>
        <p className="mut" style={{ margin: 0 }}>Além da senha, o login pede um código do aplicativo autenticador do seu celular (Google Authenticator, Microsoft Authenticator ou outro).</p>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <div><button className="btn" onClick={iniciar}>Ativar agora</button></div>
      </> : <>
        <p style={{ margin: 0 }}>1. No aplicativo autenticador, leia este QR Code (ou digite a chave).</p>
        <div className="linha"><img src={qr} alt="QR Code do autenticador" width={180} height={180} /><span className="mono" style={{ wordBreak: 'break-all', maxWidth: 260 }}>{segredo.secretKey}</span></div>
        <Campo rotulo="2. Digite o código de 6 números que aparece no aplicativo"><input className="inp" inputMode="numeric" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} style={{ maxWidth: 180 }} /></Campo>
        <div><BotaoAcao acao={confirmar} desabilitado={codigo.length !== 6}>Confirmar</BotaoAcao></div>
      </>}
    </div>
    <div className="card col">
      <h2>Trocar senha</h2>
      <div className="grade g2">
        <Campo rotulo="Senha atual"><input className="inp" type="password" value={atual} onChange={(e) => setAtual(e.target.value)} /></Campo>
        <Campo rotulo="Nova senha" dica="Ao menos 8 caracteres, com letras e números."><input className="inp" type="password" value={nova} onChange={(e) => setNova(e.target.value)} /></Campo>
      </div>
      <div><BotaoAcao acao={trocarSenha} desabilitado={!atual || !nova}>Salvar nova senha</BotaoAcao></div>
    </div>
  </div>;
}
