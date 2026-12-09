/**
 * Tela de bloqueio das empresas: quem foi bloqueado (empresa, loja ou usuário) vê o motivo resumido e o código
 * (BLQ-…), nunca os detalhes internos. Só o administrador da empresa pede o desbloqueio ao suporte; gerentes,
 * vendedores e caixa são orientados a falar com o administrador.
 */
import { db, auth, erro, exigirLogin, exigirPlataforma, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto, soDigitos } from './lib/valida';
import { MOTIVOS_BLOQUEIO, categoriaBloqueio, codigoBloqueio } from './lib/bloqueio';
import { configSuporte } from './suporteMais';

const T = (tid: string) => db.collection('tenants').doc(tid);
const EMPRESAS = db.collection('plataforma').doc('registro').collection('empresas');
const PEDIDOS = db.collection('pedidosDesbloqueio');
const ESCOPO_TODAS = ['ADMIN', 'FINANCEIRO', 'SUPORTE_INT'];
const info = (cat: unknown, codigo: unknown, alvo: 'E' | 'L' | 'U' | 'V') => {
  const c = categoriaBloqueio(cat);
  return { categoria: c, motivo: MOTIVOS_BLOQUEIO[c].nome, texto: MOTIVOS_BLOQUEIO[c].texto, codigo: String(codigo || codigoBloqueio(alvo, c)) };
};

/** Situação de bloqueio de quem está logado (funciona mesmo com a empresa suspensa). */
export const meuBloqueio = chamada('meuBloqueio', async (req) => {
  const uid = exigirLogin(req), tid = String(req.auth!.token.tid || '');
  if (!tid) return { tipo: null };
  const [t, m, e, cfg] = await Promise.all([T(tid).get(), T(tid).collection('membros').doc(uid).get(), EMPRESAS.doc(tid).get(), configSuporte().catch(() => null)]);
  if (!t.exists || !m.exists) return { tipo: null };
  const papel = String(m.get('papel') || ''), admin = papel === 'ADMIN';
  const contato = { whatsapp: soDigitos((cfg as any)?.contatoWhatsapp || ''), email: (cfg as any)?.contatoEmail || '', mensagem: (cfg as any)?.mensagemBloqueio || '' };
  const base = { papel, admin, empresa: String(t.get('nome') || ''), nome: String(m.get('nome') || ''), contato };
  const pedido = admin ? (await PEDIDOS.where('tid', '==', tid).where('situacao', '==', 'ABERTO').limit(1).get()).docs[0] : null;
  const pedidoAberto = pedido ? { em: pedido.get('em'), protocolo: pedido.id.slice(0, 8).toUpperCase() } : null;
  if (t.get('situacao') !== 'ATIVA') {
    const b = t.get('bloqueio') || {};
    return { ...base, tipo: 'EMPRESA', pedidoAberto, ...info(b.categoria || e.get('bloqueioCategoria'), b.codigo || e.get('bloqueioCodigo'), 'E') };
  }
  if (m.get('status') === 'BLOQUEADO') {
    // bloqueio feito pela própria empresa: o administrador resolve
    if (!m.get('suspensoPlataforma')) return { ...base, tipo: 'USUARIO', pelaEmpresa: true, ...info(m.get('bloqueioCategoria') || 'PEDIDO_EMPRESA', m.get('bloqueioCodigo'), 'U') };
    return { ...base, tipo: 'USUARIO', pedidoAberto, ...info(m.get('bloqueioCategoria'), m.get('bloqueioCodigo'), 'U') };
  }
  const lojas = await T(tid).collection('lojas').get();
  const bloq = lojas.docs.filter((l) => l.get('suspensaPlataforma')).map((l) => ({ id: l.id, nome: String(l.get('nome') || ''), codigoLoja: l.get('codigo') || '', ...info(l.get('bloqueioCategoria'), l.get('bloqueioCodigo'), 'L') }));
  const minhas: string[] = m.get('lojas') || [];
  if (!ESCOPO_TODAS.includes(papel) && minhas.length && minhas.every((id) => bloq.some((b) => b.id === id))) {
    const b = bloq.find((x) => minhas.includes(x.id))!;
    return { ...base, tipo: 'LOJA', loja: b.nome, ...info(b.categoria, b.codigo, 'L') };
  }
  const vendas = t.get('bloqueioVendas')?.ativo ? info(t.get('bloqueioVendas').categoria, t.get('bloqueioVendas').codigo, 'V') : null;
  return { ...base, tipo: null, aviso: admin && (bloq.length || vendas) ? { lojas: bloq, vendas } : null, pedidoAberto };
});

/** O administrador bloqueado (ou com loja bloqueada) pede o desbloqueio: vai para o Admin Master e para o SOLUTION. */
export const pedirDesbloqueio = chamada('pedirDesbloqueio', async (req) => {
  const uid = exigirLogin(req), tid = String(req.auth!.token.tid || ''), d = req.data || {};
  if (!tid) throw erro('failed-precondition', 'Empresa não identificada.');
  const [t, m] = await Promise.all([T(tid).get(), T(tid).collection('membros').doc(uid).get()]);
  if (!t.exists || !m.exists || m.get('papel') !== 'ADMIN') throw erro('permission-denied', 'Só o administrador da empresa pede o desbloqueio ao suporte.');
  const msg = texto(d.mensagem, 1000); if (msg.length < 10) throw erro('invalid-argument', 'Explique o pedido em poucas palavras (mínimo 10 letras).');
  const tel = soDigitos(d.telefone); if (tel && tel.length < 10) throw erro('invalid-argument', 'Telefone com DDD.');
  const aberto = await PEDIDOS.where('tid', '==', tid).where('situacao', '==', 'ABERTO').limit(1).get();
  if (!aberto.empty) throw erro('already-exists', 'Já existe um pedido aberto. O suporte vai responder por e-mail ou WhatsApp.');
  const b = t.get('situacao') !== 'ATIVA' ? t.get('bloqueio') || {} : {};
  const ref = PEDIDOS.doc(), email = m.get('email') || (await auth.getUser(uid)).email || '';
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.create(ref, { tid, empresa: String(t.get('nome') || ''), codigoEmpresa: t.get('codigo') || '', uid, nome: m.get('nome') || '', email, telefone: tel || soDigitos(m.get('telefone') || ''),
      mensagem: msg, codigoBloqueio: b.codigo || d.codigo || '', situacao: 'ABERTO', em: agora() });
    a.registrar({ operacao: 'Pedido de desbloqueio recebido', uid, nome: m.get('nome'), papel: 'ADMIN', alvo: tid, motivo: msg.slice(0, 200) });
    a.fechar();
  });
  return { ok: true, protocolo: ref.id.slice(0, 8).toUpperCase() };
});

/** Admin Master e SOLUTION: pedidos de desbloqueio. */
export const listarPedidosDesbloqueio = chamada('listarPedidosDesbloqueio', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const s = await PEDIDOS.orderBy('em', 'desc').limit(100).get();
  return { itens: s.docs.map((d) => ({ id: d.id, protocolo: d.id.slice(0, 8).toUpperCase(), ...d.data() })) };
});
export const concluirPedidoDesbloqueio = chamada('concluirPedidoDesbloqueio', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const ref = PEDIDOS.doc(String(req.data?.id || '')), resposta = texto(req.data?.resposta, 500);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Pedido não encontrado.');
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.update(ref, { situacao: 'CONCLUIDO', resposta: resposta || null, concluidoPor: p.nome, concluidoEm: agora() });
    a.registrar({ operacao: 'Pedido de desbloqueio concluído', uid: p.uid, nome: p.nome, papel: p.papel, alvo: s.get('tid'), motivo: resposta || null });
    a.fechar();
  });
  return { ok: true };
});
