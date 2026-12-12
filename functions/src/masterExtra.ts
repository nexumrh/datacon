/**
 * ADMIN MASTER — recursos extras: ficha da empresa (com os logins da equipe), reenvio de acesso para administradores,
 * gerentes e vendedores, planos no site de vendas e lista de modelos do provedor de IA.
 */
import { db, auth, erro, exigirPlataforma, agora } from './contexto';
import { chamada, APP_URL } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { soDigitos, codigoEmpresa } from './lib/valida';
import { enviarEmail, emailLigado } from './email';
import { garantirMatriculaMembro } from './matriculas';
import { chaveDaPlataforma } from './chaves';
import { decifrar } from './lib/cifra';

const P = db.collection('plataforma');
const EMPRESAS = P.doc('registro').collection('empresas');
const PLANOS = P.doc('registro').collection('planos');
const T = (tid: string) => db.collection('tenants').doc(tid);
const PAPEL: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor', CAIXA: 'Caixa', FINANCEIRO: 'Financeiro', SUPORTE_INT: 'Suporte interno' };
const mascCpf = (c: string) => { const d = soDigitos(c); return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : ''; };
const primeiro = (n: string) => String(n || '').trim().split(/\s+/)[0] || '';

/** Ficha da empresa para o Admin Master: dados, assinatura, lojas e a equipe com o login de cada um (sem senhas). */
export const fichaEmpresaPlataforma = chamada('fichaEmpresaPlataforma', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), tid = String(req.data?.tid || '');
  const [e, t, ls, ms] = await Promise.all([EMPRESAS.doc(tid).get(), T(tid).get(), T(tid).collection('lojas').get(), T(tid).collection('membros').get()]);
  if (!t.exists) throw erro('not-found', 'Empresa não encontrada.');
  const contas = await Promise.all(ms.docs.map((m) => auth.getUser(m.id).catch(() => null)));
  const equipe = [];
  for (let i = 0; i < ms.docs.length; i++) {
    const m = ms.docs[i], u = contas[i], mat = await garantirMatriculaMembro(tid, m.id).catch(() => m.get('matricula') || '');
    const cpf = soDigitos(m.get('cpf') || '');
    equipe.push({ uid: m.id, nome: m.get('nome') || '', papel: m.get('papel'), papelNome: PAPEL[m.get('papel')] || m.get('papel'), matricula: mat, status: m.get('status') || 'ATIVO', removido: !!m.get('removido'),
      email: m.get('email') || '', telefone: soDigitos(m.get('telefone') || ''), cpf: mascCpf(cpf), login: cpf.length === 11 ? `CPF ${mascCpf(cpf)} ou matrícula ${mat}` : `${u?.email || m.get('email') || ''}${mat ? ` ou matrícula ${mat}` : ''}`,
      lojas: (m.get('lojas') || []).length, ultimoAcesso: u?.metadata?.lastSignInTime ? Date.parse(u.metadata.lastSignInTime) || null : null, criadoEm: m.get('criadoEm') || null, contaBloqueada: !!u?.disabled, doisFatores: !!m.get('doisFatores') || !!u?.customClaims?.totp });
  }
  await db.runTransaction(async (tx) => { const a = await prepararAuditoria(db, tx, `tenants/${tid}`); a.registrar({ operacao: 'Admin Master consultou a ficha da empresa', uid: p.uid, nome: `${p.nome} (Admin Master)`, papel: 'PLATAFORMA', alvo: tid }); a.fechar(); });
  const ordem: Record<string, number> = { ADMIN: 0, FINANCEIRO: 1, GERENTE: 2, CAIXA: 3, VENDEDOR: 4 };
  return {
    empresa: { tid, codigo: codigoEmpresa(tid), nome: t.get('nome') || e.get('nomeFantasia') || '', razaoSocial: e.get('razaoSocial') || '', cnpj: e.get('cnpj') || '', cidade: e.get('cidade') || '', uf: e.get('uf') || '', situacao: t.get('situacao') || 'ATIVA',
      plano: e.get('plano') || null, assinatura: e.get('assinatura') || null, responsavel: { nome: e.get('responsavelNome') || '', email: e.get('responsavelEmail') || '', telefone: soDigitos(e.get('responsavelTelefone') || '') }, criadoEm: e.get('criadoEm') || null, bloqueioVendas: t.get('bloqueioVendas')?.ativo ? t.get('bloqueioVendas') : null },
    lojas: ls.docs.map((l) => ({ id: l.id, nome: l.get('nome'), codigo: l.get('codigo'), situacao: l.get('situacao') })),
    equipe: equipe.sort((a, b) => (ordem[a.papel] ?? 9) - (ordem[b.papel] ?? 9) || a.nome.localeCompare(b.nome)),
  };
});

/** Reenvia o acesso (link para criar uma senha nova) para a pessoa da empresa: e-mail pela Brevo e texto para o WhatsApp. */
export const reenviarAcessoMembro = chamada('reenviarAcessoMembro', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), tid = String(req.data?.tid || ''), uid = String(req.data?.uid || '');
  const [t, m] = await Promise.all([T(tid).get(), T(tid).collection('membros').doc(uid).get()]);
  if (!t.exists || !m.exists) throw erro('not-found', 'Pessoa não encontrada.');
  if (m.get('status') === 'BLOQUEADO' || m.get('removido')) throw erro('failed-precondition', 'A pessoa está bloqueada ou foi removida: a empresa precisa liberar antes.');
  const u = await auth.getUser(uid);
  const mat = await garantirMatriculaMembro(tid, uid).catch(() => m.get('matricula') || '');
  const cpf = soDigitos(m.get('cpf') || '');
  // Fase 3 (regra do SaaS): o link de senha nova vai só para o e-mail do cadastro e nunca volta para a plataforma.
  const topo = `Olá, ${primeiro(m.get('nome'))}! Aqui é do DATACON.\n\nSeu acesso à ${t.get('nome') || 'empresa'} (código ${codigoEmpresa(tid)}):\n\nMatrícula: ${mat}\nLogin: ${cpf.length === 11 ? 'seu CPF ou a sua matrícula' : `${u.email} ou a sua matrícula`}\nPerfil: ${PAPEL[m.get('papel')] || m.get('papel')}`;
  const fim = `Depois entre em ${APP_URL.value()} com a matrícula ou o CPF e a senha nova.`;
  const email = String(m.get('email') || '').trim();
  const emailMascarado = email.replace(/^(.).*(@.*)$/, '$1***$2');
  let emailEnviado = false, emailErro: string | null = null;
  if (!email) emailErro = 'A pessoa não tem e-mail cadastrado. O administrador da empresa gera o link de ativação na tela de usuários.';
  else if (!emailLigado()) emailErro = 'E-mail automático desligado (Brevo não configurado). O administrador da empresa gera o link de ativação na tela de usuários.';
  else {
    const link = await auth.generatePasswordResetLink(u.email!, { url: `${APP_URL.value()}/entrar` });
    const corpo = `${topo}\n\nCrie a sua senha nova (6 números) por este link, válido por 1 hora:\n${link}\n\n${fim}`;
    const r = await enviarEmail(email, 'Seu acesso ao DATACON', corpo, 'reenvio-acesso'); emailEnviado = r.ok; emailErro = r.ok ? null : r.erro || 'Falha no envio';
  }
  const msg = `${topo}\n\n${emailEnviado ? `Mandamos para o seu e-mail cadastrado (${emailMascarado}) o link para criar a senha nova, válido por 1 hora.` : 'Peça ao administrador da sua empresa um link de ativação novo.'}\n\n${fim}`;
  await db.runTransaction(async (tx) => {
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    aP.registrar({ operacao: 'Acesso reenviado para usuário de empresa', uid: p.uid, nome: p.nome, papel: p.papel, alvo: `${tid}/${uid}` });
    aT.registrar({ operacao: 'DATACON reenviou o acesso do usuário', uid: p.uid, nome: `${p.nome} (DATACON)`, papel: 'PLATAFORMA', alvo: uid });
    aP.fechar(); aT.fechar();
  });
  return { ok: true, emailEnviado, emailErro, email: email || null, telefone: soDigitos(m.get('telefone') || ''), mensagem: msg, matricula: mat };
});

/** Planos que aparecem no site de vendas (statusSistema/planosSite é público). */
export async function publicarPlanosSite() {
  const s = await PLANOS.get();
  const itens = s.docs.map((d) => ({ id: d.id, ...d.data() } as any)).filter((x) => x.ativo !== false && x.noSite !== false)
    .sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || (Number(a.valorMensal) || 0) - (Number(b.valorMensal) || 0))
    .map((x) => ({ id: x.id, nome: x.nome, valorMensal: Number(x.valorMensal) || 0, valorAnual: Number(x.valorAnual) || 0, descricao: x.descricao || '', recursos: Array.isArray(x.recursos) ? x.recursos : [], destaque: !!x.destaque, limiteLojas: x.limiteLojas || null, limiteUsuarios: x.limiteUsuarios || null, selo: x.selo || '' }));
  await db.collection('statusSistema').doc('planosSite').set({ itens, atualizadoEm: agora(), cadastro: `${(() => { try { return new URL(APP_URL.value()).origin; } catch { return 'https://nexumrh.github.io'; } })()}/administrador/cadastro` });
  return itens.length;
}
export const publicarSite = chamada('publicarSite', async (req) => { await exigirPlataforma(req, ['OWNER']); return { planos: await publicarPlanosSite() }; });

/** Modelos disponíveis no provedor de IA (lista do próprio provedor: /models). */
export const listarModelosIA = chamada('listarModelosIA', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const d = req.data || {}, cfg = await P.doc('ia').get();
  const url = String(d.url || cfg.get('url') || '').trim(), chave = String(d.chave || '') || (cfg.get('chave') ? decifrar<string>(await chaveDaPlataforma(), cfg.get('chave')) : '');
  if (!/^https:\/\//.test(url) || !chave) throw erro('invalid-argument', 'Informe o endereço e a chave do provedor.');
  const base = url.replace(/\/chat\/completions\/?$/, '');
  const r = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(15000) }).catch((e) => { throw erro('failed-precondition', `O provedor não respondeu: ${e?.message || e}`); });
  if (!r.ok) throw erro('failed-precondition', r.status === 401 || r.status === 403 ? 'Chave de API recusada pelo provedor.' : `O provedor respondeu ${r.status}.`);
  const j: any = await r.json().catch(() => ({}));
  const itens = (j.data || j.models || []).map((m: any) => ({ id: String(m.id || m.name || '').replace(/^models\//, ''), ativo: m.active !== false, dono: m.owned_by || '', contexto: m.context_window || null }))
    .filter((m: any) => m.id && m.ativo && !/whisper|tts|guard|embed|vision-preview|distil/i.test(m.id)).sort((a: any, b: any) => a.id.localeCompare(b.id));
  return { itens: itens.slice(0, 80) };
});
