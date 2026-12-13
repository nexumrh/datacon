/**
 * DATACON CAIXA (itens 25 e 26): sessões de caixa por operador e loja. O recebimento das vendas (pelo protocolo) só
 * acontece com o caixa aberto; o fechamento compara o esperado com o contado em cada forma de pagamento.
 */
import { FieldValue } from 'firebase-admin/firestore';
import { db, erro, exigirEmpresa, exigirPermissao, exigirLoja, CtxEmpresa, agora } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { codigo, texto } from './lib/valida';
import { esperadoCaixa, divergenciasCaixa, Lancamento } from './lib/financeiro';
import { r2 } from './lib/vendas';
import { pode } from './lib/perms';
import { enviarEmail, emailLigado } from './email';
import { exigirTreinamento } from './treinamento';

const col = (c: CtxEmpresa, n: string) => c.tenantRef.collection(n);

/** Caixa aberto do próprio operador, na loja indicada (usado também pelo recebimento das vendas). */
export async function caixaDoOperador(c: CtxEmpresa, caixaId: string, tx?: FirebaseFirestore.Transaction) {
  const ref = col(c, 'caixas').doc(caixaId || '-'), s = tx ? await tx.get(ref) : await ref.get();
  if (!caixaId || !s.exists) throw erro('failed-precondition', 'Abra o caixa antes de receber.');
  if (s.get('status') !== 'ABERTO') throw erro('failed-precondition', 'Este caixa já foi fechado.');
  if (s.get('operadorUid') !== c.uid) throw erro('permission-denied', 'Este caixa é de outro operador.');
  return s;
}

export const abrirCaixa = chamada('abrirCaixa', async (req) => {
  const c = await exigirEmpresa(req), lojaId = String(req.data?.lojaId || ''), valorInicial = r2(Number(req.data?.valorInicial) || 0);
  exigirPermissao(c, 'caixa.cadastrar'); exigirLoja(c, lojaId);
  await exigirTreinamento(c);
  if (valorInicial < 0) throw erro('invalid-argument', 'Valor inicial inválido.');
  const loja = await col(c, 'lojas').doc(lojaId).get();
  if (!loja.exists || loja.get('situacao') !== 'ATIVA') throw erro('invalid-argument', 'Loja inválida.');
  const ab = await col(c, 'caixas').where('operadorUid', '==', c.uid).where('status', '==', 'ABERTO').limit(1).get();
  if (!ab.empty) throw erro('failed-precondition', `Você já tem o caixa ${ab.docs[0].get('codigo')} aberto. Feche-o antes.`);
  const ref = col(c, 'caixas').doc();
  const r = await db.runTransaction(async (tx) => {
    const ct = await tx.get(col(c, 'meta').doc('contadores')), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const n = (Number(ct.get('CX')) || 0) + 1, cod = codigo('CX', n, 6);
    tx.set(col(c, 'meta').doc('contadores'), { CX: n }, { merge: true });
    tx.create(ref, { codigo: cod, lojaId, lojaNome: loja.get('nome'), operadorUid: c.uid, operadorNome: c.nome, valorInicial, status: 'ABERTO', abertoEm: agora(), obs: texto(req.data?.obs, 200) });
    a.registrar({ operacao: 'Caixa aberto', uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: cod, depois: { valorInicial } });
    a.fechar();
    return { id: ref.id, codigo: cod };
  });
  const estornos = await descontarEstornosSolution(c, ref.id, lojaId).catch(() => ({ qtd: 0, total: 0 }));
  return { ...r, estornos };
});

/**
 * Estornos de cancelamentos feitos pelo SOLUTION quando a loja estava sem caixa aberto:
 * saem sozinhos, em dinheiro, do caixa que acabou de abrir (não há tela de estorno no caixa).
 */
async function descontarEstornosSolution(c: CtxEmpresa, caixaId: string, lojaId: string) {
  const vs = await col(c, 'vendas').where('lojaId', '==', lojaId).where('estornoPendente', '==', true).limit(100).get();
  let qtd = 0, total = 0;
  for (const d of vs.docs) {
    const v0: any = d.data();
    const temSolution = (v0.devolucoes || []).some((x: any) => x.solution && x.estorno?.status === 'PENDENTE_CAIXA') || (v0.estornoCancelamento?.solution && v0.estornoCancelamento.status === 'PENDENTE_CAIXA');
    if (!temSolution) continue;
    await db.runTransaction(async (tx) => {
      const s = await tx.get(d.ref), v: any = s.data(), cx = await tx.get(col(c, 'caixas').doc(caixaId));
      if (cx.get('status') !== 'ABERTO') return;
      let valor = 0; const upd: any = { atualizadoEm: agora() };
      const devs = (v.devolucoes || []).map((x: any) => { if (x.solution && x.estorno?.status === 'PENDENTE_CAIXA') { valor += x.estorno.valor; return { ...x, estorno: { ...x.estorno, status: 'PAGO', forma: 'DINHEIRO', pagoPor: 'Automático (abertura do caixa)', pagoEm: agora(), caixaId } }; } return x; });
      if ((v.devolucoes || []).length) upd.devolucoes = devs;
      let canc = v.estornoCancelamento;
      if (canc?.solution && canc.status === 'PENDENTE_CAIXA') { valor += canc.valor; canc = { ...canc, status: 'PAGO', forma: 'DINHEIRO', pagoPor: 'Automático (abertura do caixa)', pagoEm: agora(), caixaId }; upd.estornoCancelamento = canc; }
      valor = r2(valor); if (!valor) return;
      upd.estornoPendente = devs.some((x: any) => x.estorno?.status === 'PENDENTE_CAIXA') || canc?.status === 'PENDENTE_CAIXA';
      upd.historico = FieldValue.arrayUnion({ evento: `Estorno pago: R$ ${valor.toFixed(2)} (DINHEIRO)`, em: agora(), uid: 'sistema', por: 'DATACON (automático)', obs: `Descontado na abertura do caixa ${cx.get('codigo')}` });
      const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
      tx.update(d.ref, upd);
      tx.create(col(c, 'lancamentosCaixa').doc(), { caixaId, lojaId, tipo: 'ESTORNO', forma: 'DINHEIRO', valor: -valor, vendaId: d.id, protocolo: v.protocolo, comprovante: 'SOLUTION', automatico: true, uid: c.uid, nome: c.nome, em: agora() });
      notificar(tx, c.tid, c.uid, 'ESTORNO', `Estorno de R$ ${valor.toFixed(2)} da ordem ${v.protocolo} (cancelada pelo SOLUTION) descontado do caixa ${cx.get('codigo')}: entregue o valor em dinheiro ao cliente.`, d.id);
      a.registrar({ operacao: 'Estorno do SOLUTION descontado na abertura do caixa', uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: v.protocolo, protocolo: v.protocolo, depois: { valor, forma: 'DINHEIRO', caixa: cx.get('codigo') } });
      a.fechar();
      qtd++; total += valor;
    });
  }
  return { qtd, total: r2(total) };
}

export const caixaAtual = chamada('caixaAtual', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'caixa.ver');
  const ab = await col(c, 'caixas').where('operadorUid', '==', c.uid).where('status', '==', 'ABERTO').limit(1).get();
  if (ab.empty) return { caixa: null };
  const cx = ab.docs[0], l = (await col(c, 'lancamentosCaixa').where('caixaId', '==', cx.id).get()).docs.map((d) => d.data() as Lancamento);
  return { caixa: { id: cx.id, ...cx.data(), ...esperadoCaixa(cx.get('valorInicial'), l) } };
});

/** Sangria (retirada de dinheiro) e suprimento (reforço de troco). */
export const movimentoCaixa = chamada('movimentoCaixa', async (req) => {
  const c = await exigirEmpresa(req), tipo = req.data?.tipo === 'SUPRIMENTO' ? 'SUPRIMENTO' : 'SANGRIA', valor = r2(Number(req.data?.valor) || 0), motivo = texto(req.data?.motivo, 200);
  exigirPermissao(c, 'caixa.cadastrar');
  if (!(valor > 0)) throw erro('invalid-argument', 'Valor inválido.');
  if (motivo.length < 3) throw erro('invalid-argument', 'Informe o motivo.');
  const lanc = (await col(c, 'lancamentosCaixa').where('caixaId', '==', String(req.data?.caixaId || '')).get()).docs.map((d) => d.data() as Lancamento);
  return db.runTransaction(async (tx) => {
    const cx = await caixaDoOperador(c, String(req.data?.caixaId || ''), tx);
    const din = esperadoCaixa(cx.get('valorInicial'), lanc).esperado.DINHEIRO;
    if (tipo === 'SANGRIA' && valor > din + 0.009) throw erro('failed-precondition', `O caixa tem ${din.toFixed(2)} em dinheiro.`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.create(col(c, 'lancamentosCaixa').doc(), { caixaId: cx.id, lojaId: cx.get('lojaId'), tipo, forma: 'DINHEIRO', valor: tipo === 'SANGRIA' ? -valor : valor, motivo, responsavel: texto(req.data?.responsavel, 80) || null, uid: c.uid, nome: c.nome, em: agora() });
    a.registrar({ operacao: tipo === 'SANGRIA' ? 'Sangria de caixa' : 'Suprimento de caixa', uid: c.uid, nome: c.nome, papel: c.papel, loja: cx.get('lojaId'), alvo: cx.get('codigo'), motivo, depois: { valor } });
    a.fechar();
    return { ok: true };
  });
});

/** Pagamento de estorno autorizado (devolução ou cancelamento com pagamento), pelo caixa aberto. */
export const pagarEstorno = chamada('pagarEstorno', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'caixa.receber');
  const forma = String(d.forma || ''), comprovante = texto(d.comprovante, 60);
  if (!['DINHEIRO', 'PIX', 'ESTORNO_CARTAO', 'FINANCIAMENTO'].includes(forma)) throw erro('invalid-argument', 'Forma de estorno inválida.');
  if (forma !== 'DINHEIRO' && !comprovante) throw erro('invalid-argument', 'Informe o comprovante (ID do PIX, protocolo do estorno no cartão ou do cancelamento no financiamento).');
  const ref = col(c, 'vendas').doc(String(d.vendaId || ''));
  const lanc = (await col(c, 'lancamentosCaixa').where('caixaId', '==', String(d.caixaId || '')).get()).docs.map((x) => x.data() as Lancamento);
  return db.runTransaction(async (tx) => {
    const cx = await caixaDoOperador(c, String(d.caixaId || ''), tx), s = await tx.get(ref);
    if (!s.exists) throw erro('not-found', 'Venda não encontrada.');
    const v: any = s.data(); exigirLoja(c, v.lojaId);
    if (cx.get('lojaId') !== v.lojaId) throw erro('failed-precondition', 'O estorno é pago no caixa da loja da venda.');
    let valor = 0; const upd: any = { atualizadoEm: agora() };
    if (d.origem === 'CANCELAMENTO') {
      if (v.estornoCancelamento?.status !== 'PENDENTE_CAIXA') throw erro('failed-precondition', 'Não há estorno de cancelamento pendente.');
      if (v.estornoCancelamento.solution && forma !== 'DINHEIRO') throw erro('failed-precondition', 'Cancelamento feito pelo SOLUTION: o estorno é em dinheiro.');
      valor = v.estornoCancelamento.valor;
      upd.estornoCancelamento = { ...v.estornoCancelamento, status: 'PAGO', forma, comprovante: comprovante || null, pagoPor: c.nome, pagoUid: c.uid, pagoEm: agora(), caixaId: cx.id };
    } else {
      const i = (v.devolucoes || []).findIndex((x: any) => x.id === String(d.devolucaoId) && x.estorno?.status === 'PENDENTE_CAIXA');
      if (i < 0) throw erro('failed-precondition', 'Não há estorno pendente para esta devolução.');
      if (v.devolucoes[i].solution && forma !== 'DINHEIRO') throw erro('failed-precondition', 'Cancelamento feito pelo SOLUTION: o estorno é em dinheiro.');
      valor = v.devolucoes[i].estorno.valor;
      upd.devolucoes = v.devolucoes.map((x: any, k: number) => k === i ? { ...x, estorno: { ...x.estorno, status: 'PAGO', forma, comprovante: comprovante || null, pagoPor: c.nome, pagoUid: c.uid, pagoEm: agora(), caixaId: cx.id } } : x);
    }
    if (forma === 'DINHEIRO') { const din = esperadoCaixa(cx.get('valorInicial'), lanc).esperado.DINHEIRO; if (valor > din + 0.009) throw erro('failed-precondition', `O caixa tem ${din.toFixed(2)} em dinheiro.`); }
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const devs = upd.devolucoes || v.devolucoes || [], canc = upd.estornoCancelamento || v.estornoCancelamento;
    upd.estornoPendente = devs.some((x: any) => x.estorno?.status === 'PENDENTE_CAIXA') || canc?.status === 'PENDENTE_CAIXA';
    upd.historico = FieldValue.arrayUnion({ evento: `Estorno pago: R$ ${valor.toFixed(2)} (${forma})`, em: agora(), uid: c.uid, por: c.nome, obs: comprovante || null });
    tx.update(ref, upd);
    tx.create(col(c, 'lancamentosCaixa').doc(), { caixaId: cx.id, lojaId: v.lojaId, tipo: 'ESTORNO', forma, valor: -valor, vendaId: ref.id, protocolo: v.protocolo, comprovante: comprovante || null, uid: c.uid, nome: c.nome, em: agora() });
    a.registrar({ operacao: 'Estorno pago no caixa', uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, depois: { valor, forma, comprovante, caixa: cx.get('codigo') } });
    a.fechar();
    return { valor };
  });
});

/** Fechamento: valores contados por forma, comparados com o esperado; divergência avisa o administrador. */
export const fecharCaixa = chamada('fecharCaixa', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, caixaId = String(d.caixaId || ''), obs = texto(d.obs, 300);
  exigirPermissao(c, 'caixa.cadastrar');
  const contado: Record<string, number> = Object.fromEntries(Object.entries(d.contado || {}).map(([k, v]) => [k, r2(Number(v) || 0)]));
  const lanc = (await col(c, 'lancamentosCaixa').where('caixaId', '==', caixaId).get()).docs.map((x) => x.data() as Lancamento);
  return db.runTransaction(async (tx) => {
    const ref = col(c, 'caixas').doc(caixaId), cx = await tx.get(ref);
    if (!cx.exists || cx.get('status') !== 'ABERTO') throw erro('failed-precondition', 'Caixa não está aberto.');
    if (cx.get('operadorUid') !== c.uid && !pode(c.papel, 'caixa.aprovar', c.overrides)) throw erro('permission-denied', 'Só o operador ou o administrador fecha este caixa.');
    exigirLoja(c, cx.get('lojaId'));
    const { esperado, totais } = esperadoCaixa(cx.get('valorInicial'), lanc), div = divergenciasCaixa(esperado, contado);
    const comDiferenca = div.filter((x) => Math.abs(x.diferenca) > 0.009);
    if (comDiferenca.length && obs.length < 5) throw erro('invalid-argument', 'Há diferença entre o esperado e o contado: explique na observação.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: 'FECHADO', fechadoEm: agora(), fechadoPor: c.nome, fechadoUid: c.uid, fechamento: { esperado, contado, divergencias: div, totais, obs, quantidadeLancamentos: lanc.length } });
    if (comDiferenca.length) notificar(tx, c.tid, 'ADMIN', 'DIVERGENCIA_CAIXA', `Caixa ${cx.get('codigo')} (${cx.get('lojaNome')}, ${cx.get('operadorNome')}) fechado com diferença: ${comDiferenca.map((x) => `${x.forma} ${x.diferenca > 0 ? '+' : ''}${x.diferenca.toFixed(2)}`).join(', ')}.`, ref.id, cx.get('lojaId'));
    a.registrar({ operacao: comDiferenca.length ? 'Caixa fechado com divergência' : 'Caixa fechado', uid: c.uid, nome: c.nome, papel: c.papel, loja: cx.get('lojaId'), alvo: cx.get('codigo'), motivo: obs || null, depois: { esperado, contado, totais } });
    a.fechar();
    return { esperado, contado, divergencias: div, totais };
  });
});

/** Relatório por operador, loja e período (item 26). */
export const relatorioCaixa = chamada('relatorioCaixa', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'caixa.relatorios');
  const de = Number(req.data?.de) || agora() - 30 * 864e5, ate = Number(req.data?.ate) || agora(), lojaId = String(req.data?.lojaId || '');
  if (lojaId) exigirLoja(c, lojaId);
  let q: FirebaseFirestore.Query = col(c, 'caixas').where('abertoEm', '>=', de).where('abertoEm', '<=', ate);
  const s = await q.orderBy('abertoEm', 'desc').limit(1000).get();
  const caixas = s.docs.map((x) => ({ id: x.id, ...(x.data() as any) })).filter((x) => (!lojaId || x.lojaId === lojaId) && (c.escopo === 'todas' || c.lojas.includes(x.lojaId)));
  const porOperador: Record<string, any> = {};
  for (const x of caixas) {
    const k = `${x.lojaNome} · ${x.operadorNome}`, o = (porOperador[k] ??= { loja: x.lojaNome, operador: x.operadorNome, caixas: 0, recebido: 0, sangrias: 0, estornos: 0, diferenca: 0 });
    o.caixas++; o.recebido += x.fechamento?.totais?.recebido || 0; o.sangrias += x.fechamento?.totais?.sangrias || 0; o.estornos += x.fechamento?.totais?.estornos || 0;
    o.diferenca += (x.fechamento?.divergencias || []).reduce((t: number, dd: any) => t + dd.diferenca, 0);
  }
  return { caixas, porOperador: Object.values(porOperador).map((o: any) => ({ ...o, recebido: r2(o.recebido), sangrias: r2(o.sangrias), estornos: r2(o.estornos), diferenca: r2(o.diferenca) })) };
});

// ------------------------------------------------------------------------------------------------ fechamento → administrador
const soDig = (v: unknown) => String(v ?? '').replace(/\D/g, '');
async function caixaDaEmpresa(c: CtxEmpresa, caixaId: string) {
  const s = await col(c, 'caixas').doc(caixaId || '-').get();
  if (!caixaId || !s.exists) throw erro('not-found', 'Caixa não encontrado.');
  exigirLoja(c, s.get('lojaId'));
  if (s.get('operadorUid') !== c.uid && !pode(c.papel, 'caixa.aprovar', c.overrides)) throw erro('permission-denied', 'Só o operador ou o administrador envia este fechamento.');
  return s;
}
/** Administradores da empresa que podem receber o fechamento (e-mail e WhatsApp). */
export const destinatariosFechamento = chamada('destinatariosFechamento', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'caixa.ver');
  await caixaDaEmpresa(c, String(req.data?.caixaId || ''));
  const ms = await c.tenantRef.collection('membros').where('papel', '==', 'ADMIN').get();
  return { itens: ms.docs.filter((m) => !m.get('removido') && m.get('status') !== 'BLOQUEADO').map((m) => ({ uid: m.id, nome: String(m.get('nome') || ''), temEmail: !!m.get('email'), email: String(m.get('email') || '').replace(/^(.{2}).*(@.*)$/, '$1•••$2'), telefone: soDig(m.get('telefone')) })), emailLigado: emailLigado() };
});
/** Envia o PDF do fechamento por e-mail (Brevo, com o PDF anexado) para os administradores escolhidos. */
export const enviarFechamentoCaixa = chamada('enviarFechamentoCaixa', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}; exigirPermissao(c, 'caixa.ver');
  const cx = await caixaDaEmpresa(c, String(d.caixaId || ''));
  const pdf = String(d.pdf || '').replace(/^data:[^,]*,/, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(pdf) || pdf.length > 7e6 || !Buffer.from(pdf.slice(0, 8), 'base64').toString('latin1').startsWith('%PDF')) throw erro('invalid-argument', 'PDF do fechamento inválido.');
  if (!emailLigado()) throw erro('failed-precondition', 'O envio automático de e-mail não está configurado (Brevo).');
  const uids: string[] = Array.isArray(d.uids) ? d.uids.map(String).slice(0, 20) : [];
  const ms = (await c.tenantRef.collection('membros').where('papel', '==', 'ADMIN').get()).docs.filter((m) => m.get('email') && (!uids.length || uids.includes(m.id)));
  if (!ms.length) throw erro('failed-precondition', 'Nenhum administrador com e-mail cadastrado.');
  const t = await c.tenantRef.get(), nomeArq = `fechamento-${cx.get('codigo')}.pdf`, resumo = texto(d.resumo, 1500);
  const enviados: string[] = [], falhas: string[] = [];
  for (const m of ms) {
    const r = await enviarEmail(String(m.get('email')), `Fechamento do caixa ${cx.get('codigo')} · ${cx.get('lojaNome') || ''}`,
      `Olá, ${String(m.get('nome') || '').split(' ')[0]}!\n\nSegue em anexo o relatório de fechamento do caixa ${cx.get('codigo')} da ${t.get('nome') || 'empresa'} (${cx.get('lojaNome') || ''}), operado por ${cx.get('operadorNome') || ''}.\n\n${resumo}\n\nEnviado por ${c.nome} pelo DATACON CAIXA.`, 'fechamento-caixa', [{ nome: nomeArq, base64: pdf }]);
    (r.ok ? enviados : falhas).push(String(m.get('nome') || ''));
  }
  await col(c, 'caixas').doc(cx.id).update({ fechamentoEnviado: FieldValue.arrayUnion({ em: agora(), por: c.nome, para: enviados }) }).catch(() => null);
  return { enviados, falhas };
});

/** Caixas abertos da empresa para a equipe técnica: só código, loja, operador e quando abriu (sem valores). */
export async function caixasAbertosTecnico(tid: string) {
  const q = await db.collection('tenants').doc(tid).collection('caixas').where('status', '==', 'ABERTO').limit(50).get();
  return q.docs.map((d) => ({ id: d.id, codigo: d.get('codigo') || '', loja: d.get('lojaNome') || '', operador: d.get('operadorNome') || '', abertoEm: Number(d.get('abertoEm') || d.get('criadoEm')) || null }))
    .sort((a, b) => (a.abertoEm || 0) - (b.abertoEm || 0));
}

/**
 * Equipe técnica (Admin Master), pelo chamado técnico: fecha um caixa que ficou ABERTO por problema no fechamento.
 * Fecha com o valor que o sistema espera em cada forma (a equipe técnica não vê nem digita valores da empresa), marca o
 * fechamento como feito pela equipe técnica, pede a conferência ao administrador da empresa e registra na auditoria.
 */
export async function fecharCaixaTecnico(tid: string, caixaId: string, quem: { uid: string; nome: string }, motivo: string) {
  const T = db.collection('tenants').doc(tid);
  const lanc = (await T.collection('lancamentosCaixa').where('caixaId', '==', caixaId).get()).docs.map((x) => x.data() as Lancamento);
  return db.runTransaction(async (tx) => {
    const ref = T.collection('caixas').doc(caixaId), cx = await tx.get(ref);
    if (!cx.exists) throw erro('not-found', 'Caixa não encontrado.');
    if (cx.get('status') !== 'ABERTO') throw erro('failed-precondition', 'Este caixa já está fechado.');
    const { esperado, totais } = esperadoCaixa(cx.get('valorInicial'), lanc), contado = { ...esperado }, div = divergenciasCaixa(esperado, contado);
    const obs = `Fechado pela equipe técnica DATACON (${quem.nome}): ${motivo}. Conferência do dinheiro pendente pela empresa.`;
    const a = await prepararAuditoria(db, tx, `tenants/${tid}`);
    tx.update(ref, { status: 'FECHADO', fechadoEm: agora(), fechadoPor: `${quem.nome} (equipe técnica DATACON)`, fechadoUid: quem.uid,
      fechamento: { esperado, contado, divergencias: div, totais, obs, quantidadeLancamentos: lanc.length, pelaEquipeTecnica: true, conferirPelaEmpresa: true } });
    notificar(tx, tid, 'ADMIN', 'DIVERGENCIA_CAIXA', `A equipe técnica DATACON fechou o caixa ${cx.get('codigo')} (${cx.get('lojaNome')}, ${cx.get('operadorNome')}) que tinha ficado aberto. Fechou com o valor esperado pelo sistema: confira o dinheiro e registre a diferença, se houver. Motivo: ${motivo}`, ref.id, cx.get('lojaId'));
    if (cx.get('operadorUid')) notificar(tx, tid, String(cx.get('operadorUid')), 'CAIXA', `A equipe técnica fechou o seu caixa ${cx.get('codigo')} que tinha ficado aberto. Você já pode abrir um caixa novo.`, ref.id, cx.get('lojaId'));
    a.registrar({ operacao: 'Equipe técnica fechou caixa que ficou aberto', uid: quem.uid, nome: `${quem.nome} (equipe técnica DATACON)`, papel: 'PLATAFORMA', loja: cx.get('lojaId'), alvo: cx.get('codigo'), motivo });
    a.fechar();
    return { codigo: String(cx.get('codigo') || ''), loja: String(cx.get('lojaNome') || ''), operador: String(cx.get('operadorNome') || '') };
  });
}
