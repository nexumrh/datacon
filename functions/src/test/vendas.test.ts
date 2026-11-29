import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'crypto';
import { totais, limiteDesconto, validarPagamentos, cpfMascarado, elegivelCancelamentoAdm } from '../lib/vendas';
import { cifrar, decifrar, hashBusca } from '../lib/cifra';

test('totais com desconto por item e geral', () => {
  assert.deepEqual(totais([{ precoUnit: 1000, qtd: 1, desconto: 50 }, { precoUnit: 40, qtd: 2 }], 30), { subtotal: 1080, descontoTotal: 80, total: 1000, descontoPct: 7.41 });
  assert.equal(totais([{ precoUnit: 10, qtd: 1 }], 50).total, 0, 'desconto nunca deixa negativo');
});

test('limite de desconto por perfil', () => {
  const cfg = { descontoMaxVendedorPct: 5, descontoMaxGerentePct: 10 };
  assert.equal(limiteDesconto('VENDEDOR', cfg), 5); assert.equal(limiteDesconto('GERENTE', cfg), 10); assert.equal(limiteDesconto('ADMIN', cfg), 100);
  assert.equal(limiteDesconto('CAIXA', {}), 0);
});

test('pagamentos: formas, parcelas e soma', () => {
  assert.equal(validarPagamentos([{ forma: 'PIX', valor: 500 }, { forma: 'CREDITO', valor: 500, parcelas: 10 }], 1000, 12), null);
  assert.match(validarPagamentos([{ forma: 'CREDITO', valor: 1000, parcelas: 12 }], 1000, 10)!, /até 10x/);
  assert.match(validarPagamentos([{ forma: 'PIX', valor: 900 }], 1000, 12)!, /soma/);
  assert.match(validarPagamentos([{ forma: 'BITCOIN', valor: 1000 }], 1000, 12)!, /inválida/);
  assert.match(validarPagamentos([{ forma: 'DEBITO', valor: 1000, parcelas: 2 }], 1000, 12)!, /parcelas/);
  assert.match(validarPagamentos([{ forma: 'CREDITO_TROCA', valor: 1000 }], 1000, 12)!, /inválida/, 'crédito de troca só pelo servidor');
});

test('CPF mascarado', () => assert.equal(cpfMascarado('52998224725'), '***.982.***-25'));

test('cancelamento administrativo só em ordem aberta, sem pagamento e sem nota', () => {
  assert.equal(elegivelCancelamentoAdm({ status: 'AGUARDANDO_PAGAMENTO' }), null);
  assert.match(elegivelCancelamentoAdm({ status: 'PAGA' })!, /não está aberta/);
  assert.match(elegivelCancelamentoAdm({ status: 'AGUARDANDO_PAGAMENTO', pagamentosConfirmados: 1 })!, /pagamento/);
  assert.match(elegivelCancelamentoAdm({ status: 'ORCAMENTO', notaFiscal: { chave: 'x' } })!, /fiscal/);
});

test('cifra: ida e volta, adulteração detectada, chave errada falha', () => {
  const k = randomBytes(32), d = { cpf: '52998224725', telefone: '45999990000' };
  const c = cifrar(k, d);
  assert.ok(!c.ct.includes('5299822'));
  assert.deepEqual(decifrar(k, c), d);
  assert.throws(() => decifrar(randomBytes(32), c));
  const ad = { ...c, ct: Buffer.from(Buffer.from(c.ct, 'base64').map((b, i) => (i === 0 ? b ^ 1 : b))).toString('base64') };
  assert.throws(() => decifrar(k, ad));
  assert.equal(hashBusca(k, '52998224725'), hashBusca(k, '52998224725'));
  assert.notEqual(hashBusca(k, '52998224725'), hashBusca(randomBytes(32), '52998224725'), 'o código de busca depende da chave da empresa');
});
