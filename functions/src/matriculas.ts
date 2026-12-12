/**
 * MATRÍCULAS: cada pessoa (administrador, gerente, vendedor, caixa e equipe do suporte) tem uma matrícula única no
 * formato M + 7 números aleatórios (ex.: M3799364), gerada pelo sistema. Dá para entrar digitando só os números
 * (o "M" é opcional) e a senha. O índice matriculas/{M…} fica só no servidor (as regras negam leitura).
 */
import { randomInt } from 'node:crypto';
import { db, auth, erro, exigirPlataforma, agora } from './contexto';
import { chamada } from './comum';
import { garantirIdEmpresa } from './idEmpresa';

const MAT = db.collection('matriculas');
const T = (tid: string) => db.collection('tenants').doc(tid);
const EQUIPE = db.collection('plataforma').doc('equipe').collection('usuarios');
export const ehMatricula = (m: unknown) => /^M\d{7,8}$/.test(String(m || ''));
export const normMatricula = (x: unknown) => { const d = String(x || '').toUpperCase().replace(/[^M0-9]/g, '').replace(/^M?/, ''); return /^\d{7,8}$/.test(d) ? `M${d}` : ''; };

/** Reserva uma matrícula nova (aleatória, sem repetir) e grava o índice. */
async function novaMatricula(dados: { tipo: 'MEMBRO' | 'SUPORTE'; uid: string; tid?: string | null; email: string }) {
  for (let i = 0; i < 12; i++) {
    const m = `M${randomInt(1000000, 10000000)}`;
    const ok = await db.runTransaction(async (tx) => { const s = await tx.get(MAT.doc(m)); if (s.exists) return false; tx.create(MAT.doc(m), { ...dados, tid: dados.tid || null, criadoEm: agora() }); return true; }).catch(() => false);
    if (ok) return m;
  }
  throw erro('resource-exhausted', 'Não foi possível gerar a matrícula. Tente de novo.');
}
/** Reserva a matrícula já na aprovação do cadastro (antes da pessoa ativar a conta): vai no e-mail de acesso. */
export async function reservarMatriculaConvite(tid: string, conviteId: string, email: string): Promise<string> {
  const ref = T(tid).collection('convites').doc(conviteId), c = await ref.get();
  if (ehMatricula(c.get('matricula'))) return c.get('matricula');
  const mat = await novaMatricula({ tipo: 'MEMBRO', uid: '', tid, email });
  await Promise.all([ref.update({ matricula: mat }), MAT.doc(mat).update({ conviteId })]);
  return mat;
}
/** Na ativação: liga a matrícula reservada no convite à conta criada. */
export async function vincularMatriculaReservada(tid: string, uid: string, mat: string) {
  if (!ehMatricula(mat)) return;
  await Promise.all([MAT.doc(mat).set({ uid }, { merge: true }), T(tid).collection('membros').doc(uid).update({ matricula: mat })]);
}
/** Matrícula da pessoa na empresa (gera na primeira vez; a antiga fica em matriculaAntiga). */
export async function garantirMatriculaMembro(tid: string, uid: string): Promise<string> {
  const ref = T(tid).collection('membros').doc(uid), m = await ref.get();
  if (!m.exists) throw erro('not-found', 'Usuário não encontrado.');
  if (ehMatricula(m.get('matricula'))) return m.get('matricula');
  const u = await auth.getUser(uid);
  const mat = await novaMatricula({ tipo: 'MEMBRO', uid, tid, email: String(u.email || '') });
  await ref.update({ matricula: mat, ...(m.get('matricula') ? { matriculaAntiga: m.get('matricula') } : {}) });
  return mat;
}
export async function garantirMatriculaSuporte(uid: string): Promise<string> {
  const ref = EQUIPE.doc(uid), s = await ref.get();
  if (!s.exists) throw erro('not-found', 'Atendente não encontrado.');
  if (ehMatricula(s.get('matricula'))) return s.get('matricula');
  const u = await auth.getUser(uid);
  const mat = await novaMatricula({ tipo: 'SUPORTE', uid, email: String(u.email || '') });
  await ref.update({ matricula: mat, ...(s.get('matricula') ? { matriculaAntiga: s.get('matricula') } : {}) });
  return mat;
}

/** A própria pessoa vê (e gera, se ainda não tiver) a sua matrícula. */
export const minhaMatricula = chamada('minhaMatricula', async (req) => {
  const uid = req.auth?.uid; if (!uid) throw erro('unauthenticated', 'Entre para continuar.');
  if (req.auth!.token.plat) return { matricula: await garantirMatriculaSuporte(uid) };
  const tid = String(req.data?.tid || ''); if (!tid) throw erro('invalid-argument', 'Empresa não informada.');
  return { matricula: await garantirMatriculaMembro(tid, uid) };
});

/** Admin Master: gera as matrículas novas de todo mundo (empresas e equipe do suporte). Pode rodar mais de uma vez. */
export const gerarMatriculasTodas = chamada('gerarMatriculasTodas', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  let n = 0;
  for (const u of (await EQUIPE.get()).docs) if (!ehMatricula(u.get('matricula'))) { await garantirMatriculaSuporte(u.id).catch(() => null); n++; }
  for (const t of (await db.collection('tenants').limit(500).get()).docs) await garantirIdEmpresa(t.id).catch(() => null);
  for (const t of (await db.collection('tenants').limit(500).get()).docs)
    for (const m of (await t.ref.collection('membros').get()).docs) if (!ehMatricula(m.get('matricula')) && !m.get('removido')) { await garantirMatriculaMembro(t.id, m.id).catch(() => null); n++; }
  return { geradas: n };
});

/**
 * Entrar com a matrícula: o servidor confere a senha no Firebase Authentication e devolve um token de entrada.
 * Depois de 5 tentativas erradas a matrícula fica bloqueada por 15 minutos.
 */
export const entrarComMatricula = chamada('entrarComMatricula', async (req) => {
  const d = req.data || {}, mat = normMatricula(d.matricula), senha = String(d.senha || ''), chave = String(process.env.FIREBASE_API_KEY || d.chaveWeb || '');
  if (!mat) throw erro('invalid-argument', 'Matrícula inválida: são 7 números (o M é opcional).');
  if (!senha) throw erro('invalid-argument', 'Digite a senha.');
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(chave)) throw erro('failed-precondition', 'Entrada por matrícula indisponível neste aplicativo.');
  const ref = MAT.doc(mat), s = await ref.get();
  if (Number(s.get('bloqueadoAte')) > agora()) throw erro('resource-exhausted', 'Muitas tentativas erradas. Tente de novo em alguns minutos.');
  const falha = async () => { if (s.exists) { const f = (Number(s.get('falhas')) || 0) + 1; await ref.update(f >= 5 ? { falhas: 0, bloqueadoAte: agora() + 15 * 60e3 } : { falhas: f }).catch(() => null); } throw erro('permission-denied', 'Matrícula ou senha incorreta.'); };
  if (!s.exists || !s.get('email')) return falha();
  // no Minhas Metas entram a equipe das empresas e o Admin Master (na Empresa de teste dele)
  if (d.portal === 'metas') { if (!['MEMBRO', 'SUPORTE'].includes(s.get('tipo'))) return falha(); }
  else if (d.portal === 'suporte' || d.portal === 'master') { if (s.get('tipo') !== 'SUPORTE') return falha(); } else if (s.get('tipo') !== 'MEMBRO') return falha();
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(chave)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: s.get('email'), password: senha, returnSecureToken: false }) });
  if (!r.ok) { const j: any = await r.json().catch(() => ({})); if (/USER_DISABLED/.test(j?.error?.message || '')) throw erro('permission-denied', 'Acesso bloqueado. Fale com o administrador.'); if (/TOO_MANY/.test(j?.error?.message || '')) throw erro('resource-exhausted', 'Muitas tentativas. Tente de novo em alguns minutos.'); return falha(); }
  if (s.get('falhas')) await ref.update({ falhas: 0 }).catch(() => null);
  const token = await auth.createCustomToken(String(s.get('uid')));
  return { token, tid: s.get('tid') || null };
});
