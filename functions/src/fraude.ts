/**
 * Prevenção contra fraudes (item 42). Identifica e gera ALERTAS PARA ANÁLISE — nunca bloqueia operação sozinho
 * ("não bloquear automaticamente sem política definida e análise autorizada"). Cada alerta tem chave fixa
 * (o mesmo fato não gera dois alertas), avisa o administrador (aviso crítico ATIVIDADE_SUSPEITA) e é analisado por ele
 * (procedente / improcedente, com parecer), com registro na auditoria.
 *
 * Dois caminhos: na hora (tentativa de IMEI duplicado, tentativa de vender aparelho já vendido) e a rotina de
 * 30 em 30 minutos, que olha pagamentos, alterações, cancelamentos, acessos, divergências e movimentações.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, erro, exigirEmpresa, exigirPermissao, agora, REGIAO } from './contexto';
import { chamada, aoRecusar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';
import { regraHorario, cancelamentosFrequentes, movimentacoesAtipicas, acessosSuspeitos, pagamentoDivergente, TIPOS_FRAUDE } from './lib/fraude';

const T = (tid: string) => db.collection('tenants').doc(tid);
const DIA = 864e5;
export interface Alerta { tipo: keyof typeof TIPOS_FRAUDE; gravidade: 'MEDIA' | 'ALTA'; titulo: string; detalhe: string; lojaId?: string | null; uid?: string | null; nome?: string | null; ref?: string | null; chave: string }

/** Grava o alerta (uma vez por chave) e avisa o administrador. Devolve true se era novo. */
export async function alertar(tid: string, a: Alerta) {
  const ref = T(tid).collection('alertasFraude').doc(a.chave.replace(/[/\s]/g, '_').slice(0, 300));
  return db.runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) return false;
    tx.create(ref, { tipo: a.tipo, gravidade: a.gravidade, titulo: a.titulo, detalhe: a.detalhe, lojaId: a.lojaId || null, uid: a.uid || null, nome: a.nome || null, ref: a.ref || null, status: 'ABERTO', criadoEm: agora() });
    tx.create(T(tid).collection('notificacoes').doc(), { para: 'ADMIN', tipo: 'ATIVIDADE_SUSPEITA', texto: `${a.gravidade === 'ALTA' ? 'Alerta alto' : 'Alerta'}: ${a.titulo}. Analise em Prevenção de fraudes.`, ref: ref.id, lojaId: a.lojaId || null, lida: false, em: agora() });
    return true;
  });
}

// ------------------------------------------------------------------------------------------------ na hora

/** Tentativa de cadastrar IMEI/serial que já existe (entrada manual ou recebimento de compra). */
export async function alertaImeiDuplicado(tid: string, quem: { uid: string; nome: string }, lojaId: string | null, mensagem: string) {
  const imei = (mensagem.match(/\d{14,16}|[A-Z0-9]{6,}/) || [''])[0];
  await alertar(tid, { tipo: 'IMEI_DUPLICADO', gravidade: 'ALTA', titulo: `Tentativa de cadastrar IMEI/serial que já existe (${imei})`, detalhe: `${quem.nome} tentou dar entrada: ${mensagem}`, lojaId, uid: quem.uid, nome: quem.nome, chave: `imei_${imei}_${quem.uid}_${new Date(agora()).toISOString().slice(0, 10)}` }).catch(() => null);
}
/** Tentativa de vender aparelho que já consta como vendido. */
export async function alertaVendaDupla(tid: string, quem: { uid: string; nome: string }, lojaId: string, itens: any[]) {
  const ids = (itens || []).filter((i) => i?.itemTipo === 'APARELHO').map((i) => String(i.itemId)).slice(0, 10);
  if (!ids.length) return;
  const aps = await db.getAll(...ids.map((i) => T(tid).collection('aparelhos').doc(i)));
  for (const ap of aps) if (ap.exists && ap.get('status') === 'VENDIDO')
    await alertar(tid, { tipo: 'VENDA_DUPLA', gravidade: 'ALTA', titulo: `Tentativa de vender de novo o aparelho ${ap.get('codigo')}`, detalhe: `${quem.nome} tentou vender o IMEI ${ap.get('imei')}, já vendido na venda ${ap.get('venda')?.protocolo || '—'}.`, lojaId, uid: quem.uid, nome: quem.nome, ref: ap.id, chave: `vendadupla_${ap.id}_${quem.uid}` }).catch(() => null);
}

// ------------------------------------------------------------------------------------------------ rotina

export async function analisarEmpresa(tid: string, desde: number, acessos: any[]) {
  const t = agora(), E = T(tid), n0 = { n: 0 };
  const add = async (a: Alerta) => { if (await alertar(tid, a)) n0.n++; };
  const membros = Object.fromEntries((await E.collection('membros').get()).docs.map((d) => [d.id, d.data() as any]));

  // 1. aparelho vendido duas vezes: venda paga cujo aparelho aponta para outra venda
  const pagas = (await E.collection('vendas').where('pagaEm', '>=', desde).get()).docs;
  const apIds = [...new Set(pagas.flatMap((v) => (v.get('itens') || []).filter((i: any) => i.itemTipo === 'APARELHO').map((i: any) => i.itemId)))].slice(0, 300);
  const aps = apIds.length ? Object.fromEntries((await db.getAll(...apIds.map((i) => E.collection('aparelhos').doc(i)))).map((a) => [a.id, a])) : {};
  for (const v of pagas) {
    if (!['PAGA', 'DEVOLVIDA_PARCIAL'].includes(v.get('status'))) continue;
    for (const i of (v.get('itens') || []).filter((x: any) => x.itemTipo === 'APARELHO')) {
      const ap = aps[i.itemId], dev = (v.get('devolucoes') || []).some((d: any) => (d.itens || []).some((x: any) => x.itemId === i.itemId));
      if (ap?.exists && !dev && ap.get('venda')?.id && ap.get('venda').id !== v.id)
        await add({ tipo: 'VENDA_DUPLA', gravidade: 'ALTA', titulo: `Aparelho ${ap.get('codigo')} ligado a duas vendas`, detalhe: `IMEI ${ap.get('imei')} está na venda ${v.get('protocolo')} e consta vendido na ${ap.get('venda').protocolo}.`, lojaId: v.get('lojaId'), ref: v.id, chave: `duas_${ap.id}_${v.id}` });
    }
    // 2. pagamento divergente
    const pd = pagamentoDivergente(v.data());
    if (pd) await add({ tipo: 'PAGAMENTO_DIVERGENTE', gravidade: 'ALTA', titulo: `Pagamento da venda ${v.get('protocolo')} não bate com o total`, detalhe: pd, lojaId: v.get('lojaId'), uid: v.get('vendedorUid'), nome: v.get('vendedorNome'), ref: v.id, chave: `pag_${v.id}` });
    // desconto alto (alteração incomum de preço na venda)
    if ((Number(v.get('descontoPct')) || 0) >= 25) await add({ tipo: 'ALTERACAO_INCOMUM', gravidade: 'MEDIA', titulo: `Desconto de ${Number(v.get('descontoPct')).toFixed(1).replace('.', ',')}% na venda ${v.get('protocolo')}`, detalhe: `Vendedor ${v.get('vendedorNome')}; autorizado por ${v.get('descontoAutorizadoPor') || '—'}.`, lojaId: v.get('lojaId'), uid: v.get('vendedorUid'), nome: v.get('vendedorNome'), ref: v.id, chave: `desc_${v.id}` });
  }
  // caixa fechado com diferença relevante
  for (const cx of (await E.collection('caixas').where('fechadoEm', '>=', desde).get()).docs) {
    const dif = (cx.get('fechamento')?.divergencias || []).reduce((s: number, d: any) => s + Math.abs(Number(d.diferenca) || 0), 0);
    if (dif >= 50) await add({ tipo: 'PAGAMENTO_DIVERGENTE', gravidade: dif >= 200 ? 'ALTA' : 'MEDIA', titulo: `Caixa ${cx.get('codigo')} fechado com R$ ${dif.toFixed(2).replace('.', ',')} de diferença`, detalhe: `${cx.get('lojaNome')} · operador ${cx.get('operadorNome')}. Justificativa: ${cx.get('fechamento')?.obs || '—'}`, lojaId: cx.get('lojaId'), uid: cx.get('operadorUid') || null, nome: cx.get('operadorNome'), ref: cx.id, chave: `caixa_${cx.id}` });
  }

  // 3. alterações incomuns pela auditoria: fora do horário, IMEI trocado, preço derrubado, rajada de alterações
  const aud = (await E.collection('auditoria').where('em', '>=', desde).get()).docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
  const porPessoaHora: Record<string, any[]> = {};
  for (const r of aud) {
    const h = regraHorario(r, membros[r.uid]?.papel);
    if (h) await add({ tipo: 'ALTERACAO_INCOMUM', gravidade: 'MEDIA', titulo: `${r.nome}: "${r.operacao}" às ${h}`, detalhe: `Operação fora do horário comercial (23h às 5h)${r.alvo ? `, em ${r.alvo}` : ''}.`, lojaId: r.loja || null, uid: r.uid, nome: r.nome, ref: r.id, chave: `hora_${r.uid}_${new Date(r.em - 3 * 3600e3).toISOString().slice(0, 10)}` });
    if (r.operacao === 'Cadastro de aparelho corrigido') {
      if (r.depois?.imei || r.depois?.imei2) await add({ tipo: 'ALTERACAO_INCOMUM', gravidade: 'ALTA', titulo: `IMEI do aparelho ${r.alvo} alterado`, detalhe: `${r.nome} trocou ${r.antes?.imei || r.antes?.imei2 || '—'} por ${r.depois?.imei || r.depois?.imei2}. Motivo: ${r.motivo || '—'}`, lojaId: r.loja, uid: r.uid, nome: r.nome, ref: r.id, chave: `imeialt_${r.id}` });
      const pa = Number(r.antes?.preco), pd = Number(r.depois?.preco);
      if (pa > 0 && pd > 0 && pd <= pa * 0.7) await add({ tipo: 'ALTERACAO_INCOMUM', gravidade: 'MEDIA', titulo: `Preço do aparelho ${r.alvo} reduzido em ${Math.round((1 - pd / pa) * 100)}%`, detalhe: `${r.nome}: de R$ ${pa.toFixed(2)} para R$ ${pd.toFixed(2)}. Motivo: ${r.motivo || '—'}`, lojaId: r.loja, uid: r.uid, nome: r.nome, ref: r.id, chave: `preco_${r.id}` });
    }
    const k = `${r.uid}_${new Date(r.em).toISOString().slice(0, 13)}`; (porPessoaHora[k] ||= []).push(r);
  }
  for (const [k, l] of Object.entries(porPessoaHora)) if (l.length >= 60 && l[0].uid)
    await add({ tipo: 'ALTERACAO_INCOMUM', gravidade: 'MEDIA', titulo: `${l[0].nome}: ${l.length} operações em uma hora`, detalhe: `Mais comuns: ${[...new Set(l.map((x) => x.operacao))].slice(0, 4).join(', ')}.`, uid: l[0].uid, nome: l[0].nome, chave: `rajada_${k}` });

  // 4. cancelamentos frequentes (7 dias)
  const sem = t - 7 * DIA;
  const [canc, criadas] = await Promise.all([E.collection('vendas').where('canceladoEm', '>=', sem).get(), E.collection('vendas').where('criadoEm', '>=', sem).get()]);
  for (const x of cancelamentosFrequentes(canc.docs.map((d) => d.data()), criadas.docs.map((d) => d.data())))
    await add({ tipo: 'CANCELAMENTOS_FREQUENTES', gravidade: x.pct >= 50 ? 'ALTA' : 'MEDIA', titulo: `${x.nome}: ${x.canceladas} cancelamento(s) em 7 dias`, detalhe: `${x.canceladas} de ${x.criadas} venda(s) abertas pela pessoa (${x.pct}%). Protocolos: ${x.protocolos.slice(0, 6).join(', ')}.`, uid: x.uid, nome: x.nome, chave: `canc_${x.uid}_${new Date(t - 3 * 3600e3).toISOString().slice(0, 10)}` });

  // 5. acessos suspeitos (contas desta empresa)
  for (const x of acessosSuspeitos(acessos.filter((a) => membros[a.uid]), t))
    await add({ tipo: 'ACESSO_SUSPEITO', gravidade: x.gravidade, titulo: `${membros[x.uid]?.nome || 'Usuário'}: ${x.motivo}`, detalhe: x.detalhe, uid: x.uid, nome: membros[x.uid]?.nome || null, chave: `acesso_${x.uid}_${x.tipo}_${new Date(t - 3 * 3600e3).toISOString().slice(0, 10)}` });

  // 6. divergências de estoque
  for (const inv of (await E.collection('inventarios').where('finalizadoEm', '>=', desde).get()).docs) {
    const r = inv.get('resumo') || {}, falt = Number(r.FALTANTE) || 0;
    if (falt + (Number(r.NAO_ESPERADO) || 0) > 0) await add({ tipo: 'DIVERGENCIA_ESTOQUE', gravidade: falt >= 3 ? 'ALTA' : 'MEDIA', titulo: `Inventário ${inv.get('codigo')} com ${falt} item(ns) faltante(s)`, detalhe: `${inv.get('lojaNome')}: faltantes ${falt}, excedentes ${r.EXCEDENTE || 0}, não esperados ${r.NAO_ESPERADO || 0}.`, lojaId: inv.get('lojaId'), ref: inv.id, chave: `inv_${inv.id}` });
  }
  for (const tr of (await E.collection('transferencias').where('recebidoEm', '>=', desde).get()).docs)
    if ((tr.get('divergencias') || []).length) await add({ tipo: 'DIVERGENCIA_ESTOQUE', gravidade: (tr.get('divergencias') as string[]).some((x) => /IMEI/.test(x)) ? 'ALTA' : 'MEDIA', titulo: `Transferência ${tr.get('protocolo')} chegou com divergência`, detalhe: (tr.get('divergencias') as string[]).join('; '), lojaId: tr.get('destinoId'), ref: tr.id, chave: `transf_${tr.id}` });

  // 7. movimentações atípicas (7 dias): perdas, extravios e ajustes repetidos pela mesma pessoa, ou ajuste grande
  const mov = (await E.collection('movimentacoes').where('em', '>=', sem).get()).docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
  for (const x of movimentacoesAtipicas(mov))
    await add({ tipo: 'MOVIMENTACAO_ATIPICA', gravidade: x.gravidade, titulo: x.titulo, detalhe: x.detalhe, lojaId: x.lojaId, uid: x.uid, nome: x.nome, chave: x.chave });
  return n0.n;
}

export const analiseFraudes = onSchedule({ schedule: 'every 30 minutes', region: REGIAO, timeZone: 'America/Sao_Paulo', timeoutSeconds: 540 }, async () => {
  const desde = agora() - 2 * 3600e3;
  const acessos = (await db.collection('plataforma').doc('tecnico').collection('acessos').where('em', '>=', agora() - DIA).get()).docs.map((d) => d.data());
  for (const t of (await db.collection('tenants').where('situacao', '==', 'ATIVA').get()).docs) {
    try { await analisarEmpresa(t.id, desde, acessos); } catch (e) { console.error('analiseFraudes', t.id, e); }
  }
});

/** O administrador roda a análise na hora (últimas 24 horas). */
export const analisarFraudesAgora = chamada('analisarFraudesAgora', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'auditoria.ver');
  const acessos = (await db.collection('plataforma').doc('tecnico').collection('acessos').where('em', '>=', agora() - DIA).get()).docs.map((d) => d.data());
  return { novos: await analisarEmpresa(c.tid, agora() - DIA, acessos) };
});

/** Análise humana: em análise, procedente ou improcedente, com parecer. Não desfaz nem bloqueia nada sozinho. */
export const analisarAlerta = chamada('analisarAlerta', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}; exigirPermissao(c, 'auditoria.ver');
  const status = ['EM_ANALISE', 'PROCEDENTE', 'IMPROCEDENTE'].includes(d.status) ? d.status : null, parecer = texto(d.parecer, 1000);
  if (!status) throw erro('invalid-argument', 'Situação inválida.');
  if (status !== 'EM_ANALISE' && parecer.length < 10) throw erro('invalid-argument', 'Escreva o parecer da análise (pelo menos 10 caracteres).');
  const ref = c.tenantRef.collection('alertasFraude').doc(String(d.id || ''));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Alerta não encontrado.');
    if (['PROCEDENTE', 'IMPROCEDENTE'].includes(s.get('status'))) throw erro('failed-precondition', 'Alerta já concluído.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status, ...(status === 'EM_ANALISE' ? { emAnalisePor: c.nome, emAnaliseEm: agora() } : { analise: { por: c.nome, uid: c.uid, em: agora(), parecer } }) });
    a.registrar({ operacao: `Alerta de fraude: ${status === 'EM_ANALISE' ? 'em análise' : status === 'PROCEDENTE' ? 'procedente' : 'improcedente'}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get('lojaId'), alvo: s.get('titulo'), antes: { status: s.get('status') }, depois: { status }, motivo: parecer || undefined, autorizacao: c.uid });
    a.fechar();
  });
  return { ok: true };
});

// ------------------------------------------------------------------------------------------------ ganchos

/** Quem tentou: só conta de empresa com tid (a plataforma não opera nas empresas). */
async function quem(req: any) {
  const tid = req.auth?.token?.tid, uid = req.auth?.uid;
  if (!tid || !uid || req.auth?.token?.plat) return null;
  const m = await T(tid).collection('membros').doc(uid).get();
  return m.exists ? { tid, uid, nome: String(m.get('nome') || '') } : null;
}
const imeiDup = async (req: any, e: any) => {
  if (e.code !== 'already-exists' || !/já está cadastrado/.test(e.message)) return;
  const q = await quem(req); if (q) await alertaImeiDuplicado(q.tid, q, req.data?.lojaId ? String(req.data.lojaId) : null, e.message);
};
aoRecusar('entradaAparelhos', imeiDup);
aoRecusar('receberPedidoCompra', imeiDup);
aoRecusar('alterarAparelho', imeiDup);
aoRecusar('criarVenda', async (req, e) => {
  if (e.code !== 'failed-precondition' || !/não está disponível \(VENDIDO\)/.test(e.message)) return;
  const q = await quem(req); if (q) await alertaVendaDupla(q.tid, q, String(req.data?.lojaId || ''), req.data?.itens || []);
});
