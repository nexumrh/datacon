/**
 * Assistência excepcional (item 7): a empresa autoriza, por escrito no sistema, um membro do suporte DATACON a consultar
 * módulos específicos por prazo definido. Cada consulta passa por esta função e fica registrada nas duas auditorias.
 * O acesso expira sozinho. Não existe leitura direta da plataforma nos dados da empresa.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, erro, exigirEmpresa, exigirPermissao, exigirPlataforma, agora, REGIAO } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';
import { REFS } from './plataforma';

/** Módulos que podem ser liberados ao suporte e o que cada um devolve (sempre leitura, sempre com limite). */
const CONSULTAS: Record<string, { col: string; campos: string[] }> = {
  lojas: { col: 'lojas', campos: ['codigo', 'nome', 'situacao', 'endereco', 'telefone', 'responsavel'] },
  usuarios: { col: 'membros', campos: ['nome', 'papel', 'lojas', 'status'] },
  auditoria: { col: 'auditoria', campos: ['seq', 'em', 'operacao', 'nome', 'papel', 'loja', 'alvo', 'motivo'] },
};
export const MODULOS_DELEGAVEIS = Object.keys(CONSULTAS);

export const concederAcessoSuporte = chamada('concederAcessoSuporte', async (req) => {
  // acesso delegado desligado: ninguém de fora (nem o SOLUTION) acessa os dados da empresa; só o administrador da loja
  throw erro('failed-precondition', 'O acesso do suporte aos dados da empresa foi desativado. Só o administrador da empresa acessa o sistema.');
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'acessoSuporte.cadastrar');
  const d = req.data || {}, email = String(d.emailSuporte || '').trim().toLowerCase();
  const modulos = (Array.isArray(d.modulos) ? d.modulos.map(String) : []).filter((m: string) => MODULOS_DELEGAVEIS.includes(m));
  const horas = Math.floor(Number(d.horas));
  const motivo = texto(d.motivo, 300), chamado = texto(d.chamado, 40);
  if (!modulos.length) throw erro('invalid-argument', 'Escolha ao menos um módulo.');
  if (!(horas >= 1 && horas <= 72)) throw erro('invalid-argument', 'O prazo vai de 1 a 72 horas.');
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo da autorização.');
  const eq = await REFS.EQUIPE.where('email', '==', email).where('ativo', '==', true).limit(1).get();
  if (eq.empty) throw erro('not-found', 'Este e-mail não é de um membro ativo do suporte DATACON.');
  const sup = eq.docs[0], expiraEm = agora() + horas * 3600e3;
  const ref = c.tenantRef.collection('acessosDelegados').doc();
  await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${c.tid}`), aP = await prepararAuditoria(db, tx, 'plataforma');
    const reg = { suporteUid: sup.id, suporteNome: sup.get('nome'), suporteEmail: email, modulos, inicio: agora(), expiraEm, motivo, chamado: chamado || null, status: 'ATIVO', concedidoPor: c.uid, concedidoPorNome: c.nome };
    tx.create(ref, reg);
    tx.create(REFS.EQUIPE.doc(sup.id).collection('delegacoes').doc(`${c.tid}_${ref.id}`), { tenantId: c.tid, empresaNome: c.empresaNome, delegacaoId: ref.id, modulos, expiraEm, motivo, chamado: chamado || null, status: 'ATIVO' });
    aT.registrar({ operacao: 'Acesso temporário concedido ao suporte DATACON', uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, motivo, autorizacao: ref.id, depois: { suporte: sup.get('nome'), modulos, horas } });
    aP.registrar({ operacao: 'Empresa concedeu acesso temporário ao suporte', uid: c.uid, nome: c.empresaNome, papel: 'EMPRESA', alvo: `${c.tid}/${ref.id}`, autorizacao: ref.id, depois: { suporteUid: sup.id, modulos, expiraEm } });
    aT.fechar(); aP.fechar();
  });
  return { id: ref.id, expiraEm };
});

export const revogarAcessoSuporte = chamada('revogarAcessoSuporte', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'acessoSuporte.cadastrar');
  const id = String(req.data?.id || '');
  await db.runTransaction(async (tx) => {
    const ref = c.tenantRef.collection('acessosDelegados').doc(id), g = await tx.get(ref);
    if (!g.exists) throw erro('not-found', 'Autorização não encontrada.');
    if (g.get('status') !== 'ATIVO') throw erro('failed-precondition', 'Esta autorização já não está ativa.');
    const aT = await prepararAuditoria(db, tx, `tenants/${c.tid}`), aP = await prepararAuditoria(db, tx, 'plataforma');
    tx.update(ref, { status: 'REVOGADO', revogadoEm: agora(), revogadoPor: c.uid });
    tx.set(REFS.EQUIPE.doc(String(g.get('suporteUid'))).collection('delegacoes').doc(`${c.tid}_${id}`), { status: 'REVOGADO' }, { merge: true });
    aT.registrar({ operacao: 'Acesso do suporte revogado', uid: c.uid, nome: c.nome, papel: c.papel, alvo: id, autorizacao: id });
    aP.registrar({ operacao: 'Empresa revogou o acesso do suporte', uid: c.uid, nome: c.empresaNome, papel: 'EMPRESA', alvo: `${c.tid}/${id}`, autorizacao: id });
    aT.fechar(); aP.fechar();
  });
  return { ok: true };
});

export const consultaDelegada = chamada('consultaDelegada', async (req) => {
  throw erro('failed-precondition', 'O acesso do suporte aos dados das empresas foi desativado.');
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const tid = String(req.data?.tenantId || ''), id = String(req.data?.delegacaoId || ''), modulo = String(req.data?.modulo || '');
  const T = db.collection('tenants').doc(tid), g = await T.collection('acessosDelegados').doc(id).get();
  if (!g.exists || g.get('suporteUid') !== p.uid) throw erro('permission-denied', 'Não há autorização desta empresa para você.');
  if (g.get('status') !== 'ATIVO' || Number(g.get('expiraEm')) < agora()) throw erro('permission-denied', 'A autorização venceu ou foi revogada.');
  if (!(g.get('modulos') as string[]).includes(modulo) || !CONSULTAS[modulo]) throw erro('permission-denied', 'Este módulo não foi autorizado.');
  const q = CONSULTAS[modulo];
  let ref: FirebaseFirestore.Query = T.collection(q.col);
  if (modulo === 'auditoria') ref = ref.orderBy('seq', 'desc');
  const s = await ref.limit(100).get();
  const itens = s.docs.map((d) => Object.fromEntries([['id', d.id], ...q.campos.map((k) => [k, d.get(k) ?? null])]));
  await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${tid}`), aP = await prepararAuditoria(db, tx, 'plataforma');
    aT.registrar({ operacao: `Consulta do suporte DATACON: ${modulo}`, uid: p.uid, nome: p.nome, papel: `PLATAFORMA_${p.papel}`, alvo: modulo, autorizacao: id, depois: { registros: itens.length } });
    aP.registrar({ operacao: `Consulta autorizada: ${modulo}`, uid: p.uid, nome: p.nome, papel: p.papel, alvo: tid, autorizacao: id, depois: { registros: itens.length } });
    aT.fechar(); aP.fechar();
  });
  return { modulo, itens };
});

/** Revogação automática dos acessos vencidos (a cada 15 minutos). */
export const expirarAcessosDelegados = onSchedule({ schedule: 'every 15 minutes', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  const s = await db.collectionGroup('acessosDelegados').where('status', '==', 'ATIVO').where('expiraEm', '<', agora()).limit(200).get();
  for (const d of s.docs) {
    const tid = d.ref.parent.parent!.id;
    await db.runTransaction(async (tx) => {
      const g = await tx.get(d.ref);
      if (g.get('status') !== 'ATIVO') return;
      const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
      tx.update(d.ref, { status: 'EXPIRADO', expiradoEm: agora() });
      tx.set(REFS.EQUIPE.doc(String(g.get('suporteUid'))).collection('delegacoes').doc(`${tid}_${d.id}`), { status: 'EXPIRADO' }, { merge: true });
      aT.registrar({ operacao: 'Acesso do suporte expirou', uid: 'sistema', nome: 'DATACON', papel: 'SISTEMA', alvo: d.id, autorizacao: d.id });
      aT.fechar();
    });
  }
});
