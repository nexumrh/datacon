import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoriaItem, itensValidos, escolherRegra, calcularComissoes, situacaoCalculada, transicao, somarVenda, zerados, progressoMeta, bonusFaixa, diasDoMes, limitesMes, classificar, premiar, valorCriterio, Regra } from '../lib/comissoes';

const venda = (extra: any = {}) => ({
  status: 'PAGA', lojaId: 'L1', vendedorUid: 'v1', vendedorNome: 'Ana', gerenteUid: 'g1', gerenteNome: 'Gil', pagaEm: 1000,
  itens: [
    { itemTipo: 'APARELHO', itemId: 'a1', codigo: 'APA-000001', descricao: 'Samsung A15 128 GB', qtd: 1, precoUnit: 1000, desconto: 0, total: 1000 },
    { itemTipo: 'ACESSORIO', itemId: 'c1', codigo: 'CAP-000001', descricao: 'Capa A15', qtd: 2, precoUnit: 50, desconto: 0, total: 100 },
    { itemTipo: 'ACESSORIO', itemId: 'p1', codigo: 'PEL-000001', descricao: 'Película A15', qtd: 1, precoUnit: 30, desconto: 0, total: 30 },
  ],
  total: 1130, devolucoes: [], ...extra,
});
const R = (x: Partial<Regra>): Regra => ({ id: x.nome || 'r', nome: 'r', ativo: true, beneficiario: 'VENDEDOR', categoria: 'TODAS', calculo: 'PCT', valor: 1, ...x });

test('categoria pelo tipo e pelo prefixo do código', () => {
  assert.equal(categoriaItem({ itemTipo: 'APARELHO' }), 'APARELHO');
  assert.equal(categoriaItem({ itemTipo: 'ACESSORIO', codigo: 'CAP-000009' }), 'CAPA');
  assert.equal(categoriaItem({ itemTipo: 'ACESSORIO', codigo: 'PEL-000009' }), 'PELICULA');
  assert.equal(categoriaItem({ itemTipo: 'ACESSORIO', codigo: 'ACE-000009' }), 'ACESSORIO');
});

test('itens válidos: rateio do desconto geral, devolução fora, venda inválida não conta', () => {
  const v = venda({ total: 1017 }); // 10% de desconto geral
  const l = itensValidos(v);
  assert.equal(l.find((i) => i.itemId === 'a1')!.valor, 900);
  assert.equal(l.find((i) => i.itemId === 'c1')!.valor, 90);
  const dev = itensValidos(venda({ status: 'DEVOLVIDA_PARCIAL', devolucoes: [{ itens: [{ itemId: 'c1', qtd: 1 }] }] }));
  assert.equal(dev.find((i) => i.itemId === 'c1')!.qtd, 1);
  assert.equal(dev.find((i) => i.itemId === 'c1')!.valor, 50);
  for (const s of ['CANCELADA', 'PERDIDA', 'DEVOLVIDA', 'ORCAMENTO']) assert.deepEqual(itensValidos(venda({ status: s })), []);
});

test('regra mais específica ganha (pessoa > loja > marca > categoria) e vigência', () => {
  const it = itensValidos(venda())[0], ctx = { beneficiario: 'VENDEDOR', uid: 'v1', lojaId: 'L1', data: 1000 };
  const regras = [R({ nome: 'geral', valor: 1 }), R({ nome: 'aparelho', categoria: 'APARELHO', valor: 2 }), R({ nome: 'samsung', categoria: 'APARELHO', marca: 'samsung', valor: 3 }), R({ nome: 'loja', lojaId: 'L1', valor: 4 }), R({ nome: 'outra loja', lojaId: 'L2', valor: 9, uid: 'v1' })];
  assert.equal(escolherRegra(regras, it, ctx)!.nome, 'loja');
  assert.equal(escolherRegra([...regras, R({ nome: 'ana', uid: 'v1', valor: 5 })], it, ctx)!.nome, 'ana');
  assert.equal(escolherRegra([R({ nome: 'vencida', ate: 500 })], it, ctx), null);
  assert.equal(escolherRegra([R({ nome: 'inativa', ativo: false })], it, ctx), null);
  assert.equal(escolherRegra([R({ nome: 'gerente', beneficiario: 'GERENTE' })], it, ctx), null);
});

test('comissão de vendedor e gerente, com campanha somando por cima', () => {
  const regras = [R({ nome: '1% aparelho', categoria: 'APARELHO', valor: 1 }), R({ nome: 'R$ 5 por capa', categoria: 'CAPA', calculo: 'FIXO', valor: 5 }), R({ nome: 'gerente 0,5%', beneficiario: 'GERENTE', valor: 0.5 })];
  const camp = [{ id: 'k', nome: 'Samsung', status: 'ATIVA', de: 0, ate: 2000, comissaoExtra: { beneficiario: 'VENDEDOR' as const, categoria: 'APARELHO' as const, marca: 'SAMSUNG', calculo: 'FIXO' as const, valor: 20 } }];
  const c = calcularComissoes(venda(), regras, camp);
  const ana = c.find((x) => x.uid === 'v1')!, gil = c.find((x) => x.uid === 'g1')!;
  assert.equal(ana.total, 10 + 10 + 20);
  assert.equal(gil.total, 5.65);
  assert.equal(calcularComissoes(venda({ gerenteUid: 'v1' }), regras, []).length, 1, 'gerente vendendo recebe só como vendedor');
  assert.deepEqual(calcularComissoes(venda({ status: 'CANCELADA' }), regras, camp), []);
  assert.equal(calcularComissoes(venda(), regras, [{ ...camp[0], ate: 500 }]).find((x) => x.uid === 'v1')!.total, 20, 'campanha fora do período');
});

test('situações: prevista, pendente, confirmada; aprovada e paga preservadas', () => {
  assert.equal(situacaoCalculada({ status: 'AGUARDANDO_PAGAMENTO' }, 0), 'PREVISTA');
  assert.equal(situacaoCalculada({ status: 'PAGA' }, 2), 'PENDENTE');
  assert.equal(situacaoCalculada({ status: 'PAGA' }, 0), 'CONFIRMADA');
  assert.equal(situacaoCalculada({ status: 'CANCELADA' }, 0), null);
  assert.deepEqual(transicao(null, { status: 'PREVISTA', total: 10 }), { acao: 'GRAVAR', status: 'PREVISTA' });
  assert.deepEqual(transicao(null, { status: null, total: 0 }), { acao: 'NADA' });
  assert.deepEqual(transicao({ status: 'PREVISTA', total: 10 }, { status: null, total: 10 }), { acao: 'ESTORNAR' });
  assert.deepEqual(transicao({ status: 'APROVADA', total: 10 }, { status: 'CONFIRMADA', total: 10 }), { acao: 'NADA' });
  assert.deepEqual(transicao({ status: 'APROVADA', total: 10 }, { status: 'CONFIRMADA', total: 5 }), { acao: 'GRAVAR', status: 'CONFIRMADA' });
  assert.deepEqual(transicao({ status: 'PAGA', total: 10 }, { status: null, total: 0 }), { acao: 'AJUSTE', ajuste: -10 });
  assert.deepEqual(transicao({ status: 'PAGA', total: 10, pagoTotal: 10 }, { status: 'CONFIRMADA', total: 6 }), { acao: 'AJUSTE', ajuste: -4 });
  assert.deepEqual(transicao({ status: 'PAGA', total: 10 }, { status: 'CONFIRMADA', total: 10 }), { acao: 'NADA' });
});

test('indicadores da meta e progresso com projeção e bônus', () => {
  const ind = somarVenda(zerados(), venda());
  assert.deepEqual(ind, { faturamento: 1130, aparelhos: 1, aparelhosValor: 1000, capas: 2, peliculas: 1, acessorios: 0, acessoriosValor: 130, outrosAcessoriosValor: 0 });
  assert.deepEqual(somarVenda(zerados(), venda({ status: 'AGUARDANDO_PAGAMENTO' })), zerados());
  assert.equal(bonusFaixa([{ pct: 80, valor: 20 }, { pct: 100, valor: 60 }], 99), 20);
  const p = progressoMeta([{ indicador: 'aparelhos', alvo: 4, faixas: [{ pct: 100, valor: 50 }] }, { indicador: 'capas', alvo: 2, faixas: [{ pct: 100, valor: 10 }] }], { ...ind, aparelhos: 2 }, 15, 30, 100);
  assert.equal(p.linhas[0].pct, 50);
  assert.equal(p.linhas[0].projecao, 4);
  assert.equal(p.atingidas, 1);
  assert.equal(p.bonus, 10);
  assert.equal(p.bonusProjetado, 50 + 10 + 100);
});

test('mês no fuso de Brasília', () => {
  assert.deepEqual(diasDoMes('2026-02', Date.parse('2026-02-10T12:00:00Z')), { total: 28, passados: 10 });
  assert.deepEqual(diasDoMes('2026-01', Date.parse('2026-02-10T12:00:00Z')), { total: 31, passados: 31 });
  assert.equal(diasDoMes('2026-01', Date.parse('2026-02-01T02:00:00Z')).passados, 31, '23h do dia 31 em Brasília ainda é janeiro');
  const { de, ate } = limitesMes('2026-03');
  assert.equal(new Date(de).toISOString(), '2026-03-01T03:00:00.000Z');
  assert.equal(new Date(ate + 1).toISOString(), '2026-04-01T03:00:00.000Z');
});

test('ranking com empate e prêmios com meta mínima', () => {
  const c = classificar([{ n: 'a', valor: 5 }, { n: 'b', valor: 9 }, { n: 'c', valor: 5 }, { n: 'd', valor: 0 }, { n: 'e', valor: 1 }]);
  assert.deepEqual(c.map((x) => [x.n, x.posicao]), [['b', 1], ['a', 2], ['c', 2], ['e', 4]]);
  const p = premiar(c, [{ posicao: 1, descricao: 'R$ 300', valor: 300 }, { posicao: 4, descricao: 'Brinde', valor: 0 }], 2);
  assert.equal(p[0].premio!.valor, 300);
  assert.equal(p[3].premio, null, 'abaixo do mínimo não leva');
  assert.equal(valorCriterio('acessorios', { ...zerados(), capas: 2, peliculas: 1, acessorios: 3 }), 6);
});
