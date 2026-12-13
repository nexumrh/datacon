/**
 * Regras puras de comissões, metas, campanhas e ranking (documento master, itens 32 a 34).
 * Só contam vendas válidas: pagas (ou devolvidas em parte, descontando o que voltou). Cancelada, perdida,
 * devolvida e orçamento não geram comissão nem contam para meta, campanha ou ranking.
 */
import { r2 } from './vendas';

export type Categoria = 'APARELHO' | 'CAPA' | 'PELICULA' | 'ACESSORIO';
export const CATEGORIAS: Record<Categoria, string> = { APARELHO: 'Aparelhos', CAPA: 'Capas', PELICULA: 'Películas', ACESSORIO: 'Acessórios' };

/** Categoria do item vendido: aparelho pelo tipo; capa, película e acessório pelo prefixo do código (CAP, PEL, ACE). */
export function categoriaItem(i: { itemTipo: string; codigo?: string; categoria?: string }): Categoria {
  if (i.itemTipo === 'APARELHO') return 'APARELHO';
  if (i.categoria && i.categoria in CATEGORIAS) return i.categoria as Categoria;
  const p = String(i.codigo || '').slice(0, 3).toUpperCase();
  return p === 'CAP' ? 'CAPA' : p === 'PEL' ? 'PELICULA' : 'ACESSORIO';
}

export const VALIDAS = ['PAGA', 'DEVOLVIDA_PARCIAL'];
export const ABERTAS = ['AGUARDANDO_PAGAMENTO', 'DESCONTO_PENDENTE', 'RESERVA_VENCIDA'];

export interface ItemBase { itemId: string; codigo: string; descricao: string; categoria: Categoria; marca: string; qtd: number; valor: number }

/**
 * Itens que contam, com o valor líquido: desconto do item, rateio do desconto geral e fora o que foi devolvido.
 * Venda aberta conta pelo valor previsto (comissão "prevista"); venda inválida não conta.
 */
export function itensValidos(v: any): ItemBase[] {
  if (![...VALIDAS, ...ABERTAS].includes(v.status)) return [];
  const somaItens = (v.itens || []).reduce((s: number, i: any) => s + (Number(i.total) || 0), 0);
  const fator = somaItens > 0 ? (Number(v.total) || 0) / somaItens : 0;
  const dev: Record<string, number> = {};
  for (const d of v.devolucoes || []) for (const i of d.itens || []) dev[i.itemId] = (dev[i.itemId] || 0) + (Number(i.qtd) || 0);
  const out: ItemBase[] = [];
  for (const i of v.itens || []) {
    const qtd = Math.max(0, (Number(i.qtd) || 0) - (dev[i.itemId] || 0));
    if (!qtd) continue;
    out.push({ itemId: i.itemId, codigo: i.codigo, descricao: i.descricao, categoria: categoriaItem(i), marca: String(i.marca || String(i.descricao || '').split(' ')[0] || '').toUpperCase(),
      qtd, valor: r2(((Number(i.total) || 0) / (Number(i.qtd) || 1)) * qtd * fator) });
  }
  return out;
}

export interface Regra {
  id: string; nome: string; ativo: boolean; beneficiario: 'VENDEDOR' | 'GERENTE';
  categoria: Categoria | 'TODAS'; calculo: 'PCT' | 'FIXO'; valor: number;
  lojaId?: string | null; uid?: string | null; marca?: string | null; de?: number | null; ate?: number | null;
}
export interface Campanha {
  id: string; nome: string; status: string; de: number; ate: number; lojaIds?: string[];
  comissaoExtra?: { beneficiario: 'VENDEDOR' | 'GERENTE'; categoria: Categoria | 'TODAS'; marca?: string | null; calculo: 'PCT' | 'FIXO'; valor: number } | null;
}

const vale = (r: { categoria: string; marca?: string | null }, it: ItemBase) =>
  (r.categoria === 'TODAS' || r.categoria === it.categoria) && (!r.marca || r.marca.toUpperCase() === it.marca);
const valorRegra = (r: { calculo: string; valor: number }, it: ItemBase) => r2(r.calculo === 'PCT' ? (it.valor * r.valor) / 100 : r.valor * it.qtd);

/**
 * Regra que vale para o item e a pessoa: a mais específica ganha (pessoa > loja > marca > categoria).
 * Assim a empresa define a regra geral e as exceções sem uma somar na outra.
 */
export function escolherRegra(regras: Regra[], it: ItemBase, ctx: { beneficiario: string; uid: string; lojaId: string; data: number }): Regra | null {
  let melhor: Regra | null = null, nota = -1;
  for (const r of regras) {
    if (!r.ativo || r.beneficiario !== ctx.beneficiario || !vale(r, it)) continue;
    if ((r.uid && r.uid !== ctx.uid) || (r.lojaId && r.lojaId !== ctx.lojaId)) continue;
    if ((r.de && ctx.data < r.de) || (r.ate && ctx.data > r.ate)) continue;
    const n = (r.uid ? 8 : 0) + (r.lojaId ? 4 : 0) + (r.marca ? 2 : 0) + (r.categoria !== 'TODAS' ? 1 : 0);
    if (n > nota) { melhor = r; nota = n; }
  }
  return melhor;
}

export interface LinhaComissao { itemId: string; descricao: string; categoria: Categoria; base: number; regra: string; valor: number }
export interface ComissaoCalc { uid: string; nome: string; papel: 'VENDEDOR' | 'GERENTE'; linhas: LinhaComissao[]; total: number }

/** Comissão de cada pessoa da venda: vendedor e gerente da loja, pela regra da empresa e pelas campanhas vigentes. */
export function calcularComissoes(v: any, regras: Regra[], campanhas: Campanha[]): ComissaoCalc[] {
  const itens = itensValidos(v), data = v.pagaEm || v.criadoEm || 0;
  const pessoas: { uid: string; nome: string; papel: 'VENDEDOR' | 'GERENTE' }[] = [];
  if (v.vendedorUid) pessoas.push({ uid: v.vendedorUid, nome: v.vendedorNome, papel: 'VENDEDOR' });
  if (v.gerenteUid) pessoas.push({ uid: v.gerenteUid, nome: v.gerenteNome, papel: 'GERENTE' });
  const camp = campanhas.filter((c) => c.status === 'ATIVA' && c.comissaoExtra && data >= c.de && data <= c.ate && (!c.lojaIds?.length || c.lojaIds.includes(v.lojaId)));
  const out: ComissaoCalc[] = [];
  for (const p of pessoas) {
    const linhas: LinhaComissao[] = [];
    for (const it of itens) {
      const r = escolherRegra(regras, it, { beneficiario: p.papel, uid: p.uid, lojaId: v.lojaId, data });
      if (r) { const valor = valorRegra(r, it); if (valor) linhas.push({ itemId: it.itemId, descricao: `${it.qtd}x ${it.descricao}`, categoria: it.categoria, base: it.valor, regra: r.nome, valor }); }
      for (const c of camp) {
        const x = c.comissaoExtra!;
        if (x.beneficiario !== p.papel || !vale(x, it)) continue;
        const valor = valorRegra(x, it); if (valor) linhas.push({ itemId: it.itemId, descricao: `${it.qtd}x ${it.descricao}`, categoria: it.categoria, base: it.valor, regra: `Campanha ${c.nome}`, valor });
      }
    }
    // o gerente que vende a própria venda recebe só como vendedor
    if (p.papel === 'GERENTE' && v.gerenteUid === v.vendedorUid) continue;
    if (linhas.length) out.push({ ...p, linhas, total: r2(linhas.reduce((s, l) => s + l.valor, 0)) });
  }
  return out;
}

/**
 * Situação calculada da comissão: prevista (venda aberta), pendente (paga, com recebíveis ainda em aberto),
 * confirmada (venda paga e tudo recebido). Aprovada e paga são decisões manuais e são preservadas.
 */
export function situacaoCalculada(v: any, recebiveisAbertos: number): 'PREVISTA' | 'PENDENTE' | 'CONFIRMADA' | null {
  if (ABERTAS.includes(v.status)) return 'PREVISTA';
  if (!VALIDAS.includes(v.status)) return null;
  return recebiveisAbertos > 0 ? 'PENDENTE' : 'CONFIRMADA';
}

/**
 * O que fazer com a comissão já gravada quando a venda muda.
 * - sem decisão manual: atualiza valor e situação (ou estorna, se a venda deixou de valer);
 * - aprovada e o valor mudou: volta para a situação calculada para nova aprovação;
 * - paga e o valor caiu (devolução, cancelamento): gera ajuste negativo a descontar no próximo pagamento.
 */
export function transicao(atual: { status: string; total: number; pagoTotal?: number } | null, calc: { status: string | null; total: number }):
  { acao: 'NADA' | 'GRAVAR' | 'ESTORNAR' | 'AJUSTE'; status?: string; ajuste?: number } {
  const total = calc.status ? calc.total : 0;
  if (!atual) return calc.status && total > 0 ? { acao: 'GRAVAR', status: calc.status } : { acao: 'NADA' };
  if (atual.status === 'PAGA') {
    const dif = r2(total - (atual.pagoTotal ?? atual.total));
    return dif < -0.009 ? { acao: 'AJUSTE', ajuste: dif } : { acao: 'NADA' };
  }
  if (!calc.status || total <= 0) return atual.status === 'ESTORNADA' ? { acao: 'NADA' } : { acao: 'ESTORNAR' };
  if (atual.status === 'APROVADA' && Math.abs(atual.total - total) < 0.01 && calc.status === 'CONFIRMADA') return { acao: 'NADA' };
  if (atual.status === calc.status && Math.abs(atual.total - total) < 0.01) return { acao: 'NADA' };
  return { acao: 'GRAVAR', status: calc.status };
}

// ------------------------------------------------------------------ metas

export const INDICADORES: Record<string, { nome: string; tipo: 'qtd' | 'rs' }> = {
  faturamento: { nome: 'Faturamento total', tipo: 'rs' },
  aparelhos: { nome: 'Aparelhos (quantidade)', tipo: 'qtd' },
  aparelhosValor: { nome: 'Aparelhos (R$)', tipo: 'rs' },
  capas: { nome: 'Capas', tipo: 'qtd' },
  peliculas: { nome: 'Películas', tipo: 'qtd' },
  acessorios: { nome: 'Acessórios (quantidade)', tipo: 'qtd' },
  acessoriosValor: { nome: 'Capas, películas e acessórios (R$)', tipo: 'rs' },
};
/** outrosAcessoriosValor: acessórios que não são capa nem película (para o "Acessórios R$" do Minhas Metas). */
export type Indicadores = Record<keyof typeof INDICADORES | 'outrosAcessoriosValor', number>;
export const zerados = (): Indicadores => ({ faturamento: 0, aparelhos: 0, aparelhosValor: 0, capas: 0, peliculas: 0, acessorios: 0, acessoriosValor: 0, outrosAcessoriosValor: 0 });

/** Soma os indicadores de uma venda válida (venda aberta não conta para meta). */
export function somarVenda(acc: Indicadores, v: any, filtro?: { categoria?: string | null; marca?: string | null }) {
  if (!VALIDAS.includes(v.status)) return acc;
  for (const i of itensValidos(v)) {
    if (filtro?.categoria && filtro.categoria !== 'TODAS' && filtro.categoria !== i.categoria) continue;
    if (filtro?.marca && filtro.marca.toUpperCase() !== i.marca) continue;
    acc.faturamento += i.valor;
    if (i.categoria === 'APARELHO') { acc.aparelhos += i.qtd; acc.aparelhosValor += i.valor; continue; }
    acc.acessoriosValor += i.valor;
    if (i.categoria === 'CAPA') acc.capas += i.qtd; else if (i.categoria === 'PELICULA') acc.peliculas += i.qtd; else { acc.acessorios += i.qtd; acc.outrosAcessoriosValor += i.valor; }
  }
  for (const k of Object.keys(acc) as (keyof Indicadores)[]) acc[k] = r2(acc[k]);
  return acc;
}

// ------------------------------------------------------------------ Minhas Metas (13/12): cada produto em quantidade e em R$
/** Seguro: produto cadastrado em Outros acessórios com o código começando em SEG ou com "seguro" no nome. */
export function ehSeguro(i: { codigo?: string; descricao?: string }) { return /^SEG/i.test(String(i.codigo || '')) || /\bseguros?\b/i.test(String(i.descricao || '')); }
/** ap = aparelhos, seg = seguros, cap = capas, pel = películas, acs = outros acessórios, tot = tudo. */
export const PRODUTOS_METAS = ['ap', 'seg', 'cap', 'pel', 'acs', 'tot'] as const;
export type IndMetas = Record<`${typeof PRODUTOS_METAS[number]}${'Qtd' | 'Rs'}`, number>;
export const zeradosMetas = (): IndMetas => Object.fromEntries(PRODUTOS_METAS.flatMap((p) => [[p + 'Qtd', 0], [p + 'Rs', 0]])) as IndMetas;
/** Soma uma venda paga (baixa de recebido no caixa) nos produtos do Minhas Metas. Venda aberta, cancelada ou estornada não conta; devolução sai. */
export function somarVendaMetas(acc: IndMetas, v: any) {
  if (!VALIDAS.includes(v.status)) return acc;
  for (const i of itensValidos(v)) {
    const p = i.categoria === 'APARELHO' ? 'ap' : i.categoria === 'CAPA' ? 'cap' : i.categoria === 'PELICULA' ? 'pel' : ehSeguro(i) ? 'seg' : 'acs';
    acc[`${p}Qtd`] += i.qtd; acc[`${p}Rs`] += i.valor; acc.totQtd += i.qtd; acc.totRs += i.valor;
  }
  for (const k of Object.keys(acc) as (keyof IndMetas)[]) acc[k] = r2(acc[k]);
  return acc;
}
/** Os campos antigos do envio (iguais aos de somarVenda sem filtro), tirados dos produtos do Minhas Metas. */
export const indicadoresDeMetas = (m: IndMetas): Indicadores => ({ faturamento: m.totRs, aparelhos: m.apQtd, aparelhosValor: m.apRs, capas: m.capQtd, peliculas: m.pelQtd,
  acessorios: r2(m.acsQtd + m.segQtd), acessoriosValor: r2(m.capRs + m.pelRs + m.acsRs + m.segRs), outrosAcessoriosValor: r2(m.acsRs + m.segRs) });

export interface ItemMeta { indicador: string; alvo: number; faixas: { pct: number; valor: number }[] }

/** Bônus da faixa mais alta atingida (ex.: 80% = R$ 20, 100% = R$ 60, 120% = R$ 100). */
export const bonusFaixa = (faixas: { pct: number; valor: number }[], pct: number) =>
  (faixas || []).reduce((v, f) => (pct >= f.pct && f.valor > v ? f.valor : v), 0);

/**
 * Progresso da meta no mês: realizado, percentual, projeção para o fim do mês pelo ritmo dos dias corridos,
 * bônus atual e projetado, e o bônus extra de quem bate todas.
 */
export function progressoMeta(itens: ItemMeta[], real: Indicadores, diasPassados: number, diasMes: number, bonusExtra = 0) {
  const ritmo = diasPassados > 0 ? diasMes / diasPassados : 1;
  const linhas = itens.map((m) => {
    const r = real[m.indicador as keyof Indicadores] || 0, proj = r2(r * Math.max(1, ritmo));
    const pct = m.alvo ? r2((r / m.alvo) * 100) : 0, pctProj = m.alvo ? r2((proj / m.alvo) * 100) : 0;
    return { ...m, nome: INDICADORES[m.indicador]?.nome || m.indicador, tipo: INDICADORES[m.indicador]?.tipo || 'qtd', realizado: r, projecao: proj, pct, pctProj, falta: r2(Math.max(0, m.alvo - r)), bonus: bonusFaixa(m.faixas, pct), bonusProjetado: bonusFaixa(m.faixas, pctProj) };
  });
  const todas = linhas.length > 0 && linhas.every((l) => l.pct >= 100), todasProj = linhas.length > 0 && linhas.every((l) => l.pctProj >= 100);
  const atingidas = linhas.filter((l) => l.pct >= 100).length;
  const desempenho = linhas.length ? r2(linhas.reduce((s, l) => s + Math.min(l.pct, 150), 0) / linhas.length) : 0;
  return { linhas, atingidas, total: linhas.length, desempenho,
    bonus: r2(linhas.reduce((s, l) => s + l.bonus, 0) + (todas ? bonusExtra : 0)),
    bonusProjetado: r2(linhas.reduce((s, l) => s + l.bonusProjetado, 0) + (todasProj ? bonusExtra : 0)) };
}

/** Dias do mês (YYYY-MM) e quantos já passaram no fuso de Brasília. */
export function diasDoMes(mes: string, agoraMs: number) {
  const [y, m] = mes.split('-').map(Number), total = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const hoje = new Date(agoraMs - 3 * 3600e3), hm = `${hoje.getUTCFullYear()}-${String(hoje.getUTCMonth() + 1).padStart(2, '0')}`;
  const passados = hm === mes ? hoje.getUTCDate() : hm > mes ? total : 0;
  return { total, passados };
}
/** Início e fim do mês em milissegundos (fuso de Brasília). */
export function limitesMes(mes: string) {
  const [y, m] = mes.split('-').map(Number);
  return { de: Date.UTC(y, m - 1, 1) + 3 * 3600e3, ate: Date.UTC(y, m, 1) + 3 * 3600e3 - 1 };
}

// ------------------------------------------------------------------ ranking e campanhas

export const CRITERIOS: Record<string, string> = {
  aparelhos: 'Quantidade de aparelhos', faturamento: 'Faturamento', acessorios: 'Capas, películas e acessórios vendidos',
  metas: 'Metas atingidas', desempenho: 'Desempenho nas metas (%)', capas: 'Capas', peliculas: 'Películas',
};
/** Valor de cada critério a partir dos indicadores (metas e desempenho vêm do progresso da meta). */
export function valorCriterio(criterio: string, ind: Indicadores, meta?: { atingidas: number; desempenho: number }) {
  if (criterio === 'acessorios') return ind.capas + ind.peliculas + ind.acessorios;
  if (criterio === 'metas') return meta?.atingidas || 0;
  if (criterio === 'desempenho') return meta?.desempenho || 0;
  return (ind as any)[criterio] || 0;
}
/** Classificação com empate dividindo a posição (1, 1, 3). Zerados ficam de fora. */
export function classificar<T extends { valor: number }>(l: T[]): (T & { posicao: number })[] {
  const o = l.filter((x) => x.valor > 0).sort((a, b) => b.valor - a.valor);
  return o.map((x, i) => ({ ...x, posicao: i > 0 && o[i - 1].valor === x.valor ? 0 : i + 1 })).map((x, i, arr) => ({ ...x, posicao: x.posicao || arr.slice(0, i).reverse().find((y) => y.posicao)!.posicao }));
}
/** Prêmio de cada posição da campanha (respeitando a meta mínima, se houver). */
export function premiar<T extends { valor: number; posicao: number }>(l: T[], premios: { posicao: number; descricao: string; valor: number }[], minimo = 0) {
  return l.map((x) => { const p = x.valor >= minimo ? premios.find((y) => y.posicao === x.posicao) : undefined; return { ...x, premio: p ? { descricao: p.descricao, valor: p.valor } : null }; });
}
