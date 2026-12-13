/**
 * Troca de e-mail pelo SOLUTION (pedido da Wevellen, 13/12): a pessoa do atendimento quer trocar o e-mail.
 * 1. O SOLUTION toca em "Trocar e-mail": o sistema cria um link de uso único que vale 24 horas e manda no chat do
 *    próprio atendimento (só a pessoa, entrada no sistema, vê). O SOLUTION também pode copiar o link.
 * 2. A pessoa abre o link e digita o e-mail novo duas vezes.
 * 3. Com o envio de e-mail ligado (Brevo), chega um código de 6 números no e-mail novo; a troca só vale com o código.
 * 4. Vale: cadastro da pessoa na empresa e, para quem entra com o e-mail (administrador), o login também.
 *    O e-mail antigo recebe um aviso, o administrador da empresa é avisado e tudo fica na auditoria.
 */
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { db, auth, erro, agora } from './contexto';
import { chamada, notificar, APP_URL } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { emailValido, DOMINIO_CPF } from './lib/valida';
import { atendente } from './centralSuporte';
import { enviarEmail, emailSuporte, emailLigado } from './email';

const TROCAS = db.collection('trocasEmail');
const CH = db.collection('suporteChamados');
const T = (tid: string) => db.collection('tenants').doc(tid);
const sha = (x: string) => createHash('sha256').update(x).digest('hex');
const PORTAL: Record<string, string> = { ADMIN: 'administrador', FINANCEIRO: 'administrador', SUPORTE_INT: 'administrador', GERENTE: 'gerente-datacon', VENDEDOR: 'vendedor-datacon', CAIXA: 'datacon-caixa' };
const RAIZ = () => { try { return new URL(APP_URL.value()).origin + '/'; } catch { return 'https://nexumrh.github.io/'; } };
const mascarar = (e: string) => e.replace(/^(.).*(@.*)$/, '$1***$2');
const DIA = 24 * 3600e3;

/** E-mail novo aceito: válido, sem o domínio técnico do CPF e diferente do atual. */
export function emailNovoValido(novo: unknown, atual = ''): string {
  const e = String(novo || '').trim().toLowerCase();
  if (!emailValido(e)) throw erro('invalid-argument', 'Digite um e-mail válido.');
  if (e.endsWith('@' + DOMINIO_CPF)) throw erro('invalid-argument', 'Use um e-mail seu, que receba mensagens.');
  if (atual && e === atual.toLowerCase()) throw erro('invalid-argument', 'Este já é o seu e-mail.');
  return e;
}

/** SOLUTION: cria o link e manda no chat do atendimento. */
export const linkTrocaEmail = chamada('linkTrocaEmail', async (req) => {
  const a = await atendente(req), chId = String(req.data?.chamadoId || '');
  const ch = await CH.doc(chId).get();
  if (!ch.exists) throw erro('not-found', 'Atendimento não encontrado.');
  const tid = String(ch.get('tid') || ''), uid = String(ch.get('uid') || '');
  const m = tid && uid ? await T(tid).collection('membros').doc(uid).get() : null;
  if (!m?.exists || m.get('removido')) throw erro('failed-precondition', 'A pessoa não tem mais acesso a esta empresa.');
  if (m.get('status') !== 'ATIVO') throw erro('failed-precondition', 'O acesso da pessoa está bloqueado. Desbloqueie antes de trocar o e-mail.');
  const token = randomBytes(24).toString('base64url'), hash = sha(token);
  const url = `${RAIZ()}${PORTAL[String(m.get('papel'))] || 'administrador'}/trocar-email?t=${token}`;
  const nome = String(m.get('nome') || ''), primeiro = nome.split(' ')[0] || 'tudo bem';
  await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    tx.set(TROCAS.doc(hash), { tid, uid, chamadoId: chId, criadoPor: a.uid, criadoPorNome: a.nome, criadoEm: agora(), expiraEm: agora() + DIA, usado: false });
    tx.set(TROCAS.doc('u_' + uid), { hash, em: agora() }); // só o link mais novo vale
    tx.update(CH.doc(chId), { msgs: FieldValue.arrayUnion({ de: 'atendente', auto: true, por: a.nome, em: agora(), t: `${primeiro}, para trocar o seu e-mail toque no botão abaixo e digite o e-mail novo. O link vale por 24 horas e funciona uma vez só.`, link: { url, texto: 'Cadastrar o e-mail novo' } }), atualizadoEm: agora(), naoLidoUsuario: true });
    aT.registrar({ operacao: 'Link de troca de e-mail criado pelo SOLUTION', uid: a.uid, nome: `${a.nome} (SOLUTION)`, papel: 'PLATAFORMA', alvo: nome || uid });
    aT.fechar();
  });
  return { link: url, expiraEm: agora() + DIA };
});

async function trocaValida(token: unknown) {
  const t = String(token || ''), hash = sha(t), ref = TROCAS.doc(hash), s = t.length >= 20 ? await ref.get() : null;
  if (!s?.exists || s.get('usado') || Number(s.get('expiraEm')) < agora()) throw erro('not-found', 'Link inválido, vencido ou já usado. Peça um link novo no atendimento.');
  const ultimo = await TROCAS.doc('u_' + String(s.get('uid'))).get();
  if (ultimo.get('hash') !== hash) throw erro('not-found', 'Este link foi substituído por um mais novo. Use o último link do atendimento.');
  const tid = String(s.get('tid')), uid = String(s.get('uid'));
  const [m, u] = await Promise.all([T(tid).collection('membros').doc(uid).get(), auth.getUser(uid).catch(() => null)]);
  if (!m.exists || m.get('removido') || m.get('status') !== 'ATIVO' || !u) throw erro('failed-precondition', 'O seu acesso não está ativo. Fale com o atendimento.');
  return { ref, s, tid, uid, m, u };
}

/** Página do link: mostra para quem é e se vai pedir código. */
export const verTrocaEmail = chamada('verTrocaEmail', async (req) => {
  const { m } = await trocaValida(req.data?.token);
  const atual = String(m.get('email') || '');
  return { primeiroNome: String(m.get('nome') || '').split(' ')[0], emailAtual: atual ? mascarar(atual) : null, pedeCodigo: emailLigado() };
});

/** Com o envio de e-mail ligado: manda o código de 6 números para o e-mail novo. */
export const codigoTrocaEmail = chamada('codigoTrocaEmail', async (req) => {
  const { ref, s, m } = await trocaValida(req.data?.token);
  const email = emailNovoValido(req.data?.email, String(m.get('email') || ''));
  if (!emailLigado()) return { enviado: false };
  if (Number(s.get('codigoEnviadoEm')) > agora() - 60e3) throw erro('resource-exhausted', 'Espere um minuto para pedir outro código.');
  if ((Number(s.get('codigosEnviados')) || 0) >= 5) throw erro('resource-exhausted', 'Muitos códigos pedidos. Peça um link novo no atendimento.');
  const codigo = String(randomInt(0, 1e6)).padStart(6, '0');
  await ref.update({ emailNovo: email, codigoHash: sha(ref.id + ':' + codigo), codigoExpira: agora() + 15 * 60e3, codigoEnviadoEm: agora(), codigosEnviados: (Number(s.get('codigosEnviados')) || 0) + 1, tentativas: 0 });
  const primeiro = String(m.get('nome') || '').split(' ')[0];
  const r = await enviarEmail(email, 'DATACON · Código para confirmar o seu e-mail', emailSuporte({ ola: `Olá, ${primeiro}!`, texto: ['Use o código abaixo para confirmar o seu e-mail novo no DATACON. Ele vale por 15 minutos.'], destaque: codigo, nota: 'Se você não pediu esta troca, ignore este e-mail.' }), 'troca-email');
  if (!r.ok) throw erro('failed-precondition', 'Não consegui enviar o código para este e-mail. Confira o endereço.');
  return { enviado: true, email: mascarar(email) };
});

/** Confirma e aplica a troca. */
export const confirmarTrocaEmail = chamada('confirmarTrocaEmail', async (req) => {
  const { ref, s, tid, uid, m, u } = await trocaValida(req.data?.token);
  const antigo = String(m.get('email') || '');
  let email = emailNovoValido(req.data?.email, antigo);
  if (emailLigado()) {
    if (!s.get('codigoHash') || s.get('emailNovo') !== email) throw erro('failed-precondition', 'Peça o código para este e-mail primeiro.');
    if (Number(s.get('codigoExpira')) < agora()) throw erro('failed-precondition', 'O código venceu. Peça outro.');
    if ((Number(s.get('tentativas')) || 0) >= 5) throw erro('resource-exhausted', 'Muitas tentativas. Peça um link novo no atendimento.');
    if (sha(ref.id + ':' + String(req.data?.codigo || '').replace(/\D/g, '')) !== s.get('codigoHash')) { await ref.update({ tentativas: (Number(s.get('tentativas')) || 0) + 1 }); throw erro('permission-denied', 'Código incorreto.'); }
    email = String(s.get('emailNovo'));
  }
  // quem entra com o e-mail (administrador) troca o login também; quem entra pelo CPF mantém o login do CPF
  const loginEmail = !!u.email && !String(u.email).endsWith('@' + DOMINIO_CPF);
  if (loginEmail) {
    const outro = await auth.getUserByEmail(email).catch(() => null);
    if (outro && outro.uid !== uid) throw erro('already-exists', 'Este e-mail já é usado por outra conta do DATACON. Use outro e-mail.');
    await auth.updateUser(uid, { email, emailVerified: emailLigado() });
  }
  const nome = String(m.get('nome') || ''), chId = String(s.get('chamadoId') || '');
  const adms = m.get('papel') === 'ADMIN' ? [] : (await T(tid).collection('membros').where('papel', '==', 'ADMIN').limit(20).get()).docs.filter((d) => d.get('status') === 'ATIVO' && !d.get('removido')).map((d) => d.id);
  await db.runTransaction(async (tx) => {
    const s2 = await tx.get(ref);
    if (s2.get('usado')) throw erro('failed-precondition', 'Este link já foi usado.');
    const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    tx.update(ref, { usado: true, usadoEm: agora(), emailNovo: email, codigoHash: null });
    tx.update(T(tid).collection('membros').doc(uid), { email, emailAnterior: antigo || null, emailTrocadoEm: agora() });
    tx.set(db.collection('contas').doc(uid), { email }, { merge: true });
    if (chId) tx.update(CH.doc(chId), { msgs: FieldValue.arrayUnion({ de: 'atendente', auto: true, por: 'DATACON', em: agora(), t: `Pronto: o seu e-mail agora é ${mascarar(email)}.${loginEmail ? ' Use o e-mail novo para entrar.' : ''}` }), atualizadoEm: agora() });
    for (const p of adms) notificar(tx, tid, p, 'EMAIL_TROCADO', `${nome || 'Uma pessoa da equipe'} trocou o e-mail do cadastro pelo atendimento do SOLUTION.`, uid);
    aT.registrar({ operacao: 'E-mail trocado pelo link do SOLUTION', uid, nome, papel: String(m.get('papel')), alvo: uid, antes: { email: antigo ? mascarar(antigo) : null }, depois: { email: mascarar(email), login: loginEmail ? 'trocado' : 'CPF, sem mudança', confirmado: emailLigado() ? 'código no e-mail novo' : 'sem código (envio de e-mail desligado)' }, motivo: `Link criado por ${s.get('criadoPorNome') || 'SOLUTION'}` });
    aT.fechar();
  });
  if (antigo && emailValido(antigo) && !antigo.endsWith('@' + DOMINIO_CPF))
    await enviarEmail(antigo, 'DATACON · O seu e-mail foi trocado', emailSuporte({ ola: `Olá, ${nome.split(' ')[0]}!`, texto: [`O e-mail do seu cadastro no DATACON foi trocado para ${mascarar(email)}, pelo link do atendimento.`], nota: 'Se não foi você, fale com o administrador da sua empresa ou com o suporte DATACON agora.' }), 'troca-email-aviso').catch(() => null);
  return { ok: true, email: mascarar(email), loginTrocado: loginEmail };
});
