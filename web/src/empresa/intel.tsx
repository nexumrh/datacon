import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, query, orderBy, limit, where } from 'firebase/firestore';
import { Sparkles, RefreshCw, ShieldAlert, ShieldCheck, AlertTriangle, Activity } from 'lucide-react';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista } from '../dados';
import { Topo, Aviso, Modal, Campo, BotaoAcao, fmtData, useToast, Kpi, Abas, Vazio } from '../ui';
import { pdfRelatorio, entregarPdf } from '../documentos';

type Troca = { pergunta: string; r?: any; erro?: string; em: number };
const GRUPOS_SUG: [string, string, string[]][] = [
  ['Vendas', 'M3 3v18h18M7 15l4-4 3 3 6-6', ['Qual loja vendeu mais hoje?', 'Qual vendedor vendeu mais no mês?', 'Quais os produtos mais vendidos nos últimos 30 dias?', 'Compare esta semana com a semana passada']],
  ['Caixa e recebimentos', 'M2 7h20v10H2zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', ['Quanto foi recebido hoje por forma de pagamento?', 'Quais protocolos estão pendentes?', 'Qual o lucro estimado do mês?']],
  ['Estoque', 'M21 8 12 3 3 8l9 5zM3 8v8l9 5 9-5V8', ['Quais aparelhos estão parados?', 'Quais produtos precisam de reposição?', 'Existem divergências no estoque?']],
  ['Planejamento', 'M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4', ['Qual a previsão de vendas do mês?', 'Existe alguma atividade suspeita?', 'Resumo do mês passado']],
];
const ICONE_AVISO: Record<string, string> = { ok: '#16A34A', info: '#2563EB', alerta: '#D97706' };
const hora = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function Intelligence() {
  const s = useSessao(), toast = useToast(), [st, setSt] = useState<any>(null), [hist, setHist] = useState<Troca[]>([]), [q, setQ] = useState(''), [ocupado, setOcupado] = useState(false), fim = useRef<HTMLDivElement>(null);
  const [painel, setPainel] = useState<any>(null), [n, setN] = useState(0);
  useEffect(() => { api('statusIA').then(setSt).catch(() => setSt({ sugestoes: [] })); }, []);
  useEffect(() => { setPainel(null); api('painelIntelligence').then(setPainel).catch(() => setPainel(false)); }, [n]);
  useEffect(() => { if (hist.length) fim.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [hist]);
  async function perguntar(p: string) {
    if (!p.trim() || ocupado) return;
    setQ(''); setOcupado(true); setHist((h) => [...h, { pergunta: p, em: Date.now() }]);
    try { const r = await api('perguntarIA', { pergunta: p }); setHist((h) => h.map((x, i) => (i === h.length - 1 ? { ...x, r } : x))); }
    catch (e: any) { setHist((h) => h.map((x, i) => (i === h.length - 1 ? { ...x, erro: e.message } : x))); }
    finally { setOcupado(false); }
  }
  const pdf = (h: Troca, modo: 'imprimir' | 'baixar') => entregarPdf(pdfRelatorio({ empresa: s.empresa!.nome, titulo: `DATACON Intelligence · ${h.r.titulo || 'Consulta'}`, emitidoPor: s.membro?.nome, sub: `Pergunta: ${h.pergunta}\n${String(h.r.texto || '').slice(0, 300)}`,
    colunas: (h.r.tabela?.colunas || ['Resposta']).map((t: string, k: number) => ({ t, w: k === 0 ? 40 : 20, dir: k > 0 })), linhas: h.r.tabela?.linhas?.map((l: any[]) => l.map(String)) || [[String(h.r.texto)]] }), `intelligence-${(h.r.titulo || 'consulta').toLowerCase()}`, modo);
  return <div className="col">
    <Topo titulo="DATACON Intelligence" sub="Inteligência da empresa: indicadores do dia, alertas e respostas em linguagem natural."
      acoes={<button className="btn sec" onClick={() => setN(n + 1)}><RefreshCw size={15} />Atualizar painel</button>} />
    <div className="ia-hero"><span className="ia-hero-ic"><Sparkles size={22} /></span><div className="col" style={{ gap: 2 }}><b>Pergunte sobre a {s.empresa?.nome || 'empresa'} como falaria com uma pessoa</b><span className="peq">As respostas usam só o que o seu perfil pode ver. A IA consulta: não cancela, não exclui e não mexe no financeiro.</span></div></div>
    {st && s.pode('configuracoes.alterar') && <ConfigIA st={st} aoMudar={(x) => setSt({ ...st, externaAutorizada: x })} />}
    {painel === null ? <div className="ia-cards">{[0, 1, 2, 3].map((k) => <div key={k} className="ia-card esqueleto" />)}</div> : painel && <>
      <div className="ia-cards">{painel.cards.map((c: any) => <button key={c.rotulo} className="ia-card" onClick={() => c.pergunta && perguntar(c.pergunta)} title={c.pergunta ? `Perguntar: ${c.pergunta}` : undefined}>
        <span className="peq mut">{c.rotulo}</span><b>{c.valor}</b><span className="peq">{c.extra}</span></button>)}</div>
      <div className="card col ia-avisos"><div className="linha" style={{ gap: 6 }}><Sparkles size={16} color="#7C3AED" /><b>O que merece atenção agora</b><span className="peq mut" style={{ marginLeft: 'auto' }}>atualizado às {hora(painel.em)}</span></div>
        {painel.avisos.map((a: any, k: number) => <div key={k} className="ia-aviso"><i style={{ background: ICONE_AVISO[a.tipo] || '#64748B' }} /><span style={{ flex: 1 }}>{a.texto}</span>{a.pergunta && <button className="btn sec sm" onClick={() => perguntar(a.pergunta)}>Ver detalhes</button>}</div>)}</div>
    </>}
    <div className="card col ia-chat">
      <div className="linha entre"><b className="linha" style={{ gap: 6 }}><Sparkles size={16} color="#7C3AED" /> Conversa</b>{hist.length > 0 && <button className="btn sec sm" onClick={() => setHist([])}>Nova conversa</button>}</div>
      {!hist.length && <div className="ia-sugs">{GRUPOS_SUG.map(([g, d, l]) => <div key={g} className="ia-grupo">
        <div className="linha" style={{ gap: 6 }}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg><b className="peq">{g}</b></div>
        {l.map((x) => <button key={x} onClick={() => perguntar(x)}>{x}</button>)}</div>)}</div>}
      {hist.map((h, i) => <div key={i} className="col" style={{ gap: 6 }}>
        <div className="ia-eu">{h.pergunta}<span>{hora(h.em)}</span></div>
        {!h.r && !h.erro && <div className="ia-resp"><span className="ia-dig"><i /><i /><i /></span> <span className="peq mut">Consultando os dados…</span></div>}
        {h.erro && <Aviso tipo="erro">{h.erro}</Aviso>}
        {h.r && <div className="ia-resp">
          <div className="linha entre peq mut"><span className="linha" style={{ gap: 4 }}><Sparkles size={13} color="#7C3AED" /> <b style={{ color: '#4C1D95' }}>{h.r.titulo || 'DATACON Intelligence'}</b></span><span>{h.r.fonte ? `Fonte: ${h.r.fonte}` : ''}</span></div>
          <div style={{ whiteSpace: 'pre-wrap', marginTop: 6, lineHeight: 1.55 }}>{h.r.texto}</div>
          {h.r.tabela?.linhas?.length > 0 && <TabelaIA t={h.r.tabela} />}
          {h.r.sugestoes?.length > 0 && <div className="linha" style={{ flexWrap: 'wrap', gap: 6, marginTop: 8 }}>{h.r.sugestoes.slice(0, 6).map((x: string) => <button key={x} className="btn sec sm" onClick={() => perguntar(x)}>{x}</button>)}</div>}
          <div className="linha" style={{ gap: 6, marginTop: 10 }}>
            <button className="btn sec sm" onClick={() => { navigator.clipboard?.writeText(`${h.pergunta}\n\n${h.r.texto}`); toast('Resposta copiada'); }}>Copiar</button>
            {h.r.tabela?.linhas?.length > 0 && <><button className="btn sec sm" onClick={() => pdf(h, 'imprimir')}>Imprimir</button><button className="btn sec sm" onClick={() => pdf(h, 'baixar')}>Salvar PDF</button></>}
          </div>
        </div>}
      </div>)}
      <div ref={fim} />
      <div className="ia-entrada"><input className="inp" placeholder="Pergunte, por exemplo: qual loja vendeu mais hoje?" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') perguntar(q); }} disabled={ocupado} />
        <button className="btn" disabled={!q.trim() || ocupado} onClick={() => perguntar(q)}>Perguntar</button></div>
    </div>
  </div>;
}

/** Tabela da resposta, com barra proporcional na primeira coluna de números. */
function TabelaIA({ t }: { t: { colunas: string[]; linhas: any[][] } }) {
  const numero = (v: any) => { const x = typeof v === 'number' ? v : Number(String(v).replace(/[R$\s.%]/g, '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
  const col = t.colunas.findIndex((_, k) => k > 0 && t.linhas.every((l) => numero(l[k]) !== null)), max = col > 0 ? Math.max(1, ...t.linhas.map((l) => Math.abs(numero(l[col]) || 0))) : 1;
  return <div className="rolagem" style={{ marginTop: 10, maxHeight: 340 }}><table className="tab"><thead><tr>{t.colunas.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>
    {t.linhas.map((l, k) => <tr key={k}>{l.map((v, j) => <td key={j}>{j === col ? <div className="col" style={{ gap: 3 }}><b>{v}</b><div style={{ height: 5, borderRadius: 3, background: 'var(--linha2)', width: 140 }}><div style={{ height: 5, borderRadius: 3, background: '#7C3AED', width: `${(Math.abs(numero(v) || 0) / max) * 100}%` }} /></div></div> : String(v)}</td>)}</tr>)}
  </tbody></table></div>;
}

function ConfigIA({ st, aoMudar }: { st: any; aoMudar: (x: boolean) => void }) {
  const toast = useToast();
  if (!st.modeloDisponivel) return <Aviso>As respostas vêm das consultas do próprio DATACON. O modelo de linguagem externo, que melhora a redação e entende perguntas fora do padrão, não está oferecido pela plataforma no momento.</Aviso>;
  return <div className="card linha entre"><div><b>Modelo de linguagem externo ({st.provedor})</b><div className="peq mut">Se ligado, o provedor recebe a pergunta e os números já calculados (sem dados de clientes) para entender a pergunta e redigir a resposta. Nunca acessa o banco. Desligado, tudo é respondido pelo DATACON.</div></div>
    <BotaoAcao classe={st.externaAutorizada ? 'btn sec' : 'btn'} confirmar={st.externaAutorizada ? 'Desligar o modelo externo?' : 'Autorizar o envio da pergunta e dos números calculados ao provedor de IA?'} acao={async () => { const r = await api('salvarConfigIA', { externa: !st.externaAutorizada }); aoMudar(r.externa); toast(r.externa ? 'Modelo externo autorizado' : 'Modelo externo desligado'); }}>{st.externaAutorizada ? 'Desligar' : 'Autorizar'}</BotaoAcao></div>;
}

// ====================================================================================================== Prevenção de fraudes

const TIPOS: Record<string, string> = { IMEI_DUPLICADO: 'IMEI duplicado', VENDA_DUPLA: 'Aparelho vendido duas vezes', PAGAMENTO_DIVERGENTE: 'Pagamento divergente', ALTERACAO_INCOMUM: 'Alteração incomum', CANCELAMENTOS_FREQUENTES: 'Cancelamentos frequentes', ACESSO_SUSPEITO: 'Acesso suspeito', DIVERGENCIA_ESTOQUE: 'Divergência de estoque', MOVIMENTACAO_ATIPICA: 'Movimentação atípica' };
const ST: Record<string, [string, string]> = { ABERTO: ['Aberto', 'alerta'], EM_ANALISE: ['Em análise', 'azul'], PROCEDENTE: ['Procedente', ''], IMPROCEDENTE: ['Improcedente', 'ok'] };

export function Fraudes() {
  const s = useSessao(), toast = useToast(), [st, setSt] = useState('abertos'), [tipo, setTipo] = useState(''), [sel, setSel] = useState<any>(null);
  const q = useMemo(() => (st === 'abertos' ? query(collection(db, 'tenants', s.tid!, 'alertasFraude'), where('status', 'in', ['ABERTO', 'EM_ANALISE']), orderBy('criadoEm', 'desc'), limit(300)) : query(collection(db, 'tenants', s.tid!, 'alertasFraude'), orderBy('criadoEm', 'desc'), limit(300))), [s.tid, st]);
  const { itens } = useLista(q, [q]);
  const l = (itens || []).filter((a: any) => !tipo || a.tipo === tipo);
  // análise automática: ao abrir a tela (no máximo a cada 15 min) e no servidor a cada 30 minutos
  const [ultima, setUltima] = useState<number>(() => Number(localStorage.getItem(`dc-fraude-${s.tid}`) || 0));
  useEffect(() => { if (Date.now() - ultima < 15 * 60e3) return; api('analisarFraudesAgora').then(() => { const t = Date.now(); setUltima(t); try { localStorage.setItem(`dc-fraude-${s.tid}`, String(t)); } catch { /* sem armazenamento */ } }).catch(() => null); }, []);
  const todos = itens || [], altas = todos.filter((a: any) => a.gravidade === 'ALTA' && ['ABERTO', 'EM_ANALISE'].includes(a.status)).length;
  return <div className="col">
    <Topo titulo="Prevenção de fraudes" sub="Alertas para análise: IMEI duplicado, venda dupla, pagamentos divergentes, alterações incomuns, cancelamentos frequentes, acessos suspeitos, divergências e movimentações atípicas. Nada é bloqueado automaticamente." acoes={<BotaoAcao classe="btn sec" acao={async () => { const r = await api('analisarFraudesAgora'); toast(r.novos ? `${r.novos} alerta(s) novo(s)` : 'Nenhum alerta novo nas últimas 24 horas'); }}>Analisar agora</BotaoAcao>} />
    <div className="kpis"><Kpi rotulo="Para analisar" valor={todos.filter((a: any) => ['ABERTO', 'EM_ANALISE'].includes(a.status)).length} icone={<ShieldAlert />} tom={todos.some((a: any) => a.status === 'ABERTO') ? 'alerta' : 'ok'} />
      <Kpi rotulo="Gravidade alta" valor={altas} icone={<AlertTriangle />} tom={altas ? 'erro' : 'neutro'} />
      <Kpi rotulo="Análise automática" valor={<span style={{ fontSize: 15 }}>{ultima ? new Date(ultima).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'agora'}</span>} det="roda sozinha a cada 30 minutos" icone={<Activity />} tom="ok" /></div>
    <div className="linha"><Abas valor={st as any} aoMudar={(k: string) => setSt(k)} opcoes={[{ k: 'abertos', t: 'Para analisar' }, { k: 'todos', t: 'Todos' }] as any} />
      <select className="inp" style={{ width: 'auto' }} value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
    <div className="card rolagem">{!itens ? <p className="mut">Carregando…</p> : !l.length ? <Vazio icone={<ShieldCheck />} titulo="Nenhum alerta">O sistema confere sozinho IMEI duplicado, venda dupla, pagamentos divergentes, cancelamentos e acessos fora do padrão.</Vazio> : <table className="tab"><thead><tr><th></th><th>Alerta</th><th>Tipo</th><th>Quando</th><th>Situação</th></tr></thead><tbody>
      {l.map((a: any) => <tr key={a.id} style={{ cursor: 'pointer' }} onClick={() => setSel(a)}><td><ShieldAlert size={16} color={a.gravidade === 'ALTA' ? 'var(--erro)' : 'var(--alerta)'} aria-label={a.gravidade === 'ALTA' ? 'gravidade alta' : 'gravidade média'} /></td><td>{a.titulo}<div className="peq mut">{a.detalhe}</div></td><td className="peq">{TIPOS[a.tipo]}<div className="mut">{a.gravidade === 'ALTA' ? 'alta' : 'média'}</div></td><td className="peq">{fmtData(a.criadoEm)}</td><td><span className={'selo ' + ST[a.status][1]}>{ST[a.status][0]}</span></td></tr>)}
    </tbody></table>}</div>
    {sel && <AnaliseAlerta a={sel} aoFechar={() => setSel(null)} />}
  </div>;
}

function AnaliseAlerta({ a, aoFechar }: { a: any; aoFechar: () => void }) {
  const toast = useToast(), [parecer, setParecer] = useState(''), fim = ['PROCEDENTE', 'IMPROCEDENTE'].includes(a.status);
  const salvar = (status: string) => async () => { await api('analisarAlerta', { id: a.id, status, parecer }); toast('Análise registrada na auditoria'); aoFechar(); };
  return <Modal titulo={a.titulo} aoFechar={aoFechar} rodape={!fim && <>
    {a.status === 'ABERTO' && <BotaoAcao classe="btn sec" acao={salvar('EM_ANALISE')}>Assumir a análise</BotaoAcao>}
    <BotaoAcao classe="btn sec" desabilitado={parecer.trim().length < 10} acao={salvar('IMPROCEDENTE')}>Improcedente</BotaoAcao>
    <BotaoAcao desabilitado={parecer.trim().length < 10} acao={salvar('PROCEDENTE')}>Procedente</BotaoAcao></>}>
    <div className="col">
      <div className="peq"><b>{TIPOS[a.tipo]}</b> · gravidade {a.gravidade === 'ALTA' ? 'alta' : 'média'} · {fmtData(a.criadoEm)}{a.nome ? ` · envolve ${a.nome}` : ''}</div>
      <div>{a.detalhe}</div>
      {a.emAnalisePor && <span className="peq mut">Em análise por {a.emAnalisePor} desde {fmtData(a.emAnaliseEm)}</span>}
      {a.analise ? <Aviso tipo={a.status === 'PROCEDENTE' ? 'alerta' : 'ok'}>{a.status === 'PROCEDENTE' ? 'Procedente' : 'Improcedente'} · {a.analise.por} em {fmtData(a.analise.em)}: {a.analise.parecer}</Aviso>
        : <><Campo rotulo="Parecer (o que foi verificado e a conclusão)"><textarea className="inp" rows={4} value={parecer} onChange={(e) => setParecer(e.target.value)} /></Campo>
          <span className="peq mut">Concluir o alerta não desfaz nem bloqueia nada. Se for procedente, tome as medidas no módulo correspondente (cancelar, bloquear usuário, ajustar estoque) — tudo fica na auditoria.</span></>}
    </div></Modal>;
}
