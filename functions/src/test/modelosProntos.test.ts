import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODELOS_EXTRA, CATEGORIAS_RESPOSTA, comCategoria, CATEGORIA_POR_ATALHO } from '../lib/modelosProntos';

test('Respostas prontas novas: atalhos válidos, sem repetir e com categoria conhecida', () => {
  const atalhos = MODELOS_EXTRA.map((m) => m.atalho);
  assert.equal(new Set(atalhos).size, atalhos.length);
  for (const m of MODELOS_EXTRA) {
    assert.match(m.atalho, /^[a-z0-9-]{1,20}$/);
    assert.ok(m.titulo.length >= 2 && m.titulo.length <= 60, m.titulo);
    assert.ok((CATEGORIAS_RESPOSTA as readonly string[]).includes(m.categoria || ''), m.atalho);
    assert.ok(!CATEGORIA_POR_ATALHO[m.atalho], `atalho já usado: ${m.atalho}`);
  }
  assert.equal(comCategoria([{ titulo: 'x', atalho: 'caixa', texto: 'y' }])[0].categoria, 'Caixa');
  assert.equal(comCategoria([{ titulo: 'x', atalho: 'novo-sem', texto: 'y' }])[0].categoria, 'Atendimento');
});
