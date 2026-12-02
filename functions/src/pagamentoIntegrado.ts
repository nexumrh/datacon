/**
 * Maquininha integrada ao DATACON CAIXA.
 *
 * 1) MERCADO_PAGO (pronto): maquininhas Point (Smart, Pro 3…) em modo PDV. O caixa manda o valor, a cobrança aparece
 *    sozinha na tela da maquininha, o cliente paga e o resultado volta para o caixa (API Orders do Mercado Pago).
 *    Cada empresa usa a própria conta: o Access Token fica criptografado em tenants/{tid}/privado/pagamento.
 * 2) TEF (pinpad no cabo USB, pré-encaminhado): o caixa conversa com o "Agente DATACON TEF", um programa local no
 *    computador do caixa (http://127.0.0.1:porta) que fala com o pinpad pela biblioteca da empresa de TEF (PayGo,
 *    SiTef, Auttar, Cappta…). O protocolo do agente está em docs/AGENTE-TEF.md. Falta só o agente, que depende da
 *    homologação com a empresa de TEF escolhida.
 *
 * O pagamento aprovado na maquininha integrada é confirmado no servidor (confirmarPagamento com posId): o servidor
 * confere com o Mercado Pago que o valor foi aprovado para aquela venda, e o mesmo pagamento não vale duas vezes.
 */
import { randomUUID } from 'node:crypto';
import { db, erro, exigirEmpresa, exigirPermissao, exigirLoja, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';
import { cifrar, decifrar } from './lib/cifra';
import { chaveDaEmpresa } from './chaves';

const MP = 'https://api.mercadopago.com';
const r2 = (v: number) => Math.round(v * 100) / 100;
const cfgRef = (c: { tenantRef: FirebaseFirestore.DocumentReference }) => c.tenantRef.collection('privado').doc('pagamento');
const PROVEDORES = ['NENHUM', 'MERCADO_PAGO', 'TEF'];
const EMPRESAS_TEF = ['PayGo', 'SiTef', 'Auttar', 'Cappta', 'Outra'];

async function tokenMp(c: { tid: string; tenantRef: FirebaseFirestore.DocumentReference }) {
  const s = await cfgRef(c).get();
  if (s.get('provedor') !== 'MERCADO_PAGO' || !s.get('mpToken')) throw erro('failed-precondition', 'A maquininha integrada (Mercado Pago) não está configurada. Administrador: Configurações → Maquininha integrada.');
  return decifrar<string>(await chaveDaEmpresa(c.tid), s.get('mpToken'));
}
async function mp(token: string, metodo: string, caminho: string, corpo?: any, idem?: string) {
  const r = await fetch(MP + caminho, { method: metodo, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(idem ? { 'X-Idempotency-Key': idem } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}), signal: AbortSignal.timeout(20000) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw erro('failed-precondition', `Mercado Pago: ${j.message || j.errors?.[0]?.message || j.error || `HTTP ${r.status}`}`);
  return j;
}

// ------------------------------------------------------------------------------------------------ configuração (administrador)
export const statusPagamentoIntegrado = chamada('statusPagamentoIntegrado', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'configuracoes.ver');
  const s = await cfgRef(c).get();
  return { provedor: s.get('provedor') || 'NENHUM', temToken: !!s.get('mpToken'), terminais: s.get('terminais') || {}, tef: s.get('tef') || { empresa: 'PayGo', agenteUrl: 'http://127.0.0.1:7171', codigoLoja: '' }, atualizadoEm: s.get('atualizadoEm') || null, atualizadoPor: s.get('atualizadoPor') || null };
});
export const salvarPagamentoIntegrado = chamada('salvarPagamentoIntegrado', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}; exigirPermissao(c, 'configuracoes.alterar');
  if (c.papel !== 'ADMIN') throw erro('permission-denied', 'Só o administrador configura a maquininha integrada.');
  const provedor = PROVEDORES.includes(d.provedor) ? d.provedor : 'NENHUM', token = String(d.mpToken || '').trim();
  if (token && !/^APP_USR-|^TEST-/.test(token)) throw erro('invalid-argument', 'O Access Token do Mercado Pago começa com APP_USR- (produção) ou TEST- (testes).');
  const terminais: Record<string, string> = {};
  for (const [loja, t] of Object.entries(d.terminais || {})) if (t) terminais[String(loja).slice(0, 60)] = texto(t, 80);
  const agente = String(d.tef?.agenteUrl || '').trim();
  if (provedor === 'TEF' && !/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(agente)) throw erro('invalid-argument', 'O agente TEF roda no próprio computador do caixa: use http://127.0.0.1:porta (ex.: http://127.0.0.1:7171).');
  const tef = { empresa: EMPRESAS_TEF.includes(d.tef?.empresa) ? d.tef.empresa : 'PayGo', agenteUrl: agente || 'http://127.0.0.1:7171', codigoLoja: texto(d.tef?.codigoLoja, 40) };
  const ref = cfgRef(c), ant = await ref.get();
  if (provedor === 'MERCADO_PAGO' && !token && !ant.get('mpToken')) throw erro('invalid-argument', 'Informe o Access Token da conta Mercado Pago da empresa.');
  const k = token ? await chaveDaEmpresa(c.tid) : null;
  await db.runTransaction(async (tx) => {
    await tx.get(ref);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(ref, { provedor, terminais, tef, ...(k ? { mpToken: cifrar(k, token) } : {}), atualizadoEm: agora(), atualizadoPor: c.nome }, { merge: true });
    a.registrar({ operacao: 'Maquininha integrada configurada', uid: c.uid, nome: c.nome, papel: c.papel, depois: { provedor, terminais, tef, tokenTrocado: !!token } });
    a.fechar();
  });
  return { ok: true };
});
/** Maquininhas Point da conta (para ligar cada uma a uma loja). */
export const listarTerminaisPagamento = chamada('listarTerminaisPagamento', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'configuracoes.alterar');
  const r = await mp(await tokenMp(c), 'GET', '/terminals/v1/list?limit=50');
  return { itens: (r.data?.terminals || []).map((t: any) => ({ id: t.id, modo: t.operating_mode, loja: t.store_id || null, caixa: t.pos_id || null })) };
});
/** Coloca a maquininha no modo PDV (recebe as cobranças do sistema). Depois, reinicie a maquininha. */
export const ativarTerminalPdv = chamada('ativarTerminalPdv', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'configuracoes.alterar');
  const id = texto(req.data?.id, 80); if (!id) throw erro('invalid-argument', 'Escolha a maquininha.');
  await mp(await tokenMp(c), 'PATCH', '/terminals/v1/setup', { terminals: [{ id, operating_mode: 'PDV' }] });
  return { ok: true };
});

// ------------------------------------------------------------------------------------------------ no caixa
/** O que o caixa desta loja usa: nenhuma, Mercado Pago (com a maquininha da loja) ou TEF (agente local). */
export const integracaoDoCaixa = chamada('integracaoDoCaixa', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'caixa.receber');
  const lojaId = String(req.data?.lojaId || ''); exigirLoja(c, lojaId);
  const s = await cfgRef(c).get(), provedor = s.get('provedor') || 'NENHUM';
  if (provedor === 'MERCADO_PAGO') { const t = (s.get('terminais') || {})[lojaId]; return t && s.get('mpToken') ? { provedor, terminal: t } : { provedor: 'NENHUM' }; }
  if (provedor === 'TEF') return { provedor, agenteUrl: s.get('tef.agenteUrl'), empresa: s.get('tef.empresa'), codigoLoja: s.get('tef.codigoLoja') || '' };
  return { provedor: 'NENHUM' };
});

const TIPO: Record<string, string> = { CREDITO: 'credit_card', DEBITO: 'debit_card', PIX: 'qr' };
/** Manda a cobrança para a maquininha da loja. */
export const cobrarNaMaquininha = chamada('cobrarNaMaquininha', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}; exigirPermissao(c, 'caixa.receber');
  const forma = String(d.forma || ''); if (!(forma in TIPO)) throw erro('invalid-argument', 'A maquininha integrada recebe crédito, débito e PIX.');
  const valor = r2(Number(d.valor) || 0), parcelas = forma === 'CREDITO' ? Math.max(1, Math.min(18, Math.floor(Number(d.parcelas) || 1))) : 1;
  const vRef = c.tenantRef.collection('vendas').doc(String(d.vendaId || '')), v = await vRef.get();
  if (!v.exists) throw erro('not-found', 'Venda não encontrada.'); exigirLoja(c, v.get('lojaId'));
  const restante = r2(Number(v.get('total')) - Number(v.get('valorPago') || 0));
  if (!(valor > 0) || valor > restante + 0.009) throw erro('invalid-argument', `Valor inválido (restante R$ ${restante.toFixed(2)}).`);
  const s = await cfgRef(c).get(), terminal = (s.get('terminais') || {})[v.get('lojaId')];
  if (s.get('provedor') !== 'MERCADO_PAGO' || !terminal) throw erro('failed-precondition', 'Esta loja não tem maquininha integrada.');
  const token = await tokenMp(c), pRef = c.tenantRef.collection('cobrancasPos').doc(), idem = String(d.idem || randomUUID()).slice(0, 64);
  const ordem = await mp(token, 'POST', '/v1/orders', {
    type: 'point', external_reference: `${c.tid}:${v.get('protocolo')}:${pRef.id}`.slice(0, 64), expiration_time: 'PT16M', description: `DATACON ${v.get('protocolo')}`.slice(0, 150),
    transactions: { payments: [{ amount: valor.toFixed(2) }] },
    config: { point: { terminal_id: terminal, print_on_terminal: 'no_ticket' }, payment_method: { default_type: TIPO[forma], ...(forma === 'CREDITO' && parcelas > 1 ? { default_installments: parcelas, installments_cost: 'seller' } : {}) } },
  }, idem);
  await pRef.set({ provedor: 'MERCADO_PAGO', ordemId: ordem.id, terminal, vendaId: vRef.id, protocolo: v.get('protocolo'), lojaId: v.get('lojaId'), forma, valor, parcelas, status: 'AGUARDANDO', statusMp: ordem.status || 'created', uid: c.uid, nome: c.nome, criadoEm: agora(), usada: false });
  return { id: pRef.id, ordemId: ordem.id };
});
/** Situação da cobrança na maquininha (o caixa pergunta a cada 2 segundos). */
export const consultarCobrancaPos = chamada('consultarCobrancaPos', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'caixa.receber');
  const ref = c.tenantRef.collection('cobrancasPos').doc(String(req.data?.id || '')), s = await ref.get();
  if (!s.exists) throw erro('not-found', 'Cobrança não encontrada.');
  if (['APROVADA', 'RECUSADA', 'CANCELADA'].includes(s.get('status'))) return { status: s.get('status'), ...(s.get('pagamento') || {}), mensagem: s.get('mensagem') || '' };
  const o = await mp(await tokenMp(c), 'GET', `/v1/orders/${s.get('ordemId')}`);
  const pg = o.transactions?.payments?.[0] || {}, st = String(o.status || ''), sp = String(pg.status || '');
  let status = 'AGUARDANDO', mensagem = st === 'at_terminal' ? 'Na maquininha: aguardando o cliente.' : 'Enviando para a maquininha…';
  const pago = st === 'processed' || sp === 'processed' || sp === 'accredited';
  if (pago) status = 'APROVADA';
  else if (['canceled', 'expired', 'failed', 'refunded', 'action_required'].includes(st) || ['rejected', 'failed', 'canceled', 'canceled_by_api', 'refunded'].includes(sp)) { status = st === 'canceled' || sp.startsWith('canceled') ? 'CANCELADA' : 'RECUSADA'; mensagem = `${st === 'expired' ? 'A cobrança expirou na maquininha.' : st === 'canceled' ? 'Cobrança cancelada.' : 'Pagamento não aprovado.'}${o.status_detail || pg.status_detail ? ` (${pg.status_detail || o.status_detail})` : ''}`; }
  const pagamento = pago ? { bandeira: String(pg.payment_method?.id || '').toUpperCase() || null, tipo: pg.payment_method?.type || null, parcelas: Number(pg.payment_method?.installments) || 1, nsu: String(pg.reference_id || pg.id || '').slice(0, 40) || null, valorPago: Number(pg.paid_amount || pg.amount) || null } : null;
  await ref.update({ status, statusMp: st, mensagem, ...(pagamento ? { pagamento, aprovadaEm: agora() } : {}), atualizadoEm: agora() });
  return { status, mensagem, ...(pagamento || {}) };
});
export const cancelarCobrancaPos = chamada('cancelarCobrancaPos', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'caixa.receber');
  const ref = c.tenantRef.collection('cobrancasPos').doc(String(req.data?.id || '')), s = await ref.get();
  if (!s.exists) throw erro('not-found', 'Cobrança não encontrada.');
  if (s.get('status') !== 'AGUARDANDO') return { status: s.get('status') };
  await mp(await tokenMp(c), 'POST', `/v1/orders/${s.get('ordemId')}/cancel`, undefined, randomUUID()).catch(() => null);
  await ref.update({ status: 'CANCELADA', mensagem: 'Cancelada no caixa.', atualizadoEm: agora() });
  return { status: 'CANCELADA' };
});

/**
 * Usado por confirmarPagamento: confere a cobrança aprovada na maquininha (mesma venda, mesma forma e valor) e marca
 * como usada. Devolve o comprovante (bandeira, NSU) que vai para o pagamento.
 */
export async function usarCobrancaPos(tx: FirebaseFirestore.Transaction, tenantRef: FirebaseFirestore.DocumentReference, posId: string, vendaId: string, forma: string, valor: number) {
  const ref = tenantRef.collection('cobrancasPos').doc(posId), s = await tx.get(ref);
  if (!s.exists || s.get('vendaId') !== vendaId) throw erro('failed-precondition', 'Cobrança da maquininha não encontrada para esta venda.');
  if (s.get('status') !== 'APROVADA') throw erro('failed-precondition', 'A maquininha ainda não aprovou este pagamento.');
  if (s.get('usada')) throw erro('already-exists', 'Este pagamento da maquininha já foi lançado.');
  if (s.get('forma') !== forma || Math.abs(Number(s.get('valor')) - valor) > 0.009) throw erro('failed-precondition', 'Forma ou valor diferentes do que a maquininha aprovou.');
  return { ref, pagamento: s.get('pagamento') || {}, ordemId: s.get('ordemId') as string };
}
