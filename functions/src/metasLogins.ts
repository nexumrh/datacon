/**
 * LOGINS DO MINHAS METAS (NexumCell): o Admin Master libera, no portal da plataforma, quem entra no Minhas Metas.
 * O login é a MESMA matrícula do DATACON (nunca uma matrícula nova). Na liberação vai por e-mail um link de uso único
 * (vale 7 dias) para a pessoa criar a própria senha; não existe mais senha padrão. O e-mail vai na liberação (ou no "Reenviar").
 * Com a aprovação automática ligada, quem chega ativo do DATACON com matrícula e e-mail é liberado e recebe o e-mail sozinho.
 * Os logins ficam em metasLogins/{matrícula}, só no servidor (as regras negam leitura e escrita).
 */
import { db, auth, erro, exigirPlataforma, agora } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto, emailValido } from './lib/valida';
import { enviarEmail } from './email';
import { hashSenha, senhaConfere, senhaNovaOk, PRIMEIRO_DIAS, hashTokenMetas, novoTokenPrimeiro, tokenMetasConfere } from './lib/senhaMetas';
import { ehMatricula, normMatricula, garantirMatriculaMembro, garantirMatriculaSuporte } from './matriculas';
import { garantirMetasNoLogin, ligarMetasLocal } from './comissoes';
import { tidDemo } from './demo';
import { metasDesligadasEm, mensagemMetas } from './lib/recursos';

const LOG = db.collection('metasLogins'), CFG = db.collection('plataforma').doc('metasLogins');
const URL_METAS = () => String(process.env.METAS_URL || 'https://nexumrh.github.io/metas/');
const PAPEIS_METAS = ['ADMIN', 'GERENTE', 'VENDEDOR'];
const NOME_PAPEL: Record<string, string> = { ADMIN: 'Dono', GERENTE: 'Gerente', VENDEDOR: 'Vendedor' };

/** Conta separada só para o Minhas Metas: não é membro de empresa nem da plataforma, então não abre o DATACON. */
const UID_METAS = (uid: string) => 'mm_' + uid;
/** Empresa e perfil do login liberado: o Minhas Metas usa para achar as lojas do dono se a lista de logins ainda não chegou. */
const claimsEmpresa = (s: { get(c: string): any }) => ({ metasTid: String(s.get('tid') || '').slice(0, 60), metasPapel: String(s.get('papel') || '') });
async function contaBloqueada(uid: string) { return (await db.collection('contas').doc(uid).get()).get('bloqueadoPlataforma') === true; }
async function tokenMetas(uid: string, extra: Record<string, unknown> = {}) {
  if (await contaBloqueada(uid)) throw erro('permission-denied', 'Acesso bloqueado. Fale com o suporte DATACON.');
  // 12/12: o Minhas Metas entra só com o login e a senha, sem o código do autenticador. O token abre só o Minhas Metas, nunca o DATACON.
  return auth.createCustomToken(UID_METAS(uid), { metasOk: true, metasDe: uid, ...extra });
}
/** Limite por conexão: 40 tentativas por hora por IP (o IP fica guardado só como hash). */
async function limiteIpMetas(req: any, max = 40) {
  const ip = String(req.rawRequest?.ip || req.rawRequest?.headers?.['cf-connecting-ip'] || '').trim();
  if (!ip) return;
  const hora = new Date(agora()).toISOString().slice(0, 13).replace(/\D/g, '');
  const ref = db.collection('metasLoginsIp').doc(hashTokenMetas('ip:' + ip).slice(0, 32) + '_' + hora);
  const n = Number((await ref.get()).get('n')) || 0;
  if (n >= max) throw erro('resource-exhausted', 'Muitas tentativas a partir desta conexão. Tente de novo daqui a uma hora.');
  await ref.set({ n: n + 1, em: agora(), expiraEm: agora() + 2 * 36e5 }, { merge: true });
}
/** Novo link de primeiro acesso: apaga a senha anterior (se houver) e o link antigo deixa de valer. */
async function novoLinkPrimeiro(ref: FirebaseFirestore.DocumentReference, mat: string) {
  const t = novoTokenPrimeiro();
  await ref.update({ senhaSal: null, senhaHash: null, senhaPadrao: true, primeiroHash: t.hash, primeiroExpira: t.expira, primeiroEnviadoEm: agora() });
  return `${URL_METAS()}#primeiro=${mat}.${t.token}`;
}

/** 13/12: avisa o administrador da empresa que pediu o acesso (ou todos os administradores ativos) quando o Admin Master decide. */
export async function avisarAdminEmpresa(s: { get(c: string): any }, texto: string) {
  const tid = String(s.get('tid') || ''); if (!tid || tid.startsWith('DEMO-')) return;
  let para = [String(s.get('pedidoPorUid') || '')].filter(Boolean);
  if (!para.length) para = (await db.collection('tenants').doc(tid).collection('membros').where('papel', '==', 'ADMIN').limit(20).get()).docs.filter((d) => d.get('status') === 'ATIVO' && !d.get('removido')).map((d) => d.id);
  if (!para.length) return;
  const lt = db.batch();
  for (const u of para) notificar(lt, tid, u, 'MINHAS_METAS', texto, String(s.get('uid') || ''));
  await lt.commit();
}

export async function aprovacaoAutomatica(): Promise<boolean> { return (await CFG.get()).get('auto') === true; }

/** E-mail com o login do Minhas Metas e, enquanto a pessoa não criou a senha, o link do primeiro acesso. */
async function emailLogin(l: { nome: string; email: string; matricula: string; papel: string; empresaNome: string; link?: string }) {
  if (!emailValido(l.email)) return { ok: false, erro: 'A pessoa não tem e-mail válido no DATACON.' };
  const primeiro = String(l.nome || '').split(' ')[0] || 'Olá';
  const corpo = `${primeiro}, o seu acesso ao Minhas Metas foi liberado${l.empresaNome ? ` (${l.empresaNome})` : ''}.\n\n`
    + (l.link ? `Para criar a sua senha, abra este link (vale ${PRIMEIRO_DIAS} dias e funciona uma vez só):\n${l.link}\n\n` : `Endereço: ${URL_METAS()}\n\n`)
    + `Login: ${l.matricula} (a mesma matrícula do DATACON)\n\n`
    + (l.link ? 'Depois de criar a senha, entre no Minhas Metas com o seu login e a senha que você criou.\n\n' : 'Entre com a sua matrícula e a senha do DATACON (ou a que você criou no Minhas Metas).\n\n')
    + `Perfil: ${NOME_PAPEL[l.papel] || l.papel}. Se você não esperava este e-mail, fale com o administrador da sua empresa.`;
  return enviarEmail(l.email, 'Seu acesso ao Minhas Metas', corpo, 'metas-login');
}

/** Minhas Metas desligado pelo Admin Master para a empresa do login (14/12): não libera nem manda e-mail. */
async function exigirMetasLigado(tid: string) {
  if (tid && metasDesligadasEm(await db.collection('tenants').doc(tid).get())) throw erro('failed-precondition', 'O Minhas Metas está desligado para esta empresa. Ligue de novo em Minhas Metas e treinamento por empresa.');
}

/** Libera o login (a senha anterior deixa de valer) e manda o e-mail com o link do primeiro acesso (email: false só gera o link, para copiar). */
export async function liberar(mat: string, por: { uid: string; nome: string }, automatico = false, op: { email?: boolean } = {}) {
  const ref = LOG.doc(mat), s = await ref.get();
  if (!s.exists) throw erro('not-found', `Matrícula ${mat} não encontrada nos logins do Minhas Metas.`);
  await exigirMetasLigado(String(s.get('tid') || ''));
  await ref.update({ situacao: 'APROVADO', falhas: 0, falhasDia: 0, bloqueadoAte: 0, aprovadoEm: agora(), aprovadoPor: por.nome, aprovadoPorUid: por.uid, automatico, atualizadoEm: agora() });
  const link = await novoLinkPrimeiro(ref, mat);
  const env: { ok: boolean; erro?: string; link?: string } = op.email === false ? { ok: false, erro: 'Não enviado por e-mail (mensagem copiada).' }
    : await emailLogin({ nome: s.get('nome'), email: s.get('email'), matricula: mat, papel: s.get('papel'), empresaNome: s.get('empresaNome'), link }).catch((e) => ({ ok: false, erro: String(e?.message || e) }));
  if (op.email !== false) await ref.update({ emailEm: env.ok ? agora() : null, emailErro: env.ok ? null : (env.erro || 'Não enviado').slice(0, 200) });
  env.link = link;
  await db.collection('metasPendentes').doc(String(s.get('tid'))).set({ em: agora() }, { merge: true }).catch(() => null);
  // 13/12: com alguém liberado, o Minhas Metas da empresa liga sozinho (sem o administrador marcar a autorização)
  await ligarMetasLocal(String(s.get('tid') || '')).catch(() => null);
  return env;
}

/**
 * Chamado no envio ao Minhas Metas: mantém um login (PENDENTE na primeira vez) para cada dono, gerente e vendedor ativo,
 * com a matrícula do DATACON, e devolve quem está liberado. Só grava o que mudou.
 */
/** 13/12: quem já tem o login do Minhas Metas liberado nesta empresa, só lendo (para o envio rápido na hora da baixa no caixa). */
export async function liberadosMetas(tid: string): Promise<Set<string>> {
  return new Set((await LOG.where('tid', '==', tid).get()).docs.filter((d) => d.get('situacao') === 'APROVADO').map((d) => String(d.get('uid'))));
}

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
  const l = (await LOG.limit(3000).get()).docs.map((d) => ({ matricula: d.id, nome: d.get('nome') || '', email: d.get('email') || '', papel: d.get('papel') || '', empresaNome: d.get('empresaNome') || '', tid: d.get('tid') || '', origem: d.get('origem') || '', situacao: d.get('situacao') || 'PENDENTE', senhaPadrao: d.get('senhaPadrao') === true, aprovadoEm: d.get('aprovadoEm') || null, aprovadoPor: d.get('aprovadoPor') || null, automatico: d.get('automatico') === true, emailEm: d.get('emailEm') || null, emailErro: d.get('emailErro') || null, ultimoAcesso: d.get('ultimoAcesso') || null, pedidoPor: d.get('pedidoPor') || null, pedidoEm: d.get('pedidoEm') || null, motivoRecusa: d.get('motivoRecusa') || null, recusadoEm: d.get('recusadoEm') || null }));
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

/** RECUSAR (com motivo; o administrador da empresa é avisado e pode mandar de novo), APROVAR (libera e manda o link), REENVIAR (o e-mail; link novo para quem não criou a senha), SENHA_PADRAO (apaga a senha e manda um link novo) e BLOQUEAR. */
export const metasLoginsAcao = chamada('metasLoginsAcao', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), acao = String(req.data?.acao || '');
  const mats = [...new Set((Array.isArray(req.data?.matriculas) ? req.data.matriculas : []).map(normMatricula).filter(Boolean))].slice(0, 300) as string[];
  if (!['APROVAR', 'REENVIAR', 'SENHA_PADRAO', 'BLOQUEAR', 'RECUSAR'].includes(acao)) throw erro('invalid-argument', 'Ação inválida.');
  const motivo = texto(req.data?.motivo, 200);
  if (acao === 'RECUSAR' && motivo.length < 3) throw erro('invalid-argument', 'Escreva o motivo da recusa: o administrador da empresa recebe.');
  if (!mats.length) throw erro('invalid-argument', 'Escolha ao menos um login.');
  let ok = 0; const falhas: string[] = [];
  for (const mat of mats) {
    const ref = LOG.doc(mat), s = await ref.get();
    if (!s.exists) { falhas.push(`${mat}: não encontrado`); continue; }
    if (acao === 'BLOQUEAR') {
      await ref.update({ situacao: 'BLOQUEADO', bloqueadoEm: agora(), bloqueadoPor: p.nome, atualizadoEm: agora() });
      await db.collection('metasPendentes').doc(String(s.get('tid'))).set({ em: agora() }, { merge: true }).catch(() => null);
      await avisarAdminEmpresa(s, `O acesso de ${s.get('nome') || mat} ao Minhas Metas foi bloqueado pelo Admin Master.`).catch(() => null);
      ok++;
    } else if (acao === 'RECUSAR') {
      if (s.get('situacao') !== 'PENDENTE') { falhas.push(`${s.get('nome') || mat}: só dá para recusar quem está aguardando`); continue; }
      await ref.update({ situacao: 'RECUSADO', motivoRecusa: motivo, recusadoEm: agora(), recusadoPor: p.nome, atualizadoEm: agora() });
      await avisarAdminEmpresa(s, `O Admin Master recusou o acesso de ${s.get('nome') || mat} ao Minhas Metas. Motivo: ${motivo}. Corrija e envie de novo em Minhas Metas > Equipe.`).catch(() => null);
      ok++;
    } else if (acao === 'REENVIAR') {
      if (s.get('situacao') !== 'APROVADO') { falhas.push(`${s.get('nome') || mat}: ainda não liberado`); continue; }
      if (metasDesligadasEm(await db.collection('tenants').doc(String(s.get('tid') || '')).get())) { falhas.push(`${s.get('nome') || mat}: o Minhas Metas está desligado para a empresa`); continue; }
      // quem ainda não criou a senha recebe um link novo (o anterior deixa de valer)
      const link = s.get('senhaPadrao') === true ? await novoLinkPrimeiro(ref, mat) : undefined;
      const env = await emailLogin({ nome: s.get('nome'), email: s.get('email'), matricula: mat, papel: s.get('papel'), empresaNome: s.get('empresaNome'), link }).catch((e) => ({ ok: false, erro: String(e?.message || e) }));
      await ref.update({ emailEm: env.ok ? agora() : s.get('emailEm') || null, emailErro: env.ok ? null : (env.erro || 'Não enviado').slice(0, 200) });
      if (env.ok) ok++; else falhas.push(`${s.get('nome') || mat}: ${env.erro}`);
    } else {
      if (acao === 'APROVAR' && s.get('situacao') === 'APROVADO') { falhas.push(`${s.get('nome') || mat}: já estava liberado`); continue; }
      const env = await liberar(mat, { uid: p.uid, nome: p.nome }).catch((e: any) => ({ ok: false, erro: String(e?.message || e), falhou: true }));
      if ((env as any).falhou) { falhas.push(`${s.get('nome') || mat}: ${env.erro}`); continue; }
      if (acao === 'APROVAR') await avisarAdminEmpresa(s, `O Admin Master liberou ${s.get('nome') || mat} no Minhas Metas. O link para criar a senha ${env.ok ? 'foi para o e-mail da pessoa' : 'não foi por e-mail: confira o e-mail do cadastro'}.`).catch(() => null);
      ok++; if (!env.ok) falhas.push(`${s.get('nome') || mat}: liberado, mas o e-mail não foi (${env.erro})`);
    }
  }
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, 'plataforma');
    a.registrar({ operacao: `Minhas Metas: ${({ RECUSAR: 'pedidos recusados', APROVAR: 'logins liberados', REENVIAR: 'e-mail do login reenviado', SENHA_PADRAO: 'novo link de primeiro acesso enviado', BLOQUEAR: 'logins bloqueados' } as Record<string, string>)[acao]}`, uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: mats.join(', ').slice(0, 300), depois: { quantidade: ok, ...(acao === 'RECUSAR' ? { motivo } : {}) } });
    a.fechar();
  });
  return { ok, falhas };
});

// ----------------------------------------------------------------------------- entrada no app Minhas Metas

const falhaLogin = (passo = '') => { if (passo) console.warn('[minhas-metas] entrada recusada no passo', passo); return erro('permission-denied', 'Matrícula ou senha incorretas.'); };
const MATS_METAS = db.collection('matriculas');
/** A conta da plataforma (Admin Master ou equipe do suporte) por trás da matrícula ou do e-mail digitado, se houver. */
async function contaPlataformaMetas(mat: string, email: string) {
  if (mat) {
    const m = await MATS_METAS.doc(mat).get();
    const u = m.exists && m.get('uid') ? await auth.getUser(String(m.get('uid'))).catch(() => null) : null;
    if (u && (u.customClaims as any)?.plat) return { u, m };
    return null;
  }
  if (email) {
    const u = await auth.getUserByEmail(email).catch(() => null);
    if (u && (u.customClaims as any)?.plat) return { u, m: null as FirebaseFirestore.DocumentSnapshot | null };
  }
  return null;
}
/** Confere a senha do DATACON da própria pessoa (a mesma conta), sem abrir sessão no DATACON. Diz por que recusou. */
type ConfSenha = 'ok' | 'errada' | 'limite' | 'desativada' | 'indisponivel';
async function conferirSenhaDatacon(email: string, senha: string, d: any): Promise<ConfSenha> {
  const chave = String(process.env.FIREBASE_API_KEY || d.chaveWeb || '');
  if (!email || !senha) return 'errada';
  if (!/^[A-Za-z0-9_-]{20,60}$/.test(chave)) return 'indisponivel';
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(chave)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: senha, returnSecureToken: false }) }).catch(() => null);
  if (!r) return 'indisponivel';
  if (r.ok) return 'ok';
  const j: any = await r.json().catch(() => ({})), c = String(j?.error?.message || '');
  // 13/12: registra o motivo (só o código do Google, sem e-mail nem senha) para achar falhas no painel do servidor
  console.warn('[minhas-metas] senha do DATACON recusada:', (c || String(r.status)).slice(0, 60));
  if (/TOO_MANY/.test(c)) return 'limite';
  if (/USER_DISABLED/.test(c)) return 'desativada';
  if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL|MISSING_PASSWORD|USER_NOT_FOUND/.test(c)) return 'errada';
  return 'indisponivel';
}
/** Confere a senha em cada e-mail da pessoa: entra se um conferir; um bloqueio do Google ou falha do serviço vira mensagem própria (não conta como senha errada). */
async function senhaDoDataconEm(emails: string[], senha: string, d: any): Promise<boolean> {
  const res: ConfSenha[] = [];
  for (const e of emails) { const r = await conferirSenhaDatacon(e, senha, d); if (r === 'ok') return true; res.push(r); }
  if (res.includes('limite')) throw erro('resource-exhausted', 'O DATACON travou por um tempo as entradas desta conta, por causa de muitas tentativas de senha. Espere uns 15 minutos e tente de novo, ou troque a senha em "Esqueci a senha" na tela de entrada do DATACON.');
  if (res.includes('desativada')) throw erro('permission-denied', 'Esta conta está desativada no DATACON. Fale com o suporte DATACON.');
  if (res.length && res.every((x) => x === 'indisponivel')) throw erro('failed-precondition', 'Não foi possível conferir a senha com o DATACON agora. Tente de novo em alguns minutos.');
  return false;
}

/**
 * Entrada no Minhas Metas: matrícula (ou CPF ou e-mail) e a senha do Minhas Metas ou a mesma do DATACON. Só login liberado entra.
 * O primeiro acesso é pelo link do e-mail (campo primeiro = "matrícula.token"): a pessoa cria a senha e já entra.
 * Devolve um token de uma conta separada (mm_<uid>, marca metasDe), que o servidor da NexumCell confere;
 * esse token não abre o DATACON. O Admin Master também entra com o e-mail e a senha dele do DATACON (com o autenticador).
 */
export const entrarMinhasMetas = chamada('entrarMinhasMetas', async (req) => {
  const d = req.data || {}, login = String(d.login || '').trim(), senha = String(d.senha || ''), nova = d.novaSenha == null ? '' : String(d.novaSenha);
  await limiteIpMetas(req);
  // primeiro acesso pelo link do e-mail
  if (d.primeiro != null) {
    const [m0, tk] = String(d.primeiro).split('.'), matP = normMatricula(m0 || '');
    if (!matP || !tk) throw erro('invalid-argument', 'Link inválido. Peça ao administrador para reenviar o e-mail do Minhas Metas.');
    const s = await LOG.doc(matP).get();
    const vale = s.exists && s.get('situacao') === 'APROVADO' && s.get('senhaPadrao') === true && Number(s.get('primeiroExpira')) > agora() && tokenMetasConfere(tk, s.get('primeiroHash'));
    if (!vale) throw erro('permission-denied', 'Este link já foi usado ou venceu. Peça ao administrador para reenviar o e-mail do Minhas Metas.');
    if (!nova) return { criarSenha: true, nome: String(s.get('nome') || '').split(' ')[0], matricula: matP };
    const prob = senhaNovaOk(nova); if (prob) throw erro('invalid-argument', prob);
    const h = hashSenha(nova);
    await s.ref.update({ senhaSal: h.sal, senhaHash: h.hash, senhaPadrao: false, primeiroHash: null, primeiroExpira: null, senhaTrocadaEm: agora(), falhas: 0, falhasDia: 0, ultimoAcesso: agora() });
    await garantirMetasNoLogin(String(s.get('tid') || ''), Number(s.get('aprovadoEm')) || 0);
    return { token: await tokenMetas(String(s.get('uid')), claimsEmpresa(s)) };
  }
  if (d.idTokenDc != null) return entrarComTokenDatacon(String(d.idTokenDc), login);
  if (!login || !senha) throw erro('invalid-argument', 'Preencha a matrícula e a senha.');
  let docs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  const mat = normMatricula(login), email = /@/.test(login) ? login.toLowerCase() : '', cpf = !mat && !email ? login.replace(/\D/g, '') : '';
  if (mat) { const s = await LOG.doc(mat).get(); if (s.exists) docs = [s as any]; }
  else if (email) docs = (await LOG.where('email', '==', email).limit(5).get()).docs;
  else if (cpf.length === 11) docs = (await LOG.where('cpf', '==', cpf).limit(5).get()).docs;
  else throw erro('invalid-argument', 'Digite a sua matrícula do DATACON (7 números).');
  // 12/12 (2): o Admin Master é conferido primeiro, pela conta da plataforma (matrícula ou e-mail), mesmo quando a Empresa de teste
  // dele já tem um login liberado no Minhas Metas. Vale a senha do DATACON (do e-mail da conta ou do índice da matrícula) ou a do Minhas Metas.
  const plat = await contaPlataformaMetas(mat, email);
  if (plat) {
    const { u, m } = plat;
    if (m && Number(m.get('bloqueadoAte')) > agora()) throw erro('resource-exhausted', 'Muitas tentativas erradas. Tente de novo em alguns minutos.');
    const meu = docs.find((x) => x.get('situacao') === 'APROVADO' && String(x.get('uid')) === u.uid);
    const okM = !!meu && meu.get('senhaPadrao') !== true && senhaConfere(senha, meu.get('senhaSal'), meu.get('senhaHash'));
    const okD = !okM && await senhaDoDataconEm([...new Set([u.email, m?.get('email'), meu?.get('email')].map((x) => String(x || '').toLowerCase().trim()).filter(Boolean))], senha, d);
    if (!okM && !okD) {
      if (m) { const f = (Number(m.get('falhas')) || 0) + 1; await m.ref.update(f >= 5 ? { falhas: 0, bloqueadoAte: agora() + 15 * 60e3 } : { falhas: f }).catch(() => null); }
      throw falhaLogin('A2');
    }
    if (m?.get('falhas')) await m.ref.update({ falhas: 0 }).catch(() => null);
    // a Empresa de teste vai ao Minhas Metas na hora; se o envio falhar, a entrada segue e o Minhas Metas explica o que falta
    await garantirMetasNoLogin(tidDemo(u.uid), 0, true).catch(() => null);
    return { token: await tokenMetas(u.uid, { metasMaster: true }), master: true };
  }
  if (docs.length > 1) docs = docs.filter((x) => x.get('situacao') === 'APROVADO');
  if (docs.length > 1) throw erro('failed-precondition', 'Esse login está em mais de uma empresa. Entre com a sua matrícula.');
  const s = docs[0];
  if (!s) throw falhaLogin('E1');
  const ref = s.ref;
  if (s.get('situacao') === 'BLOQUEADO') throw erro('permission-denied', 'O seu acesso ao Minhas Metas está bloqueado. Fale com o administrador.');
  if (s.get('situacao') === 'RECUSADO') throw erro('permission-denied', 'O pedido do seu acesso ao Minhas Metas não foi aceito. Fale com o administrador da sua empresa.');
  if (s.get('situacao') !== 'APROVADO') throw erro('permission-denied', 'O seu acesso ao Minhas Metas ainda não foi liberado. Quando for, o login chega no seu e-mail.');
  if (Number(s.get('bloqueadoAte')) > agora()) throw erro('resource-exhausted', Number(s.get('bloqueadoAte')) - agora() > 36e5 ? 'Muitas tentativas erradas hoje. Tente de novo amanhã ou peça ao administrador um novo link.' : 'Muitas tentativas erradas. Tente de novo em alguns minutos.');
  // 12/12: a senha pode ser a do Minhas Metas ou a mesma do DATACON (da própria pessoa); o limite de tentativas vale para as duas
  const okMetas = s.get('senhaPadrao') !== true && senhaConfere(senha, s.get('senhaSal'), s.get('senhaHash'));
  const okDatacon = !okMetas && await senhaDoDataconEm([String((await auth.getUser(String(s.get('uid') || '')).catch(() => null))?.email || '')].filter(Boolean), senha, d);
  if (!okMetas && !okDatacon) {
    // 5 erros seguidos: espera 15 minutos; 15 erros no dia: espera 24 horas
    const dia = new Date(agora() - 3 * 36e5).toISOString().slice(0, 10), f = (Number(s.get('falhas')) || 0) + 1;
    const fd = (s.get('falhasDiaK') === dia ? Number(s.get('falhasDia')) || 0 : 0) + 1, base = { falhasDia: fd, falhasDiaK: dia };
    await ref.update(fd >= 15 ? { ...base, falhas: 0, bloqueadoAte: agora() + 24 * 36e5 } : f >= 5 ? { ...base, falhas: 0, bloqueadoAte: agora() + 15 * 60e3 } : { ...base, falhas: f }).catch(() => null);
    // ainda não criou a senha do Minhas Metas: manda um link novo, no máximo um por hora
    if (s.get('senhaPadrao') === true) {
      if (!(Number(s.get('primeiroEnviadoEm')) > agora() - 36e5)) {
        const link = await novoLinkPrimeiro(ref, String(s.id));
        await emailLogin({ nome: s.get('nome'), email: s.get('email'), matricula: String(s.id), papel: s.get('papel'), empresaNome: s.get('empresaNome'), link }).catch(() => null);
      }
      throw erro('permission-denied', 'Matrícula ou senha incorretas. Use a mesma senha do DATACON, ou crie a senha do Minhas Metas pelo link que chegou no seu e-mail.');
    }
    throw falhaLogin('E2');
  }
  await ref.update({ falhas: 0, ultimoAcesso: agora() });
  await garantirMetasNoLogin(String(s.get('tid') || ''), Number(s.get('aprovadoEm')) || 0);
  return { token: await tokenMetas(String(s.get('uid')), claimsEmpresa(s)) };
});

/**
 * 13/12: entrada com o login do DATACON feito no próprio aparelho (e-mail e senha no Firebase do DATACON, igual ao site do DATACON).
 * O app manda o token desse login; aqui conferimos o token e devolvemos o token do Minhas Metas (conta mm_, que não abre o DATACON).
 * Só vale um login feito há no máximo 15 minutos. Admin Master entra na Empresa de teste; a equipe das empresas, só com login liberado.
 */
async function entrarComTokenDatacon(idToken: string, login: string) {
  let t: any;
  try { t = await auth.verifyIdToken(idToken); } catch { throw erro('unauthenticated', 'Não foi possível confirmar o seu login do DATACON. Tente de novo.'); }
  const uid = String(t?.uid || '');
  if (!uid || uid.startsWith('mm_') || t.metasOk === true) throw erro('permission-denied', 'Login do DATACON inválido.');
  if (!(Number(t.auth_time) * 1000 > agora() - 15 * 60e3)) throw erro('unauthenticated', 'O login do DATACON venceu. Entre de novo.');
  if (t.plat === 'OWNER' || t.plat === 'SUPORTE') {
    await garantirMetasNoLogin(tidDemo(uid), 0, true).catch(() => null);
    return { token: await tokenMetas(uid, { metasMaster: true }), master: true };
  }
  const mat = normMatricula(login);
  let lst = (await LOG.where('uid', '==', uid).limit(10).get()).docs;
  if (mat) lst = lst.filter((x) => x.id === mat);
  const aprov = lst.filter((x) => x.get('situacao') === 'APROVADO');
  if (!aprov.length) {
    if (lst.some((x) => x.get('situacao') === 'BLOQUEADO')) throw erro('permission-denied', 'O seu acesso ao Minhas Metas está bloqueado. Fale com o administrador.');
    throw erro('permission-denied', 'O seu acesso ao Minhas Metas ainda não foi liberado. Quando for, o login chega no seu e-mail.');
  }
  if (aprov.length > 1) throw erro('failed-precondition', 'Esse login está em mais de uma empresa. Entre com a sua matrícula.');
  const s = aprov[0];
  if (Number(s.get('bloqueadoAte')) > agora()) throw erro('resource-exhausted', 'Muitas tentativas erradas. Tente de novo em alguns minutos.');
  await s.ref.update({ falhas: 0, ultimoAcesso: agora() });
  await garantirMetasNoLogin(String(s.get('tid') || ''), Number(s.get('aprovadoEm')) || 0);
  return { token: await tokenMetas(String(s.get('uid')), claimsEmpresa(s)) };
}

// ----------------------------------------------------------------------------- 14/12: enviar o link do Minhas Metas a uma empresa

const emailReal = (e: unknown) => { const x = String(e || '').toLowerCase().trim(); return emailValido(x) && !x.endsWith('@cpf.datacon.app') ? x : ''; };

/**
 * Admin Master > Minhas Metas e treinamento por empresa > Enviar o link (pedido dela, 14/12).
 * Para cada pessoa escolhida da empresa (dono, gerente ou vendedor ativo): quem ainda não estava liberado é liberado agora,
 * quem ainda não criou a senha recebe um link novo de criar senha (o anterior deixa de valer) e quem já tem senha recebe só
 * o endereço e o login. enviarEmail false não manda e-mail: devolve a mensagem para copiar e mandar pelo WhatsApp.
 * Recusado ou bloqueado antes fica de fora (decide em Logins do Minhas Metas). Tudo na auditoria da plataforma.
 */
export const mmLinkEnviar = chamada('mmLinkEnviar', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const tid = String(req.data?.tid || '').trim(), mandar = req.data?.enviarEmail !== false;
  const ids = [...new Set((Array.isArray(req.data?.ids) ? req.data.ids : []).map((x: unknown) => String(x)).filter((x: string) => /^[A-Za-z0-9_-]{6,128}$/.test(x)))].slice(0, 60) as string[];
  if (!/^[A-Za-z0-9_-]{3,60}$/.test(tid)) throw erro('invalid-argument', 'Escolha a empresa.');
  if (!ids.length) throw erro('invalid-argument', 'Escolha ao menos uma pessoa.');
  const T = db.collection('tenants').doc(tid), t = await T.get();
  if (!t.exists) throw erro('not-found', 'Empresa não encontrada.');
  if (metasDesligadasEm(t)) throw erro('failed-precondition', 'O Minhas Metas está desligado para esta empresa. Ligue de novo antes de enviar o link.');
  const empresaNome = texto(t.get('nome') || tid, 80);
  const resultado: { id: string; nome: string; email: string | null; matricula?: string; novo?: boolean; emailOk?: boolean; emailErro?: string | null; mensagem?: string; erro?: string }[] = [];
  let liberados = 0;
  for (const id of ids) {
    const m = await T.collection('membros').doc(id).get();
    const nome = texto(m.get('nome') || '', 80), email = emailReal(m.get('email'));
    if (!m.exists || m.get('status') !== 'ATIVO' || m.get('removido')) { resultado.push({ id, nome: nome || id, email: email || null, erro: 'Pessoa não encontrada ou inativa.' }); continue; }
    if (!PAPEIS_METAS.includes(String(m.get('papel')))) { resultado.push({ id, nome, email: email || null, erro: 'Só administrador, gerente e vendedor usam o Minhas Metas.' }); continue; }
    const atual = (await LOG.where('tid', '==', tid).where('uid', '==', id).limit(1).get()).docs[0];
    let mat = atual ? atual.id : String(m.get('matricula') || '');
    if (!ehMatricula(mat)) mat = await garantirMatriculaMembro(tid, id).catch(() => '');
    if (!ehMatricula(mat)) { resultado.push({ id, nome, email: email || null, erro: 'Não foi possível criar a matrícula.' }); continue; }
    const ref = LOG.doc(mat), s = atual || await ref.get();
    if (s.exists && String(s.get('uid')) !== id) { resultado.push({ id, nome, email: email || null, erro: `A matrícula ${mat} é de outra pessoa.` }); continue; }
    const sit = s.exists ? String(s.get('situacao') || 'PENDENTE') : '';
    if (sit === 'BLOQUEADO' || sit === 'RECUSADO') { resultado.push({ id, nome, email: email || null, matricula: mat, erro: sit === 'BLOQUEADO' ? 'Bloqueado no Minhas Metas. Para liberar, use Logins do Minhas Metas.' : 'Pedido recusado antes. Para liberar, use Logins do Minhas Metas.' }); continue; }
    if (!s.exists) await ref.set({ matricula: mat, uid: id, tid, empresaNome, nome, email, cpf: String(m.get('cpf') || '').replace(/\D/g, ''), papel: String(m.get('papel')), origem: 'MEMBRO', situacao: 'PENDENTE', pedidoPor: `${p.nome} (Admin Master)`, pedidoPorUid: p.uid, pedidoEm: agora(), criadoEm: agora(), atualizadoEm: agora() });
    let link: string | undefined, env: { ok: boolean; erro?: string } = { ok: false };
    if (sit !== 'APROVADO') {
      const r = await liberar(mat, { uid: p.uid, nome: p.nome }, false, { email: mandar });
      link = r.link; env = r; liberados++;
    } else {
      // quem ainda não criou a senha precisa de um link novo; quem já criou recebe só o endereço e o login
      if (s.get('senhaPadrao') === true) link = await novoLinkPrimeiro(ref, mat);
      if (mandar) {
        env = await emailLogin({ nome: s.get('nome') || nome, email: s.get('email') || email, matricula: mat, papel: s.get('papel'), empresaNome: s.get('empresaNome') || empresaNome, link }).catch((e) => ({ ok: false, erro: String(e?.message || e) }));
        await ref.update({ emailEm: env.ok ? agora() : s.get('emailEm') || null, emailErro: env.ok ? null : (env.erro || 'Não enviado').slice(0, 200) });
      }
    }
    resultado.push({ id, nome, email: email || null, matricula: mat, novo: sit !== 'APROVADO', emailOk: mandar ? env.ok : false, emailErro: mandar ? (env.ok ? null : (env.erro || 'Não enviado').slice(0, 200)) : null,
      mensagem: mensagemMetas({ nome, empresaNome, matricula: mat, url: URL_METAS(), link, diasLink: PRIMEIRO_DIAS }) });
  }
  const certos = resultado.filter((x) => !x.erro);
  if (certos.length) await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, 'plataforma');
    a.registrar({ operacao: mandar ? 'Minhas Metas: link enviado à empresa' : 'Minhas Metas: mensagem do link copiada', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: tid, depois: { empresa: empresaNome, pessoas: certos.map((x) => x.nome).join(', ').slice(0, 300), liberados } });
    a.fechar();
  });
  return { resultado, url: URL_METAS() };
});
