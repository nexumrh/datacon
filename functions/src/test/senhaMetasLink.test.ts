import { test } from 'node:test';
import assert from 'node:assert/strict';
import { novoTokenPrimeiro, tokenMetasConfere, hashTokenMetas, PRIMEIRO_DIAS } from '../lib/senhaMetas';

test('link do primeiro acesso: código aleatório guardado só como hash, vale 7 dias', () => {
  const a = novoTokenPrimeiro(), b = novoTokenPrimeiro();
  assert.notEqual(a.token, b.token);
  assert.equal(a.hash, hashTokenMetas(a.token));
  assert.ok(!a.hash.includes(a.token));
  assert.ok(Math.abs(a.expira - (Date.now() + PRIMEIRO_DIAS * 864e5)) < 5000);
  assert.equal(tokenMetasConfere(a.token, a.hash), true);
  assert.equal(tokenMetasConfere(b.token, a.hash), false);
  assert.equal(tokenMetasConfere('', a.hash), false);
  assert.equal(tokenMetasConfere(a.token, ''), false);
});
