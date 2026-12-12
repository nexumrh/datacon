/**
 * Indicadores da empresa (fase 11 da auditoria): lucro por loja, inadimplência dos recebíveis, relatório de cancelamentos,
 * estoque mínimo por modelo de aparelho com cobertura em dias, e guarda do XML das NFC-e dentro do próprio DATACON.
 * Tudo fica dentro da empresa (tenants/{tid}); a plataforma DATACON não vê nada disto (exigirEmpresa barra as contas da plataforma).
 * Só leitura sobre vendas, títulos e aparelhos: nada aqui altera venda, caixa ou estoque.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, erro, exigirEmpresa, exigirPermissao, exigirLoja, agora, REGIAO, CtxEmpresa } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';
import { pode } from './lib/perms';
import { resultado } from './lib/gestao';
import { decifrar } from './lib/cifra';
import { chaveDaEmpresa } from './chaves';

const indDIA = 864e5;
const indR2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const indCol = (c: CtxEmpresa, n: string) => c.tenantRef.collection(n);
const indPct = (a: number, b: number) => (b ? indR2((a / b) * 100) : null);

/** Período pedido pela tela (padrão: últimos 30 dias; no máximo 400 dias). */
export function indPeriodo(d: any, padraoDias = 30) {
  const ate = Number(d?.ate) || agora(), de = Number(d?.de) || ate - padraoDias * indDIA;
  if (!(ate >= de) || ate - de > 400 * indDIA) throw erro('invalid-argument', 'Período inválido (até 400 dias).');
  return { de, ate };
}
/** Mês AAAA-MM no horário de Brasília. */
export function indMes(ms: number) { return new Date(ms - 3 * 36e5).toISOString().slice(0, 7); }
function indFaixaMes(mes: string) {
  const m = String(mes || '').match(/^(\d{4})-(\d{2})$/);
  if (!m || +m[2] < 1 || +m[2] > 12) throw erro('invalid-argument', 'Informe o mês no formato AAAA-MM.');
  return { de: Date.UTC(+m[1], +m[2] - 1, 1, 3), ate: Date.UTC(+m[1], +m[2], 1, 3) - 1 };
}
async function indLojas(c: CtxEmpresa) {
  const m: Record<string, string> = {};
  (await indCol(c, 'lojas').get()).docs.forEach((d) => { m[d.id] = d.get('nome') || d.id; });
  return m;
}
/** Agrupa somando valor e quantidade, do maior para o menor. */
function indSomar<T>(itens: T[], chave: (x: T) => string, valor: (x: T) => number) {
  const m: Record<string, { nome: string; quantidade: number; valor: number }> = {};
  for (const x of itens) { const k = chave(x) || 'Não informado', o = (m[k] ??= { nome: k, quantidade: 0, valor: 0 }); o.quantidade++; o.valor += Number(valor(x)) || 0; }
  return Object.values(m).map((o) => ({ ...o, valor: indR2(o.valor) })).sort((a, b) => b.quantidade - a.quantidade || b.valor - a.valor);
}

// ---------------------------------------------------------------- lucro por loja

/**
 * Resultado de cada loja no período, com a mesma conta da Administração empresarial: faturamento líquido, custo das
 * mercadorias, margem, despesas lançadas na loja e taxas de cartão. Despesas sem loja (gerais) aparecem à parte e também
 * rateadas pelo faturamento líquido de cada loja, para mostrar o lucro depois do rateio.
 */
export async function indRentabilidade(c: CtxEmpresa, de: number, ate: number) {
  const nomes = await indLojas(c);
  const vendas = (await indCol(c, 'vendas').where('pagaEm', '>=', de).where('pagaEm', '<=', ate).get()).docs.map((d) => d.data() as any);
  const devVendas = (await indCol(c, 'vendas').where('status', 'in', ['DEVOLVIDA', 'DEVOLVIDA_PARCIAL']).where('atualizadoEm', '>=', de).get()).docs.map((d) => d.data() as any);
  const devol = devVendas.flatMap((v) => (v.devolucoes || []).filter((x: any) => x.em >= de && x.em <= ate).map((x: any) => ({ ...x, lojaId: v.lojaId, lojaNome: v.lojaNome })));
  const ids = [...new Set([...vendas.flatMap((v) => (v.itens || []).map((i: any) => i.itemId)), ...devol.flatMap((x: any) => (x.itens || []).map((i: any) => i.itemId))])].filter(Boolean);
  const custo: Record<string, number> = {};
  for (let i = 0; i < ids.length; i += 300) (await db.getAll(...ids.slice(i, i + 300).map((x) => indCol(c, 'custos').doc(x)))).forEach((s) => { if (s.exists) custo[s.id] = Number(s.get('custo')) || 0; });
  const pagos = (await indCol(c, 'titulos').where('pagoEm', '>=', de).where('pagoEm', '<=', ate).get()).docs.map((d) => d.data() as any)
    .filter((t) => t.tipo === 'PAGAR' && t.status === 'PAGO' && t.origem !== 'COMPRA');
  const taxas = (await indCol(c, 'titulos').where('competencia', '>=', de).where('competencia', '<=', ate).get()).docs.map((d) => d.data() as any)
    .filter((t) => t.tipo === 'RECEBER' && ['ADQUIRENTE', 'FINANCIAMENTO'].includes(t.origem));
  type Acc = { lojaId: string; nome: string; vendas: number; fat: number; dev: number; cmv: number; desp: number; taxas: number; semCusto: number };
  const acc: Record<string, Acc> = {};
  const de1 = (lojaId: string, nome?: string) => (acc[lojaId] ??= { lojaId, nome: nomes[lojaId] || nome || lojaId, vendas: 0, fat: 0, dev: 0, cmv: 0, desp: 0, taxas: 0, semCusto: 0 });
  Object.keys(nomes).forEach((l) => de1(l));
  for (const v of vendas) {
    const a = de1(v.lojaId || 'SEM_LOJA', v.lojaNome); a.vendas++; a.fat += Number(v.total) || 0;
    for (const i of v.itens || []) { if (custo[i.itemId] === undefined) a.semCusto++; a.cmv += (custo[i.itemId] || 0) * (Number(i.qtd) || 1); }
  }
  for (const x of devol) {
    const a = de1(x.lojaId || 'SEM_LOJA', x.lojaNome); a.dev += Number(x.valor) || 0;
    for (const i of x.itens || []) if (!i.defeituoso) a.cmv -= (custo[i.itemId] || 0) * (Number(i.qtd) || 1);
  }
  let gerais = 0;
  for (const t of pagos) { const v = Number(t.valorPago || t.valor) || 0; if (t.lojaId) de1(t.lojaId).desp += v; else gerais += v; }
  for (const t of taxas) if (t.lojaId) de1(t.lojaId).taxas += Number(t.taxa) || 0; else gerais += Number(t.taxa) || 0;
  const linhas = Object.values(acc).map((a) => ({ a, r: resultado({ faturamento: indR2(a.fat), devolucoes: indR2(a.dev), cmv: indR2(a.cmv), despesas: indR2(a.desp), taxasCartao: indR2(a.taxas) }) }));
  const baseRateio = linhas.reduce((s, x) => s + Math.max(0, x.r.faturamentoLiquido), 0);
  const lojas = linhas.map(({ a, r }) => {
    const rateio = baseRateio ? indR2((gerais * Math.max(0, r.faturamentoLiquido)) / baseRateio) : 0, depois = indR2(r.lucroEstimado - rateio);
    return { lojaId: a.lojaId, nome: a.nome, vendas: a.vendas, ...r, despesasGeraisRateadas: rateio, lucroAposRateio: depois, lucroAposRateioPct: r.faturamentoLiquido ? indR2((depois / r.faturamentoLiquido) * 100) : 0, itensSemCusto: a.semCusto };
  }).filter((x) => x.vendas || x.faturamentoBruto || x.despesas || x.devolucoes).sort((x, y) => y.lucroAposRateio - x.lucroAposRateio);
  const soma = (k: string) => indR2(lojas.reduce((s, x: any) => s + (Number(x[k]) || 0), 0));
  const total = resultado({ faturamento: soma('faturamentoBruto'), devolucoes: soma('devolucoes'), cmv: soma('cmv'), despesas: indR2(soma('despesas') + gerais), taxasCartao: soma('taxasCartao') });
  return { periodo: { de, ate }, lojas, despesasGerais: indR2(gerais), total, itensSemCusto: lojas.reduce((s, x) => s + x.itensSemCusto, 0),
    observacao: 'Lucro estimado: faturamento líquido menos custo das mercadorias, despesas pagas e taxas de cartão. Não inclui impostos sobre a venda nem a contabilidade oficial.' };
}

export const rentabilidadeLojas = chamada('rentabilidadeLojas', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'administracao.ver');
  const p = indPeriodo(req.data);
  return indRentabilidade(c, p.de, p.ate);
});

// ---------------------------------------------------------------- inadimplência

const IND_ORIGEM: Record<string, string> = { ADQUIRENTE: 'Cartão (adquirente)', FINANCIAMENTO: 'Financiamento (parceiro)', MANUAL: 'Lançado no financeiro', BANCO: 'Banco' };
const IND_FAIXAS: [string, number, number][] = [['1 a 30 dias', 1, 30], ['31 a 60 dias', 31, 60], ['61 a 90 dias', 61, 90], ['Mais de 90 dias', 91, Infinity]];

/** Contas a receber vencidas e não recebidas, por tempo de atraso, origem e loja. */
export const inadimplencia = chamada('inadimplencia', async (req) => {
  const c = await exigirEmpresa(req), lojaId = req.data?.lojaId ? String(req.data.lojaId) : null;
  exigirPermissao(c, 'financeiro.ver');
  if (lojaId) exigirLoja(c, lojaId);
  const hoje = agora(), nomes = await indLojas(c);
  const abertos = (await indCol(c, 'titulos').where('tipo', '==', 'RECEBER').where('status', '==', 'ABERTO').get()).docs.map((d) => ({ id: d.id, ...(d.data() as any) }))
    .filter((t) => (!lojaId || t.lojaId === lojaId) && (c.escopo === 'todas' || !t.lojaId || c.lojas.includes(t.lojaId)));
  const atraso = (t: any) => Math.floor((hoje - Number(t.vencimento)) / indDIA);
  const vencidos = abertos.filter((t) => Number(t.vencimento) && atraso(t) >= 1);
  const totalAberto = indR2(abertos.reduce((s, t) => s + (Number(t.valor) || 0), 0)), totalVencido = indR2(vencidos.reduce((s, t) => s + (Number(t.valor) || 0), 0));
  const aVencer30 = indR2(abertos.filter((t) => Number(t.vencimento) >= hoje && Number(t.vencimento) <= hoje + 30 * indDIA).reduce((s, t) => s + (Number(t.valor) || 0), 0));
  const faixas = IND_FAIXAS.map(([nome, a, b]) => { const xs = vencidos.filter((t) => atraso(t) >= a && atraso(t) <= b); return { faixa: nome, quantidade: xs.length, valor: indR2(xs.reduce((s, t) => s + (Number(t.valor) || 0), 0)) }; });
  return {
    resumo: { totalAberto, totalVencido, pctVencido: indPct(totalVencido, totalAberto), quantidadeVencidos: vencidos.length, aVencer30, maiorAtrasoDias: vencidos.reduce((m, t) => Math.max(m, atraso(t)), 0) },
    faixas,
    porOrigem: indSomar(vencidos, (t: any) => IND_ORIGEM[t.origem] || t.origem || 'Outro', (t: any) => t.valor),
    porLoja: indSomar(vencidos, (t: any) => (t.lojaId ? nomes[t.lojaId] || t.lojaId : 'Geral (sem loja)'), (t: any) => t.valor),
    itens: vencidos.sort((a, b) => atraso(b) - atraso(a) || b.valor - a.valor).slice(0, 200).map((t) => ({
      id: t.id, descricao: t.descricao || '', origem: IND_ORIGEM[t.origem] || t.origem || 'Outro', lojaNome: t.lojaId ? nomes[t.lojaId] || t.lojaId : 'Geral', valor: indR2(t.valor), vencimento: t.vencimento, atrasoDias: atraso(t), protocolo: t.protocolo || null,
    })),
    observacao: 'Considera contas a receber em aberto com vencimento passado: repasses de cartão e de financiamento que não caíram e valores lançados no financeiro. Dê baixa no Financeiro quando o dinheiro entrar.',
  };
});

// ---------------------------------------------------------------- cancelamentos

const IND_PERDA: Record<string, string> = { PRECO: 'Preço', SEM_ESTOQUE: 'Sem o produto', CREDITO_NEGADO: 'Crédito negado', DESISTENCIA: 'Desistência', CONCORRENCIA: 'Concorrência', PAGAMENTO_NAO_CONFIRMADO: 'Pagamento não confirmado', OUTRO: 'Outro' };
/** Quem cancelou: o sistema (ordem sem pagamento), a loja, ou a plataforma a pedido da empresa (SOLUTION ou cancelamento administrativo). */
export function indTipoCancelamento(v: any) {
  if (v.cancelamentoAdministrativo || v.canceladaPeloSolution) return 'PLATAFORMA';
  if (v.canceladoUid === 'sistema' || /autom[aá]tico/i.test(String(v.canceladoPor || ''))) return 'AUTOMATICO';
  return 'LOJA';
}

export const relatorioCancelamentos = chamada('relatorioCancelamentos', async (req) => {
  const c = await exigirEmpresa(req), lojaId = req.data?.lojaId ? String(req.data.lojaId) : null;
  exigirPermissao(c, 'vendas.relatorios');
  if (lojaId) exigirLoja(c, lojaId);
  const p = indPeriodo(req.data), nomes = await indLojas(c);
  const noAlcance = (v: any) => (!lojaId || v.lojaId === lojaId) && (c.escopo === 'todas' || (c.escopo === 'lojas' ? c.lojas.includes(v.lojaId) : v.vendedorUid === c.uid));
  const loja = (v: any) => nomes[v.lojaId] || v.lojaNome || 'Sem loja';
  const canc = (await indCol(c, 'vendas').where('canceladoEm', '>=', p.de).where('canceladoEm', '<=', p.ate).get()).docs.map((d) => d.data() as any).filter((v) => v.status === 'CANCELADA' && noAlcance(v));
  const devVendas = (await indCol(c, 'vendas').where('status', 'in', ['DEVOLVIDA', 'DEVOLVIDA_PARCIAL']).where('atualizadoEm', '>=', p.de).get()).docs.map((d) => d.data() as any).filter(noAlcance);
  const devs = devVendas.flatMap((v) => (v.devolucoes || []).filter((x: any) => x.em >= p.de && x.em <= p.ate).map((x: any) => ({ ...x, protocolo: v.protocolo, lojaNome: loja(v), pelaPlataforma: Boolean(v.canceladaPeloSolution) })));
  const perdidas = (await indCol(c, 'vendas').where('perdidaEm', '>=', p.de).where('perdidaEm', '<=', p.ate).get()).docs.map((d) => d.data() as any).filter((v) => v.status === 'PERDIDA' && noAlcance(v));
  const criadas = (await indCol(c, 'vendas').where('criadoEm', '>=', p.de).where('criadoEm', '<=', p.ate).get()).docs.map((d) => d.data() as any).filter(noAlcance).length;
  const tipos = canc.map((v) => ({ v, tipo: indTipoCancelamento(v) })), daLoja = tipos.filter((x) => x.tipo === 'LOJA').map((x) => x.v);
  const porOperador = indSomar(daLoja, (v: any) => v.canceladoPor || 'Não informado', (v: any) => v.total);
  const media = porOperador.length ? porOperador.reduce((s, x) => s + x.quantidade, 0) / porOperador.length : 0;
  const eventos = [
    ...tipos.map(({ v, tipo }) => ({ tipo: 'CANCELAMENTO', quem: tipo === 'AUTOMATICO' ? 'Automático (sem pagamento)' : tipo === 'PLATAFORMA' ? 'DATACON a pedido da empresa' : v.canceladoPor || '', protocolo: v.protocolo, lojaNome: loja(v), valor: indR2(v.total), motivo: v.motivoCancelamento || '', em: v.canceladoEm, estorno: v.estornoCancelamento ? indR2(v.estornoCancelamento.valor) : 0 })),
    ...devs.map((x: any) => ({ tipo: x.tipo === 'TROCA' ? 'TROCA' : 'DEVOLUCAO', quem: x.pelaPlataforma ? 'DATACON a pedido da empresa' : x.por || '', protocolo: x.protocolo, lojaNome: x.lojaNome, valor: indR2(x.valor), motivo: x.motivo || '', em: x.em, estorno: x.estorno ? indR2(x.estorno.valor) : 0 })),
    ...perdidas.map((v) => ({ tipo: 'PERDA', quem: v.vendedorNome || '', protocolo: v.protocolo, lojaNome: loja(v), valor: indR2(v.total), motivo: v.motivoPerdaTexto || IND_PERDA[v.motivoPerda] || 'Outro', em: v.perdidaEm, estorno: 0 })),
  ].sort((a, b) => b.em - a.em);
  const soma = (xs: any[], k = 'total') => indR2(xs.reduce((s, x) => s + (Number(x[k]) || 0), 0));
  const devolucoes = devs.filter((x: any) => x.tipo !== 'TROCA'), trocas = devs.filter((x: any) => x.tipo === 'TROCA');
  return {
    periodo: p,
    resumo: {
      cancelamentos: canc.length, valorCancelado: soma(canc), automaticos: tipos.filter((x) => x.tipo === 'AUTOMATICO').length, pelaLoja: daLoja.length, pelaPlataforma: tipos.filter((x) => x.tipo === 'PLATAFORMA').length,
      comEstorno: canc.filter((v) => v.estornoCancelamento).length, valorEstornado: indR2(canc.reduce((s, v) => s + (Number(v.estornoCancelamento?.valor) || 0), 0)),
      devolucoes: devolucoes.length, valorDevolvido: soma(devolucoes, 'valor'), trocas: trocas.length, perdas: perdidas.length, valorPerdido: soma(perdidas),
      ordensCriadas: criadas, taxaCancelamentoPct: indPct(daLoja.length + tipos.filter((x) => x.tipo === 'PLATAFORMA').length, criadas),
    },
    porMotivo: indSomar(daLoja, (v: any) => String(v.motivoCancelamento || 'Não informado').slice(0, 80), (v: any) => v.total).slice(0, 20),
    porOperador,
    porLoja: indSomar([...canc, ...devs.map((x: any) => ({ lojaId: null, lojaNome: x.lojaNome, total: x.valor }))], (v: any) => (v.lojaId ? loja(v) : v.lojaNome), (v: any) => v.total),
    perdasPorMotivo: indSomar(perdidas, (v: any) => v.motivoPerdaTexto || IND_PERDA[v.motivoPerda] || 'Outro', (v: any) => v.total),
    atencao: porOperador.filter((x) => x.quantidade >= 5 && porOperador.length > 1 && x.quantidade >= 2 * media).map((x) => ({ nome: x.nome, quantidade: x.quantidade, mediaDosOutros: indR2(media) })),
    eventos: eventos.slice(0, 300),
  };
});

// ---------------------------------------------------------------- estoque mínimo por modelo

const indNorm = (s: unknown) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** Chave do modelo: marca|modelo|capacidade (capacidade vazia vale para todas). */
export function indChaveModelo(marca: unknown, modelo: unknown, capacidade?: unknown) { return [indNorm(marca), indNorm(modelo), indNorm(capacidade) || '*'].join('|'); }
function indCasa(chave: string, ap: any) {
  const [m, mo, cap] = chave.split('|');
  return indNorm(ap.marca) === m && indNorm(ap.modelo) === mo && (cap === '*' || indNorm(ap.capacidade) === cap);
}
const indIdRegra = (lojaId: string | null, chave: string) => `${lojaId || 'TODAS'}_${chave.replace(/\*/g, 'todas').replace(/[^a-z0-9|]+/g, '-').replace(/\|/g, '_')}`.slice(0, 400);

/**
 * Situação do estoque de cada regra de mínimo, por loja: disponíveis, reservados, vendidos nos últimos 30 dias e quantos
 * dias o estoque dura no ritmo atual. Também sugere mínimo para os modelos que vendem e ainda não têm regra.
 * Regra sem loja vale para cada loja da empresa.
 */
export async function indSituacaoEstoque(tRef: FirebaseFirestore.DocumentReference, lojasPermitidas: string[] | null, ms: number = agora()) {
  const nomes: Record<string, string> = {};
  (await tRef.collection('lojas').get()).docs.forEach((d) => { if (d.get('ativa') !== false) nomes[d.id] = d.get('nome') || d.id; });
  const lojas = Object.keys(nomes).filter((l) => !lojasPermitidas || lojasPermitidas.includes(l));
  const regras = (await tRef.collection('estoqueMinimoModelos').where('ativo', '==', true).get()).docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
  const disp = (await tRef.collection('aparelhos').where('status', '==', 'DISPONIVEL').get()).docs.map((d) => d.data() as any);
  const resv = (await tRef.collection('aparelhos').where('status', '==', 'RESERVADO').get()).docs.map((d) => d.data() as any);
  const vend = (await tRef.collection('aparelhos').where('venda.em', '>=', ms - 30 * indDIA).get()).docs.map((d) => d.data() as any);
  const conta = (xs: any[], chave: string, lojaId: string) => xs.filter((a) => a.lojaId === lojaId && indCasa(chave, a)).length;
  const cobertura = (q: number, v30: number) => (v30 > 0 ? Math.floor(q / (v30 / 30)) : null);
  const linhas: any[] = [];
  for (const r of regras) for (const l of r.lojaId ? (lojas.includes(r.lojaId) ? [r.lojaId] : []) : lojas) {
    const disponivel = conta(disp, r.chave, l), v30 = conta(vend, r.chave, l);
    linhas.push({ regraId: r.id, marca: r.marca, modelo: r.modelo, capacidade: r.capacidade || '', lojaId: l, lojaNome: nomes[l], minimo: r.minimo, todasAsLojas: !r.lojaId,
      disponivel, reservado: conta(resv, r.chave, l), vendidos30: v30, coberturaDias: cobertura(disponivel, v30),
      situacao: disponivel === 0 ? 'ZERADO' : disponivel < r.minimo ? 'ABAIXO' : 'OK', faltam: Math.max(0, r.minimo - disponivel), avisado: Boolean(r.avisos?.[l]) });
  }
  const ordem: Record<string, number> = { ZERADO: 0, ABAIXO: 1, OK: 2 };
  linhas.sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || (a.coberturaDias ?? 1e9) - (b.coberturaDias ?? 1e9));
  // sugestões: modelos com 2 ou mais vendas em 30 dias numa loja e sem regra para ela; mínimo sugerido = uma semana de venda
  const grupos: Record<string, any> = {};
  for (const a of vend) {
    if (!lojas.includes(a.lojaId)) continue;
    const chave = indChaveModelo(a.marca, a.modelo, a.capacidade), k = a.lojaId + '#' + chave;
    (grupos[k] ??= { chave, marca: a.marca, modelo: a.modelo, capacidade: a.capacidade || '', lojaId: a.lojaId, lojaNome: nomes[a.lojaId], vendidos30: 0 }).vendidos30++;
  }
  const temRegra = (g: any) => regras.some((r) => (!r.lojaId || r.lojaId === g.lojaId) && indCasa(r.chave, g));
  const sugestoes = Object.values(grupos).filter((g: any) => g.vendidos30 >= 2 && !temRegra(g)).map((g: any) => {
    const disponivel = conta(disp, g.chave, g.lojaId);
    return { ...g, disponivel, coberturaDias: cobertura(disponivel, g.vendidos30), minimoSugerido: Math.max(1, Math.ceil((g.vendidos30 * 7) / 30)) };
  }).sort((a: any, b: any) => b.vendidos30 - a.vendidos30).slice(0, 30);
  return { linhas, sugestoes, regras: regras.length };
}

export const estoqueMinimoModelos = chamada('estoqueMinimoModelos', async (req) => {
  const c = await exigirEmpresa(req), lojaId = req.data?.lojaId ? String(req.data.lojaId) : null;
  exigirPermissao(c, 'estoque.ver');
  if (!pode(c.papel as any, 'relatorios.ver', c.overrides) && !pode(c.papel as any, 'estoque.alterar', c.overrides)) throw erro('permission-denied', 'Seu perfil não tem permissão para ver os mínimos de estoque.');
  if (lojaId) exigirLoja(c, lojaId);
  const r = await indSituacaoEstoque(c.tenantRef, lojaId ? [lojaId] : c.escopo === 'todas' ? null : c.lojas);
  return { ...r, podeAlterar: pode(c.papel as any, 'estoque.alterar', c.overrides) };
});

export const salvarEstoqueMinimoModelo = chamada('salvarEstoqueMinimoModelo', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'estoque.alterar');
  const marca = texto(d.marca, 40), modelo = texto(d.modelo, 80), capacidade = texto(d.capacidade, 20), lojaId = d.lojaId ? String(d.lojaId) : null;
  const minimo = Math.floor(Number(d.minimo));
  if (!marca || !modelo) throw erro('invalid-argument', 'Informe a marca e o modelo.');
  if (!(minimo >= 1 && minimo <= 999)) throw erro('invalid-argument', 'O mínimo vai de 1 a 999 aparelhos.');
  if (lojaId) exigirLoja(c, lojaId); else if (c.escopo !== 'todas') throw erro('permission-denied', 'Só quem vê todas as lojas cria mínimo para todas elas. Escolha a sua loja.');
  const chave = indChaveModelo(marca, modelo, capacidade), ref = indCol(c, 'estoqueMinimoModelos').doc(indIdRegra(lojaId, chave));
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(ref), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(ref, { marca, modelo, capacidade, chave, lojaId, minimo, ativo: true, avisos: {}, atualizadoEm: agora(), atualizadoPor: c.nome, ...(ant.exists ? {} : { criadoEm: agora(), criadoPor: c.nome }) }, { merge: true });
    a.registrar({ operacao: 'Estoque mínimo por modelo definido', uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: ref.id, antes: ant.exists ? { minimo: ant.get('minimo'), ativo: ant.get('ativo') } : null, depois: { marca, modelo, capacidade, lojaId, minimo } });
    a.fechar();
  });
  return { id: ref.id };
});

export const removerEstoqueMinimoModelo = chamada('removerEstoqueMinimoModelo', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'estoque.alterar');
  const ref = indCol(c, 'estoqueMinimoModelos').doc(String(req.data?.id || ''));
  await db.runTransaction(async (tx) => {
    const r = await tx.get(ref);
    if (!r.exists || r.get('ativo') !== true) throw erro('not-found', 'Regra de mínimo não encontrada.');
    if (r.get('lojaId')) exigirLoja(c, r.get('lojaId')); else if (c.escopo !== 'todas') throw erro('permission-denied', 'Esta regra vale para todas as lojas: só quem vê todas pode tirar.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { ativo: false, desativadoEm: agora(), desativadoPor: c.nome });
    a.registrar({ operacao: 'Estoque mínimo por modelo retirado', uid: c.uid, nome: c.nome, papel: c.papel, loja: r.get('lojaId'), alvo: ref.id, antes: { marca: r.get('marca'), modelo: r.get('modelo'), minimo: r.get('minimo') } });
    a.fechar();
  });
  return { ok: true };
});

/** Avisa a loja quando um modelo fica abaixo do mínimo (uma vez, até voltar ao normal). */
export async function indEstoqueDiarioEmpresa(t: FirebaseFirestore.DocumentSnapshot, ms: number = agora()) {
  const r = await indSituacaoEstoque(t.ref, null, ms);
  if (!r.regras) return { avisos: 0 };
  const lote = db.batch(); let n = 0, avisos = 0;
  for (const l of r.linhas) {
    const abaixo = l.situacao !== 'OK', ref = t.ref.collection('estoqueMinimoModelos').doc(l.regraId);
    if (abaixo && !l.avisado) {
      const nome = `${l.marca} ${l.modelo}${l.capacidade ? ' ' + l.capacidade : ''}`;
      lote.create(t.ref.collection('notificacoes').doc(), { para: 'LOJA', lojaId: l.lojaId, tipo: 'ESTOQUE_MINIMO_MODELO', texto: `${nome}: ${l.disponivel === 0 ? 'nenhum aparelho disponível' : `${l.disponivel} disponível(is)`} na ${l.lojaNome}. O mínimo é ${l.minimo}.`, ref: l.regraId, lida: false, em: ms });
      lote.update(ref, { ['avisos.' + l.lojaId]: true }); n++; avisos++;
    } else if (!abaixo && l.avisado) { lote.update(ref, { ['avisos.' + l.lojaId]: false }); n++; }
  }
  if (n) await lote.commit();
  return { avisos };
}

export const estoqueMinimoDiario = onSchedule({ schedule: '10 8 * * *', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  const ts = await db.collection('tenants').where('situacao', '==', 'ATIVA').get();
  for (const t of ts.docs) { try { await indEstoqueDiarioEmpresa(t); } catch (e) { console.error('estoqueMinimoDiario', t.id, (e as Error)?.message); } }
});

// ---------------------------------------------------------------- XML fiscal guardado no DATACON

/** Só baixa XML dos endereços do provedor fiscal (Focus NFe). */
const IND_FOCUS = ['https://homologacao.focusnfe.com.br/', 'https://api.focusnfe.com.br/'];
async function indSha256(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const indTemXml = (v: any) => ['AUTORIZADA', 'CANCELADA'].includes(v?.notaFiscal?.status) && Boolean(v?.notaFiscal?.xmlUrl);

/**
 * Copia o XML da NFC-e autorizada do provedor para tenants/{tid}/xmlFiscais/{vendaId}, com a soma SHA-256 para provar que
 * não mudou. Guarda legal de 5 anos dentro do DATACON, sem depender só do provedor. Nunca apaga nem regrava um XML guardado.
 */
export async function indGuardarXml(tRef: FirebaseFirestore.DocumentReference, vendaId: string, v: any, token: string | null, ms: number = agora()) {
  const nf = v?.notaFiscal;
  if (!indTemXml(v)) return { situacao: 'SEM_XML' };
  const url = String(nf.xmlUrl);
  if (!IND_FOCUS.some((b) => url.startsWith(b))) return { situacao: 'ERRO', mensagem: 'O endereço do XML não é do provedor fiscal.' };
  const ref = tRef.collection('xmlFiscais').doc(vendaId);
  if ((await ref.get()).exists) return { situacao: 'JA_GUARDADO' };
  let xml = '';
  try {
    const r = await fetch(url, { headers: token ? { Authorization: 'Basic ' + Buffer.from(token + ':').toString('base64') } : {}, signal: AbortSignal.timeout(20000) });
    if (!r.ok) return { situacao: 'ERRO', mensagem: `O provedor respondeu ${r.status} ao pedir o XML.` };
    xml = await r.text();
  } catch { return { situacao: 'ERRO', mensagem: 'O provedor fiscal não respondeu. Tento de novo na próxima rodada.' }; }
  if (!xml.trim().startsWith('<') || xml.length > 800000) return { situacao: 'ERRO', mensagem: 'O arquivo recebido não é um XML de nota válido.' };
  if (nf.chave && !xml.includes(String(nf.chave))) return { situacao: 'ERRO', mensagem: 'O XML recebido não confere com a chave da nota.' };
  await ref.set({ vendaId, protocolo: v.protocolo || null, lojaId: v.lojaId || null, lojaNome: v.lojaNome || null, chave: nf.chave || null, numero: nf.numero || null, serie: nf.serie || null, ambiente: nf.ambiente || null,
    situacaoNota: nf.status, mes: indMes(Number(v.pagaEm) || ms), pagaEm: v.pagaEm || null, xml, tamanho: xml.length, sha256: await indSha256(xml), origem: url.split('?')[0], guardadoEm: ms });
  return { situacao: 'GUARDADO' };
}
async function indTokenFiscal(tRef: FirebaseFirestore.DocumentReference, tid: string) {
  const m = await tRef.collection('meta').doc('fiscal').get();
  if (!m.exists || !m.get('token')) return null;
  try { return decifrar<string>(await chaveDaEmpresa(tid), m.get('token')); } catch { return null; }
}

/** Rodada da guarda: vendas pagas nos últimos 15 dias com nota autorizada e XML ainda não guardado (até 100 por empresa). */
export async function indXmlRodadaEmpresa(t: FirebaseFirestore.DocumentSnapshot, ms: number = agora()) {
  if (t.get('config')?.fiscal?.habilitado !== true) return { guardados: 0, erros: 0 };
  const vs = (await t.ref.collection('vendas').where('pagaEm', '>=', ms - 15 * indDIA).get()).docs.filter((d) => indTemXml(d.data()));
  if (!vs.length) return { guardados: 0, erros: 0 };
  const ja = await db.getAll(...vs.map((d) => t.ref.collection('xmlFiscais').doc(d.id)));
  const falta = vs.filter((_, i) => !ja[i].exists).slice(0, 100);
  if (!falta.length) return { guardados: 0, erros: 0 };
  const token = await indTokenFiscal(t.ref, t.id); let guardados = 0; const erros: string[] = [];
  for (const d of falta) { const r: any = await indGuardarXml(t.ref, d.id, d.data(), token, ms); if (r.situacao === 'GUARDADO') guardados++; else if (r.situacao === 'ERRO') erros.push(`${d.get('protocolo') || d.id}: ${r.mensagem}`); }
  await t.ref.collection('meta').doc('xmlFiscal').set({ ultimaRodada: ms, guardados, erros: erros.slice(0, 10) }, { merge: true });
  return { guardados, erros: erros.length };
}

export const guardarXmlFiscalRotina = onSchedule({ schedule: '25 * * * *', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  const ts = await db.collection('tenants').where('situacao', '==', 'ATIVA').get();
  for (const t of ts.docs) { try { await indXmlRodadaEmpresa(t); } catch (e) { console.error('guardarXmlFiscalRotina', t.id, (e as Error)?.message); } }
});

export const guardarXmlFiscalAgora = chamada('guardarXmlFiscalAgora', async (req) => {
  const c = await exigirEmpresa(req), vendaId = String(req.data?.vendaId || '');
  exigirPermissao(c, 'vendas.ver');
  const v = (await indCol(c, 'vendas').doc(vendaId).get()).data();
  if (!v) throw erro('not-found', 'Venda não encontrada.');
  exigirLoja(c, v.lojaId);
  const r: any = await indGuardarXml(c.tenantRef, vendaId, v, await indTokenFiscal(c.tenantRef, c.tid));
  if (r.situacao === 'SEM_XML') throw erro('failed-precondition', 'Esta venda não tem NFC-e autorizada com XML no provedor.');
  if (r.situacao === 'ERRO') throw erro('failed-precondition', r.mensagem);
  return r;
});

/** XML de uma nota, para baixar. Cada download fica na auditoria (o XML pode trazer o CPF do consumidor). */
export const baixarXmlFiscal = chamada('baixarXmlFiscal', async (req) => {
  const c = await exigirEmpresa(req), vendaId = String(req.data?.vendaId || '');
  exigirPermissao(c, 'vendas.ver');
  const x = (await indCol(c, 'xmlFiscais').doc(vendaId).get()).data();
  if (!x) throw erro('not-found', 'O XML desta nota ainda não foi guardado no DATACON.');
  if (x.lojaId) exigirLoja(c, x.lojaId);
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    a.registrar({ operacao: 'XML de NFC-e baixado', uid: c.uid, nome: c.nome, papel: c.papel, loja: x.lojaId, alvo: x.protocolo, protocolo: x.protocolo, depois: { chave: x.chave } });
    a.fechar();
  });
  return { nome: `${x.chave || x.protocolo || vendaId}-nfce.xml`, xml: x.xml, sha256: x.sha256 };
});

/** Notas do mês: guardadas e pendentes de guarda. Com incluirXml, devolve os arquivos em páginas de 100 (para o contador). */
export const xmlFiscaisMes = chamada('xmlFiscaisMes', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'vendas.relatorios');
  const mes = String(d.mes || indMes(agora())), f = indFaixaMes(mes), incluirXml = d.incluirXml === true, pagina = Math.max(0, Math.floor(Number(d.pagina) || 0));
  const alcance = (lojaId: string | null) => c.escopo === 'todas' || (lojaId ? c.lojas.includes(lojaId) : false);
  const guardados = (await indCol(c, 'xmlFiscais').where('mes', '==', mes).get()).docs.map((s) => ({ id: s.id, ...(s.data() as any) })).filter((x) => alcance(x.lojaId))
    .sort((a, b) => (Number(a.numero) || 0) - (Number(b.numero) || 0));
  const comNota = (await indCol(c, 'vendas').where('pagaEm', '>=', f.de).where('pagaEm', '<=', f.ate).get()).docs.filter((s) => indTemXml(s.data()) && alcance(s.get('lojaId')));
  const ids = new Set(guardados.map((x) => x.id)), pendentes = comNota.filter((s) => !ids.has(s.id));
  const fatia = guardados.slice(pagina * 100, pagina * 100 + 100);
  if (incluirXml && fatia.length) await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    a.registrar({ operacao: 'XMLs de NFC-e baixados (mês)', uid: c.uid, nome: c.nome, papel: c.papel, alvo: mes, depois: { mes, pagina, quantidade: fatia.length } });
    a.fechar();
  });
  const st = (await indCol(c, 'meta').doc('xmlFiscal').get()).data() || {};
  return {
    mes, total: guardados.length, pagina, temMais: guardados.length > pagina * 100 + 100,
    itens: fatia.map((x) => ({ vendaId: x.id, protocolo: x.protocolo, lojaNome: x.lojaNome, chave: x.chave, numero: x.numero, serie: x.serie, ambiente: x.ambiente, situacaoNota: x.situacaoNota, tamanho: x.tamanho, sha256: x.sha256, guardadoEm: x.guardadoEm, ...(incluirXml ? { xml: x.xml } : {}) })),
    pendentes: pendentes.length, pendentesLista: pendentes.slice(0, 20).map((s) => ({ vendaId: s.id, protocolo: s.get('protocolo'), numero: s.get('notaFiscal')?.numero || null })),
    ultimaRodada: st.ultimaRodada || null, errosRecentes: Array.isArray(st.erros) ? st.erros : [],
  };
});
