// Substituto do firebase-admin/auth (Identity Toolkit REST) — funciona no plano grátis (Spark).
import { projeto, tokenAcesso, assinarJwt } from './firestore.js';
const IT = () => `https://identitytoolkit.googleapis.com/v1/projects/${projeto()}`;
async function it(cam, corpo) {
  const r = await fetch(`${IT()}${cam}`, { method: 'POST', headers: { Authorization: 'Bearer ' + (await tokenAcesso()), 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = String(j.error?.message || r.status);
    throw Object.assign(new Error('Auth: ' + m), { code: /EMAIL_EXISTS/.test(m) ? 'auth/email-already-exists' : /USER_NOT_FOUND|EMAIL_NOT_FOUND/.test(m) ? 'auth/user-not-found' : /INVALID_EMAIL/.test(m) ? 'auth/invalid-email' : /WEAK_PASSWORD/.test(m) ? 'auth/invalid-password' : 'auth/internal-error' });
  }
  return j;
}
const usuario = (u) => ({ uid: u.localId, email: u.email, displayName: u.displayName, disabled: !!u.disabled, emailVerified: !!u.emailVerified, customClaims: u.customAttributes ? JSON.parse(u.customAttributes) : {}, tokensValidAfterTime: u.validSince ? new Date(Number(u.validSince) * 1000).toUTCString() : undefined, metadata: { creationTime: u.createdAt, lastSignInTime: u.lastLoginAt } });
async function procurar(filtro) { const j = await it('/accounts:lookup', filtro); if (!j.users?.length) throw Object.assign(new Error('Usuário não encontrado'), { code: 'auth/user-not-found' }); return usuario(j.users[0]); }

// ---------- verificação do token de login (assinatura RS256 com as chaves públicas do Google) ----------
let chaves = { em: 0, k: {} };
async function chavePublica(kid) {
  if (!chaves.k[kid] || Date.now() - chaves.em > 3600e3) {
    const r = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
    const j = await r.json(); chaves = { em: Date.now(), k: Object.fromEntries((j.keys || []).map((k) => [k.kid, k])) };
  }
  const jwk = chaves.k[kid]; if (!jwk) throw Object.assign(new Error('Chave do token desconhecida'), { code: 'auth/argument-error' });
  return crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
}
const deB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
async function verifyIdToken(token) {
  const [h, p, s] = String(token || '').split('.');
  if (!s) throw Object.assign(new Error('Login ausente'), { code: 'auth/argument-error' });
  const cab = JSON.parse(new TextDecoder().decode(deB64url(h))), c = JSON.parse(new TextDecoder().decode(deB64url(p)));
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', await chavePublica(cab.kid), deB64url(s), new TextEncoder().encode(h + '.' + p));
  const agora = Date.now() / 1000, pid = projeto();
  if (!ok || cab.alg !== 'RS256' || c.aud !== pid || c.iss !== 'https://securetoken.google.com/' + pid || c.exp < agora || c.iat > agora + 300 || !c.sub)
    throw Object.assign(new Error('Login inválido ou vencido'), { code: 'auth/id-token-expired' });
  return { ...c, uid: c.sub };
}

const auth = {
  verifyIdToken,
  getUser: (uid) => procurar({ localId: [uid] }),
  getUserByEmail: (email) => procurar({ email: [email] }),
  async createUser(d) { const j = await it('/accounts', { email: d.email, password: d.password, displayName: d.displayName, disabled: d.disabled, emailVerified: d.emailVerified }); return auth.getUser(j.localId); },
  async updateUser(uid, d) { await it('/accounts:update', { localId: uid, ...(d.password ? { password: d.password } : {}), ...(d.email ? { email: d.email } : {}), ...(d.displayName !== undefined ? { displayName: d.displayName } : {}), ...(d.disabled !== undefined ? { disableUser: !!d.disabled } : {}), ...(d.emailVerified !== undefined ? { emailVerified: d.emailVerified } : {}) }); return auth.getUser(uid); },
  async setCustomUserClaims(uid, claims) { await it('/accounts:update', { localId: uid, customAttributes: JSON.stringify(claims || {}) }); },
  async listUsers(max = 1000, pageToken) {
    const q = new URLSearchParams({ maxResults: String(max) }); if (pageToken) q.set('nextPageToken', pageToken);
    const r = await fetch(`${IT()}/accounts:batchGet?${q}`, { headers: { Authorization: 'Bearer ' + (await tokenAcesso()) } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error('Auth: ' + String(j.error?.message || r.status)), { code: 'auth/internal-error' });
    return { users: (j.users || []).map(usuario), pageToken: j.nextPageToken || undefined };
  },
  async deleteUsers(uids) {
    const j = await it('/accounts:batchDelete', { localIds: uids, force: true });
    const errors = (j.errors || []).map((e) => ({ index: Number(e.index) || 0, error: { message: String(e.message || '') } }));
    return { successCount: uids.length - errors.length, failureCount: errors.length, errors };
  },
  async revokeRefreshTokens(uid) { await it('/accounts:update', { localId: uid, validSince: String(Math.floor(Date.now() / 1000)) }); },
  async generatePasswordResetLink(email) { const j = await it('/accounts:sendOobCode', { requestType: 'PASSWORD_RESET', email, returnOobLink: true }); return j.oobLink; },
  async createCustomToken(uid, claims) {
    const agora = Math.floor(Date.now() / 1000);
    return assinarJwt({ aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit', iat: agora, exp: agora + 3600, uid, ...(claims ? { claims } : {}) });
  },
  // manda (pelo próprio Firebase, sem Brevo) o e-mail com o link para a pessoa criar a senha
  async enviarLinkSenha(email, continueUrl) {
    try { await it('/accounts:sendOobCode', { requestType: 'PASSWORD_RESET', email, ...(continueUrl ? { continueUrl } : {}) }); }
    catch (e) { if (!continueUrl) throw e; await it('/accounts:sendOobCode', { requestType: 'PASSWORD_RESET', email }); }
  },
  async generateEmailVerificationLink(email) { const j = await it('/accounts:sendOobCode', { requestType: 'VERIFY_EMAIL', email, returnOobLink: true }); return j.oobLink; },
};
export const getAuth = () => auth;
