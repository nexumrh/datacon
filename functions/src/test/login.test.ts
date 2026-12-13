import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tipoDeLogin } from '../lib/login';

test('login: CNPJ da empresa, CPF, matrícula e e-mail no mesmo campo', () => {
  assert.deepEqual(tipoDeLogin('11.222.333/0001-81'), { tipo: 'CNPJ', valor: '11222333000181' });
  assert.deepEqual(tipoDeLogin('529.982.247-25'), { tipo: 'CPF', valor: '52998224725' });
  assert.deepEqual(tipoDeLogin('M5866106'), { tipo: 'MATRICULA', valor: 'M5866106' });
  assert.deepEqual(tipoDeLogin('5866106'), { tipo: 'MATRICULA', valor: 'M5866106' });
  assert.deepEqual(tipoDeLogin('m 586.6106'), { tipo: 'MATRICULA', valor: 'M5866106' });
  assert.deepEqual(tipoDeLogin(' Dono@Loja.com '), { tipo: 'EMAIL', valor: 'dono@loja.com' });
});

test('login: o que não é login válido', () => {
  for (const x of ['', '123', '111.111.111-11', '11.111.111/1111-11', 'abc', 'dono@', '123456789', 'M123']) assert.equal(tipoDeLogin(x).tipo, 'INVALIDO', x);
});
