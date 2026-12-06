import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { getFunctions, httpsCallable, httpsCallableFromURL } from 'firebase/functions';

const cfg = {
  apiKey: import.meta.env.VITE_FB_API_KEY, authDomain: import.meta.env.VITE_FB_AUTH_DOMAIN, projectId: import.meta.env.VITE_FB_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FB_STORAGE_BUCKET, messagingSenderId: import.meta.env.VITE_FB_MESSAGING_SENDER_ID, appId: import.meta.env.VITE_FB_APP_ID,
};
export const configurado = Boolean(cfg.apiKey && cfg.projectId);
export const CHAVE_WEB = String(cfg.apiKey || '');
export const AMBIENTE = String(import.meta.env.VITE_AMBIENTE || '');

// Cada portal (master, administrador, gerente, vendedor) tem o próprio nome de app no Firebase: como todos ficam em
// nexumrh.github.io, assim o login de um portal não vaza para o outro (entrar no Admin Master não "loga" o portal do gerente).
const NOME_APP = /^[a-z]+$/.test(String(import.meta.env.VITE_PORTAL || '')) ? `datacon-${import.meta.env.VITE_PORTAL}` : '[DEFAULT]';
export const app = initializeApp(configurado ? cfg : { apiKey: 'nao-configurado', projectId: 'nao-configurado', appId: 'x' }, NOME_APP);
export const auth = getAuth(app);
auth.languageCode = 'pt';
// Cache local persistente: base do modo contingência (item 45). As escritas críticas continuam pelo servidor.
export const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
export const fns = getFunctions(app, 'southamerica-east1');
/** Servidor: no plano grátis é o Worker da Cloudflare (VITE_SERVIDOR_URL); sem ele, as Cloud Functions do projeto. */
export const SERVIDOR = String(import.meta.env.VITE_SERVIDOR_URL || '').replace(/\/$/, '');
export const funcao = (nome: string) => (SERVIDOR ? httpsCallableFromURL(fns, `${SERVIDOR}/${nome}`, { timeout: 60000 }) : httpsCallable(fns, nome));

/** Chama uma Cloud Function e devolve a mensagem do servidor em português quando falha. */
export async function api<T = any>(nome: string, dados: Record<string, unknown> = {}): Promise<T> {
  try { return (await funcao(nome)(dados)).data as T; }
  catch (e: any) {
    const m = String(e?.message || '');
    if (e?.code === 'functions/unavailable' || /network|Failed to fetch/i.test(m)) throw new Error('Sem conexão com o servidor. Verifique a internet e tente de novo.');
    throw new Error(m.replace(/^FirebaseError:\s*/, '') || 'Não foi possível concluir a operação.');
  }
}

export function msgAuth(e: any): string {
  const c = String(e?.code || '');
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(c)) return 'Login ou senha incorretos.';
  if (c === 'auth/user-disabled') return 'Acesso bloqueado. Fale com o administrador da sua empresa ou com o suporte DATACON.';
  if (c === 'auth/too-many-requests') return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
  if (c === 'auth/email-already-in-use') return 'Este e-mail já tem conta. Entre com ele.';
  if (c === 'auth/weak-password') return 'Senha inválida: use 6 números.';
  if (c === 'auth/invalid-verification-code') return 'Código de verificação incorreto.';
  if (c === 'auth/requires-recent-login') return 'Por segurança, saia e entre de novo antes de fazer esta alteração.';
  if (c === 'auth/network-request-failed') return 'Sem conexão. Verifique a internet.';
  if (/blocking|permission-denied/i.test(String(e?.message))) return 'Acesso bloqueado. Fale com o suporte DATACON.';
  return e?.message || 'Não foi possível entrar.';
}
