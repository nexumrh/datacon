/** Regras puras da Administração Empresarial (item 30): agrupamentos, comparativos, margem, lucro e previsão. */
import { r2 } from './vendas';

const BR = -3 * 3600e3;
export type Grao = 'dia' | 'semana' | 'mes' | 'ano';
/** Chave do período no fuso de Brasília. Semana = segunda-feira que a inicia. */
export function chavePeriodo(ms: number, g: Grao): string {
  const d = new Date(ms + BR), y = d.getUTCFullYear(), m = String(d.getUTCMonth() + 1).padStart(2, '0'), dd = String(d.getUTCDate()).padStart(2, '0');
  if (g === 'ano') return String(y);
  if (g === 'mes') return `${y}-${m}`;
  if (g === 'dia') return `${y}-${m}-${dd}`;
  const dow = (d.getUTCDay() + 6) % 7, seg = new Date(Date.UTC(y, d.getUTCMonth(), d.getUTCDate() - dow));
  return seg.toISOString().slice(0, 10);
}
export function agrupar<T>(itens: T[], chave: (x: T) => string, valor: (x: T) => number) {
  const m: Record<string, { chave: string; total: number; qtd: number }> = {};
  for (const x of itens) { const k = chave(x), o = (m[k] ??= { chave: k, total: 0, qtd: 0 }); o.total += valor(x); o.qtd++; }
  return Object.values(m).map((o) => ({ ...o, total: r2(o.total) })).sort((a, b) => a.chave.localeCompare(b.chave));
}
/** Variação percentual com o período anterior (null quando não há base). */
export const variacao = (atual: number, anterior: number) => (anterior ? r2(((atual - anterior) / Math.abs(anterior)) * 100) : null);

/** Resultado do período: faturamento líquido, custo das mercadorias, margem, despesas, taxas e lucro estimado. */
export function resultado(p: { faturamento: number; devolucoes: number; cmv: number; despesas: number; taxasCartao: number }) {
  const liquido = r2(p.faturamento - p.devolucoes), margem = r2(liquido - p.cmv), lucro = r2(margem - p.despesas - p.taxasCartao);
  return { faturamentoBruto: r2(p.faturamento), devolucoes: r2(p.devolucoes), faturamentoLiquido: liquido, cmv: r2(p.cmv), margemBruta: margem, margemPct: liquido ? r2((margem / liquido) * 100) : 0, despesas: r2(p.despesas), taxasCartao: r2(p.taxasCartao), lucroEstimado: lucro, lucroPct: liquido ? r2((lucro / liquido) * 100) : 0 };
}

/**
 * Previsão do próximo período por tendência linear (mínimos quadrados) dos últimos períodos.
 * Devolve null com menos de 3 pontos: sem histórico suficiente não há previsão.
 */
export function previsaoLinear(serie: number[]) {
  const n = serie.length;
  if (n < 3) return null;
  const xm = (n - 1) / 2, ym = serie.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  serie.forEach((y, x) => { num += (x - xm) * (y - ym); den += (x - xm) ** 2; });
  const b = den ? num / den : 0, a = ym - b * xm, prox = Math.max(0, a + b * n);
  const resid = Math.sqrt(serie.reduce((s, y, x) => s + (y - (a + b * x)) ** 2, 0) / Math.max(1, n - 2));
  return { proximo: r2(prox), tendenciaPorPeriodo: r2(b), faixa: [r2(Math.max(0, prox - resid)), r2(prox + resid)] as [number, number] };
}

/** Ranking de desempenho (lojas, gerentes, vendedores, produtos). */
export function ranking<T>(itens: T[], chave: (x: T) => string | null, valor: (x: T) => number, qtd: (x: T) => number = () => 1) {
  const m: Record<string, { nome: string; total: number; qtd: number; vendas: number }> = {};
  for (const x of itens) { const k = chave(x); if (!k) continue; const o = (m[k] ??= { nome: k, total: 0, qtd: 0, vendas: 0 }); o.total += valor(x); o.qtd += qtd(x); o.vendas++; }
  return Object.values(m).map((o) => ({ ...o, total: r2(o.total), ticketMedio: o.vendas ? r2(o.total / o.vendas) : 0 })).sort((a, b) => b.total - a.total);
}
