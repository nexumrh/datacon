/**
 * Verificação em duas etapas própria (aplicativo autenticador), no lugar da do Identity Platform (que é paga).
 * O código confirmado grava na conta a marca mfa = auth_time do login atual: vale só para ESTE login
 * (outro login, em outro aparelho, tem outro auth_time e precisa do código de novo). Regras e servidor conferem a marca.
 * Obrigatória para a plataforma; opcional para usuários das empresas (quem ativar passa a precisar sempre).
 */
import { db, auth, erro, exigirLogin, agora } from './contexto';
import { chamada } from './comum';
import { cifrar, decifrar } from './lib/cifra';
import { chaveDaPlataforma } from './chaves';
import { novoSegredo, verificar, urlOtp } from './lib/totp';

const SEG = (uid: string) => db.collection('segredos2fa').doc(uid);
async function marcarLogin(uid: string, authTime: number, extra: Record<string, unknown> = {}) {
  const u = await auth.getUser(uid);
  await auth.setCustomUserClaims(uid, { ...(u.customClaims || {}), ...extra, mfa: authTime });
}
async function conferir(uid: string, cod: string) {
  const s = await SEG(uid).get();
  if (!s.exists) throw erro('failed-precondition', 'Verificação em duas etapas não cadastrada.');
  const sg = decifrar<string>(await chaveDaPlataforma(), s.get('segredo'));
  const falhas = Number(s.get('falhas') || 0), ate = Number(s.get('bloqueadoAte') || 0);
  if (ate > agora()) throw erro('resource-exhausted', 'Muitos códigos errados. Aguarde alguns minutos.');
  const passo = verificar(sg, String(cod || ''), agora(), Number(s.get('ultimoPasso') ?? -1));
  if (passo === null) { await SEG(uid).update({ falhas: falhas + 1, ...(falhas + 1 >= 5 ? { bloqueadoAte: agora() + 5 * 60e3, falhas: 0 } : {}) }); throw erro('invalid-argument', 'Código incorreto ou já usado. Confira o horário do celular.'); }
  await SEG(uid).update({ ultimoPasso: passo, falhas: 0 });
  return s;
}

/** Começa o cadastro: gera a chave e devolve o endereço para o QR Code. */
export const iniciar2fa = chamada('iniciar2fa', async (req) => {
  const uid = exigirLogin(req), atual = await SEG(uid).get();
  if (atual.get('ativo')) throw erro('failed-precondition', 'A verificação em duas etapas já está ativa.');
  const sg = novoSegredo();
  await SEG(uid).set({ segredo: cifrar(await chaveDaPlataforma(), sg), ativo: false, criadoEm: agora(), falhas: 0 });
  return { segredo: sg, url: urlOtp(sg, String(req.auth!.token.email || uid).replace('@cpf.datacon.app', '')) };
});
/** Confirma o primeiro código: ativa e já libera este login. */
export const confirmar2fa = chamada('confirmar2fa', async (req) => {
  const uid = exigirLogin(req), s = await conferir(uid, req.data?.codigo);
  if (s.get('ativo')) throw erro('failed-precondition', 'Já estava ativa.');
  await SEG(uid).update({ ativo: true, ativadoEm: agora() });
  await marcarLogin(uid, Number(req.auth!.token.auth_time), { exige2fa: true });
  return { ok: true };
});
/** Código pedido a cada login de quem tem a verificação ativa. */
export const verificar2fa = chamada('verificar2fa', async (req) => {
  const uid = exigirLogin(req), s = await conferir(uid, req.data?.codigo);
  if (!s.get('ativo')) throw erro('failed-precondition', 'Verificação em duas etapas não ativada.');
  await marcarLogin(uid, Number(req.auth!.token.auth_time), { exige2fa: true });
  return { ok: true };
});
export const status2fa = chamada('status2fa', async (req) => {
  const uid = exigirLogin(req), s = await SEG(uid).get();
  return { ativo: !!s.get('ativo'), ativadoEm: s.get('ativadoEm') || null, esteLogin: req.auth!.token.mfa === req.auth!.token.auth_time };
});
/** Desligar: só usuários de empresa (plataforma é obrigatória), com um código válido. */
export const desativar2fa = chamada('desativar2fa', async (req) => {
  const uid = exigirLogin(req);
  if (req.auth!.token.plat) throw erro('failed-precondition', 'Na plataforma a verificação em duas etapas é obrigatória.');
  await conferir(uid, req.data?.codigo);
  await SEG(uid).delete();
  const u = await auth.getUser(uid), { mfa, exige2fa, ...resto } = (u.customClaims || {}) as any;
  await auth.setCustomUserClaims(uid, resto);
  return { ok: true };
});
