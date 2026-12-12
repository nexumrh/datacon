/**
 * Verificação em duas etapas própria (aplicativo autenticador), no lugar da do Identity Platform (que é paga).
 * O código confirmado grava na conta a marca mfa = auth_time do login atual: vale só para ESTE login
 * (outro login, em outro aparelho, tem outro auth_time e precisa do código de novo). Regras e servidor conferem a marca.
 * Obrigatória para a plataforma; opcional para usuários das empresas (quem ativar passa a precisar sempre).
 */
import { db, auth, erro, exigirLogin, agora } from './contexto';
import { chamada, APP_URL, notificar } from './comum';
import { FieldValue } from 'firebase-admin/firestore';
import { randomBytes, createHash } from 'node:crypto';
import { exigirPlataforma, loginComDoisFatores } from './contexto';
import { prepararAuditoria } from './lib/auditoria';
import { enviarEmail } from './email';
import { texto } from './lib/valida';
import { cifrar, decifrar } from './lib/cifra';
import { chaveDaPlataforma } from './chaves';
import { novoSegredo, verificar, urlOtp } from './lib/totp';

/** Sessão do Minhas Metas (conta mm_<uid>): confere o código do autenticador da pessoa (metasDe), sem abrir o DATACON. */
function metasDeReq(req: any): string { const uid = String(req.auth?.uid || ''), de = req.auth?.token?.metasDe; return typeof de === 'string' && de && uid === 'mm_' + de ? de : ''; }
function naoNoMetas(uid: string) { if (uid.startsWith('mm_')) throw erro('permission-denied', 'Configure a verificação em duas etapas no DATACON.'); }
const SEG = (uid: string) => db.collection('segredos2fa').doc(uid);
async function marcarLogin(uid: string, authTime: number, extra: Record<string, unknown> = {}) {
  const u = await auth.getUser(uid);
  // guarda os últimos logins confirmados: confirmar o código num aparelho não derruba a sessão já confirmada em outro
  const ant = ((u.customClaims || {}) as any).mfas, mfas = [...new Set([...(Array.isArray(ant) ? ant : []), authTime])].slice(-8);
  await auth.setCustomUserClaims(uid, { ...(u.customClaims || {}), ...extra, mfa: authTime, mfas });
}
async function conferir(uid: string, cod: string) {
  const s = await SEG(uid).get();
  if (!s.exists) throw erro('failed-precondition', 'Verificação em duas etapas não cadastrada.');
  const sg = decifrar<string>(await chaveDaPlataforma(), s.get('segredo'));
  const falhas = Number(s.get('falhas') || 0), ate = Number(s.get('bloqueadoAte') || 0);
  if (ate > agora()) throw erro('resource-exhausted', 'Muitos códigos errados. Aguarde alguns minutos.');
  let passo = verificar(sg, String(cod || ''), agora(), Number(s.get('ultimoPasso') ?? -1));
  // autenticador novo enviado pelo Admin Master por e-mail: o primeiro código certo dele passa a valer e o antigo deixa de valer
  const pend = s.get('pendente');
  if (passo === null && pend?.segredo && Number(pend.expira) > agora()) {
    const sgN = decifrar<string>(await chaveDaPlataforma(), pend.segredo), pN = verificar(sgN, String(cod || ''), agora(), -1);
    if (pN !== null) { await SEG(uid).update({ segredo: pend.segredo, ultimoPasso: pN, falhas: 0, pendente: null, trocadoEm: agora(), trocadoPor: pend.criadoPor || null }); return (await SEG(uid).get()); }
  }
  if (passo === null) { await SEG(uid).update({ falhas: falhas + 1, ...(falhas + 1 >= 5 ? { bloqueadoAte: agora() + 5 * 60e3, falhas: 0 } : {}) }); throw erro('invalid-argument', 'Código incorreto ou já usado. Confira o horário do celular.'); }
  await SEG(uid).update({ ultimoPasso: passo, falhas: 0 });
  return s;
}

/** Começa o cadastro: gera a chave e devolve o endereço para o QR Code. */
export const iniciar2fa = chamada('iniciar2fa', async (req) => {
  const uid = exigirLogin(req); naoNoMetas(uid); const atual = await SEG(uid).get();
  if (atual.get('ativo')) throw erro('failed-precondition', 'A verificação em duas etapas já está ativa.');
  const sg = novoSegredo();
  await SEG(uid).set({ segredo: cifrar(await chaveDaPlataforma(), sg), ativo: false, criadoEm: agora(), falhas: 0 });
  return { segredo: sg, url: urlOtp(sg, String(req.auth!.token.email || uid).replace('@cpf.datacon.app', '')) };
});
/** Confirma o primeiro código: ativa e já libera este login. */
export const confirmar2fa = chamada('confirmar2fa', async (req) => {
  const uid = exigirLogin(req); naoNoMetas(uid); const s = await conferir(uid, req.data?.codigo);
  if (s.get('ativo')) throw erro('failed-precondition', 'Já estava ativa.');
  await SEG(uid).update({ ativo: true, ativadoEm: agora() });
  await marcarLogin(uid, Number(req.auth!.token.auth_time), { exige2fa: true });
  return { ok: true };
});
/** Código pedido a cada login de quem tem a verificação ativa. */
export const verificar2fa = chamada('verificar2fa', async (req) => {
  // na sessão do Minhas Metas o código é o do autenticador da própria pessoa (metasDe)
  const uid = exigirLogin(req), de = metasDeReq(req);
  if (de && (await db.collection('contas').doc(de).get()).get('bloqueadoPlataforma') === true) throw erro('permission-denied', 'Acesso bloqueado. Fale com o suporte DATACON.');
  const s = await conferir(de || uid, req.data?.codigo);
  if (!s.get('ativo')) throw erro('failed-precondition', 'Verificação em duas etapas não ativada.');
  await marcarLogin(uid, Number(req.auth!.token.auth_time), { exige2fa: true });
  return { ok: true };
});
export const status2fa = chamada('status2fa', async (req) => {
  const uid = exigirLogin(req), s = await SEG(uid).get();
  return { ativo: !!s.get('ativo'), ativadoEm: s.get('ativadoEm') || null, esteLogin: loginComDoisFatores(req) };
});
/** Desligar: só usuários de empresa (plataforma é obrigatória), com um código válido. */
export const desativar2fa = chamada('desativar2fa', async (req) => {
  const uid = exigirLogin(req); naoNoMetas(uid);
  if (req.auth!.token.plat) throw erro('failed-precondition', 'Na plataforma a verificação em duas etapas é obrigatória.');
  await conferir(uid, req.data?.codigo);
  await SEG(uid).delete();
  const u = await auth.getUser(uid), { mfa, mfas, exige2fa, ...resto } = (u.customClaims || {}) as any;
  await auth.setCustomUserClaims(uid, resto);
  return { ok: true };
});

// ======================= autenticador novo enviado por e-mail (Admin Master) =======================
const hashT = (t: string) => createHash('sha256').update(t).digest('hex');
const RAIZ = () => { try { return new URL(APP_URL.value()).origin + '/'; } catch { return 'https://nexumrh.github.io/'; } };
const PORTAL_DO_PAPEL: Record<string, string> = { ADMIN: 'administrador', FINANCEIRO: 'administrador', SUPORTE_INT: 'administrador', GERENTE: 'gerente-datacon', VENDEDOR: 'vendedor-datacon', CAIXA: 'administrador', OWNER: 'admin-master', SUPORTE: 'suporte-datacon' };
/**
 * Quem perdeu o celular ou o Google Autenticador: o Admin Master manda por e-mail um link com o QR Code novo.
 * O código antigo continua valendo até a pessoa usar o primeiro código do novo; o link vale 24 horas.
 * Para usuário de empresa, sempre a partir de um atendimento do SOLUTION (fica registrado no chamado e na auditoria da empresa).
 */
export const enviarNovoAutenticador = chamada('enviarNovoAutenticador', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), d = req.data || {}, motivo = texto(d.motivo, 200);
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe como a identidade da pessoa foi confirmada.');
  let uid = String(d.uid || ''), tid = '', protocolo = '', papel = '', emailDestino = String(d.email || '').trim().toLowerCase(), tecRef: FirebaseFirestore.DocumentReference | null = null;
  // a partir do chamado técnico aberto pelo SOLUTION: usa o atendimento e o e-mail que a pessoa informou
  if (d.tecnicoId) { tecRef = db.collection('chamadosTecnicos').doc(String(d.tecnicoId)); const tc = await tecRef.get(); if (!tc.exists || !tc.get('chamadoId')) throw erro('not-found', 'Chamado técnico sem atendimento ligado.'); d.chamadoId = tc.get('chamadoId'); emailDestino = emailDestino || String(tc.get('pedidoQr')?.email || ''); }
  if (!d.tecnicoId && d.chamadoId) throw erro('permission-denied', 'O QR Code de usuário de empresa só a equipe técnica envia, pelo chamado técnico.');
  if (emailDestino && !emailDestino.match(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/)) throw erro('invalid-argument', 'E-mail inválido.');
  if (d.chamadoId) { const ch = await db.collection('suporteChamados').doc(String(d.chamadoId)).get(); if (!ch.exists) throw erro('not-found', 'Chamado não encontrado.'); uid = String(ch.get('uid')); tid = String(ch.get('tid')); protocolo = String(ch.get('protocolo') || ch.id); papel = String(ch.get('papel') || ''); }
  else { const eq = await db.collection('plataforma').doc('equipe').collection('usuarios').doc(uid).get(); if (!eq.exists) throw erro('permission-denied', 'Para usuário de empresa, envie a partir do atendimento no SOLUTION.'); papel = String(eq.get('papel') || 'SUPORTE'); }
  const u = await auth.getUser(uid).catch(() => null); if (!u) throw erro('not-found', 'Usuário não encontrado.');
  // Fase 3 (regra do SaaS): o QR Code novo vai só para o e-mail do cadastro, nunca para um e-mail digitado no atendimento.
  const doLogin = String(u.email || '').endsWith('@cpf.datacon.app') ? '' : String(u.email || '').toLowerCase();
  const doMembro = tid ? String((await db.collection('tenants').doc(tid).collection('membros').doc(uid).get()).get('email') || '').trim().toLowerCase() : '';
  const email = doMembro || doLogin;
  if (!email) throw erro('failed-precondition', 'A pessoa não tem e-mail cadastrado. O administrador da empresa cadastra o e-mail antes de pedir o QR Code novo.');
  if (emailDestino && emailDestino !== email) throw erro('permission-denied', `O QR Code novo só vai para o e-mail do cadastro (${email.replace(/^(.).*(@.*)$/, '$1***$2')}). Se o e-mail mudou, o administrador da empresa atualiza o cadastro primeiro.`);
  const s = await SEG(uid).get(); if (!s.get('ativo')) throw erro('failed-precondition', 'Esta pessoa não usa o autenticador.');
  const token = randomBytes(24).toString('base64url'), expira = agora() + 24 * 3600e3, sg = novoSegredo();
  await SEG(uid).update({ pendente: { segredo: cifrar(await chaveDaPlataforma(), sg), tokenHash: hashT(token), expira, criadoEm: agora(), criadoPor: p.nome, motivo, visto: false } });
  const link = `${RAIZ()}${PORTAL_DO_PAPEL[papel] || 'administrador'}/autenticador?t=${token}`;
  const corpo = `<p>Olá, ${String(u.displayName || '').split(' ')[0] || 'tudo bem'}.</p><p>A equipe DATACON gerou um <b>novo QR Code do Google Autenticador</b> para a sua conta, como você pediu ao suporte.</p>
<p style="text-align:center;margin:22px 0"><a href="${link}" style="background:#1D4ED8;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Abrir o QR Code novo</a></p>
<ol><li>Abra o link no computador (ou em outro aparelho) e, no celular, escaneie o QR Code com o Google Autenticador.</li><li>Entre no DATACON normalmente e digite o código de 6 números da conta nova.</li><li>Pronto: o código antigo deixa de valer. Pode apagar a conta antiga do DATACON no aplicativo.</li></ol>
<p style="color:#5B6577;font-size:12px">O link vale por 24 horas. Se você não pediu isso, não abra o link e avise o suporte: a sua senha continua sendo necessária para entrar.</p>`;
  const r = await enviarEmail(email, 'DATACON · Novo QR Code do autenticador', corpo, 'autenticador-novo');
  if (!r.ok) { await SEG(uid).update({ pendente: null }); throw erro('failed-precondition', r.erro || 'Não foi possível enviar o e-mail agora.'); }
  await db.runTransaction(async (tx) => {
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = tid ? await prepararAuditoria(db, tx, `tenants/${tid}`) : null;
    aP.registrar({ operacao: 'Novo autenticador enviado por e-mail', uid: p.uid, nome: p.nome, papel: p.papel, alvo: `${u.displayName || uid}${protocolo ? ` (atendimento ${protocolo})` : ''}`, motivo });
    if (aT) { aT.registrar({ operacao: 'Admin Master enviou um novo QR Code do autenticador por e-mail', uid: p.uid, nome: `${p.nome} (Admin Master)`, papel: 'PLATAFORMA', alvo: String(u.displayName || uid), motivo: `${motivo}${protocolo ? ` · atendimento ${protocolo}` : ''}` }); notificar(tx, tid, uid, 'SEGURANCA', 'O suporte enviou para o seu e-mail um novo QR Code do Google Autenticador. Se não foi você que pediu, avise o administrador.', uid); aT.fechar(); }
    aP.fechar();
  });
  const m = email.replace(/^(.).*(@.*)$/, '$1***$2');
  // registra no chamado técnico e avisa a pessoa no atendimento
  if (tecRef) await tecRef.update({ msgs: FieldValue.arrayUnion({ de: 'tecnico', t: `QR Code novo do autenticador enviado para o e-mail do cadastro, ${email.replace(/^(.).*(@.*)$/, '$1***$2')} (link válido por 24 horas).`, em: agora(), por: p.nome }), status: 'RESPONDIDO', respondidoTecnicoEm: agora(), atualizadoEm: agora(), naoLidoSuporte: true, naoLidoTecnico: false, 'pedidoQr.enviadoEm': agora() }).catch(() => null);
  if (d.chamadoId) await db.collection('suporteChamados').doc(String(d.chamadoId)).update({ msgs: FieldValue.arrayUnion({ de: 'atendente', auto: true, t: `Enviamos o QR Code novo do Google Autenticador para ${m}. Abra o e-mail, toque em "Abrir o QR Code novo", escaneie no aplicativo e entre com a sua senha e o código novo. O link vale por 24 horas.`, em: agora(), por: 'Equipe técnica DATACON' }), naoLidoUsuario: true, atualizadoEm: agora() }).catch(() => null);
  return { ok: true, email: m, expira };
});

/** Página do link do e-mail: devolve o endereço do QR Code novo (sem login: quem tem o link é o dono do e-mail; a senha continua obrigatória). */
export const lerNovoAutenticador = chamada('lerNovoAutenticador', async (req) => {
  const t = String(req.data?.t || '');
  if (t.length < 20) throw erro('invalid-argument', 'Link inválido.');
  const q = await db.collection('segredos2fa').where('pendente.tokenHash', '==', hashT(t)).limit(1).get();
  const d = q.docs[0];
  if (!d || Number(d.get('pendente.expira')) < agora()) throw erro('failed-precondition', 'Este link venceu ou já foi usado. Peça outro ao suporte.');
  const sg = decifrar<string>(await chaveDaPlataforma(), d.get('pendente.segredo')), u = await auth.getUser(d.id).catch(() => null);
  const conta = String(u?.email || d.id).replace('@cpf.datacon.app', '');
  await d.ref.update({ 'pendente.visto': true, 'pendente.vistoEm': agora() });
  return { url: urlOtp(sg, conta), segredo: sg, conta, expira: d.get('pendente.expira') };
});
