import { onCall, CallableRequest, HttpsError } from 'firebase-functions/v2/https';
import { defineString } from 'firebase-functions/params';
import { randomBytes } from 'node:crypto';
import { db, REGIAO, agora } from './contexto';
import { sha256 } from './lib/cadeia';

export const APP_URL = defineString('APP_URL', { default: 'https://datacon-homolog.web.app' });

/**
 * Envolve cada função: erros previstos (HttpsError) voltam com a mensagem; erros inesperados viram um registro técnico
 * na plataforma SEM os dados enviados (só nome da função, código e mensagem técnica) e uma mensagem genérica ao usuário.
 */
/** Observadores de recusas (prevenção de fraudes): recebem a chamada e o erro, nunca mudam a resposta. */
const observadores: Record<string, (req: CallableRequest<any>, e: HttpsError) => Promise<void>> = {};
export function aoRecusar(nome: string, f: (req: CallableRequest<any>, e: HttpsError) => Promise<void>) { observadores[nome] = f; }

/**
 * Operações que aceitam chave de idempotência (modo contingência, item 45): a mesma chave enviada de novo (reenvio da
 * fila offline, rede instável, duplo clique) devolve o resultado da primeira vez em vez de repetir a operação.
 */
export const IDEMPOTENTES = new Set(['criarVenda', 'registrarContagem', 'abrirChamado', 'confirmarPagamento', 'movimentarAcessorio']);
async function comIdempotencia<T>(nome: string, req: CallableRequest<any>, fn: (req: CallableRequest<any>) => Promise<T>): Promise<T> {
  const chave = req.data?._idem, tid = req.auth?.token?.tid, uid = req.auth?.uid;
  if (!IDEMPOTENTES.has(nome) || typeof chave !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(chave) || !tid || !uid || req.auth?.token?.plat) return fn(req);
  const ref = db.collection('tenants').doc(String(tid)).collection('idempotencia').doc(`${uid}_${chave}`);
  try { await ref.create({ fn: nome, status: 'PROCESSANDO', em: agora(), expira: new Date(agora() + 30 * 864e5) }); }
  catch {
    const s = await ref.get();
    if (s.get('fn') !== nome) throw new HttpsError('invalid-argument', 'Chave de operação reutilizada em outra operação.');
    if (s.get('status') === 'OK') return s.get('resultado') as T;
    throw new HttpsError('aborted', 'Esta operação já está sendo processada. Aguarde alguns segundos.');
  }
  try { const r = await fn(req); await ref.set({ fn: nome, status: 'OK', resultado: JSON.parse(JSON.stringify(r ?? null)), em: agora(), expira: new Date(agora() + 30 * 864e5) }); return r; }
  catch (e) { await ref.delete().catch(() => null); throw e; }
}

// manutenção geral (ligada pelo Admin Master ou pelo Nexum Pay): o servidor também recusa as chamadas das empresas
let manut: { em: number; ativo: boolean; msg: string } = { em: 0, ativo: false, msg: '' };
async function emManutencao() {
  if (Date.now() - manut.em > 20000) { const d = await db.collection('statusSistema').doc('manutencao').get().catch(() => null); manut = { em: Date.now(), ativo: !!d?.get('ativo'), msg: String(d?.get('mensagem') || '') }; }
  return manut;
}
export const esquecerManutencao = () => { manut.em = 0; };
export function chamada<T>(nome: string, fn: (req: CallableRequest<any>) => Promise<T>) {
  return onCall({ region: REGIAO, cors: true }, async (req) => {
    if (!req.auth?.token?.plat) { const m = await emManutencao(); if (m.ativo) throw new HttpsError('unavailable', `DATACON em manutenção. ${m.msg || 'Volte em instantes.'}`); }
    try { return await comIdempotencia(nome, req, fn); }
    catch (e: any) {
      if (e instanceof HttpsError) { if (observadores[nome]) await observadores[nome](req, e).catch(() => null); throw e; }
      const ref = db.collection('plataforma').doc('tecnico').collection('erros').doc();
      await ref.set({ funcao: nome, em: agora(), mensagem: String(e?.message || e).slice(0, 500), uid: req.auth?.uid || null, tid: req.auth?.token?.tid || null }).catch(() => {});
      throw new HttpsError('internal', `Não foi possível concluir a operação. Código do erro: ${ref.id}`);
    }
  });
}

export function novoToken(): { token: string; hash: string } {
  const token = randomBytes(24).toString('base64url');
  return { token, hash: sha256(token) };
}

/**
 * Notificação interna (item 40). para: uid do destinatário, 'ADMIN' (administradores) ou 'LOJA' (equipe da loja lojaId,
 * além dos administradores, que veem todas as lojas).
 */
export function notificar(tx: FirebaseFirestore.Transaction | FirebaseFirestore.WriteBatch, tid: string, para: string, tipo: string, texto: string, ref?: string, lojaId?: string) {
  (tx as any).create(db.collection('tenants').doc(tid).collection('notificacoes').doc(), { para, tipo, texto, ref: ref || null, lojaId: lojaId || null, lida: false, em: agora() });
}

/** Senha de acesso: 6 números (padrão dos portais, igual à NexumCell). O login do Firebase exige no mínimo 6 caracteres. */
export const senhaForte = (s: unknown): boolean => typeof s === 'string' && /^\d{6}$/.test(s);
