import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chavePeriodo, agrupar, variacao, resultado, previsaoLinear, ranking } from '../lib/gestao';

test('períodos no fuso de Brasília (inclusive a virada do dia)', () => {
  const t = Date.UTC(2026, 10, 29, 2, 0); // 23h do dia 28 em Brasília
  assert.equal(chavePeriodo(t, 'dia'), '2026-11-28'); assert.equal(chavePeriodo(t, 'mes'), '2026-11'); assert.equal(chavePeriodo(t, 'ano'), '2026');
  assert.equal(chavePeriodo(Date.UTC(2026, 10, 29, 15), 'semana'), '2026-11-23', 'domingo 29/11 pertence à semana de segunda 23/11');
});
test('agrupar, variação e ranking', () => {
  assert.deepEqual(agrupar([{ k: 'b', v: 2 }, { k: 'a', v: 1 }, { k: 'b', v: 3 }], (x) => x.k, (x) => x.v), [{ chave: 'a', total: 1, qtd: 1 }, { chave: 'b', total: 5, qtd: 2 }]);
  assert.equal(variacao(120, 100), 20); assert.equal(variacao(5, 0), null);
  const r = ranking([{ n: 'Ana', v: 100 }, { n: 'Bia', v: 300 }, { n: 'Ana', v: 50 }], (x) => x.n, (x) => x.v);
  assert.deepEqual(r.map((x) => [x.nome, x.total, x.ticketMedio]), [['Bia', 300, 300], ['Ana', 150, 75]]);
});
test('resultado: margem e lucro estimado', () => {
  const r = resultado({ faturamento: 10000, devolucoes: 500, cmv: 6000, despesas: 2000, taxasCartao: 300 });
  assert.equal(r.faturamentoLiquido, 9500); assert.equal(r.margemBruta, 3500); assert.equal(r.lucroEstimado, 1200); assert.equal(r.margemPct, 36.84);
});
test('previsão linear exige histórico e acompanha a tendência', () => {
  assert.equal(previsaoLinear([1, 2]), null);
  const p = previsaoLinear([100, 200, 300, 400])!; assert.equal(p.proximo, 500); assert.equal(p.tendenciaPorPeriodo, 100);
  assert.equal(previsaoLinear([300, 200, 100, 0])!.proximo, 0, 'nunca prevê faturamento negativo');
});
