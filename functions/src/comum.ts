import { onCall, CallableRequest, HttpsError } from 'firebase-functions/v2/https';
import { defineString } from 'firebase-functions/params';
import { randomBytes } from 'crypto';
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

export function chamada<T>(nome: string, fn: (req: CallableRequest<any>) => Promise<T>) {
  return onCall({ region: REGIAO, cors: true }, async (req) => {
    try { return await fn(req); }
    catch (e: any) {
      if (e instanceof HttpsError) { if (observadores[nome]) await observadores[nome](req, e).catch(() => null); throw e; }
      const ref = db.collection('plataforma').doc('tecnico').collection('erros').doc();
      await ref.set({ funcao: nome, em: agora(), mensagem: String(e?.message || e).slice(0, 500), uid: req.auth?.uid || null }).catch(() => {});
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

export const senhaForte = (s: unknown): boolean => typeof s === 'string' && s.length >= 8 && s.length <= 128 && /[A-Za-z]/.test(s) && /\d/.test(s);
