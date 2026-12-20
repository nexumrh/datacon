/**
 * DATACON ↔ NEXUM PAY (app onde as empresas pagam a mensalidade do sistema).
 * O Worker recebe em POST /nexumPay, com X-NexumPay-Ts e X-NexumPay-Assinatura = HMAC-SHA256 de "ts.corpo" (segredo NEXUM_PAY_SEGREDO).
 *   teste · clientes · vincular · pagamento (libera o que a cobrança bloqueou) · atraso (régua do DATACON) · modo (cobrança pelo Nexum Pay)
 *   cancelar · bloquear · desbloquear · excluir (cancelamento de contrato e ações do Portal do Dono do Nexum Pay, 20/12/2026)
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { db, agora } from './contexto';
import { liberarAposPagamento, aplicarAtrasoNexumPay } from './suporteMais';
import { prepararAuditoria } from './lib/auditoria';
import { notificar } from './comum';

const P = db.collection('plataforma');
const EMPRESAS = P.doc('registro').collection('empresas');
const COB = db.collection('cobrancas');
const T = (tid: string) => db.collection('tenants').doc(tid);
const falha = (m: string, s = 400) => Object.assign(new Error(m), { status: s });

export function conferirNexumPay(ts: string, ass: string, corpo: string) {
  const seg = String(process.env.NEXUM_PAY_SEGREDO || '');
  if (seg.length < 32) throw falha('Integração com o Nexum Pay não configurada no DATACON (segredo NEXUM_PAY_SEGREDO).', 503);
  if (!/^\d{13}$/.test(ts) || Math.abs(Date.now() - Number(ts)) > 5 * 60e3) throw falha('Assinatura vencida.', 401);
  const esp = createHmac('sha256', seg).update(`${ts}.${corpo}`).digest('hex');
  if (ass.length !== esp.length || !timingSafeEqual(Buffer.from(ass), Buffer.from(esp))) throw falha('Assinatura inválida.', 401);
}

export async function integracaoNexumPay(b: any) {
  const acao = String(b?.acao || '');
  if (acao === 'teste') return { ok: true, sistema: 'DATACON', mensagem: 'Servidor do DATACON conectado.', cobrancaPeloNexumPay: (await P.doc('nexumPay').get()).get('ligado') === true };
  if (acao === 'clientes') {
    const s = await EMPRESAS.get();
    return { itens: s.docs.filter((d) => d.get('demo') !== true).map((d) => { const e = d.data() as any, a = e.assinatura || {};
      return { id: d.id, nome: e.nomeFantasia || e.nome || e.razaoSocial || d.id, razao: e.razaoSocial || e.nome || '', doc: String(e.cnpj || '').replace(/\D/g, ''), email: e.responsavelEmail || '', telefone: e.responsavelTelefone || '', responsavel: e.responsavelNome || '',
        plano: e.plano || '', valor: a.situacao === 'CORTESIA' ? 0 : Number(a.valor) || 0, diaVencimento: Number(a.diaVencimento) || 10, situacao: e.situacao || '', ativo: e.situacao !== 'CANCELADA' && a.situacao !== 'CANCELADA' && a.situacao !== 'CORTESIA', matricula: e.nexumPayMatricula || '',
        // data do cadastro (aceite do contrato): o Nexum Pay usa para saber se a empresa tem o contrato com prazo mínimo
        contratoAceiteEm: Number(e.criadoEm) || null, contratoVersao: String(e.contratoVersao || '') }; }) };
  }
  if (acao === 'vincular') {
    for (const it of (Array.isArray(b.itens) ? b.itens : []).slice(0, 500)) if (/^[\w-]{3,60}$/.test(String(it.id)) && /^M\d{7}$/.test(String(it.matricula))) await EMPRESAS.doc(String(it.id)).set({ nexumPayMatricula: it.matricula }, { merge: true }).catch(() => null);
    return { ok: true };
  }
  if (acao === 'manutencao') {
    await db.collection('statusSistema').doc('manutencao').set({ ativo: !!b.ativo, mensagem: String(b.mensagem || '').slice(0, 400), previsao: String(b.previsao || '').slice(0, 40), em: agora(), por: String(b.por || 'Nexum Pay').slice(0, 80) });
    return { ok: true };
  }
  if (acao === 'modo') { await P.doc('nexumPay').set({ ligado: !!b.ligado, em: agora() }, { merge: true }); return { ok: true }; }
  const tid = String(b.id || ''); if (!/^[\w-]{3,60}$/.test(tid)) throw falha('Empresa inválida.');
  if (acao === 'pagamento') {
    // mensalidades que o próprio DATACON tinha gerado e estão em aberto até este vencimento: quitadas pelo Nexum Pay
    const abertas = (await COB.where('tid', '==', tid).get()).docs.filter((c) => c.get('situacao') === 'ABERTA' && (!b.vencimento || Number(c.get('vencimento')) <= Date.parse(b.vencimento + 'T23:59:59-03:00')));
    for (const c of abertas) await c.ref.update({ situacao: 'PAGA', pagoEm: agora(), forma: 'Nexum Pay', obs: `Fatura ${b.faturaId || ''} paga no Nexum Pay` }).catch(() => null);
    await EMPRESAS.doc(tid).set({ nexumPayUltimoPagamento: { em: agora(), valor: Number(b.valor) || 0, competencia: String(b.competencia || '') } }, { merge: true });
    const liberou = b.emDia === false ? false : await liberarAposPagamento(tid, { uid: 'sistema', nome: 'Nexum Pay', papel: 'PLATAFORMA' });
    return { ok: true, liberou };
  }
  if (acao === 'atraso') return { ok: true, passo: await aplicarAtrasoNexumPay(tid, Math.max(0, Number(b.dias) || 0), Number(b.total) || 0, Number(b.qtd) || 1) };
  if (['cancelar', 'bloquear', 'desbloquear', 'excluir'].includes(acao)) return acaoContrato(tid, acao, String(b.motivo || '').slice(0, 200));
  throw falha('Ação inválida.');
}

/** Cancelamento e bloqueio pedidos pelo Nexum Pay. A empresa fica fora do ar (as regras só deixam entrar empresa ATIVA);
 *  "desbloquear" volta só o que o Nexum Pay fez. "excluir" registra o pedido: a exclusão dos dados é feita pelo Admin Master. */
async function acaoContrato(tid: string, acao: string, motivo: string) {
  const [t, e] = await Promise.all([T(tid).get(), EMPRESAS.doc(tid).get()]);
  if (!t.exists) throw falha('Empresa não encontrada.', 404);
  if (acao === 'excluir') {
    await EMPRESAS.doc(tid).set({ exclusaoPedida: { em: agora(), por: 'Nexum Pay', motivo } }, { merge: true });
    return { ok: true, pendente: true, mensagem: 'Pedido de exclusão registrado no DATACON: o Admin Master conclui a exclusão.' };
  }
  const marca = e.get('nexumPayBloqueio') || null;
  if (acao === 'desbloquear') {
    if (!marca) return { ok: true, nada: true };
    const volta = String(marca.situacaoAntes || 'ATIVA');
    await db.runTransaction(async (tx) => {
      const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
      tx.update(T(tid), { situacao: volta });
      tx.update(EMPRESAS.doc(tid), { situacao: volta, situacaoMotivo: 'Liberada pelo Nexum Pay', situacaoEm: agora(), situacaoAuto: false, nexumPayBloqueio: null, ...(marca.acao === 'cancelar' && marca.assinaturaAntes ? { 'assinatura.situacao': marca.assinaturaAntes } : {}) });
      aP.registrar({ operacao: 'Empresa liberada pelo Nexum Pay', uid: 'sistema', nome: 'Nexum Pay', papel: 'PLATAFORMA', alvo: tid });
      aT.registrar({ operacao: 'Empresa liberada pelo Nexum Pay', uid: 'sistema', nome: 'Nexum Pay', papel: 'PLATAFORMA', alvo: tid });
      notificar(tx, tid, 'ADMIN', 'SITUACAO_EMPRESA', 'O acesso ao DATACON foi liberado.');
      aP.fechar(); aT.fechar();
    });
    return { ok: true };
  }
  const nova = acao === 'cancelar' ? 'CANCELADA' : 'SUSPENSA', antes = marca ? marca.situacaoAntes : (t.get('situacao') || 'ATIVA');
  const op = acao === 'cancelar' ? 'Contrato cancelado pelo Nexum Pay' : 'Empresa bloqueada pelo Nexum Pay';
  await db.runTransaction(async (tx) => {
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    tx.update(T(tid), { situacao: nova });
    tx.set(EMPRESAS.doc(tid), { situacao: nova, situacaoMotivo: motivo || op, situacaoEm: agora(), situacaoAuto: false,
      nexumPayBloqueio: { acao, em: agora(), motivo, situacaoAntes: antes, assinaturaAntes: marca?.assinaturaAntes || e.get('assinatura')?.situacao || null },
      ...(acao === 'cancelar' ? { assinatura: { ...(e.get('assinatura') || {}), situacao: 'CANCELADA' } } : {}) }, { merge: true });
    aP.registrar({ operacao: op, uid: 'sistema', nome: 'Nexum Pay', papel: 'PLATAFORMA', alvo: tid, motivo });
    aT.registrar({ operacao: op, uid: 'sistema', nome: 'Nexum Pay', papel: 'PLATAFORMA', alvo: tid, motivo });
    notificar(tx, tid, 'ADMIN', 'SITUACAO_EMPRESA', acao === 'cancelar' ? 'O contrato do DATACON foi cancelado. O termo de encerramento foi enviado por e-mail.' : 'O acesso ao DATACON foi bloqueado. Fale com o suporte.');
    aP.fechar(); aT.fechar();
  });
  return { ok: true, situacao: nova };
}
