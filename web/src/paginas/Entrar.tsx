import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { signInWithEmailAndPassword, sendPasswordResetEmail, signInWithCustomToken } from 'firebase/auth';
import { User, Lock, Eye, EyeOff, IdCard, ChevronDown, ArrowRight, ShieldCheck, Handshake, ChartNoAxesColumnIncreasing, Calculator, KeyRound } from 'lucide-react';
import { auth, msgAuth, configurado, api, CHAVE_WEB } from '../fb';
import { useSessao } from '../sessao';
import { emailDoCpf } from '@nucleo/valida';
import { tipoDeLogin } from '@nucleo/login';
import { mascaraCpf, mascaraCnpj } from '../ui';
import { PORTAL, NOME_PORTAL } from '../portal';
import fundoPadrao from '../assets/entrada-fundo.jpg';
import fundoSuporte from '../assets/entrada-suporte.jpg';
const fundo = PORTAL === 'suporte' ? fundoSuporte : fundoPadrao;
// portais da plataforma (Admin Master e Suporte) entram com e-mail, sem credencial de loja
const SO_EMAIL = PORTAL === 'suporte' || PORTAL === 'master';
import logo from '../assets/entrada-logo.png';

type Loja = { tenantId: string; empresa: string; lojaId: string; nome: string; codigo: string; todas: boolean };
/** Loja de trabalho escolhida na entrada (credencial). Fica no aparelho e vira a loja padrão das telas (useLojas). */
export const CHAVE_LOJA = (tid: string) => `datacon.loja.${tid}`;
const CHAVE_CAIXA = 'datacon.caixa.loja';
const lerCaixa = (): Loja | null => { try { return JSON.parse(localStorage.getItem(CHAVE_CAIXA) || 'null'); } catch { return null; } };
const nomeLoja = (l: Loja, varias: boolean) => (l.codigo ? `${l.codigo} · ` : '') + l.nome + (varias ? ` — ${l.empresa}` : '');

/**
 * Tela de entrada: um campo só para o login e a senha. Administrador: CNPJ da empresa (ou e-mail, CPF, matrícula).
 * Gerente, vendedor e caixa: CPF ou matrícula. O perfil vem do cadastro da pessoa.
 * A loja de trabalho só é perguntada depois da senha, e só quando a pessoa tem mais de uma loja.
 * Portal do caixa (caixa=true): a loja vem primeiro e fica lembrada no aparelho do caixa.
 */
/** Máscara do campo de login: até 8 números é matrícula, 11 é CPF, 14 é CNPJ. */
const mascaraLogin = (v: string) => { const d = v.replace(/\D/g, ''); return d.length <= 8 ? d : d.length <= 11 ? mascaraCpf(d) : mascaraCnpj(d); };
/** Erros do Firebase que querem dizer "não achei com esse e-mail técnico": tenta de novo pelo servidor. */
const naoAchou = (e: any) => ['auth/invalid-credential', 'auth/user-not-found', 'auth/wrong-password', 'auth/invalid-login-credentials'].includes(String(e?.code || ''));
export default function Entrar({ sub = 'Acesso ao sistema', semCadastro = false, caixa = false }: { sub?: string; semCadastro?: boolean; caixa?: boolean } = {}) {
  const nav = useNavigate(), s = useSessao();
  const [login, setLogin] = useState(''), [senha, setSenha] = useState(''), [ver, setVer] = useState(false);
  const [etapa, setEtapa] = useState<'senha' | 'codigo' | 'loja'>('senha'), [codigo, setCodigo] = useState('');
  const [lojas, setLojas] = useState<Loja[]>([]), [escolha, setEscolha] = useState('');
  const [erro, setErro] = useState(''), [info, setInfo] = useState(''), [ocupado, setOcupado] = useState(false);
  const lembrada = caixa ? lerCaixa() : null;
  const email = login.includes('@');
  const varias = new Set(lojas.map((l) => l.tenantId)).size > 1;
  useEffect(() => { document.title = caixa ? 'DATACON CAIXA' : PORTAL ? `DATACON ${NOME_PORTAL}` : 'DATACON'; }, [caixa]);

  async function entrarNaLoja(l: Loja | null) {
    const t = await auth.currentUser!.getIdTokenResult();
    if (l) {
      if (t.claims.tid !== l.tenantId) await api('selecionarEmpresa', { tenantId: l.tenantId });
      try { localStorage.setItem(CHAVE_LOJA(l.tenantId), l.lojaId); if (caixa) localStorage.setItem(CHAVE_CAIXA, JSON.stringify(l)); } catch { /* navegador sem armazenamento */ }
      await auth.currentUser!.getIdToken(true); await s.recarregar();
      let gestor = false; try { gestor = sessionStorage.getItem('dc.gestor') === '1'; } catch { /* sem armazenamento */ }
      nav(gestor ? '/gestor' : '/app', { replace: true });
    } else nav('/empresas', { replace: true });
  }
  /** Senha (e código) conferidos: carrega as lojas da pessoa para a credencial. */
  async function aposLogin() {
    const t = await auth.currentUser!.getIdTokenResult();
    if (t.claims.exige2fa && Number(t.claims.mfa) !== Number(t.claims.auth_time) && !(Array.isArray(t.claims.mfas) && (t.claims.mfas as number[]).map(Number).includes(Number(t.claims.auth_time)))) { setEtapa('codigo'); return; }
    if (t.claims.plat) { nav('/plataforma', { replace: true }); return; }
    const r = await api<{ lojas: Loja[] }>('minhasLojas');
    if (!r.lojas.length) return entrarNaLoja(null); // empresa aguardando aprovação, sem lojas etc.: a tela de empresas explica
    const lem = caixa && lembrada && r.lojas.find((l) => l.tenantId === lembrada.tenantId && l.lojaId === lembrada.lojaId);
    if (lem) return entrarNaLoja(lem);
    if (r.lojas.length === 1) return entrarNaLoja(r.lojas[0]);
    setLojas(r.lojas); setEscolha(''); setEtapa('loja');
    setInfo(caixa ? 'Escolha a loja deste caixa. Ela fica guardada neste aparelho.' : 'Escolha a credencial: a loja em que você vai trabalhar.');
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault(); setErro(''); setInfo(''); setOcupado(true);
    try {
      if (etapa === 'senha') {
        const t = tipoDeLogin(login);
        const peloServidor = async () => { const r = await api<{ token: string }>('entrarComMatricula', { login: t.valor, matricula: t.valor, senha, chaveWeb: CHAVE_WEB, portal: PORTAL }); await signInWithCustomToken(auth, r.token); };
        if (t.tipo === 'INVALIDO') throw new Error(SO_EMAIL ? 'Entre com o seu e-mail ou a sua matrícula.' : /^\d{11}$/.test(login.replace(/\D/g, '')) ? 'CPF inválido. Confira os números.' : /^\d{14}$/.test(login.replace(/\D/g, '')) ? 'CNPJ inválido. Confira os números.' : 'Digite o CNPJ da empresa, o CPF, a matrícula ou o e-mail.');
        if (SO_EMAIL && (t.tipo === 'CPF' || t.tipo === 'CNPJ')) throw new Error('Entre com o seu e-mail ou a sua matrícula.');
        if (t.tipo === 'EMAIL') { try { await signInWithEmailAndPassword(auth, t.valor, senha); } catch (er) { throw new Error(msgAuth(er)); } }
        else if (t.tipo === 'CPF') {
          // quem entra por CPF (equipe) tem a conta no e-mail técnico do CPF; o administrador é achado pelo servidor
          try { await signInWithEmailAndPassword(auth, emailDoCpf(t.valor), senha); } catch (er) { if (!naoAchou(er)) throw new Error(msgAuth(er)); await peloServidor(); }
        } else await peloServidor();
        await aposLogin();
      } else if (etapa === 'codigo') {
        await api('verificar2fa', { codigo }); await auth.currentUser!.getIdToken(true); setCodigo(''); await aposLogin();
      } else {
        const l = lojas.find((x) => `${x.tenantId}/${x.lojaId}` === escolha);
        if (!l) throw new Error(caixa ? 'Escolha a loja deste caixa.' : 'Escolha a credencial (loja).');
        await entrarNaLoja(l);
      }
    } catch (er: any) { setErro(er.message || 'Não foi possível entrar.'); } finally { setOcupado(false); }
  }
  async function esqueci() {
    setErro(''); setInfo('');
    const t = tipoDeLogin(login);
    if (SO_EMAIL && t.tipo !== 'EMAIL') return setInfo('Digite o seu e-mail e toque de novo em "Esqueci a senha".');
    if (t.tipo === 'INVALIDO') return setInfo('Administrador da empresa: digite o CNPJ da empresa (ou o seu e-mail) e toque de novo em "Esqueci a senha". O link de nova senha chega no seu e-mail.\nGerente, vendedor e caixa: digite o seu CPF ou a sua matrícula e toque de novo em "Esqueci a senha". O administrador da sua empresa é avisado e gera o seu link de nova senha no sistema.');
    if (t.tipo === 'EMAIL') { try { await sendPasswordResetEmail(auth, t.valor); setInfo('Se o e-mail tiver conta, enviamos um link para criar uma nova senha.'); } catch (er) { setErro(msgAuth(er)); } return; }
    setOcupado(true);
    try {
      await api('pedirNovaSenha', { login: t.valor });
      setInfo(t.tipo === 'CNPJ' ? 'Pronto. Se o CNPJ tiver cadastro, o link de nova senha foi para o e-mail do administrador da empresa.' : 'Pronto. Administrador: o link de nova senha vai para o seu e-mail.\nGerente, vendedor e caixa: o administrador da sua empresa foi avisado e gera o seu link de nova senha no sistema.');
    } catch (er: any) { setErro(er.message || 'Não foi possível pedir a nova senha.'); } finally { setOcupado(false); }
  }
  async function voltar() { await auth.signOut().catch(() => null); setEtapa('senha'); setLojas([]); setSenha(''); setErro(''); setInfo(''); }

  const travado = etapa !== 'senha';
  const campoLoja = <label className={`en-campo${etapa === 'loja' ? ' en-ativo' : ''}`}>
    {caixa ? <Calculator size={22} /> : <IdCard size={22} />}
    <select value={etapa === 'loja' ? escolha : ''} onChange={(e) => setEscolha(e.target.value)} disabled={etapa !== 'loja'} aria-label={caixa ? 'Loja do caixa' : 'Credencial'} required={etapa === 'loja'}>
      <option value="">{etapa === 'loja' ? (caixa ? 'Escolha a loja' : 'Escolha a credencial') : caixa ? (lembrada ? nomeLoja(lembrada, false) : 'Caixa — nome da loja') : 'Credencial'}</option>
      {lojas.map((l) => <option key={l.tenantId + l.lojaId} value={`${l.tenantId}/${l.lojaId}`}>{nomeLoja(l, varias)}</option>)}
    </select>
    <ChevronDown size={20} className="en-seta" />
  </label>;

  return <div className="en">
    <div className="en-palco">
      <div className={'en-arte' + (PORTAL === 'suporte' ? ' sup' : '')} style={{ backgroundImage: `url(${fundo})` }} role="img" aria-label={PORTAL === 'suporte' ? 'DATACON Suporte — sempre ao seu lado para oferecer o melhor suporte' : 'DATACON — soluções que impulsionam seu negócio'} />
      <form className="en-painel" onSubmit={enviar}>
        <img src={logo} alt="DATACON" className="en-logo" />
        {caixa ? <div className="en-sub">{sub}</div> : PORTAL ? <div className="en-sub">{NOME_PORTAL}</div> : null}
        {!configurado && <div className="en-msg erro">Ambiente sem configuração do Firebase.</div>}
        {caixa && campoLoja}
        {etapa !== 'codigo' ? <>
          <label className="en-campo"><User size={22} />
            <input value={login} onChange={(e) => { const v = e.target.value; setLogin(v.includes('@') || /[a-ln-z]/i.test(v) ? v.trim() : /^m/i.test(v.trim()) ? 'M' + v.replace(/\D/g, '').slice(0, 8) : mascaraLogin(v)); }} placeholder={SO_EMAIL ? 'E-mail ou matrícula' : caixa ? 'CPF ou matrícula' : PORTAL === 'admin' ? 'CNPJ da empresa, CPF ou matrícula' : 'CPF, matrícula ou CNPJ'} autoComplete="username" inputMode={email ? 'email' : 'text'} disabled={travado} required aria-label="Login: CNPJ da empresa, CPF, matrícula ou e-mail" />
          </label>
          <label className="en-campo"><Lock size={22} />
            <input type={ver ? 'text' : 'password'} value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Senha" autoComplete="current-password" disabled={travado} required aria-label="Senha" />
            <button type="button" className="en-olho" onClick={() => setVer(!ver)} aria-label={ver ? 'Esconder senha' : 'Mostrar senha'}>{ver ? <Eye size={22} /> : <EyeOff size={22} />}</button>
          </label>
        </> : <label className="en-campo en-ativo"><KeyRound size={22} />
          <input value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Código do autenticador (6 números)" inputMode="numeric" autoComplete="one-time-code" autoFocus required aria-label="Código do aplicativo autenticador" />
        </label>}
        {!caixa && !SO_EMAIL && etapa === 'loja' && campoLoja}
        {erro && <div className="en-msg erro" role="alert">{erro}</div>}
        {info && <div className="en-msg" style={{ whiteSpace: 'pre-line' }}>{info}</div>}
        <button className="en-entrar" disabled={ocupado}>{ocupado ? 'ENTRANDO…' : 'ENTRAR'} {!ocupado && <ArrowRight size={22} />}</button>
        <div className="en-links">
          {travado ? <button type="button" onClick={voltar}>Entrar com outra conta</button> : <button type="button" onClick={esqueci}>Esqueci a senha</button>}
          {!semCadastro && (!PORTAL || PORTAL === 'admin') && !travado && <Link to="/cadastro">Cadastrar minha empresa</Link>}
        </div>
        <div className="en-seguro"><span /><ShieldCheck size={20} /> Acesso seguro<span /></div>
      </form>
    </div>
    <div className="en-faixa">
      <div><ShieldCheck size={30} /> Segurança em cada acesso</div>
      <div><Handshake size={30} /> Parceria que gera resultados</div>
      <div><ChartNoAxesColumnIncreasing size={30} /> Tecnologia a serviço do seu negócio</div>
    </div>
  </div>;
}
