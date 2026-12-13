/**
 * ADMIN MASTER — apagar contas de teste (13/12/2026).
 * Lista todas as contas de login (Firebase Auth), com a empresa, o perfil, a matrícula e o último acesso, e apaga só as
 * que o Admin Master marcar, depois de digitar a confirmação. Nunca apaga: quem está pedindo, qualquer conta da equipe
 * da plataforma (Admin Master e SOLUTION) e as contas do Minhas Metas delas. Antes de apagar guarda uma cópia
 * (contasApagadas, só no servidor, sem senha e sem segredo do autenticador) e registra na auditoria da plataforma.
 * Os dados das empresas (lojas, vendas, clientes, estoque) não são tocados: sai só o login e o cadastro da pessoa.
 */
import { db, auth, erro, exigirPlataforma, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { codigoEmpresa } from './lib/valida';

const P = db.collection('plataforma');
const EMPRESAS = P.doc('registro').collection('empresas');
const EQUIPE = P.doc('equipe').collection('usuarios');
const COPIAS = db.collection('contasApagadas');
const MAX_APAGAR = 300;
const SITUACAO_PAGA = ['EM_DIA', 'PENDENTE', 'ATRASADA'];
const PAPEL: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor', CAIXA: 'Caixa', FINANCEIRO: 'Financeiro', SUPORTE_INT: 'Suporte interno' };

type Conta = { uid: string; email?: string; displayName?: string; disabled?: boolean; customClaims?: Record<string, any>; metadata?: { creationTime?: string; lastSignInTime?: string } };
/** Empresa de um documento tenants/{tid}/<sub>/{id}; vazio se não estiver dentro de uma empresa. */
export const tidDe = (ref: { path: string }) => { const p = ref.path.split('/'); return p.length === 4 && p[0] === 'tenants' ? p[1] : ''; };
const quando = (s?: string) => { const n = s ? (/^\d+$/.test(String(s)) ? Number(s) : Date.parse(String(s))) : NaN; return Number.isFinite(n) && n > 0 ? n : null; };
/** uid base de uma conta do Minhas Metas (mm_<uid>). */
export const baseDe = (uid: string) => (uid.startsWith('mm_') ? uid.slice(3) : uid);
/** Texto exato que precisa ser digitado para apagar n contas. */
export const confirmacaoEsperada = (n: number) => `APAGAR ${n}`;

/** Todas as contas de login (até 5.000). */
export async function todasAsContas(): Promise<Conta[]> {
  const out: Conta[] = []; let token: string | undefined;
  for (let i = 0; i < 5; i++) {
    const r: any = await (auth as any).listUsers(1000, token);
    out.push(...(r.users || []));
    token = r.pageToken; if (!token) break;
  }
  return out;
}

/** uids que nunca podem ser apagados: quem pede e toda a equipe da plataforma (com as contas do Minhas Metas delas). */
export function protegidos(pedinte: string, equipe: string[], contas: Conta[]): Set<string> {
  const s = new Set<string>([pedinte, ...equipe]);
  for (const c of contas) if (c.customClaims?.plat) s.add(c.uid);
  for (const u of [...s]) s.add('mm_' + u);
  for (const c of contas) if (c.customClaims?.metasMaster || s.has(baseDe(c.uid))) s.add(c.uid);
  return s;
}

/** Monta a lista para a tela: empresas com as contas de cada uma e as contas sem empresa. */
export async function montarLista(pedinte: string) {
  const [contas, eq, tenants, regs, membros, logins] = await Promise.all([
    todasAsContas(), EQUIPE.get(), db.collection('tenants').get(), EMPRESAS.get(), db.collectionGroup('membros').get(), db.collection('metasLogins').limit(5000).get(),
  ]);
  const prot = protegidos(pedinte, eq.docs.map((d) => d.id), contas);
  const porUid = new Map<string, Conta>(contas.map((c) => [c.uid, c] as [string, Conta]));
  const reg = new Map<string, any>(regs.docs.map((d) => [d.id, d] as [string, any]));
  const metasDe = new Map<string, string>(); for (const l of logins.docs) if (l.get('uid')) metasDe.set(String(l.get('uid')), l.id);
  const comEmpresa = new Set<string>(), membrosEmp = membros.docs.filter((m) => tidDe(m.ref));
  const empresas = tenants.docs.map((t) => {
    const e = reg.get(t.id), demo = t.get('demo') === true || t.id.startsWith('DEMO-'), ass = e?.get('assinatura') || t.get('assinatura') || null;
    const pagante = !demo && SITUACAO_PAGA.includes(String(ass?.situacao || '')) && Number(ass?.valor || 0) > 0;
    const contasDaEmpresa = membrosEmp.filter((m) => tidDe(m.ref) === t.id).map((m) => {
      comEmpresa.add(m.id); const c = porUid.get(m.id);
      return { uid: m.id, nome: String(m.get('nome') || c?.displayName || ''), email: String(m.get('email') || c?.email || ''), papel: String(m.get('papel') || ''), papelNome: PAPEL[m.get('papel')] || String(m.get('papel') || ''),
        matricula: String(m.get('matricula') || ''), status: String(m.get('status') || ''), ultimoAcesso: quando(c?.metadata?.lastSignInTime), criadoEm: Number(m.get('criadoEm')) || quando(c?.metadata?.creationTime),
        minhasMetas: metasDe.get(m.id) || '', semLogin: !c, protegida: prot.has(m.id) };
    }).sort((a, b) => a.nome.localeCompare(b.nome));
    return { tid: t.id, codigo: codigoEmpresa(t.id), nome: String(t.get('nome') || e?.get('nomeFantasia') || t.id), cnpj: String(e?.get('cnpj') || ''), situacao: String(t.get('situacao') || ''),
      demo, pagante, assinatura: ass ? String(ass.situacao || '') : '', criadoEm: Number(e?.get('criadoEm') || t.get('criadoEm')) || null, contas: contasDaEmpresa };
  }).filter((e) => e.contas.length).sort((a, b) => Number(a.pagante) - Number(b.pagante) || a.nome.localeCompare(b.nome));
  const avulsas = contas.filter((c) => !comEmpresa.has(c.uid) && !comEmpresa.has(baseDe(c.uid)) && !prot.has(c.uid)).map((c) => ({
    uid: c.uid, nome: String(c.displayName || ''), email: String(c.email || ''), minhasMetasSo: c.uid.startsWith('mm_'), ultimoAcesso: quando(c.metadata?.lastSignInTime), criadoEm: quando(c.metadata?.creationTime),
  })).sort((a, b) => (a.email || a.uid).localeCompare(b.email || b.uid));
  return { empresas, avulsas, protegidas: [...prot].filter((u) => porUid.has(u) && !u.startsWith('mm_')).length, total: contas.length };
}

/** Lista para a tela "Apagar contas de teste". Só lê. */
export const contasTesteListar = chamada('contasTesteListar', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  return montarLista(p.uid);
});

/** Apaga as contas marcadas. Recusa qualquer conta protegida e confere o texto de confirmação no servidor. */
export async function apagarContas(p: { uid: string; nome: string }, pedidos: string[], confirmacao: string) {
  const uids = [...new Set(pedidos.map((u) => String(u || '').trim()).filter(Boolean).map(baseDe))];
  if (!uids.length) throw erro('invalid-argument', 'Marque pelo menos uma conta.');
  if (uids.length > MAX_APAGAR) throw erro('invalid-argument', `No máximo ${MAX_APAGAR} contas por vez.`);
  if (String(confirmacao || '').trim().toUpperCase() !== confirmacaoEsperada(uids.length)) throw erro('failed-precondition', `Para apagar, digite exatamente: ${confirmacaoEsperada(uids.length)}`);
  const [contas, eq, membros, logins, matriculas, acessos, regs] = await Promise.all([
    todasAsContas(), EQUIPE.get(), db.collectionGroup('membros').get(), db.collection('metasLogins').limit(5000).get(), db.collection('matriculas').limit(10000).get(), db.collectionGroup('mmAcesso').get(), EMPRESAS.get(),
  ]);
  const prot = protegidos(p.uid, eq.docs.map((d) => d.id), contas);
  const barradas = uids.filter((u) => prot.has(u));
  if (barradas.length) throw erro('permission-denied', 'A lista tem conta da plataforma (Admin Master ou SOLUTION), que não pode ser apagada aqui. Atualize a lista e tente de novo.');
  const alvo = new Set(uids), porUid = new Map<string, Conta>(contas.map((c) => [c.uid, c] as [string, Conta]));
  const lote = `L${agora()}`, em = agora();
  const meus = membros.docs.filter((m) => alvo.has(m.id) && tidDe(m.ref)), meusLogins = logins.docs.filter((l) => alvo.has(String(l.get('uid') || '')));
  const minhasMats = matriculas.docs.filter((m) => alvo.has(String(m.get('uid') || ''))), meusAcessos = acessos.docs.filter((a) => alvo.has(a.id) && tidDe(a.ref));
  const empresasMexidas = new Set(meus.map((m) => tidDe(m.ref)));

  // 1) cópia de cada conta (sem senha e sem segredo do autenticador)
  const escritas: Array<(b: FirebaseFirestore.WriteBatch) => void> = [];
  for (const uid of uids) {
    const c = porUid.get(uid), mm = porUid.get('mm_' + uid);
    const copia = {
      lote, uid, apagadoEm: em, apagadoPor: p.nome, apagadoPorUid: p.uid,
      login: c ? { email: c.email || null, nome: c.displayName || null, desativada: !!c.disabled, marcas: c.customClaims || {}, criadaEm: c.metadata?.creationTime || null, ultimoAcesso: c.metadata?.lastSignInTime || null } : null,
      loginMinhasMetas: mm ? { uid: mm.uid, ultimoAcesso: mm.metadata?.lastSignInTime || null } : null,
      empresas: meus.filter((m) => m.id === uid).map((m) => ({ tid: tidDe(m.ref), cadastro: m.data() })),
      minhasMetas: meusLogins.filter((l) => l.get('uid') === uid).map((l) => { const { senhaHash, senhaSal, primeiroHash, ...resto } = l.data() as any; return { matricula: l.id, ...resto }; }),
      matriculas: minhasMats.filter((m) => m.get('uid') === uid).map((m) => ({ matricula: m.id, ...m.data() })),
    };
    escritas.push((b) => b.set(COPIAS.doc(`${lote}_${uid}`.slice(0, 120)), copia));
  }
  // 2) o que sai: cadastro nas empresas, logins do Minhas Metas, índice de matrícula, acesso ao Minhas Metas e a ficha da conta
  for (const m of meus) escritas.push((b) => b.delete(m.ref));
  for (const l of meusLogins) escritas.push((b) => b.delete(l.ref));
  for (const m of minhasMats) escritas.push((b) => b.delete(m.ref));
  for (const a of meusAcessos) escritas.push((b) => b.delete(a.ref));
  for (const uid of uids) { escritas.push((b) => b.delete(db.collection('contas').doc(uid))); escritas.push((b) => b.delete(db.collection('segredos2fa').doc(uid))); }
  // contagem de usuários das empresas mexidas (só onde a ficha da empresa existe)
  const comFicha = new Set(regs.docs.map((d) => d.id));
  for (const tid of empresasMexidas) if (comFicha.has(tid)) {
    const resta = membros.docs.filter((m) => tidDe(m.ref) === tid && !alvo.has(m.id)).length;
    escritas.push((b) => b.set(EMPRESAS.doc(tid), { qtdUsuarios: resta }, { merge: true }));
  }
  for (let i = 0; i < escritas.length; i += 400) { const b = db.batch(); escritas.slice(i, i + 400).forEach((f) => f(b)); await b.commit(); }

  // 4) os logins (DATACON e Minhas Metas)
  const paraApagar = uids.flatMap((u) => [u, 'mm_' + u]).filter((u) => porUid.has(u));
  const falhas: string[] = [];
  for (let i = 0; i < paraApagar.length; i += 1000) {
    const r: any = await (auth as any).deleteUsers(paraApagar.slice(i, i + 1000));
    for (const e of r.errors || []) falhas.push(paraApagar[i + e.index]);
  }
  const apagadas = uids.filter((u) => !falhas.includes(u)).length;
  // 5) auditoria da plataforma
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, 'plataforma');
    a.registrar({ operacao: 'Contas de teste apagadas', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: `${uids.length} conta(s) em ${empresasMexidas.size} empresa(s)`, depois: { lote, apagadas, falhas: falhas.length, empresas: [...empresasMexidas].slice(0, 50) } });
    a.fechar();
  });
  return { ok: true, lote, apagadas, cadastrosRemovidos: meus.length, empresas: empresasMexidas.size, falhas };
}

export const contasTesteApagar = chamada('contasTesteApagar', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  return apagarContas(p, Array.isArray(req.data?.uids) ? req.data.uids : [], String(req.data?.confirmacao || ''));
});
