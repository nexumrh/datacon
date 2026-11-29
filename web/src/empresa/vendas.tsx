import { enfileirar, novaChave } from '../contingencia';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { collection, query, orderBy, limit, where, doc } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { Topo, Aviso, Modal, Campo, BotaoAcao, fmtData, brl, mascaraCpf, mascaraTel, useToast } from '../ui';
import { useLojaSel } from './estoque';
import { pdfOrdem } from '../documentos';
import { ReceberVenda, NotaInfo } from './caixa';
import { totais, limiteDesconto, validarPagamentos, FORMAS, STATUS_VENDA } from '@nucleo/vendas';
import { cpfValido, UFS } from '@nucleo/valida';

const T = (tid: string, c: string) => collection(db, 'tenants', tid, c);
const Carregando = () => <p className="mut">Carregando…</p>;
const FORMAS_VENDA = Object.entries(FORMAS).filter(([k]) => k !== 'CREDITO_TROCA');
const MOTIVOS: Record<string, string> = { PRECO: 'Preço', SEM_ESTOQUE: 'Sem o produto desejado', CREDITO_NEGADO: 'Crédito ou financiamento negado', DESISTENCIA: 'Cliente desistiu', CONCORRENCIA: 'Comprou na concorrência', PAGAMENTO_NAO_CONFIRMADO: 'Pagamento não confirmado', OUTRO: 'Outro' };
const COR: Record<string, string> = { ORCAMENTO: 'azul', DESCONTO_PENDENTE: 'alerta', AGUARDANDO_PAGAMENTO: 'alerta', RESERVA_VENCIDA: 'erro', PAGA: 'ok', PERDIDA: '', CANCELADA: '', ORCAMENTO_VENCIDO: '', DEVOLVIDA: '', DEVOLVIDA_PARCIAL: 'alerta' };
export const SeloVenda = ({ s }: { s: string }) => <span className={'selo ' + (COR[s] ?? '')}>{STATUS_VENDA[s]?.rotulo || s}</span>;
const abrirPdf = (v: any, empresa: string) => window.open(URL.createObjectURL(pdfOrdem(v, empresa).output('blob')), '_blank');

/** Pagamentos (vários meios na mesma venda). */
function EditorPagamentos({ total, pag, setPag, parcelasMax }: { total: number; pag: any[]; setPag: (p: any[]) => void; parcelasMax: number }) {
  const soma = pag.reduce((s, p) => s + (Number(p.valor) || 0), 0), falta = Math.round((total - soma) * 100) / 100;
  return <div className="col">
    {pag.map((p, n) => <div key={n} className="linha">
      <select className="inp" style={{ width: 'auto' }} value={p.forma} onChange={(e) => setPag(pag.map((x, k) => k === n ? { ...x, forma: e.target.value, parcelas: 1 } : x))}>{FORMAS_VENDA.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      <input className="inp" type="number" step="0.01" style={{ width: 130 }} value={p.valor} onChange={(e) => setPag(pag.map((x, k) => k === n ? { ...x, valor: e.target.value } : x))} />
      {p.forma === 'CREDITO' && <select className="inp" style={{ width: 'auto' }} value={p.parcelas} onChange={(e) => setPag(pag.map((x, k) => k === n ? { ...x, parcelas: Number(e.target.value) } : x))}>{Array.from({ length: parcelasMax }, (_, i) => i + 1).map((i) => <option key={i} value={i}>{i}x {p.valor ? `de ${brl(Number(p.valor) / i)}` : ''}</option>)}</select>}
      {p.forma === 'FINANCIAMENTO' && <><input className="inp" style={{ width: 160 }} placeholder="Parceiro" value={p.parceiro || ''} onChange={(e) => setPag(pag.map((x, k) => k === n ? { ...x, parceiro: e.target.value } : x))} /><input className="inp" type="number" style={{ width: 90 }} title="Parcelas" value={p.parcelas} onChange={(e) => setPag(pag.map((x, k) => k === n ? { ...x, parcelas: Number(e.target.value) } : x))} /></>}
      {pag.length > 1 && <button className="btn sec sm" onClick={() => setPag(pag.filter((_, k) => k !== n))}>Tirar</button>}
    </div>)}
    <div className="linha entre"><button className="btn sec sm" onClick={() => setPag([...pag, { forma: 'PIX', valor: falta > 0 ? falta.toFixed(2) : '', parcelas: 1 }])}>Outra forma de pagamento</button>
      <span className={'peq ' + (Math.abs(falta) > 0.009 ? '' : 'mut')} style={{ color: Math.abs(falta) > 0.009 ? 'var(--erro)' : undefined }}>{Math.abs(falta) > 0.009 ? (falta > 0 ? `Faltam ${brl(falta)}` : `Passou ${brl(-falta)}`) : 'Pagamento fecha com o total'}</span></div>
  </div>;
}

/** Cliente: busca por CPF; se não existir, cadastro rápido. */
function SeletorCliente({ cliente, setCliente, lojaId }: { cliente: any; setCliente: (c: any) => void; lojaId: string }) {
  const [cpf, setCpf] = useState(''); const [novo, setNovo] = useState<any>(null); const toast = useToast(); const s = useSessao();
  if (cliente) return <div className="linha entre"><div><b>{cliente.nome}</b><div className="peq mut">CPF {cliente.cpfMasc}{cliente.compras ? ` · ${cliente.compras} compra(s)` : ''}</div></div><button className="btn sec sm" onClick={() => setCliente(null)}>Trocar</button></div>;
  return <div className="col">
    <div className="linha"><input className="inp" inputMode="numeric" style={{ flex: 1 }} placeholder="CPF do cliente" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} />
      <BotaoAcao classe="btn sec" desabilitado={!cpfValido(cpf)} acao={async () => { const r = await api('buscarClientePorCpf', { cpf }); if (r.cliente) setCliente(r.cliente); else if (s.pode('clientes.cadastrar')) setNovo({ nome: '', cpf, telefone: '', email: '', nascimento: '', logradouro: '', numero: '', bairro: '', cidade: '', uf: 'PR', cep: '', consentimentoMarketing: false }); else toast('Cliente não cadastrado.', true); }}>Buscar</BotaoAcao></div>
    {novo && <Modal titulo="Cadastrar cliente" aoFechar={() => setNovo(null)} rodape={<BotaoAcao acao={async () => { const r = await api('salvarCliente', { ...novo, lojaId }); setCliente({ id: r.id, nome: novo.nome, cpfMasc: r.cpfMasc }); setNovo(null); }}>Cadastrar</BotaoAcao>}><FormCliente f={novo} setF={setNovo} /></Modal>}
  </div>;
}
export function FormCliente({ f, setF }: { f: any; setF: (x: any) => void }) {
  const up = (k: string, fn = (v: string) => v) => (e: any) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : fn(e.target.value) });
  return <div className="col"><div className="grade g3">
    <Campo rotulo="Nome completo"><input className="inp" value={f.nome} onChange={up('nome')} /></Campo>
    <Campo rotulo="CPF"><input className="inp" value={f.cpf} onChange={up('cpf', mascaraCpf)} /></Campo>
    <Campo rotulo="Telefone (WhatsApp)"><input className="inp" value={f.telefone} onChange={up('telefone', mascaraTel)} /></Campo>
    <Campo rotulo="E-mail"><input className="inp" type="email" value={f.email} onChange={up('email')} /></Campo>
    <Campo rotulo="Nascimento"><input className="inp" type="date" value={f.nascimento} onChange={up('nascimento')} /></Campo>
    <Campo rotulo="CEP"><input className="inp" value={f.cep} onChange={up('cep')} /></Campo>
    <Campo rotulo="Rua"><input className="inp" value={f.logradouro} onChange={up('logradouro')} /></Campo>
    <Campo rotulo="Número"><input className="inp" value={f.numero} onChange={up('numero')} /></Campo>
    <Campo rotulo="Bairro"><input className="inp" value={f.bairro} onChange={up('bairro')} /></Campo>
    <Campo rotulo="Cidade"><input className="inp" value={f.cidade} onChange={up('cidade')} /></Campo>
    <Campo rotulo="UF"><select className="inp" value={f.uf} onChange={up('uf')}>{UFS.map((u) => <option key={u}>{u}</option>)}</select></Campo>
  </div>
    <Campo rotulo="Preferências e observações"><input className="inp" value={f.preferencias || ''} onChange={up('preferencias')} /></Campo>
    <label className="linha peq"><input type="checkbox" checked={Boolean(f.consentimentoMarketing)} onChange={up('consentimentoMarketing')} /> O cliente autoriza receber ofertas por WhatsApp e e-mail</label>
    <p className="peq mut" style={{ margin: 0 }}>CPF, telefone, e-mail, nascimento e endereço são guardados com criptografia e usados só para a venda, a garantia e o atendimento (LGPD).</p></div>;
}

// ======================= PDV =======================
export function Vendas() {
  const s = useSessao(), L = useLojaSel(), toast = useToast(), nav = useNavigate(), [params] = useSearchParams(), trocaDe = params.get('troca');
  const cfg = s.empresa?.config || {}, parcelasMax = Number(cfg.parcelasMax) || 12, limite = limiteDesconto(s.membro!.papel, cfg);
  const qAp = useMemo(() => (L.loja ? query(T(s.tid!, 'aparelhos'), where('lojaId', '==', L.loja), where('status', '==', 'DISPONIVEL'), orderBy('entradaEm', 'desc'), limit(2000)) : null), [s.tid, L.loja]);
  const aparelhos = useLista(qAp, [qAp]).itens || [];
  const acess = useLista(query(T(s.tid!, 'acessorios'), where('ativo', '==', true)), [s.tid]).itens || [];
  const qSd = useMemo(() => (L.loja ? query(T(s.tid!, 'saldos'), where('lojaId', '==', L.loja)) : null), [s.tid, L.loja]);
  const saldos = Object.fromEntries((useLista(qSd, [qSd]).itens || []).map((x: any) => [x.acessorioId, Math.max(0, (x.qtd || 0) - (x.reservado || 0))]));
  const troca = useDoc(trocaDe ? doc(db, 'tenants', s.tid!, 'vendas', trocaDe) : null, [trocaDe]);
  const credito = troca ? Math.max(0, (troca.creditoTroca || 0) - (troca.creditoTrocaUsado || 0)) : 0;
  const [busca, setBusca] = useState(''); const [carrinho, setCarrinho] = useState<any[]>([]); const [descGeral, setDescGeral] = useState(''); const [cliente, setCliente] = useState<any>(null);
  const [pag, setPag] = useState<any[]>([{ forma: 'PIX', valor: '', parcelas: 1 }]); const [reservarOrc, setReservarOrc] = useState(false); const [nomeOrc, setNomeOrc] = useState(''); const [res, setRes] = useState<any>(null);
  useEffect(() => { if (troca?.clienteId && !cliente) setCliente({ id: troca.clienteId, nome: troca.clienteNome, cpfMasc: troca.clienteCpfMasc }); }, [troca]);
  const b = busca.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const achados = b.length < 2 ? [] : [...aparelhos.filter((a: any) => a.busca?.includes(b)).slice(0, 8).map((a: any) => ({ ...a, itemTipo: 'APARELHO' })), ...acess.filter((a: any) => a.busca?.includes(b) && (saldos[a.id] || 0) > 0).slice(0, 8).map((a: any) => ({ ...a, itemTipo: 'ACESSORIO' }))];
  const add = (p: any) => { if (carrinho.some((c) => c.itemId === p.id)) { if (p.itemTipo === 'ACESSORIO') setCarrinho(carrinho.map((c) => c.itemId === p.id ? { ...c, qtd: Math.min(c.qtd + 1, saldos[p.id] || 1) } : c)); return; }
    setCarrinho([...carrinho, { itemTipo: p.itemTipo, itemId: p.id, codigo: p.codigo, descricao: p.itemTipo === 'APARELHO' ? `${p.marca} ${p.modelo} ${p.capacidade || ''} ${p.cor || ''}`.trim() : p.descricao || `${p.tipoProduto || ''} ${p.modeloCompativel || ''}`.trim(), imei: p.imei, precoUnit: p.preco, qtd: 1, desconto: '' }]); setBusca(''); };
  async function lerCodigo() {
    const r = await api<{ itens: any[] }>('localizarItem', { termo: busca.trim() }), i = r.itens[0];
    if (!i) throw new Error('Produto não encontrado.');
    if (i.itemTipo === 'APARELHO' && (i.lojaId !== L.loja || i.status !== 'DISPONIVEL')) throw new Error(`Aparelho ${i.foraDasSuasLojas || i.lojaId !== L.loja ? 'de outra loja' : 'não disponível'}.`);
    add(i);
  }
  const tot = totais(carrinho.map((c) => ({ precoUnit: c.precoUnit, qtd: c.qtd, desconto: Number(c.desconto) || 0 })), Number(descGeral) || 0);
  const aPagar = Math.max(0, Math.round((tot.total - Math.min(credito, tot.total)) * 100) / 100);
  useEffect(() => { if (pag.length === 1) setPag([{ ...pag[0], valor: aPagar ? aPagar.toFixed(2) : '' }]); }, [aPagar]);
  const pagamentos = pag.map((p) => ({ ...p, valor: Number(p.valor) || 0 }));
  const erroPag = aPagar > 0 ? validarPagamentos(pagamentos, aPagar, parcelasMax) : null;
  async function salvar(tipo: 'ORCAMENTO' | 'VENDA') {
    const dados = { tipo, lojaId: L.loja, clienteId: cliente?.id || null, clienteNomeOrcamento: nomeOrc, itens: carrinho.map((c) => ({ itemTipo: c.itemTipo, itemId: c.itemId, qtd: c.qtd, desconto: Number(c.desconto) || 0 })), descontoGeral: Number(descGeral) || 0, pagamentos: aPagar > 0 ? pagamentos : [], reservar: reservarOrc, trocaDe: trocaDe || null };
    if (!navigator.onLine) {
      if (tipo === 'VENDA' && !cliente) throw new Error('Sem internet só dá para vender a cliente já escolhido neste aparelho. Sem cliente, registre como orçamento.');
      await enfileirar('criarVenda', dados, `${tipo === 'ORCAMENTO' ? 'Orçamento' : 'Venda'} · ${carrinho.length} item(ns) · ${brl(tot.total)}`, s.tid!);
      setCarrinho([]); setDescGeral(''); setCliente(null); setNomeOrc('');
      toast('Sem internet: registrado neste aparelho. O protocolo sai quando a conexão voltar; o pagamento só pode ser confirmado depois, no caixa.'); return;
    }
    const r = await api('criarVenda', { ...dados, _idem: novaChave() });
    setRes(r); setCarrinho([]); setDescGeral(''); setCliente(null); setNomeOrc(''); toast(`${tipo === 'ORCAMENTO' ? 'Orçamento' : 'Venda'} ${r.protocolo} registrado`);
  }
  if (!L.loja) return <div className="col"><Topo titulo="Vendas" /><div className="linha">{L.seletor}</div><Aviso>Escolha a loja da venda.</Aviso></div>;
  return <div className="col">
    <Topo titulo="Vendas" sub="Aparelhos e acessórios. O estoque fica reservado até a confirmação do pagamento no caixa." acoes={L.seletor} />
    {trocaDe && troca && <Aviso tipo="info">Troca da venda {troca.protocolo}: crédito disponível de <b>{brl(credito)}</b>, usado automaticamente nesta venda.</Aviso>}
    <div className="grade" style={{ gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1fr)', alignItems: 'start' }}>
      <div className="col">
        <div className="card col">
          <div className="linha"><input className="inp" autoFocus style={{ flex: 1 }} placeholder="Pesquisar por nome, modelo, código ou IMEI (ou leia o código e tecle Enter)" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && busca.trim()) lerCodigo().catch((er) => toast(er.message, true)); }} /></div>
          {achados.map((p: any) => <div key={p.id} className="linha entre" style={{ cursor: 'pointer', borderBottom: '1px solid var(--linha2)', paddingBottom: 6 }} onClick={() => add(p)}>
            <div><span className="mono">{p.codigo}</span> <b>{p.itemTipo === 'APARELHO' ? `${p.marca} ${p.modelo}` : p.descricao || p.tipoProduto}</b><div className="peq mut">{p.itemTipo === 'APARELHO' ? `${[p.capacidade, p.cor].filter(Boolean).join(' · ')} · IMEI ${p.imei}` : `${p.modeloCompativel || ''} · ${saldos[p.id]} disponível(is)`}</div></div><b>{brl(p.preco)}</b></div>)}
        </div>
        <div className="card rolagem">{!carrinho.length ? <div className="vazio">Nenhum item na venda.</div> : <table className="tab"><thead><tr><th>Item</th><th>Qtd</th><th>Unitário</th><th>Desconto (R$)</th><th>Total</th><th></th></tr></thead><tbody>
          {carrinho.map((c, n) => <tr key={c.itemId}><td><span className="mono">{c.codigo}</span><div>{c.descricao}</div>{c.imei && <div className="peq mut mono">{c.imei}</div>}</td>
            <td>{c.itemTipo === 'ACESSORIO' ? <input className="inp" type="number" min={1} max={saldos[c.itemId]} style={{ width: 70, height: 32 }} value={c.qtd} onChange={(e) => setCarrinho(carrinho.map((x, k) => k === n ? { ...x, qtd: Math.max(1, Math.min(Number(e.target.value) || 1, saldos[c.itemId] || 1)) } : x))} /> : 1}</td>
            <td>{brl(c.precoUnit)}</td><td><input className="inp" type="number" step="0.01" min={0} style={{ width: 100, height: 32 }} value={c.desconto} onChange={(e) => setCarrinho(carrinho.map((x, k) => k === n ? { ...x, desconto: e.target.value } : x))} /></td>
            <td>{brl(c.precoUnit * c.qtd - (Number(c.desconto) || 0))}</td><td><button className="btn sec sm" onClick={() => setCarrinho(carrinho.filter((_, k) => k !== n))}>Tirar</button></td></tr>)}
        </tbody></table>}</div>
      </div>
      <div className="col">
        <div className="card col"><h3>Cliente</h3><SeletorCliente cliente={cliente} setCliente={setCliente} lojaId={L.loja} />{!cliente && <input className="inp" placeholder="Nome para o orçamento (opcional)" value={nomeOrc} onChange={(e) => setNomeOrc(e.target.value)} />}</div>
        <div className="card col">
          <div className="linha entre"><span>Subtotal</span><b>{brl(tot.subtotal)}</b></div>
          <div className="linha entre"><span>Desconto geral (R$)</span><input className="inp" type="number" step="0.01" style={{ width: 120 }} value={descGeral} onChange={(e) => setDescGeral(e.target.value)} /></div>
          {tot.descontoTotal > 0 && <div className="linha entre"><span>Descontos ({tot.descontoPct}%)</span><span style={{ color: tot.descontoPct > limite ? 'var(--erro)' : undefined }}>- {brl(tot.descontoTotal)}</span></div>}
          {tot.descontoPct > limite && <Aviso tipo="alerta">Desconto acima do seu limite ({limite}%): a venda fica aguardando a autorização do gerente ou do administrador.</Aviso>}
          {credito > 0 && <div className="linha entre"><span>Crédito de troca</span><span>- {brl(Math.min(credito, tot.total))}</span></div>}
          <div className="linha entre" style={{ fontSize: 18 }}><span>Total a pagar</span><b>{brl(aPagar)}</b></div>
        </div>
        {aPagar > 0 && <div className="card col"><h3>Pagamento</h3><EditorPagamentos total={aPagar} pag={pag} setPag={setPag} parcelasMax={parcelasMax} />{erroPag && carrinho.length > 0 && <span className="peq" style={{ color: 'var(--erro)' }}>{erroPag}</span>}</div>}
        <div className="card col">
          <BotaoAcao classe="btn larg" desabilitado={!carrinho.length || !cliente || Boolean(erroPag)} acao={() => salvar('VENDA')}>Registrar venda e reservar</BotaoAcao>
          <label className="linha peq"><input type="checkbox" checked={reservarOrc} onChange={(e) => setReservarOrc(e.target.checked)} /> Reservar os produtos do orçamento por {cfg.reservaMinutos || 60} minutos</label>
          <BotaoAcao classe="btn sec larg" desabilitado={!carrinho.length || Boolean(trocaDe)} acao={() => salvar('ORCAMENTO')}>Salvar orçamento (válido por {cfg.validadeOrcamentoDias || 7} dias)</BotaoAcao>
        </div>
      </div>
    </div>
    {res && <Modal titulo={`Protocolo ${res.protocolo}`} aoFechar={() => setRes(null)} rodape={<><button className="btn sec" onClick={() => nav(`/app/protocolos?p=${res.id}`)}>Ver a ordem</button></>}>
      <div className="col"><SeloVenda s={res.status} /><p style={{ margin: 0 }}>Total {brl(res.total)}.</p>
        {res.status === 'AGUARDANDO_PAGAMENTO' && <Aviso>Os produtos estão reservados. O caixa confirma o pagamento pelo protocolo {res.protocolo}; só então o estoque é baixado.</Aviso>}
        {res.status === 'DESCONTO_PENDENTE' && <Aviso tipo="alerta">Aguardando a autorização do desconto. A equipe responsável foi avisada.</Aviso>}
        {res.status === 'PAGA' && <Aviso tipo="ok">Venda quitada com o crédito de troca.</Aviso>}</div>
    </Modal>}
  </div>;
}

// ======================= ORDENS E PROTOCOLOS / MINHAS VENDAS =======================
function useOrdens(loja: string, minhas: boolean) {
  const s = useSessao(), vendedor = s.membro?.papel === 'VENDEDOR';
  const q = useMemo(() => {
    if (!loja && (s.escopo !== 'todas' || minhas)) return null;
    const c: any[] = []; if (loja) c.push(where('lojaId', '==', loja)); if (minhas || vendedor) c.push(where('vendedorUid', '==', s.user!.uid));
    return query(T(s.tid!, 'vendas'), ...c, orderBy('criadoEm', 'desc'), limit(500));
  }, [s.tid, loja, minhas]);
  return useLista(q, [q]);
}
export function Protocolos({ minhas = false }: { minhas?: boolean }) {
  const s = useSessao(), L = useLojaSel(), [params, setParams] = useSearchParams();
  const { itens, erro } = useOrdens(L.loja, minhas); const [status, setStatus] = useState(''); const [busca, setBusca] = useState('');
  const sel = params.get('p');
  const b = busca.trim().toUpperCase();
  const l = (itens || []).filter((v: any) => !v.excluida && (!status || v.status === status) && (!b || v.protocolo.includes(b) || (v.clienteNome || '').toUpperCase().includes(b) || v.itens.some((i: any) => i.imei?.includes(b) || i.codigo.includes(b))));
  const soma = l.filter((v: any) => v.status === 'PAGA').reduce((a: number, v: any) => a + v.total, 0);
  return <div className="col">
    <Topo titulo={minhas ? 'Minhas vendas' : 'Ordens e protocolos'} sub={minhas ? 'Suas vendas, orçamentos e a situação de cada uma.' : 'Consulta, histórico, responsável, produtos, pagamento e cancelamentos de cada ordem.'} />
    <div className="linha">{L.seletor}<select className="inp" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todas as situações</option>{Object.entries(STATUS_VENDA).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}</select>
      <input className="inp" style={{ flex: 1, minWidth: 200 }} placeholder="Protocolo, cliente, código ou IMEI" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    {!L.loja && s.escopo !== 'todas' && <Aviso>Escolha a loja.</Aviso>}
    <div className="card rolagem">{!itens ? <Carregando /> : !l.length ? <div className="vazio">Nenhuma ordem.</div> : <>
      <table className="tab"><thead><tr><th>Protocolo</th><th>Data</th><th>Cliente</th><th>Itens</th>{!minhas && <th>Vendedor</th>}<th>Total</th><th>Situação</th></tr></thead><tbody>
        {l.map((v: any) => <tr key={v.id} style={{ cursor: 'pointer' }} onClick={() => setParams({ p: v.id })}><td className="mono">{v.protocolo}{v.cancelamentoSolicitado && v.status !== 'CANCELADA' && <div className="selo alerta">Cancelamento pedido</div>}</td><td className="peq">{fmtData(v.criadoEm)}</td><td>{v.clienteNome || '—'}</td><td className="peq">{v.itens.length} item(ns)</td>{!minhas && <td className="peq">{v.vendedorNome}</td>}<td>{brl(v.total)}</td><td><SeloVenda s={v.status} /></td></tr>)}
      </tbody></table><p className="peq mut">Vendas pagas na lista: {brl(soma)}</p></>}</div>
    {sel && <DetalheOrdem id={sel} aoFechar={() => setParams({})} />}
  </div>;
}

function DetalheOrdem({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const s = useSessao(), toast = useToast(), nav = useNavigate(), v = useDoc(doc(db, 'tenants', s.tid!, 'vendas', id), [id]);
  const [m, setM] = useState<any>(null);
  if (v === undefined) return null;
  if (!v) return <Modal titulo="Ordem" aoFechar={aoFechar}><Aviso tipo="erro">Ordem não encontrada ou fora do seu acesso.</Aviso></Modal>;
  const cfg = s.empresa?.config || {}, restante = Math.round((v.total - v.valorPago) * 100) / 100, aberta = STATUS_VENDA[v.status]?.aberta;
  const minha = v.vendedorUid === s.user!.uid;
  const credito = Math.max(0, (v.creditoTroca || 0) - (v.creditoTrocaUsado || 0));
  const estornos = [...(v.devolucoes || []).filter((d: any) => d.estorno).map((d: any) => ({ ...d.estorno, origem: 'Devolução' })), ...(v.estornoCancelamento ? [{ ...v.estornoCancelamento, origem: 'Cancelamento' }] : [])];
  return <Modal larga titulo={`${v.tipo === 'ORCAMENTO' ? 'Orçamento' : 'Venda'} ${v.protocolo}`} aoFechar={aoFechar} rodape={<>
    <button className="btn sec" onClick={() => abrirPdf(v, s.empresa!.nome)}>PDF</button>
    {v.status === 'ORCAMENTO' && s.pode('vendas.cadastrar') && (minha || s.escopo !== 'proprio') && <button className="btn" onClick={() => setM({ t: 'converter', pag: [{ forma: 'PIX', valor: v.total.toFixed(2), parcelas: 1 }], cliente: v.clienteId ? { id: v.clienteId, nome: v.clienteNome, cpfMasc: v.clienteCpfMasc } : null })}>Converter em venda</button>}
    {['ORCAMENTO', 'ORCAMENTO_VENCIDO', 'RESERVA_VENCIDA'].includes(v.status) && s.pode('vendas.cadastrar') && (minha || s.escopo !== 'proprio') && <button className="btn sec" onClick={() => setM({ t: 'perdida', motivo: 'PRECO', obs: '' })}>Venda perdida</button>}
    {v.status === 'RESERVA_VENCIDA' && s.pode('vendas.cadastrar') && <BotaoAcao classe="btn sec" acao={async () => { await api('reativarReserva', { vendaId: id }); toast('Reserva reativada'); }}>Reativar reserva</BotaoAcao>}
    {v.status === 'DESCONTO_PENDENTE' && s.pode('vendas.aprovar') && (!minha || s.membro!.papel === 'ADMIN') && <><BotaoAcao classe="btn sec" acao={async () => { const mo = prompt('Motivo da recusa:'); if (!mo) return; await api('autorizarDesconto', { vendaId: id, aprovar: false, motivo: mo }); }}>Recusar desconto</BotaoAcao><BotaoAcao acao={() => api('autorizarDesconto', { vendaId: id, aprovar: true })}>Autorizar desconto</BotaoAcao></>}
    {['AGUARDANDO_PAGAMENTO', 'RESERVA_VENCIDA'].includes(v.status) && s.pode('caixa.receber') && <BotaoAcao acao={async () => { const r = await api('caixaAtual'); if (!r.caixa) throw new Error('Abra o seu caixa no DATACON CAIXA para receber.'); if (r.caixa.lojaId !== v.lojaId) throw new Error('O seu caixa aberto é de outra loja.'); setM({ t: 'receber', caixaId: r.caixa.id }); }}>Receber no caixa</BotaoAcao>}
    {v.status === 'PAGA' && s.empresa?.config?.fiscal?.habilitado && s.pode('caixa.receber') && (!v.notaFiscal || ['REJEITADA', 'DENEGADA'].includes(v.notaFiscal.status)) && <BotaoAcao acao={async () => setM({ t: 'nota', n: await api('emitirNfce', { vendaId: id }) })}>Emitir NFC-e</BotaoAcao>}
    {v.notaFiscal?.status === 'PROCESSANDO' && <BotaoAcao classe="btn sec" acao={async () => setM({ t: 'nota', n: await api('consultarNfce', { vendaId: id }) })}>Consultar NFC-e</BotaoAcao>}
    {v.notaFiscal?.status === 'AUTORIZADA' && s.pode('devolucoes.aprovar') && <BotaoAcao classe="btn perigo" acao={async () => { const j = prompt('Justificativa do cancelamento da NFC-e (mínimo 15 caracteres):'); if (!j) return; setM({ t: 'nota', n: await api('cancelarNfce', { vendaId: id, justificativa: j }) }); }}>Cancelar NFC-e</BotaoAcao>}
    {aberta && s.pode('protocolos.cancelar') && <button className="btn perigo" onClick={() => setM({ t: 'cancelar', motivo: '' })}>Cancelar ordem</button>}
    {aberta && !s.pode('protocolos.cancelar') && !v.cancelamentoSolicitado && v.tipo !== 'ORCAMENTO' && <button className="btn sec" onClick={() => setM({ t: 'pedirCancelamento', motivo: '' })}>Pedir cancelamento</button>}
    {['PAGA', 'DEVOLVIDA_PARCIAL'].includes(v.status) && s.pode('devolucoes.cadastrar') && <button className="btn sec" onClick={() => setM({ t: 'devolucao', tipo: 'TROCA', itens: {}, motivo: '', estornoForma: 'PIX' })}>Troca ou devolução</button>}
    {credito > 0 && s.pode('vendas.cadastrar') && <button className="btn" onClick={() => nav(`/app/vendas?troca=${id}`)}>Nova venda com o crédito ({brl(credito)})</button>}
  </>}>
    <div className="col">
      <div className="linha entre"><SeloVenda s={v.status} /><span className="peq mut">{v.lojaNome} · vendedor {v.vendedorNome}{v.gerenteNome ? ` · gerente ${v.gerenteNome}` : ''}</span></div>
      {v.cancelamentoSolicitado && aberta && <Aviso tipo="alerta">Cancelamento pedido por {v.cancelamentoSolicitado.por}: {v.cancelamentoSolicitado.motivo}</Aviso>}
      {v.status === 'AGUARDANDO_PAGAMENTO' && <Aviso>Produtos reservados até {fmtData(v.reservaAte)}.</Aviso>}
      <div className="grade g3"><div><span className="peq mut">Cliente</span><div>{v.clienteNome || '—'}<div className="peq mut">{v.clienteCpfMasc ? 'CPF ' + v.clienteCpfMasc : ''}</div></div></div><div><span className="peq mut">Emitida</span><div>{fmtData(v.criadoEm)}</div></div>
        {v.tipo === 'ORCAMENTO' && <div><span className="peq mut">Validade</span><div>{fmtData(v.validadeEm)}</div></div>}{v.pagaEm && <div><span className="peq mut">Paga em</span><div>{fmtData(v.pagaEm)}</div></div>}</div>
      <table className="tab"><thead><tr><th>Item</th><th>Qtd</th><th>Unitário</th><th>Desconto</th><th>Total</th></tr></thead><tbody>{v.itens.map((i: any) => <tr key={i.itemId}><td><span className="mono">{i.codigo}</span> {i.descricao}{i.imei && <div className="peq mut mono">IMEI {i.imei}{i.serial ? ` · ${i.serial}` : ''}</div>}</td><td>{i.qtd}</td><td>{brl(i.precoUnit)}</td><td>{i.desconto ? brl(i.desconto) : '—'}</td><td>{brl(i.total)}</td></tr>)}</tbody></table>
      <div className="linha fim" style={{ gap: 18 }}><span>Subtotal {brl(v.subtotal)}</span>{v.descontoTotal > 0 && <span>Desconto {brl(v.descontoTotal)} ({v.descontoPct}%){v.descontoAutorizadoPor ? ` · autorizado por ${v.descontoAutorizadoPor}` : ''}</span>}<b>Total {brl(v.total)}</b></div>
      <div><b>Pagamentos</b>{!v.pagamentos.length ? <div className="peq mut">Previsto: {(v.pagamentosPrevistos || []).map((p: any) => `${FORMAS[p.forma as 'PIX'] || p.forma} ${brl(p.valor)}${p.parcelas > 1 ? ` em ${p.parcelas}x` : ''}`).join(' + ') || '—'}</div>
        : v.pagamentos.map((p: any) => <div key={p.id} className="peq">{FORMAS[p.forma as 'PIX']} {brl(p.valor)}{p.parcelas > 1 ? ` em ${p.parcelas}x` : ''}{p.troco ? ` · troco ${brl(p.troco)}` : ''} · {p.confirmadoPor} · {fmtData(p.em)}{p.nsu ? ` · NSU ${p.nsu}` : ''}{p.txid ? ` · ${p.txid}` : ''}{p.conciliado === false ? ' · aguardando conciliação' : ''}</div>)}
        {restante > 0.009 && v.tipo === 'VENDA' && aberta && <div className="peq" style={{ color: 'var(--alerta)' }}>Falta receber {brl(restante)}</div>}</div>
      {estornos.length > 0 && <div><b>Estornos</b>{estornos.map((e: any, n: number) => <div key={n} className="peq">{e.origem}: {brl(e.valor)} · {e.forma || 'conforme o pagamento'} · autorizado por {e.autorizadoPor} · <span className={'selo ' + (e.status === 'PAGO' ? 'ok' : 'alerta')}>{e.status === 'PAGO' ? 'Pago' : 'Pendente no caixa'}</span></div>)}</div>}
      {v.notaFiscal && <div><b>Nota fiscal (NFC-e)</b><NotaInfo n={v.notaFiscal} />{v.notaFiscal.danfeUrl && <a className="btn sec sm" style={{ marginTop: 6 }} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Sua nota fiscal da compra ${v.protocolo}: ${v.notaFiscal.danfeUrl}`)}`}>Enviar pelo WhatsApp</a>}</div>}
      {v.conciliacao && <div className="peq"><b>Conciliação:</b> {v.conciliacao.situacao === 'CONCILIADA' ? 'conciliada' : `pendente (${Object.entries(v.conciliacao.etapas).filter(([, e]) => e === 'PENDENTE').map(([k]) => k).join(', ')})`}</div>}
      {(v.devolucoes || []).length > 0 && <div><b>Trocas e devoluções</b>{v.devolucoes.map((d: any) => <div key={d.id} className="peq">{fmtData(d.em)} · {d.tipo === 'TROCA' ? 'Troca' : 'Devolução'} · {d.itens.map((i: any) => `${i.codigo} x${i.qtd}${i.defeituoso ? ' (defeituoso)' : ''}`).join(', ')} · {brl(d.valor)} · {d.por}: {d.motivo}</div>)}</div>}
      <div><b>Histórico</b><table className="tab"><tbody>{(v.historico || []).map((h: any, n: number) => <tr key={n}><td className="peq">{fmtData(h.em)}</td><td>{h.evento}{h.obs && <div className="peq mut">{h.obs}</div>}</td><td className="peq">{h.por}</td></tr>)}</tbody></table></div>
    </div>
    {m?.t === 'receber' && <ReceberVenda v={{ ...v, id }} caixaId={m.caixaId} aoFechar={() => setM(null)} />}
    {m?.t === 'nota' && <Modal titulo="NFC-e" aoFechar={() => setM(null)}><NotaInfo n={m.n} /></Modal>}
    {m?.t === 'converter' && <Modal titulo={`Converter ${v.protocolo} em venda`} aoFechar={() => setM(null)} rodape={<BotaoAcao desabilitado={!m.cliente || Boolean(validarPagamentos(m.pag.map((p: any) => ({ ...p, valor: Number(p.valor) })), v.total, Number(cfg.parcelasMax) || 12))} acao={async () => { const r = await api('converterOrcamento', { vendaId: id, clienteId: m.cliente.id, pagamentos: m.pag.map((p: any) => ({ ...p, valor: Number(p.valor) })) }); toast(r.status === 'DESCONTO_PENDENTE' ? 'Convertida: desconto aguardando autorização' : 'Convertida: produtos reservados'); setM(null); }}>Converter e reservar</BotaoAcao>}>
      <div className="col"><SeletorCliente cliente={m.cliente} setCliente={(c) => setM({ ...m, cliente: c })} lojaId={v.lojaId} /><b>Total {brl(v.total)}</b><EditorPagamentos total={v.total} pag={m.pag} setPag={(p) => setM({ ...m, pag: p })} parcelasMax={Number(cfg.parcelasMax) || 12} /></div>
    </Modal>}
    {m?.t === 'perdida' && <Modal titulo="Registrar venda perdida" aoFechar={() => setM(null)} rodape={<BotaoAcao acao={async () => { await api('marcarPerdida', { vendaId: id, motivoCodigo: m.motivo, obs: m.obs }); setM(null); }}>Registrar</BotaoAcao>}>
      <div className="col"><Campo rotulo="Motivo do não fechamento"><select className="inp" value={m.motivo} onChange={(e) => setM({ ...m, motivo: e.target.value })}>{Object.entries(MOTIVOS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo><Campo rotulo="Detalhes"><input className="inp" value={m.obs} onChange={(e) => setM({ ...m, obs: e.target.value })} /></Campo></div></Modal>}
    {(m?.t === 'cancelar' || m?.t === 'pedirCancelamento') && <Modal titulo={m.t === 'cancelar' ? 'Cancelar ordem' : 'Pedir cancelamento'} aoFechar={() => setM(null)} rodape={<BotaoAcao classe="btn perigo" desabilitado={m.motivo.length < 5} acao={async () => { await api(m.t === 'cancelar' ? 'cancelarVenda' : 'solicitarCancelamento', { vendaId: id, motivo: m.motivo }); toast(m.t === 'cancelar' ? 'Ordem cancelada' : 'Pedido enviado ao administrador'); setM(null); }}>Confirmar</BotaoAcao>}>
      {m.t === 'cancelar' && v.valorPago > 0 && <Aviso tipo="alerta">Há {brl(v.valorPago)} confirmados: o cancelamento gera um estorno autorizado, pago no caixa.</Aviso>}
      <Campo rotulo="Motivo"><textarea className="inp" value={m.motivo} onChange={(e) => setM({ ...m, motivo: e.target.value })} /></Campo></Modal>}
    {m?.t === 'devolucao' && <Modal larga titulo={`Troca ou devolução · ${v.protocolo}`} aoFechar={() => setM(null)} rodape={<BotaoAcao desabilitado={m.motivo.length < 5 || !Object.values(m.itens).some((x: any) => x.qtd > 0)} acao={async () => { const r = await api('registrarDevolucao', { vendaId: id, tipo: m.tipo, motivo: m.motivo, estornoForma: m.estornoForma, itens: Object.entries(m.itens).map(([itemId, x]: any) => ({ itemId, ...x })) }); toast(m.tipo === 'TROCA' ? `Crédito de troca: ${brl(r.credito)}` : `Estorno autorizado: ${brl(r.valor)}`); setM(null); }}>Registrar</BotaoAcao>}>
      <div className="col"><div className="abas" style={{ maxWidth: 360 }}><button className={m.tipo === 'TROCA' ? 'on' : ''} onClick={() => setM({ ...m, tipo: 'TROCA' })}>Troca (vira crédito)</button><button className={m.tipo === 'DEVOLUCAO' ? 'on' : ''} disabled={!s.pode('devolucoes.aprovar')} onClick={() => setM({ ...m, tipo: 'DEVOLUCAO' })}>Devolução com estorno</button></div>
        {v.itens.map((i: any) => { const dev = (v.devolucoes || []).flatMap((d: any) => d.itens).filter((x: any) => x.itemId === i.itemId).reduce((a: number, x: any) => a + x.qtd, 0), max = i.qtd - dev; const x = m.itens[i.itemId] || { qtd: 0, defeituoso: false };
          return <div key={i.itemId} className="linha entre"><span><span className="mono">{i.codigo}</span> {i.descricao} {dev ? <span className="peq mut">({dev} já devolvido)</span> : null}</span><span className="linha">
            <input className="inp" type="number" min={0} max={max} style={{ width: 80 }} disabled={!max} value={x.qtd} onChange={(e) => setM({ ...m, itens: { ...m.itens, [i.itemId]: { ...x, qtd: Math.max(0, Math.min(max, Number(e.target.value) || 0)) } } })} />
            <label className="linha peq"><input type="checkbox" checked={x.defeituoso} onChange={(e) => setM({ ...m, itens: { ...m.itens, [i.itemId]: { ...x, defeituoso: e.target.checked } } })} /> defeituoso</label></span></div>; })}
        {m.tipo === 'DEVOLUCAO' && <Campo rotulo="Como devolver o valor"><select className="inp" value={m.estornoForma} onChange={(e) => setM({ ...m, estornoForma: e.target.value })}><option value="PIX">PIX</option><option value="DINHEIRO">Dinheiro</option><option value="ESTORNO_CARTAO">Estorno no cartão</option><option value="FINANCIAMENTO">Cancelamento no financiamento</option></select></Campo>}
        <Campo rotulo="Motivo"><textarea className="inp" value={m.motivo} onChange={(e) => setM({ ...m, motivo: e.target.value })} /></Campo>
        <p className="peq mut">O produto em bom estado volta ao estoque da loja; o defeituoso fica registrado como danificado. {m.tipo === 'TROCA' ? 'O valor vira crédito para uma nova venda.' : 'O estorno fica pendente para pagamento no caixa.'}</p></div>
    </Modal>}
  </Modal>;
}

// ======================= CLIENTES =======================
export function Clientes() {
  const s = useSessao(), toast = useToast();
  const { itens } = useLista(query(T(s.tid!, 'clientes'), orderBy('nome'), limit(2000)), [s.tid]);
  const [busca, setBusca] = useState(''); const [f, setF] = useState<any>(null); const [det, setDet] = useState<any>(null);
  const b = busca.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const l = (itens || []).filter((c: any) => !c.anonimizado && (!b || c.busca?.includes(b)));
  async function abrir(id: string) { const [d, h] = await Promise.all([api('verCliente', { id, finalidade: 'ATENDIMENTO' }), api('historicoCliente', { id })]); setDet({ ...d, historico: h.itens, garantias: h.garantias || [], assistencias: h.assistencias || [] }); }
  return <div className="col">
    <Topo titulo="Clientes" sub="Cadastro, histórico de compras e aparelhos adquiridos. Dados pessoais protegidos (LGPD): cada consulta fica registrada." acoes={s.pode('clientes.cadastrar') && <button className="btn" onClick={() => setF({ nome: '', cpf: '', telefone: '', email: '', nascimento: '', logradouro: '', numero: '', bairro: '', cidade: '', uf: 'PR', cep: '', preferencias: '', consentimentoMarketing: false })}>Novo cliente</button>} />
    <div className="linha"><input className="inp" style={{ flex: 1 }} placeholder="Pesquisar pelo nome" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <BotaoAcao classe="btn sec" desabilitado={!cpfValido(busca)} acao={async () => { const r = await api('buscarClientePorCpf', { cpf: busca }); if (!r.cliente) throw new Error('Nenhum cliente com este CPF.'); await abrir(r.cliente.id); }}>Buscar por CPF</BotaoAcao></div>
    <div className="card rolagem">{!itens ? <Carregando /> : !l.length ? <div className="vazio">Nenhum cliente.</div> : <table className="tab"><thead><tr><th>Nome</th><th>CPF</th><th>Compras</th><th>Última compra</th></tr></thead><tbody>
      {l.slice(0, 500).map((c: any) => <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => abrir(c.id).catch((e) => toast(e.message, true))}><td><b>{c.nome}</b></td><td className="mono">{c.cpfMasc}</td><td>{c.compras || 0}</td><td className="peq">{fmtData(c.ultimaCompraEm)}</td></tr>)}
    </tbody></table>}</div>
    {f && <Modal larga titulo={f.id ? 'Alterar cliente' : 'Novo cliente'} aoFechar={() => setF(null)} rodape={<BotaoAcao acao={async () => { await api('salvarCliente', f); toast('Cliente salvo'); setF(null); }}>Salvar</BotaoAcao>}><FormCliente f={f} setF={setF} /></Modal>}
    {det && <Modal larga titulo={det.nome} aoFechar={() => setDet(null)} rodape={<>
      {s.pode('clientes.excluir') && <BotaoAcao classe="btn perigo" acao={async () => { const m = prompt('Motivo da anonimização (ex.: pedido do titular, protocolo nº):'); if (!m) return; await api('anonimizarCliente', { id: det.id, motivo: m }); toast('Cliente anonimizado'); setDet(null); }}>Anonimizar (LGPD)</BotaoAcao>}
      {s.pode('clientes.alterar') && <button className="btn sec" onClick={() => { setF({ ...det, cpf: mascaraCpf(det.cpf), telefone: mascaraTel(det.telefone || ''), ...det.endereco, consentimentoMarketing: det.consentimento?.marketing }); setDet(null); }}>Alterar</button>}</>}>
      <div className="col"><div className="grade g3"><div><span className="peq mut">CPF</span><div className="mono">{mascaraCpf(det.cpf)}</div></div><div><span className="peq mut">Telefone</span><div>{mascaraTel(det.telefone || '') || '—'}</div></div><div><span className="peq mut">E-mail</span><div>{det.email || '—'}</div></div>
        <div><span className="peq mut">Nascimento</span><div>{det.nascimento ? det.nascimento.split('-').reverse().join('/') : '—'}</div></div><div><span className="peq mut">Endereço</span><div className="peq">{[det.endereco?.logradouro, det.endereco?.numero, det.endereco?.bairro, det.endereco?.cidade && `${det.endereco.cidade}/${det.endereco.uf}`].filter(Boolean).join(', ') || '—'}</div></div><div><span className="peq mut">Ofertas</span><div>{det.consentimento?.marketing ? 'Autorizou' : 'Não autorizou'}</div></div></div>
        {det.preferencias && <div><span className="peq mut">Preferências</span><div>{det.preferencias}</div></div>}
        <b>Compras e aparelhos adquiridos</b>{!det.historico.length ? <div className="vazio">Sem compras.</div> : <table className="tab"><tbody>{det.historico.map((h: any) => <tr key={h.id}><td className="mono">{h.protocolo}</td><td className="peq">{fmtData(h.criadoEm)}<div className="mut">{h.lojaNome}</div></td><td className="peq">{h.itens.map((i: any) => `${i.descricao}${i.imei ? ` (IMEI ${i.imei})` : ''}`).join(', ')}</td><td>{brl(h.total)}</td><td><SeloVenda s={h.status} /></td></tr>)}</tbody></table>}
        {det.garantias?.length > 0 && <><b>Garantias</b><table className="tab"><tbody>{det.garantias.map((g: any) => <tr key={g.aparelhoId}><td>{g.descricao}<div className="peq mono mut">{g.imei}</div></td><td className="peq mono">{g.protocolo}</td><td><span className={'selo ' + (g.emGarantia ? 'ok' : '')}>{g.emGarantia ? 'Em garantia' : 'Vencida'}</span><div className="peq mut">até {g.garantiaAte ? fmtData(g.garantiaAte).slice(0, 10) : '—'}</div></td></tr>)}</tbody></table></>}
        {det.assistencias?.length > 0 && <><b>Atendimentos de assistência</b><table className="tab"><tbody>{det.assistencias.map((a: any) => <tr key={a.id}><td className="mono">{a.codigo}</td><td>{a.aparelho}<div className="peq mut">{a.defeito}</div></td><td className="peq">{fmtData(a.criadoEm).slice(0, 10)}</td><td className="peq">{a.status}</td></tr>)}</tbody></table></>}
        <p className="peq mut">Notas fiscais, garantias e atendimentos aparecem aqui conforme os módulos de NFC-e, garantias e suporte forem entregues.</p></div>
    </Modal>}
  </div>;
}
