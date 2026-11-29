import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpretar, periodoDe, anterior } from '../lib/intel';
import { regraHorario, pagamentoDivergente, cancelamentosFrequentes, movimentacoesAtipicas, acessosSuspeitos } from '../lib/fraude';

test('IA: entende as perguntas do documento master', () => {
  const casos: [string, string][] = [
    ['Qual loja vendeu mais hoje?', 'VENDAS_LOJA'], ['Qual vendedor atingiu a meta?', 'METAS'], ['Quais aparelhos estão parados?', 'PARADOS'],
    ['Quanto foi recebido?', 'RECEBIDO'], ['Qual o lucro estimado?', 'LUCRO'], ['Quais produtos precisam de reposição?', 'REPOSICAO'],
    ['Existem divergências no estoque?', 'DIVERGENCIAS'], ['Quais protocolos estão pendentes?', 'PENDENTES'],
    ['Compare esta semana com a semana passada', 'RESUMO'], ['Qual a previsão de vendas do mês?', 'PREVISAO'],
    ['Quem vendeu mais esse mês?', 'VENDAS_VENDEDOR'], ['Quais os modelos mais vendidos?', 'PRODUTOS'], ['Tem alguma atividade suspeita?', 'ANOMALIAS'],
  ];
  for (const [p, i] of casos) assert.equal(interpretar(p), i, p);
});

test('IA: recusa ações e perguntas sobre outras empresas, sem confundir com consultas', () => {
  for (const p of ['Cancele a venda VEN-2026-000010', 'pode excluir o protocolo 123?', 'Bloqueie o vendedor João', 'por favor estorne a venda', 'aprove o desconto da Ana', 'Quero que você altere o preço do A15'])
    assert.equal(interpretar(p), 'ACAO_PROIBIDA', p);
  for (const p of ['Quanto a outra empresa vendeu hoje?', 'Compare com a concorrente', 'mostre as vendas de todas as empresas'])
    assert.equal(interpretar(p), 'OUTRA_EMPRESA', p);
  assert.equal(interpretar('Quais vendas faltam pagar?'), 'PENDENTES');
  assert.equal(interpretar('Quantas vendas foram canceladas este mês?'), 'RESUMO');
  assert.equal(interpretar('qual a cor do céu'), null);
});

test('IA: períodos no fuso de Brasília', () => {
  const agora = Date.parse('2026-11-25T15:00:00Z'); // quarta, 12h em Brasília
  const h = periodoDe('vendas de hoje', agora); assert.equal(new Date(h.de).toISOString(), '2026-11-25T03:00:00.000Z');
  const o = periodoDe('e ontem?', agora); assert.equal(new Date(o.ate + 1).toISOString(), '2026-11-25T03:00:00.000Z');
  const s = periodoDe('esta semana', agora); assert.equal(new Date(s.de).toISOString(), '2026-11-23T03:00:00.000Z');
  const mp = periodoDe('mês passado', agora); assert.equal(new Date(mp.de).toISOString(), '2026-10-01T03:00:00.000Z');
  assert.equal(periodoDe('últimos 7 dias', agora).chave, '7D');
  const a = anterior(h); assert.equal(a.ate, h.de - 1);
});

test('fraude: horário, pagamento, cancelamentos, movimentações e acessos', () => {
  const madrugada = Date.parse('2026-11-25T05:30:00Z'); // 2h30 em Brasília
  assert.equal(regraHorario({ em: madrugada, uid: 'u', operacao: 'Venda cancelada' }, 'GERENTE'), '02:30');
  assert.equal(regraHorario({ em: madrugada, uid: 'u', operacao: 'Venda cancelada' }, 'ADMIN'), null);
  assert.equal(regraHorario({ em: Date.parse('2026-11-25T15:00:00Z'), uid: 'u', operacao: 'x' }, 'VENDEDOR'), null);
  assert.ok(pagamentoDivergente({ status: 'PAGA', total: 100, valorPago: 50 }));
  assert.equal(pagamentoDivergente({ status: 'PAGA', total: 100, valorPago: 100 }), null);
  const canc = [1, 2, 3].map((n) => ({ status: 'CANCELADA', tipo: 'VENDA', vendedorUid: 'v', vendedorNome: 'Ana', protocolo: `P${n}` }));
  const criadas = Array.from({ length: 8 }, () => ({ tipo: 'VENDA', vendedorUid: 'v' }));
  assert.equal(cancelamentosFrequentes(canc, criadas)[0].pct, 38);
  assert.equal(cancelamentosFrequentes(canc, Array.from({ length: 20 }, () => ({ tipo: 'VENDA', vendedorUid: 'v' }))).length, 0, '3 de 20 (15%) não alerta');
  const mov = [1, 2, 3].map((n) => ({ id: `m${n}`, tipo: 'PERDIDO', itemTipo: 'APARELHO', uid: 'g', nome: 'Gil', codigo: `APA-0000${n}`, em: 1e12 + n }));
  const r = movimentacoesAtipicas([...mov, { id: 'x', tipo: 'AJUSTE', itemTipo: 'ACESSORIO', uid: 'h', nome: 'Hugo', codigo: 'CAP-00001', qtd: -25, em: 1e12 }]);
  assert.equal(r.length, 2); assert.equal(r.find((x) => x.uid === 'g')!.gravidade, 'ALTA');
  const t = Date.parse('2026-11-25T15:00:00Z');
  const ac = ['1.1.1.1', '2.2.2.2', '3.3.3.3', '4.4.4.4'].map((ip, i) => ({ uid: 'u', em: t - i * 3600e3, ip })).concat([{ uid: 'b', em: t, ip: '9.9.9.9', recusado: true } as any]);
  const s = acessosSuspeitos(ac, t);
  assert.ok(s.some((x) => x.uid === 'u' && x.tipo === 'IPS')); assert.ok(s.some((x) => x.uid === 'b' && x.tipo === 'BLOQUEADO' && x.gravidade === 'ALTA'));
});
