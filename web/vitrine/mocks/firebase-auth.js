import { PERFIL } from './perfil.js';
const user = {
  uid: PERFIL.uid, email: PERFIL.email, displayName: PERFIL.nome, emailVerified: true,
  getIdToken: async () => 'demo', getIdTokenResult: async () => ({ claims: { tid: PERFIL.tid, plat: PERFIL.plat, auth_time: 1, mfa: 1, exige2fa: false }, authTime: new Date().toISOString(), token: 'demo' }),
};
const auth = { currentUser: user, languageCode: 'pt', authStateReady: async () => {} };
export function getAuth() { return auth; }
export function onIdTokenChanged(a, cb) { setTimeout(() => cb(user), 0); return () => {}; }
export function onAuthStateChanged(a, cb) { setTimeout(() => cb(user), 0); return () => {}; }
const nada = async () => ({ user });
export const signInWithEmailAndPassword = nada, signInWithCustomToken = nada, reauthenticateWithCredential = nada;
export async function signOut() {}
export async function sendPasswordResetEmail() {}
export async function updatePassword() {}
export const EmailAuthProvider = { credential: () => ({}) };
export class User {}
