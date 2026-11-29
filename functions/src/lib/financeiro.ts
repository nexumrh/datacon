/** Regras puras do caixa, financeiro e conciliação (itens 25 a 28). */
import { r2 } from './vendas';

export const FORMAS_CAIXA = ['DINHEIRO', 'PIX', 'DEBITO', 'CREDITO', 'FINANCIAMENTO'] as const;
export interface Lancamento { tipo: 'RECEBIMENTO' | 'SANGRIA' | 'SUPRIMENTO' | 'ESTORNO'; forma: string; valor: number }

/** Valores esperados no fechamento, por forma. Dinheiro = inicial + recebido + suprimentos − sangrias − estornos em dinheiro. */
export function esperadoCaixa(valorInicial: number, l: Lancamento[]) {
  const e: Record<string, number> = Object.fromEntries(FORMAS_CAIXA.map((f) => [f, 0]));
  e.DINHEIRO = valorInicial;
  const t = { recebido: 0, sangrias: 0, suprimentos: 0, estornos: 0 };
  for (const x of l) {
    const v = Math.abs(x.valor);
    if (x.tipo === 'RECEBIMENTO') { e[x.forma] = (e[x.forma] || 0) + v; t.recebido += v; }
    if (x.tipo === 'SUPRIMENTO') { e.DINHEIRO += v; t.suprimentos += v; }
    if (x.tipo === 'SANGRIA') { e.DINHEIRO -= v; t.sangrias += v; }
    if (x.tipo === 'ESTORNO') { if (x.forma in e) e[x.forma] -= v; t.estornos += v; }
  }
  for (const k of Object.keys(e)) e[k] = r2(e[k]);
  return { esperado: e, totais: { recebido: r2(t.recebido), sangrias: r2(t.sangrias), suprimentos: r2(t.suprimentos), estornos: r2(t.estornos) } };
}
export function divergenciasCaixa(esperado: Record<string, number>, contado: Record<string, number>) {
  return Object.keys(esperado).map((f) => ({ forma: f, esperado: esperado[f], contado: r2(Number(contado[f]) || 0), diferenca: r2((Number(contado[f]) || 0) - esperado[f]) })).filter((d) => Math.abs(d.diferenca) > 0.009 || d.esperado !== 0);
}

/** Taxas de cartão configuradas pela empresa: débito, crédito à vista e crédito parcelado (por número de parcelas). */
export interface Taxas { debito?: number; creditoVista?: number; creditoParcelado?: Record<string, number>; prazoDebitoDias?: number; prazoCreditoDias?: number; prazoFinanciamentoDias?: number; financiamento?: number }
export function taxaPara(t: Taxas, forma: string, parcelas: number): number {
  if (forma === 'DEBITO') return Number(t.debito) || 0;
  if (forma === 'CREDITO') return parcelas <= 1 ? Number(t.creditoVista) || 0 : Number(t.creditoParcelado?.[String(parcelas)] ?? t.creditoParcelado?.padrao) || 0;
  if (forma === 'FINANCIAMENTO') return Number(t.financiamento) || 0;
  return 0;
}
/** Recebíveis (contas a receber) gerados por um pagamento com cartão ou financiamento: uma parcela por mês. */
export function recebiveis(forma: string, valor: number, parcelas: number, data: number, t: Taxas) {
  if (!['DEBITO', 'CREDITO', 'FINANCIAMENTO'].includes(forma)) return [];
  const n = forma === 'CREDITO' ? Math.max(1, parcelas) : 1, taxa = taxaPara(t, forma, parcelas), dia = 864e5;
  const prazo = forma === 'DEBITO' ? Number(t.prazoDebitoDias ?? 1) : forma === 'FINANCIAMENTO' ? Number(t.prazoFinanciamentoDias ?? 30) : Number(t.prazoCreditoDias ?? 30);
  const bruto = r2(valor / n), out = [];
  for (let i = 1; i <= n; i++) {
    const b = i === n ? r2(valor - bruto * (n - 1)) : bruto, tx = r2((b * taxa) / 100);
    out.push({ parcela: i, de: n, bruto: b, taxa: tx, liquido: r2(b - tx), vencimento: data + (forma === 'CREDITO' ? prazo * i : prazo) * dia });
  }
  return out;
}

// ---------------- Leitura de arquivos para conciliação ----------------
export interface LinhaExtrato { data: number; valor: number; descricao: string; id: string }
/** OFX (extrato bancário padrão): STMTTRN com DTPOSTED, TRNAMT, FITID e MEMO. */
export function lerOfx(texto: string): LinhaExtrato[] {
  const out: LinhaExtrato[] = [];
  for (const bloco of texto.split(/<STMTTRN>/i).slice(1)) {
    const tag = (t: string) => (bloco.match(new RegExp(`<${t}>([^<\\r\\n]*)`, 'i'))?.[1] || '').trim();
    const d = tag('DTPOSTED'), valor = Number(tag('TRNAMT').replace(',', '.'));
    if (!/^\d{8}/.test(d) || Number.isNaN(valor)) continue;
    out.push({ data: Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), 12), valor: r2(valor), descricao: tag('MEMO') || tag('NAME'), id: tag('FITID') });
  }
  return out;
}
/** CSV com separador ; ou , e cabeçalho. Devolve objetos com as colunas em minúsculas e sem acento. */
export function lerCsv(texto: string): Record<string, string>[] {
  const linhas = texto.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (linhas.length < 2) return [];
  const sep = (linhas[0].match(/;/g)?.length || 0) >= (linhas[0].match(/,/g)?.length || 0) ? ';' : ',';
  const partir = (l: string) => { const r: string[] = []; let c = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { r.push(c); c = ''; } else c += ch; } r.push(c); return r.map((x) => x.trim()); };
  const cab = partir(linhas[0]).map((h) => h.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '_'));
  return linhas.slice(1).map((l) => { const v = partir(l); return Object.fromEntries(cab.map((h, i) => [h, v[i] ?? ''])); });
}
export const numeroBr = (s: string) => { const t = String(s || '').replace(/[R$\s]/g, ''); return r2(Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t)); };
export function dataBr(s: string): number | null {
  const m = String(s || '').match(/^(\d{2})\/(\d{2})\/(\d{4})/) || null, iso = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], 12);
  if (iso) return Date.UTC(+iso[1], +iso[2] - 1, +iso[3], 12);
  return null;
}
export interface VendaAdquirente { data: number; nsu: string; autorizacao: string; bruto: number; taxa: number; liquido: number; parcelas: number; bandeira: string }
/** Arquivo de vendas da adquirente em CSV (colunas: data, nsu, autorizacao, valor_bruto, taxa, valor_liquido, parcelas, bandeira). */
export function lerAdquirente(texto: string): VendaAdquirente[] {
  return lerCsv(texto).map((r) => {
    const bruto = numeroBr(r.valor_bruto || r.valor || r.bruto), liquido = r.valor_liquido || r.liquido ? numeroBr(r.valor_liquido || r.liquido) : bruto;
    return { data: dataBr(r.data || r.data_venda) || 0, nsu: (r.nsu || r.doc || '').replace(/\D/g, ''), autorizacao: (r.autorizacao || r.codigo_autorizacao || r.aut || '').toUpperCase(), bruto, taxa: r.taxa ? numeroBr(r.taxa) : r2(bruto - liquido), liquido, parcelas: Math.max(1, parseInt(r.parcelas || '1', 10) || 1), bandeira: r.bandeira || '' };
  }).filter((x) => x.data && x.bruto > 0);
}

// ---------------- Cruzamento ----------------
export interface PagamentoConc { chave: string; forma: string; valor: number; em: number; nsu?: string | null; autorizacao?: string | null; txid?: string | null }
const mesmoValor = (a: number, b: number) => Math.abs(a - b) < 0.011;
const DIAS = (n: number) => n * 864e5;
/**
 * Cruza pagamentos de cartão com o arquivo da adquirente (NSU ou autorização + valor) e PIX com o extrato do banco
 * (ID da transação no histórico, ou valor e data como sugestão a confirmar). Aponta duplicados e pendências.
 */
export function conciliar(pagamentos: PagamentoConc[], adquirente: VendaAdquirente[], extrato: LinhaExtrato[]) {
  const resultados: { chave: string; situacao: 'CONCILIADO' | 'SUGESTAO' | 'PENDENTE' | 'DIVERGENTE'; origem?: string; detalhe?: string; taxa?: number; liquido?: number }[] = [];
  const usadosA = new Set<number>(), usadosE = new Set<number>();
  const duplicados: string[] = [];
  const vistos = new Map<string, string>();
  for (const p of pagamentos) for (const k of [p.nsu && `NSU ${p.nsu}`, p.txid && `PIX ${p.txid}`].filter(Boolean) as string[]) { if (vistos.has(k)) duplicados.push(`${k} usado em ${vistos.get(k)} e ${p.chave}`); else vistos.set(k, p.chave); }
  for (const p of pagamentos) {
    if (['DEBITO', 'CREDITO'].includes(p.forma)) {
      const i = adquirente.findIndex((a, n) => !usadosA.has(n) && ((p.nsu && a.nsu === p.nsu.replace(/\D/g, '')) || (p.autorizacao && a.autorizacao === p.autorizacao.toUpperCase())));
      if (i < 0) { resultados.push({ chave: p.chave, situacao: 'PENDENTE', detalhe: 'Não encontrado no arquivo da adquirente' }); continue; }
      usadosA.add(i); const a = adquirente[i];
      resultados.push(mesmoValor(a.bruto, p.valor) ? { chave: p.chave, situacao: 'CONCILIADO', origem: 'ADQUIRENTE', taxa: a.taxa, liquido: a.liquido } : { chave: p.chave, situacao: 'DIVERGENTE', origem: 'ADQUIRENTE', detalhe: `Valor na adquirente ${a.bruto.toFixed(2)}, na venda ${p.valor.toFixed(2)}` });
    } else if (p.forma === 'PIX') {
      let i = p.txid ? extrato.findIndex((e, n) => !usadosE.has(n) && e.valor > 0 && (e.descricao.toUpperCase().includes(p.txid!.toUpperCase()) || e.id.toUpperCase() === p.txid!.toUpperCase())) : -1;
      if (i >= 0) { usadosE.add(i); resultados.push(mesmoValor(extrato[i].valor, p.valor) ? { chave: p.chave, situacao: 'CONCILIADO', origem: 'BANCO' } : { chave: p.chave, situacao: 'DIVERGENTE', origem: 'BANCO', detalhe: `Valor no banco ${extrato[i].valor.toFixed(2)}` }); continue; }
      i = extrato.findIndex((e, n) => !usadosE.has(n) && mesmoValor(e.valor, p.valor) && Math.abs(e.data - p.em) <= DIAS(1));
      if (i >= 0) { usadosE.add(i); resultados.push({ chave: p.chave, situacao: 'SUGESTAO', origem: 'BANCO', detalhe: `Crédito de ${extrato[i].valor.toFixed(2)} em ${new Date(extrato[i].data).toISOString().slice(0, 10)}: confirme` }); continue; }
      resultados.push({ chave: p.chave, situacao: 'PENDENTE', detalhe: 'PIX não encontrado no extrato' });
    }
  }
  const semVenda = adquirente.filter((_, n) => !usadosA.has(n)).map((a) => `Adquirente: NSU ${a.nsu} de ${a.bruto.toFixed(2)} sem venda correspondente`);
  return { resultados, duplicados, semVenda };
}

/** Fluxo de caixa por dia: realizado (entradas e saídas efetivas) e previsto (títulos em aberto). */
export function fluxo(movs: { data: number; valor: number; realizado: boolean }[]) {
  const dias: Record<string, { entradas: number; saidas: number; previstoEntradas: number; previstoSaidas: number }> = {};
  for (const m of movs) {
    const k = new Date(m.data - 3 * 3600e3).toISOString().slice(0, 10), d = (dias[k] ??= { entradas: 0, saidas: 0, previstoEntradas: 0, previstoSaidas: 0 });
    if (m.realizado) { if (m.valor >= 0) d.entradas += m.valor; else d.saidas += -m.valor; }
    else { if (m.valor >= 0) d.previstoEntradas += m.valor; else d.previstoSaidas += -m.valor; }
  }
  let saldo = 0;
  return Object.keys(dias).sort().map((k) => { const d = dias[k]; saldo += d.entradas - d.saidas + d.previstoEntradas - d.previstoSaidas; return { dia: k, entradas: r2(d.entradas), saidas: r2(d.saidas), previstoEntradas: r2(d.previstoEntradas), previstoSaidas: r2(d.previstoSaidas), saldoAcumulado: r2(saldo) }; });
}
