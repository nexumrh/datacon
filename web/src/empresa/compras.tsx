import { useMemo, useState } from 'react';
import { collection, query, orderBy, limit, where, doc } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { Topo, Aviso, Modal, Campo, BotaoAcao, fmtData, brl, useToast } from '../ui';
import { useLojaSel } from './estoque';
import { imeiValido } from '@nucleo/estoque';
import { Anexos } from './etapa8';

const T = (tid: string, c: string) => collection(db, 'tenants', tid, c);
const Carregando = () => <p className="mut">Carregando…</p>;
const ST: Record<string, [string, string]> = { SOLICITADO: ['Aguardando aprovação', 'alerta'], APROVADO: ['Aprovado', 'azul'], ENVIADO: ['Enviado ao fornecedor', 'azul'], RECEBIDO_PARCIAL: ['Recebido em parte', 'alerta'], RECEBIDO: ['Recebido', 'ok'], REPROVADO: ['Reprovado', ''], CANCELADO: ['Cancelado', ''] };
const Selo = ({ s }: { s: string }) => <span className={'selo ' + (ST[s]?.[1] ?? '')}>{ST[s]?.[0] || s}</span>;

export function Compras() {
  const s = useSessao(), L = useLojaSel(); const [status, setStatus] = useState(''); const [novo, setNovo] = useState(false); const [sel, setSel] = useState<string | null>(null);
  const q = useMemo(() => (L.loja ? query(T(s.tid!, 'pedidosCompra'), where('lojaId', '==', L.loja), orderBy('criadoEm', 'desc'), limit(300)) : s.escopo === 'todas' ? query(T(s.tid!, 'pedidosCompra'), orderBy('criadoEm', 'desc'), limit(300)) : null), [s.tid, L.loja]);
  const { itens } = useLista(q, [q]);
  const l = (itens || []).filter((p: any) => !status || p.status === status);
  return <div className="col">
    <Topo titulo="Compras" sub="Pedidos de compra com aprovação interna, recebimento conferido com a nota fiscal, entrada no estoque e contas a pagar." acoes={s.pode('compras.cadastrar') && <button className="btn" onClick={() => setNovo(true)}>Novo pedido</button>} />
    <div className="linha">{L.seletor}<select className="inp" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todas as situações</option>{Object.entries(ST).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></div>
    <div className="card rolagem">{!itens ? <Carregando /> : !l.length ? <div className="vazio">Nenhum pedido.</div> : <table className="tab"><thead><tr><th>Pedido</th><th>Fornecedor</th><th>Loja</th><th>Itens</th><th>Total</th><th>Previsão</th><th>Situação</th></tr></thead><tbody>
      {l.map((p: any) => <tr key={p.id} style={{ cursor: 'pointer' }} onClick={() => setSel(p.id)}><td className="mono">{p.codigo}</td><td>{p.fornecedorNome}</td><td>{p.lojaNome}</td><td className="peq">{p.linhas.map((x: any) => `${x.qtd}x ${x.descricao}`).join(', ')}</td><td>{brl(p.total)}</td><td className="peq">{p.previsaoEntrega ? fmtData(p.previsaoEntrega).slice(0, 10) : '—'}</td><td><Selo s={p.status} /></td></tr>)}
    </tbody></table>}</div>
    {novo && <NovoPedido lojas={L.lojas} lojaInicial={L.loja} aoFechar={() => setNovo(false)} />}
    {sel && <DetalhePedido id={sel} aoFechar={() => setSel(null)} />}
  </div>;
}

function NovoPedido({ lojas, lojaInicial, aoFechar }: { lojas: any[]; lojaInicial: string; aoFechar: () => void }) {
  const s = useSessao(), toast = useToast();
  const forn = useLista(query(T(s.tid!, 'fornecedores'), orderBy('nome')), [s.tid]).itens || [];
  const acess = useLista(query(T(s.tid!, 'acessorios'), where('ativo', '==', true)), [s.tid]).itens || [];
  const [f, setF] = useState<any>({ fornecedorId: '', lojaId: lojaInicial || lojas[0]?.id || '', previsaoEntrega: '', parcelas: 1, primeiroVencimentoDias: 30, intervaloDias: 30, obs: '' });
  const [linhas, setLinhas] = useState<any[]>([]); const [ap, setAp] = useState({ marca: '', modelo: '', capacidade: '', cor: '', qtd: '1', preco: '', precoVenda: '' }); const [ac, setAc] = useState({ id: '', qtd: '1', preco: '' });
  const fornSel = forn.find((x: any) => x.id === f.fornecedorId);
  const total = linhas.reduce((a, l) => a + l.qtd * l.preco, 0);
  return <Modal larga titulo="Novo pedido de compra" aoFechar={aoFechar} rodape={<BotaoAcao desabilitado={!f.fornecedorId || !linhas.length} acao={async () => { const r = await api('criarPedidoCompra', { ...f, itens: linhas, condicaoPagamento: { parcelas: Number(f.parcelas), primeiroVencimentoDias: Number(f.primeiroVencimentoDias), intervaloDias: Number(f.intervaloDias) } }); toast(`Pedido ${r.codigo} enviado para aprovação`); aoFechar(); }}>Solicitar ({brl(total)})</BotaoAcao>}>
    <div className="col">
      <div className="grade g3">
        <Campo rotulo="Fornecedor"><select className="inp" value={f.fornecedorId} onChange={(e) => { const x = forn.find((y: any) => y.id === e.target.value); setF({ ...f, fornecedorId: e.target.value, primeiroVencimentoDias: x?.prazoPagamentoDias || 30 }); }}><option value="">Escolha</option>{forn.filter((x: any) => x.ativo !== false).map((x: any) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></Campo>
        <Campo rotulo="Loja solicitante (recebe)"><select className="inp" value={f.lojaId} onChange={(e) => setF({ ...f, lojaId: e.target.value })}>{lojas.filter((l) => l.situacao === 'ATIVA').map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo>
        <Campo rotulo="Previsão de entrega"><input className="inp" type="date" value={f.previsaoEntrega} onChange={(e) => setF({ ...f, previsaoEntrega: e.target.value })} /></Campo>
        <Campo rotulo="Parcelas do pagamento"><input className="inp" type="number" min={1} max={12} value={f.parcelas} onChange={(e) => setF({ ...f, parcelas: e.target.value })} /></Campo>
        <Campo rotulo="1º vencimento (dias após a nota)"><input className="inp" type="number" value={f.primeiroVencimentoDias} onChange={(e) => setF({ ...f, primeiroVencimentoDias: e.target.value })} /></Campo>
        <Campo rotulo="Intervalo entre parcelas (dias)"><input className="inp" type="number" value={f.intervaloDias} onChange={(e) => setF({ ...f, intervaloDias: e.target.value })} /></Campo>
      </div>
      {fornSel && (fornSel.condicoes || fornSel.produtos?.length) && <Aviso>{fornSel.condicoes}{fornSel.produtos?.length ? ` · Tabela do fornecedor: ${fornSel.produtos.slice(0, 6).map((p: any) => `${p.descricao} ${brl(p.preco)}`).join('; ')}` : ''}</Aviso>}
      <div className="card col" style={{ boxShadow: 'none', background: 'var(--fundo)' }}><b>Aparelhos</b><div className="grade g4">
        {(['marca', 'modelo', 'capacidade', 'cor'] as const).map((k) => <input key={k} className="inp" placeholder={{ marca: 'Marca', modelo: 'Modelo', capacidade: 'Capacidade', cor: 'Cor' }[k]} value={ap[k]} onChange={(e) => setAp({ ...ap, [k]: e.target.value })} />)}
        <input className="inp" type="number" placeholder="Quantidade" value={ap.qtd} onChange={(e) => setAp({ ...ap, qtd: e.target.value })} /><input className="inp" type="number" step="0.01" placeholder="Custo unitário" value={ap.preco} onChange={(e) => setAp({ ...ap, preco: e.target.value })} /><input className="inp" type="number" step="0.01" placeholder="Preço de venda" value={ap.precoVenda} onChange={(e) => setAp({ ...ap, precoVenda: e.target.value })} />
        <button className="btn sec" disabled={!ap.marca || !ap.modelo || !Number(ap.qtd)} onClick={() => { setLinhas([...linhas, { tipo: 'APARELHO', ...ap, qtd: Number(ap.qtd), preco: Number(ap.preco) || 0, precoVenda: Number(ap.precoVenda) || 0, descricao: `${ap.marca} ${ap.modelo} ${ap.capacidade} ${ap.cor}`.trim() }]); setAp({ marca: '', modelo: '', capacidade: '', cor: '', qtd: '1', preco: '', precoVenda: '' }); }}>Adicionar</button></div></div>
      <div className="card col" style={{ boxShadow: 'none', background: 'var(--fundo)' }}><b>Capas, películas e acessórios</b><div className="linha">
        <select className="inp" style={{ flex: 1 }} value={ac.id} onChange={(e) => setAc({ ...ac, id: e.target.value })}><option value="">Escolha o produto</option>{acess.map((x: any) => <option key={x.id} value={x.id}>{x.codigo} · {x.descricao || `${x.tipoProduto || ''} ${x.modeloCompativel || ''}`}</option>)}</select>
        <input className="inp" type="number" style={{ width: 100 }} value={ac.qtd} onChange={(e) => setAc({ ...ac, qtd: e.target.value })} /><input className="inp" type="number" step="0.01" style={{ width: 130 }} placeholder="Custo unitário" value={ac.preco} onChange={(e) => setAc({ ...ac, preco: e.target.value })} />
        <button className="btn sec" disabled={!ac.id} onClick={() => { const x = acess.find((y: any) => y.id === ac.id); setLinhas([...linhas, { tipo: 'ACESSORIO', acessorioId: ac.id, qtd: Number(ac.qtd) || 1, preco: Number(ac.preco) || 0, descricao: `${x.codigo} ${x.descricao || x.modeloCompativel || ''}` }]); setAc({ id: '', qtd: '1', preco: '' }); }}>Adicionar</button></div></div>
      {linhas.map((l, n) => <div key={n} className="linha entre"><span>{l.qtd}x {l.descricao} · {brl(l.preco)} cada{l.precoVenda ? ` · venda ${brl(l.precoVenda)}` : ''}</span><button className="btn sec sm" onClick={() => setLinhas(linhas.filter((_, k) => k !== n))}>Tirar</button></div>)}
      <Campo rotulo="Observação"><input className="inp" value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></Campo>
    </div>
  </Modal>;
}

function DetalhePedido({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const s = useSessao(), toast = useToast(), p = useDoc(doc(db, 'tenants', s.tid!, 'pedidosCompra', id), [id]); const [rec, setRec] = useState<any>(null);
  if (!p) return null;
  const pendente = p.linhas.some((l: any) => l.recebido < l.qtd);
  return <Modal larga titulo={`Pedido ${p.codigo}`} aoFechar={aoFechar} rodape={<>
    {p.status === 'SOLICITADO' && s.pode('compras.aprovar') && <><BotaoAcao classe="btn sec" acao={async () => { const m = prompt('Motivo da reprovação:'); if (m) await api('aprovarPedidoCompra', { id, aprovar: false, motivo: m }); }}>Reprovar</BotaoAcao><BotaoAcao acao={() => api('aprovarPedidoCompra', { id, aprovar: true })}>Aprovar</BotaoAcao></>}
    {p.status === 'APROVADO' && s.pode('compras.alterar') && <BotaoAcao classe="btn sec" acao={() => api('enviarPedidoCompra', { id })}>Marcar como enviado ao fornecedor</BotaoAcao>}
    {['SOLICITADO', 'APROVADO', 'ENVIADO'].includes(p.status) && s.pode('compras.aprovar') && <BotaoAcao classe="btn perigo" acao={async () => { const m = prompt('Motivo do cancelamento:'); if (m) await api('cancelarPedidoCompra', { id, motivo: m }); }}>Cancelar</BotaoAcao>}
    {['APROVADO', 'ENVIADO', 'RECEBIDO_PARCIAL'].includes(p.status) && pendente && s.pode('compras.receber') && <button className="btn" onClick={() => setRec({ nf: { numero: '', serie: '', valorTotal: '', data: new Date().toISOString().slice(0, 10) }, linhas: Object.fromEntries(p.linhas.map((l: any, i: number) => [i, { qtd: l.qtd - l.recebido, imeis: '', precoVenda: l.precoVenda || '' }])), obs: '' })}>Receber mercadoria</button>}
  </>}>
    <div className="col">
      <div className="linha entre"><Selo s={p.status} /><span className="peq mut">{p.fornecedorNome} · {p.lojaNome} · por {p.solicitadoPorNome}{p.aprovadoPor ? ` · aprovado por ${p.aprovadoPor}` : ''}</span></div>
      <table className="tab"><thead><tr><th>Item</th><th>Pedido</th><th>Recebido</th><th>Custo</th><th>Total</th></tr></thead><tbody>{p.linhas.map((l: any, i: number) => <tr key={i}><td>{l.descricao}{l.precoVenda ? <div className="peq mut">venda {brl(l.precoVenda)}</div> : null}</td><td>{l.qtd}</td><td style={{ color: l.recebido < l.qtd ? 'var(--alerta)' : 'var(--ok)' }}>{l.recebido}</td><td>{brl(l.preco)}</td><td>{brl(l.qtd * l.preco)}</td></tr>)}</tbody></table>
      <div className="linha fim"><b>Total {brl(p.total)}</b><span className="peq mut">Pagamento em {p.condicaoPagamento.parcelas}x, 1º vencimento {p.condicaoPagamento.primeiroVencimentoDias} dias após a nota</span></div>
      {p.recebimentos.map((r: any, n: number) => <div key={n} className="card col" style={{ boxShadow: 'none' }}><b>Recebimento {n + 1} · {fmtData(r.em)} · {r.por}</b><div className="peq">NF {r.notaFiscal.numero} · {brl(r.notaFiscal.valorTotal)} · itens a preço do pedido {brl(r.valorRecebido)}</div>{r.aparelhos.length > 0 && <div className="peq mono">{r.aparelhos.join(' · ')}</div>}{r.divergencias.map((d: string) => <Aviso key={d} tipo="alerta">{d}</Aviso>)}</div>)}
      <Anexos tipo="PEDIDO_COMPRA" id={id} rotulo={p.codigo} categoria="NOTA_FISCAL" lojaId={p.lojaId} />
      <table className="tab"><tbody>{p.historico.map((h: any, n: number) => <tr key={n}><td className="peq">{fmtData(h.em)}</td><td>{h.evento}{h.obs && <div className="peq mut">{h.obs}</div>}</td><td className="peq">{h.por}</td></tr>)}</tbody></table>
    </div>
    {rec && <Modal larga titulo={`Receber ${p.codigo}`} aoFechar={() => setRec(null)} rodape={<BotaoAcao acao={async () => {
      const linhas = Object.entries(rec.linhas).map(([i, x]: any) => ({ indice: Number(i), qtd: Number(x.qtd) || 0, precoVenda: Number(x.precoVenda) || undefined, imeis: p.linhas[Number(i)].tipo === 'APARELHO' ? String(x.imeis).split(/[\s,;]+/).filter(Boolean).map((imei: string) => ({ imei })) : undefined })).filter((x) => x.qtd > 0);
      const r = await api('receberPedidoCompra', { id, notaFiscal: { ...rec.nf, valorTotal: Number(rec.nf.valorTotal) }, linhas, obs: rec.obs }); toast(r.divergencias.length ? 'Recebido com divergência' : 'Recebido: estoque e contas a pagar lançados', r.divergencias.length > 0); setRec(null); }}>Confirmar recebimento</BotaoAcao>}>
      <div className="col"><div className="grade g4"><Campo rotulo="Nº da nota fiscal"><input className="inp" value={rec.nf.numero} onChange={(e) => setRec({ ...rec, nf: { ...rec.nf, numero: e.target.value } })} /></Campo><Campo rotulo="Série"><input className="inp" value={rec.nf.serie} onChange={(e) => setRec({ ...rec, nf: { ...rec.nf, serie: e.target.value } })} /></Campo><Campo rotulo="Valor total da nota"><input className="inp" type="number" step="0.01" value={rec.nf.valorTotal} onChange={(e) => setRec({ ...rec, nf: { ...rec.nf, valorTotal: e.target.value } })} /></Campo><Campo rotulo="Data da nota"><input className="inp" type="date" value={rec.nf.data} onChange={(e) => setRec({ ...rec, nf: { ...rec.nf, data: e.target.value } })} /></Campo></div>
        {p.linhas.map((l: any, i: number) => { if (l.recebido >= l.qtd) return null; const x = rec.linhas[i], ims = String(x.imeis).split(/[\s,;]+/).filter(Boolean), ruins = ims.filter((m: string) => !imeiValido(m));
          return <div key={i} className="card col" style={{ boxShadow: 'none', background: 'var(--fundo)' }}><div className="linha entre"><b>{l.descricao}</b><span className="peq">pendente {l.qtd - l.recebido}</span></div>
            <div className="linha"><Campo rotulo="Quantidade que chegou"><input className="inp" type="number" min={0} max={l.qtd - l.recebido} style={{ width: 120 }} value={x.qtd} onChange={(e) => setRec({ ...rec, linhas: { ...rec.linhas, [i]: { ...x, qtd: e.target.value } } })} /></Campo>
              {l.tipo === 'APARELHO' && !l.precoVenda && <Campo rotulo="Preço de venda"><input className="inp" type="number" step="0.01" style={{ width: 140 }} value={x.precoVenda} onChange={(e) => setRec({ ...rec, linhas: { ...rec.linhas, [i]: { ...x, precoVenda: e.target.value } } })} /></Campo>}</div>
            {l.tipo === 'APARELHO' && <Campo rotulo={`IMEIs (${ims.length} de ${x.qtd})`} dica="Leia um por linha com o leitor."><textarea className="inp mono" rows={3} value={x.imeis} onChange={(e) => setRec({ ...rec, linhas: { ...rec.linhas, [i]: { ...x, imeis: e.target.value } } })} /></Campo>}
            {ruins.length > 0 && <span className="peq" style={{ color: 'var(--erro)' }}>IMEI inválido: {ruins.join(', ')}</span>}</div>; })}
        <Campo rotulo="Observação"><input className="inp" value={rec.obs} onChange={(e) => setRec({ ...rec, obs: e.target.value })} /></Campo>
        <p className="peq mut">O sistema compara o pedido, a nota fiscal e a quantidade recebida, dá entrada no estoque com o custo do pedido e lança as contas a pagar pela condição combinada.</p></div>
    </Modal>}
  </Modal>;
}
