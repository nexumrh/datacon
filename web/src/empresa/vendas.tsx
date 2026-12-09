import { enfileirar, novaChave } from '../contingencia';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { collection, query, orderBy, limit, where, doc } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { FileDown, ShieldCheck } from 'lucide-react';
import { Topo, Aviso, Modal, Campo, BotaoAcao, fmtData, brl, mascaraCpf, mascaraTel, useToast } from '../ui';
import { useLojaSel } from './estoque';
import { pdfOrdem, pdfGuiaGarantia } from '../documentos';
import { ReceberVenda, NotaInfo } from './caixa';
import { totais, limiteDesconto, validarPagamentos, FORMAS, STATUS_VENDA } from '@nucleo/vendas';
import { cpfValido, UFS } from '@nucleo/valida';
import { perfilRamo, fracionada, UNIDADES } from '@nucleo/ramos';

const T = (tid: string, c: string) => collection(db, 'tenants', tid, c);
const Carregando = () => <p className="mut">Carregando…</p>;
const FORMAS_VENDA = Object.entries(FORMAS).filter(([k]) => k !== 'CREDITO_TROCA');
const MOTIVOS: Record<string, string> = { PRECO: 'Preço', SEM_ESTOQUE: 'Sem o produto desejado', CREDITO_NEGADO: 'Crédito ou financiamento negado', DESISTENCIA: 'Cliente desistiu', CONCORRENCIA: 'Comprou na concorrência', PAGAMENTO_NAO_CONFIRMADO: 'Pagamento não confirmado', OUTRO: 'Outro' };
const COR: Record<string, string> = { ORCAMENTO: 'azul', DESCONTO_PENDENTE: 'alerta', AGUARDANDO_PAGAMENTO: 'alerta', RESERVA_VENCIDA: 'erro', PAGA: 'ok', PERDIDA: '', CANCELADA: '', ORCAMENTO_VENCIDO: '', DEVOLVIDA: '', DEVOLVIDA_PARCIAL: 'alerta' };
export const SeloVenda = ({ s }: { s: string }) => <span className={'selo ' + (COR[s] ?? '')}>{STATUS_VENDA[s]?.rotulo || s}</span>;
const abrirPdf = (v: any, empresa: string) => window.open(URL.createObjectURL(pdfOrdem(v, empresa).output('blob')), '_blank');

/** Pagamentos (vários meios na mesma venda). */
/** Financeiras mais usadas (dá para digitar outra). */
export const FINANCEIRAS = ['NexumCell', 'PayJoy', 'Odres Cred', 'Dimo', 'BMP', 'Banqi', 'Koin', 'Boleto Flex', 'Crediário próprio'];
const FORMAS_REC: [string, string, string][] = [['CREDITO', 'Cartão de crédito', 'M2 7h20v10H2zM2 10h20'], ['DEBITO', 'Cartão de débito', 'M2 7h20v10H2zM6 14h4'], ['DINHEIRO', 'Dinheiro', 'M2 7h20v10H2zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'], ['PIX', 'PIX', 'M12 3l9 9-9 9-9-9zM8 12h8'], ['FINANCIAMENTO', 'Financeira', 'M3 21h18M5 21V10M19 21V10M12 3l9 5H3zM9 21v-7h6v7']];

function EditorPagamentos({ total, pag, setPag, parcelasMax }: { total: number; pag: any[]; setPag: (p: any[]) => void; parcelasMax: number }) {
  const soma = pag.reduce((s, p) => s + (Number(p.valor) || 0), 0), falta = Math.round((total - soma) * 100) / 100;
  const up = (n: number, x: any) => setPag(pag.map((p, k) => (k === n ? { ...p, ...x } : p)));
  return <div className="col">
    {pag.map((p, n) => <div key={n} className="rec-bloco">
      <div className="linha entre"><b className="peq">{pag.length > 1 ? `Forma ${n + 1}` : 'Forma de recebimento'}</b>{pag.length > 1 && <button className="btn sec sm" onClick={() => setPag(pag.filter((_, k) => k !== n))}>Tirar</button>}</div>
      <div className="rec-formas">{FORMAS_REC.map(([k, t, d]) => <button key={k} type="button" className={p.forma === k ? 'on' : ''} onClick={() => up(n, { forma: k, parcelas: 1, ...(k !== 'FINANCIAMENTO' ? { parceiro: '' } : {}) })}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg><span>{t}</span></button>)}</div>
      <div className="grade g3">
        <Campo rotulo="Valor (R$)"><input className="inp" type="number" step="0.01" value={p.valor} onChange={(e) => up(n, { valor: e.target.value })} /></Campo>
        {p.forma === 'CREDITO' && <Campo rotulo="Parcelas"><select className="inp" value={p.parcelas} onChange={(e) => up(n, { parcelas: Number(e.target.value) })}>{Array.from({ length: parcelasMax }, (_, i) => i + 1).map((i) => <option key={i} value={i}>{i}x {p.valor ? `de ${brl(Number(p.valor) / i)}` : ''}</option>)}</select></Campo>}
        {p.forma === 'FINANCIAMENTO' && <><Campo rotulo="* Nome da financeira"><input className="inp" list="lista-financeiras" placeholder="Escolha ou digite" value={p.parceiro || ''} onChange={(e) => up(n, { parceiro: e.target.value })} /></Campo>
          <Campo rotulo="Parcelas"><input className="inp" type="number" min={1} max={48} value={p.parcelas} onChange={(e) => up(n, { parcelas: Number(e.target.value) })} /></Campo></>}
      </div>
    </div>)}
    <datalist id="lista-financeiras">{FINANCEIRAS.map((f) => <option key={f} value={f} />)}</datalist>
    <div className="linha entre"><button className="btn sec sm" onClick={() => setPag([...pag, { forma: 'PIX', valor: falta > 0 ? falta.toFixed(2) : '', parcelas: 1 }])}>+ Outra forma de recebimento</button>
      <span className={'peq ' + (Math.abs(falta) > 0.009 ? '' : 'mut')} style={{ color: Math.abs(falta) > 0.009 ? 'var(--erro)' : undefined }}>{Math.abs(falta) > 0.009 ? (falta > 0 ? `Faltam ${brl(falta)}` : `Passou ${brl(-falta)}`) : 'Recebimento fecha com o total'}</span></div>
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

// ======================= LANÇAMENTO DA VENDA (em etapas, como no DataSys) =======================
const ETAPAS = ['Nova venda', 'Itens da venda', 'Dados do cliente', 'Conferência do pedido', 'Recebimento', 'Envio ao caixa'];
const TIPOS_VENDA_GERAL = [
  { k: 'ACESSORIO', t: 'Venda', tipos: ['ACESSORIO'] },
  { k: 'ORCAMENTO', t: 'Orçamento', tipos: ['ACESSORIO'] },
];
const TIPOS_VENDA = [
  { k: 'APARELHO', t: 'Venda de aparelho', tipos: ['APARELHO'] },
  { k: 'ACESSORIO', t: 'Venda de acessório', tipos: ['ACESSORIO'] },
  { k: 'COMBO', t: 'Aparelho | acessórios', tipos: ['APARELHO', 'ACESSORIO'] },
  { k: 'ORCAMENTO', t: 'Orçamento', tipos: ['APARELHO', 'ACESSORIO'] },
];
const GRUPOS: Record<string, string> = { APARELHO: 'Aparelhos', CAPA: 'Capas', PELICULA: 'Películas', OUTRO: 'Outros acessórios' };
const grupoDe = (p: any) => (p.itemTipo === 'APARELHO' ? 'APARELHO' : p.tipo === 'OUTRO' && p.categoria ? p.categoria : p.tipo || 'OUTRO');
const descricaoDe = (p: any) => (p.itemTipo === 'APARELHO' ? `${p.marca} ${p.modelo} ${p.capacidade || ''} ${p.cor || ''}`.replace(/\s+/g, ' ').trim() : p.descricao || `${p.tipoProduto || ''} ${p.modeloCompativel || ''}`.trim());
const fabricanteDe = (p: any) => String(p.marca || p.fabricante || '').toUpperCase();
const CLIENTE_VAZIO = { cpf: '', nome: '', nascimento: '', cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: 'PR', email: '', telefone: '', telComercial: '', celular: '', contato: '', rg: '', rgExpedicao: '', rgUf: '', rgOrgao: '', sexo: '', estadoCivil: '', consentimentoMarketing: false };
const so = (v: string) => v.replace(/\D/g, '');

/** Pesquisa de produtos (referência, descrição, grupo, fabricante), como no DataSys. */
function PesquisaProdutos({ produtos, tipos, saldos, aoEscolher, aoFechar }: { produtos: any[]; tipos: string[]; saldos: Record<string, number>; aoEscolher: (p: any) => void; aoFechar: () => void }) {
  const [f, setF] = useState({ ref: '', desc: '', grupo: '', fab: '' }); const [busca, setBusca] = useState(f); const [tab, setTab] = useState(''); const [pp, setPp] = useState(10); const [pag, setPag] = useState(0);
  const base = produtos.filter((p) => tipos.includes(p.itemTipo));
  const grupos = [...new Set(base.map(grupoDe))], fabs = [...new Set(base.map(fabricanteDe).filter(Boolean))].sort();
  const n = (v: string) => v.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const lista = base.filter((p) => (!busca.ref || [p.codigo, p.imei, p.codigoBarras].some((x) => String(x || '').toUpperCase().includes(busca.ref.toUpperCase())))
    && (!busca.desc || n(descricaoDe(p)).includes(n(busca.desc))) && (!busca.grupo || grupoDe(p) === busca.grupo) && (!busca.fab || fabricanteDe(p) === busca.fab)
    && (!tab || n(`${p.codigo} ${descricaoDe(p)} ${fabricanteDe(p)}`).includes(n(tab))));
  const pagina = lista.slice(pag * pp, pag * pp + pp), paginas = Math.max(1, Math.ceil(lista.length / pp));
  return <Modal titulo="Pesquisa de produtos" larga aoFechar={aoFechar}>
    <div className="col">
      <div className="grade g2">
        <Campo rotulo="Referência (código, IMEI ou código de barras)"><input className="inp" autoFocus value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && (setBusca(f), setPag(0))} /></Campo>
        <Campo rotulo="Descrição"><input className="inp" value={f.desc} onChange={(e) => setF({ ...f, desc: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && (setBusca(f), setPag(0))} /></Campo>
        <Campo rotulo="Grupo"><select className="inp" value={f.grupo} onChange={(e) => setF({ ...f, grupo: e.target.value })}><option value="">TODOS</option>{grupos.map((g) => <option key={g} value={g}>{GRUPOS[g] || g}</option>)}</select></Campo>
        <Campo rotulo="Fabricante"><select className="inp" value={f.fab} onChange={(e) => setF({ ...f, fab: e.target.value })}><option value="">TODOS</option>{fabs.map((x) => <option key={x}>{x}</option>)}</select></Campo>
      </div>
      <div><button className="btn" onClick={() => { setBusca(f); setPag(0); }}>Pesquisar</button></div>
      <div className="ds-faixa"><span>Resultado da pesquisa</span><input className="inp" placeholder="Pesquisar na tabela" value={tab} onChange={(e) => { setTab(e.target.value); setPag(0); }} /></div>
      <p className="peq mut" style={{ margin: 0 }}>Visualizando {lista.length ? pag * pp + 1 : 0} até {Math.min(lista.length, pag * pp + pp)} de {lista.length} registro(s).</p>
      <div className="rolagem"><table className="tab"><thead><tr><th>Ações</th><th>Referência</th><th>Descrição</th><th>Grupo</th><th>Fabricante</th><th>Saldo</th><th style={{ textAlign: 'right' }}>Valor</th></tr></thead><tbody>
        {!pagina.length ? <tr><td colSpan={7} className="mut">Nenhum produto encontrado.</td></tr> : pagina.map((p) => <tr key={p.id} className="clic" onClick={() => aoEscolher(p)}>
          <td><button className="btn sec sm" title="Escolher">Escolher</button></td><td className="mono">{p.codigo}{p.imei && <div className="peq mut">{p.imei}</div>}</td><td>{descricaoDe(p)}</td><td>{GRUPOS[grupoDe(p)]}</td><td>{fabricanteDe(p) || '—'}</td><td>{p.itemTipo === 'APARELHO' ? 1 : p.semEstoque ? '—' : saldos[p.id] || 0}</td><td style={{ textAlign: 'right' }}><b>{brl(p.preco)}</b></td></tr>)}
      </tbody></table></div>
      <div className="linha entre"><select className="inp" style={{ width: 'auto' }} value={pp} onChange={(e) => { setPp(Number(e.target.value)); setPag(0); }}>{[10, 25, 50].map((x) => <option key={x}>{x}</option>)}</select>
        <div className="linha"><button className="btn sec sm" disabled={!pag} onClick={() => setPag(pag - 1)}>‹ Anterior</button><span className="peq">{pag + 1} de {paginas}</span><button className="btn sec sm" disabled={pag + 1 >= paginas} onClick={() => setPag(pag + 1)}>Próximo ›</button></div></div>
    </div>
  </Modal>;
}

export function Vendas() {
  const s = useSessao(), L = useLojaSel(), toast = useToast(), nav = useNavigate(), [params] = useSearchParams(), trocaDe = params.get('troca');
  const ramo = perfilRamo(s.empresa?.config?.ramo), tiposVenda = ramo.imei ? TIPOS_VENDA : TIPOS_VENDA_GERAL;
  const cfg = s.empresa?.config || {}, parcelasMax = Number(cfg.parcelasMax) || 12, limite = limiteDesconto(s.membro!.papel, cfg);
  const qAp = useMemo(() => (L.loja ? query(T(s.tid!, 'aparelhos'), where('lojaId', '==', L.loja), where('status', '==', 'DISPONIVEL'), orderBy('entradaEm', 'desc'), limit(2000)) : null), [s.tid, L.loja]);
  const aparelhos = useLista(qAp, [qAp]).itens || [];
  const acess = useLista(query(T(s.tid!, 'acessorios'), where('ativo', '==', true)), [s.tid]).itens || [];
  const qSd = useMemo(() => (L.loja ? query(T(s.tid!, 'saldos'), where('lojaId', '==', L.loja)) : null), [s.tid, L.loja]);
  const saldos: Record<string, number> = Object.fromEntries((useLista(qSd, [qSd]).itens || []).map((x: any) => [x.acessorioId, Math.max(0, (x.qtd || 0) - (x.reservado || 0))]));
  const campanhas = (useLista(query(T(s.tid!, 'campanhas'), where('status', '==', 'ATIVA')), [s.tid]).itens || []).filter((c: any) => (!c.ate || c.ate >= Date.now()) && (!c.lojaIds?.length || c.lojaIds.includes(L.loja)));
  const troca = useDoc(trocaDe ? doc(db, 'tenants', s.tid!, 'vendas', trocaDe) : null, [trocaDe]);
  const credito = troca ? Math.max(0, (troca.creditoTroca || 0) - (troca.creditoTrocaUsado || 0)) : 0;
  const produtos = useMemo(() => [...aparelhos.map((a: any) => ({ ...a, itemTipo: 'APARELHO' })), ...acess.filter((a: any) => !a.interno && (a.semEstoque || (saldos[a.id] || 0) > 0)).map((a: any) => ({ ...a, itemTipo: 'ACESSORIO' }))], [aparelhos, acess, JSON.stringify(saldos)]);

  const [etapa, setEtapa] = useState(0); const [feitas, setFeitas] = useState(0); const [tipoVenda, setTipoVenda] = useState(trocaDe ? (ramo.imei ? 'COMBO' : 'ACESSORIO') : '');
  const [receitaPara, setReceitaPara] = useState<any>(null); const [semCli, setSemCli] = useState(false);
  const [carrinho, setCarrinho] = useState<any[]>([]); const [descGeral, setDescGeral] = useState(''); const [obs, setObs] = useState('');
  const [item, setItem] = useState<any>(null); const [ref, setRef] = useState(''); const [qtd, setQtd] = useState('1'); const [desc, setDesc] = useState('0'); const [pesquisa, setPesquisa] = useState(false);
  const [cpf, setCpf] = useState(''); const [cliente, setCliente] = useState<any>(null); const [novoCli, setNovoCli] = useState<any>(null); const [nomeOrc, setNomeOrc] = useState('');
  const [pag, setPag] = useState<any[]>([{ forma: 'PIX', valor: '', parcelas: 1 }]); const [reservarOrc, setReservarOrc] = useState(false); const [res, setRes] = useState<any>(null);
  useEffect(() => { if (troca?.clienteId && !cliente) setCliente({ id: troca.clienteId, nome: troca.clienteNome, cpfMasc: troca.clienteCpfMasc }); }, [troca]);
  const tv = tiposVenda.find((t) => t.k === tipoVenda), orc = tipoVenda === 'ORCAMENTO', tiposOk = tv?.tipos || [];
  const tot = totais(carrinho.map((c) => ({ precoUnit: c.precoUnit, qtd: c.qtd, desconto: Number(c.desconto) || 0 })), Number(descGeral) || 0);
  const aPagar = Math.max(0, Math.round((tot.total - Math.min(credito, tot.total)) * 100) / 100);
  useEffect(() => { if (pag.length === 1) setPag([{ ...pag[0], valor: aPagar ? aPagar.toFixed(2) : '' }]); }, [aPagar]);
  const pagamentos = pag.map((p) => ({ ...p, valor: Number(p.valor) || 0 }));
  const erroPag = !orc && aPagar > 0 ? (validarPagamentos(pagamentos, aPagar, parcelasMax) || (pag.some((p) => p.forma === 'FINANCIAMENTO' && !String(p.parceiro || '').trim()) ? 'Informe o nome da financeira.' : null)) : null;
  const ir = (n: number) => { setEtapa(n); setFeitas(Math.max(feitas, n)); window.scrollTo({ top: 0 }); };
  const reiniciar = () => { setEtapa(0); setFeitas(0); setTipoVenda(''); setCarrinho([]); setDescGeral(''); setObs(''); setItem(null); setRef(''); setCliente(null); setNovoCli(null); setCpf(''); setNomeOrc(''); setSemCli(false); setPag([{ forma: 'PIX', valor: '', parcelas: 1 }]); setReservarOrc(false); };

  // ---- itens
  const escolher = (p: any) => { if (!tiposOk.includes(p.itemTipo)) return toast(`Este tipo de venda não aceita ${p.itemTipo === 'APARELHO' ? 'aparelho' : 'acessório'}.`, true); setItem(p); setRef(p.itemTipo === 'APARELHO' ? p.imei || p.codigo : p.codigo); setQtd('1'); setDesc('0'); setPesquisa(false); };
  async function lerReferencia() {
    const t = ref.trim(); if (!t) return;
    const T2 = t.toUpperCase(), local = produtos.find((p) => [p.codigo, p.imei, p.codigoBarras].some((x) => String(x || '').toUpperCase() === T2));
    if (local) return escolher(local);
    const r = await api<{ itens: any[] }>('localizarItem', { termo: t }), i = r.itens[0];
    if (!i) throw new Error('Produto não encontrado. Use a lupa para pesquisar.');
    if (i.itemTipo === 'APARELHO' && (i.lojaId !== L.loja || i.status !== 'DISPONIVEL')) throw new Error(`Aparelho ${i.foraDasSuasLojas || i.lojaId !== L.loja ? 'de outra loja' : 'não disponível'}.`);
    if (i.itemTipo === 'ACESSORIO' && !i.semEstoque && !((saldos[i.id] || 0) > 0)) throw new Error('Produto sem saldo nesta loja.');
    escolher(i);
  }
  const frac = item && fracionada(item.unidade), disp = (p: any) => (p.semEstoque ? 1e9 : saldos[p.id] || 0);
  const q = frac ? Math.max(0.001, Math.round((Number(String(qtd).replace(',', '.')) || 1) * 1000) / 1000) : Math.max(1, Math.floor(Number(qtd) || 1)), d = Math.max(0, Number(String(desc).replace(',', '.')) || 0), totalItem = item ? Math.max(0, Math.round((item.preco * q - d) * 100) / 100) : 0;
  function adicionar(receita?: any) {
    if (!item) return toast('Informe a referência do produto.', true);
    if (item.itemTipo === 'ACESSORIO' && q > disp(item)) return toast(`Saldo disponível: ${saldos[item.id] || 0}.`, true);
    // farmácia: medicamento controlado só entra com os dados da receita
    if (item.controlado && !receita) { setReceitaPara({ paciente: cliente?.nome || '', prescritor: '', registro: '', numero: '', data: '', tipo: 'Receita de controle especial' }); return; }
    if (d > item.preco * q) return toast('Desconto maior que o valor do item.', true);
    const ja = carrinho.find((c) => c.itemId === item.id);
    if (ja && item.itemTipo === 'APARELHO') return toast('Este aparelho já está no pedido.', true);
    if (ja && item.controlado) return toast('Medicamento controlado: lance a quantidade toda de uma vez (uma receita por item).', true);
    if (ja) setCarrinho(carrinho.map((c) => c.itemId === item.id ? { ...c, qtd: Math.round(Math.min(c.qtd + q, disp(item)) * 1000) / 1000, desconto: String((Number(c.desconto) || 0) + d) } : c));
    else setCarrinho([...carrinho, { itemTipo: item.itemTipo, itemId: item.id, codigo: item.codigo, descricao: descricaoDe(item), imei: item.imei, grupo: grupoDe(item), precoUnit: item.preco, qtd: item.itemTipo === 'APARELHO' ? 1 : q, desconto: d ? String(d) : '', unidade: item.unidade, ...(receita ? { receita } : {}) }]);
    setReceitaPara(null);
    setItem(null); setRef(''); setQtd('1'); setDesc('0');
  }

  // ---- cliente
  async function buscarCpf() {
    if (!cpfValido(cpf)) throw new Error('CPF inválido.');
    const r = await api('buscarClientePorCpf', { cpf });
    if (r.cliente) { setCliente(r.cliente); setNovoCli(null); return; }
    if (!s.pode('clientes.cadastrar')) throw new Error('Cliente não cadastrado e o seu perfil não cadastra clientes.');
    setNovoCli({ ...CLIENTE_VAZIO, cpf });
  }
  const upC = (k: string, fn = (v: string) => v) => (e: any) => setNovoCli({ ...novoCli, [k]: e.target.type === 'checkbox' ? e.target.checked : fn(e.target.value) });
  async function cep(v: string) {
    const c = so(v).slice(0, 8); setNovoCli((x: any) => ({ ...x, cep: c.replace(/(\d{5})(\d)/, '$1-$2') }));
    if (c.length === 8) try { const j = await (await fetch(`https://viacep.com.br/ws/${c}/json/`)).json(); if (!j.erro) setNovoCli((x: any) => ({ ...x, logradouro: j.logradouro || x.logradouro, bairro: j.bairro || x.bairro, cidade: j.localidade || x.cidade, uf: j.uf || x.uf })); } catch { /* sem consulta de CEP */ }
  }
  async function avancarCliente() {
    if (cliente) return ir(3);
    if (semCli && !novoCli) return ir(3);
    if (orc && !novoCli) return ir(3);
    if (!novoCli) throw new Error('Informe o CPF do cliente e clique em Buscar.');
    const f = novoCli, falta = [['nome', 'Nome'], ['cep', 'CEP'], ['logradouro', 'Endereço'], ['numero', 'Nº'], ['bairro', 'Bairro'], ['cidade', 'Cidade'], ['uf', 'UF'], ['email', 'E-mail'], ['telefone', 'Telefone'], ['celular', 'Celular']].filter(([k]) => !String(f[k] || '').trim()).map(([, t]) => t);
    if (falta.length) throw new Error(`Preencha: ${falta.join(', ')}.`);
    if (String(f.nome).trim().split(/\s+/).length < 2) throw new Error('Informe o nome completo do cliente.');
    const r = await api('salvarCliente', { ...f, lojaId: L.loja });
    setCliente({ id: r.id, nome: f.nome.trim(), cpfMasc: r.cpfMasc, novo: true }); setNovoCli(null); toast('Cliente cadastrado.'); ir(3);
  }

  // ---- envio
  async function enviar() {
    const tipo = orc ? 'ORCAMENTO' : 'VENDA';
    const dados = { tipo, lojaId: L.loja, clienteId: cliente?.id || null, clienteNomeOrcamento: nomeOrc, itens: carrinho.map((c) => ({ itemTipo: c.itemTipo, itemId: c.itemId, qtd: c.qtd, desconto: Number(c.desconto) || 0, ...(c.receita ? { receita: c.receita } : {}) })), descontoGeral: Number(descGeral) || 0, pagamentos: !orc && aPagar > 0 ? pagamentos : [], reservar: reservarOrc, trocaDe: trocaDe || null, obs: obs.trim() || undefined };
    if (!navigator.onLine) {
      if (tipo === 'VENDA' && !cliente && !semCli) throw new Error('Sem internet só dá para vender a cliente já escolhido neste aparelho.');
      await enfileirar('criarVenda', dados, `${orc ? 'Orçamento' : 'Venda'} · ${carrinho.length} item(ns) · ${brl(tot.total)}`, s.tid!);
      toast('Sem internet: registrado neste aparelho. O protocolo sai quando a conexão voltar.'); reiniciar(); return;
    }
    const r = await api('criarVenda', { ...dados, _idem: novaChave() });
    setRes(r); toast(`${orc ? 'Orçamento' : 'Venda'} ${r.protocolo} registrado`);
  }

  if (!L.loja) return <div className="col"><Topo titulo="Vendas" /><div className="linha">{L.seletor}</div><Aviso>Escolha a loja da venda.</Aviso></div>;
  const podeIr = [true, Boolean(tipoVenda), carrinho.length > 0, Boolean(cliente) || orc || semCli, carrinho.length > 0, carrinho.length > 0 && !erroPag];
  const Rodape = ({ proximo, rotulo = 'Próximo' }: { proximo?: () => Promise<unknown> | void; rotulo?: string }) => <div className="linha fim" style={{ marginTop: 8 }}>
    {etapa > 0 && <button className="btn sec" onClick={() => ir(etapa - 1)}>Anterior</button>}
    {proximo && <BotaoAcao classe="btn" acao={async () => { await proximo(); }}>{rotulo}</BotaoAcao>}
  </div>;
  return <div className="col">
    <Topo titulo="Vendas" sub="O estoque fica reservado quando a venda é enviada ao caixa e baixa quando o caixa confirma o pagamento." acoes={L.seletor} />
    {trocaDe && troca && <Aviso tipo="info">Troca da venda {troca.protocolo}: crédito disponível de <b>{brl(credito)}</b>, usado automaticamente nesta venda.</Aviso>}
    <div className="card ds-wiz">
      <nav className="ds-passos">{ETAPAS.map((t, n) => <button key={t} className={(n === etapa ? 'atual ' : '') + (n <= feitas ? 'feita' : '')} disabled={n > feitas || Boolean(res)} onClick={() => setEtapa(n)}>{t}</button>)}</nav>
      <div className="ds-corpo">
        {etapa === 0 && <div className="col">
          <h2 className="ds-titulo">Tipo de venda</h2>
          <div className="ds-tiles">{tiposVenda.filter((t) => !trocaDe || t.k !== 'ORCAMENTO').map((t) => <button key={t.k} className={'ds-tile' + (tipoVenda === t.k ? ' on' : '')} onClick={() => { setTipoVenda(t.k); setCarrinho(carrinho.filter((c) => t.tipos.includes(c.itemTipo))); }}><span>{t.t}</span><i>{tipoVenda === t.k ? '✓' : ''}</i></button>)}</div>
          <Rodape proximo={() => { if (!tipoVenda) throw new Error('Escolha o tipo de venda.'); ir(1); }} />
        </div>}

        {etapa === 1 && <div className="col">
          <h2 className="ds-titulo">Itens do pedido</h2>
          <div className="ds-faixa forte">{tv?.t.toUpperCase()}</div>
          <div className="ds-faixa">{tiposOk.map((x) => (x === 'APARELHO' ? 'Aparelhos' : ramo.imei ? 'Capas / películas / acessórios' : ramo.produtos)).join(' / ')}</div>
          <div className="ds-itemlinha">
            <Campo rotulo={ramo.imei ? '* Referência / IMEI' : '* Código ou código de barras'}><div className="linha" style={{ gap: 0, flexWrap: 'nowrap' }}><input className="inp" style={{ borderRadius: '6px 0 0 6px' }} autoFocus value={ref} onChange={(e) => { setRef(e.target.value); setItem(null); }} onKeyDown={(e) => { if (e.key === 'Enter') lerReferencia().catch((er) => toast(er.message, true)); }} onBlur={() => { if (ref.trim() && !item) lerReferencia().catch((er) => toast(er.message, true)); }} /><button className="btn" style={{ borderRadius: '0 6px 6px 0' }} title="Pesquisar produtos" aria-label="Pesquisar produtos" onClick={() => setPesquisa(true)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg></button></div></Campo>
            <Campo rotulo="Descrição"><input className="inp" readOnly value={item ? descricaoDe(item) : ''} /></Campo>
            <Campo rotulo="* Qtde"><input className="inp" type="number" min={frac ? 0.001 : 1} step={frac ? '0.001' : '1'} disabled={item?.itemTipo === 'APARELHO'} value={item?.itemTipo === 'APARELHO' ? 1 : qtd} onChange={(e) => setQtd(e.target.value)} />{frac && <span className="peq mut">{UNIDADES[item.unidade]?.nome}</span>}</Campo>
            <Campo rotulo="Desconto (R$)"><input className="inp" inputMode="decimal" value={desc} onChange={(e) => setDesc(e.target.value)} /></Campo>
            <Campo rotulo="* Valor"><input className="inp" readOnly value={item ? brl(item.preco) : ''} /></Campo>
            <Campo rotulo="Total"><input className="inp" readOnly value={item ? brl(totalItem) : ''} /></Campo>
          </div>
          <div><button className="btn" onClick={() => adicionar()}>Adicionar item</button></div>
          {carrinho.length > 0 && <div className="rolagem"><table className="tab"><thead><tr><th>Referência</th><th>Descrição</th><th>Grupo</th><th>Qtde</th><th style={{ textAlign: 'right' }}>Valor</th><th style={{ textAlign: 'right' }}>Desconto</th><th style={{ textAlign: 'right' }}>Total</th><th></th></tr></thead><tbody>
            {carrinho.map((c, n) => <tr key={c.itemId}><td className="mono">{c.codigo}{c.imei && <div className="peq mut">{c.imei}</div>}</td><td>{c.descricao}</td><td>{GRUPOS[c.grupo] || c.grupo || ''}{c.receita && <div className="peq mut">Receita: {c.receita.prescritor}</div>}</td><td>{c.qtd}{c.unidade && c.unidade !== 'UN' ? ' ' + c.unidade : ''}</td><td style={{ textAlign: 'right' }}>{brl(c.precoUnit)}</td><td style={{ textAlign: 'right' }}>{brl(Number(c.desconto) || 0)}</td><td style={{ textAlign: 'right' }}><b>{brl(c.precoUnit * c.qtd - (Number(c.desconto) || 0))}</b></td><td><button className="btn sec sm" onClick={() => setCarrinho(carrinho.filter((_, k) => k !== n))}>Remover</button></td></tr>)}
            <tr><td colSpan={6} style={{ textAlign: 'right' }}><b>Total dos itens</b></td><td style={{ textAlign: 'right' }}><b>{brl(tot.total + (Number(descGeral) || 0))}</b></td><td></td></tr>
          </tbody></table></div>}
          <Rodape proximo={() => { if (!carrinho.length) throw new Error('Adicione ao menos um item.'); ir(2); }} />
          {receitaPara && <Modal titulo={`Receita: ${item?.descricao || ''}`} aoFechar={() => setReceitaPara(null)} rodape={<BotaoAcao acao={async () => { adicionar(receitaPara); }}>Adicionar com a receita</BotaoAcao>}>
            <Aviso>Medicamento controlado: confira a receita original e registre os dados abaixo. A receita fica guardada junto da venda.</Aviso>
            <div className="grade g2" style={{ marginTop: 10 }}>
              <Campo rotulo="Paciente (nome completo)"><input className="inp" value={receitaPara.paciente} onChange={(e) => setReceitaPara({ ...receitaPara, paciente: e.target.value })} /></Campo>
              <Campo rotulo="Tipo de receita"><select className="inp" value={receitaPara.tipo} onChange={(e) => setReceitaPara({ ...receitaPara, tipo: e.target.value })}>{['Receita de controle especial', 'Notificação de receita A (amarela)', 'Notificação de receita B (azul)', 'Antimicrobiano (2 vias)'].map((x) => <option key={x}>{x}</option>)}</select></Campo>
              <Campo rotulo="Prescritor"><input className="inp" value={receitaPara.prescritor} onChange={(e) => setReceitaPara({ ...receitaPara, prescritor: e.target.value })} /></Campo>
              <Campo rotulo="Registro (ex.: CRM 12345)"><input className="inp" value={receitaPara.registro} onChange={(e) => setReceitaPara({ ...receitaPara, registro: e.target.value.toUpperCase() })} /></Campo>
              <Campo rotulo="Nº da receita ou notificação (opcional)"><input className="inp" value={receitaPara.numero} onChange={(e) => setReceitaPara({ ...receitaPara, numero: e.target.value })} /></Campo>
              <Campo rotulo="Data da receita"><input className="inp" type="date" value={receitaPara.data} onChange={(e) => setReceitaPara({ ...receitaPara, data: e.target.value })} /></Campo>
            </div>
          </Modal>}
          {pesquisa && <PesquisaProdutos produtos={produtos} tipos={tiposOk} saldos={saldos} aoEscolher={escolher} aoFechar={() => setPesquisa(false)} />}
        </div>}

        {etapa === 2 && <div className="col">
          <h2 className="ds-titulo">Dados do cliente</h2>
          {cliente ? <div className="card col" style={{ background: 'var(--fundo)' }}><div className="linha entre"><div><b>{cliente.nome}</b><div className="peq mut">CPF {cliente.cpfMasc}{cliente.compras ? ` · ${cliente.compras} compra(s)` : ''}{cliente.novo ? ' · cadastrado agora' : ' · já cadastrado'}</div></div>{!trocaDe && <button className="btn sec sm" onClick={() => { setCliente(null); setCpf(''); }}>Trocar cliente</button>}</div></div> : <>
            <div className="ds-faixa">Dados pessoais</div>
            <div className="ds-grade" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,2fr) minmax(0,.9fr)' }}>
              <Campo rotulo="* CPF"><div className="linha" style={{ flexWrap: 'nowrap' }}><input className="inp" inputMode="numeric" placeholder="INFORME O CPF" value={novoCli ? novoCli.cpf : cpf} disabled={Boolean(novoCli)} onChange={(e) => setCpf(mascaraCpf(e.target.value))} onKeyDown={(e) => { if (e.key === 'Enter') buscarCpf().catch((er) => toast(er.message, true)); }} />{!novoCli && <BotaoAcao classe="btn sec" desabilitado={!cpfValido(cpf)} acao={buscarCpf}>Buscar</BotaoAcao>}</div></Campo>
              <Campo rotulo="* Nome"><input className="inp" placeholder="INFORME O NOME DO CLIENTE" disabled={!novoCli} value={novoCli?.nome || ''} onChange={upC('nome')} /></Campo>
              <Campo rotulo="Data nasc."><input className="inp" type="date" disabled={!novoCli} value={novoCli?.nascimento || ''} onChange={upC('nascimento')} /></Campo>
            </div>
            {!novoCli && <p className="peq mut" style={{ margin: 0 }}>Digite o CPF e clique em Buscar. Se o cliente já tiver cadastro, ele é usado na hora; se não, preencha os dados abaixo.{orc ? ' No orçamento o cliente é opcional.' : ''}</p>}
            {!novoCli && !orc && !ramo.imei && <label className="linha peq"><input type="checkbox" checked={semCli} onChange={(e) => setSemCli(e.target.checked)} /> Venda para consumidor final, sem cadastro (o CPF pode ir na nota pelo caixa)</label>}
            {orc && !novoCli && <Campo rotulo="Nome para o orçamento (opcional)"><input className="inp" value={nomeOrc} onChange={(e) => setNomeOrc(e.target.value)} /></Campo>}
            {novoCli && <>
              <div className="ds-faixa">Dados de endereço</div>
              <div className="ds-grade" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,3fr) minmax(0,.7fr) minmax(0,1.3fr)' }}>
                <Campo rotulo="* CEP"><input className="inp" inputMode="numeric" value={novoCli.cep} onChange={(e) => cep(e.target.value)} /></Campo>
                <Campo rotulo="* Endereço"><input className="inp" value={novoCli.logradouro} onChange={upC('logradouro')} /></Campo>
                <Campo rotulo="* Nº"><input className="inp" value={novoCli.numero} onChange={upC('numero')} /></Campo>
                <Campo rotulo="Compl."><input className="inp" value={novoCli.complemento} onChange={upC('complemento')} /></Campo>
              </div>
              <div className="ds-grade" style={{ gridTemplateColumns: 'minmax(0,2fr) minmax(0,2fr) minmax(0,.7fr)' }}>
                <Campo rotulo="* Bairro"><input className="inp" value={novoCli.bairro} onChange={upC('bairro')} /></Campo>
                <Campo rotulo="* Cidade"><input className="inp" value={novoCli.cidade} onChange={upC('cidade')} /></Campo>
                <Campo rotulo="* UF"><select className="inp" value={novoCli.uf} onChange={upC('uf')}>{UFS.map((u) => <option key={u}>{u}</option>)}</select></Campo>
              </div>
              <div className="ds-faixa">Dados para contato</div>
              <div className="ds-grade" style={{ gridTemplateColumns: 'minmax(0,2fr) repeat(4,minmax(0,1fr))' }}>
                <Campo rotulo="* E-mail"><input className="inp" type="email" placeholder="informe um e-mail válido" value={novoCli.email} onChange={upC('email')} /></Campo>
                <Campo rotulo="* Telefone"><input className="inp" inputMode="tel" value={novoCli.telefone} onChange={upC('telefone', mascaraTel)} /></Campo>
                <Campo rotulo="Tel. comercial"><input className="inp" inputMode="tel" value={novoCli.telComercial} onChange={upC('telComercial', mascaraTel)} /></Campo>
                <Campo rotulo="* Celular"><input className="inp" inputMode="tel" value={novoCli.celular} onChange={upC('celular', mascaraTel)} /></Campo>
                <Campo rotulo="Contato"><input className="inp" value={novoCli.contato} onChange={upC('contato')} /></Campo>
              </div>
              <div className="ds-faixa">Dados para contrato</div>
              <div className="ds-grade" style={{ gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1fr) minmax(0,.6fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)' }}>
                <Campo rotulo="RG"><input className="inp" value={novoCli.rg} onChange={upC('rg')} /></Campo>
                <Campo rotulo="Data expedição"><input className="inp" type="date" value={novoCli.rgExpedicao} onChange={upC('rgExpedicao')} /></Campo>
                <Campo rotulo="Exp. UF"><select className="inp" value={novoCli.rgUf} onChange={upC('rgUf')}><option value=""></option>{UFS.map((u) => <option key={u}>{u}</option>)}</select></Campo>
                <Campo rotulo="Órgão expedidor"><input className="inp" value={novoCli.rgOrgao} onChange={upC('rgOrgao', (v) => v.toUpperCase())} /></Campo>
                <Campo rotulo="Sexo"><select className="inp" value={novoCli.sexo} onChange={upC('sexo')}><option value=""></option><option value="MASCULINO">Masculino</option><option value="FEMININO">Feminino</option><option value="OUTRO">Outro</option></select></Campo>
                <Campo rotulo="Estado civil"><select className="inp" value={novoCli.estadoCivil} onChange={upC('estadoCivil')}><option value=""></option><option value="SOLTEIRO">Solteiro(a)</option><option value="CASADO">Casado(a)</option><option value="DIVORCIADO">Divorciado(a)</option><option value="VIUVO">Viúvo(a)</option><option value="UNIAO_ESTAVEL">União estável</option></select></Campo>
              </div>
              <label className="linha peq"><input type="checkbox" checked={Boolean(novoCli.consentimentoMarketing)} onChange={upC('consentimentoMarketing')} /> O cliente autoriza receber ofertas por WhatsApp e e-mail</label>
              <div className="linha"><button className="btn sec sm" onClick={() => setNovoCli(null)}>Corrigir o CPF</button><span className="peq mut">Dados pessoais guardados com criptografia (LGPD).</span></div>
            </>}
          </>}
          <div className="ds-faixa">Campanhas</div>
          {campanhas.length ? <div className="col" style={{ gap: 6 }}>{campanhas.map((c: any) => <div key={c.id} className="peq"><b>{c.nome}</b>{c.descricao ? ` — ${c.descricao}` : ''}{c.ate ? <span className="mut"> · até {fmtData(c.ate).slice(0, 10)}</span> : null}</div>)}</div> : <p className="peq mut" style={{ margin: 0 }}>Não foi localizada nenhuma campanha elegível para esta venda.</p>}
          <Rodape proximo={avancarCliente} rotulo={novoCli ? 'Cadastrar cliente e continuar' : 'Próximo'} />
        </div>}

        {etapa === 3 && <div className="col">
          <h2 className="ds-titulo">Conferência do pedido</h2>
          <div className="grade g3">
            <div className="card col" style={{ background: 'var(--fundo)', gap: 4 }}><span className="peq mut">Tipo de venda</span><b>{tv?.t}</b></div>
            <div className="card col" style={{ background: 'var(--fundo)', gap: 4 }}><span className="peq mut">Cliente</span><b>{cliente ? cliente.nome : nomeOrc || (semCli ? 'Consumidor final' : 'Sem cliente (orçamento)')}</b>{cliente && <span className="peq mut">CPF {cliente.cpfMasc}</span>}</div>
            <div className="card col" style={{ background: 'var(--fundo)', gap: 4 }}><span className="peq mut">Loja · vendedor</span><b>{L.nomeLoja(L.loja)}</b><span className="peq mut">{s.membro?.nome}</span></div>
          </div>
          <div className="rolagem"><table className="tab"><thead><tr><th>Referência</th><th>Descrição</th><th>Qtde</th><th style={{ textAlign: 'right' }}>Valor</th><th style={{ textAlign: 'right' }}>Desconto</th><th style={{ textAlign: 'right' }}>Total</th></tr></thead><tbody>
            {carrinho.map((c) => <tr key={c.itemId}><td className="mono">{c.codigo}{c.imei && <div className="peq mut">{c.imei}</div>}</td><td>{c.descricao}</td><td>{c.qtd}</td><td style={{ textAlign: 'right' }}>{brl(c.precoUnit)}</td><td style={{ textAlign: 'right' }}>{brl(Number(c.desconto) || 0)}</td><td style={{ textAlign: 'right' }}>{brl(c.precoUnit * c.qtd - (Number(c.desconto) || 0))}</td></tr>)}
          </tbody></table></div>
          <div className="grade g2" style={{ alignItems: 'start' }}>
            <Campo rotulo="Observação do pedido (opcional)"><textarea className="inp" maxLength={300} value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
            <div className="card col" style={{ gap: 6 }}>
              <div className="linha entre"><span>Subtotal</span><b>{brl(tot.subtotal)}</b></div>
              <div className="linha entre"><span>Desconto no pedido (R$)</span><input className="inp" inputMode="decimal" style={{ width: 120 }} value={descGeral} onChange={(e) => setDescGeral(e.target.value)} /></div>
              {tot.descontoTotal > 0 && <div className="linha entre"><span>Descontos ({tot.descontoPct}%)</span><span style={{ color: tot.descontoPct > limite ? 'var(--erro)' : undefined }}>- {brl(tot.descontoTotal)}</span></div>}
              {credito > 0 && <div className="linha entre"><span>Crédito de troca</span><span>- {brl(Math.min(credito, tot.total))}</span></div>}
              <div className="linha entre" style={{ fontSize: 19 }}><span>Total</span><b>{brl(aPagar)}</b></div>
              {tot.descontoPct > limite && <Aviso tipo="alerta">Desconto acima do seu limite ({limite}%): a venda vai para a autorização do gerente antes de chegar ao caixa.</Aviso>}
            </div>
          </div>
          <Rodape proximo={() => ir(orc ? 5 : 4)} />
        </div>}

        {etapa === 4 && <div className="col">
          <h2 className="ds-titulo">Recebimento</h2>
          <p className="mut" style={{ margin: 0 }}>Como o cliente vai pagar: cartão de crédito, cartão de débito, dinheiro, PIX ou financeira (com o nome dela). Dá para dividir em mais de uma forma. O caixa confere e confirma na hora da cobrança.</p>
          {aPagar > 0 ? <EditorPagamentos total={aPagar} pag={pag} setPag={setPag} parcelasMax={parcelasMax} /> : <Aviso tipo="ok">Venda quitada pelo crédito de troca.</Aviso>}
          {erroPag && <span className="peq" style={{ color: 'var(--erro)' }}>{erroPag}</span>}
          <div className="linha entre" style={{ fontSize: 18 }}><span>Total a pagar</span><b>{brl(aPagar)}</b></div>
          <Rodape proximo={() => { if (erroPag) throw new Error(erroPag); ir(5); }} />
        </div>}

        {etapa === 5 && <div className="col">
          <h2 className="ds-titulo">{orc ? 'Salvar orçamento' : 'Envio ao caixa'}</h2>
          {!res ? <>
            <div className="grade g3">
              <div className="card col" style={{ gap: 4 }}><span className="peq mut">Cliente</span><b>{cliente?.nome || nomeOrc || '—'}</b></div>
              <div className="card col" style={{ gap: 4 }}><span className="peq mut">Itens</span><b>{carrinho.reduce((a, c) => a + c.qtd, 0)} unidade(s)</b></div>
              <div className="card col" style={{ gap: 4 }}><span className="peq mut">Total</span><b style={{ fontSize: 20 }}>{brl(aPagar)}</b></div>
            </div>
            {!orc && <p className="mut" style={{ margin: 0 }}>Ao enviar, os produtos ficam reservados e a venda aparece na fila do <b>DATACON CAIXA</b> desta loja. O caixa cobra o cliente, confirma o pagamento e o estoque é baixado.</p>}
            {orc && <label className="linha peq"><input type="checkbox" checked={reservarOrc} onChange={(e) => setReservarOrc(e.target.checked)} /> Reservar os produtos por {cfg.reservaMinutos || 60} minutos</label>}
            <div className="linha fim"><button className="btn sec" onClick={() => ir(orc ? 3 : 4)}>Anterior</button><BotaoAcao classe="btn verde" desabilitado={!carrinho.length || (!orc && !cliente) || Boolean(erroPag)} acao={enviar}>{orc ? `Salvar orçamento (válido por ${cfg.validadeOrcamentoDias || 7} dias)` : 'Enviar para o caixa'}</BotaoAcao></div>
          </> : <div className="col" style={{ alignItems: 'center', textAlign: 'center', padding: '10px 0' }}>
            <SeloVenda s={res.status} />
            <CupomVenda id={res.id} />
            {res.status === 'AGUARDANDO_PAGAMENTO' && <Aviso tipo="ok">Venda enviada ao caixa. Oriente o cliente a ir ao caixa e informar o protocolo <b>{res.protocolo}</b>.</Aviso>}
            {res.status === 'DESCONTO_PENDENTE' && <Aviso tipo="alerta">Aguardando a autorização do desconto. Depois de autorizada, a venda vai sozinha para o caixa.</Aviso>}
            {res.status === 'ORCAMENTO' && <Aviso tipo="info">Orçamento salvo. Ele aparece em Ordens e protocolos para virar venda.</Aviso>}
            {res.status === 'PAGA' && <Aviso tipo="ok">Venda quitada com o crédito de troca.</Aviso>}
            <div className="linha"><button className="btn sec" onClick={() => nav(`/app/protocolos?p=${res.id}`)}>Ver a ordem</button><button className="btn" onClick={() => { setRes(null); reiniciar(); }}>Nova venda</button></div>
          </div>}
        </div>}
      </div>
    </div>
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

/** Cupom da venda na tela, no estilo de nota: itens, valores, pagamento e protocolo (com o PDF para imprimir). */
export function CupomVenda({ id }: { id: string }) {
  const s = useSessao(), v: any = useDoc(doc(db, 'tenants', s.tid!, 'vendas', id), [id]);
  if (!v) return <p className="mut">Carregando o cupom…</p>;
  const venda = { id, ...v }, pags = v.pagamentos?.length ? v.pagamentos : v.pagamentosPrevistos || [];
  return <div className="col" style={{ alignItems: 'center', gap: 10 }}>
    <div className="cupom">
      <div className="cupom-cab"><span className="cupom-logo">D</span><div><b>DATACON</b><small>{s.empresa?.nome}</small></div></div>
      <div className="cupom-sub">{v.lojaNome}<br />{v.tipo === 'ORCAMENTO' ? 'ORÇAMENTO' : v.status === 'PAGA' ? 'COMPROVANTE DE VENDA' : 'PEDIDO DE VENDA'} · {v.protocolo}<br />{new Date(v.criadoEm).toLocaleString('pt-BR')}</div>
      <div className="cupom-sep" />
      <div className="cupom-lin cab"><span>Descrição</span><span>Total</span></div>
      {v.itens.map((i: any, n: number) => <div key={n} className="cupom-item"><div className="cupom-lin"><span>{i.descricao}</span><span>{brl(i.total)}</span></div>
        <small>{i.qtd}{i.unidade && i.unidade !== 'UN' ? ' ' + i.unidade : ''} x {brl(i.precoUnit)}{i.desconto ? ` · desconto ${brl(i.desconto)}` : ''} · {i.codigo}{i.imei ? ` · IMEI ${i.imei}` : ''}</small></div>)}
      <div className="cupom-sep" />
      <div className="cupom-lin"><span>Subtotal</span><span>{brl(v.subtotal)}</span></div>
      {v.descontoTotal > 0 && <div className="cupom-lin"><span>Descontos</span><span>- {brl(v.descontoTotal)}</span></div>}
      <div className="cupom-lin total"><span>TOTAL</span><span>{brl(v.total)}</span></div>
      <div className="cupom-sep" />
      {pags.map((p: any, n: number) => <div key={n} className="cupom-lin"><span>{({ DINHEIRO: 'Dinheiro', PIX: 'PIX', DEBITO: 'Cartão de débito', CREDITO: 'Cartão de crédito', FINANCIAMENTO: 'Financeira', CREDITO_TROCA: 'Crédito de troca' } as any)[p.forma] || p.forma}{p.parcelas > 1 ? ` ${p.parcelas}x` : ''}</span><span>{brl(p.valor)}</span></div>)}
      <div className="cupom-sep" />
      <div className="cupom-sub">Cliente: {v.clienteNome || 'Consumidor'}{v.clienteCpfMasc ? ` · CPF ${v.clienteCpfMasc}` : ''}<br />Vendedor: {v.vendedorNome}</div>
      <div className="cupom-prot">{v.protocolo}</div>
      <div className="cupom-sub" style={{ fontSize: 10.5 }}>Documento auxiliar de venda, sem valor fiscal.</div>
    </div>
    <div className="linha"><button className="btn sec" onClick={() => abrirPdf(venda, s.empresa!.nome)}><FileDown size={15} />Comprovante em PDF</button>
      {v.status === 'PAGA' && <button className="btn sec" onClick={() => window.open(URL.createObjectURL(pdfGuiaGarantia(venda, s.empresa!.nome, (s.empresa as any)?.guiaGarantia).output('blob')), '_blank')}><ShieldCheck size={15} />Guia de garantia</button>}</div>
  </div>;
}
