import { tidDemo } from './demo';
import { garantirMatriculaMembro, reservarMatriculaConvite, vincularMatriculaReservada } from './matriculas';
/**
 * PARTE 2 — Usuários das empresas. Fluxo (item 5, passos 8-11): empresa cadastra gerentes; gerentes cadastram vendedores;
 * o cadastro passa pela aprovação definida (administrador da empresa e, se ligada, a plataforma); depois a pessoa ativa
 * a conta pelo link e entra com CPF e senha (gerente e vendedor) ou e-mail e senha (administrador).
 */
import { FieldValue } from 'firebase-admin/firestore';
import { CallableRequest } from 'firebase-functions/v2/https';
import { db, auth, erro, exigirLogin, exigirCodigoSeAtivo, exigirEmpresa, exigirPermissao, exigirPlataforma, CtxEmpresa, agora } from './contexto';
import { chamada, novoToken, notificar, senhaForte, APP_URL } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { sha256 } from './lib/cadeia';
import { podeCadastrarPapel, PAPEIS_EMPRESA, NOME_PAPEL, PapelEmpresa, ESCOPO } from './lib/perms';
import { cpfValido, emailValido, soDigitos, texto, emailDoCpf } from './lib/valida';
import { REFS } from './plataforma';
import { enviarEmail, links } from './email';

const ATIVACOES = db.collection('ativacoes');
const CPFS = db.collection('cpfs');
const HORAS_ATIVACAO = 72;
const loginPorEmail = (papel: string) => papel === 'ADMIN';

/**
 * E-mail automático (Brevo) com o link para criar a senha e o endereço certo para entrar: o operador de caixa
 * recebe o link do DATACON CAIXA; os demais, o do sistema. Sem Brevo configurado ou sem e-mail, só não envia
 * (quem cadastrou continua com o link na tela para mandar pelo WhatsApp).
 */
async function emailAcesso(d: { email?: string | null; nome: string; papel: string; empresa: string; link: string; expiraEm: number; matricula?: string | null }) {
  if (!d.email) return { emailEnviado: false, emailErro: 'Cadastro sem e-mail.' };
  const L = links(), caixa = d.papel === 'CAIXA';
  // cada perfil tem o seu portal (como na NexumCell): administrador, gerente-datacon, vendedor-datacon e datacon-caixa
  const raiz = /datacon\/$/.test(L.sistema) ? L.sistema.replace(/datacon\/$/, '') : '';
  const portal: Record<string, string> = { ADMIN: 'administrador/', FINANCEIRO: 'administrador/', SUPORTE_INT: 'administrador/', GERENTE: 'gerente-datacon/', VENDEDOR: 'vendedor-datacon/' };
  const entrar = caixa ? L.caixa : raiz && portal[d.papel] ? raiz + portal[d.papel] : L.sistema;
  const ate = new Date(d.expiraEm).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
  const login = loginPorEmail(d.papel) ? 'o seu e-mail' : 'o seu CPF (só os números)';
  const corpo = `Olá, ${d.nome.split(' ')[0]}!

${d.empresa || 'A sua empresa'} cadastrou você no DATACON como ${NOME_PAPEL[d.papel as PapelEmpresa]?.toLowerCase() || d.papel}.

1. Crie a sua senha neste link (vale até ${ate}):
${d.link}

2. Depois, entre ${caixa ? 'no DATACON CAIXA' : 'no seu portal do DATACON'} com ${d.matricula ? `a sua matrícula ${d.matricula} (digite só os números: ${d.matricula.slice(1)}) ou ${login}` : login} e a senha que você criou:
${entrar}
${d.matricula ? `\nSua matrícula: ${d.matricula}\n` : ''}
Se você não esperava este e-mail, ignore. Não compartilhe o link com ninguém.`;
  const r = await enviarEmail(d.email, caixa ? 'Seu acesso ao DATACON CAIXA' : 'Seu acesso ao DATACON', corpo, 'acesso-usuario');
  return { emailEnviado: r.ok, emailErro: r.ok ? null : r.erro || null };
}

async function lojasValidas(c: CtxEmpresa, lojas: unknown, papel: string): Promise<string[]> {
  const l = Array.isArray(lojas) ? [...new Set(lojas.map(String))].slice(0, 50) : [];
  if (['ADMIN', 'FINANCEIRO', 'SUPORTE_INT'].includes(papel)) return [];
  if (!l.length) throw erro('invalid-argument', 'Escolha ao menos uma loja para este usuário.');
  const snaps = await db.getAll(...l.map((id) => c.tenantRef.collection('lojas').doc(id)));
  for (const s of snaps) {
    if (!s.exists) throw erro('invalid-argument', 'Loja inexistente na empresa.');
    if (s.get('situacao') !== 'ATIVA') throw erro('invalid-argument', `A loja ${s.get('nome')} está inativa.`);
    if (c.escopo !== 'todas' && !c.lojas.includes(s.id)) throw erro('permission-denied', 'Você só cadastra usuários nas suas lojas.');
  }
  return l;
}

/** Gera (ou renova) o link de ativação. Só o hash do token fica gravado. */
function emitirAtivacao(tx: FirebaseFirestore.Transaction, tid: string, conviteId: string) {
  const { token, hash } = novoToken(), expiraEm = agora() + HORAS_ATIVACAO * 3600e3;
  tx.set(ATIVACOES.doc(hash), { tid, conviteId, expiraEm, criadoEm: agora() });
  return { link: `${APP_URL.value()}/ativar?t=${token}`, expiraEm, hash };
}

export const cadastrarUsuario = chamada('cadastrarUsuario', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'usuarios.cadastrar');
  const d = req.data || {}, papel = String(d.papel || '') as PapelEmpresa;
  if (!PAPEIS_EMPRESA.includes(papel)) throw erro('invalid-argument', 'Perfil inválido.');
  if (!podeCadastrarPapel(c.papel, papel, c.overrides)) throw erro('permission-denied', `Seu perfil não cadastra ${NOME_PAPEL[papel].toLowerCase()}.`);
  const nome = texto(d.nome, 120), cpf = soDigitos(d.cpf), email = String(d.email || '').trim().toLowerCase(), telefone = soDigitos(d.telefone);
  if (nome.split(' ').length < 2) throw erro('invalid-argument', 'Informe o nome completo.');
  if (!cpfValido(cpf)) throw erro('invalid-argument', 'CPF inválido.');
  // todos os dados são obrigatórios: o e-mail recebe a matrícula e o link de acesso
  if (!emailValido(email)) throw erro('invalid-argument', 'Informe um e-mail válido: é por ele que a pessoa recebe a matrícula e o acesso.');
  if (telefone.length < 10) throw erro('invalid-argument', 'Informe o telefone (WhatsApp) com DDD.');
  const lojas = await lojasValidas(c, d.lojas, papel);
  const conv = c.tenantRef.collection('convites').doc();
  const out = await db.runTransaction(async (tx) => {
    const [ix, t, emp, cfgP] = await Promise.all([tx.get(c.tenantRef.collection('cpfs').doc(cpf)), tx.get(c.tenantRef), tx.get(REFS.EMPRESAS.doc(c.tid)), tx.get(REFS.CONFIG)]);
    if (ix.exists) throw erro('already-exists', 'Este CPF já está cadastrado nesta empresa.');
    const lim = emp.get('limiteUsuarios'), qtd = Number(emp.get('qtdUsuarios')) || 0;
    if (lim && qtd >= lim) throw erro('resource-exhausted', `O plano da empresa permite ${lim} usuário(s).`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const precisaAdmin = c.papel !== 'ADMIN' && t.get('config.vendedorExigeAprovacaoAdmin') !== false;
    const precisaPlat = cfgP.get('aprovarUsuariosEmpresas') === true && papel !== 'ADMIN';
    let status = precisaAdmin ? 'PENDENTE_ADMIN' : precisaPlat ? 'PENDENTE_PLATAFORMA' : 'AGUARDANDO_ATIVACAO';
    let ativ: ReturnType<typeof emitirAtivacao> | null = null;
    if (status === 'AGUARDANDO_ATIVACAO') ativ = emitirAtivacao(tx, c.tid, conv.id);
    tx.create(conv, { nome, cpf, email: email || null, telefone, papel, lojas, status, criadoPor: c.uid, criadoPorNome: c.nome, criadoEm: agora(), tokenHash: ativ?.hash || null, ativacaoExpira: ativ?.expiraEm || null });
    tx.create(c.tenantRef.collection('cpfs').doc(cpf), { conviteId: conv.id });
    if (status === 'PENDENTE_PLATAFORMA') tx.create(REFS.CONFIG.collection('aprovacoesUsuarios').doc(`${c.tid}_${conv.id}`), { tenantId: c.tid, conviteId: conv.id, empresaNome: c.empresaNome, nome, papel, status: 'PENDENTE', em: agora() });
    if (status === 'PENDENTE_ADMIN') notificar(tx, c.tid, 'ADMIN', 'APROVACAO_USUARIO', `${c.nome} cadastrou ${nome} como ${NOME_PAPEL[papel].toLowerCase()}. Aprove ou reprove em Gerentes e vendedores.`, conv.id);
    a.registrar({ operacao: 'Usuário cadastrado', uid: c.uid, nome: c.nome, papel: c.papel, loja: lojas[0] || null, alvo: conv.id, depois: { nome, papel, lojas, status } });
    a.fechar();
    return { conviteId: conv.id, status, link: ativ?.link || null, expiraEm: ativ?.expiraEm || null };
  });
  if (!out.link) return { ...out, emailEnviado: false, emailErro: null };
  // aprovado na hora: a matrícula já é criada e vai no e-mail
  const matricula = await reservarMatriculaConvite(c.tid, out.conviteId, email).catch(() => null);
  return { ...out, matricula, ...(await emailAcesso({ email, nome, papel, empresa: c.empresaNome, link: out.link, expiraEm: out.expiraEm!, matricula })) };
});

/** Administrador da empresa aprova ou reprova o cadastro feito pelo gerente. */
export const aprovarConvite = chamada('aprovarConvite', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'usuarios.aprovar');
  const id = String(req.data?.conviteId || ''), aprovar = req.data?.aprovar === true, motivo = texto(req.data?.motivo, 300);
  if (!aprovar && motivo.length < 3) throw erro('invalid-argument', 'Informe o motivo da reprovação.');
  type Dest = { email: string | null; nome: string; papel: string; expiraEm: number };
  let dest = null as Dest | null;
  const res = await db.runTransaction(async (tx) => {
    const ref = c.tenantRef.collection('convites').doc(id), [cv, cfgP] = await Promise.all([tx.get(ref), tx.get(REFS.CONFIG)]);
    if (!cv.exists) throw erro('not-found', 'Cadastro não encontrado.');
    if (cv.get('status') !== 'PENDENTE_ADMIN') throw erro('failed-precondition', 'Este cadastro não está aguardando aprovação da empresa.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    let out: { status: string; link?: string | null } = { status: 'REPROVADO' };
    if (!aprovar) {
      tx.update(ref, { status: 'REPROVADO', motivo, analisadoPor: c.uid, analisadoEm: agora() });
      tx.delete(c.tenantRef.collection('cpfs').doc(String(cv.get('cpf'))));
    } else if (cfgP.get('aprovarUsuariosEmpresas') === true) {
      tx.update(ref, { status: 'PENDENTE_PLATAFORMA', analisadoPor: c.uid, analisadoEm: agora() });
      tx.create(REFS.CONFIG.collection('aprovacoesUsuarios').doc(`${c.tid}_${id}`), { tenantId: c.tid, conviteId: id, empresaNome: c.empresaNome, nome: cv.get('nome'), papel: cv.get('papel'), status: 'PENDENTE', em: agora() });
      out = { status: 'PENDENTE_PLATAFORMA' };
    } else {
      const at = emitirAtivacao(tx, c.tid, id);
      tx.update(ref, { status: 'AGUARDANDO_ATIVACAO', analisadoPor: c.uid, analisadoEm: agora(), tokenHash: at.hash, ativacaoExpira: at.expiraEm });
      out = { status: 'AGUARDANDO_ATIVACAO', link: at.link };
      dest = { email: cv.get('email') || null, nome: String(cv.get('nome')), papel: String(cv.get('papel')), expiraEm: at.expiraEm };
    }
    notificar(tx, c.tid, String(cv.get('criadoPor')), 'APROVACAO_USUARIO', `O cadastro de ${cv.get('nome')} foi ${aprovar ? 'aprovado' : 'reprovado'}${motivo ? ': ' + motivo : ''}.`, id);
    a.registrar({ operacao: aprovar ? 'Cadastro de usuário aprovado' : 'Cadastro de usuário reprovado', uid: c.uid, nome: c.nome, papel: c.papel, alvo: id, motivo: motivo || null });
    a.fechar();
    return out;
  });
  const d = dest as Dest | null;
  if (!d || !res.link) return res;
  const matricula = await reservarMatriculaConvite(c.tid, id, d.email || '').catch(() => null);
  return { ...res, matricula, ...(await emailAcesso({ ...d, empresa: c.empresaNome, link: res.link, matricula })) };
});

/** Etapa opcional da plataforma: vê só nome, perfil e nome da empresa (nenhum dado comercial). */
export const aprovarUsuarioPlataforma = chamada('aprovarUsuarioPlataforma', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const id = String(req.data?.id || ''), aprovar = req.data?.aprovar === true, motivo = texto(req.data?.motivo, 300);
  if (!aprovar && motivo.length < 3) throw erro('invalid-argument', 'Informe o motivo.');
  let envio: any = null;
  await db.runTransaction(async (tx) => {
    const apRef = REFS.CONFIG.collection('aprovacoesUsuarios').doc(id), ap = await tx.get(apRef);
    if (!ap.exists || ap.get('status') !== 'PENDENTE') throw erro('failed-precondition', 'Aprovação não está pendente.');
    const tid = String(ap.get('tenantId')), cRef = db.collection('tenants').doc(tid).collection('convites').doc(String(ap.get('conviteId')));
    const cv = await tx.get(cRef);
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    tx.update(apRef, { status: aprovar ? 'APROVADO' : 'REPROVADO', motivo: motivo || null, analisadoPor: p.uid, analisadoEm: agora() });
    if (aprovar) {
      const at = emitirAtivacao(tx, tid, cRef.id);
      tx.update(cRef, { status: 'AGUARDANDO_ATIVACAO', tokenHash: at.hash, ativacaoExpira: at.expiraEm, linkPendente: !cv.get('email') });
      envio = { tid, conviteId: cRef.id, email: cv.get('email') || null, nome: String(cv.get('nome')), papel: String(cv.get('papel')), empresa: String(ap.get('empresaNome') || ''), link: at.link, expiraEm: at.expiraEm };
      notificar(tx, tid, String(cv.get('criadoPor')), 'APROVACAO_USUARIO', `A plataforma liberou o acesso de ${ap.get('nome')}.${cv.get('email') ? ' O acesso e a matrícula foram enviados por e-mail.' : ' Gere o link de ativação em Gerentes e vendedores.'}`, cRef.id);
    } else {
      tx.update(cRef, { status: 'REPROVADO', motivo });
      tx.delete(db.collection('tenants').doc(tid).collection('cpfs').doc(String(cv.get('cpf'))));
    }
    aP.registrar({ operacao: aprovar ? 'Usuário de empresa liberado pela plataforma' : 'Usuário de empresa reprovado pela plataforma', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: id, motivo: motivo || null });
    aT.registrar({ operacao: aprovar ? 'Plataforma liberou o usuário' : 'Plataforma reprovou o usuário', uid: p.uid, nome: 'Plataforma DATACON', papel: 'PLATAFORMA', alvo: cRef.id, motivo: motivo || null });
    aP.fechar(); aT.fechar();
  });
  if (envio) { const matricula = await reservarMatriculaConvite(envio.tid, envio.conviteId, envio.email || '').catch(() => null); if (envio.email) await emailAcesso({ ...envio, matricula }).catch(() => null); return { ok: true, matricula }; }
  return { ok: true };
});

/** Gera um novo link de ativação (o anterior deixa de valer). */
export const novoLinkAtivacao = chamada('novoLinkAtivacao', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'usuarios.cadastrar');
  const id = String(req.data?.conviteId || '');
  let dest: { email: string | null; nome: string; papel: string } = { email: null, nome: '', papel: '' };
  const res = await db.runTransaction(async (tx) => {
    const ref = c.tenantRef.collection('convites').doc(id), cv = await tx.get(ref);
    if (!cv.exists) throw erro('not-found', 'Cadastro não encontrado.');
    dest = { email: cv.get('email') || null, nome: String(cv.get('nome')), papel: String(cv.get('papel')) };
    if (c.papel !== 'ADMIN' && cv.get('criadoPor') !== c.uid) throw erro('permission-denied', 'Você só gera o link dos cadastros que fez.');
    if (cv.get('status') !== 'AGUARDANDO_ATIVACAO') throw erro('failed-precondition', 'Este cadastro não está aguardando ativação.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (cv.get('tokenHash')) tx.delete(ATIVACOES.doc(String(cv.get('tokenHash'))));
    const at = emitirAtivacao(tx, c.tid, id);
    tx.update(ref, { tokenHash: at.hash, ativacaoExpira: at.expiraEm, linkPendente: false });
    a.registrar({ operacao: 'Link de ativação gerado', uid: c.uid, nome: c.nome, papel: c.papel, alvo: id });
    a.fechar();
    return { link: at.link, expiraEm: at.expiraEm };
  });
  const matricula = await reservarMatriculaConvite(c.tid, id, dest.email || '').catch(() => null);
  return { ...res, matricula, ...(await emailAcesso({ ...dest, empresa: c.empresaNome, link: res.link, expiraEm: res.expiraEm, matricula })) };
});

/** Consulta pública do link: mostra só o primeiro nome, o perfil e a empresa, para a pessoa conferir. */
export const verAtivacao = chamada('verAtivacao', async (req) => {
  const token = String(req.data?.token || '');
  const at = token ? await ATIVACOES.doc(sha256(token)).get() : null;
  if (!at?.exists || Number(at.get('expiraEm')) < agora()) throw erro('not-found', 'Link inválido ou vencido. Peça um novo link a quem fez o seu cadastro.');
  const tid = String(at.get('tid'));
  const [cv, t] = await Promise.all([db.collection('tenants').doc(tid).collection('convites').doc(String(at.get('conviteId'))).get(), db.collection('tenants').doc(tid).get()]);
  if (!cv.exists || cv.get('status') !== 'AGUARDANDO_ATIVACAO') throw erro('not-found', 'Este link já foi usado.');
  const cpf = String(cv.get('cpf')), papel = String(cv.get('papel'));
  const login = loginPorEmail(papel) ? String(cv.get('email')) : emailDoCpf(cpf);
  let jaTemConta = false;
  try { await auth.getUserByEmail(login); jaTemConta = true; } catch { /* conta nova */ }
  return { primeiroNome: String(cv.get('nome')).split(' ')[0], papel: NOME_PAPEL[papel as PapelEmpresa], empresa: t.get('nome'), loginPorEmail: loginPorEmail(papel), jaTemConta, cpfFinal: cpf.slice(-2) };
});

/** A pessoa define a senha e a conta passa a valer. Quem já tem conta (outra empresa) entra antes e só confirma. */
export const ativarConta = chamada('ativarConta', async (req: CallableRequest) => {
  const token = String(req.data?.token || ''), senha = req.data?.senha;
  const hash = sha256(token), atRef = ATIVACOES.doc(hash), at = token ? await atRef.get() : null;
  if (!at?.exists || Number(at.get('expiraEm')) < agora()) throw erro('not-found', 'Link inválido ou vencido.');
  const tid = String(at.get('tid')), T = db.collection('tenants').doc(tid), cRef = T.collection('convites').doc(String(at.get('conviteId')));
  const cv = await cRef.get();
  if (!cv.exists || cv.get('status') !== 'AGUARDANDO_ATIVACAO' || cv.get('tokenHash') !== hash) throw erro('not-found', 'Este link já foi usado ou foi substituído por outro.');
  const papel = String(cv.get('papel')), cpf = String(cv.get('cpf')), nome = String(cv.get('nome'));
  const login = loginPorEmail(papel) ? String(cv.get('email')) : emailDoCpf(cpf);
  let uid: string;
  let existente = null;
  try { existente = await auth.getUserByEmail(login); } catch { /* conta nova */ }
  if (existente) {
    if (req.auth?.uid !== existente.uid) throw erro('failed-precondition', 'Você já tem conta no DATACON. Entre com o seu login e senha e abra este link de novo para incluir a nova empresa.');
    if ((existente.customClaims || {}).plat) throw erro('failed-precondition', 'Contas da plataforma não podem ser usuárias de empresas.');
    uid = existente.uid;
  } else {
    if (!senhaForte(senha)) throw erro('invalid-argument', 'A senha precisa ter 6 números.');
    const u = await auth.createUser({ email: login, password: String(senha), displayName: nome, emailVerified: !loginPorEmail(papel) });
    uid = u.uid;
  }
  await db.runTransaction(async (tx) => {
    const [c2, emp, m] = await Promise.all([tx.get(cRef), tx.get(REFS.EMPRESAS.doc(tid)), tx.get(T.collection('membros').doc(uid))]);
    if (c2.get('status') !== 'AGUARDANDO_ATIVACAO') throw erro('failed-precondition', 'Este link já foi usado.');
    if (m.exists) throw erro('already-exists', 'Você já é usuário desta empresa.');
    const a = await prepararAuditoria(db, tx, `tenants/${tid}`);
    tx.create(T.collection('membros').doc(uid), { nome, cpf, email: cv.get('email') || null, telefone: cv.get('telefone') || '', papel, lojas: cv.get('lojas') || [], status: 'ATIVO', criadoEm: agora(), criadoPor: cv.get('criadoPor'), conviteId: cRef.id });
    tx.update(cRef, { status: 'ATIVADO', uid, ativadoEm: agora(), tokenHash: null });
    tx.set(T.collection('cpfs').doc(cpf), { uid, conviteId: cRef.id });
    tx.set(CPFS.doc(cpf), { uid }, { merge: true });
    tx.set(db.collection('contas').doc(uid), { nome, cpf, tenants: FieldValue.arrayUnion(tid) }, { merge: true });
    tx.update(REFS.EMPRESAS.doc(tid), { qtdUsuarios: (Number(emp.get('qtdUsuarios')) || 0) + 1 });
    tx.delete(atRef);
    notificar(tx, tid, String(cv.get('criadoPor')), 'USUARIO_ATIVO', `${nome} ativou o acesso ao DATACON.`, uid);
    a.registrar({ operacao: 'Conta ativada', uid, nome, papel, loja: (cv.get('lojas') || [])[0] || null, alvo: uid });
    a.fechar();
  });
  const reservada = (await T.collection('convites').doc(cRef.id).get()).get('matricula');
  if (reservada) await vincularMatriculaReservada(tid, uid, reservada).catch(() => null);
  const matricula = await garantirMatriculaMembro(tid, uid).catch(() => null);
  return { ok: true, login: loginPorEmail(papel) ? login : null, matricula };
});

/** Altera perfil, lojas ou nome. Mantém sempre ao menos um administrador ativo. */
export const alterarUsuario = chamada('alterarUsuario', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'usuarios.alterar');
  const uid = String(req.data?.uid || ''), papel = String(req.data?.papel || '') as PapelEmpresa;
  if (!PAPEIS_EMPRESA.includes(papel)) throw erro('invalid-argument', 'Perfil inválido.');
  if (uid === c.uid && papel !== c.papel) throw erro('failed-precondition', 'Você não pode mudar o próprio perfil.');
  if (!podeCadastrarPapel(c.papel, papel, c.overrides)) throw erro('permission-denied', 'Seu perfil não define este perfil.');
  const lojas = await lojasValidas(c, req.data?.lojas, papel);
  await db.runTransaction(async (tx) => {
    const ref = c.tenantRef.collection('membros').doc(uid), m = await tx.get(ref);
    if (!m.exists) throw erro('not-found', 'Usuário não encontrado.');
    if (c.papel !== 'ADMIN' && (m.get('papel') !== 'VENDEDOR' || !(m.get('lojas') || []).some((l: string) => c.lojas.includes(l)))) throw erro('permission-denied', 'Você só altera vendedores das suas lojas.');
    if (m.get('papel') === 'ADMIN' && papel !== 'ADMIN') {
      const adm = await tx.get(c.tenantRef.collection('membros').where('papel', '==', 'ADMIN').where('status', '==', 'ATIVO'));
      if (adm.size <= 1) throw erro('failed-precondition', 'A empresa precisa ter ao menos um administrador ativo.');
    }
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const depois = { papel, lojas };
    tx.update(ref, { ...depois, atualizadoEm: agora() });
    a.registrar({ operacao: 'Perfil e lojas do usuário alterados', uid: c.uid, nome: c.nome, papel: c.papel, alvo: uid, antes: { papel: m.get('papel'), lojas: m.get('lojas') }, depois });
    a.fechar();
  });
  return { ok: true };
});

/** Bloqueio vale na hora: as regras e as funções conferem o status a cada acesso; a sessão também é encerrada. */
export const bloquearUsuario = chamada('bloquearUsuario', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'usuarios.aprovar');
  const uid = String(req.data?.uid || ''), bloquear = req.data?.bloquear === true, motivo = texto(req.data?.motivo, 300);
  if (uid === c.uid) throw erro('failed-precondition', 'Você não pode bloquear o próprio acesso.');
  if (motivo.length < 3) throw erro('invalid-argument', 'Informe o motivo.');
  await db.runTransaction(async (tx) => {
    const ref = c.tenantRef.collection('membros').doc(uid), m = await tx.get(ref);
    if (!m.exists) throw erro('not-found', 'Usuário não encontrado.');
    if (!bloquear && m.get('suspensoPlataforma')) throw erro('failed-precondition', `Este usuário foi suspenso pelo SOLUTION (${m.get('bloqueioMotivo') || 'sem motivo'}). Fale com o SOLUTION para reativar.`);
    if (bloquear && m.get('papel') === 'ADMIN') {
      const adm = await tx.get(c.tenantRef.collection('membros').where('papel', '==', 'ADMIN').where('status', '==', 'ATIVO'));
      if (adm.size <= 1) throw erro('failed-precondition', 'A empresa precisa ter ao menos um administrador ativo.');
    }
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: bloquear ? 'BLOQUEADO' : 'ATIVO', bloqueioMotivo: bloquear ? motivo : null, bloqueioEm: agora(), bloqueioPor: c.uid });
    a.registrar({ operacao: bloquear ? 'Usuário bloqueado' : 'Usuário desbloqueado', uid: c.uid, nome: c.nome, papel: c.papel, alvo: uid, motivo, antes: { status: m.get('status') }, depois: { status: bloquear ? 'BLOQUEADO' : 'ATIVO' } });
    a.fechar();
  });
  if (bloquear) await auth.revokeRefreshTokens(uid);
  return { ok: true };
});

/**
 * Nova senha para quem entra por CPF (o e-mail técnico não recebe mensagens): o administrador, ou o gerente para os
 * vendedores das lojas dele, gera um link de redefinição e entrega à pessoa. Fica registrado na auditoria.
 */
export const linkNovaSenha = chamada('linkNovaSenha', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'usuarios.cadastrar');
  const uid = String(req.data?.uid || '');
  const m = await c.tenantRef.collection('membros').doc(uid).get();
  if (!m.exists) throw erro('not-found', 'Usuário não encontrado.');
  if (c.papel !== 'ADMIN' && (m.get('papel') !== 'VENDEDOR' || !(m.get('lojas') || []).some((l: string) => c.lojas.includes(l)))) throw erro('permission-denied', 'Você só gera senha para vendedores das suas lojas.');
  if (m.get('status') !== 'ATIVO') throw erro('failed-precondition', 'Desbloqueie o usuário antes.');
  const u = await auth.getUser(uid);
  const link = await auth.generatePasswordResetLink(u.email!, { url: `${APP_URL.value()}/entrar` });
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    a.registrar({ operacao: 'Link de nova senha gerado', uid: c.uid, nome: c.nome, papel: c.papel, alvo: uid });
    a.fechar();
  });
  return { link };
});

/** Equipe das lojas do gerente (o servidor filtra pelas lojas autorizadas; o gerente não lê a coleção inteira). */
export const listarEquipeLoja = chamada('listarEquipeLoja', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'usuarios.ver');
  if (c.escopo === 'todas') throw erro('failed-precondition', 'Use a lista completa de usuários.');
  if (!c.lojas.length) return { itens: [] };
  const s = await c.tenantRef.collection('membros').where('lojas', 'array-contains-any', c.lojas.slice(0, 30)).get();
  return { itens: s.docs.map((d) => ({ id: d.id, nome: d.get('nome'), papel: d.get('papel'), lojas: d.get('lojas') || [], status: d.get('status'), telefone: d.get('telefone') || '' })) };
});

/** Empresas em que a pessoa tem acesso (para escolher depois do login). */
export const minhasEmpresas = chamada('minhasEmpresas', async (req) => {
  const uid = exigirLogin(req);
  if (req.auth!.token.plat) return { plataforma: req.auth!.token.plat, empresas: [] };
  const conta = await db.collection('contas').doc(uid).get(), tids: string[] = conta.get('tenants') || [];
  const empresas = [];
  for (const tid of tids.slice(0, 30)) {
    const [t, m] = await Promise.all([db.collection('tenants').doc(tid).get(), db.collection('tenants').doc(tid).collection('membros').doc(uid).get()]);
    if (!t.exists || !m.exists) continue;
    empresas.push({ tenantId: tid, nome: t.get('nome'), codigo: t.get('codigo') || null, situacao: t.get('situacao'), papel: m.get('papel'), papelNome: NOME_PAPEL[m.get('papel') as PapelEmpresa], status: m.get('status'),
      bloqueio: t.get('situacao') !== 'ATIVA' ? (t.get('bloqueio')?.codigo || 'BLQ-E109') : m.get('status') === 'BLOQUEADO' ? (m.get('bloqueioCodigo') || 'BLQ-U105') : null });
  }
  return { empresas, ativa: req.auth!.token.tid || null };
});

/** Grava na identidade a empresa ativa (a marca que as regras e as funções usam). */
/**
 * Credencial da tela de entrada: as lojas em que a pessoa pode trabalhar, em todas as empresas ativas dela.
 * Administrador e financeiro (escopo "todas") veem todas as lojas ativas; os demais, só as autorizadas no cadastro.
 */
export const minhasLojas = chamada('minhasLojas', async (req) => {
  const uid = exigirLogin(req); exigirCodigoSeAtivo(req);
  // Admin Master: só a empresa de teste dele (o caixa de teste abre nela)
  const tids: string[] = req.auth!.token.plat ? (req.auth!.token.tid === tidDemo(uid) ? [tidDemo(uid)] : []) : (await db.collection('contas').doc(uid).get()).get('tenants') || [];
  const lojas: { tenantId: string; empresa: string; lojaId: string; nome: string; codigo: string; todas: boolean }[] = [];
  for (const tid of tids.slice(0, 10)) {
    const T = db.collection('tenants').doc(tid);
    const [t, m] = await Promise.all([T.get(), T.collection('membros').doc(uid).get()]);
    if (!t.exists || !m.exists || t.get('situacao') !== 'ATIVA' || m.get('status') !== 'ATIVO') continue;
    const todas = ESCOPO[m.get('papel') as PapelEmpresa] === 'todas';
    const docs = todas ? (await T.collection('lojas').where('situacao', '==', 'ATIVA').get()).docs
      : (await Promise.all(((m.get('lojas') || []) as string[]).slice(0, 30).map((id) => T.collection('lojas').doc(id).get()))).filter((d) => d.exists && d.get('situacao') === 'ATIVA');
    for (const d of docs) lojas.push({ tenantId: tid, empresa: t.get('nome'), lojaId: d.id, nome: d.get('nome'), codigo: d.get('codigo') || '', todas });
  }
  lojas.sort((a, b) => a.empresa.localeCompare(b.empresa) || a.codigo.localeCompare(b.codigo));
  return { lojas, ativa: req.auth!.token.tid || null };
});

export const selecionarEmpresa = chamada('selecionarEmpresa', async (req) => {
  const uid = exigirLogin(req); exigirCodigoSeAtivo(req);
  const tid = String(req.data?.tenantId || '');
  if (req.auth!.token.plat) { if (tid === tidDemo(uid) && req.auth!.token.tid === tid) return { ok: true }; throw erro('permission-denied', 'Contas da plataforma não acessam empresas.'); }
  const T = db.collection('tenants').doc(tid);
  const [t, m] = await Promise.all([T.get(), T.collection('membros').doc(uid).get()]);
  if (!t.exists || !m.exists) throw erro('permission-denied', 'Você não tem acesso a esta empresa.');
  // empresa suspensa ou pessoa bloqueada: entra só para ver a tela de bloqueio (com o código); dados continuam fechados
  const bloqueado = t.get('situacao') !== 'ATIVA' || m.get('status') === 'BLOQUEADO';
  if (!['ATIVO', 'BLOQUEADO'].includes(m.get('status'))) throw erro('permission-denied', 'Seu acesso a esta empresa ainda não foi liberado.');
  if (t.get('situacao') !== 'ATIVA' && t.get('situacao') !== 'SUSPENSA') throw erro('permission-denied', 'O ambiente desta empresa está encerrado.');
  const cl = (await auth.getUser(uid)).customClaims || {};
  await auth.setCustomUserClaims(uid, { ...(cl.exige2fa ? { exige2fa: true, mfa: cl.mfa, mfas: cl.mfas || [] } : {}), tid });
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${tid}`);
    a.registrar({ operacao: bloqueado ? 'Acesso com bloqueio (tela de bloqueio)' : 'Acesso à empresa', uid, nome: m.get('nome'), papel: m.get('papel'), alvo: uid });
    a.fechar();
  });
  return { ok: true };
});

/**
 * Equipe técnica (Admin Master), pelo chamado técnico: gera um link de ativação novo para um cadastro que ainda não foi
 * ativado e manda só para o e-mail do cadastro (o link nunca volta para a plataforma). O link anterior deixa de valer.
 */
export async function reenviarAtivacaoPlataforma(tid: string, conviteId: string, quem: { uid: string; nome: string }, motivo: string) {
  let dest: { email: string | null; nome: string; papel: string } = { email: null, nome: '', papel: '' }, empresa = '';
  const res = await db.runTransaction(async (tx) => {
    const T = db.collection('tenants').doc(tid), ref = T.collection('convites').doc(conviteId), [cv, t] = await Promise.all([tx.get(ref), tx.get(T)]);
    if (!cv.exists) throw erro('not-found', 'Cadastro não encontrado.');
    if (cv.get('status') !== 'AGUARDANDO_ATIVACAO') throw erro('failed-precondition', 'Este cadastro não está aguardando ativação.');
    dest = { email: cv.get('email') || null, nome: String(cv.get('nome')), papel: String(cv.get('papel')) }; empresa = String(t.get('nome') || '');
    if (!dest.email) throw erro('failed-precondition', 'O cadastro não tem e-mail. O administrador da empresa gera o link na tela de usuários.');
    const a = await prepararAuditoria(db, tx, `tenants/${tid}`);
    if (cv.get('tokenHash')) tx.delete(ATIVACOES.doc(String(cv.get('tokenHash'))));
    const at = emitirAtivacao(tx, tid, conviteId);
    tx.update(ref, { tokenHash: at.hash, ativacaoExpira: at.expiraEm, linkPendente: false });
    a.registrar({ operacao: 'Equipe técnica reenviou o link de cadastro', uid: quem.uid, nome: `${quem.nome} (equipe técnica DATACON)`, papel: 'PLATAFORMA', alvo: dest.nome, motivo });
    a.fechar();
    return { link: at.link, expiraEm: at.expiraEm };
  });
  const matricula = await reservarMatriculaConvite(tid, conviteId, dest.email || '').catch(() => null);
  const r = await emailAcesso({ ...dest, empresa, link: res.link, expiraEm: res.expiraEm, matricula });
  return { emailEnviado: r.emailEnviado, emailErro: r.emailErro || null, email: String(dest.email).replace(/^(.).*(@.*)$/, '$1***$2'), nome: dest.nome, expiraEm: res.expiraEm };
}
