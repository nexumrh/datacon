/**
 * DATACON ADMINISTRAÇÃO EMPRESARIAL (item 30): faturamento, custos e lucro, despesas, desempenho e crescimento, com visão
 * consolidada e por loja. Exclusivo do administrador da empresa (permissão "administracao.ver"); nunca da plataforma.
 */
import { db, erro, exigirEmpresa, exigirPermissao, CtxEmpresa, agora } from './contexto';
import { chamada } from './comum';
import { r2 } from './lib/vendas';
import { chavePeriodo, agrupar, variacao, resultado, previsaoLinear, ranking, Grao } from './lib/gestao';

const col = (c: CtxEmpresa, n: string) => c.tenantRef.collection(n);
const DIA = 864e5;
const PERDA: Record<string, string> = { PRECO: 'Preço', SEM_ESTOQUE: 'Sem o produto', CREDITO_NEGADO: 'Crédito negado', DESISTENCIA: 'Desistência', CONCORRENCIA: 'Concorrência', PAGAMENTO_NAO_CONFIRMADO: 'Pagamento não confirmado', OUTRO: 'Outro' };

async function custosDe(c: CtxEmpresa, ids: string[]) {
  const m: Record<string, number> = {}, u = [...new Set(ids)];
  for (let i = 0; i < u.length; i += 300) (await db.getAll(...u.slice(i, i + 300).map((x) => col(c, 'custos').doc(x)))).forEach((s) => { if (s.exists) m[s.id] = Number(s.get('custo')) || 0; });
  return m;
}

async function periodo(c: CtxEmpresa, de: number, ate: number, lojaId: string | null) {
  const vendas = (await col(c, 'vendas').where('pagaEm', '>=', de).where('pagaEm', '<=', ate).get()).docs.map((d) => d.data() as any).filter((v) => !lojaId || v.lojaId === lojaId);
  const devVendas = (await col(c, 'vendas').where('status', 'in', ['DEVOLVIDA', 'DEVOLVIDA_PARCIAL']).where('atualizadoEm', '>=', de).get()).docs.map((d) => d.data() as any).filter((v) => !lojaId || v.lojaId === lojaId);
  const devolucoes = devVendas.flatMap((v) => (v.devolucoes || []).filter((x: any) => x.em >= de && x.em <= ate).map((x: any) => ({ ...x, lojaNome: v.lojaNome })));
  const cs = await custosDe(c, vendas.flatMap((v) => v.itens.map((i: any) => i.itemId)));
  let cmv = 0, semCusto = 0;
  for (const v of vendas) for (const i of v.itens) { if (cs[i.itemId] === undefined) semCusto++; cmv += (cs[i.itemId] || 0) * i.qtd; }
  // devolução em bom estado volta ao estoque: o custo sai do CMV
  for (const dv of devolucoes) for (const i of dv.itens) if (!i.defeituoso) cmv -= (cs[i.itemId] || 0) * i.qtd;
  const pagos = (await col(c, 'titulos').where('pagoEm', '>=', de).where('pagoEm', '<=', ate).get()).docs.map((d) => d.data() as any).filter((t) => !lojaId || t.lojaId === lojaId || (!t.lojaId && !lojaId));
  // compras de mercadoria viram estoque (entram no CMV quando vendidas), por isso não somam como despesa
  const despesas = pagos.filter((t) => t.tipo === 'PAGAR' && t.status === 'PAGO' && t.origem !== 'COMPRA');
  const taxas = (await col(c, 'titulos').where('competencia', '>=', de).where('competencia', '<=', ate).get()).docs.map((d) => d.data() as any).filter((t) => t.tipo === 'RECEBER' && ['ADQUIRENTE', 'FINANCIAMENTO'].includes(t.origem) && (!lojaId || t.lojaId === lojaId));
  const fat = vendas.reduce((s, v) => s + v.total, 0), dev = devolucoes.reduce((s, x) => s + x.valor, 0);
  return { vendas, devolucoes, despesas, res: resultado({ faturamento: fat, devolucoes: dev, cmv: r2(cmv), despesas: despesas.reduce((s, t) => s + (t.valorPago || t.valor), 0), taxasCartao: taxas.reduce((s, t) => s + (t.taxa || 0), 0) }), itensSemCusto: semCusto };
}

export const painelEmpresarial = chamada('painelEmpresarial', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'administracao.ver');
  return calcularPainel(c, req.data || {});
});

/** Números da administração empresarial (também usados pela DATACON Intelligence, com a mesma permissão). */
export async function calcularPainel(c: CtxEmpresa, dados: any) {
  const ate = Number(dados?.ate) || agora(), de = Number(dados?.de) || ate - 30 * DIA, lojaId = dados?.lojaId ? String(dados.lojaId) : null;
  if (ate < de || ate - de > 400 * DIA) throw erro('invalid-argument', 'Período inválido (até 400 dias).');
  const dur = ate - de, [atual, anterior] = await Promise.all([periodo(c, de, ate, lojaId), periodo(c, de - dur - 1, de - 1, lojaId)]);
  const V = atual.vendas, qtdAp = (v: any) => v.itens.filter((i: any) => i.itemTipo === 'APARELHO').length, qtdAc = (v: any) => v.itens.filter((i: any) => i.itemTipo === 'ACESSORIO').reduce((s: number, i: any) => s + i.qtd, 0);
  const faturamento = Object.fromEntries((['dia', 'semana', 'mes', 'ano'] as Grao[]).map((g) => [g, agrupar(V, (v) => chavePeriodo(v.pagaEm, g), (v) => v.total)]));
  // funil do período: o que foi criado e como terminou
  const criadas = (await col(c, 'vendas').where('criadoEm', '>=', de).where('criadoEm', '<=', ate).get()).docs.map((d) => d.data() as any).filter((v) => !lojaId || v.lojaId === lojaId);
  const fechadas = criadas.filter((v) => ['PAGA', 'DEVOLVIDA', 'DEVOLVIDA_PARCIAL'].includes(v.status)).length, perdidas = criadas.filter((v) => ['PERDIDA', 'ORCAMENTO_VENCIDO', 'CANCELADA'].includes(v.status));
  const produtos = ranking(V.flatMap((v) => v.itens.map((i: any) => ({ ...i, nome: i.itemTipo === 'APARELHO' ? i.descricao : `${i.codigo} ${i.descricao}` }))), (i: any) => i.nome, (i: any) => i.total, (i: any) => i.qtd).slice(0, 30);
  // crescimento: 12 meses
  const inicio12 = (() => { const d = new Date(ate - 3 * 3600e3); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 11, 1, 3); })();
  const v12 = (await col(c, 'vendas').where('pagaEm', '>=', inicio12).where('pagaEm', '<=', ate).get()).docs.map((d) => d.data() as any).filter((v) => !lojaId || v.lojaId === lojaId);
  const meses: string[] = []; for (let i = 11; i >= 0; i--) { const d = new Date(ate - 3 * 3600e3); meses.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)).toISOString().slice(0, 7)); }
  const porMes = Object.fromEntries(agrupar(v12, (v) => chavePeriodo(v.pagaEm, 'mes'), (v) => v.total).map((x) => [x.chave, x]));
  const evolucao = meses.map((m) => ({ mes: m, faturamento: porMes[m]?.total || 0, vendas: porMes[m]?.qtd || 0 }));
  const completos = evolucao.slice(0, -1).map((x) => x.faturamento), primeiro = completos.findIndex((x) => x > 0);
  const despesasDet = agrupar(atual.despesas, (t: any) => `${t.natureza === 'FIXA' ? 'Fixa' : 'Variável'} · ${t.categoria}${t.lojaId ? '' : ' (geral)'}`, (t: any) => t.valorPago || t.valor);
  return {
    periodo: { de, ate, lojaId },
    resultado: atual.res, anterior: anterior.res,
    comparativo: { faturamento: variacao(atual.res.faturamentoLiquido, anterior.res.faturamentoLiquido), lucro: variacao(atual.res.lucroEstimado, anterior.res.lucroEstimado), vendas: variacao(V.length, anterior.vendas.length) },
    indicadores: { vendas: V.length, ticketMedio: V.length ? r2(atual.res.faturamentoBruto / V.length) : 0, aparelhos: V.reduce((s, v) => s + qtdAp(v), 0), acessorios: V.reduce((s, v) => s + qtdAc(v), 0), acessoriosPorVenda: V.length ? r2(V.reduce((s, v) => s + qtdAc(v), 0) / V.length) : 0, conversaoPct: criadas.length ? r2((fechadas / criadas.length) * 100) : null, descontoMedioPct: V.length ? r2(V.reduce((s, v) => s + (v.descontoPct || 0), 0) / V.length) : 0, itensSemCusto: atual.itensSemCusto },
    faturamento, faturamentoPorLoja: ranking(V, (v) => v.lojaNome, (v) => v.total),
    despesas: { total: atual.res.despesas, fixas: r2(atual.despesas.filter((t: any) => t.natureza === 'FIXA').reduce((s: number, t: any) => s + (t.valorPago || t.valor), 0)), variaveis: r2(atual.despesas.filter((t: any) => t.natureza !== 'FIXA').reduce((s: number, t: any) => s + (t.valorPago || t.valor), 0)), detalhe: despesasDet.sort((a, b) => b.total - a.total) },
    desempenho: {
      lojas: ranking(V, (v) => v.lojaNome, (v) => v.total, qtdAp), gerentes: ranking(V, (v) => v.gerenteNome || null, (v) => v.total, qtdAp),
      vendedores: ranking(V, (v) => v.vendedorNome, (v) => v.total, qtdAp), produtos,
      perdas: agrupar(perdidas, (v) => (v.status === 'PERDIDA' ? PERDA[v.motivoPerda] || 'Outro' : v.status === 'CANCELADA' ? 'Cancelada' : 'Orçamento vencido'), () => 1).map((x) => ({ motivo: x.chave, quantidade: x.qtd })),
    },
    crescimento: { evolucao, previsaoProximoMes: primeiro >= 0 ? previsaoLinear(completos.slice(primeiro)) : null, mesAtualVsAnterior: variacao(evolucao[11].faturamento, evolucao[10].faturamento) },
  };
}
