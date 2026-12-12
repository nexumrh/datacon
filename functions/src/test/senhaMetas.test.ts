import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SENHA_PADRAO, hashSenha, senhaConfere, senhaNovaOk } from '../lib/senhaMetas';

test('senha do Minhas Metas: hash confere só com a senha certa', () => {
  const h = hashSenha(SENHA_PADRAO);
  assert.equal(senhaConfere('123456', h.sal, h.hash), true);
  assert.equal(senhaConfere('1234567', h.sal, h.hash), false);
  assert.equal(senhaConfere('123456', '', ''), false);
  assert.notEqual(hashSenha(SENHA_PADRAO).hash, h.hash);
});

test('senha nova: precisa ser da pessoa', () => {
  assert.match(String(senhaNovaOk('123456')), /123456/);
  assert.ok(senhaNovaOk('12345'));
  assert.ok(senhaNovaOk('111111'));
  assert.ok(senhaNovaOk('12345678'));
  assert.equal(senhaNovaOk('Metas@2027'), null);
  assert.equal(senhaNovaOk('loja7centro'), null);
});
