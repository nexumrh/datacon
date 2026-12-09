import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imeiValido, MOV_APARELHO, novoSaldo, termosBusca, STATUS_APARELHO } from '../lib/estoque';
import { code128B, PADROES_128 } from '../lib/code128';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const ZX = require('@zxing/library');

test('IMEI: Luhn', () => {
  assert.equal(imeiValido('490154203237518'), true);
  assert.equal(imeiValido('49-015420-323751-8'), true);
  assert.equal(imeiValido('490154203237519'), false);
  assert.equal(imeiValido('111111111111111'), false);
  assert.equal(imeiValido('49015420323751'), false);
});

test('estados do aparelho: só transições válidas', () => {
  for (const m of Object.values(MOV_APARELHO)) for (const s of [...m.de, m.para]) assert.ok(STATUS_APARELHO.includes(s));
  assert.ok(!MOV_APARELHO.DANIFICADO.de.includes('VENDIDO'), 'aparelho vendido não vira danificado por movimentação manual');
  assert.ok(MOV_APARELHO.AJUSTE_DISPONIVEL.aprovar, 'voltar um perdido para o estoque exige aprovação');
  assert.ok(Object.values(MOV_APARELHO).every((m) => !m.de.includes('VENDIDO') && !m.de.includes('RESERVADO')));
});

test('saldo de acessórios nunca fica negativo', () => {
  assert.equal(novoSaldo(5, 'COMPRA', 3), 8);
  assert.equal(novoSaldo(5, 'SAIDA', 3), 2);
  assert.equal(novoSaldo(5, 'SAIDA', -3), 2);
  assert.equal(novoSaldo(2, 'PERDIDO', 3), null);
  assert.equal(novoSaldo(2, 'AJUSTE', -2), 0);
  assert.equal(novoSaldo(2, 'AJUSTE', -3), null);
  assert.equal(novoSaldo(2, 'AJUSTE', 4), 6);
  assert.equal(novoSaldo(2, 'SAIDA', 0), null);
  assert.equal(novoSaldo(2, 'SAIDA', 1.5), 0.5); // fração (kg, litro): a regra de unidade inteira fica na movimentação
  assert.equal(novoSaldo(2, 'SAIDA', 1.0005), null);
  assert.equal(novoSaldo(2, 'INVENTADO', 1), null);
});

test('busca sem acento e minúscula', () => assert.equal(termosBusca('Película', 'iPhone 15', 'PEL-00001'), 'pelicula iphone 15 pel-00001'));

test('Code 128: tabela com 11 módulos por símbolo', () => {
  assert.equal(PADROES_128.length, 107);
  PADROES_128.forEach((p, i) => assert.equal(p.split('').reduce((a, b) => a + Number(b), 0), i === 106 ? 13 : 11, `símbolo ${i}`));
});

test('Code 128: o código gerado é lido por um leitor independente (ZXing)', () => {
  for (const texto of ['APA-00001', 'CAP-00042', 'PEL-12345', 'ACE-00007', '490154203237518']) {
    const { larguras } = code128B(texto);
    const row = new ZX.BitArray(10 * 2 + larguras.reduce((a: number, b: number) => a + b, 0));
    let x = 10;
    larguras.forEach((w: number, i: number) => { if (i % 2 === 0) for (let k = 0; k < w; k++) row.set(x + k); x += w; });
    const r = new ZX.Code128Reader().decodeRow(0, row, new Map());
    assert.equal(r.getText(), texto);
  }
});
