/**
 * Comissões, metas (DATACON + integração Minhas Metas), campanhas e ranking (documento master, itens 32 a 34).
 *
 * Comissão: calculada sozinha a cada mudança da venda ou dos recebíveis dela (gatilhos do Firestore), pela regra mais
 * específica da empresa e pelas campanhas vigentes. Prevista → Pendente → Confirmada seguem a venda; Aprovada e Paga
 * são decisões do administrador ou do financeiro. Venda cancelada ou devolvida depois de paga gera ajuste negativo.
 * Metas, campanhas e ranking contam só vendas válidas (pagas, descontando devoluções).
 */
import { createHmac, randomBytes } from 'node:crypto';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { FieldValue } from 'firebase-admin/firestore';
import { db, erro, exigirEmpresa, exigirPermissao, exigirPlataforma, CtxEmpresa, agora, REGIAO } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto, codigoEmpresa } from './lib/valida';
const env = (k: string) => String(process.env[k] || '');
/** Servidor da NexumCell que recebe o realizado (rota /api/datacon-metas). Pode ser trocado pela variável MINHAS_METAS_URL. */
const urlMinhasMetas = () => env('MINHAS_METAS_URL') || 'https://nexumcell-servidor.wevellenerrera21.workers.dev/api/datacon-metas';
const CFG_METAS = db.collection('plataforma').doc('integracaoMetas');
/** Envio de todas as empresas ao Minhas Metas, ligado pela plataforma (Admin Master) ou pela variável MINHAS_METAS_SEGREDO. */
async function metasPlataforma(): Promise<{ url: string; segredo: string } | null> {
  if (env('MINHAS_METAS_SEGREDO').length >= 32) return { url: urlMinhasMetas(), segredo: env('MINHAS_METAS_SEGREDO') };
  const c = await CFG_METAS.get();
  if (!c.get('ativo') || !c.get('segredo')) return null;
  return { url: String(c.get('url') || urlMinhasMetas()), segredo: decifrar<string>(await chaveDaPlataforma(), c.get('segredo')) };
}
const metasNaPlataforma = async () => !!(await metasPlataforma());
import { r2 } from './lib/vendas';
import { cifrar, decifrar } from './lib/cifra';
import { chaveDaEmpresa, chaveDaPlataforma } from './chaves';
import { sincronizarLogins, liberadosMetas } from './metasLogins';
import { gravarMetasLocal } from './minhasMetas';
import { metasDesligadasEm, MSG_METAS_DESLIGADO } from './lib/recursos';
import {
  calcularComissoes, situacaoCalculada, transicao, Regra, Campanha, CATEGORIAS, INDICADORES, zerados, somarVenda, Indicadores,
  progressoMeta, diasDoMes, limitesMes, CRITERIOS, valorCriterio, classificar, premiar, ABERTAS, VALIDAS, ItemMeta,
  IndMetas, zeradosMetas, somarVendaMetas, indicadoresDeMetas,
} from './lib/comissoes';

const T = (tid: string) => db.collection('tenants').doc(tid);
const col = (c: CtxEmpresa, n: string) => c.tenantRef.collection(n);
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const BR = 3 * 3600e3;
const mesDe = (ms: number) => new Date(ms - BR).toISOString().slice(0, 7);
const mesAtual = () => mesDe(agora());
const diaMs = (s: string, fim = false) => Date.parse(s + 'T00:00:00Z') + BR + (fim ? 864e5 - 1 : 0);
const evento = (c: { nome: string; uid: string }, e: string, obs?: string) => ({ em: agora(), por: c.nome, uid: c.uid, evento: e, obs: obs || null });

// =====================================================================================================================
// Cálculo automático
// =====================================================================================================================

async function regrasECampanhas(tid: string) {
  const [r, k] = await Promise.all([T(tid).collection('comissaoRegras').where('ativo', '==', true).get(), T(tid).collection('campanhas').where('status', '==', 'ATIVA').get()]);
  return { regras: r.docs.map((d) => ({ id: d.id, ...d.data() }) as Regra), campanhas: k.docs.map((d) => ({ id: d.id, ...d.data() }) as Campanha) };
}

/** Recalcula as comissões de uma venda (idempotente: pode rodar quantas vezes for preciso). */
export async function recalcularVenda(tid: string, vendaId: string, rc?: { regras: Regra[]; campanhas: Campanha[] }) {
  const { regras, campanhas } = rc || (await regrasECampanhas(tid));
  const vRef = T(tid).collection('vendas').doc(vendaId), C = T(tid).collection('comissoes');
  await db.runTransaction(async (tx) => {
    const vs = await tx.get(vRef);
    const ex = await tx.get(C.where('vendaId', '==', vendaId).where('tipo', '==', 'VENDA'));
    if (!vs.exists) return;
    const v: any = vs.data();
    if (v.tipo === 'ORCAMENTO' && !ex.size) return;
    const abertos = (await tx.get(T(tid).collection('titulos').where('vendaId', '==', vendaId).where('status', '==', 'ABERTO'))).docs.filter((t) => t.get('tipo') === 'RECEBER').length;
    const sit = situacaoCalculada(v, abertos), calc = sit ? calcularComissoes(v, regras, campanhas) : [];
    const atuais: Record<string, FirebaseFirestore.QueryDocumentSnapshot> = {};
    ex.docs.forEach((d) => { atuais[d.get('uid')] = d; });
    const uids = new Set([...Object.keys(atuais), ...calc.map((x) => x.uid)]);
    const competencia = mesDe(v.pagaEm || v.criadoEm);
    for (const uid of uids) {
      const cal = calc.find((x) => x.uid === uid), at = atuais[uid];
      const atual = at ? { status: at.get('status'), total: at.get('total'), pagoTotal: r2((at.get('pagoTotal') ?? at.get('total')) + (at.get('ajustes') || 0)) } : null;
      const t = transicao(atual, { status: sit, total: cal?.total || 0 });
      const ref = at?.ref || C.doc(`${vendaId}_${uid}`);
      if (t.acao === 'GRAVAR') {
        const base = { tipo: 'VENDA', vendaId, protocolo: v.protocolo, lojaId: v.lojaId, lojaNome: v.lojaNome, uid, nome: cal!.nome, papel: cal!.papel, mes: competencia, linhas: cal!.linhas, total: cal!.total, status: t.status, atualizadoEm: agora() };
        if (at) tx.update(ref, { ...base, historico: FieldValue.arrayUnion({ em: agora(), por: 'DATACON', evento: `Recalculada: ${t.status} R$ ${cal!.total.toFixed(2)}` }) });
        else tx.create(ref, { ...base, criadoEm: agora(), historico: [{ em: agora(), por: 'DATACON', evento: `Calculada: ${t.status} R$ ${cal!.total.toFixed(2)}` }] });
      } else if (t.acao === 'ESTORNAR') {
        tx.update(ref, { status: 'ESTORNADA', atualizadoEm: agora(), historico: FieldValue.arrayUnion({ em: agora(), por: 'DATACON', evento: `Estornada: venda ${v.status.toLowerCase()}` }) });
      } else if (t.acao === 'AJUSTE') {
        const n = (at!.get('ajustesQtd') || 0) + 1;
        tx.create(C.doc(`${vendaId}_${uid}_aj${n}`), { tipo: 'AJUSTE', vendaId, protocolo: v.protocolo, lojaId: v.lojaId, lojaNome: v.lojaNome, uid, nome: at!.get('nome'), papel: at!.get('papel'), mes: mesAtual(),
          linhas: [{ descricao: `Ajuste da comissão já paga (venda ${v.protocolo} ${v.status === 'CANCELADA' ? 'cancelada' : 'com devolução'})`, base: 0, regra: 'Ajuste', valor: t.ajuste }],
          total: t.ajuste, status: 'CONFIRMADA', criadoEm: agora(), atualizadoEm: agora(), historico: [{ em: agora(), por: 'DATACON', evento: `Ajuste de R$ ${t.ajuste!.toFixed(2)} a descontar no próximo pagamento` }] });
        tx.update(ref, { ajustes: r2((at!.get('ajustes') || 0) + t.ajuste!), ajustesQtd: n, atualizadoEm: agora() });
        notificar(tx, tid, uid, 'COMISSAO', `Ajuste de R$ ${t.ajuste!.toFixed(2)} na sua comissão (venda ${v.protocolo}).`, vendaId, v.lojaId);
      }
    }
  });
}

export const comissaoPorVenda = onDocumentWritten({ document: 'tenants/{tid}/vendas/{vid}', region: REGIAO }, async (ev) => {
  const a = ev.data?.before?.data(), d = ev.data?.after?.data();
  if (!d) return;
  // só recalcula quando muda o que afeta a comissão
  if (a && a.status === d.status && a.total === d.total && (a.devolucoes || []).length === (d.devolucoes || []).length && a.vendedorUid === d.vendedorUid) return;
  await recalcularVenda(ev.params.tid, ev.params.vid);
});
export const comissaoPorRecebivel = onDocumentWritten({ document: 'tenants/{tid}/titulos/{id}', region: REGIAO }, async (ev) => {
  const a = ev.data?.before?.data(), d = ev.data?.after?.data(), t = d || a;
  if (!t?.vendaId || t.tipo !== 'RECEBER' || a?.status === d?.status) return;
  await recalcularVenda(ev.params.tid, t.vendaId);
});

// =====================================================================================================================
// Regras, aprovação e pagamento
// =====================================================================================================================

export const salvarRegraComissao = chamada('salvarRegraComissao', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'comissoes.alterar');
  const r: Omit<Regra, 'id'> = {
    nome: texto(d.nome, 80), ativo: d.ativo !== false, beneficiario: d.beneficiario === 'GERENTE' ? 'GERENTE' : 'VENDEDOR',
    categoria: d.categoria in CATEGORIAS ? d.categoria : 'TODAS', calculo: d.calculo === 'FIXO' ? 'FIXO' : 'PCT', valor: r2(Number(d.valor)),
    lojaId: d.lojaId ? String(d.lojaId) : null, uid: d.uid ? String(d.uid) : null, marca: texto(d.marca, 40).toUpperCase() || null,
    de: DATA.test(d.de || '') ? diaMs(d.de) : null, ate: DATA.test(d.ate || '') ? diaMs(d.ate, true) : null,
  };
  if (!r.nome) throw erro('invalid-argument', 'Dê um nome à regra.');
  if (!(r.valor > 0) || (r.calculo === 'PCT' && r.valor > 50)) throw erro('invalid-argument', 'Valor inválido (percentual de 0,01 a 50).');
  if (r.lojaId && !(await col(c, 'lojas').doc(r.lojaId).get()).exists) throw erro('invalid-argument', 'Loja inválida.');
  let nomePessoa: string | null = null;
  if (r.uid) { const m = await col(c, 'membros').doc(r.uid).get(); if (!m.exists) throw erro('invalid-argument', 'Pessoa inválida.'); nomePessoa = m.get('nome'); }
  const ref = d.id ? col(c, 'comissaoRegras').doc(String(d.id)) : col(c, 'comissaoRegras').doc();
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(ref);
    if (d.id && !ant.exists) throw erro('not-found', 'Regra não encontrada.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(ref, { ...r, nomePessoa, atualizadoEm: agora(), atualizadoPor: c.nome, ...(ant.exists ? {} : { criadoEm: agora() }) }, { merge: true });
    a.registrar({ operacao: ant.exists ? 'Regra de comissão alterada' : 'Regra de comissão criada', uid: c.uid, nome: c.nome, papel: c.papel, loja: r.lojaId, alvo: r.nome, antes: ant.exists ? ant.data() : null, depois: r });
    a.fechar();
  });
  return { id: ref.id };
});

/** Recalcula as comissões do mês (depois de mudar regras). O que já foi pago não muda: vira ajuste se o valor cair. */
export const recalcularComissoes = chamada('recalcularComissoes', async (req) => {
  const c = await exigirEmpresa(req), mes = String(req.data?.mes || mesAtual());
  exigirPermissao(c, 'comissoes.alterar');
  if (!MES.test(mes)) throw erro('invalid-argument', 'Mês inválido.');
  const { de, ate } = limitesMes(mes);
  const [pagas, abertas] = await Promise.all([col(c, 'vendas').where('pagaEm', '>=', de).where('pagaEm', '<=', ate).get(), col(c, 'vendas').where('status', 'in', ABERTAS).get()]);
  const ids = [...new Set([...pagas.docs, ...abertas.docs].map((d) => d.id))], rc = await regrasECampanhas(c.tid);
  for (const id of ids) await recalcularVenda(c.tid, id, rc);
  return { vendas: ids.length };
});

export const aprovarComissoes = chamada('aprovarComissoes', async (req) => {
  const c = await exigirEmpresa(req), ids: string[] = (Array.isArray(req.data?.ids) ? req.data.ids : []).map(String).slice(0, 300);
  exigirPermissao(c, 'comissoes.aprovar');
  if (!ids.length) throw erro('invalid-argument', 'Escolha as comissões.');
  return db.runTransaction(async (tx) => {
    const ss = await Promise.all(ids.map((id) => tx.get(col(c, 'comissoes').doc(id))));
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const ok = ss.filter((s) => s.exists && s.get('status') === 'CONFIRMADA');
    if (ok.length !== ids.length) throw erro('failed-precondition', 'Só comissão confirmada (venda paga e recebida) pode ser aprovada.');
    ok.forEach((s) => tx.update(s.ref, { status: 'APROVADA', aprovadoPor: c.nome, aprovadoUid: c.uid, aprovadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, 'Aprovada')) }));
    a.registrar({ operacao: 'Comissões aprovadas', uid: c.uid, nome: c.nome, papel: c.papel, alvo: `${ok.length} comissão(ões)`, autorizacao: c.uid, depois: { itens: ok.map((s) => `${s.get('nome')} ${s.get('protocolo') || s.get('tipo')} R$ ${s.get('total')}`) } });
    a.fechar();
    return { aprovadas: ok.length };
  });
});

/** Paga as comissões aprovadas de uma pessoa: soma ajustes, lança a conta paga no financeiro (despesa variável). */
export const pagarComissoes = chamada('pagarComissoes', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, uid = String(d.uid || ''), ids: string[] = (Array.isArray(d.ids) ? d.ids : []).map(String).slice(0, 300);
  exigirPermissao(c, 'comissoes.aprovar'); exigirPermissao(c, 'financeiro.cadastrar');
  const data = DATA.test(d.data || '') ? diaMs(d.data) + 12 * 3600e3 : agora();
  if (!uid || !ids.length) throw erro('invalid-argument', 'Escolha a pessoa e as comissões.');
  const tRef = col(c, 'titulos').doc();
  return db.runTransaction(async (tx) => {
    const ss = await Promise.all(ids.map((id) => tx.get(col(c, 'comissoes').doc(id))));
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (ss.some((s) => !s.exists || s.get('uid') !== uid || s.get('status') !== 'APROVADA')) throw erro('failed-precondition', 'Só comissões aprovadas da mesma pessoa podem ser pagas juntas.');
    const total = r2(ss.reduce((s, x) => s + (Number(x.get('total')) || 0), 0));
    if (!(total > 0)) throw erro('failed-precondition', 'O total a pagar (com os ajustes) precisa ser maior que zero.');
    const nome = ss[0].get('nome'), lojas = [...new Set(ss.map((s) => s.get('lojaId')))];
    tx.create(tRef, { tipo: 'PAGAR', origem: 'COMISSAO', descricao: `Comissões de ${nome} (${ss.length})`, categoria: 'Comissões', natureza: 'VARIAVEL', lojaId: lojas.length === 1 ? lojas[0] : null,
      valor: total, vencimento: data, competencia: data, status: 'PAGO', valorPago: total, juros: 0, desconto: 0, pagoEm: data, formaBaixa: texto(d.forma, 30) || 'PIX', baixadoPor: c.nome, baixadoUid: c.uid, baixadoEm: agora(),
      beneficiarioUid: uid, comissoes: ids, criadoEm: agora(), criadoPor: c.uid });
    ss.forEach((s) => tx.update(s.ref, { status: 'PAGA', pagoTotal: s.get('total'), pagoEm: data, pagamentoId: tRef.id, historico: FieldValue.arrayUnion(evento(c, 'Paga', `R$ ${total.toFixed(2)} no pagamento`)) }));
    notificar(tx, c.tid, uid, 'COMISSAO', `Pagamento de comissões: R$ ${total.toFixed(2)}.`, tRef.id);
    a.registrar({ operacao: 'Comissões pagas', uid: c.uid, nome: c.nome, papel: c.papel, alvo: nome, autorizacao: c.uid, depois: { total, comissoes: ss.length, titulo: tRef.id } });
    a.fechar();
    return { total, tituloId: tRef.id };
  });
});

// =====================================================================================================================
// Metas
// =====================================================================================================================

export type Alvo = { tipo: 'VENDEDOR' | 'GERENTE' | 'LOJA'; id: string; nome: string; lojaId: string | null };

export const salvarMeta = chamada('salvarMeta', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, mes = String(d.mes || '');
  exigirPermissao(c, 'metas.cadastrar');
  if (!MES.test(mes) || mes < mesAtual()) throw erro('invalid-argument', 'Escolha o mês atual ou um mês futuro.');
  const tipo = ['VENDEDOR', 'GERENTE', 'LOJA'].includes(d.alvoTipo) ? d.alvoTipo : null, id = String(d.alvoId || '');
  if (!tipo || !id) throw erro('invalid-argument', 'Escolha para quem é a meta.');
  let alvo: Alvo;
  if (tipo === 'LOJA') { const l = await col(c, 'lojas').doc(id).get(); if (!l.exists) throw erro('invalid-argument', 'Loja inválida.'); alvo = { tipo, id, nome: l.get('nome'), lojaId: id }; }
  else {
    const m = await col(c, 'membros').doc(id).get();
    if (!m.exists || m.get('papel') !== tipo || m.get('status') !== 'ATIVO') throw erro('invalid-argument', `Escolha um ${tipo === 'GERENTE' ? 'gerente' : 'vendedor'} ativo.`);
    alvo = { tipo, id, nome: m.get('nome'), lojaId: (m.get('lojas') || [])[0] || null };
  }
  const itens: ItemMeta[] = (Array.isArray(d.itens) ? d.itens : []).slice(0, 10).map((x: any) => ({
    indicador: String(x?.indicador || ''), alvo: r2(Number(x?.alvo) || 0),
    faixas: (Array.isArray(x?.faixas) ? x.faixas : []).slice(0, 5).map((f: any) => ({ pct: Math.max(1, Math.min(300, Math.round(Number(f?.pct) || 0))), valor: r2(Math.max(0, Number(f?.valor) || 0)) })).filter((f: any) => f.pct).sort((a: any, b: any) => a.pct - b.pct),
  })).filter((x: ItemMeta) => x.indicador in INDICADORES && x.alvo > 0);
  if (!itens.length || new Set(itens.map((i) => i.indicador)).size !== itens.length) throw erro('invalid-argument', 'Informe ao menos um indicador com valor, sem repetir.');
  const ref = col(c, 'metas').doc(`${mes}_${tipo}_${id}`);
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(ref);
    if (ant.get('fechamento')) throw erro('failed-precondition', 'O mês desta meta já foi fechado.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(ref, { mes, alvo, itens, bonusExtra: r2(Math.max(0, Number(d.bonusExtra) || 0)), atualizadoEm: agora(), atualizadoPor: c.nome, ...(ant.exists ? {} : { criadoEm: agora() }) }, { merge: true });
    if (tipo !== 'LOJA') notificar(tx, c.tid, id, 'META', `Sua meta de ${mes.slice(5)}/${mes.slice(0, 4)} foi ${ant.exists ? 'atualizada' : 'definida'}.`);
    a.registrar({ operacao: ant.exists ? 'Meta alterada' : 'Meta definida', uid: c.uid, nome: c.nome, papel: c.papel, loja: alvo.lojaId, alvo: `${alvo.nome} ${mes}`, antes: ant.exists ? { itens: ant.get('itens') } : null, depois: { itens } });
    a.fechar();
  });
  return { id: ref.id };
});

export const excluirMeta = chamada('excluirMeta', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'metas.cadastrar');
  const ref = col(c, 'metas').doc(String(req.data?.id || ''));
  await db.runTransaction(async (tx) => {
    const m = await tx.get(ref); if (!m.exists) throw erro('not-found', 'Meta não encontrada.');
    if (m.get('fechamento')) throw erro('failed-precondition', 'Meta de mês fechado faz parte do histórico e não pode ser excluída.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.delete(ref);
    a.registrar({ operacao: 'Meta excluída', uid: c.uid, nome: c.nome, papel: c.papel, alvo: `${m.get('alvo').nome} ${m.get('mes')}`, antes: { itens: m.get('itens') } });
    a.fechar();
  });
  return { ok: true };
});

/** Vendas válidas pagas no período, agregadas por vendedor, gerente e loja. */
export async function realizados(tid: string, de: number, ate: number, filtro?: { categoria?: string | null; marca?: string | null }, lojas?: string[] | null) {
  const vs = (await T(tid).collection('vendas').where('pagaEm', '>=', de).where('pagaEm', '<=', ate).get()).docs.map((d) => d.data() as any)
    .filter((v) => VALIDAS.includes(v.status) && (!lojas || lojas.includes(v.lojaId)));
  const por = { VENDEDOR: {} as Record<string, Indicadores & { nome: string }>, GERENTE: {} as Record<string, Indicadores & { nome: string }>, LOJA: {} as Record<string, Indicadores & { nome: string }> };
  const add = (m: Record<string, any>, k: string, nome: string, v: any) => { if (!k) return; m[k] ??= { ...zerados(), nome }; somarVenda(m[k], v, filtro); };
  for (const v of vs) { add(por.VENDEDOR, v.vendedorUid, v.vendedorNome, v); add(por.GERENTE, v.gerenteUid, v.gerenteNome, v); add(por.LOJA, v.lojaId, v.lojaNome, v); }
  return por;
}
export const doAlvo = (por: Awaited<ReturnType<typeof realizados>>, a: Alvo): Indicadores => (por[a.tipo][a.id] as Indicadores) || zerados();

/** Quem vê qual meta: administrador todas; gerente as das suas lojas e a própria; vendedor a própria e a da loja dele. */
export function vejoMeta(c: CtxEmpresa, a: Alvo) {
  if (c.escopo === 'todas') return true;
  if (a.id === c.uid) return true;
  if (a.tipo === 'LOJA') return c.lojas.includes(a.id);
  return c.papel === 'GERENTE' && a.tipo === 'VENDEDOR' && !!a.lojaId && c.lojas.includes(a.lojaId);
}

export const painelMetas = chamada('painelMetas', async (req) => {
  const c = await exigirEmpresa(req), mes = String(req.data?.mes || mesAtual());
  exigirPermissao(c, 'metas.ver');
  if (!MES.test(mes)) throw erro('invalid-argument', 'Mês inválido.');
  const ms = (await col(c, 'metas').where('mes', '==', mes).get()).docs.map((d) => ({ id: d.id, ...(d.data() as any) })).filter((m) => vejoMeta(c, m.alvo));
  const { de, ate } = limitesMes(mes), dias = diasDoMes(mes, agora());
  const por = ms.some((m) => !m.fechamento) ? await realizados(c.tid, de, ate) : null;
  const metas = ms.map((m) => ({ id: m.id, mes, alvo: m.alvo, bonusExtra: m.bonusExtra, fechado: !!m.fechamento,
    ...(m.fechamento ? m.fechamento.progresso : progressoMeta(m.itens, doAlvo(por!, m.alvo), dias.passados, dias.total, m.bonusExtra)) }))
    .sort((a, b) => a.alvo.tipo.localeCompare(b.alvo.tipo) || a.alvo.nome.localeCompare(b.alvo.nome));
  return { mes, dias, metas, podeEditar: c.escopo === 'todas' && mes >= mesAtual() };
});

/** Fecha o mês: congela o resultado das metas (histórico) e lança as bonificações como comissões confirmadas. */
export const fecharMesMetas = chamada('fecharMesMetas', async (req) => {
  const c = await exigirEmpresa(req), mes = String(req.data?.mes || '');
  exigirPermissao(c, 'metas.aprovar');
  if (!MES.test(mes) || mes >= mesAtual()) throw erro('failed-precondition', 'Só dá para fechar um mês que já terminou.');
  const { de, ate } = limitesMes(mes), dias = diasDoMes(mes, agora()), por = await realizados(c.tid, de, ate);
  const ms = await col(c, 'metas').where('mes', '==', mes).get();
  const abertas = ms.docs.filter((m) => !m.get('fechamento'));
  if (!abertas.length) throw erro('failed-precondition', 'Não há metas abertas neste mês.');
  return db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    let bonus = 0;
    for (const m of abertas) {
      const alvo = m.get('alvo') as Alvo, p = progressoMeta(m.get('itens'), doAlvo(por, alvo), dias.passados, dias.total, m.get('bonusExtra'));
      tx.update(m.ref, { fechamento: { em: agora(), por: c.nome, progresso: p } });
      if (alvo.tipo !== 'LOJA' && p.bonus > 0) {
        bonus += p.bonus;
        tx.set(col(c, 'comissoes').doc(`bonus_${m.id}`), { tipo: 'BONUS_META', metaId: m.id, uid: alvo.id, nome: alvo.nome, papel: alvo.tipo, lojaId: alvo.lojaId, lojaNome: null, mes,
          linhas: p.linhas.filter((l) => l.bonus).map((l) => ({ descricao: `${l.nome}: ${l.pct}% da meta`, base: l.realizado, regra: 'Bonificação por meta', valor: l.bonus }))
            .concat(p.bonus > p.linhas.reduce((s, l) => s + l.bonus, 0) ? [{ descricao: 'Bônus extra: todas as metas batidas', base: 0, regra: 'Bonificação por meta', valor: r2(p.bonus - p.linhas.reduce((s, l) => s + l.bonus, 0)) }] : []),
          total: p.bonus, status: 'CONFIRMADA', criadoEm: agora(), atualizadoEm: agora(), historico: [evento(c, 'Bonificação lançada no fechamento do mês')] });
        notificar(tx, c.tid, alvo.id, 'META', `Mês ${mes.slice(5)}/${mes.slice(0, 4)} fechado: ${p.atingidas} de ${p.total} metas, bonificação de R$ ${p.bonus.toFixed(2)}.`);
      }
    }
    a.registrar({ operacao: 'Mês de metas fechado', uid: c.uid, nome: c.nome, papel: c.papel, alvo: mes, autorizacao: c.uid, depois: { metas: abertas.length, bonificacoes: r2(bonus) } });
    a.fechar();
    return { metas: abertas.length, bonificacoes: r2(bonus) };
  });
});

// =====================================================================================================================
// Campanhas e ranking
// =====================================================================================================================

export const salvarCampanha = chamada('salvarCampanha', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'campanhas.cadastrar');
  if (!DATA.test(d.de || '') || !DATA.test(d.ate || '') || d.ate < d.de) throw erro('invalid-argument', 'Informe o período da campanha.');
  const cx = d.comissaoExtra && Number(d.comissaoExtra.valor) > 0 ? { beneficiario: d.comissaoExtra.beneficiario === 'GERENTE' ? 'GERENTE' : 'VENDEDOR', categoria: d.comissaoExtra.categoria in CATEGORIAS ? d.comissaoExtra.categoria : 'TODAS', marca: texto(d.comissaoExtra.marca, 40).toUpperCase() || null, calculo: d.comissaoExtra.calculo === 'PCT' ? 'PCT' : 'FIXO', valor: r2(Number(d.comissaoExtra.valor)) } : null;
  if (cx && cx.calculo === 'PCT' && cx.valor > 50) throw erro('invalid-argument', 'Percentual da comissão extra acima de 50%.');
  const camp = {
    nome: texto(d.nome, 80), descricao: texto(d.descricao, 500), regras: texto(d.regras, 2000), de: diaMs(d.de), ate: diaMs(d.ate, true), dataDe: d.de, dataAte: d.ate,
    lojaIds: (Array.isArray(d.lojaIds) ? d.lojaIds : []).map(String).slice(0, 50), participantes: ['VENDEDOR', 'GERENTE', 'LOJA'].includes(d.participantes) ? d.participantes : 'VENDEDOR',
    criterio: ['aparelhos', 'faturamento', 'acessorios', 'capas', 'peliculas'].includes(d.criterio) ? d.criterio : 'aparelhos',
    filtro: { categoria: d.filtro?.categoria in CATEGORIAS ? d.filtro.categoria : null, marca: texto(d.filtro?.marca, 40).toUpperCase() || null },
    metaMinima: r2(Math.max(0, Number(d.metaMinima) || 0)),
    premios: (Array.isArray(d.premios) ? d.premios : []).slice(0, 10).map((p: any) => ({ posicao: Math.max(1, Math.floor(Number(p?.posicao) || 1)), descricao: texto(p?.descricao, 120), valor: r2(Math.max(0, Number(p?.valor) || 0)) })).filter((p: any) => p.descricao || p.valor),
    comissaoExtra: cx,
    // arte da campanha (aparece para os gerentes e vendedores das lojas participantes)
    imagem: typeof d.imagem === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(d.imagem) && d.imagem.length <= 450000 ? d.imagem : null,
  };
  if (!camp.nome) throw erro('invalid-argument', 'Dê um nome à campanha.');
  if (!camp.premios.length && !cx) throw erro('invalid-argument', 'Defina a premiação ou a comissão extra da campanha.');
  const ref = d.id ? col(c, 'campanhas').doc(String(d.id)) : col(c, 'campanhas').doc();
  const lojasAviso: string[] = camp.lojaIds.length ? camp.lojaIds : (await col(c, 'lojas').where('situacao', '==', 'ATIVA').get()).docs.map((l) => l.id);
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(ref);
    if (d.id && (!ant.exists || ant.get('status') !== 'ATIVA')) throw erro('failed-precondition', 'Só campanha ativa pode ser alterada.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(ref, { ...camp, status: 'ATIVA', atualizadoEm: agora(), atualizadoPor: c.nome, ...(ant.exists ? {} : { criadoEm: agora(), criadoPor: c.nome }) }, { merge: true });
    if (!ant.exists) lojasAviso.slice(0, 50).forEach((l) => notificar(tx, c.tid, 'LOJA', 'CAMPANHA', `Nova campanha: ${camp.nome} (${d.de.split('-').reverse().join('/')} a ${d.ate.split('-').reverse().join('/')}).`, ref.id, l));
    a.registrar({ operacao: ant.exists ? 'Campanha alterada' : 'Campanha criada', uid: c.uid, nome: c.nome, papel: c.papel, alvo: camp.nome, depois: { ...camp, regras: undefined } });
    a.fechar();
  });
  return { id: ref.id };
});

async function apurarCampanha(c: CtxEmpresa, k: any) {
  const por = await realizados(c.tid, k.de, k.ate, k.filtro, k.lojaIds?.length ? k.lojaIds : null);
  const l = Object.entries(por[k.participantes as 'VENDEDOR']).map(([id, ind]) => ({ id, nome: ind.nome, valor: r2(valorCriterio(k.criterio, ind)) }));
  return premiar(classificar(l), k.premios || [], k.metaMinima || 0);
}

export const resultadoCampanha = chamada('resultadoCampanha', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'campanhas.ver');
  const k = await col(c, 'campanhas').doc(String(req.data?.id || '')).get();
  if (!k.exists) throw erro('not-found', 'Campanha não encontrada.');
  if (c.escopo !== 'todas' && k.get('lojaIds')?.length && !k.get('lojaIds').some((l: string) => c.lojas.includes(l))) throw erro('permission-denied', 'Esta campanha não é das suas lojas.');
  return { classificacao: k.get('resultado')?.classificacao || (await apurarCampanha(c, k.data())), encerrada: !!k.get('resultado') };
});

export const encerrarCampanha = chamada('encerrarCampanha', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}; exigirPermissao(c, 'campanhas.cadastrar');
  const ref = col(c, 'campanhas').doc(String(d.id || '')), k0 = await ref.get();
  if (!k0.exists || k0.get('status') !== 'ATIVA') throw erro('failed-precondition', 'Campanha não está ativa.');
  if (d.cancelar === true) {
    const motivo = texto(d.motivo, 300); if (!motivo) throw erro('invalid-argument', 'Informe o motivo do cancelamento.');
    await db.runTransaction(async (tx) => { await tx.get(ref); const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`); tx.update(ref, { status: 'CANCELADA', canceladaPor: c.nome, canceladaEm: agora(), motivo }); a.registrar({ operacao: 'Campanha cancelada', uid: c.uid, nome: c.nome, papel: c.papel, alvo: k0.get('nome'), motivo }); a.fechar(); });
    return { ok: true };
  }
  if (agora() < k0.get('ate')) throw erro('failed-precondition', 'A campanha ainda não terminou.');
  const classificacao = await apurarCampanha(c, k0.data());
  return db.runTransaction(async (tx) => {
    const k = await tx.get(ref); if (k.get('status') !== 'ATIVA') throw erro('failed-precondition', 'Campanha já encerrada.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: 'ENCERRADA', resultado: { em: agora(), por: c.nome, classificacao } });
    for (const x of classificacao) {
      if (!x.premio) continue;
      if (k.get('participantes') !== 'LOJA') notificar(tx, c.tid, x.id, 'CAMPANHA', `Campanha ${k.get('nome')}: você ficou em ${x.posicao}º e ganhou ${x.premio.descricao || 'R$ ' + x.premio.valor.toFixed(2)}.`, ref.id);
      if (k.get('participantes') !== 'LOJA' && x.premio.valor > 0) tx.set(col(c, 'comissoes').doc(`premio_${ref.id}_${x.id}`), { tipo: 'PREMIO_CAMPANHA', campanhaId: ref.id, uid: x.id, nome: x.nome, papel: k.get('participantes'), lojaId: null, lojaNome: null, mes: mesAtual(),
        linhas: [{ descricao: `${x.posicao}º lugar na campanha ${k.get('nome')}`, base: x.valor, regra: 'Premiação de campanha', valor: x.premio.valor }], total: x.premio.valor, status: 'CONFIRMADA', criadoEm: agora(), atualizadoEm: agora(), historico: [evento(c, 'Prêmio lançado no encerramento da campanha')] });
    }
    a.registrar({ operacao: 'Campanha encerrada', uid: c.uid, nome: c.nome, papel: c.papel, alvo: k.get('nome'), depois: { premiados: classificacao.filter((x) => x.premio).map((x) => `${x.posicao}º ${x.nome}`) } });
    a.fechar();
    return { classificacao };
  });
});

/** Ranking diário, semanal ou mensal por vendedor, gerente ou loja. Quem não vê a empresa toda vê o das suas lojas. */
export const ranking = chamada('ranking', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}; exigirPermissao(c, 'ranking.ver');
  const periodo = ['DIA', 'SEMANA', 'MES'].includes(d.periodo) ? d.periodo : 'MES', criterio = d.criterio in CRITERIOS ? d.criterio : 'aparelhos';
  const entidade: Alvo['tipo'] = ['VENDEDOR', 'GERENTE', 'LOJA'].includes(d.entidade) ? d.entidade : 'VENDEDOR';
  const ref = DATA.test(d.data || '') ? d.data : new Date(agora() - BR).toISOString().slice(0, 10);
  if ((criterio === 'metas' || criterio === 'desempenho') && periodo !== 'MES') throw erro('invalid-argument', 'Metas e desempenho são apurados no mês.');
  let de: number, ate: number;
  if (periodo === 'DIA') { de = diaMs(ref); ate = diaMs(ref, true); }
  else if (periodo === 'SEMANA') { const x = new Date(ref + 'T12:00:00Z'), dow = (x.getUTCDay() + 6) % 7, seg = new Date(x.getTime() - dow * 864e5).toISOString().slice(0, 10); de = diaMs(seg); ate = de + 7 * 864e5 - 1; }
  else ({ de, ate } = limitesMes(ref.slice(0, 7)));
  let lojas: string[] | null = c.escopo === 'todas' ? null : c.lojas;
  if (d.lojaId) { if (lojas && !lojas.includes(d.lojaId)) throw erro('permission-denied', 'Esta loja não está entre as suas lojas autorizadas.'); lojas = [String(d.lojaId)]; }
  const por = await realizados(c.tid, de, ate, undefined, lojas);
  const metas: Record<string, { atingidas: number; desempenho: number }> = {}, nomes: Record<string, string> = {};
  if (criterio === 'metas' || criterio === 'desempenho') {
    const mes = ref.slice(0, 7), dias = diasDoMes(mes, agora());
    (await col(c, 'metas').where('mes', '==', mes).get()).docs.forEach((m) => { const a = m.get('alvo') as Alvo; if (a.tipo !== entidade || (lojas && !(a.tipo === 'LOJA' ? lojas.includes(a.id) : a.lojaId && lojas.includes(a.lojaId)))) return; nomes[a.id] = a.nome; metas[a.id] = m.get('fechamento')?.progresso || progressoMeta(m.get('itens'), doAlvo(por, a), dias.passados, dias.total); });
  }
  const ids = new Set([...Object.keys(por[entidade]), ...Object.keys(metas)]);
  const l = [...ids].map((id) => ({ id, nome: (por[entidade][id] as any)?.nome || nomes[id] || '', valor: r2(valorCriterio(criterio, (por[entidade][id] as Indicadores) || zerados(), metas[id])) }));
  return { periodo, de, ate, criterio, entidade, classificacao: classificar(l).slice(0, 100) };
});

// =====================================================================================================================
// Integração com o app Minhas Metas (item 33): envia, assinado, o realizado do mês de cada pessoa por CPF.
// Só vendas válidas e confirmadas. Liga quem administra a empresa; a plataforma não participa.
// =====================================================================================================================

const metaInt = (tid: string) => T(tid).collection('meta').doc('integracaoMetas');

export const salvarIntegracaoMetas = chamada('salvarIntegracaoMetas', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'configuracoes.alterar'); exigirPermissao(c, 'metas.cadastrar');
  const ativo = d.ativo === true, url = String(d.url || '').trim(), segredo = String(d.segredo || '');
  // Fase 3 (regra do SaaS): envio pelo servidor da plataforma só com a escolha da empresa (consentimento registrado).
  const escolheu = typeof d.usarPlataforma === 'boolean', usarPlataforma = d.usarPlataforma === true;
  if (ativo && !/^https:\/\/[^\s/]+\.[^\s]+$/.test(url)) throw erro('invalid-argument', 'Informe o endereço https do servidor do Minhas Metas.');
  if (segredo && segredo.length < 32) throw erro('invalid-argument', 'O segredo compartilhado precisa ter pelo menos 32 caracteres.');
  const ant = await metaInt(c.tid).get();
  if (ativo && !segredo && !ant.get('segredo')) throw erro('invalid-argument', 'Informe o segredo compartilhado com o Minhas Metas.');
  const k = segredo ? await chaveDaEmpresa(c.tid) : null;
  await db.runTransaction(async (tx) => {
    await tx.get(metaInt(c.tid));
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const usa = escolheu ? usarPlataforma : ant.get('usarPlataforma') === true;
    tx.set(metaInt(c.tid), { ativo, url, ...(k ? { segredo: cifrar(k, segredo) } : {}), ...(escolheu ? { usarPlataforma, desligadoPelaEmpresa: !usarPlataforma, consentimento: { usarPlataforma, em: agora(), uid: c.uid, nome: c.nome } } : {}), atualizadoEm: agora(), atualizadoPor: c.nome }, { merge: true });
    tx.set(db.collection('integracoesAtivas').doc(c.tid), { metas: ativo || usa || ant.get('mmLigado') === true, em: agora() }, { merge: true });
    a.registrar({ operacao: escolheu && !ativo ? (usarPlataforma ? 'Empresa autorizou o envio ao Minhas Metas' : 'Empresa desligou o envio ao Minhas Metas') : ativo ? 'Integração Minhas Metas ligada' : 'Integração Minhas Metas desligada', uid: c.uid, nome: c.nome, papel: c.papel, alvo: url || null, depois: { ativo, url, segredoTrocado: !!segredo, usarPlataforma: usa } });
    a.fechar();
  });
  return { ok: true };
});

/** Destino do envio: o configurado na empresa (se houver) ou o da plataforma, este só se a empresa autorizou (usarPlataforma). */
export async function destinoMetas(tid: string) {
  const cfg = await metaInt(tid).get();
  if (cfg.get('ativo') && cfg.get('url') && cfg.get('segredo')) return { url: String(cfg.get('url')), segredo: decifrar<string>(await chaveDaEmpresa(tid), cfg.get('segredo')), origem: 'EMPRESA' };
  // Fase 3: o servidor da plataforma só envia para a empresa que marcou que quer enviar
  // 12/12: a Empresa de teste (DEMO-...) é do próprio Admin Master, sem dados de cliente: vai pelo servidor da plataforma sem a autorização
  const p = cfg.get('usarPlataforma') === true || tid.startsWith('DEMO-') ? await metasPlataforma() : null;
  if (p) return { ...p, origem: 'PLATAFORMA' };
  return null;
}

/**
 * 13/12: Minhas Metas dentro do DATACON. Ligado na empresa quando quem administra autorizou (ou tem o próprio servidor),
 * e sempre na Empresa de teste. As metas ficam na própria empresa (tenants/{tid}/mm…); o envio à NexumCell continua só
 * para quem ainda tem o destino configurado, até o app antigo sair de uso.
 */
export async function metasLigadas(tid: string, cfg?: { get(c: string): any }) {
  const m = cfg || (await metaInt(tid).get());
  if (tid.startsWith('DEMO-') || m.get('usarPlataforma') === true || m.get('ativo') === true || m.get('mmLigado') === true) return true;
  // 13/12 (pedido dela): o Minhas Metas fica dentro do DATACON, então não depende da autorização de envio. Basta a empresa ter
  // alguém liberado no Minhas Metas (o administrador enviou e o Admin Master aprovou, ou a aprovação automática). A autorização
  // continua valendo só para a cópia que sai para o app antigo da NexumCell (destinoMetas).
  const lib = await db.collection('metasLogins').where('tid', '==', tid).where('situacao', '==', 'APROVADO').limit(1).get().catch(() => null);
  if (!lib || lib.empty) return false;
  await ligarMetasLocal(tid).catch(() => null);
  return true;
}
/** 13/12: liga o Minhas Metas da empresa sozinho (gravação dentro do próprio DATACON e o envio de hora em hora), sem a marcação do administrador. */
export async function ligarMetasLocal(tid: string) {
  if (!tid) return;
  await Promise.all([metaInt(tid).set({ mmLigado: true, mmLigadoEm: agora() }, { merge: true }), db.collection('integracoesAtivas').doc(tid).set({ metas: true, em: agora() }, { merge: true })]);
}

// ---------- Fase 5: registro dos envios ao Minhas Metas e fila de novas tentativas ----------
// Só dados técnicos (empresa, mês, resultado e o erro); nenhum dado de venda ou de pessoa.
const FILA_INT = db.collection('integracaoFila'), EVENTOS_INT = db.collection('integracaoEventos');
const ESPERAS_INT = [5, 30, 120, 360, 1440].map((m) => m * 6e4), MAX_TENTATIVAS_INT = 6;
/** Quando tentar de novo: 5 min, 30 min, 2 h, 6 h e depois 24 h. */
export function proximaTentativa(tentativas: number, em: number) { return em + ESPERAS_INT[Math.min(Math.max(tentativas, 1), ESPERAS_INT.length) - 1]; }
async function registrarEnvioMetas(tid: string, mes: string, ok: boolean, msg: string) {
  const ref = FILA_INT.doc(`metas_${tid}_${mes}`), em = agora(), ant = await ref.get();
  if (ok) {
    if (ant.exists) {
      await ref.delete();
      await EVENTOS_INT.add({ direcao: 'SAIDA', destino: 'MINHAS_METAS', tid, mes, ok: true, mensagem: 'Envio normalizado depois de falha', em, expiraEm: new Date(em + 30 * 864e5) });
    }
    return;
  }
  const tentativas = (Number(ant.get('tentativas')) || 0) + 1;
  await ref.set({ tipo: 'MINHAS_METAS', tid, mes, tentativas, situacao: tentativas >= MAX_TENTATIVAS_INT ? 'FALHOU' : 'PENDENTE', proximaEm: proximaTentativa(tentativas, em), ultimoErro: String(msg).slice(0, 200), primeiraFalhaEm: ant.get('primeiraFalhaEm') || em, em }, { merge: true });
  await EVENTOS_INT.add({ direcao: 'SAIDA', destino: 'MINHAS_METAS', tid, mes, ok: false, mensagem: String(msg).slice(0, 200), tentativa: tentativas, em, expiraEm: new Date(em + 30 * 864e5) });
}

/** Fase 12: conversão de cada vendedor no período: vendas pagas válidas (pela data do pagamento) e orçamentos perdidos (pela data da perda). */
export async function contagemConversao(tid: string, de: number, ate: number) {
  const [pg, pd] = await Promise.all([T(tid).collection('vendas').where('pagaEm', '>=', de).where('pagaEm', '<=', ate).get(), T(tid).collection('vendas').where('perdidaEm', '>=', de).where('perdidaEm', '<=', ate).get()]);
  const r: Record<string, { vendas: number; perdidas: number }> = {};
  const add = (k: string, campo: 'vendas' | 'perdidas') => { if (!k) return; (r[k] ??= { vendas: 0, perdidas: 0 })[campo]++; };
  pg.docs.forEach((d) => { const v = d.data() as any; if (VALIDAS.includes(v.status)) add(v.vendedorUid, 'vendas'); });
  pd.docs.forEach((d) => { const v = d.data() as any; if (v.status === 'PERDIDA') add(v.vendedorUid, 'perdidas'); });
  return r;
}

/**
 * 13/12: realizado de cada vendedor no mês para o Minhas Metas, pela data da baixa de recebido no caixa (pagaEm): o total e loja a loja
 * (quem trabalha em mais de uma loja tem cada venda na loja em que vendeu). Cada produto vai em quantidade e em R$.
 */
export async function realizadosMetas(tid: string, de: number, ate: number) {
  const vs = (await T(tid).collection('vendas').where('pagaEm', '>=', de).where('pagaEm', '<=', ate).get()).docs.map((d) => d.data() as any).filter((v) => VALIDAS.includes(v.status));
  const r: Record<string, { total: IndMetas; porLoja: Record<string, IndMetas> }> = {};
  for (const v of vs) {
    const k = String(v.vendedorUid || ''); if (!k) continue;
    const x = (r[k] ??= { total: zeradosMetas(), porLoja: {} });
    somarVendaMetas(x.total, v);
    if (v.lojaId) somarVendaMetas((x.porLoja[String(v.lojaId)] ??= zeradosMetas()), v);
  }
  return r;
}

/**
 * Monta e envia ao Minhas Metas (NexumCell) o realizado do mês de cada vendedor e gerente, loja a loja. Pessoas sem venda vão com zero.
 * rapido (13/12, envio na hora da baixa no caixa): só lê quem já tem o login liberado, sem acertar os logins (isso fica para o envio completo).
 */
export async function enviarMinhasMetas(tid: string, mes: string, op: { rapido?: boolean } = {}) {
  // 14/12: desligado pelo Admin Master para esta empresa: nada é calculado nem gravado (os dados de antes ficam guardados)
  if (metasDesligadasEm(await T(tid).get())) return { ok: false, mensagem: 'O Minhas Metas está desligado para esta empresa pelo Admin Master.', pessoas: 0 };
  if (!(await metasLigadas(tid))) return { ok: false, mensagem: 'Ninguém desta empresa está liberado no Minhas Metas ainda. O administrador envia a equipe em Minhas Metas > Equipe e aprovação.', pessoas: 0 };
  const dest = await destinoMetas(tid);
  const { de, ate } = limitesMes(mes), por = await realizadosMetas(tid, de, ate);
  // Fase 12: sem a contagem (falha na leitura), o envio segue sem os campos da conversão, e o Minhas Metas mantém os de antes
  // a conversão vai também no envio rápido: o Minhas Metas troca o realizado da pessoa inteiro a cada envio
  const conv = await contagemConversao(tid, de, ate).catch(() => null);
  // 13/12: o mesmo período do mês anterior (do dia 1 até o mesmo ponto do mês), para a variação do mês no Minhas Metas. No envio rápido não vai, e o Minhas Metas guarda o último.
  const ant = op.rapido ? null : await (async () => { const [a, m] = mes.split('-').map(Number), mesAnt = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`, la = limitesMes(mesAnt);
    return realizadosMetas(tid, la.de, mes === mesAtual() ? Math.min(la.ate, la.de + (agora() - de)) : la.ate); })().catch(() => null);
  const [emp, lojasSnap, membros] = await Promise.all([T(tid).get(), T(tid).collection('lojas').get(), T(tid).collection('membros').where('status', '==', 'ATIVO').get()]);
  const lojas = lojasSnap.docs.filter((l) => l.get('ativa') !== false && l.get('situacao') !== 'INATIVA').map((l) => ({ id: l.id, codigo: String(l.get('codigo') || l.id), nome: String(l.get('nome') || l.get('codigo') || 'Loja') }));
  // o Admin Master na Empresa de teste entra no Minhas Metas como dono, com qualquer perfil que escolheu no DATACON
  const master = (m: { get(c: string): any }) => m.get('origem') === 'ADMIN_MASTER_TESTE';
  // só entra no Minhas Metas quem o Admin Master liberou (login com a matrícula do DATACON); a equipe vai toda, para as vendas contarem
  const liberados = await (op.rapido ? liberadosMetas(tid) : sincronizarLogins(tid, String(emp.get('nome') || ''), membros.docs)).catch(() => new Set<string>());
  const ms = membros.docs.filter((m) => !master(m) && ['VENDEDOR', 'GERENTE'].includes(m.get('papel')) && m.get('cpf'));
  // uid e matrícula: a pessoa entra no Minhas Metas com o mesmo login do DATACON
  // 13/12: cada produto em quantidade e em R$ (o Minhas Metas usa o que o administrador configurou em cada categoria) e as vendas loja a loja
  const idsLojas = new Set(lojas.map((l) => l.id));
  const pessoas = ms.map((m) => { const pm = por[m.id], tot = pm?.total || zeradosMetas(), i = indicadoresDeMetas(tot);
    const porLoja = Object.fromEntries(Object.entries(pm?.porLoja || {}).filter(([id]) => idsLojas.has(id)));
    return { uid: m.id, matricula: m.get('matricula') || '', cpf: m.get('cpf'), nome: m.get('nome'), papel: m.get('papel'), aprovado: liberados.has(m.id), lojas: (m.get('lojas') as string[]) || [], aparelhos: i.aparelhos, aparelhosValor: i.aparelhosValor, capas: i.capas, peliculas: i.peliculas, acessorios: i.acessorios, acessoriosValor: i.acessoriosValor, outrosAcessoriosValor: i.outrosAcessoriosValor, faturamento: i.faturamento, ...(conv ? { vendasQtd: conv[m.id]?.vendas || 0, perdidas: conv[m.id]?.perdidas || 0 } : {}), produtos: tot, porLoja, ...(ant ? { anterior: ant[m.id]?.total || zeradosMetas(), anteriorPorLoja: Object.fromEntries(Object.entries(ant[m.id]?.porLoja || {}).filter(([id]) => idsLojas.has(id))) } : {}) }; });
  // administradores da empresa: entram como dono no Minhas Metas e configuram as metas de todas as lojas (não entram na equipe medida)
  const donos = membros.docs.filter((m) => m.get('papel') === 'ADMIN' || master(m)).map((m) => ({ uid: m.id, matricula: m.get('matricula') || '', cpf: m.get('cpf') || '', nome: m.get('nome') || '', aprovado: liberados.has(m.id) }));
  // a Empresa de teste de cada Admin Master vai com o próprio código (DEMO-...), para não misturar com a de outra conta da plataforma
  const dados = { origem: 'DATACON', acao: 'datacon', empresa: tid, empresaCodigo: tid.startsWith('DEMO-') ? tid : emp.get('codigo') || codigoEmpresa(tid), empresaNome: emp.get('nome') || '', mes, enviadoEm: agora(), completo: true, versaoMetas: 2, lojas, pessoas, donos };
  const semLojaGer = ms.filter((m) => m.get('papel') === 'GERENTE' && !((m.get('lojas') as string[]) || []).some((id) => idsLojas.has(id))).map((m) => String(m.get('nome') || m.get('matricula') || 'Gerente').split(' ')[0]);
  // 13/12: primeiro grava no próprio DATACON (o Minhas Metas novo lê daqui)
  let ok = false, msg = '';
  try {
    const r = await gravarMetasLocal(tid, dados);
    ok = true; msg = (r as any).ignorado ? 'Já havia dados mais novos deste mês no Minhas Metas.' : `${r.gravados} pessoa(s) de ${r.escopos} loja(s) atualizada(s) no Minhas Metas`;
    // a meta do gerente é a da loja dele; gerente sem loja ativa no cadastro não entra como gerente em nenhuma loja
    if (semLojaGer.length) msg += `. Gerente sem loja no cadastro: ${semLojaGer.slice(0, 5).join(', ')}${semLojaGer.length > 5 ? ` e mais ${semLojaGer.length - 5}` : ''}. Escolha a loja dele em Usuários.`;
  } catch (e: any) { msg = `Não deu para gravar o Minhas Metas: ${String(e?.message || e).slice(0, 200)}`; }
  await metaInt(tid).set({ mmLocal: { em: agora(), mes, ok, mensagem: msg.slice(0, 300) } }, { merge: true });
  // depois, enquanto o app antigo estiver em uso, a cópia para o servidor da NexumCell (só onde o destino está configurado)
  let okNexum = true;
  if (dest) {
    const corpo = JSON.stringify(dados), ts = String(agora());
    const assinatura = createHmac('sha256', dest.segredo).update(`${ts}.${corpo}`).digest('hex');
    // Fase 5: assinatura v2 com identificador unico e destino dentro do texto assinado (a v1 segue junto para servidores antigos)
    const idMsg = randomBytes(16).toString('hex'), assinaturaV2 = createHmac('sha256', dest.segredo).update(`v2.${ts}.${idMsg}.datacon-metas.${corpo}`).digest('hex');
    let msgN = '';
    try {
      const r = await fetch(dest.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Datacon-Ts': ts, 'X-Datacon-Assinatura': assinatura, 'X-Datacon-Versao': '2', 'X-Datacon-Id': idMsg, 'X-Datacon-Destino': 'datacon-metas', 'X-Datacon-Assinatura-V2': assinaturaV2 }, body: corpo, signal: AbortSignal.timeout(20000) });
      const j: any = await r.json().catch(() => ({}));
      okNexum = r.ok; msgN = okNexum ? '' : (j.erro || `HTTP ${r.status}`);
    } catch (e: any) { okNexum = false; msgN = e?.name === 'TimeoutError' ? 'O servidor da NexumCell não respondeu.' : String(e?.message || e); }
    if (!okNexum) msg += `. A cópia para o app antigo (NexumCell) falhou: ${msgN}`;
  }
  await metaInt(tid).set({ ultimoEnvio: { em: agora(), mes, ok: ok && okNexum, mensagem: msg.slice(0, 300), pessoas: pessoas.length, origem: dest ? dest.origem : 'DATACON' } }, { merge: true });
  await registrarEnvioMetas(tid, mes, ok && okNexum, msg).catch(() => null);
  return { ok, mensagem: msg, pessoas: pessoas.length };
}

/**
 * 12/12: entrada no Minhas Metas. Se o acesso da pessoa pode ainda não ter chegado ao Minhas Metas (nenhum envio certo
 * na última meia hora, ou o último envio foi antes de a pessoa ser liberada), envia a empresa agora, sem esperar as rotinas.
 * Quando o envio não dá certo e o Minhas Metas pode estar sem o acesso, diz o motivo em vez de deixar a pessoa tentando.
 */
export async function garantirMetasNoLogin(tid: string, liberadoEm = 0, opcional = false) {
  if (!tid) return;
  const e = await T(tid).get();
  if (!e.exists) { if (opcional) return; throw erro('failed-precondition', 'A empresa deste login não foi encontrada no DATACON. Fale com o administrador.'); }
  if (metasDesligadasEm(e)) { if (opcional) return; throw erro('permission-denied', MSG_METAS_DESLIGADO); }
  // 13/12: o Minhas Metas agora fica no próprio DATACON; vale a última gravação certa dele (mmLocal)
  const cfg = await metaInt(tid).get(), u: any = cfg.get('mmLocal') || null;
  if (u?.ok === true && Number(u.em) > Math.max(agora() - 30 * 60e3, Number(liberadoEm) || 0)) return;
  if (e.get('situacao') !== 'ATIVA') throw erro('failed-precondition', 'A empresa deste login não está ativa no DATACON. Fale com o administrador.');
  const nome = String(e.get('nome') || '').trim(), quem = nome ? `A empresa ${nome}` : 'A sua empresa';
  if (!(await metasLigadas(tid, cfg))) throw erro('failed-precondition', `${quem} ainda não tem ninguém liberado no Minhas Metas. O administrador envia a equipe no DATACON, em Minhas Metas > Equipe e aprovação.`);
  const r = await enviarMinhasMetas(tid, mesAtual()).catch((x: any) => ({ ok: false, mensagem: String(x?.message || x), pessoas: 0 }));
  if (r.ok) return;
  // o Minhas Metas já tem esta empresa de antes: deixa seguir com o que já está lá
  if (u?.ok === true) return;
  throw erro('failed-precondition', `O Minhas Metas ainda não recebeu os dados ${nome ? 'da empresa ' + nome : 'da sua empresa'}. Motivo: ${String(r.mensagem || 'sem resposta').slice(0, 160)}. Tente de novo em alguns minutos.`);
}

export const statusIntegracaoMetas = chamada('statusIntegracaoMetas', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'configuracoes.alterar');
  const m = await metaInt(c.tid).get();
  return { plataforma: await metasNaPlataforma(), usarPlataforma: m.get('usarPlataforma') === true, consentimento: m.get('consentimento') || null, ativo: !!m.get('ativo'), url: m.get('url') || '', temSegredo: !!m.get('segredo'), ultimoEnvio: m.get('ultimoEnvio') || null, atualizadoPor: m.get('atualizadoPor') || null };
});

export const enviarMinhasMetasAgora = chamada('enviarMinhasMetasAgora', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'configuracoes.alterar');
  await ligarMetasLocal(c.tid).catch(() => null); // 13/12: o pedido do administrador já liga o Minhas Metas da empresa
  return enviarMinhasMetas(c.tid, mesAtual());
});

export const integracaoMetasAgendada = onSchedule({ schedule: 'every 60 minutes', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  // Fase 3 (regra do SaaS): só as empresas que escolheram enviar (próprio servidor ou o da plataforma com autorização)
  const ids = (await db.collection('integracoesAtivas').where('metas', '==', true).get()).docs.map((d) => d.id);
  const hoje = new Date(agora() - BR), mes = mesAtual(), ant = mesDe(agora() - 6 * 864e5);
  for (const id of ids) {
    const t = { id }, e = await T(t.id).get(); if (e.get('situacao') !== 'ATIVA') continue;
    // nos primeiros dias do mês reenvia também o anterior (devoluções e recebimentos atrasados)
    if (hoje.getUTCDate() <= 5 && ant !== mes) await enviarMinhasMetas(t.id, ant).catch(() => null);
    await enviarMinhasMetas(t.id, mes).catch(() => null);
  }
});

// 13/12: a venda aparece no Minhas Metas na hora em que o caixa dá a baixa de recebido (pagaEm). Venda aberta não conta.
// Cada mudança que mexe nas metas (situação, total, devolução, vendedor ou loja) envia o mês da venda na hora, inclusive
// cancelamento ou devolução de uma venda de um mês anterior. Se o envio na hora não der certo, a empresa fica pendente
// (com o mês) e a rotina manda depois. A marca de cada venda evita reenviar quando a venda muda em algo que não conta.
const PENDENTES = db.collection('metasPendentes'), MARCAS_METAS = db.collection('metasVendaMarca');
export const marcaVendaMetas = (v: any) => JSON.stringify([v.status, Number(v.total) || 0, v.vendedorUid || '', v.lojaId || '', (v.devolucoes || []).length, Number(v.pagaEm) || 0, (v.itens || []).length]);
export const metasPorVenda = onDocumentWritten({ document: 'tenants/{tid}/vendas/{vid}', region: REGIAO }, async (ev) => {
  const tid = String(ev.params.tid), vid = String(ev.params.vid);
  const v: any = ev.data?.after?.exists ? ev.data.after.data() : null, pg = Number(v?.pagaEm) || 0;
  const ref = MARCAS_METAS.doc(`${tid}_${vid}`.replace(/\//g, '_').slice(0, 1400)), ant = await ref.get();
  if (!pg && !ant.exists) return; // ainda não passou pelo caixa
  const marca = v ? marcaVendaMetas(v) : '';
  if (ant.exists && ant.get('marca') === marca) return; // mudou algo que não conta nas metas
  const mes = pg ? mesDe(pg) : String(ant.get('mes') || '');
  if (!MES.test(mes)) return;
  const marcadaEm = agora();
  await PENDENTES.doc(tid).set({ em: marcadaEm, meses: FieldValue.arrayUnion(mes) }, { merge: true });
  const r = await enviarMinhasMetas(tid, mes, { rapido: true }).catch(() => ({ ok: false }));
  if (!r.ok) return; // a rotina tenta de novo
  await ref.set({ marca, mes, tid, em: agora() });
  const p = await PENDENTES.doc(tid).get();
  if (p.exists && Number(p.get('em')) === marcadaEm) await p.ref.delete().catch(() => null);
});
export const metasPendentesAgendada = onSchedule({ schedule: 'every 5 minutes', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  for (const p of (await PENDENTES.limit(100).get()).docs) {
    const marcada = Number(p.get('em')) || 0, meses = ((p.get('meses') as string[]) || []).filter((m) => MES.test(m));
    const e = await T(p.id).get();
    if (e.exists && e.get('situacao') === 'ATIVA' && !metasDesligadasEm(e)) for (const m of meses.length ? [...new Set(meses)].sort() : [mesAtual()]) await enviarMinhasMetas(p.id, m).catch(() => null);
    // só tira da fila se não chegou outra venda enquanto enviava
    const agoraP = await p.ref.get();
    if (!agoraP.exists || Number(agoraP.get('em')) <= marcada) await p.ref.delete().catch(() => null);
  }
  // Fase 5: novas tentativas dos envios que falharam; empresa inativa ou com o envio desligado sai da fila
  for (const f of (await FILA_INT.where('situacao', '==', 'PENDENTE').limit(50).get()).docs) {
    if ((Number(f.get('proximaEm')) || 0) > agora()) continue;
    const tid = String(f.get('tid') || ''), e = await T(tid).get();
    if (!e.exists || e.get('situacao') !== 'ATIVA' || metasDesligadasEm(e) || !(await metasLigadas(tid))) { await f.ref.delete().catch(() => null); continue; }
    await enviarMinhasMetas(tid, String(f.get('mes'))).catch(() => null);
  }
});

// ------------------------------------------------------------------ Minhas Metas: ligado uma vez pela plataforma, vale para todas as empresas

export const statusMetasPlataforma = chamada('statusMetasPlataforma', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const c = await CFG_METAS.get(), porVariavel = env('MINHAS_METAS_SEGREDO').length >= 32;
  let teste: { ok: boolean; mensagem: string } | null = null;
  if (req.data?.testar) {
    const d = await metasPlataforma();
    if (!d) teste = { ok: false, mensagem: 'Integração desligada.' };
    else try {
      const corpo = JSON.stringify({ origem: 'DATACON', acao: 'ping' }), ts = String(agora()), idP = randomBytes(16).toString('hex');
      const r = await fetch(d.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Datacon-Ts': ts, 'X-Datacon-Assinatura': createHmac('sha256', d.segredo).update(`${ts}.${corpo}`).digest('hex'), 'X-Datacon-Versao': '2', 'X-Datacon-Id': idP, 'X-Datacon-Destino': 'datacon-metas', 'X-Datacon-Assinatura-V2': createHmac('sha256', d.segredo).update(`v2.${ts}.${idP}.datacon-metas.${corpo}`).digest('hex') }, body: corpo, signal: AbortSignal.timeout(15000) });
      const j: any = await r.json().catch(() => ({}));
      teste = r.ok ? { ok: true, mensagem: 'Conectado ao Minhas Metas da NexumCell.' } : { ok: false, mensagem: j.erro || `HTTP ${r.status}` };
    } catch (e: any) { teste = { ok: false, mensagem: e?.name === 'TimeoutError' ? 'O servidor da NexumCell não respondeu.' : String(e?.message || e) }; }
  }
  // Fase 5: painel das integrações (empresa, mês, situação e o erro técnico; nenhum dado comercial)
  if (req.data?.reenviar) {
    const ref = FILA_INT.doc(String(req.data.reenviar).replace(/[^\w-]/g, '').slice(0, 150)), f = await ref.get();
    if (!f.exists) throw erro('not-found', 'Este envio não está mais na fila.');
    await ref.set({ situacao: 'PENDENTE', tentativas: 0, proximaEm: agora(), reenviadoEm: agora() }, { merge: true });
  }
  const fila = (await FILA_INT.orderBy('em', 'desc').limit(30).get()).docs.map((d) => ({ id: d.id, empresa: String(d.get('tid') || ''), mes: d.get('mes') || '', situacao: d.get('situacao') || '', tentativas: d.get('tentativas') || 0, proximaEm: d.get('proximaEm') || null, erro: d.get('ultimoErro') || '', desde: d.get('primeiraFalhaEm') || null }));
  const falhas24h = (await EVENTOS_INT.where('em', '>=', agora() - 864e5).limit(500).get()).docs.filter((d) => d.get('ok') === false).length;
  return { ativo: porVariavel || !!c.get('ativo'), porVariavel, url: c.get('url') || urlMinhasMetas(), temSegredo: porVariavel || !!c.get('segredo'), atualizadoPor: c.get('atualizadoPor') || null, teste, integracao: { fila, falhas24h } };
});

export const salvarMetasPlataforma = chamada('salvarMetasPlataforma', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), d = req.data || {};
  const ativo = d.ativo === true, url = String(d.url || '').trim() || urlMinhasMetas();
  if (!/^https:\/\/[^\s/]+\.[^\s]+$/.test(url)) throw erro('invalid-argument', 'Informe o endereço https do servidor da NexumCell (…/api/datacon-metas).');
  let segredo = String(d.segredo || '');
  if (d.gerar === true) segredo = randomBytes(32).toString('hex');
  if (segredo && segredo.length < 32) throw erro('invalid-argument', 'O segredo precisa ter pelo menos 32 caracteres.');
  const ant = await CFG_METAS.get();
  if (ativo && !segredo && !ant.get('segredo')) throw erro('invalid-argument', 'Gere ou informe o segredo compartilhado.');
  const k = segredo ? await chaveDaPlataforma() : null;
  await db.runTransaction(async (tx) => {
    await tx.get(CFG_METAS);
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(CFG_METAS, { ativo, url, ...(k ? { segredo: cifrar(k, segredo) } : {}), atualizadoEm: agora(), atualizadoPor: p.nome }, { merge: true });
    a.registrar({ operacao: ativo ? 'Envio ao Minhas Metas ligado' : 'Envio ao Minhas Metas desligado', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: url, depois: { ativo, segredoTrocado: !!segredo } });
    a.fechar();
  });
  // o segredo gerado aparece uma única vez, para colar no servidor da NexumCell (variável DATACON_SEGREDO)
  return { ok: true, segredoGerado: d.gerar === true ? segredo : null };
});
