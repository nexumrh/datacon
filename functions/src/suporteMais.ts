/**
 * Suporte DATACON (parte 2) e recursos para as empresas:
 *  - Configuração do suporte: prazos (SLA), distribuição automática, motivos de conclusão e régua de cobrança.
 *  - Motor do suporte: distribui os chamados para quem está disponível, redistribui o que passou do prazo e aplica a
 *    régua de cobrança (aviso → bloqueio de vendas → suspensão; libera sozinho quando a mensalidade é paga).
 *    Roda quando um atendente está com o portal aberto (a cada ~1 min) e também pela rotina agendada.
 *  - Base de conhecimento editável (o assistente do chat usa antes de chamar um atendente), IA para o atendente
 *    (resumo e sugestão de resposta), etiquetas.
 *  - Mensalidades das empresas (cobranças).
 *  - Para as empresas: avisos gerais, status do sistema, pesquisa de satisfação (NPS) e exportação dos dados.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, erro, exigirEmpresa, exigirPlataforma, agora, REGIAO } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto, codigoEmpresa } from './lib/valida';
import { Artigo, CATEGORIAS_SUPORTE } from './lib/ajuda';
import { modelo, chat } from './ia';
import { enviarEmail, emailLigado } from './email';
import { chaveDaEmpresa } from './chaves';
import { decifrar } from './lib/cifra';

const CH = db.collection('suporteChamados');
const P = db.collection('plataforma');
const EQUIPE = P.doc('equipe').collection('usuarios');
const EMPRESAS = P.doc('registro').collection('empresas');
const CFG = P.doc('suporteConfig');
const MOTOR = P.doc('suporteMotor');
const BASE = db.collection('baseConhecimento');
const COB = db.collection('cobrancas');
const AVISOS = db.collection('avisosPlataforma');
const STATUS = db.collection('statusSistema').doc('atual');
const NPS = db.collection('nps');
const T = (tid: string) => db.collection('tenants').doc(tid);
const MAX_MSGS = 300, DIA = 864e5, MIN = 60e3;
const protFmt = (p: string) => (/^\d{10}$/.test(p || '') ? `${p.slice(0, 4)}.${p.slice(4)}` : p);
const primeiro = (n: string) => String(n || '').trim().split(/\s+/)[0] || '';
const brl = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (ms: number) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('/');

// ================================================================================================= configuração
export const MOTIVOS_PADRAO = ['Dúvida de uso do sistema', 'Acesso e senha', 'Caixa e recebimento', 'Venda e orçamento', 'Estoque e IMEI', 'Impressora e etiquetas', 'Nota fiscal', 'Cancelamento', 'Erro do sistema', 'Financeiro e mensalidade', 'Outro'];
export interface ConfigSuporte {
  slaPrimeiraMin: number; slaResolverHoras: number; autoDistribuir: boolean; maxPorAtendente: number; motivos: string[];
  cobranca: { ligado: boolean; avisarDias: number; bloquearVendasDias: number; suspenderDias: number; diaGerar: number };
}
const PADRAO: ConfigSuporte = { slaPrimeiraMin: 15, slaResolverHoras: 4, autoDistribuir: true, maxPorAtendente: 6, motivos: MOTIVOS_PADRAO, cobranca: { ligado: false, avisarDias: 1, bloquearVendasDias: 10, suspenderDias: 30, diaGerar: 1 } };
export async function configSuporte(): Promise<ConfigSuporte> {
  const s = await CFG.get(), d = s.data() || {};
  return { ...PADRAO, ...d, cobranca: { ...PADRAO.cobranca, ...(d.cobranca || {}) }, motivos: Array.isArray(d.motivos) && d.motivos.length ? d.motivos : MOTIVOS_PADRAO } as ConfigSuporte;
}
export const lerConfigSuporte = chamada('lerConfigSuporte', async (req) => { await exigirPlataforma(req, ['OWNER', 'SUPORTE']); return configSuporte(); });
export const salvarConfigSuporte = chamada('salvarConfigSuporte', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), d = req.data || {}, n = (v: any, min: number, max: number, pad: number) => Math.min(max, Math.max(min, Math.round(Number(v)) || pad));
  const c = d.cobranca || {};
  const cfg: ConfigSuporte = {
    slaPrimeiraMin: n(d.slaPrimeiraMin, 2, 240, 15), slaResolverHoras: n(d.slaResolverHoras, 1, 240, 4), autoDistribuir: d.autoDistribuir !== false, maxPorAtendente: n(d.maxPorAtendente, 1, 50, 6),
    motivos: (Array.isArray(d.motivos) ? d.motivos : MOTIVOS_PADRAO).map((x: any) => texto(x, 60)).filter(Boolean).slice(0, 30),
    cobranca: { ligado: c.ligado === true, avisarDias: n(c.avisarDias, 0, 60, 1), bloquearVendasDias: n(c.bloquearVendasDias, 1, 120, 10), suspenderDias: n(c.suspenderDias, 1, 180, 30), diaGerar: n(c.diaGerar, 1, 28, 1) },
  };
  if (cfg.cobranca.suspenderDias <= cfg.cobranca.bloquearVendasDias) throw erro('invalid-argument', 'A suspensão precisa vir depois do bloqueio de vendas.');
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(CFG), a = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(CFG, { ...cfg, atualizadoEm: agora(), atualizadoPor: p.nome });
    a.registrar({ operacao: 'Configuração do suporte e da cobrança alterada', uid: p.uid, nome: p.nome, papel: p.papel, antes: ant.data() || null, depois: cfg });
    a.fechar();
  });
  return { ok: true };
});

// ================================================================================================= atribuição
export const saudacao = (nomeUsuario: string, a: { nome: string; matricula: string }, protocolo: string) =>
  `Olá, ${primeiro(nomeUsuario)}! Meu nome é ${a.nome}, matrícula ${a.matricula}, do Suporte DATACON. Já estou com o seu atendimento (protocolo ${protFmt(protocolo)}). Como posso ajudar?`;
export const assinatura = (a: { nome: string; matricula: string }) => `${a.nome} · Matrícula ${a.matricula}`;

// ================================================================================================= motor do suporte
const disponivel = (u: FirebaseFirestore.DocumentSnapshot) => u.get('ativo') === true && u.get('presenca') === 'disponivel' && agora() - (Number(u.get('presencaEm')) || 0) < 3 * MIN;
const ultimaDoUsuario = (msgs: any[]) => { const u = [...(msgs || [])].reverse().find((m) => m.de === 'user' || m.de === 'atendente'); return u?.de === 'user' ? Number(u.em) || 0 : 0; };

/** Distribui a fila e redistribui o que passou do prazo. Retorna quantos chamados mudaram de mãos. */
async function motorFila(cfg: ConfigSuporte) {
  const [eq, abertos] = await Promise.all([EQUIPE.where('ativo', '==', true).get(), CH.where('status', '==', 'HUMANO').limit(300).get()]);
  const disp = eq.docs.filter(disponivel);
  const carga = new Map<string, number>(disp.map((u) => [u.id, 0]));
  for (const c of abertos.docs) { const uid = c.get('atendente.uid'); if (uid && carga.has(uid)) carga.set(uid, carga.get(uid)! + 1); }
  const escolher = (exceto?: string) => [...carga.entries()].filter(([uid, n]) => uid !== exceto && n < cfg.maxPorAtendente).sort((a, b) => a[1] - b[1])[0]?.[0] || null;
  const lim = cfg.slaPrimeiraMin * MIN;
  let mudou = 0;
  const fila = abertos.docs.sort((a, b) => (a.get('encaminhadoEm') || a.get('atualizadoEm')) - (b.get('encaminhadoEm') || b.get('atualizadoEm')));
  for (const c of fila) {
    const at = c.get('atendente'), esperando = ultimaDoUsuario(c.get('msgs')), espera = esperando ? agora() - esperando : 0;
    const atual = at?.uid ? eq.docs.find((u) => u.id === at.uid) : null;
    let destino: string | null = null, motivo = '';
    if (!at?.uid) { if (cfg.autoDistribuir) { destino = escolher(); motivo = 'distribuição automática'; } }
    else if (espera > lim && (!atual || !disponivel(atual))) { destino = escolher(at.uid); motivo = `passou do prazo (${cfg.slaPrimeiraMin} min) e ${atual?.get('nome') || 'o atendente'} não está disponível`; }
    else if (espera > 2 * lim) { destino = escolher(at.uid); motivo = `passou do dobro do prazo sem resposta de ${at.nome}`; }
    // marca o prazo estourado (aparece em vermelho e no Admin Master)
    if (esperando && espera > lim && !c.get('slaEstouradoEm')) await c.ref.update({ slaEstouradoEm: agora() }).catch(() => null);
    if (!destino) continue;
    const u = eq.docs.find((x) => x.id === destino)!, ag = { uid: u.id, nome: String(u.get('nome') || ''), matricula: String(u.get('matricula') || 'SUP') };
    const ok = await db.runTransaction(async (tx) => {
      const s = await tx.get(c.ref); if (!s.exists || s.get('status') !== 'HUMANO') return false;
      if ((s.get('atendente.uid') || null) !== (at?.uid || null)) return false; // alguém mexeu no meio
      const msgs = [...(s.get('msgs') || [])], nRef = c.ref.collection('interno').doc('notas'), n = await tx.get(nRef);
      if (at?.uid) msgs.push({ de: 'atendente', t: `Para agilizar, o seu atendimento passou para ${ag.nome}, matrícula ${ag.matricula}.`, em: agora(), por: 'Suporte DATACON', auto: true });
      msgs.push({ de: 'atendente', t: saudacao(s.get('nome'), ag, s.get('protocolo')), em: agora() + 1, por: assinatura(ag), auto: true });
      tx.update(c.ref, { atendente: { ...ag, em: agora() }, assumidoEm: s.get('assumidoEm') || agora(), naoLidoEquipe: true, naoLidoUsuario: true, atualizadoEm: agora(), msgs: msgs.slice(-MAX_MSGS), ...(at?.uid ? { redistribuidoEm: agora() } : {}) });
      tx.set(nRef, { itens: [...(n.get('itens') || []), { t: `Atribuído a ${ag.nome} (${ag.matricula}) pelo sistema: ${motivo}.`, em: agora(), por: 'Sistema', acao: true }].slice(-200) });
      return true;
    });
    if (ok) { carga.set(destino, (carga.get(destino) || 0) + 1); if (at?.uid && carga.has(at.uid)) carga.set(at.uid, Math.max(0, carga.get(at.uid)! - 1)); mudou++; }
  }
  return mudou;
}

/** Régua de cobrança: aviso, bloqueio de vendas e suspensão automáticos por atraso. */
async function motorCobranca(cfg: ConfigSuporte) {
  if (!cfg.cobranca.ligado) return 0;
  await gerarMensalidadesDoMes(cfg).catch(() => null);
  const abertas = await COB.where('situacao', '==', 'ABERTA').limit(500).get();
  const porEmpresa = new Map<string, FirebaseFirestore.QueryDocumentSnapshot[]>();
  for (const c of abertas.docs) if (Number(c.get('vencimento')) < agora()) porEmpresa.set(c.get('tid'), [...(porEmpresa.get(c.get('tid')) || []), c]);
  let n = 0;
  for (const [tid, cobs] of porEmpresa) {
    const dias = Math.max(...cobs.map((c) => Math.floor((agora() - Number(c.get('vencimento'))) / DIA))), total = cobs.reduce((s, c) => s + (Number(c.get('valor')) || 0), 0);
    const [t, e] = await Promise.all([T(tid).get(), EMPRESAS.doc(tid).get()]); if (!t.exists) continue;
    const motivo = `Falta de pagamento: ${cobs.length} mensalidade(s) em atraso (${brl(total)}), há ${dias} dia(s)`;
    const passo = dias >= cfg.cobranca.suspenderDias ? 'SUSPENDER' : dias >= cfg.cobranca.bloquearVendasDias ? 'BLOQUEAR' : dias >= cfg.cobranca.avisarDias ? 'AVISAR' : null;
    if (!passo) continue;
    const jaAvisou = cobs.every((c) => Number(c.get('avisadoEm')) > agora() - 3 * DIA);
    if (passo === 'AVISAR' && jaAvisou) continue;
    if (passo === 'BLOQUEAR' && t.get('bloqueioVendas')?.ativo) continue;
    if (passo === 'SUSPENDER' && t.get('situacao') === 'SUSPENSA') continue;
    await db.runTransaction(async (tx) => {
      const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
      if (passo === 'BLOQUEAR' || passo === 'SUSPENDER') tx.update(T(tid), { bloqueioVendas: { ativo: true, motivo, categoria: 'FALTA_PAGAMENTO', em: agora(), por: 'Cobrança automática', auto: true } });
      if (passo === 'SUSPENDER') { tx.update(T(tid), { situacao: 'SUSPENSA' }); tx.update(EMPRESAS.doc(tid), { situacao: 'SUSPENSA', situacaoMotivo: motivo, situacaoEm: agora(), situacaoAuto: true }); }
      if (e.exists) tx.update(EMPRESAS.doc(tid), { 'assinatura.situacao': 'ATRASADA' });
      for (const c of cobs) tx.update(c.ref, { avisadoEm: agora(), ultimoPasso: passo });
      const op = passo === 'SUSPENDER' ? 'Empresa suspensa pela cobrança automática' : passo === 'BLOQUEAR' ? 'Vendas bloqueadas pela cobrança automática' : 'Aviso de mensalidade em atraso';
      aP.registrar({ operacao: op, uid: 'sistema', nome: 'Cobrança automática', papel: 'PLATAFORMA', alvo: tid, motivo });
      aT.registrar({ operacao: op, uid: 'sistema', nome: 'Cobrança automática DATACON', papel: 'PLATAFORMA', alvo: tid, motivo });
      notificar(tx, tid, 'ADMIN', 'SITUACAO_EMPRESA', passo === 'AVISAR' ? `Mensalidade do DATACON em atraso (${brl(total)}). Regularize para evitar o bloqueio das vendas em ${Math.max(0, cfg.cobranca.bloquearVendasDias - dias)} dia(s).`
        : passo === 'BLOQUEAR' ? `As vendas foram bloqueadas por falta de pagamento (${brl(total)} em atraso). Pague a mensalidade para liberar na hora.` : `O DATACON foi suspenso por falta de pagamento (${brl(total)} em atraso). Fale com o Suporte DATACON.`);
      aP.fechar(); aT.fechar();
    });
    const email = e.get('responsavelEmail');
    if (email && emailLigado() && passo !== 'SUSPENDER') await enviarEmail(email, passo === 'AVISAR' ? 'Mensalidade do DATACON em atraso' : 'Vendas bloqueadas no DATACON', `Olá, ${primeiro(e.get('responsavelNome'))}!\n\n${passo === 'AVISAR' ? 'Identificamos mensalidade em atraso' : 'As vendas da sua empresa foram bloqueadas por mensalidade em atraso'}: ${cobs.map((c) => `${c.get('descricao')} — ${brl(c.get('valor'))}, vencida em ${dataBR(c.get('vencimento'))}`).join('; ')}.\n\nAssim que o pagamento for confirmado, ${passo === 'AVISAR' ? 'tudo continua normalmente' : 'as vendas são liberadas na hora'}. Dúvidas: chat do Suporte DATACON, dentro do sistema.`, 'cobranca').catch(() => null);
    n++;
  }
  return n;
}

/** Roda o motor no máximo uma vez a cada 50 s (fila) e uma vez por hora (cobrança). */
export async function rodarMotor(forcar = false) {
  const m = await MOTOR.get(), cfg = await configSuporte(), r: any = {};
  if (forcar || agora() - (Number(m.get('filaEm')) || 0) > 50e3) { await MOTOR.set({ filaEm: agora() }, { merge: true }); r.fila = await motorFila(cfg).catch((e) => String(e?.message || e)); }
  if (forcar || agora() - (Number(m.get('cobrancaEm')) || 0) > 3600e3) { await MOTOR.set({ cobrancaEm: agora() }, { merge: true }); r.cobranca = await motorCobranca(cfg).catch((e) => String(e?.message || e)); }
  return r;
}
export const suporteMotorAgendado = onSchedule({ schedule: 'every 5 minutes', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => { await rodarMotor(); });
export const rodarMotorSuporte = chamada('rodarMotorSuporte', async (req) => { await exigirPlataforma(req, ['OWNER']); return rodarMotor(true); });

// ================================================================================================= etiquetas
export const etiquetarChamado = chamada('etiquetarChamado', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const etiquetas = (Array.isArray(req.data?.etiquetas) ? req.data.etiquetas : []).map((x: any) => texto(x, 30)).filter(Boolean).slice(0, 8);
  await CH.doc(String(req.data?.id || '')).update({ etiquetas });
  return { ok: true };
});

// ================================================================================================= base de conhecimento
let cacheBase: { em: number; itens: Artigo[] } | null = null;
/** Artigos ativos da base editável (o assistente do chat usa antes dos artigos fixos). Cache de 5 minutos. */
export async function artigosDaBase(): Promise<Artigo[]> {
  if (cacheBase && agora() - cacheBase.em < 5 * MIN) return cacheBase.itens;
  try {
    const s = await BASE.where('ativo', '==', true).limit(300).get();
    cacheBase = { em: agora(), itens: s.docs.map((d) => ({ id: 'kb_' + d.id, titulo: String(d.get('titulo') || ''), texto: String(d.get('texto') || ''), palavras: (d.get('palavras') || []) as string[] })) };
  } catch { cacheBase = { em: agora(), itens: [] }; }
  return cacheBase.itens;
}
export const salvarArtigoBase = chamada('salvarArtigoBase', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {};
  const art = { titulo: texto(d.titulo, 120), texto: String(d.texto || '').slice(0, 6000).trim(), categoria: d.categoria in CATEGORIAS_SUPORTE ? d.categoria : 'FUNCIONALIDADE', ativo: d.ativo !== false,
    palavras: (Array.isArray(d.palavras) ? d.palavras : String(d.palavras || '').split(',')).map((x: any) => texto(x, 40).toLowerCase()).filter((x: string) => x.length >= 3).slice(0, 25), atualizadoEm: agora(), atualizadoPor: p.nome };
  if (art.titulo.length < 4 || art.texto.length < 10) throw erro('invalid-argument', 'Escreva o título e o texto do artigo.');
  if (!art.palavras.length) throw erro('invalid-argument', 'Informe palavras-chave (separadas por vírgula) para o assistente achar o artigo.');
  const ref = d.id ? BASE.doc(String(d.id)) : BASE.doc();
  await ref.set(d.id ? art : { ...art, criadoEm: agora(), criadoPor: p.nome, usos: 0 }, { merge: true });
  cacheBase = null;
  return { id: ref.id };
});
export const excluirArtigoBase = chamada('excluirArtigoBase', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  await BASE.doc(String(req.data?.id || '')).delete(); cacheBase = null;
  return { ok: true };
});

// ================================================================================================= IA do atendente
/** Resumo da conversa ou sugestão de resposta, pelo provedor de IA da plataforma. Não manda CPF nem telefone. */
export const iaSuporte = chamada('iaSuporte', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const s = await CH.doc(String(req.data?.id || '')).get(); if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
  const m = await modelo(); if (!m) throw erro('failed-precondition', 'O provedor de IA não está configurado (Admin Master → Provedor de IA).');
  const limpa = (t: string) => String(t || '').replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, '[CPF]').replace(/\(?\d{2}\)?\s?9?\d{4}-?\d{4}/g, '[telefone]').slice(0, 1200);
  const conversa = (s.get('msgs') || []).slice(-40).map((x: any) => `${x.de === 'user' ? 'USUÁRIO' : x.de === 'bot' ? 'ASSISTENTE' : 'ATENDENTE'}: ${limpa(x.t)}`).join('\n');
  const base = (await artigosDaBase()).slice(0, 40).map((a) => `- ${a.titulo}: ${a.texto.slice(0, 300)}`).join('\n');
  const contexto = `Sistema: DATACON (vendas de celulares, caixa, estoque com IMEI, clientes, notas fiscais, Minhas Metas). Usuário: ${s.get('nome')} (${s.get('papel')}) da empresa ${s.get('empresaNome')}. Assunto: ${s.get('assunto')}.`;
  const modo = req.data?.modo === 'sugestao' ? 'sugestao' : 'resumo';
  const sistema = modo === 'resumo'
    ? 'Você ajuda a equipe do Suporte DATACON. Resuma o atendimento em português do Brasil, em até 6 linhas: 1) o que a pessoa precisa; 2) o que já foi feito; 3) humor da pessoa (calma, impaciente ou irritada) e se falou em cancelar; 4) próximo passo sugerido. Não invente fatos.'
    : `Você escreve respostas para o atendente do Suporte DATACON mandar ao usuário. Português do Brasil, educado, direto, no máximo 6 linhas, com passo a passo numerado quando for instrução. Use os artigos da base quando servirem. Não prometa prazos nem devoluções de dinheiro. Não peça senha. Se não souber, sugira encaminhar à equipe técnica.\n\nArtigos da base:\n${base || '(nenhum)'}`;
  let t: string;
  try { t = (await chat(m, sistema, `${contexto}\n\nConversa:\n${conversa}`)).trim(); } catch (e: any) { throw erro('failed-precondition', `A IA não respondeu (${e?.message || e}). Tente de novo.`); }
  return { texto: t, modo };
});

// ================================================================================================= mensalidades (cobranças)
const competenciaDe = (ms: number) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 7);
/** Gera as mensalidades do mês das empresas com assinatura (idempotente: uma por empresa e mês). */
async function gerarMensalidadesDoMes(cfg: ConfigSuporte, competencia = competenciaDe(agora()), forcar = false) {
  const hoje = new Date(agora() - 3 * 3600e3);
  if (!forcar && hoje.getUTCDate() < cfg.cobranca.diaGerar) return 0;
  const [ano, mes] = competencia.split('-').map(Number);
  const es = await EMPRESAS.limit(1000).get();
  let n = 0;
  for (const e of es.docs) {
    const a = e.get('assinatura') || {}, valor = Number(a.valor) || 0;
    if (!['EM_DIA', 'PENDENTE', 'ATRASADA'].includes(a.situacao) || valor <= 0 || e.get('situacao') === 'CANCELADA') continue;
    const ref = COB.doc(`${e.id}_${competencia}`);
    const venc = Date.UTC(ano, mes - 1, Math.min(28, Number(a.diaVencimento) || 10), 23 + 3, 59);
    const criou = await db.runTransaction(async (tx) => { const s = await tx.get(ref); if (s.exists) return false;
      tx.create(ref, { tid: e.id, empresaNome: e.get('nomeFantasia') || e.get('razaoSocial') || e.id, empresaCodigo: e.get('codigo') || codigoEmpresa(e.id), competencia, descricao: `Mensalidade ${String(mes).padStart(2, '0')}/${ano} · ${e.get('plano') || 'DATACON'}`, valor, vencimento: venc, situacao: 'ABERTA', criadoEm: agora(), criadoPor: 'Sistema', automatica: true });
      return true; });
    if (criou) n++;
  }
  return n;
}
export const gerarMensalidades = chamada('gerarMensalidades', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const comp = /^\d{4}-\d{2}$/.test(String(req.data?.competencia || '')) ? String(req.data.competencia) : competenciaDe(agora());
  return { criadas: await gerarMensalidadesDoMes(await configSuporte(), comp, true), competencia: comp };
});
/** Lança (ou edita) uma cobrança avulsa ou mensalidade. */
export const salvarCobranca = chamada('salvarCobranca', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {}, tid = String(d.tid || '');
  const valor = Math.round((Number(d.valor) || 0) * 100) / 100, venc = Number(d.vencimento), descricao = texto(d.descricao, 120);
  if (valor <= 0 || !venc || descricao.length < 3) throw erro('invalid-argument', 'Informe descrição, valor e vencimento.');
  const e = await EMPRESAS.doc(tid).get(); if (!e.exists) throw erro('not-found', 'Empresa não encontrada.');
  const ref = d.id ? COB.doc(String(d.id)) : COB.doc();
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (d.id && (!s.exists || s.get('situacao') !== 'ABERTA')) throw erro('failed-precondition', 'Só cobranças em aberto podem ser alteradas.');
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(ref, { tid, empresaNome: e.get('nomeFantasia') || e.get('razaoSocial') || tid, empresaCodigo: e.get('codigo') || codigoEmpresa(tid), competencia: competenciaDe(venc), descricao, valor, vencimento: venc, situacao: 'ABERTA', atualizadoEm: agora(), ...(d.id ? {} : { criadoEm: agora(), criadoPor: p.nome }) }, { merge: true });
    a.registrar({ operacao: d.id ? 'Cobrança alterada' : 'Cobrança lançada', uid: p.uid, nome: p.nome, papel: p.papel, alvo: tid, depois: { descricao, valor, vencimento: venc } });
    a.fechar();
  });
  return { id: ref.id };
});
/** Baixa (pagamento) ou cancelamento. Pagou tudo: libera sozinho o que a cobrança automática bloqueou. */
export const baixarCobranca = chamada('baixarCobranca', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {}, ref = COB.doc(String(d.id || '')), cancelar = d.cancelar === true;
  const forma = texto(d.forma, 40) || 'PIX', obs = texto(d.obs, 200);
  if (cancelar && obs.length < 3) throw erro('invalid-argument', 'Informe o motivo do cancelamento.');
  const tid = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Cobrança não encontrada.');
    if (s.get('situacao') !== 'ABERTA') throw erro('failed-precondition', 'Esta cobrança não está em aberto.');
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.update(ref, cancelar ? { situacao: 'CANCELADA', canceladaEm: agora(), canceladaPor: p.nome, obs } : { situacao: 'PAGA', pagoEm: Number(d.pagoEm) || agora(), forma, baixadaPor: p.nome, obs });
    a.registrar({ operacao: cancelar ? 'Cobrança cancelada' : 'Pagamento de cobrança registrado', uid: p.uid, nome: p.nome, papel: p.papel, alvo: s.get('tid'), depois: { descricao: s.get('descricao'), valor: s.get('valor'), forma }, motivo: obs || undefined });
    a.fechar();
    return s.get('tid') as string;
  });
  // ainda tem atraso? se não, desfaz o que a cobrança automática fez
  const resto = (await COB.where('tid', '==', tid).get()).docs.filter((c) => c.get('situacao') === 'ABERTA' && Number(c.get('vencimento')) < agora());
  let liberou = false;
  if (!resto.length) {
    liberou = await db.runTransaction(async (tx) => {
      const [t, e] = await Promise.all([tx.get(T(tid)), tx.get(EMPRESAS.doc(tid))]);
      const vendasAuto = !!t.get('bloqueioVendas')?.auto, suspAuto = t.get('situacao') === 'SUSPENSA' && !!e.get('situacaoAuto');
      const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
      if (vendasAuto) tx.update(T(tid), { bloqueioVendas: null });
      if (suspAuto) { tx.update(T(tid), { situacao: 'ATIVA' }); tx.update(EMPRESAS.doc(tid), { situacao: 'ATIVA', situacaoAuto: false, situacaoMotivo: 'Pagamento confirmado', situacaoEm: agora() }); }
      if (e.exists && ['ATRASADA', 'PENDENTE'].includes(e.get('assinatura')?.situacao)) tx.update(EMPRESAS.doc(tid), { 'assinatura.situacao': 'EM_DIA' });
      if (vendasAuto || suspAuto) {
        const op = suspAuto ? 'Empresa reativada: pagamento confirmado' : 'Vendas liberadas: pagamento confirmado';
        aP.registrar({ operacao: op, uid: p.uid, nome: p.nome, papel: p.papel, alvo: tid }); aT.registrar({ operacao: op, uid: 'sistema', nome: 'Cobrança automática DATACON', papel: 'PLATAFORMA', alvo: tid });
        notificar(tx, tid, 'ADMIN', 'SITUACAO_EMPRESA', 'Pagamento confirmado. Obrigado! Tudo liberado no DATACON.');
      }
      aP.fechar(); aT.fechar();
      return vendasAuto || suspAuto;
    });
  }
  return { ok: true, liberou };
});
/** Cobranças de uma empresa (ficha do suporte) ou visão geral (Admin Master). */
export const listarCobrancas = chamada('listarCobrancas', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const tid = String(req.data?.tid || '');
  const s = tid ? await COB.where('tid', '==', tid).get() : await COB.where('situacao', '==', String(req.data?.situacao || 'ABERTA')).limit(500).get();
  const itens = s.docs.map((d) => ({ id: d.id, ...d.data(), diasAtraso: d.get('situacao') === 'ABERTA' && d.get('vencimento') < agora() ? Math.floor((agora() - d.get('vencimento')) / DIA) : 0 })).sort((a: any, b: any) => b.vencimento - a.vencimento);
  return { itens: itens.slice(0, 300) };
});

// ================================================================================================= avisos e status
const TIPOS_AVISO = ['INFO', 'NOVIDADE', 'ALERTA', 'MANUTENCAO'], PORTAIS = ['admin', 'gerente', 'vendedor', 'caixa'];
export const salvarAvisoPlataforma = chamada('salvarAvisoPlataforma', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), d = req.data || {};
  const av = { titulo: texto(d.titulo, 80), texto: texto(d.texto, 400), tipo: TIPOS_AVISO.includes(d.tipo) ? d.tipo : 'INFO', inicio: Number(d.inicio) || agora(), fim: Number(d.fim) || agora() + 7 * DIA,
    portais: (Array.isArray(d.portais) ? d.portais : PORTAIS).filter((x: string) => PORTAIS.includes(x)), ativo: d.ativo !== false, link: /^https:\/\//.test(String(d.link || '')) ? String(d.link).slice(0, 300) : null, atualizadoEm: agora(), por: p.nome };
  if (av.titulo.length < 3) throw erro('invalid-argument', 'Escreva o título do aviso.');
  if (!av.portais.length) throw erro('invalid-argument', 'Escolha ao menos um portal.');
  if (av.fim <= av.inicio) throw erro('invalid-argument', 'O fim precisa ser depois do início.');
  const ref = d.id ? AVISOS.doc(String(d.id)) : AVISOS.doc();
  await ref.set(d.id ? av : { ...av, criadoEm: agora() }, { merge: true });
  return { id: ref.id };
});
export const excluirAvisoPlataforma = chamada('excluirAvisoPlataforma', async (req) => { await exigirPlataforma(req, ['OWNER']); await AVISOS.doc(String(req.data?.id || '')).delete(); return { ok: true }; });

const COMP = ['servidor', 'caixa', 'fiscal', 'metas', 'email'];
export const salvarStatusSistema = chamada('salvarStatusSistema', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {}, comp: Record<string, string> = {};
  for (const k of COMP) comp[k] = ['OK', 'INSTAVEL', 'FORA', 'MANUTENCAO'].includes(d.componentes?.[k]) ? d.componentes[k] : 'OK';
  const ant = await STATUS.get(), incidente = texto(d.mensagem, 300);
  const hist = [...(ant.get('historico') || [])];
  if (incidente && incidente !== ant.get('mensagem')) hist.unshift({ em: agora(), mensagem: incidente, por: p.nome, componentes: comp });
  await STATUS.set({ componentes: comp, mensagem: incidente, atualizadoEm: agora(), por: p.nome, historico: hist.slice(0, 20) });
  return { ok: true };
});
/** Teste rápido do servidor e do banco (para a página de status). Não precisa de login. */
export const pingSistema = chamada('pingSistema', async () => {
  const t0 = agora(); await STATUS.get();
  return { ok: true, em: agora(), bancoMs: agora() - t0 };
});

// ================================================================================================= NPS
const mesAtual = () => competenciaDe(agora());
export const responderNps = chamada('responderNps', async (req) => {
  const c = await exigirEmpresa(req), nota = Math.round(Number(req.data?.nota));
  if (!['ADMIN', 'FINANCEIRO', 'GERENTE'].includes(c.papel)) throw erro('permission-denied', 'A pesquisa é para administradores e gerentes.');
  const adiar = req.data?.adiar === true;
  if (!adiar && !(nota >= 0 && nota <= 10)) throw erro('invalid-argument', 'Escolha uma nota de 0 a 10.');
  const ref = NPS.doc(`${c.tid}_${mesAtual()}_${c.uid}`);
  await ref.set(adiar ? { tid: c.tid, uid: c.uid, mes: mesAtual(), adiadoEm: agora() } : { tid: c.tid, uid: c.uid, mes: mesAtual(), nota, comentario: texto(req.data?.comentario, 600), nome: c.nome, papel: c.papel, empresaNome: c.empresaNome, empresaCodigo: codigoEmpresa(c.tid), em: agora() }, { merge: true });
  return { ok: true };
});
export const resultadoNps = chamada('resultadoNps', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const s = await NPS.orderBy('em', 'desc').limit(1000).get();
  return { itens: s.docs.filter((d) => typeof d.get('nota') === 'number').map((d) => ({ id: d.id, ...d.data() })) };
});

// ================================================================================================= exportação dos dados da empresa
const TIPOS_EXPORT: Record<string, string> = { vendas: 'Vendas', clientes: 'Clientes', aparelhos: 'Estoque de aparelhos', acessorios: 'Capas, películas e acessórios' };
/** Administrador baixa os dados da empresa em planilha (portabilidade, LGPD). Cada exportação fica na auditoria. */
export const exportarDados = chamada('exportarDados', async (req) => {
  const c = await exigirEmpresa(req), tipo = String(req.data?.tipo || '');
  if (!['ADMIN'].includes(c.papel)) throw erro('permission-denied', 'Só o administrador da empresa exporta os dados.');
  if (!(tipo in TIPOS_EXPORT)) throw erro('invalid-argument', 'Tipo inválido.');
  const de = Number(req.data?.de) || 0, ate = Number(req.data?.ate) || agora() + DIA;
  const fd = (ms: number) => (ms ? new Date(ms - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') : '');
  let colunas: string[] = [], linhas: any[][] = [];
  if (tipo === 'vendas') {
    const s = await c.tenantRef.collection('vendas').where('criadoEm', '>=', de).where('criadoEm', '<=', ate).orderBy('criadoEm', 'desc').limit(20000).get();
    colunas = ['Protocolo', 'Data', 'Tipo', 'Situação', 'Loja', 'Vendedor', 'Cliente', 'Itens', 'Total', 'Valor pago', 'Formas de pagamento'];
    linhas = s.docs.map((v) => [v.get('protocolo'), fd(v.get('criadoEm')), v.get('tipo'), v.get('status'), v.get('lojaNome'), v.get('vendedorNome'), v.get('clienteNome') || '', (v.get('itens') || []).map((i: any) => `${i.qtd || 1}x ${i.descricao || i.codigo}`).join(' | '), Number(v.get('total')) || 0, Number(v.get('valorPago')) || 0, [...new Set((v.get('pagamentos') || []).map((p: any) => p.forma))].join(', ')]);
  } else if (tipo === 'clientes') {
    const [s, k] = await Promise.all([c.tenantRef.collection('clientes').limit(20000).get(), chaveDaEmpresa(c.tid)]);
    colunas = ['Nome', 'CPF', 'Celular', 'Telefone', 'E-mail', 'Nascimento', 'Cidade', 'UF', 'Cadastro'];
    linhas = s.docs.filter((x) => !x.get('anonimizado')).map((x) => { let p: any = {}; try { p = decifrar(k, x.get('dados')) || {}; } catch { p = {}; } return [x.get('nome'), p.cpf || x.get('cpfMasc') || '', p.celular || '', p.telefone || '', p.email || '', p.nascimento || '', p.endereco?.cidade || '', p.endereco?.uf || '', fd(x.get('criadoEm'))]; });
  } else if (tipo === 'aparelhos') {
    const s = await c.tenantRef.collection('aparelhos').limit(20000).get();
    colunas = ['Código', 'Marca', 'Modelo', 'Cor', 'Capacidade', 'IMEI', 'IMEI 2', 'Situação', 'Loja', 'Preço de venda', 'Entrada'];
    linhas = s.docs.map((a) => [a.get('codigo'), a.get('marca'), a.get('modelo'), a.get('cor') || '', a.get('capacidade') || '', a.get('imei') || '', a.get('imei2') || '', a.get('status'), a.get('lojaNome') || '', Number(a.get('preco')) || 0, fd(a.get('entradaEm'))]);
  } else {
    const [s, sal] = await Promise.all([c.tenantRef.collection('acessorios').limit(20000).get(), c.tenantRef.collection('saldos').limit(50000).get()]);
    const qtd = new Map<string, number>(); for (const x of sal.docs) qtd.set(x.get('acessorioId'), (qtd.get(x.get('acessorioId')) || 0) + (Number(x.get('qtd')) || 0));
    colunas = ['Código', 'Tipo', 'Descrição', 'Marca', 'Modelo compatível', 'Cor', 'Código de barras', 'Preço', 'Quantidade (todas as lojas)'];
    linhas = s.docs.map((a) => [a.get('codigo'), a.get('tipo'), a.get('descricao') || a.get('tipoProduto') || '', a.get('marca') || '', a.get('modeloCompativel') || '', a.get('cor') || '', a.get('codigoBarras') || '', Number(a.get('preco')) || 0, qtd.get(a.id) || 0]);
  }
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    a.registrar({ operacao: `Exportação de dados: ${TIPOS_EXPORT[tipo]}`, uid: c.uid, nome: c.nome, papel: c.papel, alvo: tipo, depois: { linhas: linhas.length, de: de || null, ate } });
    a.fechar();
  });
  return { titulo: TIPOS_EXPORT[tipo], colunas, linhas };
});

// ================================================================================================= ficha: dados financeiros
/** Resumo financeiro da empresa para a ficha do suporte. */
export async function financeiroEmpresa(tid: string) {
  const s = await COB.where('tid', '==', tid).get();
  const abertas = s.docs.filter((d) => d.get('situacao') === 'ABERTA').map((d) => ({ id: d.id, descricao: d.get('descricao'), valor: Number(d.get('valor')) || 0, vencimento: d.get('vencimento'), diasAtraso: d.get('vencimento') < agora() ? Math.floor((agora() - d.get('vencimento')) / DIA) : 0 })).sort((a, b) => a.vencimento - b.vencimento);
  const ultPaga = s.docs.filter((d) => d.get('situacao') === 'PAGA').sort((a, b) => b.get('pagoEm') - a.get('pagoEm'))[0];
  return { abertas, emAtraso: abertas.filter((a) => a.diasAtraso > 0).reduce((t, a) => t + a.valor, 0), maiorAtraso: Math.max(0, ...abertas.map((a) => a.diasAtraso)), ultimoPagamento: ultPaga ? { em: ultPaga.get('pagoEm'), valor: ultPaga.get('valor'), descricao: ultPaga.get('descricao') } : null };
}
