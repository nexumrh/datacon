/** Ramo RESTAURANTE: mesas e comandas (garçom), cozinha e bar (preparo) e delivery. A conta fechada vai para o DATACON CAIXA. */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, query, where, orderBy, limit } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista } from '../dados';
import { Topo, Aviso, Modal, Campo, BotaoAcao, brl, mascaraTel, useToast } from '../ui';
import { useLojaSel } from './estoque';
import { FORMAS } from '@nucleo/vendas';
import { fracionada } from '@nucleo/ramos';

const T = (tid: string, c: string) => collection(db, 'tenants', tid, c);
const Carregando = () => <p className="mut">Carregando…</p>;
const r2 = (n: number) => Math.round(n * 100) / 100;
const minutos = (ms: number) => Math.max(0, Math.floor((Date.now() - ms) / 60000));
const STATUS_ITEM: Record<string, { t: string; c: string }> = { PENDENTE: { t: 'Aguardando', c: 'alerta' }, PREPARO: { t: 'Em preparo', c: '' }, PRONTO: { t: 'Pronto', c: 'ok' }, ENTREGUE: { t: 'Entregue', c: 'ok' }, CANCELADO: { t: 'Cancelado', c: 'erro' } };
const ENTREGA: Record<string, string> = { RECEBIDO: 'Recebido', PREPARO: 'Em preparo', SAIU: 'Saiu para entrega', ENTREGUE: 'Entregue' };
const nomeComanda = (c: any) => (c.tipo === 'MESA' ? `Mesa ${c.mesa}` : c.tipo === 'DELIVERY' ? `Entrega · ${c.cliente?.nome || ''}` : `Balcão${c.cliente?.nome ? ' · ' + c.cliente.nome : ''}`);

/** Atualiza a tela a cada 30 s (tempo de espera dos pedidos). */
function useRelogio() { const [, set] = useState(0); useEffect(() => { const t = setInterval(() => set((n) => n + 1), 30000); return () => clearInterval(t); }, []); }

function useComandasAbertas(tid: string, loja: string) {
  const q = useMemo(() => (loja ? query(T(tid, 'comandas'), where('lojaId', '==', loja), where('status', '==', 'ABERTA')) : null), [tid, loja]);
  const r = useLista(q, [q]);
  return { ...r, itens: r.itens ? [...r.itens].sort((a: any, b: any) => a.abertaEm - b.abertaEm) : null };
}

// ======================= MESAS E COMANDAS =======================
export function Restaurante() {
  const s = useSessao(), L = useLojaSel(), toast = useToast(); useRelogio();
  const qm = useMemo(() => (L.loja ? query(T(s.tid!, 'mesas'), where('lojaId', '==', L.loja)) : null), [s.tid, L.loja]);
  const mesas = (useLista(qm, [qm]).itens || []).filter((m: any) => m.ativa !== false).sort((a: any, b: any) => a.numero - b.numero);
  const { itens: abertas, erro } = useComandasAbertas(s.tid!, L.loja);
  const porId = Object.fromEntries((abertas || []).map((c: any) => [c.id, c]));
  const [abrir, setAbrir] = useState<any>(null); const [aberta, setAberta] = useState<string | null>(null); const [cfgMesas, setCfgMesas] = useState<string | null>(null);
  const outras = (abertas || []).filter((c: any) => c.tipo === 'BALCAO');
  const ocupadas = mesas.filter((m: any) => m.comandaId).length, totalAberto = r2((abertas || []).reduce((t: number, c: any) => t + (c.total || 0), 0));

  async function abrirComanda() {
    const r = await api('abrirComanda', { lojaId: L.loja, tipo: abrir.tipo, mesa: abrir.mesa, pessoas: Number(abrir.pessoas) || 1, clienteNome: abrir.nome });
    toast(`Comanda ${r.numero} aberta`); setAbrir(null); setAberta(r.id);
  }
  if (!L.loja) return <div className="col"><Topo titulo="Mesas e comandas" /><div className="linha">{L.seletor}</div><Aviso>Escolha a loja.</Aviso></div>;
  return <div className="col">
    <Topo titulo="Mesas e comandas" sub="Toque na mesa livre para abrir a comanda; na ocupada, para lançar pedidos, ver o preparo e fechar a conta." acoes={<div className="linha">{L.seletor}
      {s.pode('restaurante.cadastrar') && <button className="btn sec" onClick={() => setAbrir({ tipo: 'BALCAO', nome: '', pessoas: 1 })}>Comanda de balcão</button>}
      {s.pode('restaurante.alterar') && <button className="btn sec" onClick={() => setCfgMesas(String(mesas.length || 10))}>Quantidade de mesas</button>}</div>} />
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <div className="grade g3">
      <div className="card"><div className="peq mut">Mesas ocupadas</div><b style={{ fontSize: 22 }}>{ocupadas} de {mesas.length}</b></div>
      <div className="card"><div className="peq mut">Comandas abertas</div><b style={{ fontSize: 22 }}>{abertas?.length ?? '…'}</b></div>
      <div className="card"><div className="peq mut">Consumo em aberto</div><b style={{ fontSize: 22 }}>{brl(totalAberto)}</b></div>
    </div>
    {!mesas.length && <Aviso>Nenhuma mesa cadastrada nesta loja.{s.pode('restaurante.alterar') ? ' Use "Quantidade de mesas".' : ' Peça ao gerente para cadastrar.'}</Aviso>}
    <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill,minmax(130px,1fr))' }}>
      {mesas.map((m: any) => { const c = m.comandaId ? porId[m.comandaId] : null, prontos = c ? c.itens.filter((i: any) => i.status === 'PRONTO').length : 0;
        return <button key={m.id} className="card" onClick={() => (c ? setAberta(c.id) : s.pode('restaurante.cadastrar') && setAbrir({ tipo: 'MESA', mesa: m.numero, pessoas: 2, nome: '' }))}
          style={{ textAlign: 'left', cursor: 'pointer', borderColor: c ? 'var(--pri, #2563eb)' : undefined, background: c ? 'color-mix(in srgb, var(--pri, #2563eb) 8%, transparent)' : undefined, minHeight: 96 }}>
          <div className="linha entre"><b style={{ fontSize: 18 }}>Mesa {m.numero}</b>{c ? <span className="selo">{minutos(c.abertaEm)} min</span> : <span className="selo ok">Livre</span>}</div>
          {c && <div className="peq" style={{ marginTop: 6 }}>{brl(c.total || 0)} · {c.pessoas} pessoa(s)</div>}
          {prontos > 0 && <div className="peq" style={{ marginTop: 4 }}><span className="selo ok">{prontos} pronto(s) para servir</span></div>}
        </button>; })}
    </div>
    {outras.length > 0 && <><h3>Balcão</h3><div className="card rolagem"><table className="tab"><tbody>{outras.map((c: any) => <tr key={c.id} className="clic" onClick={() => setAberta(c.id)}><td className="mono">{c.numero}</td><td>{nomeComanda(c)}</td><td>{minutos(c.abertaEm)} min</td><td style={{ textAlign: 'right' }}>{brl(c.total || 0)}</td></tr>)}</tbody></table></div></>}
    {abrir && <Modal titulo={abrir.tipo === 'MESA' ? `Abrir a mesa ${abrir.mesa}` : 'Comanda de balcão'} aoFechar={() => setAbrir(null)} rodape={<BotaoAcao acao={abrirComanda}>Abrir comanda</BotaoAcao>}>
      <div className="grade g2">
        {abrir.tipo === 'MESA' && <Campo rotulo="Pessoas na mesa"><input className="inp" type="number" min={1} value={abrir.pessoas} onChange={(e) => setAbrir({ ...abrir, pessoas: e.target.value })} /></Campo>}
        <Campo rotulo={abrir.tipo === 'MESA' ? 'Nome do cliente (opcional)' : 'Nome do cliente'}><input className="inp" value={abrir.nome} onChange={(e) => setAbrir({ ...abrir, nome: e.target.value })} /></Campo>
      </div>
    </Modal>}
    {cfgMesas !== null && <Modal titulo="Quantidade de mesas" aoFechar={() => setCfgMesas(null)} rodape={<BotaoAcao acao={async () => { await api('salvarMesas', { lojaId: L.loja, quantidade: Number(cfgMesas) }); toast('Mesas atualizadas'); setCfgMesas(null); }}>Salvar</BotaoAcao>}>
      <Campo rotulo="Mesas desta loja" dica="As mesas são numeradas de 1 até a quantidade. Mesa ocupada não pode ser removida."><input className="inp" type="number" min={0} max={200} value={cfgMesas} onChange={(e) => setCfgMesas(e.target.value)} /></Campo>
    </Modal>}
    {aberta && <Comanda id={aberta} comanda={porId[aberta]} mesasLivres={mesas.filter((m: any) => !m.comandaId).map((m: any) => m.numero)} aoFechar={() => setAberta(null)} />}
  </div>;
}

/** Cardápio para lançar pedidos: categorias, pesquisa, quantidade e observação. */
function Cardapio({ aoLancar }: { aoLancar: (itens: any[]) => Promise<void> }) {
  const s = useSessao();
  const cat = (useLista(query(T(s.tid!, 'acessorios'), where('ativo', '==', true)), [s.tid]).itens || []).filter((a: any) => !a.interno && a.tipo === 'OUTRO');
  const cats = [...new Set(cat.map((a: any) => a.categoria || 'Outros'))].sort();
  const [aba, setAba] = useState(''); const [busca, setBusca] = useState(''); const [pedido, setPedido] = useState<any[]>([]);
  const n = (v: string) => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const lista = cat.filter((a: any) => (!aba || (a.categoria || 'Outros') === aba) && (!busca || n(`${a.descricao} ${a.codigo}`).includes(n(busca)))).sort((a: any, b: any) => String(a.descricao).localeCompare(b.descricao));
  const mais = (a: any) => { const passo = fracionada(a.unidade) ? 0.1 : 1, ja = pedido.find((p) => p.itemId === a.id && !p.obs);
    setPedido(ja ? pedido.map((p) => (p === ja ? { ...p, qtd: Math.round((p.qtd + passo) * 1000) / 1000 } : p)) : [...pedido, { itemId: a.id, descricao: a.descricao, preco: a.preco, unidade: a.unidade, qtd: passo, obs: '' }]); };
  const total = r2(pedido.reduce((t, p) => t + p.preco * p.qtd, 0));
  return <div className="col">
    <div className="linha" style={{ flexWrap: 'wrap', gap: 6 }}><button className={'btn sm ' + (aba ? 'sec' : '')} onClick={() => setAba('')}>Tudo</button>{cats.map((c) => <button key={c} className={'btn sm ' + (aba === c ? '' : 'sec')} onClick={() => setAba(c)}>{c}</button>)}</div>
    <input className="inp" placeholder="Pesquisar no cardápio" value={busca} onChange={(e) => setBusca(e.target.value)} />
    <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))', maxHeight: 260, overflow: 'auto' }}>
      {!lista.length ? <div className="vazio">Nenhum item.</div> : lista.map((a: any) => <button key={a.id} className="card" style={{ textAlign: 'left', cursor: 'pointer', padding: 10 }} onClick={() => mais(a)}>
        <b className="peq">{a.descricao}</b><div className="peq mut">{brl(a.preco)}{a.unidade && a.unidade !== 'UN' ? ' / ' + a.unidade : ''}</div></button>)}
    </div>
    {pedido.length > 0 && <div className="card col" style={{ gap: 6 }}>
      {pedido.map((p, i) => <div key={i} className="linha" style={{ gap: 6, flexWrap: 'wrap' }}>
        <input className="inp" type="number" step={fracionada(p.unidade) ? '0.001' : '1'} min={0} style={{ width: 80 }} value={p.qtd} onChange={(e) => setPedido(pedido.map((x, j) => (j === i ? { ...x, qtd: Number(e.target.value) } : x)).filter((x) => x.qtd > 0))} />
        <span style={{ flex: 1, minWidth: 140 }}>{p.descricao}</span>
        <input className="inp" style={{ flex: 1, minWidth: 140 }} placeholder="Observação (sem cebola, ao ponto…)" value={p.obs} onChange={(e) => setPedido(pedido.map((x, j) => (j === i ? { ...x, obs: e.target.value } : x)))} />
        <span className="peq" style={{ minWidth: 80, textAlign: 'right' }}>{brl(p.preco * p.qtd)}</span>
        <button className="btn sec sm" onClick={() => setPedido(pedido.filter((_, j) => j !== i))}>Remover</button></div>)}
      <div className="linha entre"><b>Pedido: {brl(total)}</b><BotaoAcao acao={async () => { await aoLancar(pedido.map((p) => ({ itemId: p.itemId, qtd: p.qtd, obs: p.obs }))); setPedido([]); }}>Enviar pedido</BotaoAcao></div>
    </div>}
  </div>;
}

/** Comanda aberta: itens com a situação do preparo, novo pedido, troca de mesa, cancelamento e fechamento da conta. */
function Comanda({ id, comanda: c, mesasLivres, aoFechar }: { id: string; comanda: any; mesasLivres: number[]; aoFechar: () => void }) {
  const s = useSessao(), toast = useToast(), cfg = s.empresa?.config || {};
  const [modo, setModo] = useState<'' | 'pedido' | 'fechar' | 'mesa'>(''); const [forma, setForma] = useState('PIX'); const [semServico, setSemServico] = useState(false); const [fechada, setFechada] = useState<any>(null);
  if (fechada) return <Modal titulo="Conta fechada" aoFechar={aoFechar} rodape={<Link className="btn" to="/app/caixa">Receber no caixa</Link>}>
    <Aviso tipo="ok">Venda {fechada.protocolo} enviada ao DATACON CAIXA. Total {brl(fechada.total)} (consumo {brl(fechada.consumo)}{fechada.servico ? `, serviço ${brl(fechada.servico)}` : ''}{fechada.entrega ? `, entrega ${brl(fechada.entrega)}` : ''}).</Aviso>
  </Modal>;
  if (!c) return <Modal titulo="Comanda" aoFechar={aoFechar}><Carregando /></Modal>;
  const validos = c.itens.filter((i: any) => i.status !== 'CANCELADO'), consumo = r2(validos.reduce((t: number, i: any) => t + i.total, 0));
  const servico = semServico ? 0 : r2(consumo * (c.taxaServicoPct || 0) / 100), totalConta = r2(consumo + servico + (c.taxaEntrega || 0));
  const porPessoa = c.pessoas > 1 ? r2(totalConta / c.pessoas) : 0;
  return <Modal larga titulo={`${nomeComanda(c)} · ${c.numero}`} aoFechar={aoFechar} rodape={<div className="linha" style={{ flexWrap: 'wrap' }}>
    {s.pode('restaurante.cadastrar') && <button className="btn sec" onClick={() => setModo(modo === 'pedido' ? '' : 'pedido')}>Novo pedido</button>}
    {c.tipo === 'MESA' && s.pode('restaurante.cadastrar') && <button className="btn sec" onClick={() => setModo(modo === 'mesa' ? '' : 'mesa')}>Trocar de mesa</button>}
    {!validos.length && <BotaoAcao classe="btn sec" confirmar="Cancelar esta comanda vazia?" acao={async () => { await api('cancelarComanda', { comandaId: id }); toast('Comanda cancelada'); aoFechar(); }}>Cancelar comanda</BotaoAcao>}
    {validos.length > 0 && <button className="btn" onClick={() => setModo('fechar')}>Fechar conta</button>}
  </div>}>
    <div className="linha entre peq mut" style={{ marginBottom: 8 }}><span>Garçom: {c.garcomNome} · aberta há {minutos(c.abertaEm)} min{c.pessoas ? ` · ${c.pessoas} pessoa(s)` : ''}</span><b style={{ color: 'var(--txt)' }}>Consumo {brl(consumo)}</b></div>
    {c.cliente?.endereco && <Aviso>Entrega: {c.cliente.nome} · {c.cliente.telefone} · {c.cliente.endereco}{c.cliente.referencia ? ` (${c.cliente.referencia})` : ''}</Aviso>}
    {!c.itens.length ? <div className="vazio">Nenhum pedido lançado.</div> : <div className="rolagem"><table className="tab"><thead><tr><th>Qtde</th><th>Item</th><th>Situação</th><th style={{ textAlign: 'right' }}>Total</th><th></th></tr></thead><tbody>
      {c.itens.map((i: any) => <tr key={i.id} style={{ opacity: i.status === 'CANCELADO' ? 0.5 : 1 }}><td>{i.qtd}{i.unidade !== 'UN' ? ' ' + i.unidade : ''}</td><td>{i.descricao}{i.obs && <div className="peq mut">{i.obs}</div>}<div className="peq mut">{i.por} · {minutos(i.em)} min</div></td>
        <td><span className={'selo ' + STATUS_ITEM[i.status].c}>{STATUS_ITEM[i.status].t}</span></td><td style={{ textAlign: 'right' }}>{brl(i.total)}</td>
        <td><div className="linha fim">{i.status === 'PRONTO' && <BotaoAcao classe="btn sec sm" acao={() => api('statusPedido', { comandaId: id, item: i.id, status: 'ENTREGUE' })}>Servido</BotaoAcao>}
          {i.status !== 'CANCELADO' && s.pode('restaurante.cancelar') && <BotaoAcao classe="btn sec sm" acao={async () => { const motivo = prompt('Motivo do cancelamento do item'); if (!motivo) return; await api('cancelarPedido', { comandaId: id, item: i.id, motivo }); toast('Item cancelado'); }}>Cancelar</BotaoAcao>}</div></td></tr>)}
    </tbody></table></div>}
    {modo === 'pedido' && <div style={{ marginTop: 12 }}><h3>Novo pedido</h3><Cardapio aoLancar={async (itens) => { await api('lancarPedido', { comandaId: id, itens }); toast('Pedido enviado'); setModo(''); }} /></div>}
    {modo === 'mesa' && <div className="linha" style={{ marginTop: 12, flexWrap: 'wrap', gap: 6 }}><span className="peq mut">Mudar para a mesa:</span>{!mesasLivres.length ? <span className="peq">Nenhuma mesa livre.</span> : mesasLivres.map((n) => <BotaoAcao key={n} classe="btn sec sm" acao={async () => { await api('trocarMesa', { comandaId: id, mesa: n }); toast(`Comanda na mesa ${n}`); setModo(''); }}>{String(n)}</BotaoAcao>)}</div>}
    {modo === 'fechar' && <div className="card col" style={{ marginTop: 12, gap: 8 }}>
      <h3 style={{ margin: 0 }}>Fechar a conta</h3>
      <div className="linha entre"><span>Consumo</span><b>{brl(consumo)}</b></div>
      {c.taxaServicoPct > 0 && <div className="linha entre"><label className="linha peq"><input type="checkbox" checked={!semServico} onChange={(e) => setSemServico(!e.target.checked)} /> Taxa de serviço ({c.taxaServicoPct}%, opcional para o cliente)</label><b>{brl(servico)}</b></div>}
      {c.taxaEntrega > 0 && <div className="linha entre"><span>Taxa de entrega</span><b>{brl(c.taxaEntrega)}</b></div>}
      <div className="linha entre" style={{ fontSize: 18 }}><b>Total</b><b>{brl(totalConta)}</b></div>
      {porPessoa > 0 && <div className="peq mut">Dividido por {c.pessoas}: {brl(porPessoa)} por pessoa (no caixa dá para receber em várias formas).</div>}
      <Campo rotulo="Forma de pagamento prevista"><select className="inp" value={forma} onChange={(e) => setForma(e.target.value)}>{Object.entries(FORMAS).filter(([k]) => !['CREDITO_TROCA', 'FINANCIAMENTO', 'CASHBACK'].includes(k)).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
      {cfg.taxaServicoPct === undefined && c.tipo === 'MESA' && <p className="peq mut" style={{ margin: 0 }}>A taxa de serviço é definida em Configurações.</p>}
      <div className="linha fim"><BotaoAcao acao={async () => { const r = await api('fecharComanda', { comandaId: id, forma, semServico }); setFechada(r); }}>Fechar e enviar ao caixa</BotaoAcao></div>
    </div>}
  </Modal>;
}

// ======================= COZINHA E BAR =======================
export function Cozinha() {
  const s = useSessao(), L = useLojaSel(); useRelogio();
  const { itens: abertas, erro } = useComandasAbertas(s.tid!, L.loja);
  const [setor, setSetor] = useState('');
  const fila = (abertas || []).flatMap((c: any) => c.itens.filter((i: any) => ['PENDENTE', 'PREPARO', 'PRONTO'].includes(i.status)).map((i: any) => ({ ...i, comanda: c })));
  const setores = [...new Set(fila.map((i: any) => i.setor || 'Cozinha'))].sort();
  const vis = fila.filter((i: any) => !setor || (i.setor || 'Cozinha') === setor).sort((a: any, b: any) => a.em - b.em);
  const col = (st: string, titulo: string, prox?: { st: string; t: string }) => <div className="card col" style={{ gap: 8, minWidth: 0 }}>
    <div className="linha entre"><h3 style={{ margin: 0 }}>{titulo}</h3><span className="selo">{vis.filter((i: any) => i.status === st).length}</span></div>
    {vis.filter((i: any) => i.status === st).map((i: any) => { const m = minutos(i.em), atraso = i.status !== 'PRONTO' && m >= 20;
      return <div key={i.id} className="card" style={{ padding: 10, borderColor: atraso ? 'var(--erro, #dc2626)' : undefined }}>
        <div className="linha entre"><b>{i.qtd}{i.unidade !== 'UN' ? ' ' + i.unidade : 'x'} {i.descricao}</b><span className={'selo ' + (atraso ? 'erro' : '')}>{m} min</span></div>
        {i.obs && <div className="peq" style={{ marginTop: 4 }}><b>Obs.:</b> {i.obs}</div>}
        <div className="linha entre peq mut" style={{ marginTop: 6 }}><span>{nomeComanda(i.comanda)} · {i.setor || 'Cozinha'}</span>
          {prox && <BotaoAcao classe="btn sm" acao={() => api('statusPedido', { comandaId: i.comanda.id, item: i.id, status: prox.st })}>{prox.t}</BotaoAcao>}</div>
      </div>; })}
  </div>;
  return <div className="col">
    <Topo titulo="Cozinha e bar" sub="Pedidos por ordem de chegada. Em vermelho, os que esperam há 20 minutos ou mais. O garçom é avisado quando o pedido fica pronto." acoes={<div className="linha">{L.seletor}
      <select className="inp" style={{ width: 'auto' }} value={setor} onChange={(e) => setSetor(e.target.value)}><option value="">Todos os setores</option>{setores.map((x) => <option key={x}>{x}</option>)}</select></div>} />
    {!L.loja && <Aviso>Escolha a loja.</Aviso>}
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    {L.loja && !abertas ? <Carregando /> : L.loja && <div className="grade g3" style={{ alignItems: 'start' }}>
      {col('PENDENTE', 'Aguardando', { st: 'PREPARO', t: 'Iniciar preparo' })}
      {col('PREPARO', 'Em preparo', { st: 'PRONTO', t: 'Pronto' })}
      {col('PRONTO', 'Pronto para servir', { st: 'ENTREGUE', t: 'Servido' })}
    </div>}
  </div>;
}

// ======================= DELIVERY =======================
export function Delivery() {
  const s = useSessao(), L = useLojaSel(), toast = useToast(); useRelogio();
  const { itens: abertas, erro } = useComandasAbertas(s.tid!, L.loja);
  const qF = useMemo(() => (L.loja ? query(T(s.tid!, 'comandas'), where('lojaId', '==', L.loja), where('status', '==', 'FECHADA'), orderBy('abertaEm', 'desc'), limit(60)) : null), [s.tid, L.loja]);
  const fechadas = (useLista(qF, [qF]).itens || []).filter((c: any) => c.tipo === 'DELIVERY' && c.statusEntrega !== 'ENTREGUE');
  const pedidos = [...(abertas || []).filter((c: any) => c.tipo === 'DELIVERY'), ...fechadas];
  const [novo, setNovo] = useState<any>(null); const [aberta, setAberta] = useState<string | null>(null);
  const cfg = s.empresa?.config || {};
  if (!L.loja) return <div className="col"><Topo titulo="Delivery" /><div className="linha">{L.seletor}</div><Aviso>Escolha a loja.</Aviso></div>;
  const porId = Object.fromEntries((abertas || []).map((c: any) => [c.id, c]));
  const prox: Record<string, string> = { RECEBIDO: 'PREPARO', PREPARO: 'SAIU', SAIU: 'ENTREGUE' };
  return <div className="col">
    <Topo titulo="Delivery" sub={`Pedidos para entrega${cfg.taxaEntrega ? ` · taxa de entrega ${brl(cfg.taxaEntrega)}` : ''}. Lance os itens, feche a conta e acompanhe até a entrega.`} acoes={<div className="linha">{L.seletor}{s.pode('restaurante.cadastrar') && <button className="btn" onClick={() => setNovo({ nome: '', telefone: '', endereco: '', referencia: '' })}>Novo pedido de entrega</button>}</div>} />
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <div className="grade g4" style={{ alignItems: 'start' }}>
      {Object.entries(ENTREGA).map(([st, t]) => <div key={st} className="card col" style={{ gap: 8, minWidth: 0 }}>
        <div className="linha entre"><h3 style={{ margin: 0 }}>{t}</h3><span className="selo">{pedidos.filter((c: any) => (c.statusEntrega || 'RECEBIDO') === st).length}</span></div>
        {pedidos.filter((c: any) => (c.statusEntrega || 'RECEBIDO') === st).map((c: any) => <div key={c.id} className="card" style={{ padding: 10 }}>
          <div className="linha entre"><b>{c.cliente?.nome}</b><span className="selo">{minutos(c.abertaEm)} min</span></div>
          <div className="peq mut">{c.cliente?.endereco}</div><div className="peq">{brl(c.total || 0)} · {c.status === 'FECHADA' ? `conta ${c.protocolo}` : 'conta aberta'}</div>
          <div className="linha" style={{ marginTop: 6, flexWrap: 'wrap', gap: 6 }}>
            {c.status === 'ABERTA' && <button className="btn sec sm" onClick={() => setAberta(c.id)}>Abrir</button>}
            {prox[st] && <BotaoAcao classe="btn sm" acao={async () => { let entregador; if (prox[st] === 'SAIU') { entregador = prompt('Entregador'); if (entregador === null) return; } await api('statusEntrega', { comandaId: c.id, status: prox[st], entregador }); }}>{ENTREGA[prox[st]]}</BotaoAcao>}
          </div></div>)}
      </div>)}
    </div>
    {novo && <Modal titulo="Novo pedido de entrega" aoFechar={() => setNovo(null)} rodape={<BotaoAcao acao={async () => { const r = await api('abrirComanda', { lojaId: L.loja, tipo: 'DELIVERY', clienteNome: novo.nome, clienteTelefone: novo.telefone, endereco: novo.endereco, referencia: novo.referencia }); toast(`Pedido ${r.numero} aberto`); setNovo(null); setAberta(r.id); }}>Abrir pedido</BotaoAcao>}>
      <div className="grade g2">
        <Campo rotulo="Nome do cliente"><input className="inp" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} /></Campo>
        <Campo rotulo="Telefone (WhatsApp)"><input className="inp" inputMode="tel" value={novo.telefone} onChange={(e) => setNovo({ ...novo, telefone: mascaraTel(e.target.value) })} /></Campo>
        <Campo rotulo="Endereço completo"><input className="inp" value={novo.endereco} onChange={(e) => setNovo({ ...novo, endereco: e.target.value })} /></Campo>
        <Campo rotulo="Ponto de referência (opcional)"><input className="inp" value={novo.referencia} onChange={(e) => setNovo({ ...novo, referencia: e.target.value })} /></Campo>
      </div>
    </Modal>}
    {aberta && <Comanda id={aberta} comanda={porId[aberta]} mesasLivres={[]} aoFechar={() => setAberta(null)} />}
  </div>;
}
