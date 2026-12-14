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
import { texto, emailValido } from './lib/valida';
import { enviarEmail, emailLigado } from './email';
import {
  CURSO_PAPEL, CURSO_LINK, CURSOS_EQUIPE, MODULOS_EMPRESA, EstadoTreino, moduloPorId, moduloPublico, pendentes, corrigir, telasVistas, senhaLink, codigoLink,
  cursoDoPapel, enderecoLink,
} from './lib/treinamento';
import { desligado } from './lib/recursos';

const CFG = db.collection('plataforma').doc('treinamento');
const LINKS = CFG.collection('links');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
/** Site do treinamento (variável URL_TREINAMENTO do Worker, se um dia mudar de endereço). */
const URL_TREINO = () => String(process.env.URL_TREINAMENTO || 'https://nexumrh.github.io/TREINAMENTO-DATACON/');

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
  // 14/12: o Admin Master desligou o treinamento desta empresa (sem prazo): sem trava de venda e de caixa, e sem o menu
  const desligadoEmpresa = desligado(tt, 'TREINAMENTO') !== null;
  const exigido = exigidoGeral && !teste && !desligadoEmpresa;
  return {
    curso, estado, faltam, exigido: exigido && curso.length > 0, empresaLiberada, liberadoAte: empresaLiberada ? liberadoAte : null, desligadoEmpresa,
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
  // desligado pelo Admin Master: o portal não mostra o treinamento (o andamento fica guardado para quando ligar de novo)
  if (s.desligadoEmpresa) return { papel: c.papel, exigido: false, vendasLiberadas: true, empresaLiberada: false, liberadoAte: null, desligado: true, modulos: [] };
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
    cursos: Object.entries(CURSO_LINK).map(([k, v]) => ({ k, nome: v.nome, modulos: nomesModulos(v.modulos), equipe: CURSOS_EQUIPE.includes(k) })),
    url: URL_TREINO(), emailLigado: emailLigado(),
    empresasLiberadas: (emp?.docs || []).map((d) => ({ tid: d.id, nome: String(d.get('nome') || d.id), ate: Number(d.get('treinamentoLiberado.ate')), motivo: d.get('treinamentoLiberado.motivo') || '' })),
    links: links.docs.map((d) => {
      const x = d.data() as any, cur = CURSO_LINK[x.curso];
      const feitos = (cur?.modulos || []).filter((id) => x.progresso?.modulos?.[id]?.aprovado);
      return { codigo: d.id, nome: x.nome, curso: x.curso, cursoNome: cur?.nome || x.curso, criadoEm: x.criadoEm, expiraEm: x.expiraEm, revogado: !!x.revogado, ultimoAcesso: x.ultimoAcesso || null, concluidos: feitos.length, total: cur?.modulos.length || 0, concluidoEm: x.concluidoEm || null,
        link: enderecoLink(URL_TREINO(), d.id), email: x.email || null, empresaNome: x.empresaNome || null, emailEm: x.emailEm || null, emailErro: x.emailErro || null };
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

interface AlvoLink { nome: string; curso: string; dias: number; email?: string | null; tid?: string | null; uid?: string | null; equipeUid?: string | null; empresaNome?: string | null }
const chaveAlvo = (a: AlvoLink) => (a.tid && a.uid ? `E:${a.tid}:${a.uid}` : a.equipeUid ? `P:${a.equipeUid}` : null);

/** Cria um link com código e senha (a senha só existe na resposta). Um link novo para a mesma pessoa cancela os anteriores dela. */
async function criarLink(p: { uid: string; nome: string; papel: string }, a: AlvoLink) {
  const codigo = codigoLink(randomBytes(8)), senha = senhaLink(randomBytes(10)), sal = randomBytes(12).toString('hex');
  const chave = chaveAlvo(a), expiraEm = agora() + a.dias * 864e5;
  const antigos = chave ? await LINKS.where('alvoChave', '==', chave).limit(20).get().catch(() => null) : null;
  await db.runTransaction(async (tx) => {
    const au = await prepararAuditoria(db, tx, 'plataforma');
    for (const d of antigos?.docs || []) if (d.get('revogado') !== true) tx.update(d.ref, { revogado: true, sessaoHash: null, revogadoEm: agora(), revogadoMotivo: 'Link novo enviado' });
    tx.create(LINKS.doc(codigo), {
      nome: a.nome, curso: a.curso, sal, senhaHash: sha(sal + senha), criadoEm: agora(), criadoPor: p.nome, expiraEm, revogado: false, erros: 0, bloqueadoAte: 0, progresso: {},
      email: a.email || null, tid: a.tid || null, uid: a.uid || null, equipeUid: a.equipeUid || null, empresaNome: a.empresaNome || null, alvoChave: chave,
    });
    au.registrar({ operacao: 'Link de treinamento criado', uid: p.uid, nome: p.nome, papel: p.papel, alvo: codigo, depois: { nome: a.nome, curso: a.curso, dias: a.dias, empresa: a.empresaNome || null } });
    au.fechar();
  });
  return { codigo, senha, expiraEm, link: enderecoLink(URL_TREINO(), codigo) };
}

export const treinamentoLinkCriar = chamada('treinamentoLinkCriar', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const nome = texto(req.data?.nome, 80), curso = String(req.data?.curso || ''), dias = Math.max(1, Math.min(90, Math.floor(Number(req.data?.dias) || 7)));
  if (!nome) throw erro('invalid-argument', 'Escreva o nome de quem vai fazer o treinamento.');
  if (!CURSO_LINK[curso]) throw erro('invalid-argument', 'Escolha o treinamento.');
  return criarLink(p, { nome, curso, dias });
});

/** Pessoas para mandar o link: a equipe SOLUTION (sem tid) ou a equipe ativa de uma empresa (nome, e-mail e papel). */
export const treinamentoPessoas = chamada('treinamentoPessoas', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const tid = String(req.data?.tid || '').trim();
  if (!tid) {
    const eq = await db.collection('plataforma').doc('equipe').collection('usuarios').where('ativo', '==', true).limit(300).get();
    return { pessoas: eq.docs.map((d) => ({ id: d.id, nome: String(d.get('nome') || ''), email: d.get('email') || null, papel: String(d.get('papel') || ''), curso: d.get('papel') === 'OWNER' ? 'MASTER' : 'SOLUTION' })).sort((a, b) => a.nome.localeCompare(b.nome)) };
  }
  if (!/^[A-Za-z0-9_-]{3,60}$/.test(tid)) throw erro('invalid-argument', 'Empresa inválida.');
  const T = db.collection('tenants').doc(tid), [t, ms] = await Promise.all([T.get(), T.collection('membros').where('status', '==', 'ATIVO').limit(500).get()]);
  if (!t.exists) throw erro('not-found', 'Empresa não encontrada.');
  return {
    empresaNome: String(t.get('nome') || tid),
    pessoas: ms.docs.map((d) => {
      const e = (d.get('treinamento') || {}) as EstadoTreino, curso = cursoDoPapel(String(d.get('papel') || ''));
      const faltam = curso ? pendentes(e, CURSO_PAPEL[curso]) : [];
      return { id: d.id, nome: String(d.get('nome') || ''), email: d.get('email') || null, papel: String(d.get('papel') || ''), curso, concluido: !!curso && faltam.length === 0 };
    }).sort((a, b) => a.papel.localeCompare(b.papel) || a.nome.localeCompare(b.nome)),
  };
});

/** Gera um link com senha para cada pessoa escolhida e manda pelo e-mail cadastrado (quando o e-mail automático está ligado). */
export const treinamentoLinkEnviar = chamada('treinamentoLinkEnviar', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const tid = String(req.data?.tid || '').trim(), dias = Math.max(1, Math.min(90, Math.floor(Number(req.data?.dias) || 7)));
  const ids = [...new Set((Array.isArray(req.data?.ids) ? req.data.ids : []).map((x: unknown) => String(x)).filter((x: string) => /^[A-Za-z0-9_-]{6,128}$/.test(x)))].slice(0, 60) as string[];
  const cursoEquipe = String(req.data?.curso || 'SOLUTION'), mandar = req.data?.enviarEmail !== false;
  if (!ids.length) throw erro('invalid-argument', 'Escolha ao menos uma pessoa.');
  if (!tid && !CURSOS_EQUIPE.includes(cursoEquipe)) throw erro('invalid-argument', 'Escolha o treinamento da equipe.');
  if (tid && !/^[A-Za-z0-9_-]{3,60}$/.test(tid)) throw erro('invalid-argument', 'Empresa inválida.');
  const T = tid ? db.collection('tenants').doc(tid) : null, t = T ? await T.get() : null;
  if (T && !t?.exists) throw erro('not-found', 'Empresa não encontrada.');
  const empresaNome = t ? String(t.get('nome') || tid) : null;
  const resultado: { id: string; nome: string; email: string | null; cursoNome: string; codigo?: string; senha?: string; link?: string; expiraEm?: number; emailOk?: boolean; emailErro?: string | null; erro?: string }[] = [];
  for (const id of ids) {
    const d = T ? await T.collection('membros').doc(id).get() : await db.collection('plataforma').doc('equipe').collection('usuarios').doc(id).get();
    const nome = String(d.get('nome') || ''), email = emailValido(String(d.get('email') || '')) ? String(d.get('email')) : null;
    if (!d.exists || (T ? d.get('status') !== 'ATIVO' : d.get('ativo') !== true)) { resultado.push({ id, nome: nome || id, email, cursoNome: '', erro: 'Pessoa não encontrada ou inativa.' }); continue; }
    const curso = T ? cursoDoPapel(String(d.get('papel') || '')) : cursoEquipe;
    if (!curso) { resultado.push({ id, nome, email, cursoNome: '', erro: 'Esse papel não tem treinamento de venda.' }); continue; }
    const cur = CURSO_LINK[curso];
    const l = await criarLink(p, { nome, curso, dias, email, empresaNome, ...(T ? { tid, uid: id } : { equipeUid: id }) });
    let emailOk = false, emailErro: string | null = null;
    if (mandar) {
      if (!email) emailErro = 'Sem e-mail cadastrado.';
      else {
        const corpo = `Olá, ${nome.split(' ')[0] || nome}!\n\nSeu treinamento do DATACON (${cur.nome}${empresaNome ? ' · ' + empresaNome : ''}) está liberado. Ele tem as telas do sistema explicadas com voz e uma prova no fim de cada parte.\n\nAbra: ${l.link}\nCódigo: ${l.codigo}\nSenha: ${l.senha}\n\nO link vale até ${new Date(l.expiraEm).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}.${T ? ' O que você concluir aqui também libera as suas vendas no DATACON.' : ''}\n\nEquipe DATACON`;
        const r = await enviarEmail(email, 'Seu treinamento do DATACON está liberado', corpo, 'treinamento-link');
        emailOk = r.ok; emailErro = r.ok ? null : (r.erro || 'Não enviado').slice(0, 200);
      }
      await LINKS.doc(l.codigo).update({ emailEm: emailOk ? agora() : null, emailErro }).catch(() => null);
    }
    resultado.push({ id, nome, email, cursoNome: cur.nome, ...l, emailOk, emailErro });
  }
  return { resultado, emailLigado: emailLigado() };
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
    // link de alguém da empresa: o que a pessoa já concluiu no sistema vale no link (e vice-versa, na conclusão)
    const progresso = (s.get('progresso') || {}) as EstadoTreino, extra: Record<string, unknown> = {};
    if (s.get('tid') && s.get('uid')) {
      const m = await tx.get(db.collection('tenants').doc(String(s.get('tid'))).collection('membros').doc(String(s.get('uid'))));
      const doSistema = ((m.get('treinamento') || {}) as EstadoTreino).modulos || {};
      for (const [id, v] of Object.entries(doSistema)) if (v?.aprovado && !progresso.modulos?.[id]?.aprovado) {
        progresso.modulos = { ...(progresso.modulos || {}), [id]: v }; extra[`progresso.modulos.${id}`] = v;
      }
    }
    tx.update(ref, { erros: 0, sessaoHash: sha(token), sessaoExpira: agora() + 12 * 36e5, ultimoAcesso: agora(), ...extra });
    return { errada: false, token, nome: String(s.get('nome')), curso: String(s.get('curso')), progresso } as const;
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
    const membro = s.get('tid') && s.get('uid') && MODULOS_EMPRESA.has(m.id) ? db.collection('tenants').doc(String(s.get('tid'))).collection('membros').doc(String(s.get('uid'))) : null;
    const mm = membro ? await tx.get(membro) : null;
    tx.update(ref, { [`progresso.modulos.${m.id}`]: novo, ...(faltam.length === 0 && !s.get('concluidoEm') ? { concluidoEm: agora() } : {}) });
    // aprovado pelo link libera as vendas da pessoa no sistema, como se tivesse feito pelo portal
    if (membro && mm?.exists && novo.aprovado && !mm.get(`treinamento.modulos.${m.id}.aprovado`)) tx.update(membro, { [`treinamento.modulos.${m.id}`]: { ...novo, viaLink: s.id } });
    return { nota: r.nota, aprovado: r.aprovado, erradas: r.erradas, faltam };
  });
});
