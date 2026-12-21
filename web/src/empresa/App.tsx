import { Routes, Route, Navigate, Link } from 'react-router-dom';
import { Download, LayoutDashboard, Store, Users, ScrollText, KeyRound, Settings, Bell, ShieldCheck, Repeat, Smartphone, Shield, Layers, Package, Tag, ScanLine, ArrowLeftRight, Truck, ClipboardCheck, Repeat2, BarChart3, ShoppingCart, Receipt, FileText, Contact, Wallet, Landmark, GitCompare, PackageCheck, Building, Target, Trophy, Medal, BadgeDollarSign, FolderOpen, LifeBuoy, Sparkles, ShieldAlert, History, UtensilsCrossed, ChefHat, Bike, CalendarClock, Handshake, FileBarChart, GraduationCap, BadgeCheck } from 'lucide-react';
import { perfilRamo } from '@nucleo/ramos';
import { Restaurante, Cozinha, Delivery } from './restaurante';
import Casca, { ItemMenu } from '../Casca';
import { useSessao } from '../sessao';
import Seguranca from '../paginas/Seguranca';
import { Aviso } from '../ui';
import { Inicio, Lojas, Usuarios, Auditoria, AcessoSuporte, Configuracoes, SinoNotificacoes } from './paginas';
import { Aparelhos, Acessorios, Movimentacoes, Etiquetas, Fornecedores, LotesValidades } from './estoque';
import { Leitor } from './leitor';
import { Inventario, Transferencias, RelatoriosEstoque } from './etapa3';
import { Vendas, Protocolos, Clientes } from './vendas';
import { Relacionamento } from './relacionamento';
import { Indicadores } from './indicadores';
import { Caixa } from './caixa';
import { Recebimentos } from './recebimentos';
import { Compras } from './compras';
import { Administracao } from './administracao';
import { Campanhas, RankingPag } from './metas';
import { MinhasMetasAdm } from './minhasMetasAdm';
import { Garantias, Documentos, Suporte, CentralNotificacoes } from './etapa8';
import ChatSuporte from './chat';
import { TourGuiado } from '../tours';
import { AvisosFaixa, GuiaTela, PesquisaNps, ExportarDados } from './extras';
import { Intelligence, Fraudes } from './intel';
import { MinhasAtividades, Contingencia } from './movel';
import { useTreino, PaginaTreinamento } from '../treinamento/Treinamento';
import { PlanoFidelidade } from './fidelidade';

/**
 * Aplicação da empresa. O menu mostra só os módulos já entregues E permitidos ao perfil (item 48 e regra 18:
 * nada de botão sem funcionalidade). Os demais módulos do menu geral entram nas próximas etapas.
 */
export default function AppEmpresa() {
  const s = useSessao();
  const treino = useTreino();
  if (!s.membro || !s.empresa) return <div className="acesso"><div className="card col"><p className="mut">Carregando a empresa…</p><Link to="/empresas" className="btn sec">Trocar de empresa</Link></div></div>;
  if (s.empresa.situacao !== 'ATIVA' || s.membro.status !== 'ATIVO') return <div className="acesso"><div className="card col"><Aviso tipo="erro">{s.empresa.situacao !== 'ATIVA' ? 'O ambiente desta empresa está suspenso pela plataforma.' : 'Seu acesso a esta empresa está bloqueado.'}</Aviso><button className="btn sec" onClick={s.sair}>Sair</button></div></div>;
  const p = s.pode, ger = s.membro?.papel === 'GERENTE', ven = s.membro?.papel === 'VENDEDOR';
  // o ramo do negócio decide as telas: IMEI e capas só no ramo de celulares, mesas e cozinha só no restaurante...
  const ramo = perfilRamo(s.empresa.config?.ramo);
  // 14/12: o Admin Master pode desligar o Minhas Metas desta empresa (some o menu; nada é apagado)
  const mmLigado = !s.empresa.mmDesligado;
  const itens: ItemMenu[] = [
    { para: '/app', rotulo: 'Início', icone: <LayoutDashboard /> },
    ...(treino.status?.modulos.length ? [{ para: '/app/treinamento', rotulo: 'Treinamento', icone: <GraduationCap /> }] : []),
    ...(p('vendas.cadastrar') ? [{ para: '/app/vendas', rotulo: ramo.restaurante ? 'Venda no balcão' : 'Vendas', icone: <ShoppingCart />, grupo: 'Vendas' }, { para: '/app/minhas-vendas', rotulo: 'Minhas vendas', icone: <Receipt /> }] : []),
    ...(p('protocolos.ver') ? [{ para: '/app/protocolos', rotulo: 'Ordens e protocolos', icone: <FileText />, grupo: p('vendas.cadastrar') ? undefined : 'Vendas' }] : []),
    ...(p('clientes.ver') && !ven ? [{ para: '/app/clientes', rotulo: 'Clientes', icone: <Contact /> }] : []),
    ...(p('clientes.ver') ? [{ para: '/app/relacionamento', rotulo: 'Relacionamento', icone: <Handshake /> }] : []),
    ...(p('caixa.ver') && !ger && !ven ? [{ para: '/app/caixa', rotulo: 'DATACON CAIXA', icone: <Wallet />, grupo: 'Caixa e financeiro' }] : []),
    ...(p('caixa.relatorios') ? [{ para: '/app/recebimentos', rotulo: 'Recebimentos', icone: <Landmark />, grupo: p('caixa.ver') && !ger && !ven ? undefined : 'Caixa e financeiro' }] : []),
    ...(ramo.restaurante && p('restaurante.ver') ? [
      { para: '/app/mesas', rotulo: 'Mesas e comandas', icone: <UtensilsCrossed />, grupo: 'Restaurante' },
      { para: '/app/cozinha', rotulo: 'Cozinha e bar', icone: <ChefHat /> },
      { para: '/app/delivery', rotulo: 'Delivery', icone: <Bike /> },
    ] : []),
    ...(p('estoque.ver') ? (ramo.imei ? [
      { para: '/app/aparelhos', rotulo: 'Estoque de aparelhos', icone: <Smartphone />, grupo: 'Estoque' },
      { para: '/app/acessorios', rotulo: 'Acessórios', icone: <Package /> },
    ] : [
      { para: '/app/acessorios', rotulo: ramo.produtos, icone: <Package />, grupo: 'Estoque' },
      ...(ramo.lotes ? [{ para: '/app/validades', rotulo: 'Lotes e validades', icone: <CalendarClock /> }] : []),
    ]) : []),
    ...(p('etiquetas.ver') || p('etiquetas.cadastrar') ? [{ para: '/app/etiquetas', rotulo: 'Etiquetas', icone: <Tag />, grupo: p('estoque.ver') ? undefined : 'Estoque' }] : []),
    ...(p('movimentacoes.ver') ? [{ para: '/app/movimentacoes', rotulo: 'Movimentações', icone: <ArrowLeftRight /> }] : []),
    ...(p('inventario.ver') ? [{ para: '/app/inventario', rotulo: 'Inventário', icone: <ClipboardCheck /> }] : []),
    ...(p('transferencias.ver') ? [{ para: '/app/transferencias', rotulo: 'Transferências', icone: <Repeat2 /> }] : []),
    ...(p('relatorios.ver') && p('estoque.ver') ? [{ para: '/app/relatorios-estoque', rotulo: 'Relatórios de estoque', icone: <BarChart3 /> }] : []),
    ...(p('lojas.ver') && !ven ? [{ para: '/app/lojas', rotulo: 'Lojas', icone: <Store />, grupo: 'Empresa' }] : []),
    ...(p('usuarios.ver') || p('usuarios.cadastrar') ? [{ para: '/app/usuarios', rotulo: 'Gerentes e vendedores', icone: <Users />, grupo: p('lojas.ver') && !ven ? undefined : 'Empresa' }] : []),
    ...(p('garantias.ver') && ramo.garantias ? [{ para: '/app/garantias', rotulo: 'Garantias e assistência', icone: <ShieldCheck />, grupo: ven ? 'Empresa' : undefined }] : []),
    ...(p('documentos.ver') ? [{ para: '/app/documentos', rotulo: 'Documentos', icone: <FolderOpen /> }] : []),
    ...(p('campanhas.ver') && !ger ? [{ para: '/app/campanhas', rotulo: 'Campanhas', icone: <Medal /> }] : []),
    ...(p('ranking.ver') ? [{ para: '/app/ranking', rotulo: 'Ranking', icone: <Trophy /> }] : []),
    // 13/12: o administrador cadastra a equipe no Minhas Metas (o Admin Master aprova) e define metas, campanhas e bônus
    ...(s.membro?.papel === 'ADMIN' && mmLigado ? [{ para: '/app/minhas-metas', rotulo: 'Minhas Metas', icone: <Target /> }] : []),
    ...(p('intelligence.ver') ? [{ para: '/app/intelligence', rotulo: 'DATACON Intelligence', icone: <Sparkles /> }] : []),
    ...(p('administracao.ver') || p('financeiro.ver') || p('vendas.relatorios') || (p('estoque.ver') && (p('relatorios.ver') || p('estoque.alterar'))) ? [{ para: '/app/indicadores', rotulo: 'Indicadores da empresa', icone: <FileBarChart /> }] : []),
    ...(p('auditoria.ver') ? [{ para: '/app/fraudes', rotulo: 'Prevenção de fraudes', icone: <ShieldAlert /> }] : []),
    ...(p('administracao.ver') ? [{ para: '/app/administracao', rotulo: 'Administração empresarial', icone: <Building />, grupo: 'Administração' }] : []),
    ...(p('auditoria.ver') ? [{ para: '/app/auditoria', rotulo: 'Auditoria', icone: <ScrollText />, grupo: 'Segurança' }] : []),
    ...(s.membro?.papel === 'ADMIN' ? [{ para: '/app/exportar', rotulo: 'Exportar dados', icone: <Download /> }] : []),
    ...(p('configuracoes.ver') ? [{ para: '/app/configuracoes', rotulo: 'Configurações', icone: <Settings /> }] : []),
    // 21/12: o administrador vê e contrata o Plano Fidelidade (a assinatura é no NEXUM PAY)
    ...(s.membro?.papel === 'ADMIN' ? [{ para: '/app/fidelidade', rotulo: 'Plano Fidelidade', icone: <BadgeCheck />, grupo: 'Conta' }] : []),
    ...(p('suporte.ver') ? [{ para: '/app/suporte', rotulo: 'SOLUTION', icone: <LifeBuoy />, grupo: s.membro?.papel === 'ADMIN' ? undefined : 'Conta' }] : []),
    ...(p('auditoria.ver') ? [] : [{ para: '/app/atividades', rotulo: 'Auditoria', icone: <ScrollText />, grupo: 'Conta' }]),
    { para: '/app/conta', rotulo: 'Minha conta', icone: <ShieldCheck /> },
    { para: '/empresas', rotulo: 'Trocar de empresa', icone: <Repeat /> },
  ];
  // administrador da empresa: entra só com o Google Authenticator (verificação em duas etapas obrigatória)
  if (s.membro?.papel === 'ADMIN' && !s.doisFatores) return <Casca itens={[]} sub={s.empresa.nome}><div className="col" style={{ maxWidth: 720 }}><Aviso tipo="alerta">Por segurança, o administrador da empresa entra no DATACON só com o <b>Google Authenticator</b>. Baixe o app no celular, toque em <b>+</b>, leia o QR Code abaixo e digite o código de 6 números. Nos próximos acessos o sistema pede o código.</Aviso><Seguranca obrigatorio /></div></Casca>;
  // treinamento obrigatório: até concluir, o portal mostra só o treinamento, o SOLUTION e a conta (a venda também é recusada no servidor)
  if (treino.travado) {
    const livres = itens.filter((i) => ['/app/treinamento', '/app/suporte', '/app/conta', '/empresas'].includes(i.para));
    return <Casca itens={livres} sub={s.empresa.nome}>
      <Routes>
        <Route path="treinamento" element={<PaginaTreinamento status={treino.status} recarregar={treino.recarregar} />} />
        {p('suporte.ver') && <Route path="suporte" element={<Suporte />} />}
        <Route path="conta" element={<Seguranca />} />
        <Route path="*" element={<Navigate to="/app/treinamento" replace />} />
      </Routes>
      <ChatSuporte />
    </Casca>;
  }
  return <Casca itens={itens} sub={s.empresa.nome} topo={<SinoNotificacoes />}>
    <AvisosFaixa /><GuiaTela />
    <Routes>
      <Route index element={<Inicio />} />
      {p('vendas.cadastrar') && <><Route path="vendas" element={<Vendas />} /><Route path="minhas-vendas" element={<Protocolos key="m" minhas />} /></>}
      {p('protocolos.ver') && <Route path="protocolos" element={<Protocolos key="p" />} />}
      {p('caixa.ver') && !ger && !ven && <Route path="caixa" element={<Caixa />} />}
      {p('caixa.relatorios') && <Route path="recebimentos" element={<Recebimentos />} />}
      {p('clientes.ver') && !ven && <Route path="clientes" element={<Clientes />} />}
      {p('clientes.ver') && <Route path="relacionamento" element={<Relacionamento />} />}
      {p('estoque.ver') && <><Route path="aparelhos" element={<Aparelhos />} /><Route path="capas" element={<Navigate to="/app/acessorios" replace />} /><Route path="peliculas" element={<Navigate to="/app/acessorios" replace />} /><Route path="acessorios" element={<Acessorios key="o" tipo={ramo.imei ? 'TODOS' : 'OUTRO'} />} /><Route path="leitor" element={<Navigate to="/app/aparelhos" replace />} />{ramo.lotes && <Route path="validades" element={<LotesValidades />} />}</>}
      {ramo.restaurante && p('restaurante.ver') && <><Route path="mesas" element={<Restaurante />} /><Route path="cozinha" element={<Cozinha />} /><Route path="delivery" element={<Delivery />} /></>}
      {(p('etiquetas.ver') || p('etiquetas.cadastrar')) && <Route path="etiquetas" element={<Etiquetas />} />}
      {p('movimentacoes.ver') && <Route path="movimentacoes" element={<Movimentacoes />} />}
      {p('inventario.ver') && <Route path="inventario" element={<Inventario />} />}
      {p('transferencias.ver') && <Route path="transferencias" element={<Transferencias />} />}
      {p('relatorios.ver') && p('estoque.ver') && <Route path="relatorios-estoque" element={<RelatoriosEstoque />} />}
      {p('garantias.ver') && <Route path="garantias" element={<Garantias />} />}
      {p('documentos.ver') && <Route path="documentos" element={<Documentos />} />}
      {p('suporte.ver') && <Route path="suporte" element={<Suporte />} />}
      {p('campanhas.ver') && <Route path="campanhas" element={<Campanhas />} />}
      {p('ranking.ver') && <Route path="ranking" element={<RankingPag />} />}
      {s.membro?.papel === 'ADMIN' && mmLigado && <Route path="minhas-metas" element={<MinhasMetasAdm />} />}
      {p('intelligence.ver') && <Route path="intelligence" element={<Intelligence />} />}
      {(p('administracao.ver') || p('financeiro.ver') || p('vendas.relatorios') || (p('estoque.ver') && (p('relatorios.ver') || p('estoque.alterar')))) && <Route path="indicadores" element={<Indicadores />} />}
      {p('auditoria.ver') && <Route path="fraudes" element={<Fraudes />} />}
      {p('administracao.ver') && <Route path="administracao" element={<Administracao />} />}
      {p('lojas.ver') && !ven && <Route path="lojas" element={<Lojas />} />}
      {(p('usuarios.ver') || p('usuarios.cadastrar')) && <Route path="usuarios" element={<Usuarios />} />}
      {p('auditoria.ver') && <Route path="auditoria" element={<Auditoria />} />}
      {p('configuracoes.ver') && <Route path="configuracoes" element={<Configuracoes />} />}
      {s.membro?.papel === 'ADMIN' && <Route path="exportar" element={<ExportarDados />} />}
      {s.membro?.papel === 'ADMIN' && <Route path="fidelidade" element={<PlanoFidelidade />} />}
      <Route path="atividades" element={<Auditoria />} /><Route path="contingencia" element={<Contingencia />} />
      <Route path="conta" element={<Seguranca />} />
      <Route path="treinamento" element={<PaginaTreinamento status={treino.status} recarregar={treino.recarregar} />} />
      <Route path="*" element={<Navigate to="/app" replace />} />
    </Routes>
    <ChatSuporte /><PesquisaNps /><TourGuiado />
  </Casca>;
}
