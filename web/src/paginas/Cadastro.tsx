import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { createUserWithEmailAndPassword, sendEmailVerification, signInWithEmailAndPassword, reload } from 'firebase/auth';
import { collection, onSnapshot, query, where, orderBy, limit } from 'firebase/firestore';
import { auth, db, api, msgAuth } from '../fb';
import { cnpjValido, cpfValido, UFS } from '@nucleo/valida';
import { RAMOS, ramoDe } from '@nucleo/ramos';
import { useSessao } from '../sessao';
import { Aviso, Campo, Marca, mascaraCnpj, mascaraCpf, mascaraTel, fmtData, SeloStatus, codigoEmpresa } from '../ui';

/** Item 5: a empresa solicita acesso; o cadastro fica pendente até a análise da plataforma. */
export default function Cadastro() {
  const s = useSessao();
  const [email, setEmail] = useState(''); const [senha, setSenha] = useState(''); const [erro, setErro] = useState(''); const [ok, setOk] = useState(''); const [ocupado, setOcupado] = useState(false); const [mat, setMat] = useState('');
  const [f, setF] = useState({ razaoSocial: '', nomeFantasia: '', cnpj: '', cidade: '', uf: 'PR', qtdLojas: '1', planoDesejado: new URLSearchParams(location.search).get('plano') || '', ramo: new URLSearchParams(location.search).get('ramo') ? ramoDe(new URLSearchParams(location.search).get('ramo')) : '', responsavelNome: '', responsavelCpf: '', responsavelTelefone: '', aceiteTermos: false });
  const [sol, setSol] = useState<any[] | null>(null);
  const u = s.user;

  // conta da plataforma (proprietário/suporte) aberta neste navegador: sai, para a empresa usar o e-mail dela
  useEffect(() => { if (!s.carregando && s.plat) auth.signOut().catch(() => null); }, [s.carregando, s.plat]);
  useEffect(() => {
    if (!u) return;
    return onSnapshot(query(collection(db, 'plataforma', 'registro', 'solicitacoes'), where('solicitanteUid', '==', u.uid), orderBy('criadoEm', 'desc'), limit(5)), (q) => setSol(q.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setSol([]));
  }, [u]);

  async function criarConta(e: React.FormEvent) {
    e.preventDefault(); setErro(''); setOcupado(true);
    try {
      if (!/^\d{6}$/.test(senha)) throw new Error('A senha precisa ter 6 números.');
      try { await createUserWithEmailAndPassword(auth, email.trim(), senha); }
      catch (er: any) { if (er?.code === 'auth/email-already-in-use') await signInWithEmailAndPassword(auth, email.trim(), senha); else throw er; }
      if (!auth.currentUser!.emailVerified) await sendEmailVerification(auth.currentUser!);
    } catch (er: any) { setErro(er?.code ? msgAuth(er) : er.message); } finally { setOcupado(false); }
  }
  async function conferirEmail() { await reload(auth.currentUser!); await auth.currentUser!.getIdToken(true); setOk(auth.currentUser!.emailVerified ? '' : 'Ainda não confirmado. Abra o link enviado ao seu e-mail.'); s.recarregar(); }

  async function enviar(e: React.FormEvent) {
    e.preventDefault(); setErro('');
    if (!cnpjValido(f.cnpj)) return setErro('CNPJ inválido.');
    if (!cpfValido(f.responsavelCpf)) return setErro('CPF do responsável inválido.');
    if (!f.ramo) return setErro('Escolha o ramo da empresa.');
    setOcupado(true);
    try { const r: any = await api('solicitarCadastroEmpresa', { ...f, qtdLojas: Number(f.qtdLojas) }); if (r?.matricula) setMat(r.matricula); await s.recarregar(); }
    catch (er: any) { setErro(er.message); } finally { setOcupado(false); }
  }
  const up = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });

  const pend = sol?.find((x) => x.status === 'PENDENTE'), aprov = sol?.find((x) => x.status === 'APROVADA');
  return <div className="acesso"><div className="card col" style={{ maxWidth: u?.emailVerified && !pend && !aprov ? 720 : 440 }}>
    <Marca sub="Cadastro de empresa" />
    {u && !s.plat && <div className="linha entre peq" style={{ gap: 8, flexWrap: 'wrap' }}><span className="mut">Conectado como <b>{u.email}</b></span><button type="button" className="btn sec sm" onClick={() => auth.signOut()}>Usar outro e-mail</button></div>}
    {!u && <form className="col" onSubmit={criarConta}>
      <p className="mut" style={{ margin: 0 }}>Crie o acesso do administrador da empresa. Depois da aprovação, é com este e-mail que você entra.</p>
      <Campo rotulo="E-mail do administrador"><input className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Campo>
      <Campo rotulo="Senha" dica="6 números."><input className="inp" type="password" inputMode="numeric" maxLength={6} value={senha} onChange={(e) => setSenha(e.target.value.replace(/\D/g, '').slice(0, 6))} required /></Campo>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <button className="btn larg" disabled={ocupado}>Continuar</button>
      <Link to="/entrar" className="peq">Já tenho acesso</Link>
    </form>}
    {u && !u.emailVerified && <div className="col">
      <Aviso>Enviamos um link de confirmação para <b>{u.email}</b>. Abra o link e depois toque em "Já confirmei".</Aviso>
      {ok && <Aviso tipo="alerta">{ok}</Aviso>}
      <button className="btn" onClick={conferirEmail}>Já confirmei</button>
      <button className="btn sec" onClick={() => sendEmailVerification(u).then(() => setOk('Link reenviado.'))}>Reenviar o link</button>
      <button className="btn sec" onClick={s.sair}>Sair</button>
    </div>}
    {u?.emailVerified && sol === null && <p className="mut">Carregando…</p>}
    {u?.emailVerified && (pend || aprov) && <div className="col">
      {sol!.map((x) => <div key={x.id} className="linha entre"><div><b>{x.nomeFantasia || x.razaoSocial}</b><div className="peq mut">Enviada em {fmtData(x.criadoEm)}</div></div><SeloStatus s={x.status} /></div>)}
      {pend && <Aviso>A sua solicitação está em análise pela plataforma DATACON. Você receberá a liberação neste mesmo acesso.</Aviso>}
      {aprov && <><Aviso tipo="ok">Empresa aprovada. Código da empresa: {codigoEmpresa(aprov.tenantId, aprov.codigo)}.{mat ? <> Sua matrícula: <b className="mono">{mat}</b> (para entrar, digite só os números {mat.slice(1)}). Também enviamos por e-mail.</> : ''}</Aviso><Link className="btn" to="/empresas">Entrar na empresa</Link></>}
      <button className="btn sec" onClick={s.sair}>Sair</button>
    </div>}
    {u?.emailVerified && sol && !pend && !aprov && <form className="col" onSubmit={enviar}>
      {sol.filter((x) => x.status === 'REPROVADA').map((x) => <Aviso key={x.id} tipo="erro">Solicitação anterior reprovada: {x.motivo}</Aviso>)}
      <h2>Ramo do negócio</h2>
      <p className="mut peq" style={{ margin: 0 }}>O sistema se ajusta ao ramo: telas, nomes, cadastro de produtos e regras de venda. Dá para trocar depois em Configurações.</p>
      <div className="grade g3" role="radiogroup" aria-label="Ramo do negócio">
        {(Object.keys(RAMOS) as (keyof typeof RAMOS)[]).map((k) => <button type="button" key={k} role="radio" aria-checked={f.ramo === k} className={'btn ' + (f.ramo === k ? '' : 'sec')} style={{ justifyContent: 'flex-start', textAlign: 'left' }} onClick={() => setF({ ...f, ramo: k })}>{RAMOS[k].nome}</button>)}
      </div>
      <h2 style={{ marginTop: 8 }}>Dados da empresa</h2>
      <div className="grade g2">
        <Campo rotulo="Razão social"><input className="inp" value={f.razaoSocial} onChange={up('razaoSocial')} required /></Campo>
        <Campo rotulo="Nome fantasia"><input className="inp" value={f.nomeFantasia} onChange={up('nomeFantasia')} /></Campo>
        <Campo rotulo="CNPJ"><input className="inp" inputMode="numeric" value={f.cnpj} onChange={(e) => setF({ ...f, cnpj: mascaraCnpj(e.target.value) })} required /></Campo>
        <Campo rotulo="Quantidade de lojas"><input className="inp" type="number" min={1} value={f.qtdLojas} onChange={up('qtdLojas')} /></Campo>
        <Campo rotulo="Cidade"><input className="inp" value={f.cidade} onChange={up('cidade')} required /></Campo>
        <Campo rotulo="UF"><select className="inp" value={f.uf} onChange={up('uf')}>{UFS.map((x) => <option key={x}>{x}</option>)}</select></Campo>
      </div>
      <h2 style={{ marginTop: 8 }}>Responsável (administrador da empresa)</h2>
      <div className="grade g2">
        <Campo rotulo="Nome completo"><input className="inp" value={f.responsavelNome} onChange={up('responsavelNome')} required /></Campo>
        <Campo rotulo="CPF"><input className="inp" inputMode="numeric" value={f.responsavelCpf} onChange={(e) => setF({ ...f, responsavelCpf: mascaraCpf(e.target.value) })} required /></Campo>
        <Campo rotulo="Telefone (WhatsApp)"><input className="inp" inputMode="tel" value={f.responsavelTelefone} onChange={(e) => setF({ ...f, responsavelTelefone: mascaraTel(e.target.value) })} required /></Campo>
        <Campo rotulo="E-mail de acesso"><input className="inp" value={u.email || ''} disabled /></Campo>
      </div>
      <label className="linha peq" style={{ alignItems: 'flex-start' }}><input type="checkbox" checked={f.aceiteTermos} onChange={up('aceiteTermos')} style={{ marginTop: 3 }} /><span>Li e aceito os termos de uso e a política de privacidade do DATACON. A plataforma vê somente os dados de identificação da empresa, a situação cadastral e a assinatura; os dados comerciais e financeiros são exclusivos da empresa.</span></label>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="linha fim"><button type="button" className="btn sec" onClick={s.sair}>Sair</button><button className="btn" disabled={ocupado || !f.aceiteTermos}>{ocupado ? 'Enviando…' : 'Enviar solicitação'}</button></div>
    </form>}
  </div></div>;
}
