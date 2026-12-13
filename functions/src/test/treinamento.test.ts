import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CURSO_PAPEL, CURSO_LINK, MODULOS_EMPRESA, moduloPorId, moduloPublico, pendentes, corrigir, telasVistas, senhaLink, codigoLink, MS_MINIMO_POR_PASSO } from '../lib/treinamento';
import { MODULOS } from '../lib/treinamentoConteudo';

test('cursos: cada papel faz os módulos pedidos e todos existem', () => {
  assert.deepEqual(CURSO_PAPEL.VENDEDOR, ['vendedor', 'caixa']);
  assert.deepEqual(CURSO_PAPEL.GERENTE, ['gerente', 'caixa', 'vendedor']);
  assert.deepEqual(CURSO_PAPEL.ADMIN, ['admin', 'gerente', 'vendedor', 'caixa']);
  for (const ids of [...Object.values(CURSO_PAPEL), ...Object.values(CURSO_LINK).map((c) => c.modulos)]) for (const id of ids) assert.ok(moduloPorId(id), id);
  for (const id of MODULOS_EMPRESA) assert.ok(moduloPorId(id));
});

test('conteúdo: ids únicos, prova com resposta válida e texto em cada tela', () => {
  for (const m of MODULOS) {
    const ids = m.passos.map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length, m.id);
    assert.ok(m.passos.length >= 8 && m.quiz.length >= 5, m.id);
    for (const p of m.passos) assert.ok(p.texto.length > 60 && !/[—–]/.test(p.texto), `${m.id}/${p.id}`);
    for (const q of m.quiz) assert.ok(q.c >= 0 && q.c < q.o.length, `${m.id}: ${q.p}`);
  }
});

test('módulo público não leva as respostas', () => {
  const pub = moduloPublico(moduloPorId('vendedor')!);
  assert.ok(pub.quiz.every((q: any) => !('c' in q)));
});

test('correção: 70% aprova, abaixo reprova', () => {
  const m = moduloPorId('caixa')!;
  const certas = m.quiz.map((q) => q.c);
  assert.deepEqual(corrigir(m, certas), { nota: 100, aprovado: true, erradas: [] });
  const umaErrada = [...certas]; umaErrada[0] = (certas[0] + 1) % m.quiz[0].o.length;
  assert.equal(corrigir(m, umaErrada).aprovado, true);
  const duas = [...umaErrada]; duas[1] = (certas[1] + 1) % m.quiz[1].o.length;
  assert.equal(corrigir(m, duas).aprovado, false);
  assert.equal(corrigir(m, 'lixo').nota, 0);
});

test('telas vistas: todas e com tempo mínimo', () => {
  const m = moduloPorId('caixa')!, agora = 10_000_000;
  assert.equal(telasVistas(m, {}, agora).ok, false);
  const rapido = Object.fromEntries(m.passos.map((p) => [p.id, agora - 1000]));
  assert.equal(telasVistas(m, rapido, agora).ok, false);
  const certo = Object.fromEntries(m.passos.map((p) => [p.id, agora - m.passos.length * MS_MINIMO_POR_PASSO - 1]));
  assert.equal(telasVistas(m, certo, agora).ok, true);
});

test('pendentes e senha/código do link', () => {
  assert.deepEqual(pendentes({ modulos: { vendedor: { nota: 80, aprovado: true, em: 1 } } }, CURSO_PAPEL.VENDEDOR), ['caixa']);
  assert.deepEqual(pendentes(undefined, ['a']), ['a']);
  const b = new Uint8Array(16).map((_, i) => i * 37);
  assert.equal(senhaLink(b).length, 10);
  assert.match(codigoLink(b), /^TR-[A-Z2-9]{8}$/);
});

test('links da equipe da empresa usam o curso do papel e levam o código no endereço', async () => {
  const { cursoDoPapel, enderecoLink, CURSOS_EQUIPE } = await import('../lib/treinamento');
  assert.equal(cursoDoPapel('VENDEDOR'), 'VENDEDOR');
  assert.equal(cursoDoPapel('FINANCEIRO'), null);
  for (const k of ['VENDEDOR', 'GERENTE', 'ADMIN', 'CAIXA']) assert.deepEqual(CURSO_LINK[k].modulos, CURSO_PAPEL[k]);
  assert.deepEqual(CURSOS_EQUIPE, ['SOLUTION', 'TECNICO', 'MASTER']);
  assert.equal(enderecoLink('https://x.io/T', 'TR-AB'), 'https://x.io/T/?codigo=TR-AB');
  assert.equal(enderecoLink('https://x.io/T/', 'TR-AB'), 'https://x.io/T/?codigo=TR-AB');
});
