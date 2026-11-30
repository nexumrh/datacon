/** Relatório de recebimentos: tudo o que o caixa recebeu no período, por forma (crédito, débito, dinheiro, PIX, financeira) e financeira. */
import { erro, exigirEmpresa, exigirPermissao } from './contexto';
import { chamada } from './comum';
import { r2 } from './lib/vendas';

const BR = 3 * 3600e3, DATA = /^\d{4}-\d{2}-\d{2}$/;
const ms = (d: string, fim = false) => Date.parse(d + 'T00:00:00Z') + BR + (fim ? 864e5 - 1 : 0);

export const relatorioRecebimentos = chamada('relatorioRecebimentos', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}; exigirPermissao(c, 'caixa.relatorios');
  if (!DATA.test(d.de || '') || !DATA.test(d.ate || '')) throw erro('invalid-argument', 'Informe o período.');
  const de = ms(d.de), ate = ms(d.ate, true);
  if (ate < de || ate - de > 370 * 864e5) throw erro('invalid-argument', 'Período de até 1 ano.');
  let lojas: string[] | null = c.escopo === 'todas' ? null : c.lojas;
  if (d.lojaId) { if (lojas && !lojas.includes(d.lojaId)) throw erro('permission-denied', 'Esta loja não está entre as suas lojas.'); lojas = [String(d.lojaId)]; }
  const T = c.tenantRef, snap = await T.collection('lancamentosCaixa').where('em', '>=', de).where('em', '<=', ate).get();
  const docs = snap.docs.map((x) => ({ id: x.id, ...(x.data() as any) })).filter((l) => ['RECEBIMENTO', 'ESTORNO'].includes(l.tipo) && (!lojas || lojas.includes(l.lojaId)));
  // lançamentos antigos não guardavam a financeira e as parcelas: busca na venda
  const faltam = [...new Set(docs.filter((l) => l.vendaId && (l.parceiro === undefined || !l.vendedorNome)).map((l) => l.vendaId))].slice(0, 400);
  const vendas: Record<string, any> = {};
  for (let i = 0; i < faltam.length; i += 50) (await Promise.all(faltam.slice(i, i + 50).map((id) => T.collection('vendas').doc(id).get()))).forEach((v) => { if (v.exists) vendas[v.id] = v.data(); });
  const nomesLoja: Record<string, string> = {}; (await T.collection('lojas').get()).docs.forEach((l) => { nomesLoja[l.id] = l.get('nome'); });
  let linhas = docs.map((l) => {
    const v = vendas[l.vendaId], pg = v?.pagamentos?.find((p: any) => p.id === l.pagamentoId);
    return { id: l.id, em: l.em, tipo: l.tipo, forma: l.forma, valor: r2(l.valor), parcelas: l.parcelas ?? pg?.parcelas ?? 1, financeira: l.parceiro ?? pg?.parceiro ?? null, bandeira: l.bandeira ?? pg?.bandeira ?? null,
      protocolo: l.protocolo || '', lojaId: l.lojaId, loja: l.lojaNome || nomesLoja[l.lojaId] || '', operador: l.nome || '', vendedor: l.vendedorNome || v?.vendedorNome || '', cliente: l.clienteNome || v?.clienteNome || '' };
  });
  if (d.forma) linhas = linhas.filter((l) => l.forma === d.forma);
  if (d.financeira) linhas = linhas.filter((l) => (l.financeira || '').toLowerCase() === String(d.financeira).toLowerCase());
  linhas.sort((a, b) => b.em - a.em);
  const soma = (f: (l: any) => string) => { const m: Record<string, { valor: number; qtd: number }> = {}; for (const l of linhas) { const k = f(l) || '—'; m[k] ??= { valor: 0, qtd: 0 }; m[k].valor = r2(m[k].valor + l.valor); m[k].qtd++; } return Object.entries(m).map(([nome, x]) => ({ nome, ...x })).sort((a, b) => b.valor - a.valor); };
  const recebido = r2(linhas.filter((l) => l.tipo === 'RECEBIMENTO').reduce((s, l) => s + l.valor, 0)), estornos = r2(linhas.filter((l) => l.tipo === 'ESTORNO').reduce((s, l) => s + l.valor, 0));
  return { de, ate, linhas: linhas.slice(0, 3000), total: linhas.length, recebido, estornos, liquido: r2(recebido + estornos),
    porForma: soma((l) => l.forma), porFinanceira: soma((l) => (l.forma === 'FINANCIAMENTO' ? l.financeira || 'Não informada' : '')).filter((x) => x.nome !== '—'), porLoja: soma((l) => l.loja), porOperador: soma((l) => l.operador),
    financeiras: [...new Set(linhas.map((l) => l.financeira).filter(Boolean))].sort() };
});
