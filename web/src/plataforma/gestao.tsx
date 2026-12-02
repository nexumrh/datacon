/**
 * Gestão do Suporte DATACON (portal do suporte e Admin Master): desempenho da equipe, base de conhecimento,
 * mensalidades das empresas, configurações (prazos, distribuição, motivos, régua de cobrança), avisos gerais,
 * status do sistema e pesquisa de satisfação (NPS).
 */
import { useEffect, useMemo, useState } from 'react';
import { collection, query, orderBy, limit, doc } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { Modal, Campo, Aviso, BotaoAcao, fmtData, brl, useToast } from '../ui';

const DIA = 864e5;
const Kpi = ({ r, v, cor, sub }: { r: string; v: any; cor?: string; sub?: string }) => <div className="card col am-kpi"><span className="peq mut">{r}</span><b style={{ color: cor }}>{v}</b>{sub && <span className="peq mut">{sub}</span>}</div>;
const dur = (ms: number) => { if (!ms || ms < 0) return '—'; const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}` : `${(m / 1440).toFixed(1).replace('.', ',')} d`; };
const media = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
const paraData = (ms: number) => new Date(ms - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const deData = (s: string) => (s ? new Date(s + 'T23:59:00').getTime() : 0);

// ================================================================================================= desempenho
export function Desempenho() {
  const cons = useMemo(() => query(collection(db, 'suporteChamados'), orderBy('atualizadoEm', 'desc'), limit(1000)), []);
  const todos: any[] = useLista(cons, [cons]).itens || [], [dias, setDias] = useState(30);
  const ini = Date.now() - dias * DIA, l = todos.filter((c) => (c.criadoEm || 0) >= ini);
  const humanos = l.filter((c) => c.encaminhadoEm), concl = l.filter((c) => c.status === 'CONCLUIDO');
  const porBot = concl.filter((c) => c.resolvidoPelaAssistente || (!c.encaminhadoEm && c.status === 'CONCLUIDO')).length;
  const notas = l.filter((c) => c.avaliacao).map((c) => c.avaliacao.nota);
  const prim = humanos.filter((c) => c.primeiraRespostaEm).map((c) => c.primeiraRespostaEm - c.encaminhadoEm);
  const resol = concl.filter((c) => c.encaminhadoEm && c.concluidoEm).map((c) => c.concluidoEm - c.encaminhadoEm);
  const estouro = humanos.filter((c) => c.slaEstouradoEm).length;
  const ag = new Map<string, { nome: string; mat: string; atend: number; concl: number; prim: number[]; resol: number[]; notas: number[] }>();
  for (const c of humanos) { const a = c.atendente; if (!a?.uid) continue; const x = ag.get(a.uid) || { nome: a.nome, mat: a.matricula, atend: 0, concl: 0, prim: [] as number[], resol: [] as number[], notas: [] as number[] }; x.atend++;
    if (c.status === 'CONCLUIDO') { x.concl++; if (c.concluidoEm && c.encaminhadoEm) x.resol.push(c.concluidoEm - c.encaminhadoEm); }
    if (c.primeiraRespostaEm) x.prim.push(c.primeiraRespostaEm - c.encaminhadoEm); if (c.avaliacao) x.notas.push(c.avaliacao.nota); ag.set(a.uid, x); }
  const mot = new Map<string, number>(); concl.forEach((c) => { const k = c.motivoConclusao || (c.resolvidoPelaAssistente ? 'Resolvido pelo assistente' : 'Não informado'); mot.set(k, (mot.get(k) || 0) + 1); });
  const motivos = [...mot.entries()].sort((a, b) => b[1] - a[1]), maxM = Math.max(1, ...motivos.map((m) => m[1]));
  const emp = new Map<string, number>(); l.forEach((c) => emp.set(c.empresaNome || '—', (emp.get(c.empresaNome || '—') || 0) + 1));
  return <div className="col" style={{ maxWidth: 1150 }}>
    <div className="linha entre"><div><h1>Desempenho do suporte</h1><p className="mut peq" style={{ margin: '2px 0 0' }}>Calculado pelos chamados do período. Tempo da primeira resposta conta desde que a pessoa pediu um atendente.</p></div>
      <select className="inp" style={{ width: 160 }} value={dias} onChange={(e) => setDias(Number(e.target.value))}><option value={1}>Hoje</option><option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option></select></div>
    <div className="grade g4"><Kpi r="Chamados abertos no período" v={l.length} sub={`${humanos.length} com atendente`} /><Kpi r="Resolvidos pelo assistente" v={l.length ? `${Math.round(porBot / l.length * 100)}%` : '—'} sub={`${porBot} sem precisar de atendente`} cor="#7C3AED" />
      <Kpi r="Primeira resposta (média)" v={dur(media(prim))} sub={`${estouro} passaram do prazo`} cor={estouro ? '#B45309' : undefined} /><Kpi r="Avaliação média" v={notas.length ? `${media(notas).toFixed(1).replace('.', ',')} ★` : '—'} sub={`${notas.length} avaliação(ões) · resolução ${dur(media(resol))}`} cor="#B45309" /></div>
    <div className="card col"><b>Por atendente</b>{!ag.size ? <p className="mut">Nenhum atendimento humano no período.</p> : <div className="rolagem"><table className="tab"><thead><tr><th>Atendente</th><th>Atendimentos</th><th>Concluídos</th><th>1ª resposta</th><th>Resolução</th><th>Avaliação</th></tr></thead><tbody>
      {[...ag.values()].sort((a, b) => b.concl - a.concl).map((x) => <tr key={x.mat + x.nome}><td><b>{x.nome}</b><div className="peq mut">{x.mat}</div></td><td>{x.atend}</td><td>{x.concl}</td><td>{dur(media(x.prim))}</td><td>{dur(media(x.resol))}</td><td>{x.notas.length ? `${media(x.notas).toFixed(1).replace('.', ',')} ★ (${x.notas.length})` : '—'}</td></tr>)}</tbody></table></div>}</div>
    <div className="grade g2">
      <div className="card col"><b>O que mais gera chamado</b>{!motivos.length ? <p className="mut">Sem chamados concluídos.</p> : motivos.map(([k, n]) => <div key={k} className="col" style={{ gap: 3 }}><div className="linha entre peq"><span>{k}</span><b>{n}</b></div><div style={{ height: 8, background: '#EEF2F7', borderRadius: 9 }}><div style={{ width: `${n / maxM * 100}%`, height: 8, background: '#1D4ED8', borderRadius: 9 }} /></div></div>)}</div>
      <div className="card col"><b>Empresas que mais abriram chamados</b>{[...emp.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, n]) => <div key={k} className="linha entre peq" style={{ borderBottom: '1px solid var(--linha2)', paddingBottom: 5 }}><span>{k}</span><b>{n}</b></div>)}</div>
    </div>
  </div>;
}

// ================================================================================================= base de conhecimento
const CATS: Record<string, string> = { LOGIN: 'Login e acesso', CADASTRO: 'Cadastro', FUNCIONALIDADE: 'Dúvida sobre o sistema', PROBLEMA: 'Problema técnico', CANCELAMENTO: 'Cancelamento', OUTRO: 'Outro assunto' };
export function BaseConhecimento({ aoUsar }: { aoUsar?: (texto: string) => void }) {
  const s = useSessao(), toast = useToast(), cons = useMemo(() => query(collection(db, 'baseConhecimento'), orderBy('titulo'), limit(500)), []);
  const itens: any[] = useLista(cons, [cons]).itens || [], [q, setQ] = useState(''), [f, setF] = useState<any>(null);
  const b = q.trim().toLowerCase(), l = itens.filter((a) => !b || `${a.titulo} ${a.texto} ${(a.palavras || []).join(' ')}`.toLowerCase().includes(b));
  return <div className="col" style={{ maxWidth: aoUsar ? undefined : 1000 }}>
    {!aoUsar && <div className="linha entre"><div><h1>Base de conhecimento</h1><p className="mut peq" style={{ margin: '2px 0 0' }}>Artigos que o assistente do chat usa para responder antes de chamar um atendente. A equipe também manda o artigo pronto na conversa.</p></div><button className="btn" onClick={() => setF({ titulo: '', texto: '', palavras: '', categoria: 'FUNCIONALIDADE', ativo: true })}>Novo artigo</button></div>}
    <input className="inp" placeholder="Buscar artigo" value={q} onChange={(e) => setQ(e.target.value)} />
    {!l.length ? <div className="vazio card">{itens.length ? 'Nenhum artigo encontrado.' : 'Nenhum artigo ainda. Escreva os passo a passo que a equipe mais repete.'}</div> : l.map((a) => <div key={a.id} className="card col" style={{ gap: 6, opacity: a.ativo === false ? .55 : 1 }}>
      <div className="linha entre"><b>{a.titulo}</b><span className="linha" style={{ gap: 6 }}><span className="selo">{CATS[a.categoria] || a.categoria}</span>{a.ativo === false && <span className="selo alerta">Desativado</span>}</span></div>
      <div style={{ whiteSpace: 'pre-wrap', fontSize: 13.5 }}>{a.texto}</div>
      <span className="peq mut">Palavras-chave: {(a.palavras || []).join(', ')} · atualizado por {a.atualizadoPor} em {fmtData(a.atualizadoEm)}</span>
      <div className="linha">{aoUsar && <button className="btn sm" onClick={() => aoUsar(`${a.titulo}\n${a.texto}`)}>Usar na resposta</button>}
        <button className="btn sec sm" onClick={() => setF({ ...a, palavras: (a.palavras || []).join(', ') })}>Editar</button>
        {s.plat === 'OWNER' && <BotaoAcao classe="btn perigo sm" confirmar="Excluir este artigo?" acao={() => api('excluirArtigoBase', { id: a.id })}>Excluir</BotaoAcao>}</div></div>)}
    {aoUsar && <button className="btn sec" onClick={() => setF({ titulo: '', texto: '', palavras: '', categoria: 'FUNCIONALIDADE', ativo: true })}>Novo artigo</button>}
    {f && <Modal titulo={f.id ? 'Editar artigo' : 'Novo artigo'} aoFechar={() => setF(null)} rodape={<BotaoAcao acao={async () => { await api('salvarArtigoBase', f); toast('Artigo salvo'); setF(null); }}>Salvar</BotaoAcao>}>
      <div className="col"><Campo rotulo="Título"><input className="inp" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Ex.: Como reimprimir o comprovante" /></Campo>
        <Campo rotulo="Texto (passo a passo)"><textarea className="inp" rows={8} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} placeholder={'1. Abra …\n2. Toque em …\n3. …'} /></Campo>
        <Campo rotulo="Palavras-chave" dica="Separadas por vírgula. São as palavras que as pessoas escrevem no chat (ex.: comprovante, reimprimir, segunda via)."><input className="inp" value={f.palavras} onChange={(e) => setF({ ...f, palavras: e.target.value })} /></Campo>
        <div className="grade g2"><Campo rotulo="Categoria"><select className="inp" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>{Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
          <label className="linha" style={{ marginTop: 22 }}><input type="checkbox" checked={f.ativo !== false} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ativo (o assistente usa)</label></div></div>
    </Modal>}
  </div>;
}

// ================================================================================================= mensalidades
export function waCobranca(tel: string, empresa: string, resp: string, abertas: any[], total: number) {
  const msg = `Olá, ${String(resp || '').split(' ')[0] || 'tudo bem'}! Aqui é do DATACON. Consta em aberto na ${empresa}: ${abertas.map((a) => `${a.descricao} (${brl(a.valor)}, venc. ${fmtData(a.vencimento).slice(0, 10)})`).join('; ')} — total ${brl(total)}. Assim que pagar, é só nos mandar o comprovante por aqui que a baixa é feita na hora. Obrigado!`;
  const d = String(tel || '').replace(/\D/g, ''); return `https://wa.me/${d.length <= 11 ? '55' : ''}${d}?text=${encodeURIComponent(msg)}`;
}
export function NovaCobranca({ tid, valor, aoFechar }: { tid: string; valor?: number; aoFechar: () => void }) {
  const toast = useToast(), [f, setF] = useState({ descricao: 'Mensalidade DATACON', valor: valor ? String(valor) : '', venc: paraData(Date.now() + 5 * DIA) });
  return <Modal titulo="Lançar cobrança" aoFechar={aoFechar} rodape={<BotaoAcao acao={async () => { await api('salvarCobranca', { tid, descricao: f.descricao, valor: Number(String(f.valor).replace(',', '.')), vencimento: deData(f.venc) }); toast('Cobrança lançada'); aoFechar(); }}>Lançar</BotaoAcao>}>
    <div className="col"><Campo rotulo="Descrição"><input className="inp" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Campo>
      <div className="grade g2"><Campo rotulo="Valor (R$)"><input className="inp" inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></Campo><Campo rotulo="Vencimento"><input className="inp" type="date" value={f.venc} onChange={(e) => setF({ ...f, venc: e.target.value })} /></Campo></div></div></Modal>;
}
export function BaixarCobranca({ c, aoFechar }: { c: any; aoFechar: (liberou?: boolean) => void }) {
  const toast = useToast(), [f, setF] = useState({ forma: 'PIX', data: paraData(Date.now()), obs: '' }), [cancelar, setCancelar] = useState(false);
  return <Modal titulo={cancelar ? 'Cancelar cobrança' : 'Registrar pagamento'} aoFechar={() => aoFechar()} rodape={<><button className="btn sec" onClick={() => setCancelar(!cancelar)}>{cancelar ? 'Voltar para pagamento' : 'Cancelar a cobrança'}</button>
    <BotaoAcao classe={cancelar ? 'btn perigo' : 'btn'} acao={async () => { const r: any = await api('baixarCobranca', { id: c.id, cancelar, forma: f.forma, pagoEm: deData(f.data) - 12 * 3600e3, obs: f.obs }); toast(cancelar ? 'Cobrança cancelada' : r.liberou ? 'Pagamento registrado. Bloqueios automáticos liberados.' : 'Pagamento registrado'); aoFechar(r.liberou); }}>{cancelar ? 'Confirmar cancelamento' : 'Confirmar pagamento'}</BotaoAcao></>}>
    <div className="col"><Aviso>{c.descricao} · <b>{brl(c.valor)}</b> · vencimento {fmtData(c.vencimento).slice(0, 10)}{c.empresaNome ? ` · ${c.empresaNome}` : ''}</Aviso>
      {!cancelar && <div className="grade g2"><Campo rotulo="Forma"><select className="inp" value={f.forma} onChange={(e) => setF({ ...f, forma: e.target.value })}>{['PIX', 'Boleto', 'Cartão', 'Transferência', 'Dinheiro'].map((x) => <option key={x}>{x}</option>)}</select></Campo><Campo rotulo="Data do pagamento"><input className="inp" type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></Campo></div>}
      <Campo rotulo={cancelar ? 'Motivo do cancelamento' : 'Observação (opcional)'}><input className="inp" value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></Campo>
      {!cancelar && <span className="peq mut">Se não sobrar nada em atraso, o que a cobrança automática bloqueou (vendas ou empresa) é liberado na hora.</span>}</div></Modal>;
}
export function Mensalidades() {
  const toast = useToast(), [st, setSt] = useState('ABERTA'), [r, setR] = useState<any[] | null>(null), [n, setN] = useState(0), [baixa, setBaixa] = useState<any>(null), [q, setQ] = useState('');
  useEffect(() => { setR(null); api('listarCobrancas', { situacao: st }).then((x: any) => setR(x.itens)).catch((e) => { toast(e.message, true); setR([]); }); }, [st, n]);
  const l = (r || []).filter((c) => !q || `${c.empresaNome} ${c.empresaCodigo} ${c.descricao}`.toLowerCase().includes(q.toLowerCase()));
  const atraso = (r || []).filter((c) => c.diasAtraso > 0);
  return <div className="col" style={{ maxWidth: 1150 }}>
    <div className="linha entre"><div><h1>Mensalidades das empresas</h1><p className="mut peq" style={{ margin: '2px 0 0' }}>Geradas todo mês pelo valor da assinatura de cada empresa. A régua de cobrança (Configurações do suporte) avisa, bloqueia as vendas e suspende sozinha; o pagamento libera na hora.</p></div>
      <BotaoAcao classe="btn" acao={async () => { const x: any = await api('gerarMensalidades', {}); toast(`${x.criadas} mensalidade(s) gerada(s) para ${x.competencia}`); setN(n + 1); }}>Gerar as do mês</BotaoAcao></div>
    {st === 'ABERTA' && r && <div className="grade g3"><Kpi r="Em aberto" v={brl(r.reduce((t, c) => t + c.valor, 0))} sub={`${r.length} cobrança(s)`} /><Kpi r="Em atraso" v={brl(atraso.reduce((t, c) => t + c.valor, 0))} sub={`${new Set(atraso.map((c) => c.tid)).size} empresa(s)`} cor={atraso.length ? 'var(--erro)' : undefined} /><Kpi r="Maior atraso" v={atraso.length ? `${Math.max(...atraso.map((c) => c.diasAtraso))} dias` : '—'} /></div>}
    <div className="linha entre"><div className="cs-tabs inline">{[['ABERTA', 'Em aberto'], ['PAGA', 'Pagas'], ['CANCELADA', 'Canceladas']].map(([k, t]) => <button key={k} className={st === k ? 'on' : ''} onClick={() => setSt(k)}>{t}</button>)}</div><input className="inp" style={{ maxWidth: 280 }} placeholder="Empresa ou código" value={q} onChange={(e) => setQ(e.target.value)} /></div>
    <div className="card">{!r ? <p className="mut">Carregando…</p> : !l.length ? <div className="vazio">Nada aqui.</div> : <div className="rolagem"><table className="tab"><thead><tr><th>Empresa</th><th>Descrição</th><th>Valor</th><th>Vencimento</th><th>Situação</th><th /></tr></thead><tbody>
      {l.map((c) => <tr key={c.id}><td><b>{c.empresaNome}</b><div className="peq mut">cód. {c.empresaCodigo}</div></td><td>{c.descricao}</td><td>{brl(c.valor)}</td><td>{fmtData(c.vencimento).slice(0, 10)}</td>
        <td>{c.situacao === 'PAGA' ? <span className="selo ok">Paga {c.pagoEm ? fmtData(c.pagoEm).slice(0, 10) : ''}</span> : c.situacao === 'CANCELADA' ? <span className="selo">Cancelada</span> : c.diasAtraso ? <span className="selo erro">{c.diasAtraso} dia(s) de atraso{c.ultimoPasso === 'BLOQUEAR' ? ' · vendas bloqueadas' : c.ultimoPasso === 'SUSPENDER' ? ' · suspensa' : ''}</span> : <span className="selo alerta">A vencer</span>}</td>
        <td>{c.situacao === 'ABERTA' && <button className="btn sm" onClick={() => setBaixa(c)}>Dar baixa</button>}</td></tr>)}</tbody></table></div>}</div>
    {baixa && <BaixarCobranca c={baixa} aoFechar={() => { setBaixa(null); setN(n + 1); }} />}
  </div>;
}

// ================================================================================================= configurações do suporte
export function ConfigSuporte() {
  const toast = useToast(), [f, setF] = useState<any>(null);
  useEffect(() => { api('lerConfigSuporte').then((c: any) => setF({ ...c, motivosTxt: c.motivos.join('\n') })).catch((e) => toast(e.message, true)); }, []);
  if (!f) return <p className="mut">Carregando…</p>;
  const c = f.cobranca, setC = (x: any) => setF({ ...f, cobranca: { ...c, ...x } });
  return <div className="col" style={{ maxWidth: 900 }}>
    <div><h1>Configurações do suporte</h1><p className="mut peq" style={{ margin: '2px 0 0' }}>Prazos de atendimento, distribuição automática, motivos de conclusão e régua de cobrança das mensalidades.</p></div>
    <div className="card col"><b>Atendimento</b>
      <div className="grade g3"><Campo rotulo="Prazo da 1ª resposta (min)" dica="Passou disso, fica vermelho e pode ir para outra pessoa."><input className="inp" type="number" value={f.slaPrimeiraMin} onChange={(e) => setF({ ...f, slaPrimeiraMin: e.target.value })} /></Campo>
        <Campo rotulo="Prazo para resolver (horas)"><input className="inp" type="number" value={f.slaResolverHoras} onChange={(e) => setF({ ...f, slaResolverHoras: e.target.value })} /></Campo>
        <Campo rotulo="Máximo por atendente"><input className="inp" type="number" value={f.maxPorAtendente} onChange={(e) => setF({ ...f, maxPorAtendente: e.target.value })} /></Campo></div>
      <label className="linha"><input type="checkbox" checked={f.autoDistribuir} onChange={(e) => setF({ ...f, autoDistribuir: e.target.checked })} /> <span><b>Distribuição automática</b> — o chamado novo vai para o atendente disponível com menos atendimentos abertos (quem está em pausa ou offline não recebe).</span></label>
      <Aviso>Quem passou do prazo com o atendente em pausa/offline, ou do dobro do prazo sem resposta, vai sozinho para outra pessoa disponível, com aviso na conversa.</Aviso>
      <div className="grade g3"><Campo rotulo="Encerrar sem resposta (min)" dica="Depois da resposta do atendente, se a pessoa não responder nesse tempo o chat fecha com a pesquisa. 0 = desligado."><input className="inp" type="number" value={f.encerrarSemRespostaMin} onChange={(e) => setF({ ...f, encerrarSemRespostaMin: e.target.value })} /></Campo>
        <Campo rotulo="Problema geral: chamados parecidos" dica="Quantos chamados do mesmo assunto disparam o alerta."><input className="inp" type="number" value={f.incidenteLimiar} onChange={(e) => setF({ ...f, incidenteLimiar: e.target.value })} /></Campo>
        <Campo rotulo="…dentro de (min)"><input className="inp" type="number" value={f.incidenteJanelaMin} onChange={(e) => setF({ ...f, incidenteJanelaMin: e.target.value })} /></Campo></div>
      <label className="linha"><input type="checkbox" checked={!!f.exigirTreinamento} onChange={(e) => setF({ ...f, exigirTreinamento: e.target.checked })} /> <span><b>Exigir o treinamento</b> — só recebe chamados da distribuição automática quem concluiu todos os módulos.</span></label>
      <Campo rotulo="Motivos de conclusão (um por linha)" dica="O atendente escolhe um ao concluir. Aparecem no painel de desempenho."><textarea className="inp" rows={8} value={f.motivosTxt} onChange={(e) => setF({ ...f, motivosTxt: e.target.value })} /></Campo></div>
    <div className="card col"><b>Horário de atendimento humano</b>
      <label className="linha"><input type="checkbox" checked={f.horario.ativo} onChange={(e) => setF({ ...f, horario: { ...f.horario, ativo: e.target.checked } })} /> <span><b>Ligado</b> — fora do horário o chat avisa quando a equipe volta (o assistente continua respondendo) e os prazos não contam.</span></label>
      <div className="cs-dias">{['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'].map((n, i) => { const d = f.horario.dias[i], set = (x: any) => { const dias = [...f.horario.dias]; dias[i] = { ...d, ...x }; setF({ ...f, horario: { ...f.horario, dias } }); };
        return <div key={n} className="linha" style={{ gap: 8 }}><label className="linha" style={{ width: 110, gap: 6 }}><input type="checkbox" checked={d.aberto} onChange={(e) => set({ aberto: e.target.checked })} />{n}</label>
          <input className="inp" type="time" style={{ width: 120 }} disabled={!d.aberto} value={d.abre} onChange={(e) => set({ abre: e.target.value })} /><span className="mut">às</span><input className="inp" type="time" style={{ width: 120 }} disabled={!d.aberto} value={d.fecha} onChange={(e) => set({ fecha: e.target.value })} />{!d.aberto && <span className="peq mut">fechado</span>}</div>; })}</div>
      <div className="grade g2"><Campo rotulo="Plantão para urgências (opcional)" dica="Aparece fora do horário. Ex.: WhatsApp (45) 99999-9999, só para sistema parado."><input className="inp" value={f.horario.plantao} onChange={(e) => setF({ ...f, horario: { ...f.horario, plantao: e.target.value } })} /></Campo>
        <Campo rotulo="Frase fora do horário (opcional)"><input className="inp" value={f.horario.mensagem} onChange={(e) => setF({ ...f, horario: { ...f.horario, mensagem: e.target.value } })} placeholder="Estamos fora do horário de atendimento humano" /></Campo></div></div>
    <div className="card col"><b>Régua de cobrança das mensalidades</b>
      <label className="linha"><input type="checkbox" checked={c.ligado} onChange={(e) => setC({ ligado: e.target.checked })} /> <span><b>Ligada</b> — gera as mensalidades e cobra sozinha (aviso por notificação e e-mail ao responsável).</span></label>
      <div className="grade g4"><Campo rotulo="Gerar no dia"><input className="inp" type="number" value={c.diaGerar} onChange={(e) => setC({ diaGerar: e.target.value })} /></Campo>
        <Campo rotulo="Avisar com (dias de atraso)"><input className="inp" type="number" value={c.avisarDias} onChange={(e) => setC({ avisarDias: e.target.value })} /></Campo>
        <Campo rotulo="Bloquear vendas com"><input className="inp" type="number" value={c.bloquearVendasDias} onChange={(e) => setC({ bloquearVendasDias: e.target.value })} /></Campo>
        <Campo rotulo="Suspender empresa com"><input className="inp" type="number" value={c.suspenderDias} onChange={(e) => setC({ suspenderDias: e.target.value })} /></Campo></div>
      <span className="peq mut">O pagamento registrado em Mensalidades libera na hora o que foi bloqueado pela régua. Bloqueios feitos à mão pelo suporte continuam até alguém liberar.</span></div>
    <div><BotaoAcao acao={async () => { await api('salvarConfigSuporte', { ...f, motivos: f.motivosTxt.split('\n').map((x: string) => x.trim()).filter(Boolean) }); toast('Configurações salvas'); }}>Salvar</BotaoAcao></div>
    <Aviso tipo="alerta">Para a fila e a cobrança andarem mesmo sem ninguém com o portal aberto, ligue o gatilho de horário no Cloudflare: worker <b>datacon</b> → Configurações → Gatilhos → <b>Cron Triggers</b> → <span className="mono">*/5 * * * *</span>.</Aviso>
  </div>;
}

// ================================================================================================= avisos gerais
const TIPOS_AV: Record<string, [string, string]> = { INFO: ['Informação', '#1D4ED8'], NOVIDADE: ['Novidade', '#7C3AED'], ALERTA: ['Alerta', '#B45309'], MANUTENCAO: ['Manutenção', '#B91C1C'] };
const PORTS: Record<string, string> = { admin: 'Administrador', gerente: 'Gerente', vendedor: 'Vendedor', caixa: 'Caixa' };
export function AvisosPlataforma() {
  const toast = useToast(), cons = useMemo(() => query(collection(db, 'avisosPlataforma'), orderBy('inicio', 'desc'), limit(100)), []);
  const itens: any[] = useLista(cons, [cons]).itens || [], [f, setF] = useState<any>(null);
  const novo = () => setF({ titulo: '', texto: '', tipo: 'INFO', ini: paraData(Date.now()), fimD: paraData(Date.now() + 7 * DIA), portais: Object.keys(PORTS), ativo: true, link: '' });
  return <div className="col" style={{ maxWidth: 1000 }}>
    <div className="linha entre"><div><h1>Avisos gerais</h1><p className="mut peq" style={{ margin: '2px 0 0' }}>Faixa no topo dos portais e do caixa de todas as empresas: manutenção, novidades, alertas.</p></div><button className="btn" onClick={novo}>Novo aviso</button></div>
    {!itens.length ? <div className="vazio card">Nenhum aviso.</div> : itens.map((a) => { const no = a.ativo && a.inicio <= Date.now() && a.fim >= Date.now();
      return <div key={a.id} className="card col" style={{ gap: 6, borderLeft: `4px solid ${TIPOS_AV[a.tipo]?.[1]}` }}><div className="linha entre"><b>{a.titulo}</b><span className="linha" style={{ gap: 6 }}><span className="selo" style={{ color: TIPOS_AV[a.tipo]?.[1] }}>{TIPOS_AV[a.tipo]?.[0]}</span><span className={'selo ' + (no ? 'ok' : '')}>{no ? 'No ar' : a.ativo ? (a.inicio > Date.now() ? 'Agendado' : 'Encerrado') : 'Desligado'}</span></span></div>
        {a.texto && <span>{a.texto}</span>}<span className="peq mut">{fmtData(a.inicio)} até {fmtData(a.fim)} · {(a.portais || []).map((p: string) => PORTS[p]).join(', ')}</span>
        <div className="linha"><button className="btn sec sm" onClick={() => setF({ ...a, ini: paraData(a.inicio), fimD: paraData(a.fim), link: a.link || '' })}>Editar</button><BotaoAcao classe="btn perigo sm" confirmar="Excluir o aviso?" acao={() => api('excluirAvisoPlataforma', { id: a.id })}>Excluir</BotaoAcao></div></div>; })}
    {f && <Modal titulo={f.id ? 'Editar aviso' : 'Novo aviso'} aoFechar={() => setF(null)} rodape={<BotaoAcao acao={async () => { await api('salvarAvisoPlataforma', { ...f, inicio: new Date(f.ini + 'T00:00:00').getTime(), fim: deData(f.fimD) }); toast('Aviso salvo'); setF(null); }}>Salvar</BotaoAcao>}>
      <div className="col"><div className="grade g2"><Campo rotulo="Título"><input className="inp" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Ex.: Manutenção hoje às 22h" /></Campo>
        <Campo rotulo="Tipo"><select className="inp" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{Object.entries(TIPOS_AV).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select></Campo></div>
        <Campo rotulo="Texto"><textarea className="inp" rows={3} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} /></Campo>
        <Campo rotulo="Link (opcional, https)"><input className="inp" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} /></Campo>
        <div className="grade g2"><Campo rotulo="Começa em"><input className="inp" type="date" value={f.ini} onChange={(e) => setF({ ...f, ini: e.target.value })} /></Campo><Campo rotulo="Termina em"><input className="inp" type="date" value={f.fimD} onChange={(e) => setF({ ...f, fimD: e.target.value })} /></Campo></div>
        <div className="linha">{Object.entries(PORTS).map(([k, n]) => <label key={k} className="linha" style={{ gap: 5 }}><input type="checkbox" checked={f.portais.includes(k)} onChange={(e) => setF({ ...f, portais: e.target.checked ? [...f.portais, k] : f.portais.filter((x: string) => x !== k) })} />{n}</label>)}</div>
        <label className="linha"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ligado</label></div></Modal>}
  </div>;
}

// ================================================================================================= status do sistema
export const COMPONENTES: Record<string, string> = { servidor: 'Servidor e banco de dados', caixa: 'DATACON CAIXA', fiscal: 'Emissão de nota fiscal', metas: 'Minhas Metas', email: 'E-mails automáticos' };
export const ST_SIS: Record<string, [string, string]> = { OK: ['Funcionando', '#15803D'], INSTAVEL: ['Instável', '#B45309'], FORA: ['Fora do ar', '#B91C1C'], MANUTENCAO: ['Em manutenção', '#1D4ED8'] };
export function StatusSistemaEditor() {
  const toast = useToast(), st = useDoc(doc(db, 'statusSistema', 'atual'), []), [f, setF] = useState<any>(null);
  useEffect(() => { if (st !== undefined && !f) setF({ componentes: { ...Object.fromEntries(Object.keys(COMPONENTES).map((k) => [k, 'OK'])), ...(st?.componentes || {}) }, mensagem: st?.mensagem || '' }); }, [st]);
  if (!f) return <p className="mut">Carregando…</p>;
  return <div className="col" style={{ maxWidth: 820 }}>
    <div><h1>Status do sistema</h1><p className="mut peq" style={{ margin: '2px 0 0' }}>O que as empresas veem em Suporte DATACON → Status do sistema. Atualize quando algo estiver instável: evita uma enxurrada de chamados.</p></div>
    <div className="card col">{Object.entries(COMPONENTES).map(([k, n]) => <div key={k} className="linha entre"><b>{n}</b><div className="cs-tabs inline">{Object.entries(ST_SIS).map(([s2, [t, c]]) => <button key={s2} className={f.componentes[k] === s2 ? 'on' : ''} style={f.componentes[k] === s2 ? { color: c } : undefined} onClick={() => setF({ ...f, componentes: { ...f.componentes, [k]: s2 } })}>{t}</button>)}</div></div>)}
      <Campo rotulo="Mensagem para as empresas (opcional)"><textarea className="inp" rows={3} value={f.mensagem} onChange={(e) => setF({ ...f, mensagem: e.target.value })} placeholder="Ex.: A emissão de NFC-e está lenta por instabilidade na SEFAZ-PR. Já estamos acompanhando." /></Campo>
      <div><BotaoAcao acao={async () => { await api('salvarStatusSistema', f); toast('Status atualizado'); }}>Publicar status</BotaoAcao></div>
      {st?.atualizadoEm && <span className="peq mut">Última atualização: {fmtData(st.atualizadoEm)} por {st.por}</span>}</div>
    {(st?.historico || []).length > 0 && <div className="card col"><b>Histórico</b>{st!.historico.map((h: any, i: number) => <div key={i} className="peq" style={{ borderBottom: '1px solid var(--linha2)', paddingBottom: 5 }}><b>{fmtData(h.em)}</b> · {h.mensagem} <span className="mut">({h.por})</span></div>)}</div>}
  </div>;
}

// ================================================================================================= NPS
export function NpsResultados() {
  const toast = useToast(), [r, setR] = useState<any[] | null>(null), [mes, setMes] = useState('');
  useEffect(() => { api('resultadoNps').then((x: any) => setR(x.itens)).catch((e) => { toast(e.message, true); setR([]); }); }, []);
  const meses = [...new Set((r || []).map((x) => x.mes))].sort().reverse(), l = (r || []).filter((x) => !mes || x.mes === mes);
  const prom = l.filter((x) => x.nota >= 9).length, det = l.filter((x) => x.nota <= 6).length, nps = l.length ? Math.round((prom - det) / l.length * 100) : null;
  return <div className="col" style={{ maxWidth: 1000 }}>
    <div className="linha entre"><div><h1>Pesquisa de satisfação (NPS)</h1><p className="mut peq" style={{ margin: '2px 0 0' }}>Uma vez por mês os administradores e gerentes respondem: “de 0 a 10, quanto você recomendaria o DATACON?”.</p></div>
      <select className="inp" style={{ width: 170 }} value={mes} onChange={(e) => setMes(e.target.value)}><option value="">Todos os meses</option>{meses.map((m) => <option key={m} value={m}>{m.split('-').reverse().join('/')}</option>)}</select></div>
    <div className="grade g4"><Kpi r="NPS" v={nps === null ? '—' : nps} cor={nps === null ? undefined : nps >= 50 ? '#15803D' : nps >= 0 ? '#B45309' : '#B91C1C'} sub="de −100 a 100" /><Kpi r="Respostas" v={l.length} /><Kpi r="Promotores (9–10)" v={prom} cor="#15803D" /><Kpi r="Detratores (0–6)" v={det} cor={det ? '#B91C1C' : undefined} sub="Ligue para entender o motivo" /></div>
    <div className="card">{!r ? <p className="mut">Carregando…</p> : !l.length ? <div className="vazio">Nenhuma resposta ainda.</div> : <div className="rolagem"><table className="tab"><thead><tr><th>Nota</th><th>Empresa</th><th>Quem</th><th>Comentário</th><th>Quando</th></tr></thead><tbody>
      {l.sort((a, b) => a.nota - b.nota).map((x) => <tr key={x.id}><td><b style={{ color: x.nota >= 9 ? '#15803D' : x.nota >= 7 ? '#B45309' : '#B91C1C', fontSize: 18 }}>{x.nota}</b></td><td>{x.empresaNome}<div className="peq mut">cód. {x.empresaCodigo}</div></td><td>{x.nome}<div className="peq mut">{x.papel}</div></td><td>{x.comentario || '—'}</td><td className="peq">{fmtData(x.em)}</td></tr>)}</tbody></table></div>}</div>
  </div>;
}
