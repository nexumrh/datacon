/**
 * DATACON ↔ NEXUM PAY (app onde as empresas pagam a mensalidade do sistema).
 * O Worker recebe em POST /nexumPay, com X-NexumPay-Ts e X-NexumPay-Assinatura = HMAC-SHA256 de "ts.corpo" (segredo NEXUM_PAY_SEGREDO).
 *   teste · clientes · vincular · pagamento (libera o que a cobrança bloqueou) · atraso (régua do DATACON) · modo (cobrança pelo Nexum Pay)
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { db, agora } from './contexto';
import { liberarAposPagamento, aplicarAtrasoNexumPay } from './suporteMais';

const P = db.collection('plataforma');
const EMPRESAS = P.doc('registro').collection('empresas');
const COB = db.collection('cobrancas');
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
        plano: e.plano || '', valor: a.situacao === 'CORTESIA' ? 0 : Number(a.valor) || 0, diaVencimento: Number(a.diaVencimento) || 10, situacao: e.situacao || '', ativo: e.situacao !== 'CANCELADA' && a.situacao !== 'CANCELADA' && a.situacao !== 'CORTESIA', matricula: e.nexumPayMatricula || '' }; }) };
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
  throw falha('Ação inválida.');
}
