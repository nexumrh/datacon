import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { signInWithEmailAndPassword, getMultiFactorResolver, MultiFactorResolver, TotpMultiFactorGenerator, sendPasswordResetEmail } from 'firebase/auth';
import { auth, msgAuth, configurado } from '../fb';
import { emailDoCpf, cpfValido } from '@nucleo/valida';
import { Aviso, Campo, Marca, mascaraCpf } from '../ui';

/** sub e semCadastro: usados pelo portal separado do caixa (repositório datacon-caixa). */
export default function Entrar({ sub = 'Acesso ao sistema', semCadastro = false }: { sub?: string; semCadastro?: boolean } = {}) {
  const nav = useNavigate();
  const [modo, setModo] = useState<'cpf' | 'email'>('cpf');
  const [login, setLogin] = useState(''); const [senha, setSenha] = useState('');
  const [codigo, setCodigo] = useState(''); const [resolver, setResolver] = useState<MultiFactorResolver | null>(null);
  const [erro, setErro] = useState(''); const [info, setInfo] = useState(''); const [ocupado, setOcupado] = useState(false);

  const depois = async () => { const t = await auth.currentUser!.getIdTokenResult(); nav(t.claims.plat ? '/plataforma' : '/empresas', { replace: true }); };

  async function entrar(e: React.FormEvent) {
    e.preventDefault(); setErro(''); setInfo('');
    if (modo === 'cpf' && !cpfValido(login)) return setErro('CPF inválido.');
    setOcupado(true);
    try { await signInWithEmailAndPassword(auth, modo === 'cpf' ? emailDoCpf(login) : login.trim(), senha); await depois(); }
    catch (er: any) {
      if (er?.code === 'auth/multi-factor-auth-required') setResolver(getMultiFactorResolver(auth, er));
      else setErro(msgAuth(er));
    } finally { setOcupado(false); }
  }
  async function verificar(e: React.FormEvent) {
    e.preventDefault(); setErro(''); setOcupado(true);
    try {
      const dica = resolver!.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID);
      if (!dica) throw new Error('Nenhum aplicativo autenticador cadastrado nesta conta.');
      await resolver!.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(dica.uid, codigo.replace(/\D/g, '')));
      await depois();
    } catch (er: any) { setErro(msgAuth(er)); } finally { setOcupado(false); }
  }
  async function esqueci() {
    setErro(''); setInfo('');
    if (modo === 'cpf') return setInfo('Para quem entra com CPF: peça ao administrador da empresa ou ao seu gerente um link de nova senha (Gerentes e vendedores > Nova senha).');
    if (!login.includes('@')) return setErro('Digite o seu e-mail para receber o link.');
    try { await sendPasswordResetEmail(auth, login.trim()); setInfo('Se o e-mail tiver conta, enviamos um link para criar uma nova senha.'); } catch (er) { setErro(msgAuth(er)); }
  }

  return <div className="acesso"><div className="card col">
    <Marca sub={sub} />
    {!configurado && <Aviso tipo="erro">Ambiente sem configuração do Firebase. Preencha o arquivo .env deste ambiente.</Aviso>}
    {!resolver ? <form className="col" onSubmit={entrar}>
      <div className="abas" role="tablist">
        <button type="button" className={modo === 'cpf' ? 'on' : ''} onClick={() => { setModo('cpf'); setLogin(''); }}>Gerente e vendedor</button>
        <button type="button" className={modo === 'email' ? 'on' : ''} onClick={() => { setModo('email'); setLogin(''); }}>Administrador</button>
      </div>
      {modo === 'cpf'
        ? <Campo rotulo="CPF"><input className="inp" inputMode="numeric" autoComplete="username" value={login} onChange={(e) => setLogin(mascaraCpf(e.target.value))} placeholder="000.000.000-00" required /></Campo>
        : <Campo rotulo="E-mail"><input className="inp" type="email" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} required /></Campo>}
      <Campo rotulo="Senha"><input className="inp" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required /></Campo>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}{info && <Aviso>{info}</Aviso>}
      <button className="btn larg" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
      <div className="linha entre peq"><button type="button" className="x" style={{ color: 'var(--pri)' }} onClick={esqueci}>Esqueci a senha</button>{!semCadastro && <Link to="/cadastro">Cadastrar minha empresa</Link>}</div>
    </form> : <form className="col" onSubmit={verificar}>
      <h2>Verificação em duas etapas</h2>
      <p className="mut" style={{ margin: 0 }}>Digite o código de 6 números do seu aplicativo autenticador.</p>
      <input className="inp" inputMode="numeric" autoFocus autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} />
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <button className="btn larg" disabled={ocupado || codigo.length !== 6}>{ocupado ? 'Verificando…' : 'Confirmar'}</button>
      <button type="button" className="btn sec larg" onClick={() => { setResolver(null); setCodigo(''); }}>Voltar</button>
    </form>}
  </div></div>;
}
