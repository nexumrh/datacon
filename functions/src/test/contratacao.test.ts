import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarContratacao, validarPrimeiroAcesso, senhaTemporaria } from '../lib/contratacao';
import { mensagem, linksDe } from '../lib/mensagens';

const CNPJ = '11222333000181';

test('contratação pelo site: só CNPJ, empresa, telefone e e-mail (e o aceite)', () => {
  const ok = validarContratacao({ cnpj: '11.222.333/0001-81', empresa: 'Loja Teste', telefone: '(44) 99999-0000', email: ' Dono@Exemplo.com ', aceiteTermos: true, plano: 'Profissional', ramo: 'CELULARES' });
  assert.ok(ok.ok); if (ok.ok) { assert.equal(ok.v.cnpj, CNPJ); assert.equal(ok.v.email, 'dono@exemplo.com'); assert.equal(ok.v.telefone, '44999990000'); }
  assert.ok(!validarContratacao({ cnpj: '11222333000182', empresa: 'X Y', telefone: '44999990000', email: 'a@b.com', aceiteTermos: true }).ok);
  assert.ok(!validarContratacao({ cnpj: CNPJ, empresa: 'Loja', telefone: '4499', email: 'a@b.com', aceiteTermos: true }).ok);
  assert.ok(!validarContratacao({ cnpj: CNPJ, empresa: 'Loja', telefone: '44999990000', email: 'sem-arroba', aceiteTermos: true }).ok);
  assert.ok(!validarContratacao({ cnpj: CNPJ, empresa: 'Loja', telefone: '44999990000', email: 'a@b.com' }).ok);
});

test('senha provisória: aleatória, 8 caracteres, com maiúscula, minúscula e número, sem 0/O/1/l', () => {
  const vistas = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const s = senhaTemporaria();
    assert.equal(s.length, 8); assert.match(s, /[A-Z]/); assert.match(s, /[a-z]/); assert.match(s, /[2-9]/); assert.doesNotMatch(s, /[0O1lI]/);
    assert.notEqual(s, '12345'); vistas.add(s);
  }
  assert.ok(vistas.size > 195);
});

test('primeiro acesso: nome, endereço, lojas e funcionários', () => {
  const base = { nome: 'Maria da Silva', endereco: { cep: '87000-000', logradouro: 'Rua A', numero: '10', bairro: 'Centro', cidade: 'Maringá', uf: 'pr' }, qtdLojas: 3, qtdFuncionarios: 5, lojas: ['Matriz', '', 'X'] };
  const r = validarPrimeiroAcesso(base);
  assert.ok(r.ok); if (r.ok) { assert.deepEqual(r.v.lojas, ['Matriz', 'Loja 2', 'Loja 3']); assert.equal(r.v.endereco.uf, 'PR'); assert.equal(r.v.endereco.cep, '87000000'); }
  const muitas = validarPrimeiroAcesso({ ...base, qtdLojas: 30, lojas: [] });
  assert.ok(muitas.ok); if (muitas.ok) assert.equal(muitas.v.lojas.length, 20);
  assert.ok(!validarPrimeiroAcesso({ ...base, nome: 'Maria' }).ok);
  assert.ok(!validarPrimeiroAcesso({ ...base, cpf: '12345678900' }).ok);
  assert.ok(!validarPrimeiroAcesso({ ...base, endereco: { ...base.endereco, logradouro: '' } }).ok);
  assert.ok(!validarPrimeiroAcesso({ ...base, qtdLojas: 0 }).ok);
  assert.ok(!validarPrimeiroAcesso({ ...base, qtdFuncionarios: undefined }).ok);
  assert.ok(validarPrimeiroAcesso({ ...base, qtdFuncionarios: 0 }).ok);
});

test('e-mails: a senha provisória só aparece no e-mail do cliente; o texto antigo continua igual', () => {
  const L = linksDe('https://exemplo.github.io/datacon/');
  const prov = mensagem('aprovada', L, { empresa: 'Loja', email: 'd@e.com', matricula: 'M1234567', acesso: 'PROVISORIA', senhaProvisoria: 'Ab3dEf7h' }).texto;
  assert.match(prov, /Senha provisória: Ab3dEf7h/); assert.match(prov, /1234567/); assert.match(prov, /primeiro acesso/);
  const enviado = mensagem('aprovada', L, { empresa: 'Loja', acesso: 'ENVIADO' }).texto;
  assert.doesNotMatch(enviado, /Senha provisória:/);
  const antigo = mensagem('aprovada', L, { empresa: 'Loja', matricula: 'M1234567' }).texto;
  assert.match(antigo, /senha que você criou no cadastro/);
  assert.match(mensagem('recebido', L, { acesso: 'SITE' }).texto, /senha provisória/);
  assert.match(mensagem('recebido', L, {}).texto, /senha que você criou/);
});
