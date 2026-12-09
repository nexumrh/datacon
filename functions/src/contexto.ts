/**
 * Contexto de segurança de toda chamada. O tenant SEMPRE vem da identidade autenticada (marca gravada pelo servidor),
 * nunca de um campo enviado pelo navegador (documento master, item 4).
 */
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { HttpsError, CallableRequest } from 'firebase-functions/v2/https';
import { Chave, pode, Overrides, PapelEmpresa, PapelPlataforma, ESCOPO } from './lib/perms';

if (!getApps().length) initializeApp();
export const db: Firestore = getFirestore();
export const auth = getAuth();
export const REGIAO = 'southamerica-east1';

export const erro = (codigo: 'permission-denied' | 'invalid-argument' | 'not-found' | 'failed-precondition' | 'already-exists' | 'unauthenticated' | 'resource-exhausted', msg: string) => new HttpsError(codigo, msg);

export function exigirLogin(req: CallableRequest): string {
  if (!req.auth?.uid) throw erro('unauthenticated', 'Entre no DATACON para continuar.');
  return req.auth.uid;
}
/** Login confirmado com o código do autenticador NESTE login (verificação própria ou a do Identity Platform). */
export const loginComDoisFatores = (req: CallableRequest) => req.auth?.token.mfa === req.auth?.token.auth_time || (Array.isArray(req.auth?.token.mfas) && (req.auth!.token.mfas as number[]).includes(Number(req.auth?.token.auth_time))) || !!(req.auth?.token.firebase as any)?.sign_in_second_factor;
/** Quem ativou a verificação em duas etapas só opera depois de digitar o código neste login. */
export function exigirCodigoSeAtivo(req: CallableRequest) {
  if (req.auth?.token.exige2fa && !loginComDoisFatores(req)) throw erro('unauthenticated', 'Digite o código do aplicativo autenticador para continuar.');
}

export interface CtxPlataforma { uid: string; papel: PapelPlataforma; nome: string }

export async function exigirPlataforma(req: CallableRequest, papeis: PapelPlataforma[] = ['OWNER']): Promise<CtxPlataforma> {
  const uid = exigirLogin(req);
  const papel = req.auth!.token.plat as PapelPlataforma | undefined;
  if (!papel || !papeis.includes(papel)) throw erro('permission-denied', 'Função exclusiva da administração da plataforma.');
  // Contas da plataforma só operam com verificação em duas etapas (TOTP) feita neste login.
  if (!loginComDoisFatores(req)) throw erro('failed-precondition', 'Ative e use a verificação em duas etapas para acessar a administração da plataforma.');
  const u = await db.collection('plataforma').doc('equipe').collection('usuarios').doc(uid).get();
  if (!u.exists || u.get('ativo') !== true || u.get('papel') !== papel) throw erro('permission-denied', 'Acesso da plataforma inativo.');
  return { uid, papel, nome: String(u.get('nome') || '') };
}

export interface CtxEmpresa {
  uid: string; tid: string; papel: PapelEmpresa; nome: string; lojas: string[]; escopo: 'todas' | 'lojas' | 'proprio';
  overrides: Overrides; tenantRef: FirebaseFirestore.DocumentReference; empresaNome: string; empresaId: string;
}

/** Carrega a empresa ativa da identidade e confere: empresa ATIVA e usuário ATIVO nela. */
export async function exigirEmpresa(req: CallableRequest): Promise<CtxEmpresa> {
  const uid = exigirLogin(req);
  const tid = req.auth!.token.tid as string | undefined;
  // conta da plataforma: só a própria empresa de teste (DEMO-…, demoDe = uid); empresas clientes nunca
  const plat = Boolean(req.auth!.token.plat);
  if (plat && !(tid && tid.startsWith('DEMO-'))) throw erro('permission-denied', 'Contas da plataforma não acessam dados de empresas.');
  if (plat && !loginComDoisFatores(req)) throw erro('failed-precondition', 'Use a verificação em duas etapas para entrar na empresa de teste.');
  exigirCodigoSeAtivo(req);
  if (!tid) throw erro('failed-precondition', 'Selecione a empresa para continuar.');
  const tenantRef = db.collection('tenants').doc(tid);
  const [t, m] = await Promise.all([tenantRef.get(), tenantRef.collection('membros').doc(uid).get()]);
  if (!t.exists) throw erro('permission-denied', 'Empresa não encontrada.');
  if (plat && t.get('demoDe') !== uid) throw erro('permission-denied', 'Contas da plataforma não acessam dados de empresas.');
  if (t.get('situacao') !== 'ATIVA') throw erro('permission-denied', 'O ambiente desta empresa está suspenso. Fale com o administrador da empresa.');
  if (!m.exists || m.get('status') !== 'ATIVO') throw erro('permission-denied', 'Seu acesso a esta empresa está bloqueado ou pendente.');
  const papel = m.get('papel') as PapelEmpresa;
  return {
    uid, tid, papel, nome: String(m.get('nome') || ''), lojas: (m.get('lojas') as string[]) || [],
    escopo: ESCOPO[papel] || 'proprio', overrides: (t.get('permissoes') as Overrides) || {}, tenantRef,
    empresaNome: String(t.get('nome') || ''), empresaId: String(t.get('idEmpresa') || ''),
  };
}

export function exigirPermissao(c: CtxEmpresa, chave: Chave) {
  if (!pode(c.papel, chave, c.overrides)) throw erro('permission-denied', 'Seu perfil não tem permissão para esta operação.');
}

/** Confere se a loja está no alcance do usuário (gerente, caixa e vendedor: só as lojas autorizadas). */
export function exigirLoja(c: CtxEmpresa, lojaId: string) {
  if (c.escopo === 'todas') return;
  if (!c.lojas.includes(lojaId)) throw erro('permission-denied', 'Esta loja não está entre as suas lojas autorizadas.');
}

export const agora = () => Date.now();
