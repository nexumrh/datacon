/**
 * LOGINS DO MINHAS METAS (NexumCell): o Admin Master libera, no portal da plataforma, quem entra no Minhas Metas.
 * O login é a MESMA matrícula do DATACON (nunca uma matrícula nova). Na liberação a senha começa como 123456 e a pessoa
 * cria a própria senha no primeiro acesso, antes de entrar. O e-mail com o login vai na liberação (ou depois, no "Reenviar").
 * Com a aprovação automática ligada, quem chega ativo do DATACON com matrícula e e-mail é liberado e recebe o e-mail sozinho.
 * Os logins ficam em metasLogins/{matrícula}, só no servidor (as regras negam leitura e escrita).
 */
import { db, auth, erro, exigirPlataforma, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto, emailValido } from './lib/valida';
import { enviarEmail } from './email';
import { SENHA_PADRAO, hashSenha, senhaConfere, senhaNovaOk } from './lib/senhaMetas';
import { ehMatricula, normMatricula, garantirMatriculaMembro, garantirMatriculaSuporte } from './matriculas';

const LOG = db.collection('metasLogins'), CFG = db.collection('plataforma').doc('metasLogins');
const URL_METAS = () => String(process.env.METAS_URL || 'https://nexumrh.github.io/metas/');
const PAPEIS_METAS = ['ADMIN', 'GERENTE', 'VENDEDOR'];
const NOME_PAPEL: Record<string, string> = { ADMIN: 'Dono', GERENTE: 'Gerente', VENDEDOR: 'Vendedor' };

export async function aprovacaoAutomatica(): Promise<boolean> { return (await CFG.get()).get('auto') === true; }

/** E-mail com o login do Minhas Metas (matrícula e senha do primeiro acesso). */
async function emailLogin(l: { nome: string; email: string; matricula: string; papel: string; empresaNome: string }) {
  if (!emailValido(l.email)) return { ok: false, erro: 'A pessoa não tem e-mail válido no DATACON.' };
  const primeiro = String(l.nome || '').split(' ')[0] || 'Olá';
  const corpo = `${primeiro}, o seu acesso ao Minhas Metas foi liberado${l.empresaNome ? ` (${l.empresaNome})` : ''}.\n\n`
    + `Endereço: ${URL_METAS()}\n\nLogin: ${l.matricula} (a mesma matrícula do DATACON; também dá para entrar com o CPF ou o e-mail)\nSenha do primeiro acesso: ${SENHA_PADRAO}\n\n`
    + `No primeiro acesso o Minhas Metas pede para você criar a sua senha. A senha ${SENHA_PADRAO} deixa de valer depois disso.\n\n`
    + `Perfil: ${NOME_PAPEL[l.papel] || l.papel}. Se você não esperava este e-mail, fale com o administrador da sua empresa.`;
  return enviarEmail(l.email, 'Seu acesso ao Minhas Metas', corpo, 'metas-login');
}

/** Libera o login (senha volta a ser 123456, com troca obrigatória) e manda o e-mail. */
async function liberar(mat: string, por: { uid: string; nome: string }, automatico = false) {
  const ref = LOG.doc(mat), s = await ref.get();
  if (!s.exists) throw erro('not-found', `Matrícula ${mat} não encontrada nos logins do Minhas Metas.`);
  const { sal, hash } = hashSenha(SENHA_PADRAO);
  await ref.update({ situacao: 'APROVADO', senhaSal: sal, senhaHash: hash, senhaPadrao: true, falhas: 0, bloqueadoAte: 0, aprovadoEm: agora(), aprovadoPor: por.nome, aprovadoPorUid: por.uid, automatico, atualizadoEm: agora() });
  const env = await emailLogin({ nome: s.get('nome'), email: s.get('email'), matricula: mat, papel: s.get('papel'), empresaNome: s.get('empresaNome') }).catch((e) => ({ ok: false, erro: String(e?.message || e) }));
  await ref.update({ emailEm: env.ok ? agora() : null, emailErro: env.ok ? null : (env.erro || 'Não enviado').slice(0, 200) });
  await db.collection('metasPendentes').doc(String(s.get('tid'))).set({ em: agora() }, { merge: true }).catch(() => null);
  return env;
}

/**
 * Chamado no envio ao Minhas Metas: mantém um login (PENDENTE na primeira vez) para cada dono, gerente e vendedor ativo,
 * com a matrícula do DATACON, e devolve quem está liberado. Só grava o que mudou.
 */
export async function sincronizarLogins(tid: string, empresaNome: string, membros: { id: string; get(c: string): any }[]): Promise<Set<string>> {
  const atuais = new Map((await LOG.where('tid', '==', tid).get()).docs.map((d) => [String(d.get('uid')), d]));
  const auto = await aprovacaoAutomatica(), liberados = new Set<string>();
  for (const m of membros) {
    const master = m.get('origem') === 'ADMIN_MASTER_TESTE';
    if (!master && !PAPEIS_METAS.includes(m.get('papel'))) continue;
    let d: FirebaseFirestore.DocumentSnapshot | undefined = atuais.get(m.id), mat = d ? String(d.id) : String(m.get('matricula') || '');
    // a mesma matrícula do DATACON: o Admin Master usa a dele da plataforma; quem ainda não tem ganha a matrícula do DATACON
    if (!ehMatricula(mat)) mat = await (master ? garantirMatriculaSuporte(m.id) : garantirMatriculaMembro(tid, m.id)).catch(() => '');
    if (!ehMatricula(mat)) continue;
    const dados = { matricula: mat, uid: m.id, tid, empresaNome: texto(empresaNome, 80), nome: texto(m.get('nome'), 80), email: String(m.get('email') || '').toLowerCase().trim(), cpf: String(m.get('cpf') || '').replace(/\D/g, ''), papel: master ? 'ADMIN' : String(m.get('papel')), origem: master ? 'ADMIN_MASTER_TESTE' : 'MEMBRO' };
    if (!d) {
      const s = await LOG.doc(mat).get();
      if (s.exists && s.get('uid') !== m.id) continue; // matrícula de outra pessoa: nunca mistura
      if (!s.exists) await LOG.doc(mat).set({ ...dados, situacao: 'PENDENTE', criadoEm: agora(), atualizadoEm: agora() });
      else await LOG.doc(mat).set({ ...dados, atualizadoEm: agora() }, { merge: true });
      d = await LOG.doc(mat).get();
    } else if (Object.entries(dados).some(([k, v]) => d!.get(k) !== v)) await d.ref.set({ ...dados, atualizadoEm: agora() }, { merge: true });
    let sit = String(d!.get('situacao') || 'PENDENTE');
    // aprovação automática: ativo no DATACON, com matrícula e e-mail válido
    if (sit === 'PENDENTE' && auto && emailValido(dados.email)) { await liberar(mat, { uid: 'automatico', nome: 'Aprovação automática' }, true).catch(() => null); sit = 'APROVADO'; }
    if (sit === 'APROVADO') liberados.add(m.id);
  }
  return liberados;
}

// ----------------------------------------------------------------------------- portal do Admin Master

export const metasLoginsLista = chamada('metasLoginsLista', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const l = (await LOG.limit(3000).get()).docs.map((d) => ({ matricula: d.id, nome: d.get('nome') || '', email: d.get('email') || '', papel: d.get('papel') || '', empresaNome: d.get('empresaNome') || '', tid: d.get('tid') || '', origem: d.get('origem') || '', situacao: d.get('situacao') || 'PENDENTE', senhaPadrao: d.get('senhaPadrao') === true, aprovadoEm: d.get('aprovadoEm') || null, aprovadoPor: d.get('aprovadoPor') || null, automatico: d.get('automatico') === true, emailEm: d.get('emailEm') || null, emailErro: d.get('emailErro') || null, ultimoAcesso: d.get('ultimoAcesso') || null }));
  return { logins: l, auto: await aprovacaoAutomatica() };
});

export const metasLoginsConfig = chamada('metasLoginsConfig', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), auto = req.data?.auto === true;
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(CFG, { auto, atualizadoEm: agora(), atualizadoPor: p.nome }, { merge: true });
    a.registrar({ operacao: auto ? 'Minhas Metas: aprovação automática ligada' : 'Minhas Metas: aprovação automática desligada', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: 'metasLogins' });
    a.fechar();
  });
  return { ok: true, auto };
});

/** APROVAR (libera e manda o e-mail), REENVIAR (só o e-mail), SENHA_PADRAO (volta para 123456 e manda o e-mail) e BLOQUEAR. */
export const metasLoginsAcao = chamada('metasLoginsAcao', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), acao = String(req.data?.acao || '');
  const mats = [...new Set((Array.isArray(req.data?.matriculas) ? req.data.matriculas : []).map(normMatricula).filter(Boolean))].slice(0, 300) as string[];
  if (!['APROVAR', 'REENVIAR', 'SENHA_PADRAO', 'BLOQUEAR'].includes(acao)) throw erro('invalid-argument', 'Ação inválida.');
  if (!mats.length) throw erro('invalid-argument', 'Escolha ao menos um login.');
  let ok = 0; const falhas: string[] = [];
  for (const mat of mats) {
    const ref = LOG.doc(mat), s = await ref.get();
    if (!s.exists) { falhas.push(`${mat}: não encontrado`); continue; }
    if (acao === 'BLOQUEAR') {
      await ref.update({ situacao: 'BLOQUEADO', bloqueadoEm: agora(), bloqueadoPor: p.nome, atualizadoEm: agora() });
      await db.collection('metasPendentes').doc(String(s.get('tid'))).set({ em: agora() }, { merge: true }).catch(() => null);
      ok++;
    } else if (acao === 'REENVIAR') {
      if (s.get('situacao') !== 'APROVADO') { falhas.push(`${s.get('nome') || mat}: ainda não liberado`); continue; }
      const env = await emailLogin({ nome: s.get('nome'), email: s.get('email'), matricula: mat, papel: s.get('papel'), empresaNome: s.get('empresaNome') }).catch((e) => ({ ok: false, erro: String(e?.message || e) }));
      await ref.update({ emailEm: env.ok ? agora() : s.get('emailEm') || null, emailErro: env.ok ? null : (env.erro || 'Não enviado').slice(0, 200) });
      if (env.ok) ok++; else falhas.push(`${s.get('nome') || mat}: ${env.erro}`);
    } else {
      const env = await liberar(mat, { uid: p.uid, nome: p.nome });
      ok++; if (!env.ok) falhas.push(`${s.get('nome') || mat}: liberado, mas o e-mail não foi (${env.erro})`);
    }
  }
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, 'plataforma');
    a.registrar({ operacao: `Minhas Metas: ${({ APROVAR: 'logins liberados', REENVIAR: 'e-mail do login reenviado', SENHA_PADRAO: 'senha voltou para a padrão', BLOQUEAR: 'logins bloqueados' } as Record<string, string>)[acao]}`, uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: mats.join(', ').slice(0, 300), depois: { quantidade: ok } });
    a.fechar();
  });
  return { ok, falhas };
});

// ----------------------------------------------------------------------------- entrada no app Minhas Metas

const falhaLogin = () => erro('permission-denied', 'Login ou senha incorretos.');

/**
 * Entrada no Minhas Metas: matrícula (ou CPF ou e-mail) e a senha do Minhas Metas. Só login liberado entra.
 * Com a senha padrão, a pessoa manda a senha nova junto (o app pede antes). Devolve um token do DATACON marcado metasOk,
 * que o servidor da NexumCell confere. O Admin Master também entra com o e-mail e a senha dele do DATACON (com o autenticador).
 */
export const entrarMinhasMetas = chamada('entrarMinhasMetas', async (req) => {
  const d = req.data || {}, login = String(d.login || '').trim(), senha = String(d.senha || ''), nova = d.novaSenha == null ? '' : String(d.novaSenha);
  if (!login || !senha) throw erro('invalid-argument', 'Preencha o login e a senha.');
  let docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  const mat = normMatricula(login), email = /@/.test(login) ? login.toLowerCase() : '', cpf = !mat && !email ? login.replace(/\D/g, '') : '';
  if (mat) { const s = await LOG.doc(mat).get(); if (s.exists) docs = [s as any]; }
  else if (email) docs = (await LOG.where('email', '==', email).limit(5).get()).docs;
  else if (cpf.length === 11) docs = (await LOG.where('cpf', '==', cpf).limit(5).get()).docs;
  else throw erro('invalid-argument', 'Digite a matrícula, o CPF (11 números) ou o e-mail.');
  // Admin Master (conta da plataforma) entrando pelo e-mail: confere a senha dele do DATACON
  if (email && !docs.some((x) => x.get('situacao') === 'APROVADO')) {
    const u = await auth.getUserByEmail(email).catch(() => null);
    if (u && (u.customClaims as any)?.plat) {
      const chave = String(process.env.FIREBASE_API_KEY || d.chaveWeb || '');
      if (!/^[A-Za-z0-9_-]{20,60}$/.test(chave)) throw erro('failed-precondition', 'Entrada indisponível neste aplicativo.');
      const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(chave)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: senha, returnSecureToken: false }) });
      if (!r.ok) throw falhaLogin();
      return { token: await auth.createCustomToken(u.uid), master: true };
    }
  }
  if (docs.length > 1) docs = docs.filter((x) => x.get('situacao') === 'APROVADO');
  if (docs.length > 1) throw erro('failed-precondition', 'Esse login está em mais de uma empresa. Entre com a sua matrícula.');
  const s = docs[0];
  if (!s) throw falhaLogin();
  const ref = s.ref;
  if (s.get('situacao') === 'BLOQUEADO') throw erro('permission-denied', 'O seu acesso ao Minhas Metas está bloqueado. Fale com o administrador.');
  if (s.get('situacao') !== 'APROVADO') throw erro('permission-denied', 'O seu acesso ao Minhas Metas ainda não foi liberado. Quando for, o login chega no seu e-mail.');
  if (Number(s.get('bloqueadoAte')) > agora()) throw erro('resource-exhausted', 'Muitas tentativas erradas. Tente de novo em alguns minutos.');
  if (!senhaConfere(senha, s.get('senhaSal'), s.get('senhaHash'))) {
    const f = (Number(s.get('falhas')) || 0) + 1; await ref.update(f >= 5 ? { falhas: 0, bloqueadoAte: agora() + 15 * 60e3 } : { falhas: f }).catch(() => null);
    throw falhaLogin();
  }
  const upd: Record<string, unknown> = { falhas: 0, ultimoAcesso: agora() };
  if (s.get('senhaPadrao') === true || senha === SENHA_PADRAO) {
    if (!nova) return { trocarSenha: true, nome: String(s.get('nome') || '').split(' ')[0] };
    const prob = senhaNovaOk(nova); if (prob) throw erro('invalid-argument', prob);
    const h = hashSenha(nova); Object.assign(upd, { senhaSal: h.sal, senhaHash: h.hash, senhaPadrao: false, senhaTrocadaEm: agora() });
  }
  await ref.update(upd);
  return { token: await auth.createCustomToken(String(s.get('uid')), { metasOk: true }) };
});
