/**
 * ASAAS: boletos das mensalidades das empresas. O Admin Master cola a chave de API do Asaas (produção ou sandbox),
 * o sistema cadastra a empresa como cliente no Asaas, gera o boleto (com PIX na mesma fatura) de cada mensalidade e
 * confere o pagamento sozinho (de hora em hora e no botão "Conferir pagamentos"). Pago → baixa e libera a empresa.
 */
import { db, erro, exigirPlataforma, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { soDigitos, texto } from './lib/valida';
import { cifrar, decifrar } from './lib/cifra';
import { chaveDaPlataforma } from './chaves';
import { liberarAposPagamento } from './suporteMais';

const CFG = db.collection('plataforma').doc('asaas');
const COB = db.collection('cobrancas');
const EMPRESAS = db.collection('plataforma').doc('registro').collection('empresas');
const T = (tid: string) => db.collection('tenants').doc(tid);
const PAGO = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH', 'DUNNING_RECEIVED'];
const ST: Record<string, string> = { PENDING: 'Aguardando pagamento', RECEIVED: 'Recebido', CONFIRMED: 'Confirmado', OVERDUE: 'Vencido', REFUNDED: 'Estornado', RECEIVED_IN_CASH: 'Recebido em dinheiro', REFUND_REQUESTED: 'Estorno pedido', CHARGEBACK_REQUESTED: 'Contestação', AWAITING_RISK_ANALYSIS: 'Em análise', DELETED: 'Excluído' };

async function conta() {
  const s = await CFG.get();
  if (!s.get('chave')) return null;
  const chave = decifrar<string>(await chaveDaPlataforma(), s.get('chave')), sandbox = /_hmlg_/.test(chave) || s.get('ambiente') === 'SANDBOX';
  return { chave, base: sandbox ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3', ambiente: sandbox ? 'SANDBOX' : 'PRODUCAO', ativo: s.get('ativo') !== false };
}
async function asaas(c: { chave: string; base: string }, caminho: string, metodo = 'GET', corpo?: any) {
  const r = await fetch(c.base + caminho, { method: metodo, headers: { access_token: c.chave, 'Content-Type': 'application/json', 'User-Agent': 'DATACON' }, body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(20000) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw erro('failed-precondition', `Asaas: ${j?.errors?.map((e: any) => e.description).join(' ') || `erro ${r.status}`}`);
  return j;
}

export const statusAsaas = chamada('statusAsaas', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const c = await conta(), s = await CFG.get();
  if (!c) return { configurado: false };
  let saldo: number | null = null, erroConta: string | null = null;
  if (req.data?.testar) { try { saldo = Number((await asaas(c, '/finance/balance')).balance) || 0; } catch (e: any) { erroConta = e.message; } }
  return { configurado: true, ambiente: c.ambiente, ativo: c.ativo, saldo, erro: erroConta, atualizadoEm: s.get('atualizadoEm') || null, atualizadoPor: s.get('atualizadoPor') || null, gerarAuto: s.get('gerarAuto') === true, multa: s.get('multa') ?? 2, juros: s.get('juros') ?? 1 };
});
export const salvarAsaas = chamada('salvarAsaas', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), d = req.data || {}, chave = String(d.chave || '').trim();
  if (chave && !/^\$?aact_[A-Za-z0-9_]+/.test(chave)) throw erro('invalid-argument', 'A chave do Asaas começa com $aact_ (Minha conta → Integrações → Chave de API).');
  const k = chave ? await chaveDaPlataforma() : null;
  await db.runTransaction(async (tx) => {
    await tx.get(CFG);
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(CFG, { ativo: d.ativo !== false, gerarAuto: d.gerarAuto === true, multa: Math.min(10, Math.max(0, Number(d.multa) || 0)), juros: Math.min(10, Math.max(0, Number(d.juros) || 0)), ...(k ? { chave: cifrar(k, chave), ambiente: /_hmlg_/.test(chave) ? 'SANDBOX' : 'PRODUCAO' } : {}), atualizadoEm: agora(), atualizadoPor: p.nome }, { merge: true });
    a.registrar({ operacao: 'Integração Asaas configurada', uid: p.uid, nome: p.nome, papel: p.papel, depois: { ativo: d.ativo !== false, chaveTrocada: !!chave } });
    a.fechar();
  });
  return { ok: true };
});

/** Cliente da empresa no Asaas (cria na primeira vez). */
async function clienteAsaas(c: { chave: string; base: string; ambiente: string }, tid: string) {
  const e = await EMPRESAS.doc(tid).get(), campo = c.ambiente === 'SANDBOX' ? 'asaasClienteSandbox' : 'asaasCliente';
  if (e.get(campo)) return String(e.get(campo));
  const cnpj = soDigitos(e.get('cnpj') || '');
  if (cnpj.length !== 14) throw erro('failed-precondition', 'A empresa está sem CNPJ válido no cadastro.');
  const achado = await asaas(c, `/customers?cpfCnpj=${cnpj}&limit=1`).catch(() => null);
  const id = achado?.data?.[0]?.id || (await asaas(c, '/customers', 'POST', { name: e.get('razaoSocial') || e.get('nomeFantasia') || (await T(tid).get()).get('nome'), cpfCnpj: cnpj, email: e.get('responsavelEmail') || undefined, mobilePhone: soDigitos(e.get('responsavelTelefone') || '') || undefined, externalReference: tid, notificationDisabled: false })).id;
  await EMPRESAS.doc(tid).update({ [campo]: id });
  return String(id);
}
const dataAsaas = (ms: number) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);

/** Gera o boleto de uma mensalidade (ou de todas as abertas sem boleto, com "todas"). */
export async function gerarBoleto(cobId: string, quem = 'Sistema') {
  const c = await conta(); if (!c || !c.ativo) throw erro('failed-precondition', 'A integração com o Asaas não está ligada (Mensalidades → aba Asaas).');
  const ref = COB.doc(cobId), s = await ref.get();
  if (!s.exists) throw erro('not-found', 'Mensalidade não encontrada.');
  if (s.get('situacao') !== 'ABERTA') throw erro('failed-precondition', 'Esta mensalidade não está em aberto.');
  if (s.get('asaas')?.id && !['DELETED', 'REFUNDED'].includes(s.get('asaas')?.status)) return s.get('asaas');
  const cfg = await CFG.get(), cliente = await clienteAsaas(c, s.get('tid'));
  const venc = Math.max(Number(s.get('vencimento')) || agora(), agora() + 864e5);
  const p = await asaas(c, '/payments', 'POST', { customer: cliente, billingType: 'BOLETO', value: Number(s.get('valor')), dueDate: dataAsaas(venc), description: `DATACON · ${s.get('descricao') || 'Mensalidade'}`, externalReference: cobId,
    fine: { value: Number(cfg.get('multa') ?? 2) }, interest: { value: Number(cfg.get('juros') ?? 1) } });
  const linha = await asaas(c, `/payments/${p.id}/identificationField`).catch(() => null);
  const dados = { id: p.id, status: p.status, statusNome: ST[p.status] || p.status, invoiceUrl: p.invoiceUrl || null, bankSlipUrl: p.bankSlipUrl || null, linhaDigitavel: linha?.identificationField || null, vencimento: venc, ambiente: c.ambiente, geradoEm: agora(), geradoPor: quem };
  await ref.update({ asaas: dados });
  return dados;
}
export const gerarBoletoAsaas = chamada('gerarBoletoAsaas', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {};
  if (!d.todas) return { boleto: await gerarBoleto(String(d.id || ''), p.nome) };
  const abertas = (await COB.where('situacao', '==', 'ABERTA').limit(300).get()).docs.filter((x) => !x.get('asaas')?.id);
  let ok = 0; const falhas: string[] = [];
  for (const x of abertas) { try { await gerarBoleto(x.id, p.nome); ok++; } catch (e: any) { falhas.push(`${x.get('empresaNome') || x.get('tid')}: ${e.message}`); } }
  return { gerados: ok, falhas };
});

/** Confere no Asaas os boletos em aberto; o que foi pago recebe baixa e a empresa é liberada. */
export async function conferirAsaas(quem = { uid: 'sistema', nome: 'Asaas (automático)', papel: 'PLATAFORMA' }) {
  const c = await conta(); if (!c || !c.ativo) return { conferidos: 0, pagos: 0 };
  const abertas = (await COB.where('situacao', '==', 'ABERTA').limit(300).get()).docs.filter((x) => x.get('asaas')?.id);
  let pagos = 0;
  for (const x of abertas) {
    const p = await asaas(c, `/payments/${x.get('asaas').id}`).catch(() => null); if (!p) continue;
    if (PAGO.includes(p.status)) {
      await db.runTransaction(async (tx) => {
        const s = await tx.get(x.ref); if (s.get('situacao') !== 'ABERTA') return;
        const a = await prepararAuditoria(db, tx, 'plataforma');
        tx.update(x.ref, { situacao: 'PAGA', pagoEm: p.clientPaymentDate || p.paymentDate ? Date.parse(`${p.clientPaymentDate || p.paymentDate}T12:00:00-03:00`) : agora(), forma: p.billingType === 'PIX' ? 'PIX (Asaas)' : 'Boleto (Asaas)', baixadaPor: quem.nome, 'asaas.status': p.status, 'asaas.statusNome': ST[p.status] || p.status, 'asaas.valorLiquido': p.netValue ?? null });
        a.registrar({ operacao: 'Pagamento de cobrança registrado (Asaas)', uid: quem.uid, nome: quem.nome, papel: quem.papel, alvo: s.get('tid'), depois: { descricao: s.get('descricao'), valor: s.get('valor'), asaas: p.id } });
        a.fechar();
      });
      await liberarAposPagamento(x.get('tid'), quem).catch(() => null); pagos++;
    } else if (p.status !== x.get('asaas').status) await x.ref.update({ 'asaas.status': p.status, 'asaas.statusNome': ST[p.status] || p.status }).catch(() => null);
  }
  return { conferidos: abertas.length, pagos };
}
export const conferirPagamentosAsaas = chamada('conferirPagamentosAsaas', async (req) => { const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']); return conferirAsaas({ uid: p.uid, nome: p.nome, papel: p.papel }); });
/** Cancela o boleto no Asaas (quando a mensalidade é cancelada ou o valor muda). */
export const cancelarBoletoAsaas = chamada('cancelarBoletoAsaas', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const c = await conta(); if (!c) throw erro('failed-precondition', 'Asaas não configurado.');
  const ref = COB.doc(String(req.data?.id || '')), s = await ref.get(), id = s.get('asaas')?.id;
  if (!id) throw erro('failed-precondition', 'Esta mensalidade não tem boleto.');
  await asaas(c, `/payments/${id}`, 'DELETE').catch(() => null);
  await ref.update({ 'asaas.status': 'DELETED', 'asaas.statusNome': 'Excluído', 'asaas.motivo': texto(req.data?.motivo, 200) || null });
  return { ok: true };
});
/** Rotina de hora em hora (motor da cobrança): gera os boletos novos (se ligado) e confere os pagamentos. */
export async function rotinaAsaas() {
  const c = await conta(); if (!c || !c.ativo) return null;
  const cfg = await CFG.get();
  if (cfg.get('gerarAuto') === true) for (const x of (await COB.where('situacao', '==', 'ABERTA').limit(200).get()).docs.filter((y) => !y.get('asaas')?.id)) await gerarBoleto(x.id).catch(() => null);
  return conferirAsaas();
}
/** Teste do robô de status: a conta do Asaas responde? */
export async function statusAsaasInterno() { const c = await conta(); if (!c || !c.ativo) return null; await asaas(c, '/finance/balance'); return true; }
