import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoDeProdutos, escopoDc, idSeguro, conquistas, mesAnterior, FONTES_CAMPANHA, codigoMm } from '../minhasMetas';
import { MOTOR_METAS } from '../lib/motorMetas';

test('Minhas Metas no DATACON: nomes das lojas iguais aos da NexumCell (os dados antigos entram um a um)', () => {
  assert.equal(idSeguro('l-01 centro'), 'L01CENTRO');
  assert.equal(escopoDc('1007', 'l-01'), 'dc1007_L01');
  assert.equal(escopoDc('DEMO-abc', 'L1'), 'dcDEMOABC_L1');
  assert.equal(codigoMm('DEMO-x', { get: () => '9' }), 'DEMO-x');
  assert.equal(codigoMm('EMP-7', { get: () => '' }), '1007');
  assert.equal(codigoMm('EMP-7', { get: () => '2222' }), '2222');
  assert.ok(MOTOR_METAS.ehDc(escopoDc('1007', 'L01')));
});

test('Minhas Metas no DATACON: realizado por produto em unidades e em R$', () => {
  const a = autoDeProdutos({ apQtd: 2, apRs: 3000.456, segQtd: 1, segRs: 150, capQtd: 2, capRs: 60, pelQtd: 1, pelRs: 30, acsQtd: -1, acsRs: 10, totQtd: 6, totRs: 3250 });
  assert.equal(a.aparelhos, 2); assert.equal(a.faturamento, 3000.46); assert.equal(a.acessorios, 250); assert.equal(a.acsQtd, 0); assert.equal(a.fatTotal, 3250);
  // a categoria em R$ usa apRs, em unidades usa apQtd
  assert.equal(MOTOR_METAS.valorFonte({ fonte: 'dc_aparelho', tipo: 'rs' }, a), 3000.46);
  assert.equal(MOTOR_METAS.valorFonte({ fonte: 'dc_aparelho', tipo: 'qtd' }, a), 2);
  assert.equal(FONTES_CAMPANHA.dc_seg_qtd, 'segQtd'); assert.equal(FONTES_CAMPANHA.dc_tot_rs, 'totRs');
});

test('Minhas Metas no DATACON: conquistas e mês anterior', () => {
  const f = (mes: string, nAt: number) => ({ mes, pessoas: [{ cpf: '1', nAt, nTot: 2, ind: [{ meta: 1, at: 130 }], posicao: 1, campanhas: [] }] });
  const c = conquistas([f('2026-08', 2), f('2026-09', 2), f('2026-10', 2), f('2026-11', 1)], '1');
  assert.equal(c.medalhas.find((x) => x.id === 'SEQUENCIA')!.vezes, 1);
  assert.equal(c.medalhas.find((x) => x.id === 'TODAS')!.vezes, 3);
  assert.equal(mesAnterior('2026-01'), '2025-12');
});
