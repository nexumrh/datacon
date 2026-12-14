import { Routes, Route, Navigate } from 'react-router-dom';
import { Link2, Building2, Inbox, UserCheck, CreditCard, Users, ShieldBan, KeyRound, ScrollText, Wrench, Settings, ShieldCheck, Ban, LifeBuoy, Sparkles, Hammer, BarChart3, BookOpen, Wallet, SlidersHorizontal, Megaphone, Activity, SmilePlus, FlaskConical, Target, UserX, GraduationCap, ToggleRight } from 'lucide-react';
import Casca, { ItemMenu } from '../Casca';
import { useSessao } from '../sessao';
import Seguranca from '../paginas/Seguranca';
import { MesaEmbutida } from './central';
import { ProvedorIA, Bloqueios, Equipe, CancelamentoAdm, TecnicosPlataforma, BotaoTecnicos, BotaoManutencao, FaixaManutencao } from './admin2';
import { LinksDatacon } from './links';
import { EmpresaTeste } from './teste';
import { MetasLogins } from './metasLogins';
import { ContasTeste } from './contasTeste';
import { Treinamentos } from './treinamentos';
import { RecursosEmpresas } from './recursos';
import { IncidentesFaixa } from './central';
import { Desempenho, BaseConhecimento, Mensalidades, ConfigSuporte, AvisosPlataforma, StatusSistemaEditor, NpsResultados } from './gestao';
import { Solicitacoes, Empresas, AprovacoesUsuarios, Planos, Delegacoes, AuditoriaSaaS, Tecnico, ConfigPlataforma } from './paginas';

/** Painel SaaS do proprietário (item 48: separado, sem acesso aos módulos privados das empresas). */
export default function Painel() {
  const s = useSessao(), owner = s.plat === 'OWNER';
  const itens: ItemMenu[] = [
    ...(owner ? [
      { para: '/plataforma', rotulo: 'Solicitações de empresas', icone: <Inbox />, grupo: 'Empresas' },
      { para: '/plataforma/empresas', rotulo: 'Empresas e assinaturas', icone: <Building2 /> },
      { para: '/plataforma/aprovacoes', rotulo: 'Liberação de usuários', icone: <UserCheck /> },
      { para: '/plataforma/planos', rotulo: 'Planos', icone: <CreditCard /> },
      { para: '/plataforma/links', rotulo: 'Links e mensagens', icone: <Link2 /> },
      { para: '/plataforma/metas-logins', rotulo: 'Logins do Minhas Metas', icone: <Target /> },
      { para: '/plataforma/bloqueios', rotulo: 'Bloqueio de acesso', icone: <ShieldBan />, grupo: 'Acessos' },
      { para: '/plataforma/contas-teste', rotulo: 'Apagar contas de teste', icone: <UserX /> },
      { para: '/plataforma/treinamentos', rotulo: 'Treinamentos', icone: <GraduationCap /> },
      { para: '/plataforma/recursos', rotulo: 'Minhas Metas e treinamento por empresa', icone: <ToggleRight /> },
    ] : []),
    ...(owner ? [{ para: '/plataforma/equipe', rotulo: 'Equipe SOLUTION', icone: <Users />, grupo: 'SOLUTION' }] : []),
    { para: owner ? '/plataforma/suporte' : '/plataforma', rotulo: 'Chamados', icone: <LifeBuoy />, ...(owner ? {} : { grupo: 'SOLUTION' }) },
    ...(owner ? [{ para: '/plataforma/tecnicos', rotulo: 'Chamados técnicos', icone: <Hammer /> },
      { para: '/plataforma/desempenho', rotulo: 'Desempenho do suporte', icone: <BarChart3 /> },
      { para: '/plataforma/base', rotulo: 'Base de conhecimento', icone: <BookOpen /> },
      { para: '/plataforma/config-suporte', rotulo: 'Configurações do SOLUTION', icone: <SlidersHorizontal /> },] : []),
    ...(owner ? [{ para: '/plataforma/cancelamento', rotulo: 'Cancelamento administrativo', icone: <Ban /> },
      { para: '/plataforma/mensalidades', rotulo: 'Mensalidades', icone: <Wallet />, grupo: 'Clientes' },
      { para: '/plataforma/avisos', rotulo: 'Avisos gerais', icone: <Megaphone /> },
      { para: '/plataforma/status', rotulo: 'Status do sistema', icone: <Activity /> },
      { para: '/plataforma/nps', rotulo: 'Pesquisa de satisfação', icone: <SmilePlus /> }] : []),
    ...(owner ? [
      { para: '/plataforma/auditoria', rotulo: 'Auditoria da plataforma', icone: <ScrollText />, grupo: 'Segurança' },
      { para: '/plataforma/tecnico', rotulo: 'Logs técnicos', icone: <Wrench /> },
      { para: '/plataforma/ia', rotulo: 'Provedor de IA', icone: <Sparkles /> },
      { para: '/plataforma/config', rotulo: 'Configurações', icone: <Settings /> },
    ] : []),
    { para: '/plataforma/teste', rotulo: 'Empresa de teste', icone: <FlaskConical />, grupo: 'Testes' },
    { para: '/plataforma/seguranca', rotulo: 'Minha conta', icone: <ShieldCheck /> },
  ];
  if (!s.doisFatores) return <Casca itens={[]} sub="Plataforma SaaS"><Seguranca obrigatorio /></Casca>;
  return <Casca itens={itens} sub={owner ? 'Proprietário da plataforma' : 'Suporte da plataforma'} topo={<BotaoManutencao />}>
    <FaixaManutencao />
    {owner && <div style={{ margin: '-8px 0 12px' }}><IncidentesFaixa motivos={['Erro do sistema', 'Outro']} /></div>}
    <Routes>
      {owner ? <Route index element={<Solicitacoes />} /> : <Route index element={<MesaEmbutida />} />}
      <Route path="suporte" element={<MesaEmbutida />} /><Route path="delegacoes" element={<Delegacoes />} />
      {owner && <>
        <Route path="empresas" element={<Empresas />} /><Route path="links" element={<LinksDatacon />} /><Route path="aprovacoes" element={<AprovacoesUsuarios />} /><Route path="metas-logins" element={<MetasLogins />} /><Route path="contas-teste" element={<ContasTeste />} /><Route path="treinamentos" element={<Treinamentos />} /><Route path="recursos" element={<RecursosEmpresas />} />
        <Route path="planos" element={<Planos />} /><Route path="bloqueios" element={<Bloqueios />} /><Route path="equipe" element={<Equipe />} />
        <Route path="cancelamento" element={<CancelamentoAdm />} /><Route path="tecnicos" element={<TecnicosPlataforma />} /><Route path="desempenho" element={<Desempenho />} /><Route path="base" element={<BaseConhecimento />} /><Route path="config-suporte" element={<ConfigSuporte />} /><Route path="mensalidades" element={<Mensalidades />} /><Route path="avisos" element={<AvisosPlataforma />} /><Route path="status" element={<StatusSistemaEditor />} /><Route path="nps" element={<NpsResultados />} /><Route path="auditoria" element={<AuditoriaSaaS />} />
        <Route path="tecnico" element={<Tecnico />} /><Route path="ia" element={<ProvedorIA />} /><Route path="config" element={<ConfigPlataforma />} />
      </>}
      <Route path="seguranca" element={<Seguranca />} />
      <Route path="teste" element={<EmpresaTeste />} />
      <Route path="*" element={<Navigate to="/plataforma" replace />} />
    </Routes>
    {owner && <BotaoTecnicos />}
  </Casca>;
}
