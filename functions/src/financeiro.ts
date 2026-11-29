/**
 * Financeiro empresarial (item 28): contas a pagar e a receber, despesas fixas e variáveis, parcelamentos, antecipações,
 * fluxo de caixa realizado e previsto, e projeções. Exclusivo de quem tem a permissão "financeiro".
 */
import { db, erro, exigirEmpresa, exigirPermissao, exigirLoja, CtxEmpresa, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';
import { r2 } from './lib/vendas';
import { fluxo, Taxas } from './lib/financeiro';

const col = (c: CtxEmpresa, n: string) => c.tenantRef.collection(n);
const dataIso = (s: unknown) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], 15) : null; };
const MES = (t: number, n: number) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, Math.min(d.getUTCDate(), 28), 15); };

export const salvarTitulo = chamada('salvarTitulo', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, novo = !d.id;
  exigirPermissao(c, novo ? 'financeiro.cadastrar' : 'financeiro.alterar');
  const tipo = d.tipo === 'RECEBER' ? 'RECEBER' : 'PAGAR', valor = r2(Number(d.valor) || 0), venc = dataIso(d.vencimento);
  const base = {
    tipo, descricao: texto(d.descricao, 150), categoria: texto(d.categoria, 60) || (tipo === 'PAGAR' ? 'Despesas' : 'Receitas'), natureza: d.natureza === 'FIXA' ? 'FIXA' : 'VARIAVEL',
    lojaId: d.lojaId ? String(d.lojaId) : null, fornecedorId: d.fornecedorId ? String(d.fornecedorId) : null, documento: texto(d.documento, 60) || null, observacao: texto(d.observacao, 300),
  };
  if (base.descricao.length < 3) throw erro('invalid-argument', 'Informe a descrição.');
  if (!(valor > 0) || !venc) throw erro('invalid-argument', 'Informe o valor e o vencimento.');
  if (base.lojaId) exigirLoja(c, base.lojaId);
  const parcelas = novo ? Math.max(1, Math.min(60, Math.floor(Number(d.parcelas) || 1))) : 1, recorrencia = novo && base.natureza === 'FIXA' ? Math.max(1, Math.min(24, Math.floor(Number(d.repetirMeses) || 1))) : 1;
  return db.runTransaction(async (tx) => {
    const ant = novo ? null : await tx.get(col(c, 'titulos').doc(String(d.id)));
    if (ant && (!ant.exists || ant.get('status') !== 'ABERTO')) throw erro('failed-precondition', 'Só título em aberto pode ser alterado.');
    if (ant && ant.get('origem') && ant.get('origem') !== 'MANUAL') throw erro('failed-precondition', 'Título gerado por venda: altere pela conciliação.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`), ids: string[] = [];
    if (ant) { tx.update(ant.ref, { ...base, valor, vencimento: venc, atualizadoEm: agora() }); ids.push(ant.id); }
    else {
      const grupo = col(c, 'titulos').doc().id, n = parcelas * recorrencia, vParc = r2(valor / parcelas);
      for (let i = 0; i < n; i++) {
        const ref = col(c, 'titulos').doc(), parc = parcelas > 1 ? (i % parcelas) + 1 : null;
        tx.create(ref, { ...base, valor: parcelas > 1 && parc === parcelas ? r2(valor - vParc * (parcelas - 1)) : parcelas > 1 ? vParc : valor, vencimento: MES(venc, i), competencia: MES(venc, i), parcela: parc, parcelas: parcelas > 1 ? parcelas : null, grupo, status: 'ABERTO', origem: 'MANUAL', criadoEm: agora(), criadoPor: c.uid, criadoPorNome: c.nome });
        ids.push(ref.id);
      }
    }
    a.registrar({ operacao: ant ? 'Título financeiro alterado' : `Título a ${tipo === 'PAGAR' ? 'pagar' : 'receber'} lançado`, uid: c.uid, nome: c.nome, papel: c.papel, loja: base.lojaId, alvo: ids[0], antes: ant?.data() || null, depois: { ...base, valor, vencimento: d.vencimento, parcelas, repetirMeses: recorrencia, titulos: ids.length } });
    a.fechar();
    return { ids };
  });
});

export const baixarTitulo = chamada('baixarTitulo', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'financeiro.alterar');
  const data = dataIso(d.data) || agora(), juros = r2(Number(d.juros) || 0), desconto = r2(Number(d.desconto) || 0);
  return db.runTransaction(async (tx) => {
    const ref = col(c, 'titulos').doc(String(d.id || '')), t = await tx.get(ref);
    if (!t.exists || t.get('status') !== 'ABERTO') throw erro('failed-precondition', 'Título não está em aberto.');
    if (t.get('lojaId')) exigirLoja(c, t.get('lojaId'));
    const valorPago = r2(Number(d.valorPago) || r2(t.get('valor') + juros - desconto));
    if (!(valorPago > 0)) throw erro('invalid-argument', 'Valor inválido.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: t.get('tipo') === 'PAGAR' ? 'PAGO' : 'RECEBIDO', valorPago, juros, desconto, pagoEm: data, formaBaixa: texto(d.forma, 30), contaBancaria: texto(d.conta, 60) || null, baixadoPor: c.nome, baixadoUid: c.uid, baixadoEm: agora() });
    a.registrar({ operacao: t.get('tipo') === 'PAGAR' ? 'Conta paga' : 'Conta recebida', uid: c.uid, nome: c.nome, papel: c.papel, loja: t.get('lojaId'), alvo: ref.id, antes: { status: 'ABERTO', valor: t.get('valor') }, depois: { valorPago, juros, desconto, data } });
    a.fechar();
    return { ok: true };
  });
});

export const cancelarTitulo = chamada('cancelarTitulo', async (req) => {
  const c = await exigirEmpresa(req), motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, 'financeiro.aprovar');
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo.');
  await db.runTransaction(async (tx) => {
    const ref = col(c, 'titulos').doc(String(req.data?.id || '')), t = await tx.get(ref);
    if (!t.exists || t.get('status') !== 'ABERTO') throw erro('failed-precondition', 'Título não está em aberto.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: 'CANCELADO', motivoCancelamento: motivo, canceladoPor: c.nome, canceladoEm: agora() });
    a.registrar({ operacao: 'Título cancelado', uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, motivo, antes: { valor: t.get('valor'), descricao: t.get('descricao') } });
    a.fechar();
  });
  return { ok: true };
});

/** Antecipação de recebíveis: baixa os títulos da adquirente e lança o custo da antecipação como despesa paga. */
export const registrarAntecipacao = chamada('registrarAntecipacao', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'financeiro.aprovar');
  const ids: string[] = (Array.isArray(d.ids) ? d.ids : []).map(String).slice(0, 200), recebido = r2(Number(d.valorRecebido) || 0), data = dataIso(d.data) || agora();
  if (!ids.length || !(recebido > 0)) throw erro('invalid-argument', 'Escolha os recebíveis e informe o valor recebido.');
  return db.runTransaction(async (tx) => {
    const ts = await tx.getAll(...ids.map((i) => col(c, 'titulos').doc(i)));
    for (const t of ts) if (!t.exists || t.get('status') !== 'ABERTO' || t.get('tipo') !== 'RECEBER' || !['ADQUIRENTE', 'FINANCIAMENTO'].includes(t.get('origem'))) throw erro('failed-precondition', 'Só recebíveis de cartão ou financiamento em aberto podem ser antecipados.');
    const total = r2(ts.reduce((s, t) => s + t.get('valor'), 0)), custo = r2(total - recebido);
    if (custo < 0) throw erro('invalid-argument', 'O valor recebido é maior que o total dos recebíveis.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`), ref = col(c, 'titulos').doc();
    ts.forEach((t) => tx.update(t.ref, { status: 'RECEBIDO', valorPago: r2((t.get('valor') * recebido) / total), pagoEm: data, antecipacao: { grupo: ref.id, instituicao: texto(d.instituicao, 60), custo: r2((t.get('valor') * custo) / total) }, baixadoPor: c.nome, baixadoEm: agora() }));
    if (custo > 0) tx.create(ref, { tipo: 'PAGAR', descricao: `Custo de antecipação (${ts.length} recebíveis)`, categoria: 'Taxas financeiras', natureza: 'VARIAVEL', lojaId: null, valor: custo, vencimento: data, competencia: data, status: 'PAGO', valorPago: custo, pagoEm: data, origem: 'ANTECIPACAO', criadoEm: agora(), criadoPor: c.uid });
    a.registrar({ operacao: 'Antecipação de recebíveis', uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, depois: { titulos: ids.length, total, recebido, custo } });
    a.fechar();
    return { total, recebido, custo };
  });
});

/** Fluxo de caixa (realizado e previsto) e projeções de 30, 60 e 90 dias. */
export const fluxoCaixa = chamada('fluxoCaixa', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'financeiro.ver');
  const de = dataIso(req.data?.de) || agora() - 30 * 864e5, ate = (dataIso(req.data?.ate) || agora() + 60 * 864e5) + 864e5, lojaId = req.data?.lojaId ? String(req.data.lojaId) : null;
  const okLoja = (l: string | null) => !lojaId || l === lojaId;
  const movs: { data: number; valor: number; realizado: boolean }[] = [];
  const pagos = await col(c, 'titulos').where('pagoEm', '>=', de).where('pagoEm', '<', ate).get();
  pagos.docs.filter((t) => okLoja(t.get('lojaId')) && ['PAGO', 'RECEBIDO'].includes(t.get('status'))).forEach((t) => movs.push({ data: t.get('pagoEm'), valor: (t.get('tipo') === 'PAGAR' ? -1 : 1) * t.get('valorPago'), realizado: true }));
  const abertos = await col(c, 'titulos').where('status', '==', 'ABERTO').where('vencimento', '<', ate).get();
  const hoje = agora(); let vencidosPagar = 0, vencidosReceber = 0;
  abertos.docs.filter((t) => okLoja(t.get('lojaId'))).forEach((t) => {
    const v = t.get('vencimento'), val = (t.get('tipo') === 'PAGAR' ? -1 : 1) * t.get('valor');
    if (v < hoje) { if (val < 0) vencidosPagar -= val; else vencidosReceber += val; }
    movs.push({ data: Math.max(v, hoje), valor: val, realizado: false });
  });
  // entradas à vista do caixa (dinheiro e PIX) e estornos pagos
  const lanc = await col(c, 'lancamentosCaixa').where('em', '>=', de).where('em', '<', ate).get();
  lanc.docs.filter((l) => okLoja(l.get('lojaId')) && ['DINHEIRO', 'PIX'].includes(l.get('forma')) && ['RECEBIMENTO', 'ESTORNO'].includes(l.get('tipo'))).forEach((l) => movs.push({ data: l.get('em'), valor: l.get('valor'), realizado: true }));
  const proj = (dias: number) => r2(abertos.docs.filter((t) => okLoja(t.get('lojaId')) && t.get('vencimento') <= hoje + dias * 864e5).reduce((s, t) => s + (t.get('tipo') === 'PAGAR' ? -1 : 1) * t.get('valor'), 0));
  return { dias: fluxo(movs.filter((m) => m.data >= de)), projecao: { d30: proj(30), d60: proj(60), d90: proj(90) }, vencidos: { pagar: r2(vencidosPagar), receber: r2(vencidosReceber) } };
});

/** Taxas de cartão e prazos de recebimento (usados para gerar os recebíveis das vendas). */
export const salvarTaxas = chamada('salvarTaxas', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'financeiro.aprovar');
  const n = (v: unknown, max = 30) => Math.max(0, Math.min(max, Number(v) || 0));
  const par: Record<string, number> = {}; for (let i = 2; i <= 18; i++) if (d.creditoParcelado?.[String(i)] !== undefined && d.creditoParcelado[String(i)] !== '') par[String(i)] = n(d.creditoParcelado[String(i)]);
  const taxas: Taxas = { debito: n(d.debito), creditoVista: n(d.creditoVista), creditoParcelado: par, financiamento: n(d.financiamento), prazoDebitoDias: n(d.prazoDebitoDias, 60), prazoCreditoDias: n(d.prazoCreditoDias, 60), prazoFinanciamentoDias: n(d.prazoFinanciamentoDias, 120) };
  await db.runTransaction(async (tx) => {
    const t = await tx.get(c.tenantRef), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(c.tenantRef, { 'config.taxas': taxas });
    a.registrar({ operacao: 'Taxas de cartão e prazos alterados', uid: c.uid, nome: c.nome, papel: c.papel, antes: t.get('config.taxas') || null, depois: taxas });
    a.fechar();
  });
  return { ok: true };
});
