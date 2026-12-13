import { createHash } from 'crypto';
import { RAMOS, ramoDe } from './lib/ramos';
import { garantirMatriculaMembro } from './matriculas';
import { garantirIdEmpresa } from './idEmpresa';
import { normMatricula } from './matriculas';
import { publicarPlanosSite } from './masterExtra';
/**
 * PARTE 1 — Administração SaaS. O proprietário só lida com dados administrativos mínimos:
 * identificação da empresa, situação cadastral, assinatura e situação de acesso (item 2).
 */
import { enviarModelo, enviarEmail, links, emailLigado } from './email';
import { validarContratacao, senhaTemporaria, ComoAcesso } from './lib/contratacao';
import { FieldValue } from 'firebase-admin/firestore';
import { db, auth, erro, exigirLogin, exigirPlataforma, agora } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { cnpjValido, cpfValido, emailValido, soDigitos, texto, codigo, codigoEmpresa, UFS, emailDoCpf } from './lib/valida';

const P = db.collection('plataforma');
const EMPRESAS = P.doc('registro').collection('empresas');
const SOLIC = P.doc('registro').collection('solicitacoes');
const CNPJS = P.doc('registro').collection('cnpjs');
const PLANOS = P.doc('registro').collection('planos');
const EQUIPE = P.doc('equipe').collection('usuarios');
const CONFIG = P.doc('config');
const CONTADORES = P.doc('contadores');

/** 1. Empresa solicita acesso (item 5). Quem solicita já criou a conta de e-mail e vira o administrador da empresa. */
export const solicitarCadastroEmpresa = chamada('solicitarCadastroEmpresa', async (req) => {
  const uid = exigirLogin(req);
  if (req.auth!.token.plat) throw erro('permission-denied', 'Contas da plataforma não solicitam cadastro de empresa.');
  if (!req.auth!.token.email_verified) throw erro('failed-precondition', 'Confirme o seu e-mail antes de enviar a solicitação (enviamos um link para a sua caixa de entrada).');
  const d = req.data || {};
  const s = {
    razaoSocial: texto(d.razaoSocial, 150), nomeFantasia: texto(d.nomeFantasia, 100), cnpj: soDigitos(d.cnpj),
    cidade: texto(d.cidade, 80), uf: texto(d.uf, 2).toUpperCase(), qtdLojas: Math.max(1, Math.min(999, Number(d.qtdLojas) || 1)),
    planoDesejado: texto(d.planoDesejado, 40), ramo: ramoDe(d.ramo),
    responsavel: { nome: texto(d.responsavelNome, 120), cpf: soDigitos(d.responsavelCpf), telefone: soDigitos(d.responsavelTelefone), email: String(req.auth!.token.email || '').toLowerCase() },
  };
  if (s.razaoSocial.length < 3) throw erro('invalid-argument', 'Informe a razão social.');
  if (!cnpjValido(s.cnpj)) throw erro('invalid-argument', 'CNPJ inválido.');
  if (!s.cidade || !UFS.includes(s.uf)) throw erro('invalid-argument', 'Informe a cidade e a UF.');
  if (s.responsavel.nome.split(' ').length < 2) throw erro('invalid-argument', 'Informe o nome completo do responsável.');
  if (!cpfValido(s.responsavel.cpf)) throw erro('invalid-argument', 'CPF do responsável inválido.');
  if (s.responsavel.telefone.length < 10) throw erro('invalid-argument', 'Informe o telefone do responsável com DDD.');
  if (d.aceiteTermos !== true) throw erro('invalid-argument', 'É preciso aceitar os termos de uso e a política de privacidade.');
  const pend = await SOLIC.where('solicitanteUid', '==', uid).where('status', '==', 'PENDENTE').limit(1).get();
  if (!pend.empty) throw erro('already-exists', 'Você já tem uma solicitação em análise.');
  const ref = SOLIC.doc();
  await db.runTransaction(async (tx) => {
    const cn = await tx.get(CNPJS.doc(s.cnpj));
    if (cn.exists) throw erro('already-exists', 'Este CNPJ já possui ambiente no DATACON ou solicitação em análise.');
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.create(CNPJS.doc(s.cnpj), { situacao: 'SOLICITADO', solicitacaoId: ref.id, em: agora() });
    tx.create(ref, { ...s, status: 'PENDENTE', solicitanteUid: uid, criadoEm: agora(), aceiteTermosEm: agora() });
    tx.set(db.collection('contas').doc(uid), { email: s.responsavel.email, nome: s.responsavel.nome }, { merge: true });
    a.registrar({ operacao: 'Solicitação de cadastro de empresa', uid, nome: s.responsavel.nome, alvo: ref.id, depois: { razaoSocial: s.razaoSocial, cnpj: s.cnpj, ramo: RAMOS[s.ramo].nome } });
    a.fechar();
  });
  const empresa = s.nomeFantasia || s.razaoSocial;
  // aprovação automática (padrão): a empresa já recebe o ambiente, a matrícula e as boas-vindas por e-mail
  if ((await CONFIG.get()).get('aprovarEmpresasAuto') !== false) {
    const r = await aprovarSolicitacao(ref.id, { uid: 'SISTEMA', nome: 'Aprovação automática', papel: 'PLATAFORMA' }).catch(() => null);
    if (r) return { id: ref.id, aprovada: true, tid: r.tid, matricula: r.matricula };
  }
  // e-mails automáticos: confirmação para a empresa e aviso para o proprietário aprovar
  await enviarModelo('recebido', { nome: s.responsavel.nome, empresa, email: s.responsavel.email }, 'solicitacao:' + ref.id);
  const donos = await db.collection('plataforma').doc('equipe').collection('usuarios').where('papel', '==', 'OWNER').get().catch(() => null);
  for (const d of donos?.docs || []) if (d.get('email') && d.get('teste') !== true && d.get('ativo') !== false)
    await enviarEmail(d.get('email'), `Nova empresa para aprovar: ${empresa}`, `Olá!\n\nA empresa ${empresa} (CNPJ ${s.cnpj}) pediu cadastro no DATACON.\nRamo: ${RAMOS[s.ramo].nome}\nResponsável: ${s.responsavel.nome} · ${s.responsavel.email}\n\nAnalise em Solicitações de empresas:\n${links().sistema}plataforma\n\nEquipe DATACON`, 'aviso-dono:' + ref.id);
  return { id: ref.id };
});

/**
 * 1b. Contratação pelo site de vendas, SEM login: CNPJ, nome da empresa, telefone e e-mail.
 * Não cria conta nem pede senha agora: depois da aprovação, o acesso vai só para o e-mail informado.
 */
export const solicitarContratacao = chamada('solicitarContratacao', async (req) => {
  const ok = validarContratacao(req.data);
  if (!ok.ok) throw erro('invalid-argument', ok.msg);
  const v = ok.v;
  await limiteIpContratacao(req);
  // e-mail da equipe da plataforma não vira administrador de empresa
  const u = await auth.getUserByEmail(v.email).catch(() => null);
  if (u && (u.customClaims || {}).plat) throw erro('failed-precondition', 'Use outro e-mail para a empresa (este e-mail é de uma conta da equipe DATACON).');
  const pend = await SOLIC.where('responsavel.email', '==', v.email).where('status', '==', 'PENDENTE').limit(1).get();
  if (!pend.empty) throw erro('already-exists', 'Já existe um pedido em análise com este e-mail. Você recebe a resposta por e-mail.');
  const ref = SOLIC.doc();
  await db.runTransaction(async (tx) => {
    const cn = await tx.get(CNPJS.doc(v.cnpj));
    if (cn.exists) throw erro('already-exists', 'Este CNPJ já tem ambiente no DATACON ou um pedido em análise. Se precisar de ajuda, fale com o suporte.');
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.create(CNPJS.doc(v.cnpj), { situacao: 'SOLICITADO', solicitacaoId: ref.id, em: agora() });
    tx.create(ref, {
      razaoSocial: v.empresa, nomeFantasia: '', cnpj: v.cnpj, cidade: '', uf: '', qtdLojas: 1, planoDesejado: v.plano, ramo: v.ramo,
      responsavel: { nome: '', cpf: '', telefone: v.telefone, email: v.email },
      status: 'PENDENTE', origem: 'SITE', solicitanteUid: null, criadoEm: agora(), aceiteTermosEm: agora(),
    });
    a.registrar({ operacao: 'Pedido de contratação pelo site', uid: 'SITE', nome: v.empresa, alvo: ref.id, depois: { empresa: v.empresa, cnpj: v.cnpj, ramo: RAMOS[v.ramo].nome } });
    a.fechar();
  });
  if ((await CONFIG.get()).get('aprovarEmpresasAuto') !== false) {
    const r = await aprovarSolicitacao(ref.id, { uid: 'SISTEMA', nome: 'Aprovação automática', papel: 'PLATAFORMA' }).catch(() => null);
    if (r) return { id: ref.id, aprovada: true, emailEnviado: r.emailEnviado, acesso: r.acesso || null };
    // aprovou, mas algo falhou depois (ex.: o e-mail): o Admin Master reenvia o acesso pela tela da empresa
    if ((await ref.get().catch(() => null))?.get('status') === 'APROVADA') return { id: ref.id, aprovada: true, emailEnviado: false, acesso: null };
  }
  await enviarModelo('recebido', { empresa: v.empresa, email: v.email, acesso: 'SITE' }, 'solicitacao:' + ref.id);
  const donos = await EQUIPE.where('papel', '==', 'OWNER').get().catch(() => null);
  for (const d of donos?.docs || []) if (d.get('email') && d.get('teste') !== true && d.get('ativo') !== false)
    await enviarEmail(d.get('email'), `Nova empresa para aprovar: ${v.empresa}`, `Olá!\n\nA empresa ${v.empresa} (CNPJ ${v.cnpj}) pediu o DATACON pelo site.\nRamo: ${RAMOS[v.ramo].nome}${v.plano ? `\nPlano: ${v.plano}` : ''}\nContato: ${v.email}\n\nAnalise em Solicitações de empresas:\n${links().sistema}plataforma\n\nEquipe DATACON`, 'aviso-dono:' + ref.id);
  return { id: ref.id, aprovada: false };
});

/** Até 5 pedidos por hora a partir da mesma conexão (o formulário é público). Só o resumo do IP fica gravado. */
async function limiteIpContratacao(req: any, max = 5) {
  const ip = String(req.rawRequest?.ip || req.rawRequest?.headers?.['cf-connecting-ip'] || '').trim();
  if (!ip) return;
  const hora = new Date(agora()).toISOString().slice(0, 13).replace(/\D/g, '');
  const ref = db.collection('contratacaoIp').doc(createHash('sha256').update('ip:' + ip).digest('hex').slice(0, 32) + '_' + hora);
  const n = Number((await ref.get()).get('n')) || 0;
  if (n >= max) throw erro('resource-exhausted', 'Muitos pedidos a partir desta conexão. Tente de novo daqui a uma hora.');
  await ref.set({ n: n + 1, em: agora(), expiraEm: agora() + 2 * 36e5 }, { merge: true });
}

/** Conta de login de quem contratou pelo site: usa a que já existe com o e-mail ou cria uma (sem senha conhecida). */
async function contaDoSite(email: string, nome: string): Promise<{ uid: string; temEmpresa: boolean; nova: boolean }> {
  let u = await auth.getUserByEmail(email).catch((e: any) => { if (e?.code === 'auth/user-not-found') return null; throw e; });
  if (u && (u.customClaims || {}).plat) throw erro('failed-precondition', 'Este e-mail é de uma conta da equipe DATACON. Reprove o pedido e peça outro e-mail ao cliente.');
  if (!u) { u = await auth.createUser({ email, password: senhaTemporaria(16), emailVerified: true, displayName: nome.slice(0, 100) }); return { uid: u.uid, temEmpresa: false, nova: true }; }
  const ct = await db.collection('contas').doc(u.uid).get();
  const temEmpresa = ((ct.get('tenants') as string[]) || []).length > 0;
  return { uid: u.uid, temEmpresa, nova: false };
}

/**
 * Manda o acesso de quem contratou pelo site. A senha provisória vai SÓ para o e-mail cadastrado:
 * nunca volta para a plataforma, não fica gravada e não vai para o registro de e-mails.
 * Sem o envio de e-mail (Brevo) ligado, o próprio Firebase manda o link para o cliente criar a senha.
 */
async function enviarAcessoSite(r: { tid: string; adminUid: string; email: string; empresa: string; matricula: string; temEmpresa: boolean; nova: boolean }): Promise<{ ok: boolean; acesso: ComoAcesso; erro: string | null }> {
  const membro = db.collection('tenants').doc(r.tid).collection('membros').doc(r.adminUid);
  if (r.temEmpresa) {
    const em = await enviarModelo('aprovada', { empresa: r.empresa, email: r.email, matricula: r.matricula, acesso: 'SENHA_ATUAL' }, 'aprovacao:' + r.tid);
    return { ok: em.ok, acesso: 'SENHA_ATUAL', erro: em.ok ? null : em.erro || null };
  }
  let erroEnvio: string | null = null;
  if (emailLigado()) {
    const senha = senhaTemporaria();
    await auth.updateUser(r.adminUid, { password: senha, emailVerified: true });
    if (!r.nova) await auth.revokeRefreshTokens(r.adminUid).catch(() => null);
    const em = await enviarModelo('aprovada', { empresa: r.empresa, email: r.email, matricula: r.matricula, acesso: 'PROVISORIA', senhaProvisoria: senha }, 'aprovacao:' + r.tid);
    if (em.ok) { await membro.update({ trocarSenha: true }); return { ok: true, acesso: 'PROVISORIA', erro: null }; }
    erroEnvio = em.erro || 'falha no envio';
  }
  // sem Brevo (ou o envio falhou): link do próprio Firebase para o cliente criar a senha
  const link = await enviarLinkSenha(r.email);
  if (link.ok) {
    if (emailLigado()) await enviarModelo('aprovada', { empresa: r.empresa, email: r.email, matricula: r.matricula, acesso: 'ENVIADO' }, 'aprovacao-link:' + r.tid);
    return { ok: true, acesso: 'LINK_SENHA', erro: erroEnvio };
  }
  return { ok: false, acesso: 'NAO_ENVIADO', erro: erroEnvio || link.erro };
}

/** E-mail do Firebase (não depende do Brevo) com o link para criar a senha. */
async function enviarLinkSenha(email: string): Promise<{ ok: boolean; erro: string | null }> {
  const a = auth as any;
  if (typeof a.enviarLinkSenha !== 'function') return { ok: false, erro: 'Envio do link de senha indisponível neste servidor.' };
  try { await a.enviarLinkSenha(email, links().sistema + 'entrar'); return { ok: true, erro: null }; }
  catch (e: any) { return { ok: false, erro: String(e?.message || e).slice(0, 200) }; }
}

/** 3-5. Proprietário aprova: o sistema cria o ambiente independente da empresa (TENANT-0001...). */
export const aprovarEmpresa = chamada('aprovarEmpresa', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const id = String(req.data?.solicitacaoId || '');
  if (!id) throw erro('invalid-argument', 'Solicitação não informada.');
  return aprovarSolicitacao(id, { uid: p.uid, nome: p.nome, papel: 'OWNER' });
});

/** Cria o ambiente da empresa a partir da solicitação (aprovação manual ou automática), gera a matrícula do administrador e manda as boas-vindas. */
async function aprovarSolicitacao(id: string, p: { uid: string; nome: string; papel: string }) {
  // pedido feito pelo site (sem conta): prepara o login do administrador antes de criar o ambiente
  const s0 = await SOLIC.doc(id).get();
  if (!s0.exists) throw erro('not-found', 'Solicitação não encontrada.');
  if (s0.get('status') !== 'PENDENTE') throw erro('failed-precondition', 'Esta solicitação já foi analisada.');
  const site = s0.get('solicitanteUid') ? null : await contaDoSite(String(s0.get('responsavel')?.email || ''), String(s0.get('nomeFantasia') || s0.get('razaoSocial') || ''));
  const r = await db.runTransaction(async (tx) => {
    const sRef = SOLIC.doc(id), cnt = CONTADORES;
    const [s, c] = await Promise.all([tx.get(sRef), tx.get(cnt)]);
    if (!s.exists) throw erro('not-found', 'Solicitação não encontrada.');
    if (s.get('status') !== 'PENDENTE') throw erro('failed-precondition', 'Esta solicitação já foi analisada.');
    const n = (Number(c.get('tenant')) || 0) + 1, tid = codigo('TENANT', n, 4);
    const aP = await prepararAuditoria(db, tx, 'plataforma');
    const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    const sol = s.data()!, adminUid = site ? site.uid : String(sol.solicitanteUid), resp = sol.responsavel;
    const nome = sol.nomeFantasia || sol.razaoSocial, T = db.collection('tenants').doc(tid);
    tx.set(cnt, { tenant: n }, { merge: true });
    tx.create(T, {
      nome, codigo: codigoEmpresa(tid), situacao: 'ATIVA', criadoEm: agora(), permissoes: {},
      config: { vendedorExigeAprovacaoAdmin: true, descontoMaxVendedorPct: 0, parcelasMax: 12, validadeOrcamentoDias: 7, reservaMinutos: 60, ramo: ramoDe(sol.ramo), taxaServicoPct: ramoDe(sol.ramo) === 'RESTAURANTE' ? 10 : 0 },
    });
    // pelo site: o nome e o CPF do administrador vêm no primeiro acesso (primeiroAcesso: true)
    tx.create(T.collection('membros').doc(adminUid), { nome: resp.nome || 'Administrador', cpf: resp.cpf || null, email: resp.email, papel: 'ADMIN', lojas: [], status: 'ATIVO', criadoEm: agora(), origem: site ? 'SITE' : 'CADASTRO_EMPRESA', ...(site ? { primeiroAcesso: true, telefone: resp.telefone || null } : {}) });
    if (resp.cpf) tx.create(T.collection('cpfs').doc(resp.cpf), { uid: adminUid });
    tx.create(EMPRESAS.doc(tid), {
      tenantId: tid, codigo: codigoEmpresa(tid), razaoSocial: sol.razaoSocial, nomeFantasia: sol.nomeFantasia, cnpj: sol.cnpj, cidade: sol.cidade, uf: sol.uf,
      situacao: 'ATIVA', plano: sol.planoDesejado || null, assinatura: { situacao: 'SEM_PLANO' }, limiteLojas: null, limiteUsuarios: null,
      qtdLojas: 0, qtdUsuarios: 1, adminUid, responsavelNome: resp.nome || null, responsavelEmail: resp.email, responsavelTelefone: resp.telefone || null, criadoEm: agora(), solicitacaoId: id,
    });
    tx.set(CNPJS.doc(sol.cnpj), { situacao: 'ATIVO', tenantId: tid }, { merge: true });
    tx.update(sRef, { status: 'APROVADA', analisadoPor: p.uid, analisadoEm: agora(), tenantId: tid, ...(site ? { adminUid } : {}) });
    tx.set(db.collection('contas').doc(adminUid), { tenants: FieldValue.arrayUnion(tid), ...(site ? { email: resp.email } : {}) }, { merge: true });
    aP.registrar({ operacao: p.uid === 'SISTEMA' ? 'Empresa aprovada automaticamente e ambiente criado' : 'Empresa aprovada e ambiente criado', uid: p.uid, nome: p.nome, papel: p.papel, alvo: tid, depois: { solicitacaoId: id, razaoSocial: sol.razaoSocial } });
    aT.registrar({ operacao: 'Ambiente da empresa criado', uid: p.uid, nome: 'Plataforma DATACON', papel: 'PLATAFORMA', alvo: tid, depois: { administrador: resp.nome || resp.email } });
    notificar(tx, tid, adminUid, 'APROVACAO_CADASTRO', `Cadastro aprovado. A empresa ${nome} (código ${codigoEmpresa(tid)}) está pronto: configure a empresa e cadastre as lojas.`);
    aP.fechar(); aT.fechar();
    return { tid, resp, nome, adminUid };
  });
  // matrícula do administrador já na aprovação; boas-vindas com a matrícula por e-mail (se o Brevo estiver configurado)
  const matricula = await garantirMatriculaMembro(r.tid, r.adminUid).catch(() => '');
  await garantirIdEmpresa(r.tid).catch(() => null);
  if (site) {
    const ac = await enviarAcessoSite({ tid: r.tid, adminUid: r.adminUid, email: String(r.resp?.email || ''), empresa: r.nome, matricula, temEmpresa: site.temEmpresa, nova: site.nova });
    // a resposta diz só COMO o acesso chegou (nunca a senha)
    return { tid: r.tid, matricula, emailEnviado: ac.ok, acesso: ac.acesso, emailErro: ac.erro };
  }
  const em = await enviarModelo('aprovada', { nome: r.resp?.nome, empresa: r.nome, email: r.resp?.email, matricula }, 'aprovacao:' + r.tid);
  return { tid: r.tid, matricula, emailEnviado: em.ok, acesso: null as ComoAcesso | null, emailErro: em.ok ? null : em.erro || null };
}


/** Admin Master reenvia o acesso de quem contratou pelo site e ainda não fez o primeiro acesso (gera senha provisória nova). */
export const reenviarAcessoSite = chamada('reenviarAcessoSite', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const id = String(req.data?.solicitacaoId || '');
  const s = await SOLIC.doc(id).get();
  if (!s.exists || s.get('origem') !== 'SITE' || s.get('status') !== 'APROVADA') throw erro('failed-precondition', 'Só para pedidos do site já aprovados.');
  const tid = String(s.get('tenantId')), adminUid = String(s.get('adminUid') || '');
  const [m, ct] = await Promise.all([db.collection('tenants').doc(tid).collection('membros').doc(adminUid).get(), db.collection('contas').doc(adminUid).get()]);
  if (!m.exists) throw erro('not-found', 'Administrador da empresa não encontrado.');
  if (m.get('primeiroAcesso') !== true) throw erro('failed-precondition', 'O cliente já fez o primeiro acesso. Se esqueceu a senha, ele toca em "Esqueci a senha" na tela de entrada.');
  const outras = ((ct.get('tenants') as string[]) || []).filter((t) => t !== tid).length > 0;
  const matricula = await garantirMatriculaMembro(tid, adminUid).catch(() => '');
  const ac = await enviarAcessoSite({ tid, adminUid, email: String(s.get('responsavel')?.email || ''), empresa: String(s.get('razaoSocial') || ''), matricula, temEmpresa: outras, nova: false });
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, 'plataforma');
    a.registrar({ operacao: 'Acesso do administrador reenviado', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: tid, depois: { como: ac.acesso } });
    a.fechar();
  });
  return { emailEnviado: ac.ok, acesso: ac.acesso, emailErro: ac.erro };
});

export const reprovarEmpresa = chamada('reprovarEmpresa', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const id = String(req.data?.solicitacaoId || ''), motivo = texto(req.data?.motivo, 500);
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo da reprovação.');
  await db.runTransaction(async (tx) => {
    const sRef = SOLIC.doc(id), s = await tx.get(sRef);
    if (!s.exists) throw erro('not-found', 'Solicitação não encontrada.');
    if (s.get('status') !== 'PENDENTE') throw erro('failed-precondition', 'Esta solicitação já foi analisada.');
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.update(sRef, { status: 'REPROVADA', motivo, analisadoPor: p.uid, analisadoEm: agora() });
    tx.delete(CNPJS.doc(String(s.get('cnpj'))));
    a.registrar({ operacao: 'Solicitação de empresa reprovada', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: id, motivo });
    a.fechar();
    return { resp: s.get('responsavel'), empresa: s.get('nomeFantasia') || s.get('razaoSocial') };
  }).then(async (x) => { await enviarModelo('reprovada', { nome: x.resp?.nome, empresa: x.empresa, email: x.resp?.email, motivo }, 'reprovacao:' + id); });
  return { ok: true };
});

/** Ativa ou suspende o ambiente conforme regras contratuais. A suspensão vale na hora (as regras conferem a situação). */
export const alterarSituacaoEmpresa = chamada('alterarSituacaoEmpresa', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const tid = String(req.data?.tenantId || ''), situacao = String(req.data?.situacao || ''), motivo = texto(req.data?.motivo, 500);
  if (!['ATIVA', 'SUSPENSA'].includes(situacao)) throw erro('invalid-argument', 'Situação inválida.');
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo.');
  await db.runTransaction(async (tx) => {
    const e = await tx.get(EMPRESAS.doc(tid));
    if (!e.exists) throw erro('not-found', 'Empresa não encontrada.');
    if (e.get('situacao') === situacao) throw erro('failed-precondition', `A empresa já está ${situacao === 'ATIVA' ? 'ativa' : 'suspensa'}.`);
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    tx.update(EMPRESAS.doc(tid), { situacao, situacaoMotivo: motivo, situacaoEm: agora() });
    tx.update(db.collection('tenants').doc(tid), { situacao });
    const op = situacao === 'ATIVA' ? 'Ambiente da empresa reativado' : 'Ambiente da empresa suspenso';
    aP.registrar({ operacao: op, uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: tid, motivo, antes: { situacao: e.get('situacao') }, depois: { situacao } });
    aT.registrar({ operacao: op, uid: p.uid, nome: 'Plataforma DATACON', papel: 'PLATAFORMA', alvo: tid, motivo });
    notificar(tx, tid, 'ADMIN', 'SITUACAO_EMPRESA', `${op} pela plataforma. Motivo: ${motivo}`);
    aP.fechar(); aT.fechar();
  });
  return { ok: true };
});

/** Planos e assinaturas do DATACON (item 2, "caso sejam comercializados"). Cobrança automática depende de provedor externo. */
export const salvarPlano = chamada('salvarPlano', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const d = req.data || {};
  const plano = {
    nome: texto(d.nome, 60), valorMensal: Math.max(0, Math.round(Number(d.valorMensal) * 100) / 100 || 0),
    limiteLojas: d.limiteLojas ? Math.max(1, Math.floor(Number(d.limiteLojas))) : null,
    limiteUsuarios: d.limiteUsuarios ? Math.max(1, Math.floor(Number(d.limiteUsuarios))) : null,
    descricao: texto(d.descricao, 300), ativo: d.ativo !== false, atualizadoEm: agora(),
    valorAnual: Math.max(0, Math.round(Number(d.valorAnual) * 100) / 100 || 0), ordem: Math.floor(Number(d.ordem) || 0), destaque: d.destaque === true, noSite: d.noSite !== false, selo: texto(d.selo, 30),
    recursos: (Array.isArray(d.recursos) ? d.recursos : String(d.recursos || '').split('\n')).map((x: any) => texto(x, 90)).filter(Boolean).slice(0, 14),
  };
  if (plano.nome.length < 2) throw erro('invalid-argument', 'Informe o nome do plano.');
  const ref = d.id ? PLANOS.doc(String(d.id)) : PLANOS.doc();
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(ref), a = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(ref, plano, { merge: true });
    a.registrar({ operacao: ant.exists ? 'Plano alterado' : 'Plano criado', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: ref.id, antes: ant.data() || null, depois: plano });
    a.fechar();
  });
  await publicarPlanosSite().catch(() => null);
  return { id: ref.id };
});

export const definirAssinatura = chamada('definirAssinatura', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const d = req.data || {}, tid = String(d.tenantId || '');
  const situacao = String(d.situacao || '');
  if (!['EM_DIA', 'PENDENTE', 'ATRASADA', 'CANCELADA', 'CORTESIA'].includes(situacao)) throw erro('invalid-argument', 'Situação da assinatura inválida.');
  await db.runTransaction(async (tx) => {
    const [e, pl] = await Promise.all([tx.get(EMPRESAS.doc(tid)), d.planoId ? tx.get(PLANOS.doc(String(d.planoId))) : Promise.resolve(null)]);
    if (!e.exists) throw erro('not-found', 'Empresa não encontrada.');
    if (d.planoId && !pl?.exists) throw erro('not-found', 'Plano não encontrado.');
    const a = await prepararAuditoria(db, tx, 'plataforma');
    const assinatura = { situacao, planoId: d.planoId || null, valor: Math.max(0, Number(d.valor) || Number(pl?.get('valorMensal')) || 0), diaVencimento: Math.min(28, Math.max(1, Number(d.diaVencimento) || 10)), atualizadaEm: agora() };
    tx.update(EMPRESAS.doc(tid), { assinatura, plano: pl?.get('nome') || e.get('plano') || null, limiteLojas: pl?.get('limiteLojas') ?? null, limiteUsuarios: pl?.get('limiteUsuarios') ?? null });
    a.registrar({ operacao: 'Assinatura alterada', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: tid, antes: e.get('assinatura') || null, depois: assinatura });
    a.fechar();
  });
  return { ok: true };
});

/** Equipe de suporte da plataforma. A senha é definida pela própria pessoa pelo link enviado. */
export const salvarMembroPlataforma = chamada('salvarMembroPlataforma', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const d = req.data || {}, email = String(d.email || '').trim().toLowerCase(), nome = texto(d.nome, 120);
  if (d.uid) {
    const uid = String(d.uid), ativo = d.ativo === true;
    if (uid === p.uid) throw erro('failed-precondition', 'Você não pode desativar o próprio acesso.');
    await db.runTransaction(async (tx) => {
      const u = await tx.get(EQUIPE.doc(uid));
      if (!u.exists || u.get('papel') === 'OWNER') throw erro('failed-precondition', 'Só a equipe de suporte pode ser alterada aqui.');
      const a = await prepararAuditoria(db, tx, 'plataforma');
      tx.update(EQUIPE.doc(uid), { ativo });
      a.registrar({ operacao: ativo ? 'Acesso de suporte reativado' : 'Acesso de suporte desativado', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: uid });
      a.fechar();
    });
    if (!ativo) await auth.revokeRefreshTokens(uid);
    return { ok: true };
  }
  if (!emailValido(email) || nome.length < 3) throw erro('invalid-argument', 'Informe nome e e-mail válidos.');
  let user;
  try { user = await auth.getUserByEmail(email); } catch { user = await auth.createUser({ email, displayName: nome, emailVerified: false }); }
  const cl = user.customClaims || {};
  if (cl.tid) throw erro('failed-precondition', 'Este e-mail já é usado por um usuário de empresa. Use outro e-mail para a equipe da plataforma.');
  await auth.setCustomUserClaims(user.uid, { ...(cl.exige2fa ? { exige2fa: true, mfa: cl.mfa, mfas: cl.mfas || [] } : {}), plat: 'SUPORTE' });
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(EQUIPE.doc(user!.uid), { nome, email, papel: 'SUPORTE', ativo: true, criadoEm: agora(), criadoPor: p.uid });
    a.registrar({ operacao: 'Membro de suporte cadastrado', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: user!.uid, depois: { nome, email } });
    a.fechar();
  });
  const link = await auth.generatePasswordResetLink(email);
  return { uid: user.uid, link };
});

/** Bloqueio de acesso à plataforma por CPF ou e-mail, sem expor dados de empresa (item 2). */
const CAT_BLOQUEIO: Record<string, string> = { FRAUDE: 'Suspeita de fraude', ABUSO: 'Uso indevido', CONTRATO: 'Ordem contratual ou judicial', PEDIDO_EMPRESA: 'Pedido da empresa', SEGURANCA: 'Segurança da conta', OUTRO: 'Outro motivo' };
const PAPEIS_EMP: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor', CAIXA: 'Caixa', FINANCEIRO: 'Financeiro', SUPORTE_INT: 'Suporte interno' };
const mascarar = (login: string) => (login.includes('@') ? login.replace(/^(.{2}).*(@.*)$/, '$1•••$2') : `•••.${soDigitos(login).slice(3, 6)}.•••-${soDigitos(login).slice(9)}`);
async function contaPorLogin(login: string) {
  const mat = normMatricula(login);
  if (mat && !/^\d{11}$/.test(login.replace(/\D/g, ''))) { const m = await db.collection('matriculas').doc(mat).get(); if (m.exists) return auth.getUser(String(m.get('uid'))); }
  const email = login.includes('@') ? login.toLowerCase() : emailDoCpf(login);
  try { return await auth.getUserByEmail(email); } catch { throw erro('not-found', 'Nenhuma conta com este CPF, e-mail ou matrícula.'); }
}

/** Mostra de quem é a conta antes de bloquear (nome, perfil e empresa; nenhum dado de negócio). */
export const consultarContaPlataforma = chamada('consultarContaPlataforma', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const login = String(req.data?.login || '').trim(); if (login.length < 5) throw erro('invalid-argument', 'Informe o CPF ou o e-mail.');
  const u = await contaPorLogin(login), cl: any = u.customClaims || {}, conta = await db.collection('contas').doc(u.uid).get();
  const emp = cl.tid ? await db.collection('tenants').doc(cl.tid).get() : null;
  return { uid: u.uid, nome: u.displayName || conta.get('nome') || '', login: mascarar(login), tipo: cl.plat ? (cl.plat === 'OWNER' ? 'Proprietário da plataforma' : 'Equipe de suporte DATACON') : PAPEIS_EMP[cl.papel] || 'Usuário de empresa',
    empresa: emp?.exists ? `${emp.get('nome')} (código ${emp.get('codigo') || codigoEmpresa(emp.id)})` : null, protegida: cl.plat === 'OWNER', bloqueado: !!u.disabled,
    criadoEm: Date.parse(u.metadata.creationTime) || null, ultimoAcesso: Date.parse(u.metadata.lastSignInTime || '') || null, bloqueio: conta.get('bloqueadoPlataforma') ? { motivo: conta.get('bloqueioMotivo'), categoria: conta.get('bloqueioCategoria') || null, em: conta.get('bloqueioEm'), por: conta.get('bloqueioPor') || null } : null };
});

export const listarBloqueiosPlataforma = chamada('listarBloqueiosPlataforma', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const s = await db.collection('contas').where('bloqueadoPlataforma', '==', true).limit(300).get();
  return { itens: s.docs.map((d) => ({ uid: d.id, nome: d.get('bloqueioNome') || d.get('nome') || '', login: d.get('bloqueioLogin') || '', motivo: d.get('bloqueioMotivo') || '', categoria: d.get('bloqueioCategoria') || null, em: d.get('bloqueioEm') || 0, por: d.get('bloqueioPor') || '' })).sort((a, b) => b.em - a.em), categorias: CAT_BLOQUEIO };
});

export const bloquearAcessoPlataforma = chamada('bloquearAcessoPlataforma', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const d = req.data || {}, bloquear = d.bloquear === true, motivo = texto(d.motivo, 300), categoria = d.categoria in CAT_BLOQUEIO ? d.categoria : 'OUTRO';
  const login = String(d.login || '').trim();
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo.');
  const user = d.uid ? await auth.getUser(String(d.uid)).catch(() => { throw erro('not-found', 'Conta não encontrada.'); }) : await contaPorLogin(login);
  if ((user.customClaims || {}).plat === 'OWNER') throw erro('failed-precondition', 'A conta do proprietário não pode ser bloqueada.');
  await auth.updateUser(user.uid, { disabled: bloquear });
  if (bloquear) await auth.revokeRefreshTokens(user.uid);
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(db.collection('contas').doc(user!.uid), { bloqueadoPlataforma: bloquear, bloqueioMotivo: motivo, bloqueioCategoria: categoria, bloqueioEm: agora(), bloqueioPor: p.nome, bloqueioNome: user!.displayName || '', ...(login ? { bloqueioLogin: mascarar(login) } : {}),
      historicoBloqueio: FieldValue.arrayUnion({ acao: bloquear ? 'BLOQUEIO' : 'DESBLOQUEIO', motivo, categoria, em: agora(), por: p.nome }) }, { merge: true });
    a.registrar({ operacao: bloquear ? 'Acesso à plataforma bloqueado' : 'Acesso à plataforma desbloqueado', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: user!.uid, motivo: `${CAT_BLOQUEIO[categoria]}: ${motivo}` });
    a.fechar();
  });
  return { ok: true, nome: user.displayName || '' };
});

/** Configuração geral: exigir aprovação da plataforma para novos gerentes e vendedores (item 2, "conforme o fluxo definido"). */
export const salvarConfigPlataforma = chamada('salvarConfigPlataforma', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const cfg = { aprovarUsuariosEmpresas: req.data?.aprovarUsuariosEmpresas === true, aprovarEmpresasAuto: req.data?.aprovarEmpresasAuto !== false, atualizadoEm: agora() };
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(CONFIG), a = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(CONFIG, cfg, { merge: true });
    a.registrar({ operacao: 'Configuração da plataforma alterada', uid: p.uid, nome: p.nome, papel: 'OWNER', antes: ant.data() || null, depois: cfg });
    a.fechar();
  });
  return { ok: true };
});

export const REFS = { EMPRESAS, SOLIC, CNPJS, PLANOS, EQUIPE, CONFIG, CONTADORES };
