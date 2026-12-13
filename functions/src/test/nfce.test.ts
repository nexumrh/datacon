import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarNfce, validarNfce, cnpjEmitenteDe } from '../lib/nfce';

const cfg = { regime: 'SIMPLES' as const, cfopPadrao: '5102', ncm: { APARELHO: '85171300', CAPA: '39269090', PELICULA: '39199000', OUTRO: '85044010' } };
const v = { subtotal: 1100, descontoGeral: 20, descontoTotal: 70, total: 1030, itens: [{ itemId: 'a', itemTipo: 'APARELHO', codigo: 'APA-00001', descricao: 'Galaxy A15', imei: '490154203237518', qtd: 1, precoUnit: 1000, desconto: 50 }, { itemId: 'b', itemTipo: 'ACESSORIO', codigo: 'CAP-00001', descricao: 'Capa', qtd: 2, precoUnit: 50, desconto: 0 }],
  pagamentos: [{ forma: 'DINHEIRO', valor: 30, troco: 20 }, { forma: 'CREDITO', valor: 1000, parcelas: 10 }] };

test('NFC-e: itens, NCM por tipo, descontos e pagamentos', () => {
  const n = montarNfce(v, '11.222.333/0001-81', cfg, { b: { tipo: 'CAPA' } }, '529.982.247-25');
  assert.equal(n.items[0].codigo_ncm, '85171300'); assert.equal(n.items[1].codigo_ncm, '39269090');
  assert.equal(n.items[0].icms_situacao_tributaria, '102');
  assert.match(String(n.items[0].descricao), /IMEI 490154203237518/);
  const desc = n.items.reduce((s: number, i: any) => s + i.valor_desconto, 0), bruto = n.items.reduce((s: number, i: any) => s + i.valor_bruto, 0);
  assert.equal(Math.round((bruto - desc) * 100) / 100, 1030, 'total da nota = total da venda');
  assert.deepEqual(n.formas_pagamento.map((p: any) => p.forma_pagamento), ['01', '03']);
  assert.equal(n.formas_pagamento[0].valor_pagamento, 50); assert.equal(n.valor_troco, 20);
  assert.equal(n.cpf_destinatario, '52998224725'); assert.equal(validarNfce(n), null);
  assert.match(validarNfce(montarNfce(v, '', cfg, {}))!, /CNPJ/);
});

// 13/12: loja sem CNPJ (caso real: a empresa tem CNPJ do cadastro, a loja criada no primeiro acesso não)
test('NFC-e: CNPJ do emitente vem da loja ou, com uma loja só, da empresa', () => {
  const emp = '11.222.333/0001-81';
  assert.deepEqual(cnpjEmitenteDe({ nome: 'Centro', cnpj: '11444777000161' }, 3, emp), { cnpj: '11444777000161', origem: 'LOJA', problema: null });
  assert.deepEqual(cnpjEmitenteDe({ nome: 'facilita cell', cnpj: null }, 1, emp), { cnpj: '11222333000181', origem: 'EMPRESA', problema: null });
  const varias = cnpjEmitenteDe({ nome: 'Filial 2', cnpj: null }, 2, emp);
  assert.equal(varias.cnpj, null); assert.match(varias.problema!, /loja Filial 2/); assert.match(varias.problema!, /menu Lojas/); assert.match(varias.problema!, /11\.222\.333\/0001-81/);
  assert.doesNotMatch(varias.problema!, /Configurações/);
  const semEmp = cnpjEmitenteDe({ nome: 'Única', cnpj: '' }, 1, null);
  assert.equal(semEmp.cnpj, null); assert.match(semEmp.problema!, /menu Lojas/); assert.doesNotMatch(semEmp.problema!, /CNPJ da empresa:/);
  assert.match(cnpjEmitenteDe({ nome: 'X', cnpj: '12345678000100' }, 1, emp).problema || 'usa empresa', /não é válido|usa empresa/);
});
test('NFC-e: falta de NCM diz o item e onde preencher; tipo desconhecido usa o NCM de outros', () => {
  const semOutro = { ...cfg, ncm: { ...cfg.ncm, OUTRO: '' } };
  const n = montarNfce(v, '11222333000181', semOutro, { b: { tipo: 'CARREGADOR' } });
  assert.match(validarNfce(n)!, /Item 2 \(Capa\): falta o NCM.*Configurações > Nota fiscal/);
  assert.equal(montarNfce(v, '11222333000181', cfg, { b: { tipo: 'CARREGADOR' } }).items[1].codigo_ncm, '85044010');
});
