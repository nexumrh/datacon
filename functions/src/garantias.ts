/**
 * Garantias e assistência (item 36). A garantia nasce na baixa da venda (aparelho VENDIDO com garantiaAte, prazo da
 * configuração da empresa, mínimo legal de 90 dias). Aqui ficam a consulta por IMEI/protocolo, as solicitações de
 * assistência com histórico e situação, e os alertas de vencimento e de prazo de reparo (30 dias, CDC art. 18 §1º).
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { FieldValue } from 'firebase-admin/firestore';
import { db, erro, exigirEmpresa, exigirPermissao, exigirLoja, agora, REGIAO, CtxEmpresa } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto, codigo, soDigitos } from './lib/valida';

const DIA = 864e5;
export const PRAZO_REPARO_DIAS = 30;
export const ETAPAS: Record<string, { rotulo: string; de: string[] }> = {
  ENVIADA: { rotulo: 'Enviada para a assistência técnica', de: ['ABERTA'] },
  EM_REPARO: { rotulo: 'Em reparo', de: ['ABERTA', 'ENVIADA'] },
  PRONTA: { rotulo: 'Pronta para retirada', de: ['ABERTA', 'ENVIADA', 'EM_REPARO'] },
  ENTREGUE: { rotulo: 'Entregue ao cliente', de: ['PRONTA'] },
  RECUSADA: { rotulo: 'Recusada (fora da garantia ou mau uso)', de: ['ABERTA', 'ENVIADA', 'EM_REPARO'] },
  TROCA: { rotulo: 'Resolvida com troca do aparelho', de: ['ABERTA', 'ENVIADA', 'EM_REPARO', 'PRONTA'] },
  CANCELADA: { rotulo: 'Cancelada', de: ['ABERTA'] },
};
const FINAIS = ['ENTREGUE', 'RECUSADA', 'TROCA', 'CANCELADA'];

/** Situação da garantia de um aparelho (pura, testável). */
export function situacaoGarantia(ap: { status?: string; garantiaAte?: number | null }, agoraMs: number) {
  if (ap.status !== 'VENDIDO' || !ap.garantiaAte) return { situacao: 'SEM_GARANTIA' as const, diasRestantes: 0 };
  const dias = Math.ceil((ap.garantiaAte - agoraMs) / DIA);
  return dias >= 0 ? { situacao: 'EM_GARANTIA' as const, diasRestantes: dias } : { situacao: 'VENCIDA' as const, diasRestantes: dias };
}

async function acharAparelho(c: CtxEmpresa, d: any) {
  const A = c.tenantRef.collection('aparelhos');
  const imei = soDigitos(d.imei), cod = texto(d.codigo, 20).toUpperCase(), prot = texto(d.protocolo, 30).toUpperCase();
  if (imei.length === 15) return (await A.where('imei', '==', imei).limit(1).get()).docs[0];
  if (cod) return (await A.where('codigo', '==', cod).limit(1).get()).docs[0];
  if (prot) {
    const v = (await c.tenantRef.collection('vendas').where('protocolo', '==', prot).limit(1).get()).docs[0];
    if (!v) return undefined;
    const ids = (v.get('itens') || []).filter((i: any) => i.itemTipo === 'APARELHO').map((i: any) => i.itemId);
    return ids.length ? await A.doc(ids[0]).get() : undefined;
  }
  throw erro('invalid-argument', 'Informe o IMEI (15 dígitos), o código do aparelho ou o protocolo da venda.');
}

function dadosGarantia(ap: FirebaseFirestore.DocumentSnapshot, v: FirebaseFirestore.DocumentSnapshot | null) {
  const g = situacaoGarantia(ap.data() as any, agora());
  return {
    aparelho: { id: ap.id, codigo: ap.get('codigo'), imei: ap.get('imei'), descricao: [ap.get('marca'), ap.get('modelo'), ap.get('capacidade'), ap.get('cor')].filter(Boolean).join(' '), status: ap.get('status') },
    venda: v?.exists ? { id: v.id, protocolo: v.get('protocolo'), em: v.get('pagaEm') || v.get('criadoEm'), lojaId: v.get('lojaId'), lojaNome: v.get('lojaNome'), vendedorNome: v.get('vendedorNome'),
      notaFiscal: v.get('notaFiscal')?.numero ? { numero: v.get('notaFiscal').numero, serie: v.get('notaFiscal').serie, chave: v.get('notaFiscal').chave, status: v.get('notaFiscal').status } : null } : null,
    cliente: v?.exists ? { id: v.get('clienteId'), nome: v.get('clienteNome'), cpfMasc: v.get('clienteCpfMasc') || null } : null,
    garantiaAte: ap.get('garantiaAte') || null, ...g,
  };
}

/** Consulta pelo IMEI, código ou protocolo. A pessoa precisa ter garantias.ver e a loja da venda no alcance. */
export const consultarGarantia = chamada('consultarGarantia', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'garantias.ver');
  const ap = await acharAparelho(c, req.data || {});
  if (!ap?.exists) throw erro('not-found', 'Aparelho não encontrado nesta empresa.');
  const v = ap.get('venda')?.id ? await c.tenantRef.collection('vendas').doc(ap.get('venda').id).get() : null;
  const loja = v?.exists ? v.get('lojaId') : ap.get('lojaId');
  if (c.escopo !== 'todas' && !c.lojas.includes(loja)) throw erro('permission-denied', 'Este aparelho foi vendido em uma loja fora do seu alcance. Peça para a loja da venda ou para o administrador.');
  if (c.escopo === 'proprio' && v?.exists && v.get('vendedorUid') !== c.uid) throw erro('permission-denied', 'Você só consulta garantias das suas vendas. Peça ao gerente.');
  const ass = await c.tenantRef.collection('assistencias').where('aparelho.id', '==', ap.id).orderBy('criadoEm', 'desc').limit(20).get();
  return { ...dadosGarantia(ap, v), assistencias: ass.docs.map((a) => ({ id: a.id, codigo: a.get('codigo'), status: a.get('status'), defeito: a.get('defeito'), criadoEm: a.get('criadoEm') })) };
});

export const abrirAssistencia = chamada('abrirAssistencia', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'garantias.cadastrar');
  const lojaId = String(d.lojaId || ''); exigirLoja(c, lojaId);
  const defeito = texto(d.defeito, 1000), estado = texto(d.estado, 500);
  if (!defeito) throw erro('invalid-argument', 'Descreva o defeito relatado pelo cliente.');
  const acessorios = (Array.isArray(d.acessorios) ? d.acessorios : []).map((x: any) => texto(x, 60)).filter(Boolean).slice(0, 10);
  const apRef = c.tenantRef.collection('aparelhos').doc(String(d.aparelhoId || '')), ref = c.tenantRef.collection('assistencias').doc(), cont = c.tenantRef.collection('meta').doc('contadores');
  const loja = await c.tenantRef.collection('lojas').doc(lojaId).get();
  if (!loja.exists) throw erro('invalid-argument', 'Loja inválida.');
  return db.runTransaction(async (tx) => {
    const ap = await tx.get(apRef), ct = await tx.get(cont);
    if (!ap.exists) throw erro('not-found', 'Aparelho não encontrado.');
    if (ap.get('status') !== 'VENDIDO') throw erro('failed-precondition', 'Só aparelho vendido tem garantia ao cliente. Aparelho do estoque com defeito usa a movimentação "assistência".');
    if (ap.get('assistenciaAberta')) throw erro('failed-precondition', `Já existe a assistência ${ap.get('assistenciaAberta').codigo} aberta para este aparelho.`);
    const v = ap.get('venda')?.id ? await tx.get(c.tenantRef.collection('vendas').doc(ap.get('venda').id)) : null;
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const g = dadosGarantia(ap, v), n = (Number(ct.get('AST')) || 0) + 1, cod = codigo('AST', n);
    if (g.situacao !== 'EM_GARANTIA' && d.foraDaGarantia !== true) throw erro('failed-precondition', `Garantia vencida em ${new Date(ap.get('garantiaAte') - 3 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('/')}. Confirme para abrir como serviço fora da garantia.`);
    tx.set(cont, { AST: n }, { merge: true });
    const doc = { codigo: cod, status: 'ABERTA', emGarantia: g.situacao === 'EM_GARANTIA', garantiaAte: g.garantiaAte, aparelho: g.aparelho, venda: g.venda, cliente: g.cliente,
      lojaId, lojaNome: loja.get('nome'), defeito, estado, acessorios, senhaInformada: d.senhaInformada === true, contato: texto(d.contato, 60) || null,
      prazoLegal: agora() + PRAZO_REPARO_DIAS * DIA, assistenciaTecnica: null, laudo: null, criadoEm: agora(), criadoPor: c.nome, criadoUid: c.uid, atualizadoEm: agora(),
      historico: [{ em: agora(), por: c.nome, evento: `Assistência aberta ${g.situacao === 'EM_GARANTIA' ? 'na garantia' : 'fora da garantia'}`, obs: defeito }] };
    tx.create(ref, doc);
    tx.update(apRef, { assistenciaAberta: { id: ref.id, codigo: cod } });
    notificar(tx, c.tid, 'LOJA', 'ASSISTENCIA', `Assistência ${cod} aberta: ${g.aparelho.descricao} (IMEI ${g.aparelho.imei}).`, ref.id, lojaId);
    a.registrar({ operacao: 'Assistência aberta', uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: `${cod} ${g.aparelho.imei}`, depois: { emGarantia: doc.emGarantia, defeito } });
    a.fechar();
    return { id: ref.id, ...doc };
  });
});

export const atualizarAssistencia = chamada('atualizarAssistencia', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'garantias.cadastrar');
  const etapa = String(d.etapa || ''), obs = texto(d.obs, 1000), ref = c.tenantRef.collection('assistencias').doc(String(d.id || ''));
  if (!ETAPAS[etapa] && etapa !== 'NOTA') throw erro('invalid-argument', 'Etapa inválida.');
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Assistência não encontrada.');
    exigirLoja(c, s.get('lojaId'));
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (etapa === 'NOTA') { if (!obs) throw erro('invalid-argument', 'Escreva a anotação.'); tx.update(ref, { historico: FieldValue.arrayUnion({ em: agora(), por: c.nome, evento: 'Anotação', obs }), atualizadoEm: agora() }); a.fechar(); return; }
    if (!ETAPAS[etapa].de.includes(s.get('status'))) throw erro('failed-precondition', `Não dá para ir de "${s.get('status')}" para "${ETAPAS[etapa].rotulo}".`);
    if (['RECUSADA', 'CANCELADA', 'TROCA'].includes(etapa) && !obs) throw erro('invalid-argument', 'Informe o motivo.');
    if (etapa === 'ENVIADA' && !texto(d.assistenciaTecnica, 120)) throw erro('invalid-argument', 'Informe para qual assistência técnica foi enviado.');
    const upd: any = { status: etapa, atualizadoEm: agora(), historico: FieldValue.arrayUnion({ em: agora(), por: c.nome, evento: ETAPAS[etapa].rotulo, obs: obs || null }) };
    if (etapa === 'ENVIADA') upd.assistenciaTecnica = { nome: texto(d.assistenciaTecnica, 120), os: texto(d.os, 40) || null, enviadoEm: agora() };
    if (etapa === 'PRONTA' || etapa === 'RECUSADA') upd.laudo = texto(d.laudo, 2000) || obs || null;
    if (etapa === 'TROCA') upd.troca = { protocolo: texto(d.protocoloTroca, 30) || null };
    if (FINAIS.includes(etapa)) upd.encerradoEm = agora();
    tx.update(ref, upd);
    if (FINAIS.includes(etapa)) tx.update(c.tenantRef.collection('aparelhos').doc(s.get('aparelho').id), { assistenciaAberta: FieldValue.delete() });
    if (etapa === 'PRONTA') notificar(tx, c.tid, 'LOJA', 'ASSISTENCIA', `Assistência ${s.get('codigo')} pronta: avise o cliente ${s.get('cliente')?.nome || ''} para retirar.`, ref.id, s.get('lojaId'));
    a.registrar({ operacao: `Assistência: ${ETAPAS[etapa].rotulo}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get('lojaId'), alvo: s.get('codigo'), antes: { status: s.get('status') }, depois: { status: etapa }, motivo: obs || undefined });
    a.fechar();
  });
  return { ok: true };
});

/** Garantias vencendo (lista para a loja ligar para o cliente) — só as lojas no alcance. */
export const garantiasVencendo = chamada('garantiasVencendo', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'garantias.ver');
  const dias = Math.max(1, Math.min(90, Number(req.data?.dias) || 30));
  const s = await c.tenantRef.collection('aparelhos').where('status', '==', 'VENDIDO').where('garantiaAte', '>=', agora()).where('garantiaAte', '<=', agora() + dias * DIA).orderBy('garantiaAte').limit(500).get();
  const l = s.docs.filter((d) => c.escopo === 'todas' || c.lojas.includes(d.get('lojaId')));
  const vendas = await Promise.all(l.map((d) => (d.get('venda')?.id ? c.tenantRef.collection('vendas').doc(d.get('venda').id).get() : Promise.resolve(null))));
  return { itens: l.map((d, i) => ({ d, v: vendas[i] })).filter(({ v }) => c.escopo !== 'proprio' || v?.get('vendedorUid') === c.uid).map(({ d, v }) => dadosGarantia(d, v)) };
});

/** Alertas diários: garantias que vencem em 7 dias e assistências perto do prazo legal de 30 dias. */
export const alertasGarantia = onSchedule({ schedule: '20 7 * * *', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  const ts = await db.collection('tenants').where('situacao', '==', 'ATIVA').get();
  const ini = agora() + 7 * DIA, fim = ini + DIA;
  for (const t of ts.docs) {
    const lote = db.batch(); let n = 0;
    const venc = await t.ref.collection('aparelhos').where('status', '==', 'VENDIDO').where('garantiaAte', '>=', ini).where('garantiaAte', '<', fim).get();
    const porLoja: Record<string, string[]> = {};
    venc.docs.forEach((d) => { (porLoja[d.get('lojaId')] ||= []).push(`${d.get('codigo')} (${d.get('marca')} ${d.get('modelo')})`); });
    for (const [lojaId, l] of Object.entries(porLoja)) { lote.create(t.ref.collection('notificacoes').doc(), { para: 'LOJA', lojaId, tipo: 'GARANTIA_VENCENDO', texto: `${l.length} garantia(s) vencem em 7 dias: ${l.slice(0, 6).join(', ')}${l.length > 6 ? '…' : ''}`, ref: null, lida: false, em: agora() }); n++; }
    const abertas = await t.ref.collection('assistencias').where('status', 'in', ['ABERTA', 'ENVIADA', 'EM_REPARO']).get();
    for (const a of abertas.docs) {
      const falta = Math.ceil((a.get('prazoLegal') - agora()) / DIA), marco = falta <= 0 ? 'vencido' : falta <= 5 ? '5' : falta <= 10 ? '10' : null;
      if (!marco || a.get('avisoPrazo') === marco) continue;
      lote.create(t.ref.collection('notificacoes').doc(), { para: 'LOJA', lojaId: a.get('lojaId'), tipo: 'ASSISTENCIA_PRAZO', texto: marco === 'vencido' ? `Assistência ${a.get('codigo')} passou de 30 dias: o cliente pode exigir troca, devolução do valor ou abatimento.` : `Assistência ${a.get('codigo')}: faltam ${falta} dia(s) para o prazo de 30 dias.`, ref: a.id, lida: false, em: agora() });
      if (marco === 'vencido') lote.create(t.ref.collection('notificacoes').doc(), { para: 'ADMIN', lojaId: a.get('lojaId'), tipo: 'ASSISTENCIA_PRAZO', texto: `Assistência ${a.get('codigo')} (${a.get('lojaNome')}) passou do prazo legal de 30 dias.`, ref: a.id, lida: false, em: agora() });
      lote.update(a.ref, { avisoPrazo: marco }); n++;
    }
    if (n) await lote.commit();
  }
});
