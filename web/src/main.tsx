import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import './estilo.css';
import { ProvedorSessao, useSessao } from './sessao';
import { ProvedorToast } from './ui';
import Entrar from './paginas/Entrar';
import Codigo from './paginas/Codigo';
import PrimeiroAcesso, { primeiroAcessoAberto } from './paginas/PrimeiroAcesso';
import Cadastro from './paginas/Cadastro';
import Ativar from './paginas/Ativar';
import TrocarEmail from './paginas/TrocarEmail';
import Empresas from './paginas/Empresas';
import Painel from './plataforma/Painel';
import CentralSuporte from './plataforma/central';
import AppEmpresa from './empresa/App';
import Gestor from './gestor';
import Autenticador from './paginas/Autenticador';
import { iniciarContingencia } from './contingencia';
import { PortalCerto, PORTAL, EntrarTesteAuto } from './portal';
import { GuardaBloqueio } from './bloqueio';
import { doc } from 'firebase/firestore';
import { db } from './fb';
import { useDoc } from './dados';

iniciarContingencia();
// DATACON Gestor (app de celular do administrador e do gerente): manifesto próprio e, depois do login, volta para o app
if (location.pathname.includes('/gestor')) {
  try { sessionStorage.setItem('dc.gestor', '1'); } catch { /* sem armazenamento */ }
  const m = document.querySelector('link[rel="manifest"]'); if (m) m.setAttribute('href', `${import.meta.env.BASE_URL}manifest-gestor.webmanifest`);
  document.title = 'DATACON Gestor';
}
const modoGestor = () => { try { return sessionStorage.getItem('dc.gestor') === '1'; } catch { return false; } };
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => { navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => null); });

function Exige({ children, quem }: { children: JSX.Element; quem: 'logado' | 'plataforma' | 'empresa' }) {
  const s = useSessao();
  if (s.carregando) return <div className="acesso"><div className="card"><p className="mut">Carregando…</p></div></div>;
  if (!s.user) return <Navigate to="/entrar" replace />;
  if (s.precisaCodigo) return <Codigo />;
  const portalEmpresa = !!PORTAL && !['master', 'suporte'].includes(PORTAL);
  // Admin Master num portal de empresa (Administrador, Gerente, Vendedor, Caixa): vai para a empresa de teste, nunca para o Admin Master
  if (quem === 'plataforma' && s.plat && portalEmpresa) return <Navigate to="/app" replace />;
  if (quem === 'plataforma' && !s.plat) return <Navigate to="/empresas" replace />;
  if (quem === 'empresa' && s.plat && !s.tid) return portalEmpresa ? <EntrarTesteAuto /> : <Navigate to="/plataforma" replace />;
  if (quem === 'empresa' && !s.tid) return <Navigate to="/empresas" replace />;
  // dono que contratou pelo site: completa o primeiro acesso (senha nova, endereço, lojas e equipe) antes de usar
  if (quem === 'empresa' && !s.plat && s.membro?.papel === 'ADMIN' && ((s.membro as any).primeiroAcesso === true || primeiroAcessoAberto())) return <PrimeiroAcesso />;
  if (quem === 'empresa') return <GuardaBloqueio>{children}</GuardaBloqueio>;
  return children;
}
function Raiz() {
  const s = useSessao();
  if (s.carregando) return null;
  const empresaTeste = s.plat && PORTAL && !['master', 'suporte'].includes(PORTAL);
  if (s.user && s.tid && !s.plat && modoGestor()) return <Navigate to="/gestor" replace />;
  return <Navigate to={!s.user ? '/entrar' : empresaTeste ? '/app' : s.plat ? '/plataforma' : s.tid ? '/app' : '/empresas'} replace />;
}

/** Manutenção ligada pelo dono no Nexum Pay (statusSistema/manutencao): bloqueia os portais das empresas e o caixa; Admin Master e suporte continuam. */
function Manutencao({ children }: { children: JSX.Element }) {
  const ref = React.useMemo(() => doc(db, 'statusSistema', 'manutencao'), []), m: any = useDoc(ref, [ref]);
  if (!m?.ativo || PORTAL === 'master' || PORTAL === 'suporte') return children;
  return <div className="acesso"><div className="card" style={{ maxWidth: 460, textAlign: 'center', padding: 32 }}>
    <div style={{ width: 64, height: 64, borderRadius: 18, background: '#FEF3C7', color: '#B45309', display: 'grid', placeItems: 'center', margin: '0 auto 14px', fontSize: 30 }}><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" /></svg></div>
    <h2 style={{ margin: '0 0 8px' }}>DATACON em manutenção</h2><p className="mut">{m.mensagem || 'Estamos melhorando o sistema. Volte em instantes.'}</p>
    {m.previsao && <p><b>Previsão de volta: {m.previsao}</b></p>}<button className="bt" onClick={() => location.reload()}>Tentar de novo</button></div></div>;
}

ReactDOM.createRoot(document.getElementById('raiz')!).render(
  <React.StrictMode><Manutencao><ProvedorToast><ProvedorSessao><BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined}><Routes>
    <Route path="/" element={<Raiz />} />
    <Route path="/entrar" element={<Entrar />} />
    {(!PORTAL || PORTAL === 'admin') && <Route path="/cadastro" element={<Cadastro />} />}
    <Route path="/ativar" element={<Ativar />} />
    <Route path="/trocar-email" element={<TrocarEmail />} />
    <Route path="/autenticador" element={<Autenticador />} />
    <Route path="/empresas" element={<Exige quem="logado"><Empresas /></Exige>} />
    <Route path="/plataforma/*" element={<Exige quem="plataforma"><PortalCerto>{PORTAL === 'suporte' ? <CentralSuporte /> : <Painel />}</PortalCerto></Exige>} />
    <Route path="/app/*" element={<Exige quem="empresa"><PortalCerto><AppEmpresa /></PortalCerto></Exige>} />
    {(!PORTAL || PORTAL === 'admin' || PORTAL === 'gerente') && <Route path="/gestor/*" element={<Exige quem="empresa"><Gestor /></Exige>} />}
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></BrowserRouter></ProvedorSessao></ProvedorToast></Manutencao></React.StrictMode>,
);
