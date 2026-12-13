import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseDe, confirmacaoEsperada, protegidos, tidDe } from '../contasTeste';

test('contas de teste: Admin Master, SOLUTION e os logins do Minhas Metas deles ficam protegidos', () => {
  const contas = [{ uid: 'A', customClaims: { plat: 'OWNER' } }, { uid: 'mm_A', customClaims: { metasMaster: true } }, { uid: 'S', customClaims: { plat: 'SUPORTE' } }, { uid: 'V' }, { uid: 'mm_V' }];
  const p = protegidos('A', ['S'], contas);
  for (const u of ['A', 'mm_A', 'S', 'mm_S']) assert.ok(p.has(u), u);
  assert.ok(!p.has('V') && !p.has('mm_V'));
});

test('contas de teste: confirmação, conta base e empresa do documento', () => {
  assert.equal(confirmacaoEsperada(3), 'APAGAR 3');
  assert.equal(baseDe('mm_X1'), 'X1'); assert.equal(baseDe('X1'), 'X1');
  assert.equal(tidDe({ path: 'tenants/T-1/membros/U' }), 'T-1'); assert.equal(tidDe({ path: 'plataforma/x/membros/U' }), '');
});
