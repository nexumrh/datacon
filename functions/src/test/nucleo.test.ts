import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpfValido, cnpjValido, emailDoCpf, codigo, soDigitos } from '../lib/valida';
import { pode, limparOverrides, podeCadastrarPapel } from '../lib/perms';
import { GENESE, RegistroAuditoria, hashDo, verificarCadeia } from '../lib/cadeia';

test('CPF e CNPJ', () => {
  assert.equal(cpfValido('529.982.247-25'), true);
  assert.equal(cpfValido('529.982.247-24'), false);
  assert.equal(cpfValido('111.111.111-11'), false);
  assert.equal(cnpjValido('11.222.333/0001-81'), true);
  assert.equal(cnpjValido('11.222.333/0001-80'), false);
  assert.equal(emailDoCpf('529.982.247-25'), '52998224725@cpf.datacon.app');
  assert.equal(codigo('APA', 1), 'APA-00001');
  assert.equal(codigo('TENANT', 12, 4), 'TENANT-0012');
  assert.equal(soDigitos(null), '');
});

test('matriz: vendedor não cancela nem exclui protocolo, nem com override', () => {
  assert.equal(pode('VENDEDOR', 'vendas.cadastrar'), true);
  assert.equal(pode('VENDEDOR', 'financeiro.ver'), false);
  assert.equal(pode('VENDEDOR', 'protocolos.cancelar', { VENDEDOR: { 'protocolos.cancelar': true } }), false);
  assert.equal(pode('VENDEDOR', 'financeiro.ver', { VENDEDOR: { 'financeiro.ver': true } }), false);
});

test('matriz: gerente só cancela com autorização específica', () => {
  assert.equal(pode('GERENTE', 'protocolos.cancelar'), false);
  assert.equal(pode('GERENTE', 'protocolos.cancelar', { GERENTE: { 'protocolos.cancelar': true } }), true);
  assert.equal(pode('GERENTE', 'estoque.ver', { GERENTE: { 'estoque.ver': false } }), false);
});

test('matriz: auditoria é imutável para todos, inclusive o administrador', () => {
  assert.equal(pode('ADMIN', 'auditoria.ver'), true);
  assert.equal(pode('ADMIN', 'auditoria.alterar'), false);
  assert.equal(pode('ADMIN', 'auditoria.excluir'), false);
});

test('matriz: papéis desconhecidos e da plataforma não têm nada', () => {
  assert.equal(pode('OWNER', 'vendas.ver'), false);
  assert.equal(pode('SUPORTE', 'estoque.ver'), false);
  assert.equal(pode('', 'vendas.ver'), false);
});

test('overrides recebidos do navegador são saneados', () => {
  const o = limparOverrides({ ADMIN: { 'vendas.ver': false }, VENDEDOR: { 'protocolos.cancelar': true, 'estoque.alterar': true, 'xx.ver': true, 'vendas.voar': true }, HACKER: { 'vendas.ver': true } });
  assert.deepEqual(o, { VENDEDOR: { 'estoque.alterar': true } });
});

test('só o administrador cadastra gerentes e vendedores', () => {
  assert.equal(podeCadastrarPapel('GERENTE', 'VENDEDOR'), false);
  assert.equal(podeCadastrarPapel('GERENTE', 'GERENTE'), false);
  assert.equal(podeCadastrarPapel('GERENTE', 'ADMIN'), false);
  assert.equal(podeCadastrarPapel('VENDEDOR', 'VENDEDOR'), false);
  assert.equal(podeCadastrarPapel('ADMIN', 'GERENTE'), true);
});

function cadeia(n: number): RegistroAuditoria[] {
  const l: RegistroAuditoria[] = []; let prev = GENESE;
  for (let i = 1; i <= n; i++) {
    const r: RegistroAuditoria = { seq: i, em: 1000 + i, escopo: 'tenants/TENANT-0001', operacao: 'Teste ' + i, uid: 'u', antes: { v: i - 1 }, depois: { v: i }, prevHash: prev };
    r.hash = hashDo(r); prev = r.hash; l.push(r);
  }
  return l;
}

test('auditoria: cadeia íntegra', () => assert.deepEqual(verificarCadeia(cadeia(5)), { ok: true, total: 5 }));

test('auditoria: alteração de conteúdo é detectada', () => {
  const l = cadeia(5); (l[2].depois as any).v = 999;
  const r = verificarCadeia(l); assert.equal(r.ok, false); assert.equal(r.quebraEm, 3);
});

test('auditoria: exclusão no meio é detectada', () => {
  const l = cadeia(5); l.splice(1, 1);
  const r = verificarCadeia(l); assert.equal(r.ok, false); assert.equal(r.quebraEm, 2);
});

test('auditoria: registro refeito com hash recalculado também é detectado pelo encadeamento', () => {
  const l = cadeia(4); (l[1] as any).operacao = 'forjado'; l[1].hash = hashDo(l[1]);
  const r = verificarCadeia(l); assert.equal(r.ok, false); assert.equal(r.quebraEm, 3);
});

test('auditoria: hash não depende da ordem dos campos', () => {
  const a: RegistroAuditoria = { seq: 1, em: 1, escopo: 'x', operacao: 'o', uid: 'u', depois: { b: 1, a: 2 }, prevHash: GENESE };
  const b: RegistroAuditoria = { prevHash: GENESE, uid: 'u', operacao: 'o', escopo: 'x', em: 1, seq: 1, depois: { a: 2, b: 1 } };
  assert.equal(hashDo(a), hashDo(b));
});
