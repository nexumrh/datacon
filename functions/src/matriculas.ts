/**
 * MATRÍCULAS: cada pessoa (administrador, gerente, vendedor, caixa e equipe do suporte) tem uma matrícula única no
 * formato M + 7 números aleatórios (ex.: M3799364), gerada pelo sistema. Dá para entrar digitando só os números
 * (o "M" é opcional) e a senha. O índice matriculas/{M…} fica só no servidor (as regras negam leitura).
 */
import { randomInt, createHash } from 'node:crypto';
import { db, auth, erro, exigirPlataforma, agora } from './contexto';
import { chamada, notificar } from './comum';
import { garantirIdEmpresa } from './idEmpresa';
import { emailDoCpf, DOMINIO_CPF } from './lib/valida';
import { tipoDeLogin } from './lib/login';
import { links } from './email';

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
  // o e-mail do índice é o da conta (quem entra por CPF tem o e-mail técnico do CPF, não o e-mail do cadastro)
  const email = await auth.getUser(uid).then((u) => String(u.email || '')).catch(() => '');
  await Promise.all([MAT.doc(mat).set({ uid, ...(email ? { email } : {}) }, { merge: true }), T(tid).collection('membros').doc(uid).update({ matricula: mat })]);
}
/** Matrícula da pessoa na empresa (gera na primeira vez; a antiga fica em matriculaAntiga). */
export async function garantirMatriculaMembro(tid: string, uid: string): Promise<string> {
  const ref = T(tid).collection('membros').doc(uid), m = await ref.get();
  if (!m.exists) throw erro('not-found', 'Usuário não encontrado.');
  if (ehMatricula(m.get('matricula'))) {
    // conserta o índice antigo: matrícula reservada no convite que ficou sem a conta ligada
    const mat = String(m.get('matricula')), ix = await MAT.doc(mat).get().catch(() => null);
    if (ix && (!ix.exists || !ix.get('uid'))) {
      const em = await auth.getUser(uid).then((u) => String(u.email || '')).catch(() => '');
      await MAT.doc(mat).set({ tipo: 'MEMBRO', uid, tid, ...(em ? { email: em } : {}), ...(ix.exists ? {} : { criadoEm: agora() }) }, { merge: true }).catch(() => null);
    }
    return mat;
  }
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
 * Entrar pelo servidor com CPF ou matrícula (o e-mail entra direto no Firebase). O servidor acha a conta pelo cadastro,
 * confere a senha no Firebase Authentication e devolve um token de entrada. Vale para todos os perfis da empresa,
 * inclusive o administrador, que tem a conta no e-mail mas pode digitar o CPF ou a matrícula.
 * Depois de 5 tentativas erradas o login fica bloqueado por 15 minutos.
 */
const FALHAS = db.collection('entradaFalhas');
const REGISTRO = db.collection('plataforma').doc('registro');
const PEDIDOS = db.collection('pedidosSenha');
const hashLogin = (x: string) => createHash('sha256').update('login:' + x).digest('hex').slice(0, 40);

/** Conta pelo CPF: índice geral, e-mail técnico do CPF, cadastro da conta e, por último, os cadastros das empresas. */
export async function uidDoCpf(cpf: string): Promise<string> {
  const g = await db.collection('cpfs').doc(cpf).get().catch(() => null);
  if (g?.exists && g.get('uid')) return String(g.get('uid'));
  try { return (await auth.getUserByEmail(emailDoCpf(cpf))).uid; } catch { /* sem conta com o e-mail técnico */ }
  const c = await db.collection('contas').where('cpf', '==', cpf).limit(3).get().catch(() => null);
  if (c?.size === 1) return c.docs[0].id;
  const m = await db.collectionGroup('membros').where('cpf', '==', cpf).limit(10).get().catch(() => null);
  const uids = [...new Set<string>((m?.docs || []).filter((d) => !d.get('removido')).map((d) => String(d.id)))];
  return uids.length === 1 ? uids[0] : '';
}

/**
 * Conta do administrador pelo CNPJ da empresa: o administrador principal (quem contratou, adminUid do cadastro).
 * Se ele não for mais administrador ativo e a empresa tiver um único administrador ativo, entra esse.
 * Os outros administradores entram com a matrícula, o CPF ou o e-mail.
 */
export async function uidDoCnpj(cnpj: string): Promise<{ uid: string; tid: string }> {
  const c = await REGISTRO.collection('cnpjs').doc(cnpj).get().catch(() => null), tid = String(c?.get('tenantId') || '');
  if (!tid) return { uid: '', tid: '' };
  const e = await REGISTRO.collection('empresas').doc(tid).get().catch(() => null), principal = String(e?.get('adminUid') || '');
  if (principal) { const m = await T(tid).collection('membros').doc(principal).get().catch(() => null); if (m?.exists && m.get('papel') === 'ADMIN' && m.get('status') === 'ATIVO' && !m.get('removido')) return { uid: principal, tid }; }
  const adm = await T(tid).collection('membros').where('papel', '==', 'ADMIN').limit(20).get().catch(() => null);
  const ativos = (adm?.docs || []).filter((d) => d.get('status') === 'ATIVO' && !d.get('removido'));
  return ativos.length === 1 ? { uid: ativos[0].id, tid } : { uid: '', tid };
}

export const entrarComMatricula = chamada('entrarComMatricula', async (req) => {
  const d = req.data || {}, senha = String(d.senha || ''), chave = String(process.env.FIREBASE_API_KEY || d.chaveWeb || '');
  const l = tipoDeLogin(d.login ?? d.matricula ?? d.cpf);
  if (l.tipo !== 'CPF' && l.tipo !== 'CNPJ' && l.tipo !== 'MATRICULA') throw erro('invalid-argument', 'Digite o CNPJ da empresa (administrador), o CPF ou a matrícula (7 números, o M é opcional).');
  if (!senha) throw erro('invalid-argument', 'Digite a senha.');
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(chave)) throw erro('failed-precondition', 'Entrada por CPF ou matrícula indisponível neste aplicativo.');
  const plat = d.portal === 'suporte' || d.portal === 'master', porMat = l.tipo === 'MATRICULA';
  const ref = porMat ? MAT.doc(l.valor) : FALHAS.doc(hashLogin(l.valor)), s = await ref.get();
  if (Number(s.get('bloqueadoAte')) > agora()) throw erro('resource-exhausted', `Muitas tentativas com a senha errada. Tente de novo daqui a ${Math.max(1, Math.ceil((Number(s.get('bloqueadoAte')) - agora()) / 60e3))} minuto(s).`);
  // só conta como tentativa errada a senha que o Firebase recusou; login não reconhecido não trava a matrícula
  const falha = async (contar = false): Promise<never> => {
    const f = (Number(s.get('falhas')) || 0) + 1, dados = f >= 5 ? { falhas: 0, bloqueadoAte: agora() + 15 * 60e3 } : { falhas: f };
    if (contar) { if (porMat) { if (s.exists) await ref.update(dados).catch(() => null); } else await ref.set({ ...dados, em: agora() }, { merge: true }).catch(() => null); }
    throw erro('permission-denied', porMat ? 'Matrícula ou senha incorreta.' : l.tipo === 'CNPJ' ? 'CNPJ ou senha incorretos.' : 'CPF ou senha incorretos.');
  };
  let uid = '', email = '', tidLogin = '';
  if (porMat) {
    if (!s.exists) return falha();
    const tipo = s.get('tipo');
    // no Minhas Metas entram a equipe das empresas e o Admin Master (na Empresa de teste dele)
    if (d.portal === 'metas') { if (!['MEMBRO', 'SUPORTE'].includes(tipo)) return falha(); }
    else if (plat) { if (tipo !== 'SUPORTE') return falha(); } else if (tipo !== 'MEMBRO') return falha();
    uid = String(s.get('uid') || '');
    // matrícula reservada no convite que ficou sem a conta ligada: a conta está no convite ativado
    if (!uid && s.get('conviteId') && s.get('tid')) uid = String((await T(String(s.get('tid'))).collection('convites').doc(String(s.get('conviteId'))).get()).get('uid') || '');
    email = String(s.get('email') || '');
  } else if (l.tipo === 'CNPJ') {
    if (plat) return falha();
    ({ uid, tid: tidLogin } = await uidDoCnpj(l.valor));
    if (!uid) return falha();
  } else {
    if (plat) return falha();
    uid = await uidDoCpf(l.valor);
  }
  if (uid) {
    // o e-mail vem da conta, não do índice: quem entra por CPF tem o e-mail técnico do CPF, não o e-mail do cadastro
    const u = await auth.getUser(uid).catch(() => null);
    if (!u) return falha();
    if (u.disabled) throw erro('permission-denied', 'Acesso bloqueado. Fale com o administrador da sua empresa.');
    if (!porMat && (u.customClaims as any)?.plat) return falha();
    email = String(u.email || '');
    if (porMat && email && (s.get('uid') !== uid || s.get('email') !== email)) await ref.set({ uid, email }, { merge: true }).catch(() => null);
  }
  if (!email) return falha();
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(chave)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: senha, returnSecureToken: false }) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) { if (/USER_DISABLED/.test(j?.error?.message || '')) throw erro('permission-denied', 'Acesso bloqueado. Fale com o administrador.'); if (/TOO_MANY/.test(j?.error?.message || '')) throw erro('resource-exhausted', 'Muitas tentativas. Tente de novo em alguns minutos.'); if (!/INVALID_PASSWORD|INVALID_LOGIN_CREDENTIALS|EMAIL_NOT_FOUND/.test(j?.error?.message || '')) { console.error('entrar: conferência da senha falhou', r.status, String(j?.error?.message || '').slice(0, 120)); throw erro('failed-precondition', 'Não foi possível conferir a senha agora. Tente de novo em instantes.'); } return falha(true); }
  if (s.get('falhas')) await ref.update({ falhas: 0 }).catch(() => null);
  const token = await auth.createCustomToken(String(uid || j.localId));
  return { token, tid: s.get('tid') || tidLogin || null };
});

/**
 * Esqueci a senha com CPF, matrícula ou e-mail. Administrador (conta com e-mail de verdade): o link de nova senha vai
 * só para o e-mail da conta. Gerente, vendedor e caixa (entram por CPF, o e-mail técnico não recebe mensagens): o
 * administrador da empresa é avisado, e o gerente da loja também quando é vendedor, para gerar o link no sistema.
 * A resposta é sempre a mesma, para não revelar se o login existe.
 */
export const pedirNovaSenha = chamada('pedirNovaSenha', async (req) => {
  const l = tipoDeLogin(req.data?.login);
  if (l.tipo === 'INVALIDO') throw erro('invalid-argument', 'Digite o CNPJ, o CPF, a matrícula ou o e-mail e toque de novo em "Esqueci a senha".');
  const hora = new Date(agora()).toISOString().slice(0, 13).replace(/\D/g, '');
  const lim = PEDIDOS.doc('l_' + hashLogin(l.valor) + '_' + hora), n = Number((await lim.get()).get('n')) || 0;
  if (n >= 5) throw erro('resource-exhausted', 'Muitos pedidos para este login. Tente de novo daqui a uma hora.');
  await lim.set({ n: n + 1, em: agora(), expiraEm: agora() + 2 * 36e5 }, { merge: true });
  let uid = '';
  if (l.tipo === 'EMAIL') uid = await auth.getUserByEmail(l.valor).then((u) => u.uid).catch(() => '');
  else if (l.tipo === 'MATRICULA') uid = String((await MAT.doc(l.valor).get()).get('uid') || '');
  else if (l.tipo === 'CNPJ') uid = (await uidDoCnpj(l.valor)).uid;
  else uid = await uidDoCpf(l.valor);
  const u = uid ? await auth.getUser(uid).catch(() => null) : null;
  if (!u || u.disabled) return { ok: true };
  const em = String(u.email || '');
  if (em && !em.endsWith('@' + DOMINIO_CPF)) {
    const a = auth as any;
    if (typeof a.enviarLinkSenha === 'function') await a.enviarLinkSenha(em, links().sistema + 'entrar').catch(() => null);
    else await a.generatePasswordResetLink?.(em).catch(() => null);
    return { ok: true };
  }
  const ultimo = PEDIDOS.doc('u_' + uid), ult = await ultimo.get();
  if (Number(ult.get('em')) > agora() - 30 * 60e3) return { ok: true };
  await ultimo.set({ em: agora() }, { merge: true });
  const tids: string[] = ((await db.collection('contas').doc(uid).get()).get('tenants') || []).slice(0, 3);
  for (const tid of tids) {
    const m = await T(tid).collection('membros').doc(uid).get();
    if (!m.exists || m.get('removido') || m.get('status') !== 'ATIVO' || m.get('papel') === 'ADMIN') continue;
    const lojas: string[] = m.get('lojas') || [], vendedor = m.get('papel') === 'VENDEDOR';
    const g = await T(tid).collection('membros').where('papel', 'in', ['ADMIN', 'GERENTE']).limit(60).get();
    const para = g.docs.filter((x) => x.id !== uid && x.get('status') === 'ATIVO' && !x.get('removido') && (x.get('papel') === 'ADMIN' || (vendedor && (x.get('lojas') || []).some((y: string) => lojas.includes(y))))).map((x) => x.id).slice(0, 15);
    if (!para.length) continue;
    const b = db.batch();
    for (const p of para) notificar(b, tid, p, 'PEDIDO_SENHA', `${m.get('nome') || 'Uma pessoa da equipe'} pediu um link de nova senha. Gere em Gerentes e vendedores, no botão "Link de nova senha", e entregue a ela.`, uid);
    await b.commit();
  }
  return { ok: true };
});

/** Equipe técnica: tira a trava de 15 minutos por senha errada (matrícula, CPF e CNPJ). Devolve quantas travas havia. */
export async function destravarEntrada(d: { matricula?: string; cpf?: string; cnpj?: string }) {
  const refs = [d.matricula ? MAT.doc(String(d.matricula)) : null, d.cpf ? FALHAS.doc(hashLogin(String(d.cpf))) : null, d.cnpj ? FALHAS.doc(hashLogin(String(d.cnpj))) : null].filter(Boolean) as FirebaseFirestore.DocumentReference[];
  let travas = 0;
  for (const r of refs) {
    const s = await r.get().catch(() => null); if (!s?.exists) continue;
    if (Number(s.get('bloqueadoAte')) > agora() || Number(s.get('falhas')) > 0) { travas++; await r.update({ falhas: 0, bloqueadoAte: 0 }).catch(() => null); }
  }
  return travas;
}
/** Situação da trava de entrada (para mostrar à equipe técnica). */
export async function travaEntrada(d: { matricula?: string; cpf?: string; cnpj?: string }) {
  const refs = [d.matricula ? MAT.doc(String(d.matricula)) : null, d.cpf ? FALHAS.doc(hashLogin(String(d.cpf))) : null, d.cnpj ? FALHAS.doc(hashLogin(String(d.cnpj))) : null].filter(Boolean) as FirebaseFirestore.DocumentReference[];
  let falhas = 0, ate = 0;
  for (const r of refs) { const s = await r.get().catch(() => null); if (!s?.exists) continue; falhas = Math.max(falhas, Number(s.get('falhas')) || 0); ate = Math.max(ate, Number(s.get('bloqueadoAte')) || 0); }
  return { falhas, bloqueadoAte: ate > agora() ? ate : 0 };
}
