import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import './estilo.css';
import { ProvedorSessao, useSessao } from './sessao';
import { ProvedorToast } from './ui';
import Entrar from './paginas/Entrar';
import Codigo from './paginas/Codigo';
import Cadastro from './paginas/Cadastro';
import Ativar from './paginas/Ativar';
import Empresas from './paginas/Empresas';
import Painel from './plataforma/Painel';
import CentralSuporte from './plataforma/central';
import AppEmpresa from './empresa/App';
import { iniciarContingencia } from './contingencia';
import { PortalCerto, PORTAL } from './portal';

iniciarContingencia();
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => { navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => null); });

function Exige({ children, quem }: { children: JSX.Element; quem: 'logado' | 'plataforma' | 'empresa' }) {
  const s = useSessao();
  if (s.carregando) return <div className="acesso"><div className="card"><p className="mut">Carregando…</p></div></div>;
  if (!s.user) return <Navigate to="/entrar" replace />;
  // conta da plataforma aberta num portal de empresa: mostra o aviso do portal certo, sem pedir o código
  if (s.precisaCodigo && !(PORTAL && !['master', 'suporte'].includes(PORTAL) && s.plat)) return <Codigo />;
  if (quem === 'plataforma' && !s.plat) return <Navigate to="/empresas" replace />;
  if (quem === 'empresa' && s.plat) return <Navigate to="/plataforma" replace />;
  if (quem === 'empresa' && !s.tid) return <Navigate to="/empresas" replace />;
  return children;
}
function Raiz() {
  const s = useSessao();
  if (s.carregando) return null;
  return <Navigate to={!s.user ? '/entrar' : s.plat ? '/plataforma' : s.tid ? '/app' : '/empresas'} replace />;
}

ReactDOM.createRoot(document.getElementById('raiz')!).render(
  <React.StrictMode><ProvedorToast><ProvedorSessao><BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined}><Routes>
    <Route path="/" element={<Raiz />} />
    <Route path="/entrar" element={<Entrar />} />
    {(!PORTAL || PORTAL === 'admin') && <Route path="/cadastro" element={<Cadastro />} />}
    <Route path="/ativar" element={<Ativar />} />
    <Route path="/empresas" element={<Exige quem="logado"><Empresas /></Exige>} />
    <Route path="/plataforma/*" element={<Exige quem="plataforma"><PortalCerto>{PORTAL === 'suporte' ? <CentralSuporte /> : <Painel />}</PortalCerto></Exige>} />
    <Route path="/app/*" element={<Exige quem="empresa"><PortalCerto><AppEmpresa /></PortalCerto></Exige>} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></BrowserRouter></ProvedorSessao></ProvedorToast></React.StrictMode>,
);
