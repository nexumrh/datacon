import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codigo, verificar, base32, deBase32, novoSegredo } from '../lib/totp';
test('TOTP: vetores do RFC 6238 e reuso bloqueado', () => {
  const sg = base32(Buffer.from('12345678901234567890'));
  assert.equal(sg, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.equal(codigo(sg, 1), '287082');            // T = 59 s
  assert.equal(codigo(sg, Math.floor(1111111109 / 30)), '081804');
  assert.equal(verificar(sg, '287082', 59000), 1);
  assert.equal(verificar(sg, '287082', 59000, 1), null, 'mesmo código não vale duas vezes');
  assert.equal(verificar(sg, '000000', 59000), null);
  assert.equal(deBase32(novoSegredo()).length, 20);
});
