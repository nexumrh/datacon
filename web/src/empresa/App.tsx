import { Routes, Route, Navigate, Link } from 'react-router-dom';
import { LayoutDashboard, Store, Users, ScrollText, KeyRound, Settings, Bell, ShieldCheck, Repeat } from 'lucide-react';
import Casca, { ItemMenu } from '../Casca';
import { useSessao } from '../sessao';
import Seguranca from '../paginas/Seguranca';
import { Aviso } from '../ui';
import { Inicio, Lojas, Usuarios, Auditoria, AcessoSuporte, Configuracoes, Notificacoes } from './paginas';

/**
 * Aplicação da empresa. O menu mostra só os módulos já entregues E permitidos ao perfil (item 48 e regra 18:
 * nada de botão sem funcionalidade). Os demais módulos do menu geral entram nas próximas etapas.
 */
export default function AppEmpresa() {
  const s = useSessao();
  if (!s.membro || !s.empresa) return <div className="acesso"><div className="card col"><p className="mut">Carregando a empresa…</p><Link to="/empresas" className="btn sec">Trocar de empresa</Link></div></div>;
  if (s.empresa.situacao !== 'ATIVA' || s.membro.status !== 'ATIVO') return <div className="acesso"><div className="card col"><Aviso tipo="erro">{s.empresa.situacao !== 'ATIVA' ? 'O ambiente desta empresa está suspenso pela plataforma.' : 'Seu acesso a esta empresa está bloqueado.'}</Aviso><button className="btn sec" onClick={s.sair}>Sair</button></div></div>;
  const p = s.pode;
  const itens: ItemMenu[] = [
    { para: '/app', rotulo: 'Início', icone: <LayoutDashboard /> },
    ...(p('lojas.ver') ? [{ para: '/app/lojas', rotulo: 'Lojas', icone: <Store />, grupo: 'Empresa' }] : []),
    ...(p('usuarios.ver') || p('usuarios.cadastrar') ? [{ para: '/app/usuarios', rotulo: 'Gerentes e vendedores', icone: <Users />, grupo: p('lojas.ver') ? undefined : 'Empresa' }] : []),
    ...(p('auditoria.ver') ? [{ para: '/app/auditoria', rotulo: 'Auditoria', icone: <ScrollText />, grupo: 'Segurança' }] : []),
    ...(p('acessoSuporte.cadastrar') ? [{ para: '/app/acesso-suporte', rotulo: 'Acesso do suporte', icone: <KeyRound /> }] : []),
    ...(p('configuracoes.ver') ? [{ para: '/app/configuracoes', rotulo: 'Configurações', icone: <Settings /> }] : []),
    { para: '/app/notificacoes', rotulo: 'Notificações', icone: <Bell />, grupo: 'Conta' },
    { para: '/app/conta', rotulo: 'Minha conta', icone: <ShieldCheck /> },
    { para: '/empresas', rotulo: 'Trocar de empresa', icone: <Repeat /> },
  ];
  return <Casca itens={itens} sub={s.empresa.nome} rodape={<div className="mut">{s.tid}</div>}>
    <Routes>
      <Route index element={<Inicio />} />
      {p('lojas.ver') && <Route path="lojas" element={<Lojas />} />}
      {(p('usuarios.ver') || p('usuarios.cadastrar')) && <Route path="usuarios" element={<Usuarios />} />}
      {p('auditoria.ver') && <Route path="auditoria" element={<Auditoria />} />}
      {p('acessoSuporte.cadastrar') && <Route path="acesso-suporte" element={<AcessoSuporte />} />}
      {p('configuracoes.ver') && <Route path="configuracoes" element={<Configuracoes />} />}
      <Route path="notificacoes" element={<Notificacoes />} />
      <Route path="conta" element={<Seguranca />} />
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
  </Casca>;
}
