import { test } from 'node:test';
import assert from 'node:assert/strict';
import { desligado, metasDesligadasEm, treinoDesligadoEm, validarPedidoRecurso, mensagemMetas, CAMPO_RECURSO } from '../lib/recursos';

const doc = (d: Record<string, any>) => ({ get: (c: string) => c.split('.').reduce((o: any, k) => (o == null ? undefined : o[k]), d) });

test('recursos: ligado quando o campo não existe ou é null; desligado guarda motivo, quem e quando', () => {
  assert.equal(metasDesligadasEm(doc({})), false);
  assert.equal(treinoDesligadoEm(doc({ treinoDesligado: null })), false);
  assert.equal(metasDesligadasEm(null), false);
  const t = doc({ mmDesligado: { motivo: 'Empresa não quer', por: 'Wev', porUid: 'u1', em: 10 } });
  assert.equal(metasDesligadasEm(t), true);
  assert.equal(treinoDesligadoEm(t), false);
  assert.deepEqual(desligado(t, 'MINHAS_METAS'), { motivo: 'Empresa não quer', por: 'Wev', porUid: 'u1', em: 10 });
  // valor estranho não desliga
  assert.equal(metasDesligadasEm(doc({ mmDesligado: true })), false);
  assert.equal(CAMPO_RECURSO.TREINAMENTO, 'treinoDesligado');
});

test('recursos: pedido do Admin Master exige recurso conhecido, ligar/desligar e motivo', () => {
  assert.ok('erro' in validarPedidoRecurso({ recurso: 'OUTRO', ligado: false, motivo: 'abc' }));
  assert.ok('erro' in validarPedidoRecurso({ recurso: 'TREINAMENTO', ligado: 'sim', motivo: 'abc' }));
  assert.ok('erro' in validarPedidoRecurso({ recurso: 'TREINAMENTO', ligado: false, motivo: '  a ' }));
  assert.ok('erro' in validarPedidoRecurso({ recurso: 'MINHAS_METAS', ligado: true }));
  assert.deepEqual(validarPedidoRecurso({ recurso: 'MINHAS_METAS', ligado: false, motivo: '  não   quer  ' }), { recurso: 'MINHAS_METAS', ligado: false, motivo: 'não quer' });
  const longo = validarPedidoRecurso({ recurso: 'TREINAMENTO', ligado: true, motivo: 'x'.repeat(500) }) as any;
  assert.equal(longo.motivo.length, 300);
});

test('recursos: mensagem do Minhas Metas para copiar (com e sem link de criar senha)', () => {
  const com = mensagemMetas({ nome: 'Ana Souza', empresaNome: 'Loja X', matricula: '1234567', url: 'https://x/metas/', link: 'https://x/metas/#primeiro=1234567.tok', diasLink: 7 });
  assert.match(com, /^Ana, o seu acesso ao Minhas Metas \(Loja X\) está liberado\./);
  assert.match(com, /#primeiro=1234567\.tok/);
  assert.match(com, /Login: 1234567/);
  assert.doesNotMatch(com, /Endereço:/);
  const sem = mensagemMetas({ nome: '', matricula: '7654321', url: 'https://x/metas/' });
  assert.match(sem, /Endereço: https:\/\/x\/metas\//);
  assert.doesNotMatch(sem, /primeiro=/);
  assert.doesNotMatch(com + sem, /[—–]/);
});
