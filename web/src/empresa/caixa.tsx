import { novaChave } from '../contingencia';
import { useEffect, useMemo, useState } from 'react';
import { collection, query, orderBy, limit, where, doc, getDoc } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista } from '../dados';
import { Topo, Aviso, Modal, Campo, BotaoAcao, fmtData, brl, useToast } from '../ui';
import { pdfOrdem, entregarPdf } from '../documentos';
import { useLojaSel } from './estoque';
import { SeloVenda } from './vendas';

/** Portal separado do caixa (repositório datacon-caixa). Só o sistema principal define; no próprio portal fica vazio. */
const URL_CAIXA = String(import.meta.env.VITE_URL_CAIXA || '');
import { FORMAS } from '@nucleo/vendas';
import { saldoValido } from '@nucleo/fidelidade';

const T = (tid: string, c: string) => collection(db, 'tenants', tid, c);
const Carregando = () => <p className="mut">Carregando…</p>;
const NOME: Record<string, string> = { ...FORMAS, ESTORNO_CARTAO: 'Estorno no cartão' };
const FORMAS_REC = Object.entries(FORMAS).filter(([k]) => k !== 'CREDITO_TROCA' && k !== 'CASHBACK');

/** Formulário de recebimento de uma venda pelo caixa aberto (usado aqui e no detalhe da ordem). */
export function ReceberVenda({ v, caixaId, aoFechar }: { v: any; caixaId: string; aoFechar: () => void }) {
  const s = useSessao(), toast = useToast(), cfg = s.empresa?.config || {}, restante = Math.round((v.total - v.valorPago) * 100) / 100;
  const prev = (v.pagamentosPrevistos || [])[0];
  const [m, setM] = useState<any>({ forma: prev?.forma && prev.forma !== 'CREDITO_TROCA' ? prev.forma : 'DINHEIRO', valor: restante.toFixed(2), parcelas: prev?.parcelas || 1, parceiro: prev?.parceiro || '' });
  const [nota, setNota] = useState<any>(null), [idem] = useState(novaChave);
  // cashback (novidade 19): saldo do cliente da venda, lido do cadastro (só aparece quando há saldo que ainda vale)
  const [cash, setCash] = useState(0);
  useEffect(() => { if (!v.clienteId || !s.tid) return; getDoc(doc(db, 'tenants', s.tid, 'clientes', v.clienteId)).then((d) => setCash(d.exists() ? saldoValido(d.data(), Date.now()) : 0)).catch(() => setCash(0)); }, [v.clienteId, s.tid]);
  const formasRec = cash > 0 ? [...FORMAS_REC, ['CASHBACK', `Cashback do cliente (${brl(cash)})`]] : FORMAS_REC;
  async function receber() {
    if (!navigator.onLine) throw new Error('Sem internet: o pagamento só pode ser confirmado com conexão. A venda continua aguardando pagamento.');
    const r = await api('confirmarPagamento', { vendaId: v.id, caixaId, ...m, valor: Number(m.valor), parcelas: Number(m.parcelas), _idem: idem });
    if (!r.quitada) { toast(`Recebido. Falta ${brl(r.restante)}`); aoFechar(); return; }
    toast(`Venda ${v.protocolo} paga${r.troco ? `. Troco: ${brl(r.troco)}` : ''}`);
    // recebeu e deu baixa: imprime na hora a nota fiscal (DANFE) ou, sem emissão ligada, o comprovante de venda
    let n: any = null;
    if (cfg.fiscal?.habilitado) { try { n = await api('emitirNfce', { vendaId: v.id }); } catch (e: any) { n = { status: 'ERRO', mensagem: e.message }; } }
    if (n?.danfeUrl) window.open(n.danfeUrl, '_blank');
    else { const d = await getDoc(doc(db, 'tenants', s.tid!, 'vendas', v.id)); entregarPdf(pdfOrdem({ id: v.id, ...d.data() }, s.empresa!.nome), `comprovante-${v.protocolo}`, 'imprimir'); }
    if (n) setNota(n); else aoFechar();
  }
  if (nota) return <Modal titulo={`NFC-e · ${v.protocolo}`} aoFechar={aoFechar}><NotaInfo n={nota} /></Modal>;
  return <Modal titulo={`Receber ${v.protocolo} · ${brl(restante)}`} aoFechar={aoFechar} rodape={<BotaoAcao acao={receber}>Confirmar recebimento</BotaoAcao>}>
    <div className="col">
      <div className="peq mut">{v.clienteNome} · {v.itens.map((i: any) => i.descricao).join(', ')}</div>
      {(v.pagamentosPrevistos || []).length > 0 && <div className="peq">Combinado na venda: {v.pagamentosPrevistos.map((p: any) => `${NOME[p.forma]} ${brl(p.valor)}${p.parcelas > 1 ? ` em ${p.parcelas}x` : ''}`).join(' + ')}</div>}
      <div className="grade g2">
        <Campo rotulo="Forma"><select className="inp" value={m.forma} onChange={(e) => setM({ ...m, forma: e.target.value, ...(e.target.value === 'CASHBACK' ? { valor: Math.min(cash, restante).toFixed(2) } : {}) })}>{formasRec.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
        <Campo rotulo={m.forma === 'DINHEIRO' ? 'Valor recebido do cliente' : 'Valor'}><input className="inp" type="number" step="0.01" value={m.valor} onChange={(e) => setM({ ...m, valor: e.target.value })} /></Campo>
        {m.forma === 'CREDITO' && <Campo rotulo="Parcelas"><select className="inp" value={m.parcelas} onChange={(e) => setM({ ...m, parcelas: e.target.value })}>{Array.from({ length: Number(cfg.parcelasMax) || 12 }, (_, i) => i + 1).map((i) => <option key={i}>{i}</option>)}</select></Campo>}
        {['DEBITO', 'CREDITO', 'PIX'].includes(m.forma) && <span className="peq mut">Passe na maquininha. Não precisa digitar NSU nem comprovante.</span>}
        {m.forma === 'CASHBACK' && <span className="peq mut">Sai do saldo de cashback do cliente ({brl(cash)}). Não entra dinheiro na gaveta.</span>}

        {m.forma === 'FINANCIAMENTO' && <Campo rotulo="Nome da financeira"><input className="inp" list="lista-fin-caixa" placeholder="Escolha ou digite" value={m.parceiro || ''} onChange={(e) => setM({ ...m, parceiro: e.target.value })} /><datalist id="lista-fin-caixa">{['NexumCell', 'PayJoy', 'Odres Cred', 'Dimo', 'BMP', 'Banqi', 'Koin', 'Boleto Flex', 'Crediário próprio'].map((f) => <option key={f} value={f} />)}</datalist></Campo>}
      </div>
      {m.forma === 'DINHEIRO' && Number(m.valor) > restante && <Aviso tipo="ok">Troco: {brl(Number(m.valor) - restante)}</Aviso>}
      <p className="peq mut" style={{ margin: 0 }}>Confirme só depois de conferir o dinheiro, o comprovante do cartão ou o PIX na conta.</p>
    </div>
  </Modal>;
}

export function NotaInfo({ n }: { n: any }) {
  const tipo = n.status === 'AUTORIZADA' ? 'ok' : n.status === 'PROCESSANDO' ? 'info' : 'erro';
  return <div className="col">
    <Aviso tipo={tipo as any}>{n.status === 'AUTORIZADA' ? `NFC-e autorizada${n.numero ? ` nº ${n.numero}` : ''}${n.ambiente === 'homologacao' ? ' (homologação, sem valor fiscal)' : ''}.` : n.status === 'PROCESSANDO' ? 'NFC-e em processamento na SEFAZ. Consulte em instantes.' : `NFC-e não autorizada: ${n.mensagem || n.status}`}</Aviso>
    {n.erros && <pre className="mono peq" style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(n.erros, null, 1)}</pre>}
    {n.chave && <div className="peq mono">Chave {n.chave}</div>}
    <div className="linha">{n.danfeUrl && <a className="btn sec sm" href={n.danfeUrl} target="_blank" rel="noreferrer">DANFE (imprimir / 2ª via)</a>}{n.xmlUrl && <a className="btn sec sm" href={n.xmlUrl} target="_blank" rel="noreferrer">XML</a>}</div>
  </div>;
}

export function Caixa() {
  const s = useSessao(), toast = useToast(), L = useLojaSel();
  const [cx, setCx] = useState<any>(undefined); const [aba, setAba] = useState('receber'); const [abrir, setAbrir] = useState({ valorInicial: '', obs: '' });
  const recarregar = () => api('caixaAtual').then((r) => setCx(r.caixa)).catch((e) => { toast(e.message, true); setCx(null); });
  useEffect(() => { recarregar(); }, []);
  if (cx === undefined) return <Carregando />;
  if (!cx) return <div className="col">
    <Topo titulo="DATACON CAIXA" sub="Recebimento das vendas pelo protocolo, sangrias, suprimentos, estornos e fechamento." acoes={URL_CAIXA && <a className="btn sec" href={URL_CAIXA} target="_blank" rel="noreferrer">Abrir o portal do caixa</a>} />
    <div className="card col" style={{ maxWidth: 520 }}><h2>Abrir caixa</h2>
      <Campo rotulo="Loja">{L.seletor}</Campo>
      <Campo rotulo="Valor inicial em dinheiro (troco)"><input className="inp" type="number" step="0.01" value={abrir.valorInicial} onChange={(e) => setAbrir({ ...abrir, valorInicial: e.target.value })} /></Campo>
      <BotaoAcao desabilitado={!L.loja} acao={async () => { await api('abrirCaixa', { lojaId: L.loja, valorInicial: Number(abrir.valorInicial) || 0 }); await recarregar(); }}>Abrir caixa</BotaoAcao></div>
    {s.pode('caixa.relatorios') && <RelatorioCaixas />}
  </div>;
  return <div className="col">
    <Topo titulo={`Caixa ${cx.codigo}`} sub={`${cx.lojaNome} · ${cx.operadorNome} · aberto em ${fmtData(cx.abertoEm)}`} acoes={<button className="btn sec" onClick={recarregar}>Atualizar</button>} />
    <div className="grade g4">{['DINHEIRO', 'PIX', 'DEBITO', 'CREDITO'].map((f) => <div key={f} className="card kpi"><b>{brl(cx.esperado[f])}</b><span>{NOME[f]} no caixa</span></div>)}</div>
    <div className="abas" style={{ maxWidth: 640 }}>{[['receber', 'Receber vendas'], ['estornos', 'Estornos'], ['movimentos', 'Movimentos'], ['fechar', 'Fechar caixa']].map(([k, t]) => <button key={k} className={aba === k ? 'on' : ''} onClick={() => setAba(k)}>{t}</button>)}</div>
    {aba === 'receber' && <FilaReceber cx={cx} aoReceber={recarregar} />}
    {aba === 'estornos' && <Estornos cx={cx} aoPagar={recarregar} />}
    {aba === 'movimentos' && <Movimentos cx={cx} aoMudar={recarregar} />}
    {aba === 'fechar' && <Fechamento cx={cx} aoFechar={() => { setCx(null); recarregar(); }} />}
  </div>;
}

function FilaReceber({ cx, aoReceber }: { cx: any; aoReceber: () => void }) {
  const s = useSessao(); const [busca, setBusca] = useState(''); const [sel, setSel] = useState<any>(null);
  const q = useMemo(() => query(T(s.tid!, 'vendas'), where('lojaId', '==', cx.lojaId), where('status', 'in', ['AGUARDANDO_PAGAMENTO', 'RESERVA_VENCIDA']), orderBy('criadoEm', 'desc'), limit(200)), [s.tid, cx.lojaId]);
  const { itens } = useLista(q, [q]);
  const b = busca.trim().toUpperCase(), l = (itens || []).filter((v: any) => !b || v.protocolo.includes(b) || (v.clienteNome || '').toUpperCase().includes(b));
  return <div className="card col">
    <input className="inp mono" autoFocus placeholder="Protocolo ou nome do cliente" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && l.length === 1) setSel(l[0]); }} />
    {!itens ? <Carregando /> : !l.length ? <div className="vazio">Nenhuma venda aguardando pagamento nesta loja.</div> : <table className="tab"><thead><tr><th>Protocolo</th><th>Cliente</th><th>Vendedor</th><th>Total</th><th>A receber</th><th>Situação</th><th></th></tr></thead><tbody>
      {l.map((v: any) => <tr key={v.id}><td className="mono">{v.protocolo}</td><td>{v.clienteNome}</td><td className="peq">{v.vendedorNome}</td><td>{brl(v.total)}</td><td><b>{brl(v.total - v.valorPago)}</b></td><td><SeloVenda s={v.status} /></td><td><button className="btn sm" onClick={() => setSel(v)}>Receber</button></td></tr>)}
    </tbody></table>}
    {sel && <ReceberVenda v={sel} caixaId={cx.id} aoFechar={() => { setSel(null); aoReceber(); }} />}
  </div>;
}

function Estornos({ cx, aoPagar }: { cx: any; aoPagar: () => void }) {
  const s = useSessao(), toast = useToast(); const [m, setM] = useState<any>(null);
  const q = useMemo(() => query(T(s.tid!, 'vendas'), where('lojaId', '==', cx.lojaId), where('estornoPendente', '==', true), limit(100)), [s.tid, cx.lojaId]);
  const { itens } = useLista(q, [q]);
  const lista = (itens || []).flatMap((v: any) => [...(v.devolucoes || []).filter((d: any) => d.estorno?.status === 'PENDENTE_CAIXA').map((d: any) => ({ v, origem: 'DEVOLUCAO', devolucaoId: d.id, valor: d.estorno.valor, forma: d.estorno.forma, por: d.estorno.autorizadoPor, motivo: d.motivo })),
    ...(v.estornoCancelamento?.status === 'PENDENTE_CAIXA' ? [{ v, origem: 'CANCELAMENTO', valor: v.estornoCancelamento.valor, forma: v.estornoCancelamento.pagamentos?.[0]?.forma === 'DINHEIRO' ? 'DINHEIRO' : 'PIX', por: v.estornoCancelamento.autorizadoPor, motivo: v.motivoCancelamento }] : [])]);
  return <div className="card col">{!itens ? <Carregando /> : !lista.length ? <div className="vazio">Nenhum estorno pendente nesta loja.</div> : <table className="tab"><thead><tr><th>Protocolo</th><th>Origem</th><th>Valor</th><th>Autorizado por</th><th></th></tr></thead><tbody>
    {lista.map((e: any, n: number) => <tr key={n}><td className="mono">{e.v.protocolo}</td><td>{e.origem === 'DEVOLUCAO' ? 'Devolução' : 'Cancelamento'}<div className="peq mut">{e.motivo}</div></td><td><b>{brl(e.valor)}</b></td><td className="peq">{e.por}</td><td><button className="btn sm" onClick={() => setM({ ...e, comprovante: '' })}>Pagar estorno</button></td></tr>)}
  </tbody></table>}
    {m && <Modal titulo={`Estorno ${m.v.protocolo} · ${brl(m.valor)}`} aoFechar={() => setM(null)} rodape={<BotaoAcao acao={async () => { await api('pagarEstorno', { vendaId: m.v.id, origem: m.origem, devolucaoId: m.devolucaoId, caixaId: cx.id, forma: m.forma, comprovante: m.comprovante }); toast('Estorno pago'); setM(null); aoPagar(); }}>Confirmar pagamento do estorno</BotaoAcao>}>
      <div className="grade g2"><Campo rotulo="Forma"><select className="inp" value={m.forma} onChange={(e) => setM({ ...m, forma: e.target.value })}><option value="DINHEIRO">Dinheiro</option><option value="PIX">PIX</option><option value="ESTORNO_CARTAO">Estorno no cartão</option><option value="FINANCIAMENTO">Cancelamento no financiamento</option></select></Campo>
        {m.forma !== 'DINHEIRO' && <Campo rotulo="Comprovante (ID do PIX ou protocolo do estorno)"><input className="inp" value={m.comprovante} onChange={(e) => setM({ ...m, comprovante: e.target.value })} /></Campo>}</div>
    </Modal>}
  </div>;
}

function Movimentos({ cx, aoMudar }: { cx: any; aoMudar: () => void }) {
  const s = useSessao(), toast = useToast(); const [m, setM] = useState<any>(null);
  const { itens } = useLista(query(T(s.tid!, 'lancamentosCaixa'), where('caixaId', '==', cx.id), orderBy('em', 'desc')), [cx.id]);
  return <div className="card col">
    <div className="linha"><button className="btn sec" onClick={() => setM({ tipo: 'SANGRIA', valor: '', motivo: '' })}>Sangria</button><button className="btn sec" onClick={() => setM({ tipo: 'SUPRIMENTO', valor: '', motivo: '' })}>Suprimento</button></div>
    {!itens ? <Carregando /> : !itens.length ? <div className="vazio">Nenhum movimento ainda.</div> : <table className="tab"><tbody>{itens.map((l: any) => <tr key={l.id}><td className="peq">{fmtData(l.em)}</td><td><b>{{ RECEBIMENTO: 'Recebimento', SANGRIA: 'Sangria', SUPRIMENTO: 'Suprimento', ESTORNO: 'Estorno' }[l.tipo as string]}</b> {l.protocolo && <span className="mono">{l.protocolo}</span>}<div className="peq mut">{l.motivo || ''}</div></td><td>{NOME[l.forma] || l.forma}</td><td style={{ color: l.valor < 0 ? 'var(--erro)' : 'var(--ok)', fontWeight: 600 }}>{brl(l.valor)}{l.troco ? <div className="peq mut" style={{ fontWeight: 400 }}>troco {brl(l.troco)}</div> : null}</td><td className="peq">{l.nome}</td></tr>)}</tbody></table>}
    {m && <Modal titulo={m.tipo === 'SANGRIA' ? 'Sangria (retirada de dinheiro)' : 'Suprimento (reforço de troco)'} aoFechar={() => setM(null)} rodape={<BotaoAcao acao={async () => { await api('movimentoCaixa', { caixaId: cx.id, ...m, valor: Number(m.valor) }); toast('Registrado'); setM(null); aoMudar(); }}>Confirmar</BotaoAcao>}>
      <div className="grade g2"><Campo rotulo="Valor"><input className="inp" type="number" step="0.01" value={m.valor} onChange={(e) => setM({ ...m, valor: e.target.value })} /></Campo><Campo rotulo="Motivo"><input className="inp" value={m.motivo} onChange={(e) => setM({ ...m, motivo: e.target.value })} /></Campo></div></Modal>}
  </div>;
}

function Fechamento({ cx, aoFechar }: { cx: any; aoFechar: () => void }) {
  const toast = useToast(); const [c, setC] = useState<Record<string, string>>({}); const [obs, setObs] = useState(''); const [res, setRes] = useState<any>(null);
  const formas = ['DINHEIRO', 'PIX', 'DEBITO', 'CREDITO', 'FINANCIAMENTO'];
  if (res) return <div className="card col"><Aviso tipo={res.divergencias.some((d: any) => Math.abs(d.diferenca) > 0.009) ? 'alerta' : 'ok'}>Caixa fechado.</Aviso>
    <table className="tab"><thead><tr><th>Forma</th><th>Esperado</th><th>Contado</th><th>Diferença</th></tr></thead><tbody>{res.divergencias.map((d: any) => <tr key={d.forma}><td>{NOME[d.forma]}</td><td>{brl(d.esperado)}</td><td>{brl(d.contado)}</td><td style={{ color: Math.abs(d.diferenca) > 0.009 ? 'var(--erro)' : undefined }}>{brl(d.diferenca)}</td></tr>)}</tbody></table>
    <button className="btn" onClick={aoFechar}>Concluir</button></div>;
  return <div className="card col" style={{ maxWidth: 640 }}>
    <p className="mut" style={{ margin: 0 }}>Conte o dinheiro da gaveta e some os comprovantes de cada forma. A diferença para o esperado fica registrada.</p>
    <table className="tab"><thead><tr><th>Forma</th><th>Esperado</th><th>Contado</th></tr></thead><tbody>{formas.map((f) => <tr key={f}><td>{NOME[f]}</td><td>{brl(cx.esperado[f])}</td><td><input className="inp" type="number" step="0.01" style={{ width: 140, height: 32 }} value={c[f] ?? ''} onChange={(e) => setC({ ...c, [f]: e.target.value })} /></td></tr>)}</tbody></table>
    <Campo rotulo="Observação (obrigatória se houver diferença)"><textarea className="inp" value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
    <BotaoAcao confirmar="Fechar o caixa? Depois disso não dá para receber nele." acao={async () => { setRes(await api('fecharCaixa', { caixaId: cx.id, contado: Object.fromEntries(formas.map((f) => [f, Number(c[f]) || 0])), obs })); toast('Caixa fechado'); }}>Fechar caixa</BotaoAcao>
  </div>;
}

export function RelatorioCaixas() {
  const L = useLojaSel(); const [de, setDe] = useState(new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10)); const [ate, setAte] = useState(new Date().toISOString().slice(0, 10)); const [r, setR] = useState<any>(null);
  return <div className="card col"><h2>Fechamentos por operador, loja e período</h2>
    <div className="linha">{L.seletor}<input className="inp" type="date" style={{ width: 'auto' }} value={de} onChange={(e) => setDe(e.target.value)} /><input className="inp" type="date" style={{ width: 'auto' }} value={ate} onChange={(e) => setAte(e.target.value)} />
      <BotaoAcao acao={async () => setR(await api('relatorioCaixa', { lojaId: L.loja, de: new Date(de + 'T00:00:00-03:00').getTime(), ate: new Date(ate + 'T23:59:59-03:00').getTime() }))}>Gerar</BotaoAcao></div>
    {r && <><table className="tab"><thead><tr><th>Loja · operador</th><th>Caixas</th><th>Recebido</th><th>Sangrias</th><th>Estornos</th><th>Diferenças</th></tr></thead><tbody>{r.porOperador.map((o: any) => <tr key={o.loja + o.operador}><td>{o.loja} · {o.operador}</td><td>{o.caixas}</td><td>{brl(o.recebido)}</td><td>{brl(o.sangrias)}</td><td>{brl(o.estornos)}</td><td style={{ color: Math.abs(o.diferenca) > 0.009 ? 'var(--erro)' : undefined }}>{brl(o.diferenca)}</td></tr>)}</tbody></table>
      <table className="tab"><thead><tr><th>Caixa</th><th>Loja</th><th>Operador</th><th>Aberto</th><th>Fechado</th><th>Situação</th></tr></thead><tbody>{r.caixas.map((c: any) => <tr key={c.id}><td className="mono">{c.codigo}</td><td>{c.lojaNome}</td><td>{c.operadorNome}</td><td className="peq">{fmtData(c.abertoEm)}</td><td className="peq">{fmtData(c.fechadoEm)}</td><td>{c.status === 'ABERTO' ? <span className="selo azul">Aberto</span> : (c.fechamento?.divergencias || []).some((d: any) => Math.abs(d.diferenca) > 0.009) ? <span className="selo alerta">Com diferença</span> : <span className="selo ok">Conferido</span>}</td></tr>)}</tbody></table></>}
  </div>;
}
