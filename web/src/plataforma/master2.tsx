/**
 * ADMIN MASTER — telas profissionais: solicitações de empresas, empresas e assinaturas (ficha com a equipe e os
 * logins, reenvio de acesso), liberação de usuários, planos (com o site de vendas), auditoria legível e logs técnicos.
 */
import { RAMOS, ramoDe } from '@nucleo/ramos';
import { useEffect, useMemo, useState, ReactNode } from 'react';
import { collection, doc, query, orderBy, limit, where } from 'firebase/firestore';
import { ScrollText, Building2, Users, KeyRound, Mail, Phone, Search, ShieldCheck, Store, CheckCircle2, XCircle, Clock, ExternalLink, Globe, Star, AlertTriangle, Activity, LogIn, Send, Copy } from 'lucide-react';
import { db, api } from '../fb';
import { useLista, useDoc } from '../dados';
import { Abas } from '../ui';
import { ControleEmpresa, ModalBloqueio } from './controle';
import { Kpi as KpiN } from '../ui';
import { Topo, Aviso, Modal, Campo, BotaoAcao, SeloStatus, fmtData, fmtCnpj, fmtCpf, fmtTel, brl, useToast, codigoEmpresa } from '../ui';
import { EnviarMensagem, Destino, LINKS } from './links';

const R = (c: string) => collection(db, 'plataforma', 'registro', c);
const Carregando = () => <p className="mut">Carregando…</p>;
const iniciais = (n: string) => String(n || '?').replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '?';
const CORES = ['#1D4ED8', '#7C3AED', '#0E7490', '#B45309', '#15803D', '#BE185D', '#4338CA', '#0F766E'];
const cor = (n: string) => CORES[[...String(n || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % CORES.length];
export const Av = ({ nome, t = 40 }: { nome: string; t?: number }) => <span className="am-avatar" style={{ background: cor(nome), width: t, height: t, fontSize: t * .36 }}>{iniciais(nome)}</span>;
export const Kpi = ({ r, v, sub, cor: c, ic }: { r: string; v: ReactNode; sub?: string; cor?: string; ic?: ReactNode }) => <div className="card m2-kpi" style={{ borderLeftColor: c || 'var(--linha)' }}>
  <div className="linha entre"><span>{r}</span>{ic && <i style={{ color: c }}>{ic}</i>}</div><b style={{ color: c }}>{v}</b>{sub && <small>{sub}</small>}</div>;
const Kv = ({ k, v }: { k: string; v: ReactNode }) => <div className="m2-kv"><span>{k}</span><b>{v || '—'}</b></div>;
const dias = (ms: number) => { const d = Math.floor((Date.now() - ms) / 864e5); return d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`; };

// ====================================================================================================== solicitações
export function Solicitacoes() {
  const [filtro, setFiltro] = useState('PENDENTE'), [q, setQ] = useState('');
  const { itens, erro } = useLista(query(R('solicitacoes'), where('status', '==', filtro), orderBy('criadoEm', 'desc'), limit(200)), [filtro]);
  const pend = useLista(query(R('solicitacoes'), where('status', '==', 'PENDENTE'), limit(200))).itens || [];
  const [sel, setSel] = useState<any>(null), [boas, setBoas] = useState<Destino | null>(null), [env, setEnv] = useState(false);
  const k = q.trim().toLowerCase(), l = (itens || []).filter((s: any) => !k || `${s.nomeFantasia} ${s.razaoSocial} ${s.cnpj} ${s.cidade} ${s.responsavel?.nome}`.toLowerCase().includes(k));
  const antiga = pend.length ? Math.min(...pend.map((s: any) => s.criadoEm || Date.now())) : 0;
  return <div className="col">
    <Topo titulo="Solicitações de empresas" sub="Empresas que pediram para usar o DATACON. Confira a identificação, aprove (o sistema cria a empresa e manda as boas-vindas) ou reprove com o motivo."
      acoes={<><button className="btn sec" onClick={() => navigator.clipboard.writeText(LINKS().cadastro)}><Copy size={15} />Copiar link de cadastro</button><button className="btn" onClick={() => setEnv(true)}><Send size={15} />Enviar link de cadastro</button></>} />
    <div className="grade g4"><Kpi r="Aguardando análise" v={pend.length} cor={pend.length ? '#D97706' : '#16A34A'} ic={<Clock size={18} />} sub={antiga ? `a mais antiga chegou ${dias(antiga)}` : 'nada pendente'} />
      <Kpi r="Lojas pedidas (pendentes)" v={pend.reduce((s: number, x: any) => s + (Number(x.qtdLojas) || 0), 0)} ic={<Store size={18} />} sub="somando os pedidos" />
      <Kpi r="Link de cadastro" v={<span style={{ fontSize: 14 }}>pronto para enviar</span>} ic={<Globe size={18} />} sub="WhatsApp ou e-mail" /><Kpi r="Situação" v={filtro === 'PENDENTE' ? 'Pendentes' : filtro === 'APROVADA' ? 'Aprovadas' : 'Reprovadas'} sub={`${l.length} na lista`} /></div>
    <div className="linha entre"><div className="abas" style={{ maxWidth: 420 }}>{[['PENDENTE', `Pendentes (${pend.length})`], ['APROVADA', 'Aprovadas'], ['REPROVADA', 'Reprovadas']].map(([k2, t]) => <button key={k2} className={filtro === k2 ? 'on' : ''} onClick={() => setFiltro(k2)}>{t}</button>)}</div>
      <label className="m2-busca"><Search size={16} /><input placeholder="Empresa, CNPJ, cidade ou responsável" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    {!itens ? <Carregando /> : !l.length ? <div className="card vazio">Nenhuma solicitação {filtro === 'PENDENTE' ? 'aguardando análise' : 'nesta situação'}.</div>
      : <div className="m2-cards">{l.map((s: any) => <div key={s.id} className="card m2-sol" onClick={() => s.status === 'PENDENTE' && setSel(s)} style={{ cursor: s.status === 'PENDENTE' ? 'pointer' : 'default' }}>
        <div className="linha" style={{ gap: 12, flexWrap: 'nowrap' }}><Av nome={s.nomeFantasia || s.razaoSocial} t={46} /><div className="col" style={{ gap: 2, minWidth: 0, flex: 1 }}><b style={{ fontSize: 16 }}>{s.nomeFantasia || s.razaoSocial}</b><span className="peq mut">{s.origem === 'SITE' ? 'Pedido pelo site de vendas' : s.razaoSocial}</span><span className="peq mono">{fmtCnpj(s.cnpj)}</span></div>
          <span className={'selo ' + (s.status === 'PENDENTE' ? 'alerta' : s.status === 'APROVADA' ? 'ok' : 'erro')}>{s.status === 'PENDENTE' ? 'Aguardando' : s.status === 'APROVADA' ? `Aprovada · ${codigoEmpresa(s.tenantId)}` : 'Reprovada'}</span></div>
        <div className="m2-grade3"><Kv k="Cidade" v={s.cidade ? `${s.cidade}/${s.uf}` : s.origem === 'SITE' ? 'informa no 1º acesso' : ''} /><Kv k="Lojas" v={s.qtdLojas} /><Kv k="Plano desejado" v={s.planoDesejado} /><Kv k="Ramo" v={RAMOS[ramoDe(s.ramo)].nome} /><Kv k="Responsável" v={s.responsavel?.nome} /><Kv k="Contato" v={s.responsavel?.telefone ? fmtTel(s.responsavel.telefone) : s.responsavel?.email} /><Kv k="Enviada" v={`${fmtData(s.criadoEm).slice(0, 10)} (${dias(s.criadoEm)})`} /></div>
        {s.status === 'REPROVADA' && s.motivo && <Aviso tipo="erro">Motivo: {s.motivo}</Aviso>}
        {s.status === 'PENDENTE' && <div className="linha fim"><button className="btn">Analisar</button></div>}
        {s.status === 'APROVADA' && s.origem === 'SITE' && <div className="linha fim" onClick={(e) => e.stopPropagation()}><ReenviarAcesso id={s.id} /></div>}</div>)}</div>}
    {env && <EnviarMensagem modelo="cadastro" aoFechar={() => setEnv(false)} />}
    {boas && <EnviarMensagem modelo="aprovada" destino={boas} aoFechar={() => setBoas(null)} />}
    {sel && <AnalisarSolicitacao s={sel} aoFechar={() => setSel(null)} aprovada={(d) => { setSel(null); setBoas(d); }} />}
  </div>;
}
/** Como o acesso chegou ao cliente do site (a senha nunca aparece para a plataforma). */
function textoAcesso(r: any): string {
  if (r.acesso === 'PROVISORIA') return 'Matrícula e senha provisória enviadas para o e-mail do cliente.';
  if (r.acesso === 'SENHA_ATUAL') return 'Acesso enviado: o cliente já tinha login e usa a senha dele.';
  if (r.acesso === 'LINK_SENHA') return 'O e-mail automático do DATACON está desligado: o cliente recebeu do Firebase o link para criar a senha.';
  return `O acesso NÃO foi enviado${r.emailErro ? ` (${r.emailErro})` : ''}. Ligue o e-mail automático e use Reenviar acesso, ou peça ao cliente para tocar em "Esqueci a senha" com o e-mail dele.`;
}
function ReenviarAcesso({ id }: { id: string }) {
  const toast = useToast();
  return <BotaoAcao classe="btn sec sm" confirmar="Reenviar o acesso? Uma senha provisória nova vai só para o e-mail do cliente e a anterior deixa de valer." acao={async () => { const r = await api('reenviarAcessoSite', { solicitacaoId: id }); toast(textoAcesso(r), !r.emailEnviado); }}><Send size={14} />Reenviar acesso</BotaoAcao>;
}
function AnalisarSolicitacao({ s, aoFechar, aprovada }: { s: any; aoFechar: () => void; aprovada: (d: Destino) => void }) {
  const toast = useToast(), [motivo, setMotivo] = useState(''), [conf, setConf] = useState<Record<string, boolean>>({});
  const site = s.origem === 'SITE';
  const CHECK = site ? [['cnpj', 'CNPJ confere com o nome da empresa (consulta na Receita)'], ['resp', 'Telefone e e-mail conferidos']] : [['cnpj', 'CNPJ confere com a razão social (consulta na Receita)'], ['resp', 'Responsável e contato conferidos'], ['endereco', 'Cidade/UF conferem com o CNPJ']];
  const MOT = ['CNPJ inválido ou inativo na Receita', 'Dados do responsável não conferem', 'Empresa já cadastrada', 'Atividade fora do segmento atendido', 'Não conseguimos contato com o responsável'];
  return <Modal larga titulo={`Analisar · ${s.nomeFantasia || s.razaoSocial}`} aoFechar={aoFechar} rodape={<>
    <BotaoAcao classe="btn perigo" desabilitado={motivo.trim().length < 5} confirmar="Reprovar a solicitação? A empresa recebe o motivo." acao={async () => { await api('reprovarEmpresa', { solicitacaoId: s.id, motivo }); toast('Solicitação reprovada'); aoFechar(); }}><XCircle size={16} />Reprovar</BotaoAcao>
    <BotaoAcao desabilitado={CHECK.some(([k]) => !conf[k])} acao={async () => { const r = await api('aprovarEmpresa', { solicitacaoId: s.id }); toast(`Aprovada. Empresa código ${codigoEmpresa(r.tid)} criada.${site ? ' ' + textoAcesso(r) : r.emailEnviado ? ' E-mail de boas-vindas enviado.' : ''}`, site && !r.emailEnviado); aprovada({ nome: s.responsavel?.nome, empresa: s.nomeFantasia || s.razaoSocial, telefone: s.responsavel?.telefone, email: s.responsavel?.email, ...(site ? { acesso: r.acesso === 'SENHA_ATUAL' ? 'SENHA_ATUAL' : 'ENVIADO', matricula: r.matricula || undefined } : {}) }); }}><CheckCircle2 size={16} />Aprovar e criar a empresa</BotaoAcao></>}>
    <div className="m2-duas">
      <div className="col">
        <div className="m2-sec"><h4><Building2 size={14} /> Empresa</h4><Kv k="Razão social" v={s.razaoSocial} /><Kv k="Nome fantasia" v={s.nomeFantasia} /><Kv k="CNPJ" v={<span className="linha" style={{ gap: 6 }}>{fmtCnpj(s.cnpj)}<a className="peq" target="_blank" rel="noopener" href={`https://casadosdados.com.br/solucao/cnpj?q=${String(s.cnpj).replace(/\D/g, '')}`}>consultar <ExternalLink size={11} /></a></span>} /><Kv k="Cidade" v={s.cidade ? `${s.cidade}/${s.uf}` : s.origem === 'SITE' ? 'informa no 1º acesso' : ''} /><Kv k="Lojas informadas" v={s.qtdLojas} /><Kv k="Plano desejado" v={s.planoDesejado} /></div>
        <div className="m2-sec"><h4><Users size={14} /> Responsável</h4><Kv k="Nome" v={s.responsavel?.nome} /><Kv k="CPF" v={fmtCpf(s.responsavel?.cpf)} /><Kv k="E-mail" v={s.responsavel?.email && <a href={`mailto:${s.responsavel.email}`}>{s.responsavel.email}</a>} /><Kv k="WhatsApp" v={s.responsavel?.telefone && <a target="_blank" rel="noopener" href={`https://wa.me/55${String(s.responsavel.telefone).replace(/\D/g, '')}`}>{fmtTel(s.responsavel.telefone)}</a>} /><Kv k="Enviada em" v={fmtData(s.criadoEm)} /></div>
      </div>
      <div className="col">
        <div className="m2-sec"><h4><ShieldCheck size={14} /> Conferência antes de aprovar</h4>{CHECK.map(([k, t]) => <label key={k} className="linha peq" style={{ gap: 8, padding: '4px 0' }}><input type="checkbox" checked={!!conf[k]} onChange={(e) => setConf({ ...conf, [k]: e.target.checked })} />{t}</label>)}
          <span className="peq mut">{site ? 'Ao aprovar, o sistema cria a empresa, o código e o login do dono, e manda só para o e-mail dele a matrícula e uma senha provisória (você não vê a senha). No primeiro acesso ele cria a senha e informa endereço, lojas e funcionários.' : 'Ao aprovar, o sistema cria a empresa, o código, o acesso do administrador e manda o e-mail de boas-vindas.'}</span></div>
        <div className="m2-sec"><h4><XCircle size={14} /> Para reprovar</h4><div className="am-chips">{MOT.map((m) => <button key={m} className={motivo === m ? 'on' : ''} onClick={() => setMotivo(m)}>{m}</button>)}</div>
          <Campo rotulo="Motivo (vai para a empresa)"><textarea className="inp" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo></div>
      </div></div></Modal>;
}

// ====================================================================================================== empresas e assinaturas
export function Empresas() {
  const { itens, erro } = useLista(query(R('empresas'), orderBy('criadoEm', 'desc'), limit(500)));
  const planos = useLista(query(R('planos'), orderBy('nome'))).itens || [];
  const [bloq, setBloq] = useState<any>(null);
  const [q, setQ] = useState(''), [f, setF] = useState(''), [ficha, setFicha] = useState<string | null>(null), [ass, setAss] = useState<any>(null), [sit, setSit] = useState<any>(null), [motivo, setMotivo] = useState(''), toast = useToast();
  const todos = itens || [], k = q.trim().toLowerCase();
  const FIL: Record<string, (e: any) => boolean> = { '': () => true, ATIVA: (e) => e.situacao === 'ATIVA', SUSPENSA: (e) => e.situacao !== 'ATIVA', ATRASADA: (e) => ['ATRASADA', 'PENDENTE'].includes(e.assinatura?.situacao), SEM: (e) => !e.plano };
  const l = todos.filter(FIL[f]).filter((e: any) => !k || `${e.nomeFantasia} ${e.razaoSocial} ${e.cnpj} ${e.cidade} ${codigoEmpresa(e.tenantId, e.codigo)} ${e.idEmpresa || ''} ${e.responsavelNome}`.toLowerCase().includes(k));
  const mrr = todos.filter((e: any) => e.situacao === 'ATIVA' && ['EM_DIA', 'PENDENTE', 'ATRASADA'].includes(e.assinatura?.situacao)).reduce((s: number, e: any) => s + (Number(e.assinatura?.valor) || 0), 0);
  return <div className="col">
    <Topo titulo="Empresas e assinaturas" sub="Todas as empresas, o plano, a assinatura e a equipe de cada uma. Abra a ficha para ver os logins, a matrícula de cada pessoa e reenviar o acesso." />
    <div className="grade g4"><Kpi r="Empresas" v={todos.length} ic={<Building2 size={18} />} sub={`${todos.filter(FIL.ATIVA).length} ativas`} /><Kpi r="Receita mensal (planos)" v={brl(mrr)} cor="#1D4ED8" ic={<Star size={18} />} sub="assinaturas em vigor" />
      <Kpi r="Assinatura pendente/atrasada" v={todos.filter(FIL.ATRASADA).length} cor={todos.filter(FIL.ATRASADA).length ? '#D97706' : undefined} ic={<Clock size={18} />} /><Kpi r="Suspensas" v={todos.filter(FIL.SUSPENSA).length} cor={todos.filter(FIL.SUSPENSA).length ? '#B91C1C' : undefined} ic={<AlertTriangle size={18} />} /></div>
    <div className="linha entre"><div className="abas">{[['', 'Todas'], ['ATIVA', 'Ativas'], ['ATRASADA', 'Assinatura pendente'], ['SUSPENSA', 'Suspensas'], ['SEM', 'Sem plano']].map(([k2, t]) => <button key={k2} className={f === k2 ? 'on' : ''} onClick={() => setF(k2)}>{t}</button>)}</div>
      <label className="m2-busca"><Search size={16} /><input placeholder="Código, nome, CNPJ, cidade ou responsável" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <div className="card" style={{ padding: 0 }}>{!itens ? <Carregando /> : !l.length ? <div className="vazio">Nenhuma empresa.</div> : <div className="rolagem"><table className="tab"><thead><tr><th>Código</th><th>Empresa</th><th>Responsável</th><th>Plano e assinatura</th><th>Uso</th><th>Situação</th><th></th></tr></thead><tbody>
      {l.map((e: any) => <tr key={e.id} className="clic" onClick={() => setFicha(e.tenantId)}><td className="mono"><b>{codigoEmpresa(e.tenantId, e.codigo)}</b>{e.idEmpresa && <div className="peq mut">{e.idEmpresa}</div>}</td>
        <td><div className="linha" style={{ gap: 10, flexWrap: 'nowrap' }}><Av nome={e.nomeFantasia || e.razaoSocial} t={34} /><div><b>{e.nomeFantasia || e.razaoSocial}</b>{e.demo && <span className="selo azul" style={{ marginLeft: 6 }}>Teste</span>}<div className="peq mut">{fmtCnpj(e.cnpj)} · {e.cidade}/{e.uf}</div></div></div></td>
        <td className="peq">{e.responsavelNome || '—'}<div className="mut">{e.responsavelTelefone ? fmtTel(e.responsavelTelefone) : e.responsavelEmail}</div></td>
        <td>{e.plano || <span className="mut">Sem plano</span>}<div><SeloStatus s={e.assinatura?.situacao || 'SEM_PLANO'} /> {e.assinatura?.valor ? <span className="peq">{brl(e.assinatura.valor)}/mês · dia {e.assinatura.diaVencimento || '—'}</span> : null}</div></td>
        <td className="peq">{e.qtdLojas || 0}{e.limiteLojas ? '/' + e.limiteLojas : ''} lojas<br />{e.qtdUsuarios || 0}{e.limiteUsuarios ? '/' + e.limiteUsuarios : ''} usuários</td>
        <td><SeloStatus s={e.situacao} /></td>
        <td onClick={(x) => x.stopPropagation()}><div className="linha fim" style={{ gap: 4 }}><button className="btn sm" onClick={() => setFicha(e.tenantId)}>Ficha</button><button className="btn sec sm" onClick={() => setAss({ tenantId: e.tenantId, nome: e.nomeFantasia || e.razaoSocial, planoId: e.planoId || '', sit: e.assinatura?.situacao || 'PENDENTE', valor: e.assinatura?.valor ?? '', dia: e.assinatura?.diaVencimento || 10 })}>Assinatura</button>
          <button className={'btn sm ' + (e.situacao === 'ATIVA' ? 'perigo' : 'sec')} onClick={() => setBloq({ acao: 'EMPRESA', ativar: e.situacao !== 'ATIVA', tid: e.tenantId, nome: e.nomeFantasia || e.razaoSocial })}>{e.situacao === 'ATIVA' ? 'Bloquear' : 'Liberar'}</button></div></td></tr>)}
    </tbody></table></div>}</div>
    {ficha && <FichaEmpresa tid={ficha} aoFechar={() => setFicha(null)} />}
    {bloq && <ModalBloqueio a={bloq} aoFechar={() => setBloq(null)} aoFeito={() => { setBloq(null); toast('Situação alterada'); }} />}
    {sit && <Modal titulo={(sit.situacao === 'ATIVA' ? 'Suspender ' : 'Reativar ') + (sit.nomeFantasia || sit.razaoSocial)} aoFechar={() => setSit(null)} rodape={
      <BotaoAcao classe={sit.situacao === 'ATIVA' ? 'btn perigo' : 'btn'} desabilitado={motivo.trim().length < 5} acao={async () => { await api('alterarSituacaoEmpresa', { tenantId: sit.tenantId, situacao: sit.situacao === 'ATIVA' ? 'SUSPENSA' : 'ATIVA', motivo }); toast('Situação alterada'); setSit(null); }}>Confirmar</BotaoAcao>}>
      {sit.situacao === 'ATIVA' && <Aviso tipo="alerta">Com o ambiente suspenso, nenhum usuário da empresa consegue acessar o DATACON até a reativação. A empresa é notificada.</Aviso>}
      <div style={{ marginTop: 12 }}><Campo rotulo="Motivo (conforme o contrato)"><textarea className="inp" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo></div></Modal>}
    {ass && <Modal titulo={`Assinatura · ${ass.nome}`} aoFechar={() => setAss(null)} rodape={<BotaoAcao acao={async () => { await api('definirAssinatura', { tenantId: ass.tenantId, planoId: ass.planoId || null, situacao: ass.sit, valor: Number(ass.valor) || 0, diaVencimento: Number(ass.dia) }); toast('Assinatura salva'); setAss(null); }}>Salvar</BotaoAcao>}>
      <div className="col"><span className="peq mut">Escolha o plano:</span>
        <div className="m2-planos-mini">{planos.filter((p: any) => p.ativo !== false).map((p: any) => <button key={p.id} className={ass.planoId === p.id ? 'on' : ''} onClick={() => setAss({ ...ass, planoId: p.id, valor: p.valorMensal })}><b>{p.nome}</b><span>{brl(p.valorMensal)}/mês</span></button>)}<button className={!ass.planoId ? 'on' : ''} onClick={() => setAss({ ...ass, planoId: '' })}><b>Sem plano</b><span>cortesia/teste</span></button></div>
        <div className="grade g3"><Campo rotulo="Situação"><select className="inp" value={ass.sit} onChange={(e) => setAss({ ...ass, sit: e.target.value })}>{[['EM_DIA', 'Em dia'], ['PENDENTE', 'Pendente'], ['ATRASADA', 'Atrasada'], ['CORTESIA', 'Cortesia'], ['CANCELADA', 'Cancelada']].map(([k2, t]) => <option key={k2} value={k2}>{t}</option>)}</select></Campo>
          <Campo rotulo="Valor mensal (R$)"><input className="inp" type="number" step="0.01" value={ass.valor} onChange={(e) => setAss({ ...ass, valor: e.target.value })} /></Campo>
          <Campo rotulo="Dia do vencimento"><input className="inp" type="number" min={1} max={28} value={ass.dia} onChange={(e) => setAss({ ...ass, dia: e.target.value })} /></Campo></div>
        <span className="peq mut">As mensalidades são geradas sozinhas pela régua de cobrança (Mensalidades), com boleto pelo Asaas quando ligado.</span></div></Modal>}
  </div>;
}

/** Ficha completa da empresa: dados, assinatura, lojas e a equipe com login e matrícula (sem senha), com reenvio de acesso. */
export function FichaEmpresa({ tid, aoFechar }: { tid: string; aoFechar: () => void }) {
  const toast = useToast(), [f, setF] = useState<any>(null), [aba, setAba] = useState<'equipe' | 'dados' | 'lojas' | 'controle'>('equipe'), [env, setEnv] = useState<any>(null), [pap, setPap] = useState('');
  useEffect(() => { api('fichaEmpresaPlataforma', { tid }).then(setF).catch((e) => { toast(e.message, true); aoFechar(); }); }, [tid]);
  const e = f?.empresa, eq: any[] = (f?.equipe || []).filter((u: any) => !pap || u.papel === pap);
  return <Modal xl titulo={e ? e.nome : 'Carregando a ficha…'} sub={e ? `Código ${e.codigo} · ${fmtCnpj(e.cnpj)}` : undefined} icone={<Building2 />} aoFechar={aoFechar}>
    {!f ? <Carregando /> : <div className="col">
      <div className="m2-ficha-top"><Av nome={e.nome} t={56} /><div className="col" style={{ gap: 2, flex: 1 }}><b style={{ fontSize: 18 }}>{e.nome}</b><span className="peq mut">{e.razaoSocial} · {fmtCnpj(e.cnpj)} · {e.cidade}/{e.uf}</span>
        <span className="linha" style={{ gap: 6 }}><SeloStatus s={e.situacao} />{e.bloqueioVendas && <span className="selo erro">Vendas bloqueadas</span>}<span className="selo azul">{e.plano || 'Sem plano'}</span>{e.assinatura?.valor ? <span className="selo">{brl(e.assinatura.valor)}/mês</span> : null}</span></div>
        <div className="grade g3" style={{ minWidth: 330 }}><Kpi r="Pessoas" v={f.equipe.filter((u: any) => !u.removido).length} /><Kpi r="Lojas" v={f.lojas.length} /><Kpi r="Desde" v={<span style={{ fontSize: 14 }}>{e.criadoEm ? fmtData(e.criadoEm).slice(0, 10) : '—'}</span>} /></div></div>
      <Abas valor={aba} aoMudar={setAba} opcoes={[{ k: 'equipe', t: 'Equipe e logins', n: f.equipe.length }, { k: 'dados', t: 'Dados e responsável' }, { k: 'lojas', t: 'Lojas', n: f.lojas.length }, { k: 'controle', t: 'Bloqueios' }]} />
      {aba === 'controle' && <ControleEmpresa tid={tid} />}
      {aba === 'equipe' && <>
        <div className="linha entre"><div className="am-chips">{[['', 'Todos'], ['ADMIN', 'Administradores'], ['GERENTE', 'Gerentes'], ['VENDEDOR', 'Vendedores'], ['CAIXA', 'Caixa']].map(([k, t]) => <button key={k} className={pap === k ? 'on' : ''} onClick={() => setPap(k)}>{t}</button>)}</div><span className="peq mut">Senhas não aparecem: use “Reenviar acesso” para a pessoa criar uma nova.</span></div>
        <div className="rolagem"><table className="tab"><thead><tr><th>Pessoa</th><th>Perfil</th><th>Matrícula</th><th>Login</th><th>Contato</th><th>Último acesso</th><th>Situação</th><th></th></tr></thead><tbody>
          {eq.map((u: any) => <tr key={u.uid} style={{ opacity: u.removido ? .5 : 1 }}><td><div className="linha" style={{ gap: 8, flexWrap: 'nowrap' }}><Av nome={u.nome} t={30} /><b>{u.nome}</b></div></td><td>{u.papelNome}{u.lojas ? <div className="peq mut">{u.lojas} loja(s)</div> : null}</td>
            <td className="mono"><b>{u.matricula || '—'}</b></td><td className="peq">{u.login}{u.doisFatores && <div style={{ color: '#15803D' }}><ShieldCheck size={11} /> autenticador ativo</div>}</td>
            <td className="peq">{u.email && <div><Mail size={11} /> {u.email}</div>}{u.telefone && <div><Phone size={11} /> {fmtTel(u.telefone)}</div>}</td>
            <td className="peq">{u.ultimoAcesso ? fmtData(u.ultimoAcesso).slice(0, 16) : <span className="mut">nunca entrou</span>}</td>
            <td>{u.removido ? <span className="selo">Removido</span> : u.status === 'BLOQUEADO' || u.contaBloqueada ? <span className="selo erro">Bloqueado</span> : <span className="selo ok">Ativo</span>}</td>
            <td>{!u.removido && u.status !== 'BLOQUEADO' && <BotaoAcao classe="btn sm sec" acao={async () => setEnv({ ...(await api('reenviarAcessoMembro', { tid, uid: u.uid })), nome: u.nome })}><KeyRound size={13} />Reenviar acesso</BotaoAcao>}</td></tr>)}
        </tbody></table></div></>}
      {aba === 'dados' && <div className="m2-duas"><div className="m2-sec"><h4>Empresa</h4><Kv k="Razão social" v={e.razaoSocial} /><Kv k="CNPJ" v={fmtCnpj(e.cnpj)} /><Kv k="Cidade" v={`${e.cidade}/${e.uf}`} /><Kv k="Código" v={e.codigo} /><Kv k="Plano" v={e.plano} /><Kv k="Assinatura" v={e.assinatura ? `${e.assinatura.situacao || ''} · ${brl(e.assinatura.valor)} · dia ${e.assinatura.diaVencimento || '—'}` : ''} /></div>
        <div className="m2-sec"><h4>Responsável</h4><Kv k="Nome" v={e.responsavel.nome} /><Kv k="E-mail" v={e.responsavel.email && <a href={`mailto:${e.responsavel.email}`}>{e.responsavel.email}</a>} /><Kv k="WhatsApp" v={e.responsavel.telefone && <a target="_blank" rel="noopener" href={`https://wa.me/55${e.responsavel.telefone}`}>{fmtTel(e.responsavel.telefone)}</a>} />{e.bloqueioVendas && <Aviso tipo="erro">Vendas bloqueadas: {e.bloqueioVendas.motivo}</Aviso>}</div></div>}
      {aba === 'lojas' && <div className="rolagem"><table className="tab"><thead><tr><th>Código</th><th>Loja</th><th>Situação</th></tr></thead><tbody>{f.lojas.map((l: any) => <tr key={l.id}><td className="mono">{l.codigo}</td><td>{l.nome}</td><td><SeloStatus s={l.situacao || 'ATIVA'} /></td></tr>)}</tbody></table></div>}
      <span className="peq mut">A consulta à ficha fica registrada na auditoria da empresa.</span>
    </div>}
    {env && <AcessoReenviado r={env} aoFechar={() => setEnv(null)} />}
  </Modal>;
}
export function AcessoReenviado({ r, aoFechar }: { r: any; aoFechar: () => void }) {
  const toast = useToast();
  return <Modal titulo={`Acesso de ${r.nome || ''}`} aoFechar={aoFechar}><div className="col">
    {r.emailEnviado ? <Aviso tipo="ok">Enviamos o acesso por e-mail para <b>{r.email}</b>.</Aviso> : <Aviso tipo="alerta">{r.emailErro || 'O e-mail não foi enviado.'}</Aviso>}
    <div className="m2-sec"><Kv k="Matrícula" v={<span className="mono">{r.matricula}</span>} /><Kv k="Link de nova senha" v={<span className="peq">{r.emailEnviado ? 'enviado só para o e-mail do cadastro, válido por 1 hora' : 'não enviado'}</span>} /></div>
    <textarea className="inp" rows={8} readOnly value={r.mensagem} />
    <div className="linha">{r.telefone && <a className="btn" target="_blank" rel="noopener" href={`https://wa.me/55${String(r.telefone).replace(/^55/, '')}?text=${encodeURIComponent(r.mensagem)}`}><Phone size={15} />Enviar pelo WhatsApp</a>}
      <button className="btn sec" onClick={() => navigator.clipboard.writeText(r.mensagem).then(() => toast('Mensagem copiada'))}><Copy size={15} />Copiar</button></div></div></Modal>;
}

// ====================================================================================================== liberação de usuários
export function AprovacoesUsuarios() {
  const { itens, erro } = useLista(query(collection(db, 'plataforma', 'config', 'aprovacoesUsuarios'), where('status', '==', 'PENDENTE'), limit(200)));
  const cfg = useDoc(doc(db, 'plataforma', 'config')), toast = useToast(), [rep, setRep] = useState<any>(null), [mot, setMot] = useState(''), [sel, setSel] = useState<string[]>([]);
  const l = (itens || []).sort((a: any, b: any) => (a.em || 0) - (b.em || 0));
  const porEmp = useMemo(() => { const m: Record<string, any[]> = {}; l.forEach((a: any) => (m[a.empresaNome || a.tenantId] ??= []).push(a)); return Object.entries(m); }, [itens]);
  const PAP: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor', CAIXA: 'Caixa', FINANCEIRO: 'Financeiro' };
  return <div className="col">
    <Topo titulo="Liberação de usuários" sub="Novos gerentes, vendedores e caixas cadastrados pelas empresas aguardando a liberação da plataforma. Você vê só o nome, o perfil e a empresa." acoes={sel.length > 0 && <BotaoAcao acao={async () => { for (const id of sel) await api('aprovarUsuarioPlataforma', { id, aprovar: true }); toast(`${sel.length} liberado(s)`); setSel([]); }}><CheckCircle2 size={15} />Liberar {sel.length} selecionado(s)</BotaoAcao>} />
    {cfg && !cfg.aprovarUsuariosEmpresas && <Aviso>Esta etapa está desligada: os usuários são liberados só pela própria empresa. Ligue em Configurações.</Aviso>}
    <div className="grade g3"><Kpi r="Aguardando" v={l.length} cor={l.length ? '#D97706' : '#16A34A'} ic={<Clock size={18} />} /><Kpi r="Empresas" v={porEmp.length} ic={<Building2 size={18} />} /><Kpi r="Mais antigo" v={<span style={{ fontSize: 15 }}>{l[0] ? dias(l[0].em) : '—'}</span>} /></div>
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    {!itens ? <Carregando /> : !l.length ? <div className="card vazio"><CheckCircle2 size={30} color="#16A34A" /><br />Ninguém aguardando liberação.</div> : porEmp.map(([emp, us]) => <div key={emp} className="card col">
      <div className="linha entre"><div className="linha" style={{ gap: 10 }}><Av nome={emp} t={34} /><b>{emp}</b><span className="mono mut peq">{codigoEmpresa(us[0].tenantId)}</span></div>
        <label className="linha peq"><input type="checkbox" checked={us.every((u) => sel.includes(u.id))} onChange={(e) => setSel(e.target.checked ? [...new Set([...sel, ...us.map((u) => u.id)])] : sel.filter((x) => !us.some((u) => u.id === x)))} /> selecionar todos</label></div>
      {us.map((a: any) => <div key={a.id} className="m2-lib"><input type="checkbox" checked={sel.includes(a.id)} onChange={(e) => setSel(e.target.checked ? [...sel, a.id] : sel.filter((x) => x !== a.id))} /><Av nome={a.nome} t={32} /><div style={{ flex: 1 }}><b>{a.nome}</b><div className="peq mut">{PAP[a.papel] || a.papel} · pedido {dias(a.em)} ({fmtData(a.em).slice(0, 16)})</div></div>
        <button className="btn perigo sm" onClick={() => { setRep(a); setMot(''); }}>Reprovar</button><BotaoAcao classe="btn sm" acao={async () => { await api('aprovarUsuarioPlataforma', { id: a.id, aprovar: true }); toast(`${a.nome} liberado. A empresa gera o link de ativação.`); }}>Liberar</BotaoAcao></div>)}
    </div>)}
    {rep && <Modal titulo={`Reprovar ${rep.nome}`} aoFechar={() => setRep(null)} rodape={<BotaoAcao classe="btn perigo" desabilitado={mot.trim().length < 3} acao={async () => { await api('aprovarUsuarioPlataforma', { id: rep.id, aprovar: false, motivo: mot }); toast('Reprovado'); setRep(null); }}>Reprovar</BotaoAcao>}>
      <div className="col"><div className="am-chips">{['Pessoa não identificada pela empresa', 'Cadastro duplicado', 'Perfil incompatível', 'Pedido da empresa'].map((m) => <button key={m} className={mot === m ? 'on' : ''} onClick={() => setMot(m)}>{m}</button>)}</div><Campo rotulo="Motivo (a empresa recebe)"><textarea className="inp" value={mot} onChange={(e) => setMot(e.target.value)} /></Campo></div></Modal>}
  </div>;
}

// ====================================================================================================== planos + site de vendas
export const URL_SITE = 'https://nexumrh.github.io/nexum-hub/datacon/';
export function Planos() {
  const { itens } = useLista(query(R('planos'), orderBy('nome'))), toast = useToast(), [f, setF] = useState<any>(null);
  const l = (itens || []).slice().sort((a: any, b: any) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || (a.valorMensal || 0) - (b.valorMensal || 0));
  const novo = () => setF({ nome: '', valorMensal: '', valorAnual: '', limiteLojas: '', limiteUsuarios: '', descricao: '', recursos: '', selo: '', ordem: l.length + 1, destaque: false, noSite: true, ativo: true });
  return <div className="col">
    <Topo titulo="Planos e site de vendas" sub="Os planos ativos marcados “no site” aparecem no site de vendas do DATACON, com o preço, os recursos e o botão de contratar (que leva ao cadastro da empresa)."
      acoes={<><a className="btn sec" href={URL_SITE} target="_blank" rel="noopener"><Globe size={15} />Abrir o site de vendas</a><BotaoAcao classe="btn sec" acao={async () => { const r = await api('publicarSite'); toast(`${r.planos} plano(s) publicados no site`); }}>Atualizar o site</BotaoAcao><button className="btn" onClick={novo}>Novo plano</button></>} />
    {!itens ? <Carregando /> : !l.length ? <div className="card vazio">Nenhum plano cadastrado. Crie 3 planos (ex.: Essencial, Profissional e Rede) para o site de vendas.</div>
      : <div className="m2-precos">{l.map((p: any) => <div key={p.id} className={'m2-preco' + (p.destaque ? ' dest' : '') + (p.ativo === false ? ' off' : '')}>
        {(p.selo || p.destaque) && <span className="m2-selo">{p.selo || 'Mais escolhido'}</span>}
        <b className="m2-pnome">{p.nome}</b><span className="peq mut">{p.descricao}</span>
        <div className="m2-pval">{brl(p.valorMensal)}<small>/mês</small></div>{p.valorAnual ? <span className="peq">ou {brl(p.valorAnual)}/ano</span> : null}
        <ul>{(p.recursos || []).map((r: string) => <li key={r}><CheckCircle2 size={14} />{r}</li>)}<li><Store size={14} />{p.limiteLojas ? `Até ${p.limiteLojas} loja(s)` : 'Lojas ilimitadas'}</li><li><Users size={14} />{p.limiteUsuarios ? `Até ${p.limiteUsuarios} usuários` : 'Usuários ilimitados'}</li></ul>
        <div className="linha entre"><span className="linha" style={{ gap: 4 }}><SeloStatus s={p.ativo === false ? 'INATIVA' : 'ATIVO'} />{p.noSite !== false && p.ativo !== false && <span className="selo azul">no site</span>}</span><button className="btn sec sm" onClick={() => setF({ ...p, recursos: (p.recursos || []).join('\n') })}>Editar</button></div></div>)}</div>}
    {f && <Modal larga titulo={f.id ? `Editar plano · ${f.nome}` : 'Novo plano'} aoFechar={() => setF(null)} rodape={<BotaoAcao acao={async () => { await api('salvarPlano', f); toast('Plano salvo e site atualizado'); setF(null); }}>Salvar</BotaoAcao>}>
      <div className="m2-duas"><div className="col">
        <div className="grade g2"><Campo rotulo="Nome do plano"><input className="inp" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Profissional" /></Campo><Campo rotulo="Selo (opcional)"><input className="inp" value={f.selo} onChange={(e) => setF({ ...f, selo: e.target.value })} placeholder="Mais escolhido" /></Campo>
          <Campo rotulo="Valor mensal (R$)"><input className="inp" type="number" step="0.01" value={f.valorMensal} onChange={(e) => setF({ ...f, valorMensal: e.target.value })} /></Campo><Campo rotulo="Valor anual (R$, opcional)"><input className="inp" type="number" step="0.01" value={f.valorAnual || ''} onChange={(e) => setF({ ...f, valorAnual: e.target.value })} /></Campo>
          <Campo rotulo="Limite de lojas" dica="Vazio = sem limite"><input className="inp" type="number" value={f.limiteLojas || ''} onChange={(e) => setF({ ...f, limiteLojas: e.target.value })} /></Campo><Campo rotulo="Limite de usuários" dica="Vazio = sem limite"><input className="inp" type="number" value={f.limiteUsuarios || ''} onChange={(e) => setF({ ...f, limiteUsuarios: e.target.value })} /></Campo>
          <Campo rotulo="Ordem no site"><input className="inp" type="number" value={f.ordem || ''} onChange={(e) => setF({ ...f, ordem: e.target.value })} /></Campo></div>
        <Campo rotulo="Frase do plano"><input className="inp" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Para quem tem uma loja e quer organizar as vendas" /></Campo>
        <Campo rotulo="Recursos (um por linha)"><textarea className="inp" rows={7} value={f.recursos} onChange={(e) => setF({ ...f, recursos: e.target.value })} placeholder={'Vendas e orçamentos\nDATACON CAIXA\nEstoque com IMEI\nSuporte pelo chat'} /></Campo>
        <label className="linha"><input type="checkbox" checked={f.destaque} onChange={(e) => setF({ ...f, destaque: e.target.checked })} /> Destacar no site (plano recomendado)</label>
        <label className="linha"><input type="checkbox" checked={f.noSite !== false} onChange={(e) => setF({ ...f, noSite: e.target.checked })} /> Mostrar no site de vendas</label>
        <label className="linha"><input type="checkbox" checked={f.ativo !== false} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Plano ativo (aparece no cadastro de empresas)</label></div>
        <div className="col"><span className="peq mut">Como aparece no site:</span><div className="m2-preco" style={{ pointerEvents: 'none' }}>{(f.selo || f.destaque) && <span className="m2-selo">{f.selo || 'Mais escolhido'}</span>}<b className="m2-pnome">{f.nome || 'Nome do plano'}</b><span className="peq mut">{f.descricao}</span><div className="m2-pval">{brl(Number(f.valorMensal) || 0)}<small>/mês</small></div>
          <ul>{String(f.recursos || '').split('\n').filter(Boolean).map((r: string) => <li key={r}><CheckCircle2 size={14} />{r}</li>)}</ul></div></div></div></Modal>}
  </div>;
}

// ====================================================================================================== auditoria legível
const ROT: Record<string, string> = { nome: 'Nome', email: 'E-mail', papel: 'Perfil', situacao: 'Situação', motivo: 'Motivo', valor: 'Valor', plano: 'Plano', status: 'Situação', telefone: 'Telefone', matricula: 'Matrícula', modelo: 'Modelo', ativo: 'Ativo', empresa: 'Empresa', protocolo: 'Protocolo', total: 'Total', descontoPct: 'Desconto (%)', diaVencimento: 'Dia do vencimento', valorMensal: 'Valor mensal', limiteLojas: 'Limite de lojas', limiteUsuarios: 'Limite de usuários', atendente: 'Atendente', categoria: 'Categoria', assunto: 'Assunto', arquivo: 'Arquivo', chaveTrocada: 'Chave trocada', descricao: 'Descrição', recursos: 'Recursos' };
const rot = (k: string) => ROT[k] || k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
function valor(v: any): ReactNode {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  if (typeof v === 'number') return v > 1e12 && v < 4e12 ? fmtData(v) : v.toLocaleString('pt-BR');
  if (Array.isArray(v)) return v.length ? v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ') : '—';
  if (typeof v === 'object') return <div className="m2-obj">{Object.entries(v).map(([k, x]) => <div key={k}><span>{rot(k)}</span><b>{valor(x)}</b></div>)}</div>;
  return String(v);
}
export function DetalheAuditoria({ r, aoFechar }: { r: any; aoFechar: () => void }) {
  const [tec, setTec] = useState(false), chaves = new Set([...Object.keys(r.antes || {}), ...Object.keys(r.depois || {})]);
  return <Modal larga titulo={r.operacao} sub={`Registro nº ${r.seq} · ${fmtData(r.em)}`} icone={<ScrollText />} aoFechar={aoFechar}><div className="col">
    <div className="m2-duas"><div className="m2-sec"><h4>O que aconteceu</h4><Kv k="Operação" v={r.operacao} /><Kv k="Quando" v={fmtData(r.em)} /><Kv k="Quem" v={`${r.nome || ''}${r.papel ? ` (${r.papel})` : ''}`} /><Kv k="Sobre" v={String(r.alvo || '').replace(/^(TENANT-\d+)/, (t) => `empresa ${codigoEmpresa(t)}`)} />{r.motivo && <Kv k="Motivo" v={r.motivo} />}{r.loja && <Kv k="Loja" v={r.loja} />}</div>
      <div className="m2-sec"><h4>Segurança do registro</h4><Kv k="Número na cadeia" v={r.seq} /><Kv k="Registro imutável" v="Sim (encadeado ao anterior)" /><span className="peq mut">Cada registro guarda a impressão digital do anterior: qualquer alteração aparece em “Verificar integridade”.</span></div></div>
    {chaves.size > 0 && <div className="m2-sec"><h4>O que mudou</h4><table className="tab"><thead><tr><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead><tbody>{[...chaves].map((k) => <tr key={k}><td><b>{rot(k)}</b></td><td className="peq">{valor(r.antes?.[k])}</td><td className="peq">{valor(r.depois?.[k])}</td></tr>)}</tbody></table></div>}
    <button className="btn sec sm" style={{ alignSelf: 'flex-start' }} onClick={() => setTec(!tec)}>{tec ? 'Esconder' : 'Ver'} os dados técnicos</button>
    {tec && <pre className="mono peq" style={{ whiteSpace: 'pre-wrap', margin: 0, background: '#F8FAFC', padding: 10, borderRadius: 8 }}>{JSON.stringify(r, null, 2)}</pre>}</div></Modal>;
}
export function TabelaAuditoria({ itens }: { itens: any[] | null }) {
  const [sel, setSel] = useState<any>(null), [q, setQ] = useState('');
  const l = (itens || []).filter((r: any) => !q || `${r.operacao} ${r.nome} ${r.motivo || ''} ${r.alvo || ''}`.toLowerCase().includes(q.toLowerCase()));
  return <><label className="m2-busca" style={{ maxWidth: 420 }}><Search size={16} /><input placeholder="Filtrar por operação, pessoa ou motivo" value={q} onChange={(e) => setQ(e.target.value)} /></label>
    <div className="card" style={{ padding: 0 }}>{!itens ? <Carregando /> : !l.length ? <div className="vazio">Sem registros.</div> :
      <div className="rolagem"><table className="tab"><thead><tr><th>Nº</th><th>Quando</th><th>Operação</th><th>Quem</th><th>Motivo</th><th></th></tr></thead><tbody>
        {l.map((r: any, i: number) => { const dia = fmtData(r.em).slice(0, 10), novoDia = i === 0 || fmtData(l[i - 1].em).slice(0, 10) !== dia; return [novoDia && <tr key={'d' + r.id}><td colSpan={6} style={{ background: '#F8FAFC', fontWeight: 700, fontSize: 12, color: 'var(--mut)', textTransform: 'uppercase', letterSpacing: '.05em' }}>{dia}</td></tr>,
          <tr key={r.id} className="clic" onClick={() => setSel(r)}><td className="mono">{r.seq}</td><td className="peq">{fmtData(r.em)}</td><td><b>{r.operacao}</b></td><td>{r.nome}<div className="peq mut">{r.papel}</div></td><td className="peq">{r.motivo || '—'}</td><td><button className="btn sec sm">Detalhes</button></td></tr>]; })}
      </tbody></table></div>}</div>
    {sel && <DetalheAuditoria r={sel} aoFechar={() => setSel(null)} />}</>;
}

// ====================================================================================================== logs técnicos
const FUNC: Record<string, string> = { confirmarPagamento: 'Receber pagamento no caixa', criarVenda: 'Registrar venda', fecharCaixa: 'Fechar o caixa', abrirCaixa: 'Abrir o caixa', emitirNfce: 'Emitir nota fiscal', mensagemChamado: 'Mensagem no chat do suporte', abrirChamado: 'Abrir chamado', entrada: 'Entrada de estoque', login: 'Entrar no sistema', enviarMetas: 'Envio ao Minhas Metas' };
const explicar = (m: string) => /permission|PERMISSION/.test(m) ? 'Falta de permissão no banco de dados (regra do Firestore).' : /index|FAILED_PRECONDITION.*index/i.test(m) ? 'Falta um índice no banco de dados para esta consulta.' : /timeout|Timeout|DEADLINE/i.test(m) ? 'O serviço demorou demais para responder.' : /fetch|network|ECONN/i.test(m) ? 'Falha de conexão com um serviço externo.' : /quota|RESOURCE_EXHAUSTED/i.test(m) ? 'Limite de uso do banco de dados atingido.' : /undefined|null|TypeError/i.test(m) ? 'Erro interno do programa (dado faltando).' : 'Erro interno do servidor.';
export function Tecnico({ extra }: { extra?: ReactNode }) {
  const er = useLista(query(collection(db, 'plataforma', 'tecnico', 'erros'), orderBy('em', 'desc'), limit(200))).itens;
  const ac = useLista(query(collection(db, 'plataforma', 'tecnico', 'acessos'), orderBy('em', 'desc'), limit(100))).itens;
  const em = useLista(query(collection(db, 'plataforma', 'tecnico', 'emails'), orderBy('em', 'desc'), limit(100))).itens;
  const [aba, setAba] = useState<'resumo' | 'erros' | 'emails' | 'logins' | 'backup'>('resumo'), [ver, setVer] = useState<any>(null);
  const dia = Date.now() - 864e5, erros24 = (er || []).filter((e: any) => e.em >= dia), em24 = (em || []).filter((e: any) => e.em >= dia), falhasEm = em24.filter((e: any) => !e.ok);
  const grupos = Object.entries((er || []).reduce((m: any, e: any) => { const g = (m[e.funcao] ??= { n: 0, ult: 0, msg: e.mensagem }); g.n++; g.ult = Math.max(g.ult, e.em); return m; }, {})).sort((a: any, b: any) => b[1].n - a[1].n) as [string, any][];
  const saude = erros24.length >= 20 || falhasEm.length >= 5 ? ['Atenção', '#B91C1C', 'Muitos erros nas últimas 24 horas: veja abaixo o que está falhando.'] : erros24.length || falhasEm.length ? ['Estável, com alertas', '#D97706', 'Alguns erros isolados: normalmente não afetam o uso.'] : ['Tudo funcionando', '#16A34A', 'Nenhum erro nas últimas 24 horas.'];
  return <div className="col">
    <Topo titulo="Saúde técnica do sistema" sub="Erros do servidor, e-mails enviados, entradas no sistema e backups, explicados em linguagem simples. Nenhum dado de empresa aparece aqui." />
    <div className="card linha" style={{ gap: 14, flexWrap: 'nowrap', borderLeft: `4px solid ${saude[1]}` }}><span style={{ width: 46, height: 46, borderRadius: 14, background: saude[1] + '18', color: saude[1], display: 'grid', placeItems: 'center', flex: 'none' }}><Activity size={24} /></span>
      <div style={{ flex: 1 }}><b style={{ color: saude[1], fontSize: 18 }}>{saude[0]}</b><div className="peq mut">{saude[2]}</div></div>
      <div title="Erros por dia (7 dias)" style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 44 }}>{Array.from({ length: 7 }, (_, i) => { const d0 = new Date(); d0.setHours(0, 0, 0, 0); const ini = d0.getTime() - (6 - i) * 864e5, n = (er || []).filter((e: any) => e.em >= ini && e.em < ini + 864e5).length, max = Math.max(1, ...Array.from({ length: 7 }, (_2, j) => (er || []).filter((e: any) => e.em >= d0.getTime() - (6 - j) * 864e5 && e.em < d0.getTime() - (5 - j) * 864e5).length));
        return <div key={i} title={`${new Date(ini).toLocaleDateString('pt-BR')}: ${n} erro(s)`} style={{ width: 10, height: Math.max(3, (n / max) * 44), borderRadius: 3, background: n ? '#F59E0B' : '#CBD5E1' }} />; })}</div></div>
    <div className="kpis"><KpiN rotulo="Erros (24 h)" valor={erros24.length} tom={erros24.length ? 'alerta' : 'ok'} icone={<AlertTriangle />} det={`${(er || []).length} nos registros`} /><KpiN rotulo="E-mails (24 h)" valor={em24.length} icone={<Mail />} det={falhasEm.length ? `${falhasEm.length} falharam` : 'nenhuma falha'} tom={falhasEm.length ? 'erro' : 'neutro'} />
      <KpiN rotulo="Entradas registradas" valor={(ac || []).length} icone={<LogIn />} det={`${(ac || []).filter((a: any) => a.recusado).length} recusadas`} tom="neutro" /><KpiN rotulo="Funções com erro" valor={grupos.length} icone={<Activity />} tom={grupos.length ? 'alerta' : 'ok'} /></div>
    <Abas valor={aba} aoMudar={setAba} opcoes={[{ k: 'resumo', t: 'O que está falhando', n: grupos.length }, { k: 'erros', t: 'Todos os erros' }, { k: 'emails', t: 'E-mails' }, { k: 'logins', t: 'Entradas' }, { k: 'backup', t: 'Integridade e backup' }]} />
    {aba === 'resumo' && <div className="card col">{!er ? <Carregando /> : !grupos.length ? <div className="vazio"><CheckCircle2 size={30} color="#16A34A" /><br />Nenhum erro registrado.</div> : grupos.map(([f, g]) => <div key={f} className="m2-erro"><AlertTriangle size={18} color="#D97706" /><div style={{ flex: 1 }}><b>{FUNC[f] || f}</b> <span className="mono peq mut">({f})</span><div className="peq">{explicar(g.msg)}</div><div className="peq mut">{g.n} vez(es) · último em {fmtData(g.ult)}</div></div></div>)}
      <span className="peq mut">Quando um usuário vê “Código do erro: …”, procure esse código em “Todos os erros” para ver a causa.</span></div>}
    {aba === 'erros' && <div className="card" style={{ padding: 0 }}>{!er ? <Carregando /> : !er.length ? <div className="vazio">Nenhum erro.</div> : <div className="rolagem"><table className="tab"><thead><tr><th>Quando</th><th>Função</th><th>Explicação</th><th>Código</th><th /></tr></thead><tbody>{er.map((e: any) => <tr key={e.id}><td className="peq">{fmtData(e.em)}</td><td>{FUNC[e.funcao] || e.funcao}</td><td className="peq">{explicar(e.mensagem)}</td><td className="mono peq">{e.id}</td><td><button className="btn sec sm" onClick={() => setVer(e)}>Detalhes</button></td></tr>)}</tbody></table></div>}</div>}
    {aba === 'emails' && <div className="card" style={{ padding: 0 }}>{!em ? <Carregando /> : !em.length ? <div className="vazio">Nenhum e-mail registrado.</div> : <div className="rolagem"><table className="tab"><thead><tr><th>Quando</th><th>Para</th><th>Assunto</th><th>Resultado</th></tr></thead><tbody>{em.map((e: any) => <tr key={e.id}><td className="peq">{fmtData(e.em)}</td><td className="peq">{e.para}</td><td className="peq">{e.assunto}</td><td>{e.ok ? <span className="selo ok">Enviado</span> : <span className="selo erro" title={e.erro}>Falhou</span>}{!e.ok && e.erro && <div className="peq mut">{e.erro}</div>}</td></tr>)}</tbody></table></div>}</div>}
    {aba === 'logins' && <div className="card" style={{ padding: 0 }}>{!ac ? <Carregando /> : !ac.length ? <div className="vazio">Nenhuma entrada registrada.</div> : <div className="rolagem"><table className="tab"><thead><tr><th>Quando</th><th>Conta</th><th>IP</th><th>Navegador</th><th>Resultado</th></tr></thead><tbody>{ac.map((e: any) => <tr key={e.id}><td className="peq">{fmtData(e.em)}</td><td className="mono peq">{e.email || e.uid}</td><td className="peq">{e.ip}</td><td className="peq">{String(e.navegador || '').replace(/^Mozilla\/5\.0 \(([^)]*)\).*$/, '$1').slice(0, 60)}</td><td>{e.recusado ? <span className="selo erro">Recusada{e.motivo ? `: ${e.motivo}` : ''}</span> : <span className="selo ok">Entrou</span>}</td></tr>)}</tbody></table></div>}</div>}
    {aba === 'backup' && extra}
    {ver && <Modal titulo={`Erro ${ver.id}`} aoFechar={() => setVer(null)}><div className="col"><div className="m2-sec"><Kv k="Quando" v={fmtData(ver.em)} /><Kv k="Função" v={`${FUNC[ver.funcao] || ver.funcao} (${ver.funcao})`} /><Kv k="O que significa" v={explicar(ver.mensagem)} /><Kv k="Usuário" v={ver.uid} /></div><pre className="mono peq" style={{ whiteSpace: 'pre-wrap', background: '#F8FAFC', padding: 10, borderRadius: 8, margin: 0 }}>{ver.mensagem}</pre><span className="peq mut">Se o erro se repetir, mande este código para o desenvolvedor.</span></div></Modal>}
  </div>;
}
