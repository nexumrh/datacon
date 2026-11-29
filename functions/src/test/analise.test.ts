import { test } from 'node:test';
import assert from 'node:assert/strict';
import { faixaIdade, marcoAlerta, divergencia, resumoInventario, sugestaoReposicao, podeIr, diasDesde, disponivel, DIA } from '../lib/analise';

test('idade: faixas e marcos de alerta 30/60/90', () => {
  assert.deepEqual([0, 30, 31, 60, 61, 90, 91, 400].map(faixaIdade), ['RECENTE', 'RECENTE', 'INTERMEDIARIO', 'INTERMEDIARIO', 'ANTIGO', 'ANTIGO', 'PARADO', 'PARADO']);
  assert.deepEqual([0, 29, 30, 59, 60, 89, 90, 200].map(marcoAlerta), [0, 0, 30, 30, 60, 60, 90, 90]);
  assert.equal(diasDesde(Date.now() - 45 * DIA - 1000), 45);
});

test('inventário: faltante, excedente, não esperado e danificado', () => {
  assert.equal(divergencia({ itemTipo: 'APARELHO', esperado: 1, contado: 0 }), 'FALTANTE');
  assert.equal(divergencia({ itemTipo: 'APARELHO', esperado: 1, contado: 1 }), 'OK');
  assert.equal(divergencia({ itemTipo: 'APARELHO', esperado: 0, contado: 1, naoEsperado: true }), 'NAO_ESPERADO');
  assert.equal(divergencia({ itemTipo: 'ACESSORIO', esperado: 5, contado: 7 }), 'EXCEDENTE');
  assert.equal(divergencia({ itemTipo: 'APARELHO', esperado: 1, contado: 1, danificado: true }), 'DANIFICADO');
  const r = resumoInventario([{ itemTipo: 'ACESSORIO', esperado: 5, contado: 3 }, { itemTipo: 'ACESSORIO', esperado: 2, contado: 4 }, { itemTipo: 'APARELHO', esperado: 1, contado: 1 }]);
  assert.equal(r.FALTANTE, 1); assert.equal(r.EXCEDENTE, 1); assert.equal(r.OK, 1); assert.equal(r.unidadesFaltantes, 2); assert.equal(r.unidadesExcedentes, 2);
});

test('reposição pelo histórico de vendas', () => {
  assert.deepEqual(sugestaoReposicao(30, 30, 4, 15), { mediaDia: 1, necessario: 15, sugerido: 11 });
  assert.deepEqual(sugestaoReposicao(0, 30, 4, 15), { mediaDia: 0, necessario: 0, sugerido: 0 });
  assert.equal(sugestaoReposicao(10, 30, 50, 15).sugerido, 0);
});

test('transferência: só avança pelas etapas na ordem', () => {
  assert.ok(podeIr('SOLICITADA', 'APROVADA')); assert.ok(!podeIr('SOLICITADA', 'EM_TRANSITO'));
  assert.ok(!podeIr('EM_TRANSITO', 'CANCELADA'), 'em trânsito não se cancela: precisa ser recebida (com divergência, se houver)');
  assert.ok(!podeIr('RECEBIDA', 'SOLICITADA'));
});

test('reserva reduz o disponível', () => { assert.equal(disponivel(10, 3), 7); assert.equal(disponivel(2, 5), 0); });
