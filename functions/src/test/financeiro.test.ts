import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esperadoCaixa, divergenciasCaixa, recebiveis, lerOfx, lerAdquirente, conciliar, fluxo, numeroBr } from '../lib/financeiro';

test('caixa: esperado por forma e divergência', () => {
  const r = esperadoCaixa(100, [{ tipo: 'RECEBIMENTO', forma: 'DINHEIRO', valor: 500 }, { tipo: 'RECEBIMENTO', forma: 'PIX', valor: 300 }, { tipo: 'SANGRIA', forma: 'DINHEIRO', valor: 400 }, { tipo: 'SUPRIMENTO', forma: 'DINHEIRO', valor: 50 }, { tipo: 'ESTORNO', forma: 'DINHEIRO', valor: 20 }]);
  assert.equal(r.esperado.DINHEIRO, 230); assert.equal(r.esperado.PIX, 300); assert.deepEqual(r.totais, { recebido: 800, sangrias: 400, suprimentos: 50, estornos: 20 });
  const d = divergenciasCaixa(r.esperado, { DINHEIRO: 225, PIX: 300 });
  assert.equal(d.find((x) => x.forma === 'DINHEIRO')!.diferenca, -5); assert.equal(d.find((x) => x.forma === 'PIX')!.diferenca, 0);
});

test('recebíveis do cartão parcelado com taxa e prazo', () => {
  const r = recebiveis('CREDITO', 1000, 3, 0, { creditoParcelado: { '3': 4 }, prazoCreditoDias: 30 });
  assert.equal(r.length, 3); assert.equal(r.reduce((s, x) => s + x.bruto, 0), 1000);
  assert.equal(r[0].taxa, 13.33); assert.equal(r[2].vencimento, 90 * 864e5);
  assert.deepEqual(recebiveis('PIX', 100, 1, 0, {}), []);
  assert.equal(recebiveis('DEBITO', 100, 1, 0, { debito: 1.5 })[0].liquido, 98.5);
});

test('OFX e CSV da adquirente', () => {
  const ofx = '<OFX><BANKTRANLIST><STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261128120000[-3:BRT]<TRNAMT>1000.00<FITID>abc1<MEMO>PIX RECEBIDO E000TESTE123 FULANO</STMTTRN><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261128<TRNAMT>-50,00<FITID>abc2<MEMO>TARIFA</STMTTRN></BANKTRANLIST></OFX>';
  const e = lerOfx(ofx); assert.equal(e.length, 2); assert.equal(e[0].valor, 1000); assert.equal(e[1].valor, -50); assert.equal(e[0].id, 'abc1');
  const a = lerAdquirente('Data;NSU;Autorização;Valor bruto;Taxa;Valor líquido;Parcelas;Bandeira\n28/11/2026;000123;AB12CD;1.000,00;30,00;970,00;10;VISA\n');
  assert.deepEqual(a[0], { data: Date.UTC(2026, 10, 28, 12), nsu: '000123', autorizacao: 'AB12CD', bruto: 1000, taxa: 30, liquido: 970, parcelas: 10, bandeira: 'VISA' });
  assert.equal(numeroBr('R$ 1.234,56'), 1234.56); assert.equal(numeroBr('1234.5'), 1234.5);
});

test('conciliação: cartão por NSU, PIX por ID, sugestão por valor, divergência e duplicado', () => {
  const t0 = Date.UTC(2026, 10, 28, 12);
  const pg = [
    { chave: 'VEN-1#1', forma: 'CREDITO', valor: 1000, em: t0, nsu: '123' }, { chave: 'VEN-2#1', forma: 'DEBITO', valor: 200, em: t0, autorizacao: 'zz9' },
    { chave: 'VEN-3#1', forma: 'PIX', valor: 300, em: t0, txid: 'E000TESTE123' }, { chave: 'VEN-4#1', forma: 'PIX', valor: 80, em: t0, txid: 'EOUTRO' },
    { chave: 'VEN-5#1', forma: 'DEBITO', valor: 50, em: t0, nsu: '999' }, { chave: 'VEN-6#1', forma: 'CREDITO', valor: 60, em: t0, nsu: '123' },
  ];
  const r = conciliar(pg, [{ data: t0, nsu: '123', autorizacao: '', bruto: 1000, taxa: 30, liquido: 970, parcelas: 10, bandeira: 'VISA' }, { data: t0, nsu: '5', autorizacao: 'ZZ9', bruto: 210, taxa: 2, liquido: 208, parcelas: 1, bandeira: 'ELO' }, { data: t0, nsu: '777', autorizacao: '', bruto: 15, taxa: 0, liquido: 15, parcelas: 1, bandeira: 'X' }],
    [{ data: t0, valor: 300, descricao: 'PIX RECEBIDO E000TESTE123', id: 'f1' }, { data: t0, valor: 80, descricao: 'PIX FULANO', id: 'f2' }]);
  const s = Object.fromEntries(r.resultados.map((x) => [x.chave, x.situacao]));
  assert.deepEqual(s, { 'VEN-1#1': 'CONCILIADO', 'VEN-2#1': 'DIVERGENTE', 'VEN-3#1': 'CONCILIADO', 'VEN-4#1': 'SUGESTAO', 'VEN-5#1': 'PENDENTE', 'VEN-6#1': 'PENDENTE' });
  assert.equal(r.resultados[0].liquido, 970);
  assert.equal(r.duplicados.length, 1, 'mesmo NSU em duas vendas');
  assert.equal(r.semVenda.length, 1);
});

test('fluxo de caixa: realizado e previsto com saldo acumulado', () => {
  const d = (n: number) => Date.UTC(2026, 10, n, 15);
  const f = fluxo([{ data: d(1), valor: 100, realizado: true }, { data: d(1), valor: -30, realizado: true }, { data: d(2), valor: 50, realizado: false }, { data: d(2), valor: -200, realizado: false }]);
  assert.deepEqual(f.map((x) => x.saldoAcumulado), [70, -80]);
});
