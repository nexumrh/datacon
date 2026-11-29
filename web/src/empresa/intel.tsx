import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, query, orderBy, limit, where } from 'firebase/firestore';
import { Sparkles, ShieldAlert } from 'lucide-react';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista } from '../dados';
import { Topo, Aviso, Modal, Campo, BotaoAcao, fmtData, useToast } from '../ui';

type Troca = { pergunta: string; r?: any; erro?: string };

export function Intelligence() {
  const s = useSessao(), toast = useToast(), [st, setSt] = useState<any>(null), [hist, setHist] = useState<Troca[]>([]), [q, setQ] = useState(''), [ocupado, setOcupado] = useState(false), fim = useRef<HTMLDivElement>(null);
  useEffect(() => { api('statusIA').then(setSt).catch(() => setSt({ sugestoes: [] })); }, []);
  useEffect(() => { fim.current?.scrollIntoView({ behavior: 'smooth' }); }, [hist]);
  async function perguntar(p: string) {
    if (!p.trim() || ocupado) return;
    setQ(''); setOcupado(true); setHist((h) => [...h, { pergunta: p }]);
    try { const r = await api('perguntarIA', { pergunta: p }); setHist((h) => h.map((x, i) => (i === h.length - 1 ? { ...x, r } : x))); }
    catch (e: any) { setHist((h) => h.map((x, i) => (i === h.length - 1 ? { ...x, erro: e.message } : x))); }
    finally { setOcupado(false); }
  }
  return <div className="col">
    <Topo titulo="DATACON Intelligence" sub={`Perguntas em linguagem natural sobre a ${s.empresa?.nome || 'empresa'}, respondidas só com o que o seu perfil já pode ver. A IA consulta; não cancela, não exclui, não bloqueia e não mexe no financeiro.`} />
    {st && s.pode('configuracoes.alterar') && <ConfigIA st={st} aoMudar={(x) => setSt({ ...st, externaAutorizada: x })} />}
    <div className="card col" style={{ minHeight: 320 }}>
      {!hist.length && <div className="col"><span className="peq mut">Experimente:</span><div className="linha" style={{ flexWrap: 'wrap', gap: 6 }}>{(st?.sugestoes || []).map((x: string) => <button key={x} className="btn sec sm" onClick={() => perguntar(x)}>{x}</button>)}</div></div>}
      {hist.map((h, i) => <div key={i} className="col" style={{ gap: 6 }}>
        <div style={{ alignSelf: 'flex-end', background: 'var(--fundo)', borderRadius: 8, padding: '8px 12px', maxWidth: '80%' }}>{h.pergunta}</div>
        {!h.r && !h.erro && <span className="peq mut">Consultando…</span>}
        {h.erro && <Aviso tipo="erro">{h.erro}</Aviso>}
        {h.r && <div style={{ border: '1px solid var(--linha2)', borderLeft: '3px solid #257de0', borderRadius: 8, padding: '10px 12px' }}>
          <div className="linha entre peq mut"><span className="linha" style={{ gap: 4 }}><Sparkles size={13} /> {h.r.titulo || 'DATACON Intelligence'}</span>{h.r.fonte && <span>{h.r.fonte}</span>}</div>
          <div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{h.r.texto}</div>
          {h.r.tabela?.linhas?.length > 0 && <div className="rolagem" style={{ marginTop: 8, maxHeight: 280 }}><table className="tab"><thead><tr>{h.r.tabela.colunas.map((c: string) => <th key={c}>{c}</th>)}</tr></thead><tbody>{h.r.tabela.linhas.map((l: any[], k: number) => <tr key={k}>{l.map((v, j) => <td key={j} className={typeof v === 'number' ? 'mono' : ''}>{v}</td>)}</tr>)}</tbody></table></div>}
        </div>}
      </div>)}
      <div ref={fim} />
    </div>
    <div className="linha"><input className="inp" style={{ flex: 1 }} placeholder="Pergunte, por exemplo: qual loja vendeu mais hoje?" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') perguntar(q); }} disabled={ocupado} />
      <button className="btn" disabled={!q.trim() || ocupado} onClick={() => perguntar(q)}>Perguntar</button></div>
  </div>;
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
  return <div className="col">
    <Topo titulo="Prevenção de fraudes" sub="Alertas para análise: IMEI duplicado, venda dupla, pagamentos divergentes, alterações incomuns, cancelamentos frequentes, acessos suspeitos, divergências e movimentações atípicas. Nada é bloqueado automaticamente." acoes={<BotaoAcao classe="btn sec" acao={async () => { const r = await api('analisarFraudesAgora'); toast(r.novos ? `${r.novos} alerta(s) novo(s)` : 'Nenhum alerta novo nas últimas 24 horas'); }}>Analisar agora</BotaoAcao>} />
    <div className="linha"><div className="abas" style={{ maxWidth: 300 }}>{[['abertos', 'Para analisar'], ['todos', 'Todos']].map(([k, t]) => <button key={k} className={st === k ? 'on' : ''} onClick={() => setSt(k)}>{t}</button>)}</div>
      <select className="inp" style={{ width: 'auto' }} value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
    <div className="card rolagem">{!itens ? <p className="mut">Carregando…</p> : !l.length ? <div className="vazio">Nenhum alerta.</div> : <table className="tab"><thead><tr><th></th><th>Alerta</th><th>Tipo</th><th>Quando</th><th>Situação</th></tr></thead><tbody>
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
