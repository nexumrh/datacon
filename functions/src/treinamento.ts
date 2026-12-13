/**
 * Treinamento obrigatório (pedido de 13/12/2026): cada portal tem o seu treinamento com telas de exemplo, setas e voz.
 * A venda fica TRAVADA no servidor (criarVenda, converterOrcamento e fechamento de comanda) até o usuário concluir os
 * módulos do curso do papel dele. O Admin Master pode desligar a exigência para todos (emergência) ou liberar uma
 * empresa por alguns dias, sempre com motivo e registro na auditoria da plataforma.
 * Os cursos da equipe da plataforma (SOLUTION, suporte técnico e Admin Master) abrem por link com código e senha
 * criados no Admin Master; o conteúdo deles só existe no servidor.
 */
import { createHash, randomBytes } from 'node:crypto';
import { db, erro, exigirEmpresa, exigirPermissao, exigirPlataforma, CtxEmpresa, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';
import {
  CURSO_PAPEL, CURSO_LINK, MODULOS_EMPRESA, EstadoTreino, moduloPorId, moduloPublico, pendentes, corrigir, telasVistas, senhaLink, codigoLink,
} from './lib/treinamento';

const CFG = db.collection('plataforma').doc('treinamento');
const LINKS = CFG.collection('links');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

let cache: { em: number; obrigatorio: boolean } = { em: 0, obrigatorio: true };
async function obrigatorio(): Promise<boolean> {
  if (Date.now() - cache.em < 30000) return cache.obrigatorio;
  const s = await CFG.get().catch(() => null);
  cache = { em: Date.now(), obrigatorio: s?.get('obrigatorio') !== false };
  return cache.obrigatorio;
}

function nomesModulos(ids: string[]) { return ids.map((id) => moduloPorId(id)?.titulo || id); }

/** Situação do treinamento de um membro (sem ler de novo o que já foi lido). */
async function situacao(c: CtxEmpresa, t?: FirebaseFirestore.DocumentSnapshot, m?: FirebaseFirestore.DocumentSnapshot) {
  const curso = CURSO_PAPEL[c.papel] || [];
  // empresa de teste da plataforma (DEMO-…) fica fora da trava: serve para demonstrar e testar
  const teste = c.tid.startsWith('DEMO-');
  const [tt, mm, exigidoGeral] = await Promise.all([t || c.tenantRef.get(), m || c.tenantRef.collection('membros').doc(c.uid).get(), obrigatorio()]);
  const estado = (mm.get('treinamento') || {}) as EstadoTreino;
  const faltam = pendentes(estado, curso);
  const liberadoAte = Number(tt.get('treinamentoLiberado.ate')) || 0;
  const empresaLiberada = liberadoAte > agora();
  const exigido = exigidoGeral && !teste;
  return {
    curso, estado, faltam, exigido: exigido && curso.length > 0, empresaLiberada, liberadoAte: empresaLiberada ? liberadoAte : null,
    vendasLiberadas: !curso.length || !exigido || empresaLiberada || faltam.length === 0,
  };
}

/** Trava de venda: chamada por criarVendaInterna, converterOrcamento e abrirCaixa (sem caixa aberto não se recebe venda). */
export async function exigirTreinamento(c: CtxEmpresa, t?: FirebaseFirestore.DocumentSnapshot) {
  if (!CURSO_PAPEL[c.papel]) return;
  const s = await situacao(c, t);
  if (s.vendasLiberadas) return;
  throw erro('failed-precondition', `Conclua o treinamento do DATACON para registrar vendas. Falta: ${nomesModulos(s.faltam).join(', ')}. Abra "Treinamento" no menu.`);
}

export const treinamentoStatus = chamada('treinamentoStatus', async (req) => {
  const c = await exigirEmpresa(req);
  const s = await situacao(c);
  return {
    papel: c.papel, exigido: s.exigido, vendasLiberadas: s.vendasLiberadas, empresaLiberada: s.empresaLiberada, liberadoAte: s.liberadoAte,
    modulos: s.curso.map((id) => {
      const m = moduloPorId(id), r = s.estado.modulos?.[id];
      return { id, titulo: m?.titulo || id, descricao: m?.descricao || '', passos: m?.passos.length || 0, vistos: Object.keys(s.estado.vistos?.[id] || {}).length, concluido: !!r?.aprovado, nota: r?.nota ?? null, em: r?.em ?? null };
    }),
  };
});

function exigirModuloDoCurso(c: CtxEmpresa, id: string) {
  const curso = CURSO_PAPEL[c.papel] || [];
  // quem não tem curso (financeiro, suporte interno) pode estudar os módulos da empresa por conta própria
  if (!curso.includes(id) && !MODULOS_EMPRESA.has(id)) throw erro('permission-denied', 'Este treinamento não é do seu portal.');
  const m = moduloPorId(id); if (!m) throw erro('not-found', 'Treinamento não encontrado.');
  return m;
}

export const treinamentoConteudo = chamada('treinamentoConteudo', async (req) => {
  const c = await exigirEmpresa(req);
  const m = exigirModuloDoCurso(c, String(req.data?.modulo || ''));
  const mm = await c.tenantRef.collection('membros').doc(c.uid).get();
  const e = (mm.get('treinamento') || {}) as EstadoTreino;
  return { modulo: moduloPublico(m), vistos: e.vistos?.[m.id] || {}, resultado: e.modulos?.[m.id] || null };
});

export const treinamentoPasso = chamada('treinamentoPasso', async (req) => {
  const c = await exigirEmpresa(req);
  const m = exigirModuloDoCurso(c, String(req.data?.modulo || ''));
  const p = m.passos.find((x) => x.id === String(req.data?.passo || '')); if (!p) throw erro('invalid-argument', 'Tela inválida.');
  const ref = c.tenantRef.collection('membros').doc(c.uid);
  const s = await ref.get();
  if (!s.get(`treinamento.vistos.${m.id}.${p.id}`)) await ref.update({ [`treinamento.vistos.${m.id}.${p.id}`]: agora() });
  return { ok: true };
});

export const treinamentoConcluir = chamada('treinamentoConcluir', async (req) => {
  const c = await exigirEmpresa(req);
  const m = exigirModuloDoCurso(c, String(req.data?.modulo || ''));
  const ref = c.tenantRef.collection('membros').doc(c.uid);
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    const e = (s.get('treinamento') || {}) as EstadoTreino, ant = e.modulos?.[m.id];
    const v = telasVistas(m, e.vistos?.[m.id], agora());
    if (!v.ok) throw erro('failed-precondition', v.motivo);
    const r = corrigir(m, req.data?.respostas);
    const curso = CURSO_PAPEL[c.papel] || [];
    const jaAprovado = ant?.aprovado === true;
    const novo = { nota: jaAprovado ? Math.max(r.nota, Number(ant?.nota) || 0) : r.nota, aprovado: jaAprovado || r.aprovado, em: jaAprovado ? Number(ant?.em) || agora() : agora(), versao: m.versao, tentativas: (Number(ant?.tentativas) || 0) + 1 };
    const depois: EstadoTreino = { ...e, modulos: { ...(e.modulos || {}), [m.id]: novo } };
    const faltam = pendentes(depois, curso);
    const fechouCurso = curso.length > 0 && !jaAprovado && r.aprovado && faltam.length === 0;
    const a = fechouCurso ? await prepararAuditoria(db, tx, `tenants/${c.tid}`) : null;
    tx.update(ref, { [`treinamento.modulos.${m.id}`]: novo, ...(fechouCurso ? { 'treinamento.concluidoEm': agora() } : {}) });
    if (a) { a.registrar({ operacao: 'Treinamento concluído', uid: c.uid, nome: c.nome, papel: c.papel, alvo: c.uid, depois: { modulos: curso } }); a.fechar(); }
    return { nota: r.nota, aprovado: r.aprovado, erradas: r.erradas, faltam, vendasLiberadas: faltam.length === 0 };
  });
});

/** Situação do treinamento da equipe (administrador: todas as lojas; gerente: as lojas dele). */
export const treinamentoEquipe = chamada('treinamentoEquipe', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'usuarios.ver');
  const ms = await c.tenantRef.collection('membros').where('status', '==', 'ATIVO').limit(500).get();
  return ms.docs
    .filter((d) => c.escopo === 'todas' || ((d.get('lojas') as string[]) || []).some((l) => c.lojas.includes(l)))
    .map((d) => {
      const curso = CURSO_PAPEL[String(d.get('papel'))] || [], e = (d.get('treinamento') || {}) as EstadoTreino, f = pendentes(e, curso);
      return { uid: d.id, nome: String(d.get('nome') || ''), papel: String(d.get('papel') || ''), exigido: curso.length > 0, concluido: curso.length > 0 && f.length === 0, faltam: nomesModulos(f), concluidoEm: (e as any).concluidoEm || null };
    });
});

/* ===================================== Admin Master ===================================== */

export const treinamentoPlataforma = chamada('treinamentoPlataforma', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const [cfg, links, emp] = await Promise.all([
    CFG.get(), LINKS.orderBy('criadoEm', 'desc').limit(200).get(),
    db.collection('tenants').where('treinamentoLiberado.ate', '>', agora()).limit(100).get().catch(() => null),
  ]);
  return {
    obrigatorio: cfg.get('obrigatorio') !== false, motivo: cfg.get('motivo') || null, alteradoEm: cfg.get('alteradoEm') || null,
    cursos: Object.entries(CURSO_LINK).map(([k, v]) => ({ k, nome: v.nome, modulos: nomesModulos(v.modulos) })),
    empresasLiberadas: (emp?.docs || []).map((d) => ({ tid: d.id, nome: String(d.get('nome') || d.id), ate: Number(d.get('treinamentoLiberado.ate')), motivo: d.get('treinamentoLiberado.motivo') || '' })),
    links: links.docs.map((d) => {
      const x = d.data() as any, cur = CURSO_LINK[x.curso];
      const feitos = (cur?.modulos || []).filter((id) => x.progresso?.modulos?.[id]?.aprovado);
      return { codigo: d.id, nome: x.nome, curso: x.curso, cursoNome: cur?.nome || x.curso, criadoEm: x.criadoEm, expiraEm: x.expiraEm, revogado: !!x.revogado, ultimoAcesso: x.ultimoAcesso || null, concluidos: feitos.length, total: cur?.modulos.length || 0, concluidoEm: x.concluidoEm || null };
    }),
  };
});

export const treinamentoDefinirObrigatorio = chamada('treinamentoDefinirObrigatorio', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const ativo = req.data?.ativo !== false, motivo = texto(req.data?.motivo, 300);
  if (!ativo && !motivo) throw erro('invalid-argument', 'Escreva o motivo para desligar a exigência do treinamento.');
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(CFG), a = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(CFG, { obrigatorio: ativo, motivo: motivo || null, alteradoEm: agora(), alteradoPor: p.nome }, { merge: true });
    a.registrar({ operacao: ativo ? 'Treinamento obrigatório ligado' : 'Treinamento obrigatório desligado', uid: p.uid, nome: p.nome, papel: p.papel, motivo: motivo || null, antes: { obrigatorio: ant.get('obrigatorio') !== false }, depois: { obrigatorio: ativo } });
    a.fechar();
  });
  cache.em = 0;
  return { ok: true };
});

/** Libera as vendas de UMA empresa sem o treinamento por alguns dias (emergência). dias = 0 tira a liberação. */
export const treinamentoLiberarEmpresa = chamada('treinamentoLiberarEmpresa', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const tid = String(req.data?.tid || '').trim(), dias = Math.max(0, Math.min(30, Math.floor(Number(req.data?.dias) || 0))), motivo = texto(req.data?.motivo, 300);
  if (!/^[A-Za-z0-9_-]{3,60}$/.test(tid)) throw erro('invalid-argument', 'Informe a empresa.');
  if (dias > 0 && !motivo) throw erro('invalid-argument', 'Escreva o motivo da liberação.');
  const ref = db.collection('tenants').doc(tid);
  const ate = dias > 0 ? agora() + dias * 864e5 : 0;
  await db.runTransaction(async (tx) => {
    const t = await tx.get(ref); if (!t.exists) throw erro('not-found', 'Empresa não encontrada.');
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.update(ref, { treinamentoLiberado: dias > 0 ? { ate, motivo, por: p.nome, em: agora() } : null });
    a.registrar({ operacao: dias > 0 ? 'Vendas liberadas sem treinamento' : 'Liberação sem treinamento retirada', uid: p.uid, nome: p.nome, papel: p.papel, alvo: tid, motivo: motivo || null, depois: dias > 0 ? { dias, ate } : null });
    a.fechar();
  });
  return { ok: true, ate: ate || null };
});

export const treinamentoLinkCriar = chamada('treinamentoLinkCriar', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const nome = texto(req.data?.nome, 80), curso = String(req.data?.curso || ''), dias = Math.max(1, Math.min(90, Math.floor(Number(req.data?.dias) || 7)));
  if (!nome) throw erro('invalid-argument', 'Escreva o nome de quem vai fazer o treinamento.');
  if (!CURSO_LINK[curso]) throw erro('invalid-argument', 'Escolha o treinamento.');
  const codigo = codigoLink(randomBytes(8)), senha = senhaLink(randomBytes(10)), sal = randomBytes(12).toString('hex');
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.create(LINKS.doc(codigo), { nome, curso, sal, senhaHash: sha(sal + senha), criadoEm: agora(), criadoPor: p.nome, expiraEm: agora() + dias * 864e5, revogado: false, erros: 0, bloqueadoAte: 0, progresso: {} });
    a.registrar({ operacao: 'Link de treinamento criado', uid: p.uid, nome: p.nome, papel: p.papel, alvo: codigo, depois: { nome, curso, dias } });
    a.fechar();
  });
  return { codigo, senha, expiraEm: agora() + dias * 864e5 };
});

export const treinamentoLinkRevogar = chamada('treinamentoLinkRevogar', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const codigo = String(req.data?.codigo || '');
  await db.runTransaction(async (tx) => {
    const ref = LINKS.doc(codigo), s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Link não encontrado.');
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.update(ref, { revogado: true, sessaoHash: null, revogadoEm: agora() });
    a.registrar({ operacao: 'Link de treinamento cancelado', uid: p.uid, nome: p.nome, papel: p.papel, alvo: codigo });
    a.fechar();
  });
  return { ok: true };
});

/* ====================== Página do link (sem login: código + senha) ====================== */

function linkValido(s: FirebaseFirestore.DocumentSnapshot) {
  if (!s.exists || s.get('revogado') === true || Number(s.get('expiraEm')) < agora()) throw erro('permission-denied', 'Link de treinamento inválido, vencido ou cancelado. Peça um novo ao Admin Master.');
}

export const treinamentoLinkAbrir = chamada('treinamentoLinkAbrir', async (req) => {
  const codigo = String(req.data?.codigo || '').trim().toUpperCase(), senha = String(req.data?.senha || '').trim();
  if (!/^TR-[A-Z0-9]{8}$/.test(codigo) || !senha) throw erro('invalid-argument', 'Digite o código e a senha do treinamento.');
  const ref = LINKS.doc(codigo);
  const r = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); linkValido(s);
    if (Number(s.get('bloqueadoAte')) > agora()) throw erro('resource-exhausted', 'Muitas senhas erradas. Tente de novo em 30 minutos.');
    if (sha(String(s.get('sal')) + senha) !== s.get('senhaHash')) {
      const erros = (Number(s.get('erros')) || 0) + 1;
      tx.update(ref, { erros: erros >= 5 ? 0 : erros, bloqueadoAte: erros >= 5 ? agora() + 30 * 6e4 : 0 });
      return { errada: true } as const;
    }
    const token = randomBytes(24).toString('hex');
    tx.update(ref, { erros: 0, sessaoHash: sha(token), sessaoExpira: agora() + 12 * 36e5, ultimoAcesso: agora() });
    return { errada: false, token, nome: String(s.get('nome')), curso: String(s.get('curso')), progresso: s.get('progresso') || {} } as const;
  });
  if (r.errada) throw erro('permission-denied', 'Código ou senha errados.');
  const cur = CURSO_LINK[r.curso];
  return { token: r.token, nome: r.nome, curso: r.curso, cursoNome: cur.nome, modulos: cur.modulos.map((id) => moduloPublico(moduloPorId(id)!)), progresso: r.progresso };
});

async function sessaoLink(req: any) {
  const codigo = String(req.data?.codigo || '').toUpperCase(), token = String(req.data?.token || '');
  if (!/^TR-[A-Z0-9]{8}$/.test(codigo) || !/^[a-f0-9]{48}$/.test(token)) throw erro('unauthenticated', 'Abra o treinamento de novo com o código e a senha.');
  const ref = LINKS.doc(codigo), s = await ref.get(); linkValido(s);
  if (s.get('sessaoHash') !== sha(token) || Number(s.get('sessaoExpira')) < agora()) throw erro('unauthenticated', 'Sessão do treinamento vencida. Abra de novo com o código e a senha.');
  const cur = CURSO_LINK[String(s.get('curso'))];
  const m = moduloPorId(String(req.data?.modulo || ''));
  if (!m || !cur?.modulos.includes(m.id)) throw erro('invalid-argument', 'Módulo inválido.');
  return { ref, s, cur, m };
}

export const treinamentoLinkPasso = chamada('treinamentoLinkPasso', async (req) => {
  const { ref, s, m } = await sessaoLink(req);
  const p = m.passos.find((x) => x.id === String(req.data?.passo || '')); if (!p) throw erro('invalid-argument', 'Tela inválida.');
  if (!s.get(`progresso.vistos.${m.id}.${p.id}`)) await ref.update({ [`progresso.vistos.${m.id}.${p.id}`]: agora() });
  return { ok: true };
});

export const treinamentoLinkConcluir = chamada('treinamentoLinkConcluir', async (req) => {
  const { ref, cur, m } = await sessaoLink(req);
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref), e = (s.get('progresso') || {}) as EstadoTreino, ant = e.modulos?.[m.id];
    const v = telasVistas(m, e.vistos?.[m.id], agora()); if (!v.ok) throw erro('failed-precondition', v.motivo);
    const r = corrigir(m, req.data?.respostas);
    const novo = { nota: ant?.aprovado ? Math.max(r.nota, ant.nota) : r.nota, aprovado: !!ant?.aprovado || r.aprovado, em: agora(), versao: m.versao, tentativas: (Number(ant?.tentativas) || 0) + 1 };
    const faltam = pendentes({ ...e, modulos: { ...(e.modulos || {}), [m.id]: novo } }, cur.modulos);
    tx.update(ref, { [`progresso.modulos.${m.id}`]: novo, ...(faltam.length === 0 && !s.get('concluidoEm') ? { concluidoEm: agora() } : {}) });
    return { nota: r.nota, aprovado: r.aprovado, erradas: r.erradas, faltam };
  });
});
