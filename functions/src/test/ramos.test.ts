import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RAMOS, ramoDe, perfilRamo, qtdValida, fracionada, receitaValida } from '../lib/ramos';
import { novoSaldo } from '../lib/estoque';

test('ramo: empresas antigas viram CELULARES; valores inválidos também', () => {
  assert.equal(ramoDe(undefined), 'CELULARES');
  assert.equal(ramoDe('XYZ'), 'CELULARES');
  assert.equal(ramoDe('FARMACIA'), 'FARMACIA');
  assert.equal(perfilRamo('RESTAURANTE').restaurante, true);
  assert.equal(perfilRamo('ROUPAS').imei, false);
  assert.equal(Object.keys(RAMOS).length, 6);
});

test('quantidade fracionada só em KG, L e M', () => {
  assert.equal(fracionada('KG'), true);
  assert.equal(fracionada('UN'), false);
  assert.equal(qtdValida('1.2345', 'KG'), 1.235);
  assert.equal(qtdValida('2.7', 'UN'), 2);
  assert.equal(qtdValida('0', 'KG'), 0);
  assert.equal(qtdValida('0.0001', 'KG'), 0);
  assert.equal(qtdValida('5000', 'UN', 1000), 0);
});

test('saldo aceita fração com até 3 casas', () => {
  assert.equal(novoSaldo(2.5, 'SAIDA', 0.75), 1.75);
  assert.equal(novoSaldo(1, 'SAIDA', 1.5), null);
  assert.equal(novoSaldo(1, 'ENTRADA', 0.0001), null);
  assert.equal(novoSaldo(3, 'COMPRA', 2), 5);
});

test('receita de controlado', () => {
  const hoje = new Date().toISOString().slice(0, 10);
  assert.equal(receitaValida({ paciente: 'Ana Souza', prescritor: 'Dr. Paulo', registro: 'CRM 12345', data: hoje }).ok, true);
  assert.equal(receitaValida({ paciente: 'Ana', prescritor: 'Dr. Paulo', registro: 'CRM 12345', data: hoje }).ok, false);
  assert.equal(receitaValida({ paciente: 'Ana Souza', prescritor: 'Dr. Paulo', registro: '', data: hoje }).ok, false);
  assert.equal(receitaValida({ paciente: 'Ana Souza', prescritor: 'Dr. Paulo', registro: 'CRM 12345', data: '2020-01-01' }).ok, false);
});
