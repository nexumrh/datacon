import { Routes, Route, Navigate } from 'react-router-dom';
import { Building2, Inbox, UserCheck, CreditCard, Users, ShieldBan, KeyRound, ScrollText, Wrench, Settings, ShieldCheck, Ban } from 'lucide-react';
import Casca, { ItemMenu } from '../Casca';
import { useSessao } from '../sessao';
import Seguranca from '../paginas/Seguranca';
import { Solicitacoes, Empresas, AprovacoesUsuarios, Planos, Equipe, Bloqueios, Delegacoes, AuditoriaSaaS, Tecnico, ConfigPlataforma, CancelamentoAdm } from './paginas';

/** Painel SaaS do proprietário (item 48: separado, sem acesso aos módulos privados das empresas). */
export default function Painel() {
  const s = useSessao(), owner = s.plat === 'OWNER';
  const itens: ItemMenu[] = [
    ...(owner ? [
      { para: '/plataforma', rotulo: 'Solicitações de empresas', icone: <Inbox />, grupo: 'Empresas' },
      { para: '/plataforma/empresas', rotulo: 'Empresas e assinaturas', icone: <Building2 /> },
      { para: '/plataforma/aprovacoes', rotulo: 'Liberação de usuários', icone: <UserCheck /> },
      { para: '/plataforma/planos', rotulo: 'Planos', icone: <CreditCard /> },
      { para: '/plataforma/bloqueios', rotulo: 'Bloqueio de acesso', icone: <ShieldBan />, grupo: 'Acessos' },
      { para: '/plataforma/equipe', rotulo: 'Equipe de suporte', icone: <Users /> },
    ] : []),
    { para: owner ? '/plataforma/delegacoes' : '/plataforma', rotulo: 'Acessos autorizados', icone: <KeyRound />, grupo: 'Suporte' },
    ...(owner ? [{ para: '/plataforma/cancelamento', rotulo: 'Cancelamento administrativo', icone: <Ban /> }] : []),
    ...(owner ? [
      { para: '/plataforma/auditoria', rotulo: 'Auditoria da plataforma', icone: <ScrollText />, grupo: 'Segurança' },
      { para: '/plataforma/tecnico', rotulo: 'Logs técnicos', icone: <Wrench /> },
      { para: '/plataforma/config', rotulo: 'Configurações', icone: <Settings /> },
    ] : []),
    { para: '/plataforma/seguranca', rotulo: 'Minha conta', icone: <ShieldCheck /> },
  ];
  if (!s.doisFatores) return <Casca itens={[]} sub="Plataforma SaaS"><Seguranca obrigatorio /></Casca>;
  return <Casca itens={itens} sub={owner ? 'Proprietário da plataforma' : 'Suporte da plataforma'}>
    <Routes>
      {owner ? <Route index element={<Solicitacoes />} /> : <Route index element={<Delegacoes />} />}
      {owner && <>
        <Route path="empresas" element={<Empresas />} /><Route path="aprovacoes" element={<AprovacoesUsuarios />} />
        <Route path="planos" element={<Planos />} /><Route path="bloqueios" element={<Bloqueios />} /><Route path="equipe" element={<Equipe />} />
        <Route path="delegacoes" element={<Delegacoes />} /><Route path="cancelamento" element={<CancelamentoAdm />} /><Route path="auditoria" element={<AuditoriaSaaS />} />
        <Route path="tecnico" element={<Tecnico />} /><Route path="config" element={<ConfigPlataforma />} />
      </>}
      <Route path="seguranca" element={<Seguranca />} />
      <Route path="*" element={<Navigate to="/plataforma" replace />} />
    </Routes>
  </Casca>;
}
