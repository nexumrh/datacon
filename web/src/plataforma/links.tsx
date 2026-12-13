import { useState } from 'react';
import { MessageCircle, Mail, Copy, Globe, FileSignature, BadgeCheck, Building2, UserCog, ShoppingBag, Receipt, Target, Headphones, ShieldCheck, LayoutGrid, ExternalLink, Send, Search, GraduationCap } from 'lucide-react';
import { Link as LinkRota } from 'react-router-dom';
import { URL_TREINAMENTO } from '../treinamento/Treinamento';
import { PORTAIS } from '../portal';
import { useEffect } from 'react';
import { Topo, Modal, Campo, useToast, mascaraTel, Aviso, BotaoAcao } from '../ui';
import { api } from '../fb';
import { mensagem as mensagemBase, Modelo, Destino } from '@nucleo/mensagens';

/** Endereços públicos do DATACON (o portal do caixa pode ter outro endereço: VITE_URL_CAIXA). */
export const LINKS = () => {
  const base = `${location.origin}${import.meta.env.BASE_URL}`;
  return {
    cadastro: `${base}cadastro`,
    sistema: base,
    caixa: String(import.meta.env.VITE_URL_CAIXA || `${location.origin}/datacon-caixa/`),
  };
};
export type { Modelo, Destino } from '@nucleo/mensagens';
/** Mensagem pronta com os endereços deste site. */
export const mensagem = (m: Modelo, d: Destino = {}) => mensagemBase(m, LINKS(), d);
const soDig = (t?: string) => String(t || '').replace(/\D/g, '');
export const linkWhats = (tel: string, texto: string) => { const n = soDig(tel); return `https://wa.me/${n ? (n.length <= 11 ? '55' + n : n) : ''}?text=${encodeURIComponent(texto)}`; };
export const linkEmail = (email: string, assunto: string, texto: string) => `mailto:${encodeURIComponent(email || '')}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto)}`;

/** O servidor manda e-mail sozinho (Brevo configurado)? */
let _ligado: boolean | null = null;
export function useEmailLigado() {
  const [l, setL] = useState<boolean>(!!_ligado);
  useEffect(() => { if (_ligado === null) api<{ ligado: boolean }>('statusEmail').then((r) => { _ligado = r.ligado; setL(r.ligado); }).catch(() => null); }, []);
  return l;
}

/** Janela de envio: mensagem pronta (dá para editar), WhatsApp e e-mail. */
export function EnviarMensagem({ modelo, destino = {}, aoFechar }: { modelo: Modelo; destino?: Destino; aoFechar: () => void }) {
  const toast = useToast(), m0 = mensagem(modelo, destino);
  const [tel, setTel] = useState(destino.telefone ? mascaraTel(destino.telefone) : ''), [email, setEmail] = useState(destino.email || '');
  const [assunto, setAssunto] = useState(m0.assunto), [texto, setTexto] = useState(m0.texto);
  const ligado = useEmailLigado();
  return <Modal larga titulo="Enviar mensagem" aoFechar={aoFechar} rodape={<>
    <button className="btn sec" onClick={() => navigator.clipboard.writeText(texto).then(() => toast('Mensagem copiada'))}><Copy size={16} /> Copiar</button>
    {ligado ? <BotaoAcao classe="btn sec" desabilitado={!email.includes('@')} acao={async () => { await api('enviarEmailCliente', { para: email, assunto, texto }); toast('E-mail enviado'); }}><Mail size={16} /> Enviar e-mail agora</BotaoAcao>
      : <a className="btn sec" href={linkEmail(email, assunto, texto)} onClick={() => setTimeout(aoFechar, 300)}><Mail size={16} /> Enviar por e-mail</a>}
    <a className="btn" href={linkWhats(tel, texto)} target="_blank" rel="noreferrer" onClick={() => setTimeout(aoFechar, 300)}><MessageCircle size={16} /> Enviar pelo WhatsApp</a>
  </>}>
    <div className="grade g2">
      <Campo rotulo="WhatsApp (com DDD)"><input className="inp" inputMode="tel" value={tel} onChange={(e) => setTel(mascaraTel(e.target.value))} placeholder="(45) 99999-9999" /></Campo>
      <Campo rotulo="E-mail"><input className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="empresa@email.com" /></Campo>
    </div>
    <div style={{ marginTop: 10 }}><Campo rotulo="Assunto do e-mail"><input className="inp" value={assunto} onChange={(e) => setAssunto(e.target.value)} /></Campo></div>
    <div style={{ marginTop: 10 }}><Campo rotulo="Mensagem (pode editar antes de enviar)"><textarea className="inp" rows={14} value={texto} onChange={(e) => setTexto(e.target.value)} /></Campo></div>
    <p className="peq mut">O WhatsApp abre com a mensagem pronta (sem número, você escolhe o contato). {ligado ? 'O e-mail sai na hora pelo servidor (Brevo), sem abrir nada.' : 'O e-mail abre no seu programa de e-mail (Gmail, Outlook) já preenchido. Para o e-mail sair sozinho, configure o Brevo no servidor.'}</p>
  </Modal>;
}

/** Cada portal: o que é, para quem, o que dá para fazer e como entrar (vai junto na mensagem). */
interface Portal { id: string; grupo: string; titulo: string; url: string; icone: JSX.Element; para: string; resumo: string; recursos: string[]; entrada: string; modelo?: Modelo }
function portais(): Portal[] {
  const L = LINKS(), raiz = location.origin;
  return [
    { id: 'site', grupo: 'Vendas e cadastro', titulo: 'Site de vendas do DATACON', url: `${raiz}/nexum-hub/datacon/`, icone: <Globe />, para: 'Quem ainda não é cliente', resumo: 'Apresenta o DATACON, os ramos atendidos e os planos com preço.', recursos: ['Planos e preços por ramo', 'Comparativo e perguntas frequentes', 'Botão para cadastrar a empresa'], entrada: 'Acesso livre, sem login.' },
    { id: 'cadastro', grupo: 'Vendas e cadastro', titulo: 'Cadastro de empresas', url: L.cadastro, icone: <FileSignature />, para: 'Empresa nova', resumo: 'A empresa escolhe o ramo, preenche os dados e o responsável. O pedido entra em Solicitações de empresas.', recursos: ['Escolha do ramo do negócio', 'Dados da empresa e do responsável', 'Aprovação com envio do acesso por e-mail'], entrada: 'Acesso livre. O responsável cria a senha no cadastro.', modelo: 'cadastro' },
    { id: 'aprovada', grupo: 'Vendas e cadastro', titulo: 'Boas-vindas da empresa aprovada', url: L.sistema, icone: <BadgeCheck />, para: 'Administrador da empresa aprovada', resumo: 'Mensagem de boas-vindas com o endereço do sistema, o portal do caixa e os primeiros passos.', recursos: ['Primeiros passos da configuração', 'Endereços dos portais', 'Contato do suporte'], entrada: 'Matrícula, CPF ou e-mail e a senha.', modelo: 'aprovada' },
    { id: 'admin', grupo: 'Portais das empresas', titulo: 'Portal do Administrador', url: PORTAIS.admin.url, icone: <Building2 />, para: 'Dono ou administrador da empresa', resumo: 'Gestão completa da empresa: lojas, usuários, estoque, vendas, financeiro, relatórios e configurações.', recursos: ['Lojas, gerentes, vendedores e caixa', 'Estoque, vendas e financeiro', 'Relatórios, metas e configurações do ramo'], entrada: 'Matrícula (só os números), CPF ou e-mail e a senha.', modelo: 'sistema' },
    { id: 'gerente', grupo: 'Portais das empresas', titulo: 'Portal do Gerente', url: PORTAIS.gerente.url, icone: <UserCog />, para: 'Gerentes de loja', resumo: 'Acompanha a loja: aprova descontos e orçamentos, cuida do estoque e da equipe.', recursos: ['Aprovações de desconto e venda', 'Estoque e transferências', 'Desempenho da equipe da loja'], entrada: 'Matrícula, CPF ou e-mail e a senha.', modelo: 'sistema' },
    { id: 'vendedor', grupo: 'Portais das empresas', titulo: 'Portal do Vendedor', url: PORTAIS.vendedor.url, icone: <ShoppingBag />, para: 'Vendedores e, no restaurante, garçons', resumo: 'Vendas, orçamentos e clientes. No restaurante, mesas, comandas e pedidos.', recursos: ['Venda e orçamento em poucos passos', 'Cadastro de clientes', 'Metas e comissões'], entrada: 'Matrícula, CPF ou e-mail e a senha.', modelo: 'sistema' },
    { id: 'caixa', grupo: 'Portais das empresas', titulo: 'DATACON CAIXA', url: L.caixa, icone: <Receipt />, para: 'Operadores de caixa', resumo: 'Recebimento das vendas, abertura e fechamento do caixa, com a loja guardada no aparelho.', recursos: ['Recebimento em dinheiro, PIX e cartão', 'Abertura, sangria e fechamento', 'Comprovantes e nota fiscal'], entrada: 'Código da empresa, loja, CPF ou matrícula e a senha do caixa.', modelo: 'caixa' },
    { id: 'metas', grupo: 'Portais das empresas', titulo: 'Minhas Metas', url: `${raiz}/metas/`, icone: <Target />, para: 'Vendedores e gerentes', resumo: 'Metas, comissões e ranking da equipe, atualizados com as vendas pagas.', recursos: ['Meta do mês e quanto falta', 'Comissão acumulada', 'Ranking da loja'], entrada: 'Matrícula do DATACON (ou CPF ou e-mail) e a senha do Minhas Metas, depois que o Admin Master libera.' },
    { id: 'solution', grupo: 'Equipe DATACON', titulo: 'SOLUTION (portal do suporte)', url: `${raiz}/suporte-datacon/`, icone: <Headphones />, para: 'Atendentes da equipe SOLUTION', resumo: 'Central de atendimento: chamados das empresas, bloqueios, base de conhecimento e chamados técnicos.', recursos: ['Fila e distribuição automática', 'Ficha da empresa e bloqueios com código', 'Respostas prontas e base de conhecimento'], entrada: 'Matrícula ou e-mail, senha e Google Authenticator.' },
    { id: 'master', grupo: 'Equipe DATACON', titulo: 'Admin Master', url: `${raiz}/admin-master/`, icone: <ShieldCheck />, para: 'Proprietário da plataforma', resumo: 'Administração da plataforma: empresas, assinaturas, mensalidades, bloqueios, SOLUTION e auditoria.', recursos: ['Empresas, planos e mensalidades', 'Bloqueios e auditoria', 'Status e saúde do sistema'], entrada: 'E-mail ou matrícula, senha e Google Authenticator.' },
    { id: 'treino', grupo: 'Treinamentos', titulo: 'Treinamento por link com senha', url: URL_TREINAMENTO, icone: <GraduationCap />, para: 'Gerentes, vendedores, equipe SOLUTION, suporte técnico e Admin Master', resumo: 'Página do treinamento com as telas do sistema explicadas com voz e prova no fim. A pessoa entra com o código e a senha que você gera em Treinamentos.', recursos: ['Curso do gerente, do vendedor, do SOLUTION, do suporte técnico e do Admin Master', 'Telas do sistema com seta e explicação falada', 'Prova no fim; o que a pessoa concluir libera as vendas dela'], entrada: 'Código e senha gerados em Admin Master > Treinamentos (o código e a senha vão junto na mensagem).' },
    { id: 'treino-empresa', grupo: 'Treinamentos', titulo: 'Treinamento dentro do sistema', url: PORTAIS.admin.url, icone: <GraduationCap />, para: 'Administrador, gerente, vendedor e caixa das empresas', resumo: 'Dentro do DATACON o treinamento abre sozinho no primeiro acesso e precisa ser concluído para vender ou abrir o caixa.', recursos: ['Vendedor: vendedor e caixa', 'Gerente: gerente, caixa e vendedor', 'Administrador: os três'], entrada: 'O próprio login do sistema; não precisa de código.' },
    { id: 'hub', grupo: 'Equipe DATACON', titulo: 'NEXUM HUB', url: `${raiz}/nexum-hub/`, icone: <LayoutGrid />, para: 'Equipe NEXUM', resumo: 'Página central com os links de todos os sistemas NEXUM.', recursos: ['NEXUM RH, NexumCell e DATACON', 'Acesso rápido aos portais'], entrada: 'Login da equipe.' },
  ];
}
const textoPortal = (p: Portal) => `${p.titulo}\n\n${p.resumo}\n\nPara: ${p.para}\n\nO que dá para fazer:\n${p.recursos.map((r) => `- ${r}`).join('\n')}\n\nComo entrar: ${p.entrada}\n\nEndereço: ${p.url}`;

/** Janela de um portal: explicação, link e envio pelo WhatsApp ou e-mail. */
function EnviarPortal({ p, aoFechar }: { p: Portal; aoFechar: () => void }) {
  const toast = useToast(), ligado = useEmailLigado();
  const [tel, setTel] = useState(''), [email, setEmail] = useState(''), [assunto, setAssunto] = useState(`${p.titulo} · DATACON`), [texto, setTexto] = useState(textoPortal(p));
  return <Modal xl titulo={p.titulo} sub={p.para} icone={p.icone} aoFechar={aoFechar} rodape={<>
    <button className="btn sec" onClick={() => navigator.clipboard.writeText(texto).then(() => toast('Mensagem copiada'))}><Copy size={16} />Copiar mensagem</button>
    {ligado ? <BotaoAcao classe="btn sec" desabilitado={!email.includes('@')} acao={async () => { await api('enviarEmailCliente', { para: email, assunto, texto }); toast('E-mail enviado'); }}><Mail size={16} />Enviar e-mail agora</BotaoAcao>
      : <a className="btn sec" href={linkEmail(email, assunto, texto)}><Mail size={16} />Enviar por e-mail</a>}
    <a className="btn" href={linkWhats(tel, texto)} target="_blank" rel="noreferrer"><MessageCircle size={16} />Enviar pelo WhatsApp</a></>}>
    <div className="grade g2" style={{ alignItems: 'start' }}>
      <div className="col">
        <div className="cab-ficha"><span className="ava">{p.icone}</span><div style={{ minWidth: 0 }}><b>{p.titulo}</b><div className="peq mut">{p.resumo}</div></div></div>
        <dl className="lista-ficha" style={{ gridTemplateColumns: '120px 1fr' }}><dt>Para quem</dt><dd>{p.para}</dd><dt>Como entrar</dt><dd>{p.entrada}</dd>
          <dt>Endereço</dt><dd><a className="mono" href={p.url} target="_blank" rel="noopener">{p.url}</a></dd></dl>
        <div><div className="secao"><h2>O que dá para fazer</h2></div><ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>{p.recursos.map((r) => <li key={r} className="peq">{r}</li>)}</ul></div>
        <div className="linha"><button className="btn sec sm" onClick={() => navigator.clipboard.writeText(p.url).then(() => toast('Link copiado'))}><Copy size={14} />Copiar link</button><a className="btn sec sm" href={p.url} target="_blank" rel="noopener"><ExternalLink size={14} />Abrir</a></div>
      </div>
      <div className="col">
        <div className="grade g2"><Campo rotulo="WhatsApp (com DDD)"><input className="inp" inputMode="tel" value={tel} onChange={(e) => setTel(mascaraTel(e.target.value))} placeholder="(45) 99999-9999" /></Campo>
          <Campo rotulo="E-mail"><input className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="pessoa@empresa.com" /></Campo></div>
        <Campo rotulo="Assunto do e-mail"><input className="inp" value={assunto} onChange={(e) => setAssunto(e.target.value)} /></Campo>
        <Campo rotulo="Mensagem (pode editar)"><textarea className="inp" rows={13} value={texto} onChange={(e) => setTexto(e.target.value)} /></Campo>
        {p.modelo && <button className="btn sec sm" style={{ alignSelf: 'flex-start' }} onClick={() => { const m = mensagem(p.modelo!); setTexto(m.texto); setAssunto(m.assunto); }}>Usar a mensagem completa de {p.modelo === 'aprovada' ? 'boas-vindas' : 'acesso'}</button>}
      </div>
    </div>
  </Modal>;
}

/** Página do proprietário: todos os links do DATACON, com a explicação de cada portal e envio pronto. */
export function LinksDatacon() {
  const toast = useToast(), [q, setQ] = useState(''), [abrir, setAbrir] = useState<Portal | null>(null);
  const k = q.trim().toLowerCase(), todos = portais().filter((p) => !k || `${p.titulo} ${p.resumo} ${p.para}`.toLowerCase().includes(k));
  const grupos = [...new Set(todos.map((p) => p.grupo))];
  return <div className="col">
    <Topo titulo="Links e mensagens" sub="Endereço de cada portal, com a explicação do que ele faz, pronta para mandar pelo WhatsApp ou por e-mail." acoes={<label className="m2-busca"><Search size={16} /><input placeholder="Procurar portal" value={q} onChange={(e) => setQ(e.target.value)} /></label>} />
    <StatusEmail />
    <div className="card linha" style={{ gap: 12, alignItems: 'center' }}><span className="m2-link-ic" style={{ display: 'grid', placeItems: 'center', color: 'var(--pri)' }}><GraduationCap /></span>
      <div style={{ flex: 1, minWidth: 200 }}><b>Links de treinamento</b><div className="peq mut">O endereço do treinamento está no grupo Treinamentos, abaixo. Para gerar o código e a senha de cada pessoa e mandar por e-mail ou WhatsApp, abra Treinamentos.</div></div>
      <LinkRota className="btn sm" to="/plataforma/treinamentos"><GraduationCap size={14} />Abrir Treinamentos</LinkRota></div>
    {grupos.map((g) => <div key={g} className="col" style={{ gap: 10 }}><div className="secao"><h2>{g}</h2></div>
      <div className="grade g3">{todos.filter((p) => p.grupo === g).map((p) => <div key={p.id} className="card col" style={{ gap: 10 }}>
        <div className="linha" style={{ gap: 12, flexWrap: 'nowrap', alignItems: 'flex-start' }}><span className="m2-link-ic" style={{ display: 'grid', placeItems: 'center', color: 'var(--pri)' }}>{p.icone}</span>
          <div style={{ minWidth: 0 }}><b>{p.titulo}</b><div className="peq mut">{p.resumo}</div></div></div>
        <span className="mono peq" style={{ wordBreak: 'break-all', color: 'var(--pri)' }}>{p.url}</span>
        <div className="linha" style={{ gap: 6, marginTop: 'auto' }}><button className="btn sec sm" onClick={() => navigator.clipboard.writeText(p.url).then(() => toast('Link copiado'))}><Copy size={14} />Copiar</button>
          <a className="btn sec sm" href={p.url} target="_blank" rel="noopener"><ExternalLink size={14} />Abrir</a>
          <button className="btn sm" onClick={() => setAbrir(p)}><Send size={14} />Enviar com explicação</button></div>
      </div>)}</div></div>)}
    {abrir && <EnviarPortal p={abrir} aoFechar={() => setAbrir(null)} />}
  </div>;
}

/** Situação do e-mail automático e os últimos envios. */
function StatusEmail() {
  const [st, setSt] = useState<any>(null);
  useEffect(() => { api('statusEmail').then(setSt).catch(() => null); }, []);
  if (!st) return null;
  if (!st.ligado) return <Aviso tipo="alerta">E-mail automático desligado. Para o DATACON mandar sozinho a confirmação de cadastro, a aprovação e a reprovação, configure o Brevo no servidor (BREVO_API_KEY e BREVO_REMETENTE).</Aviso>;
  return <div className="card col">
    <b>E-mail automático ligado</b>
    <span className="peq mut">Remetente: {st.remetente}. Saem sozinhos: confirmação de cadastro recebido (para a empresa), aviso de nova empresa (para você), boas-vindas ao aprovar e aviso ao reprovar.</span>
    {st.ultimos?.length ? <table className="tab"><thead><tr><th>Quando</th><th>Para</th><th>Assunto</th><th>Situação</th></tr></thead><tbody>
      {st.ultimos.map((e: any, i: number) => <tr key={i}><td className="peq">{new Date(e.em).toLocaleString('pt-BR')}</td><td className="peq">{e.para}</td><td className="peq">{e.assunto}</td><td className="peq">{e.ok ? 'Enviado' : 'Falhou: ' + (e.erro || '')}</td></tr>)}
    </tbody></table> : <span className="peq mut">Nenhum e-mail enviado ainda.</span>}
  </div>;
}
