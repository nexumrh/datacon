/**
 * PARTE 3 — Vendas, orçamentos, reservas, protocolos, trocas e devoluções (itens 11 a 13).
 * Só aparelhos e acessórios (sem planos, ativações ou serviços de telefonia).
 * O estoque fica RESERVADO enquanto a venda está pendente; a BAIXA DEFINITIVA só acontece com o pagamento confirmado.
 * Nenhuma ordem desaparece: cancelamentos, perdas e devoluções ficam no histórico.
 */
import { cfgFidelidade, saldoValido, cashbackGanho } from './lib/fidelidade';
import { consumirLotes } from './estoque';
import { ramoDe, qtdValida, fracionada, unidadeDe, receitaValida, arred3 } from './lib/ramos';
import { FieldValue } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, erro, exigirEmpresa, exigirPermissao, exigirLoja, exigirPlataforma, CtxEmpresa, agora, REGIAO } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { usarCobrancaPos } from './pagamentoIntegrado';
import { codigo, texto } from './lib/valida';
import { pode } from './lib/perms';
import { totais, limiteDesconto, validarPagamentos, FORMAS, RESERVAM, STATUS_VENDA, elegivelCancelamentoAdm, r2 } from './lib/vendas';
import { disponivel, DIA } from './lib/analise';
import { recebiveis } from './lib/financeiro';
import { caixaDoOperador } from './caixa';
import { exigirTreinamento } from './treinamento';

type Tx = FirebaseFirestore.Transaction;
type Ref = FirebaseFirestore.DocumentReference;
const MAX_ITENS = 60;
const MOTIVOS_PERDA: Record<string, string> = { PRECO: 'Preço', SEM_ESTOQUE: 'Sem o produto desejado', CREDITO_NEGADO: 'Crédito ou financiamento negado', DESISTENCIA: 'Cliente desistiu', CONCORRENCIA: 'Comprou na concorrência', PAGAMENTO_NAO_CONFIRMADO: 'Pagamento não confirmado', OUTRO: 'Outro' };
const evento = (quem: { uid: string; nome: string }, ev: string, obs?: string | null) => ({ evento: ev, em: agora(), uid: quem.uid, por: quem.nome, obs: obs || null });

/** Lê (dentro da transação) os aparelhos e saldos dos itens da ordem. */
async function lerItens(tx: Tx, T: Ref, v: any) {
  // itens sem estoque (pratos, serviços, taxas) não reservam nem baixam saldo
  const aps = v.itens.filter((i: any) => i.itemTipo === 'APARELHO'), acs = v.itens.filter((i: any) => i.itemTipo === 'ACESSORIO' && !i.semEstoque);
  const sAp = aps.length ? await tx.getAll(...aps.map((i: any) => T.collection('aparelhos').doc(i.itemId))) : [];
  const sSd = acs.length ? await tx.getAll(...acs.map((i: any) => T.collection('saldos').doc(`${v.lojaId}_${i.itemId}`))) : [];
  // lotes abertos (farmácia): baixa pelo que vence primeiro
  const lotes = await Promise.all(acs.map((i: any) => (i.usaLote ? tx.get(T.collection('lotes').where('acessorioId', '==', i.itemId).where('lojaId', '==', v.lojaId).where('qtd', '>', 0)).then((q) => q.docs) : Promise.resolve([]))));
  return { aps, acs, sAp, sSd, lotes };
}
type Lidos = Awaited<ReturnType<typeof lerItens>>;

/** Confere se os itens podem ser reservados por esta ordem (disponíveis, ou já reservados por ela mesma). */
function conferirDisponiveis(v: any, id: string, L: Lidos) {
  L.sAp.forEach((s) => {
    if (!s.exists || s.get('lojaId') !== v.lojaId) throw erro('failed-precondition', `${s.get?.('codigo') || 'Aparelho'} não está nesta loja.`);
    const meu = s.get('status') === 'RESERVADO' && s.get('reserva')?.id === id;
    if (s.get('status') !== 'DISPONIVEL' && !meu) throw erro('failed-precondition', `${s.get('codigo')} não está disponível (${s.get('status')}).`);
  });
  L.acs.forEach((i: any, n: number) => {
    const s = L.sSd[n], q = s.exists ? Number(s.get('qtd')) || 0 : 0, r = s.exists ? Number(s.get('reservado')) || 0 : 0;
    if (disponivel(q, r) < i.qtd) throw erro('failed-precondition', `${i.codigo}: disponível ${disponivel(q, r)}, pedido ${i.qtd}.`);
  });
}
function reservar(tx: Tx, T: Ref, v: any, id: string, L: Lidos, quem: { uid: string; nome: string; papel?: string }) {
  L.sAp.forEach((s) => {
    if (s.get('status') === 'RESERVADO') return;
    tx.update(s.ref, { status: 'RESERVADO', reserva: { tipo: 'VENDA', id, protocolo: v.protocolo }, ultimaMovEm: agora() });
    tx.create(T.collection('movimentacoes').doc(), { tipo: 'RESERVA_VENDA', itemTipo: 'APARELHO', itemId: s.id, codigo: s.get('codigo'), imei: s.get('imei'), descricao: `${s.get('marca')} ${s.get('modelo')}`, lojaId: v.lojaId, qtd: 0, statusAntes: 'DISPONIVEL', statusDepois: 'RESERVADO', protocolo: v.protocolo, uid: quem.uid, nome: quem.nome, papel: quem.papel || '', em: agora() });
  });
  L.acs.forEach((i: any, n: number) => { const s = L.sSd[n]; tx.update(s.ref, { reservado: (Number(s.get('reservado')) || 0) + i.qtd, atualizadoEm: agora() }); });
}
function liberar(tx: Tx, T: Ref, v: any, id: string, L: Lidos, quem: { uid: string; nome: string; papel?: string }, motivo: string) {
  if (!v.reservado) return;
  L.sAp.forEach((s) => {
    if (s.get('status') !== 'RESERVADO' || s.get('reserva')?.id !== id) return;
    tx.update(s.ref, { status: 'DISPONIVEL', reserva: FieldValue.delete(), ultimaMovEm: agora() });
    tx.create(T.collection('movimentacoes').doc(), { tipo: 'RESERVA_LIBERADA', itemTipo: 'APARELHO', itemId: s.id, codigo: s.get('codigo'), imei: s.get('imei'), descricao: `${s.get('marca')} ${s.get('modelo')}`, lojaId: v.lojaId, qtd: 0, statusAntes: 'RESERVADO', statusDepois: 'DISPONIVEL', protocolo: v.protocolo, motivo, uid: quem.uid, nome: quem.nome, papel: quem.papel || '', em: agora() });
  });
  L.acs.forEach((i: any, n: number) => { const s = L.sSd[n]; if (s.exists) tx.update(s.ref, { reservado: Math.max(0, (Number(s.get('reservado')) || 0) - i.qtd), atualizadoEm: agora() }); });
}

/** Itens com preço do cadastro (o navegador não define preço). */
async function montarItens(c: CtxEmpresa, lojaId: string, entrada: any[], precos?: Record<string, number>) {
  if (!entrada.length || entrada.length > MAX_ITENS) throw erro('invalid-argument', `Informe de 1 a ${MAX_ITENS} itens.`);
  const itens: any[] = [], vistos = new Set<string>();
  for (const e of entrada) {
    const tipo = e?.itemTipo === 'APARELHO' ? 'APARELHO' : e?.itemTipo === 'ACESSORIO' ? 'ACESSORIO' : null, id = String(e?.itemId || '');
    if (!tipo || !id || vistos.has(id)) throw erro('invalid-argument', 'Item inválido ou repetido.');
    vistos.add(id);
    const s = await c.tenantRef.collection(tipo === 'APARELHO' ? 'aparelhos' : 'acessorios').doc(id).get();
    if (!s.exists) throw erro('invalid-argument', 'Produto não encontrado.');
    const qtd = tipo === 'APARELHO' ? 1 : qtdValida(e.qtd, s.get('unidade'), 1000);
    if (!qtd) throw erro('invalid-argument', `Quantidade inválida${fracionada(s.get('unidade')) ? ' (até 3 casas decimais)' : ''}.`);
    let receita: any = null;
    if (tipo === 'ACESSORIO' && s.get('controlado') === true) { const rv = receitaValida(e.receita); if (!rv.ok) throw erro('invalid-argument', `${s.get('codigo')} é controlado: ${rv.erro}`); receita = rv.dados; }
    if (tipo === 'APARELHO' && s.get('lojaId') !== lojaId) throw erro('failed-precondition', `${s.get('codigo')} está em outra loja.`);
    const precoUnit = precos?.[id] !== undefined ? r2(precos[id]) : Number(s.get('preco')) || 0, desconto = r2(Math.max(0, Number(e.desconto) || 0));
    if (desconto > precoUnit * qtd) throw erro('invalid-argument', 'Desconto maior que o valor do item.');
    itens.push(tipo === 'APARELHO'
      ? { itemTipo: tipo, itemId: id, codigo: s.get('codigo'), marca: String(s.get('marca') || '').toUpperCase(), descricao: `${s.get('marca')} ${s.get('modelo')} ${s.get('capacidade') || ''} ${s.get('cor') || ''}`.trim(), imei: s.get('imei'), imei2: s.get('imei2') || null, serial: s.get('serial') || null, qtd, precoUnit, desconto, total: r2(precoUnit - desconto) }
      : { itemTipo: tipo, itemId: id, codigo: s.get('codigo'), descricao: s.get('descricao') || `${s.get('tipoProduto') || ''} ${s.get('modeloCompativel') || ''}`.trim(), qtd, precoUnit, desconto, total: r2(precoUnit * qtd - desconto),
        unidade: unidadeDe(s.get('unidade')), ...(s.get('semEstoque') === true ? { semEstoque: true } : {}), ...(s.get('usaLote') === true ? { usaLote: true } : {}), ...(receita ? { controlado: true, receita } : {}), ...(e.obs ? { obs: texto(e.obs, 140) } : {}) });
  }
  return itens;
}
function limparPagamentos(p: any[]) {
  return (Array.isArray(p) ? p : []).slice(0, 5).map((x) => ({ forma: String(x?.forma || ''), valor: r2(Number(x?.valor) || 0), parcelas: Math.floor(Number(x?.parcelas) || 1), parceiro: texto(x?.parceiro, 60) || null }));
}

async function gerenteDaLoja(c: CtxEmpresa, lojaId: string) {
  if (c.papel === 'GERENTE') return { uid: c.uid, nome: c.nome };
  const g = await c.tenantRef.collection('membros').where('papel', '==', 'GERENTE').where('lojas', 'array-contains', lojaId).where('status', '==', 'ATIVO').limit(1).get();
  return g.empty ? { uid: null, nome: '' } : { uid: g.docs[0].id, nome: String(g.docs[0].get('nome')) };
}

/** Vendas bloqueadas pelo SOLUTION (ex.: falta de pagamento): orçamentos e vendas novas não entram. */
function exigirVendasLiberadas(t: FirebaseFirestore.DocumentSnapshot) {
  const b = t.get('bloqueioVendas');
  if (b?.ativo) throw erro('failed-precondition', `As vendas desta empresa estão bloqueadas pelo SOLUTION (${b.motivo || 'sem motivo'}). O administrador da empresa deve falar com o SOLUTION.`);
}

export const criarVenda = chamada('criarVenda', async (req) => criarVendaInterna(await exigirEmpresa(req), req.data || {}));

/** Registra venda ou orçamento. Também usado no fechamento da comanda (restaurante). */
export async function criarVendaInterna(c: CtxEmpresa, d: any, extra: Record<string, unknown> = {}, interno?: { precos: Record<string, number> }) {
  if (!interno) exigirPermissao(c, 'vendas.cadastrar');
  const lojaId = String(d.lojaId || ''); exigirLoja(c, lojaId);
  const ehOrc = d.tipo === 'ORCAMENTO', reservarOrc = ehOrc && d.reservar === true, obs = texto(d.obs, 300);
  const [loja, t] = await Promise.all([c.tenantRef.collection('lojas').doc(lojaId).get(), c.tenantRef.get()]);
  exigirVendasLiberadas(t);
  await exigirTreinamento(c, t);
  if (!loja.exists || loja.get('situacao') !== 'ATIVA') throw erro('invalid-argument', 'Loja inválida.');
  const cfg = t.get('config') || {};
  const itens = await montarItens(c, lojaId, Array.isArray(d.itens) ? d.itens : [], interno?.precos);
  const tot = totais(itens, Number(d.descontoGeral) || 0);
  let cliente: any = null;
  if (d.clienteId) { const cl = await c.tenantRef.collection('clientes').doc(String(d.clienteId)).get(); if (!cl.exists || cl.get('anonimizado')) throw erro('invalid-argument', 'Cliente não encontrado.'); cliente = { id: cl.id, nome: cl.get('nome'), cpfMasc: cl.get('cpfMasc') }; }
  // fora do ramo de celulares (venda com IMEI e garantia), a venda pode ser para consumidor final sem cadastro
  const semCliente = !cliente && ramoDe(cfg.ramo) !== 'CELULARES' && !itens.some((i) => i.itemTipo === 'APARELHO');
  if (!ehOrc && !cliente && !semCliente) throw erro('invalid-argument', 'Selecione o cliente da venda.');
  // crédito de troca (item 12): o valor devolvido na troca entra como pagamento já confirmado
  let credito = 0, trocaDe: any = null;
  if (d.trocaDe) {
    const vt = await c.tenantRef.collection('vendas').doc(String(d.trocaDe)).get();
    const disp = r2((vt.get('creditoTroca') || 0) - (vt.get('creditoTrocaUsado') || 0));
    if (!vt.exists || !(disp > 0)) throw erro('failed-precondition', 'Não há crédito de troca disponível nesta ordem.');
    credito = Math.min(disp, tot.total); trocaDe = { id: vt.id, protocolo: vt.get('protocolo') };
  }
  const pagamentos = limparPagamentos(d.pagamentos);
  if (!ehOrc) { const e = validarPagamentos(pagamentos, r2(tot.total - credito), Number(cfg.parcelasMax) || 12); if (e && r2(tot.total - credito) > 0) throw erro('invalid-argument', e); }
  const limite = limiteDesconto(c.papel, cfg), precisaAut = tot.descontoPct > limite + 0.001;
  const gerente = await gerenteDaLoja(c, lojaId);
  const ref = c.tenantRef.collection('vendas').doc();
  return db.runTransaction(async (tx) => {
    const ct = await tx.get(c.tenantRef.collection('meta').doc('contadores'));
    const reservaAgora = !ehOrc || reservarOrc;
    const v: any = { lojaId, itens };
    const L = reservaAgora ? await lerItens(tx, c.tenantRef, v) : null;
    const cRef = trocaDe ? c.tenantRef.collection('vendas').doc(trocaDe.id) : null, cSnap = cRef ? await tx.get(cRef) : null;
    if (L) conferirDisponiveis(v, ref.id, L);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const n = (Number(ct.get('VEN')) || 0) + 1, protocolo = codigo('VEN', n, 6);
    tx.set(c.tenantRef.collection('meta').doc('contadores'), { VEN: n }, { merge: true });
    const status = ehOrc ? 'ORCAMENTO' : precisaAut ? 'DESCONTO_PENDENTE' : 'AGUARDANDO_PAGAMENTO';
    const doc: any = {
      protocolo, tipo: ehOrc ? 'ORCAMENTO' : 'VENDA', status, lojaId, lojaNome: loja.get('nome'), vendedorUid: c.uid, vendedorNome: c.nome, vendedorPapel: c.papel,
      gerenteUid: gerente.uid, gerenteNome: gerente.nome, clienteId: cliente?.id || null, clienteNome: cliente?.nome || texto(d.clienteNomeOrcamento, 120) || (semCliente && !ehOrc ? 'Consumidor final' : null), clienteCpfMasc: cliente?.cpfMasc || '',
      itens, ...tot, descontoGeral: r2(Number(d.descontoGeral) || 0), descontoAutorizado: !precisaAut, limiteDescontoPct: limite,
      pagamentosPrevistos: pagamentos, pagamentos: [], valorPago: 0, pagamentosConfirmados: 0, obs, contingencia: Number(d._offlineEm) > 0 && Number(d._offlineEm) <= agora() ? { registradoNoAparelhoEm: Number(d._offlineEm), sincronizadoEm: agora() } : null,
      validadeEm: ehOrc ? agora() + (Number(cfg.validadeOrcamentoDias) || 7) * DIA : null,
      reservado: reservaAgora, reservaAte: reservaAgora ? agora() + Math.min(60, Number(cfg.reservaMinutos) || 60) * 60e3 : null,
      criadoEm: agora(), atualizadoEm: agora(), historico: [evento(c, ehOrc ? 'Orçamento emitido' : 'Venda registrada', obs)], devolucoes: [], trocaDe, ...extra,
    };
    if (credito > 0) {
      doc.pagamentos = [{ id: 'troca', forma: 'CREDITO_TROCA', valor: credito, parcelas: 1, confirmadoPor: c.nome, confirmadoUid: c.uid, em: agora(), tipoConfirmacao: 'CREDITO_INTERNO', referencia: trocaDe.protocolo }];
      doc.valorPago = credito; doc.pagamentosConfirmados = 1;
      tx.update(cRef!, { creditoTrocaUsado: r2((cSnap!.get('creditoTrocaUsado') || 0) + credito), historico: FieldValue.arrayUnion(evento(c, 'Crédito de troca usado', `${protocolo}: R$ ${credito.toFixed(2)}`)) });
    }
    const quitadaPorCredito = !ehOrc && !precisaAut && credito > 0 && credito >= tot.total - 0.009;
    if (quitadaPorCredito) Object.assign(doc, { status: 'PAGA', pagaEm: agora(), reservado: false, reservaAte: null });
    tx.create(ref, doc);
    tx.set(c.tenantRef.collection('indices').doc('prot_' + protocolo), { tipo: 'VENDA', id: ref.id });
    if (L && quitadaPorCredito) {
      baixarEstoque(tx, c.tenantRef, { ...doc, reservado: false }, ref.id, L, c, Number(cfg.garantiaDias) || 90);
      if (cliente) tx.set(c.tenantRef.collection('clientes').doc(cliente.id), { compras: FieldValue.increment(1), ultimaCompraEm: agora() }, { merge: true });
    } else if (L) reservar(tx, c.tenantRef, { ...doc }, ref.id, L, c);
    if (precisaAut && !ehOrc) notificar(tx, c.tid, 'LOJA', 'DESCONTO', `${c.nome} pediu autorização de desconto de ${tot.descontoPct}% na venda ${protocolo}.`, ref.id, lojaId);
    a.registrar({ operacao: ehOrc ? 'Orçamento emitido' : 'Venda registrada', uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: protocolo, protocolo, depois: { total: tot.total, desconto: tot.descontoTotal, itens: itens.map((i) => `${i.codigo}${i.imei ? ' ' + i.imei : ''} x${i.qtd}`), status } });
    a.fechar();
    return { id: ref.id, protocolo, status: doc.status, total: tot.total };
  });
}

/** Converte orçamento em venda: confere a validade e a disponibilidade, aplica o desconto final e reserva. */
export const converterOrcamento = chamada('converterOrcamento', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'vendas.cadastrar');
  const ref = c.tenantRef.collection('vendas').doc(String(d.vendaId || ''));
  const t = await c.tenantRef.get(), cfg = t.get('config') || {};
  exigirVendasLiberadas(t);
  await exigirTreinamento(c, t);
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Orçamento não encontrado.');
    const v: any = s.data(); exigirLoja(c, v.lojaId);
    if (c.escopo === 'proprio' && v.vendedorUid !== c.uid) throw erro('permission-denied', 'Este orçamento é de outro vendedor.');
    if (v.status !== 'ORCAMENTO') throw erro('failed-precondition', 'Só orçamento em aberto pode ser convertido.');
    if (v.validadeEm < agora()) throw erro('failed-precondition', 'Orçamento vencido. Emita um novo.');
    if (!v.clienteId && !d.clienteId && (ramoDe(cfg.ramo) === 'CELULARES' || v.itens.some((i: any) => i.itemTipo === 'APARELHO'))) throw erro('invalid-argument', 'Selecione o cliente da venda.');
    let cliente = null;
    if (d.clienteId) { const cl = await tx.get(c.tenantRef.collection('clientes').doc(String(d.clienteId))); if (!cl.exists || cl.get('anonimizado')) throw erro('invalid-argument', 'Cliente não encontrado.'); cliente = { clienteId: cl.id, clienteNome: cl.get('nome'), clienteCpfMasc: cl.get('cpfMasc') }; }
    const itens = v.itens.map((i: any) => { const ds = d.descontos?.[i.itemId]; const desconto = ds !== undefined ? r2(Math.max(0, Number(ds) || 0)) : i.desconto; if (desconto > i.precoUnit * i.qtd) throw erro('invalid-argument', 'Desconto maior que o item.'); return { ...i, desconto, total: r2(i.precoUnit * i.qtd - desconto) }; });
    const tot = totais(itens, d.descontoGeral !== undefined ? Number(d.descontoGeral) || 0 : v.descontoGeral);
    const pagamentos = limparPagamentos(d.pagamentos), e = validarPagamentos(pagamentos, tot.total, Number(cfg.parcelasMax) || 12);
    if (e) throw erro('invalid-argument', e);
    const L = await lerItens(tx, c.tenantRef, v); conferirDisponiveis(v, ref.id, L);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const limite = limiteDesconto(c.papel, cfg), precisaAut = tot.descontoPct > limite + 0.001, status = precisaAut ? 'DESCONTO_PENDENTE' : 'AGUARDANDO_PAGAMENTO';
    reservar(tx, c.tenantRef, v, ref.id, L, c);
    tx.update(ref, { ...(cliente || {}), tipo: 'VENDA', status, itens, ...tot, descontoGeral: r2(Number(d.descontoGeral ?? v.descontoGeral) || 0), descontoAutorizado: !precisaAut, limiteDescontoPct: limite, pagamentosPrevistos: pagamentos, reservado: true, reservaAte: agora() + Math.min(60, Number(cfg.reservaMinutos) || 60) * 60e3, convertidoEm: agora(), atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, 'Orçamento convertido em venda')) });
    if (precisaAut) notificar(tx, c.tid, 'LOJA', 'DESCONTO', `${c.nome} pediu autorização de desconto de ${tot.descontoPct}% na venda ${v.protocolo}.`, ref.id, v.lojaId);
    a.registrar({ operacao: 'Orçamento convertido em venda', uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, antes: { total: v.total }, depois: { total: tot.total, status } });
    a.fechar();
    return { status, total: tot.total };
  });
});

/** Autorização de desconto acima do limite do vendedor, dentro do limite de quem autoriza. */
export const autorizarDesconto = chamada('autorizarDesconto', async (req) => {
  const c = await exigirEmpresa(req), aprovar = req.data?.aprovar === true, motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, 'vendas.aprovar');
  const ref = c.tenantRef.collection('vendas').doc(String(req.data?.vendaId || '')), cfg = (await c.tenantRef.get()).get('config') || {};
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Venda não encontrada.');
    const v: any = s.data(); exigirLoja(c, v.lojaId);
    if (v.status !== 'DESCONTO_PENDENTE') throw erro('failed-precondition', 'Não há desconto aguardando autorização.');
    if (v.vendedorUid === c.uid && c.papel !== 'ADMIN') throw erro('permission-denied', 'O desconto precisa ser autorizado por outra pessoa.');
    if (aprovar && v.descontoPct > limiteDesconto(c.papel, cfg) + 0.001) throw erro('permission-denied', `Seu limite é ${limiteDesconto(c.papel, cfg)}%: este desconto (${v.descontoPct}%) precisa do administrador.`);
    if (!aprovar && motivo.length < 3) throw erro('invalid-argument', 'Informe o motivo da recusa.');
    const L = aprovar ? null : await lerItens(tx, c.tenantRef, v);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (aprovar) tx.update(ref, { status: 'AGUARDANDO_PAGAMENTO', descontoAutorizado: true, descontoAutorizadoPor: c.nome, descontoAutorizadoUid: c.uid, atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, `Desconto de ${v.descontoPct}% autorizado`)) });
    else { liberar(tx, c.tenantRef, v, ref.id, L!, c, 'Desconto recusado'); tx.update(ref, { status: 'ORCAMENTO', tipo: 'ORCAMENTO', reservado: false, reservaAte: null, validadeEm: agora() + (Number(cfg.validadeOrcamentoDias) || 7) * DIA, atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, 'Desconto recusado: voltou a orçamento', motivo)) }); }
    notificar(tx, c.tid, v.vendedorUid, 'DESCONTO', `Desconto da venda ${v.protocolo} ${aprovar ? 'autorizado' : 'recusado: ' + motivo}.`, ref.id);
    a.registrar({ operacao: aprovar ? 'Desconto autorizado' : 'Desconto recusado', uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo: motivo || null, depois: { descontoPct: v.descontoPct, total: v.total }, autorizacao: aprovar ? c.uid : null });
    a.fechar();
  });
  return { ok: true };
});

/** Baixa definitiva do estoque e fechamento da venda (chamado quando o pagamento total é confirmado). */
function baixarEstoque(tx: Tx, T: Ref, v: any, id: string, L: Lidos, quem: { uid: string; nome: string; papel?: string }, garantiaDias: number) {
  L.sAp.forEach((s) => {
    tx.update(s.ref, { status: 'VENDIDO', reserva: FieldValue.delete(), venda: { id, protocolo: v.protocolo, clienteId: v.clienteId, em: agora() }, garantiaAte: agora() + garantiaDias * DIA, ultimaMovEm: agora() });
    tx.create(T.collection('movimentacoes').doc(), { tipo: 'VENDA', itemTipo: 'APARELHO', itemId: s.id, codigo: s.get('codigo'), imei: s.get('imei'), descricao: `${s.get('marca')} ${s.get('modelo')}`, lojaId: v.lojaId, qtd: -1, statusAntes: s.get('status'), statusDepois: 'VENDIDO', protocolo: v.protocolo, vendedorUid: v.vendedorUid, uid: quem.uid, nome: quem.nome, papel: quem.papel || '', em: agora() });
  });
  L.acs.forEach((i: any, n: number) => {
    const s = L.sSd[n], antes = Number(s.get('qtd')) || 0, depois = antes - i.qtd;
    if (depois < 0) throw erro('failed-precondition', `${i.codigo}: saldo insuficiente para a baixa.`);
    tx.update(s.ref, { qtd: arred3(depois), reservado: Math.max(0, arred3((Number(s.get('reservado')) || 0) - (v.reservado ? i.qtd : 0))), atualizadoEm: agora() });
    if (L.lotes[n]?.length) consumirLotes(tx, L.lotes[n], i.qtd);
    tx.create(T.collection('movimentacoes').doc(), { tipo: 'VENDA', itemTipo: 'ACESSORIO', itemId: i.itemId, codigo: i.codigo, descricao: i.descricao, lojaId: v.lojaId, qtd: -i.qtd, saldoAntes: antes, saldoDepois: depois, protocolo: v.protocolo, vendedorUid: v.vendedorUid, uid: quem.uid, nome: quem.nome, papel: quem.papel || '', em: agora() });
  });
}

/**
 * Confirmação efetiva de pagamento (item 11 e regra 10). Cartão e PIX exigem o comprovante (NSU/autorização ou ID da
 * transação). Enquanto não houver integração com a adquirente, a confirmação é do operador e fica marcada como manual,
 * pendente de conciliação. Com o total confirmado, o estoque é baixado e a venda fica PAGA.
 */
export const confirmarPagamento = chamada('confirmarPagamento', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'caixa.receber');
  const forma = String(d.forma || '');
  if (!(forma in FORMAS) || forma === 'CREDITO_TROCA') throw erro('invalid-argument', 'Forma de pagamento inválida.');
  const valorInformado = r2(Number(d.valor) || 0), parcelas = Math.floor(Number(d.parcelas) || 1);
  const comprovante = { nsu: texto(d.nsu, 40) || null, autorizacao: texto(d.autorizacao, 40) || null, txid: texto(d.txid, 60) || null, bandeira: texto(d.bandeira, 20) || null, parceiro: texto(d.parceiro, 60) || null, contrato: texto(d.contrato, 40) || null };
  // cartão e PIX passam na maquininha: não pedem NSU nem ID da transação
  if (forma === 'FINANCIAMENTO' && !comprovante.parceiro) throw erro('invalid-argument', 'Informe o nome da financeira.');
  if (!(valorInformado > 0)) throw erro('invalid-argument', 'Valor inválido.');
  if (forma === 'CASHBACK' && (d.posId || d.tef === true)) throw erro('invalid-argument', 'Cashback não passa na maquininha.');
  const ref = c.tenantRef.collection('vendas').doc(String(d.vendaId || '')), cfg = (await c.tenantRef.get()).get('config') || {};
  const fid = cfgFidelidade(cfg);
  if (forma === 'CREDITO' && parcelas > (Number(cfg.parcelasMax) || 12)) throw erro('invalid-argument', `Parcelamento até ${cfg.parcelasMax || 12}x.`);
  return db.runTransaction(async (tx) => {
    // o recebimento só acontece no DATACON CAIXA aberto do próprio operador, na loja da venda (item 25)
    const cx = await caixaDoOperador(c, String(d.caixaId || ''), tx);
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Venda não encontrada.');
    const v: any = s.data(); exigirLoja(c, v.lojaId);
    if (cx.get('lojaId') !== v.lojaId) throw erro('failed-precondition', 'O seu caixa aberto é de outra loja.');
    if (!['AGUARDANDO_PAGAMENTO', 'RESERVA_VENCIDA'].includes(v.status)) throw erro('failed-precondition', v.status === 'DESCONTO_PENDENTE' ? 'O desconto ainda aguarda autorização.' : `A venda está "${STATUS_VENDA[v.status]?.rotulo}".`);
    const L = await lerItens(tx, c.tenantRef, v);
    // cashback (novidade 19): o cadastro do cliente é lido antes de qualquer gravação da transação
    const cliRef = v.clienteId ? c.tenantRef.collection('clientes').doc(String(v.clienteId)) : null;
    const cliSnap = cliRef && (forma === 'CASHBACK' || fid.ativo) ? await tx.get(cliRef) : null;
    const saldoCash = cliSnap?.exists ? saldoValido(cliSnap.data(), agora()) : 0;
    if (forma === 'CASHBACK' && !(saldoCash > 0)) throw erro('failed-precondition', v.clienteId ? 'O cliente não tem cashback disponível.' : 'Venda sem cliente cadastrado: não há cashback para usar.');
    if (forma === 'CASHBACK' && valorInformado > saldoCash + 0.009) throw erro('invalid-argument', `O cashback disponível do cliente é R$ ${saldoCash.toFixed(2)}.`);
    // maquininha integrada: o servidor confere a cobrança aprovada (mesma venda, forma e valor) antes de lançar
    const pos = d.posId ? await usarCobrancaPos(tx, c.tenantRef, String(d.posId), ref.id, forma, valorInformado) : null;
    if (pos) Object.assign(comprovante, { bandeira: texto(pos.pagamento.bandeira, 20) || comprovante.bandeira, nsu: texto(pos.pagamento.nsu, 40) || comprovante.nsu, txid: pos.ordemId.slice(0, 60) });
    // pinpad (TEF): o agente local devolve NSU e autorização; ficam no pagamento para a conciliação
    const tef = !pos && d.tef === true;
    if (tef && (!comprovante.nsu || !comprovante.autorizacao)) throw erro('invalid-argument', 'TEF sem NSU ou autorização. Confira no comprovante do pinpad.');
    if (v.status === 'RESERVA_VENCIDA') conferirDisponiveis(v, ref.id, L);
    const restante = r2(v.total - v.valorPago);
    if (forma !== 'DINHEIRO' && valorInformado > restante + 0.009) throw erro('invalid-argument', `O valor passa do restante (R$ ${restante.toFixed(2)}).`);
    const valor = Math.min(valorInformado, restante), troco = forma === 'DINHEIRO' ? r2(Math.max(0, valorInformado - restante)) : 0;
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const pg = { id: String(Date.now()), forma, valor, parcelas: forma === 'CREDITO' || forma === 'FINANCIAMENTO' ? parcelas : 1, recebido: valorInformado, troco, ...comprovante, confirmadoPor: c.nome, confirmadoUid: c.uid, em: agora(), tipoConfirmacao: pos ? 'MAQUININHA_INTEGRADA' : tef ? 'TEF_PINPAD' : 'MANUAL_OPERADOR', conciliado: forma === 'DINHEIRO' ? null : forma === 'CASHBACK' ? true : false, caixaId: cx.id, caixaCodigo: cx.get('codigo'), ...(forma === 'CASHBACK' ? { tipoConfirmacao: 'CREDITO_INTERNO' } : {}) };
    const pago = r2(v.valorPago + valor), quitada = pago >= r2(v.total) - 0.009;
    const upd: any = { pagamentos: FieldValue.arrayUnion(pg), valorPago: pago, pagamentosConfirmados: (v.pagamentosConfirmados || 0) + 1, atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, `Pagamento confirmado: ${FORMAS[forma as keyof typeof FORMAS]} R$ ${valor.toFixed(2)}`)) };
    if (v.status === 'RESERVA_VENCIDA' && !quitada) { reservar(tx, c.tenantRef, v, ref.id, L, c); upd.status = 'AGUARDANDO_PAGAMENTO'; upd.reservado = true; }
    if (quitada) {
      baixarEstoque(tx, c.tenantRef, v, ref.id, L, c, Number(cfg.garantiaDias) || 90);
      Object.assign(upd, { status: 'PAGA', pagaEm: agora(), reservado: false, reservaAte: null });
      if (v.clienteId) tx.set(c.tenantRef.collection('clientes').doc(v.clienteId), { compras: FieldValue.increment(1), ultimaCompraEm: agora() }, { merge: true });
      notificar(tx, c.tid, v.vendedorUid, 'PAGAMENTO_CONFIRMADO', `Venda ${v.protocolo} paga: R$ ${Number(v.total).toFixed(2)}.`, ref.id);
    }
    // cashback (novidade 19): desconta o que foi usado e, com a venda paga, credita o ganho; o prazo de vencimento recomeça
    if (cliSnap?.exists) {
      const usado = forma === 'CASHBACK' ? valor : 0, ganho = quitada && fid.ativo ? cashbackGanho([...(v.pagamentos || []), pg], fid.pct) : 0;
      if (usado > 0 || ganho > 0) {
        const novo = r2(Math.max(0, saldoCash - usado + ganho));
        tx.set(cliRef!, { fidelidadeSaldo: novo, fidelidadeExpiraEm: novo > 0 ? agora() + fid.validadeDias * DIA : null, fidelidadeAtualizadoEm: agora() }, { merge: true });
        if (usado > 0) upd.cashbackUsado = r2((Number(v.cashbackUsado) || 0) + usado);
        if (ganho > 0) { upd.cashbackGerado = ganho; upd.historico = FieldValue.arrayUnion(evento(c, `Pagamento confirmado: ${FORMAS[forma as keyof typeof FORMAS]} R$ ${valor.toFixed(2)}`), evento(c, 'Cashback creditado ao cliente', `R$ ${ganho.toFixed(2)} (${fid.pct}%)`)); }
      }
    }
    tx.update(ref, upd);
    if (pos) tx.update(pos.ref, { usada: true, usadaEm: agora(), pagamentoId: pg.id });
    // cashback não é dinheiro na gaveta: não entra no fechamento do caixa
    if (forma !== 'CASHBACK') tx.create(c.tenantRef.collection('lancamentosCaixa').doc(), { caixaId: cx.id, lojaId: v.lojaId, lojaNome: v.lojaNome || null, tipo: 'RECEBIMENTO', forma, valor, troco, parcelas: pg.parcelas, parceiro: comprovante.parceiro, bandeira: comprovante.bandeira, vendaId: ref.id, protocolo: v.protocolo, vendedorNome: v.vendedorNome || null, clienteNome: v.clienteNome || null, pagamentoId: pg.id, uid: c.uid, nome: c.nome, em: agora() });
    // contas a receber da adquirente ou do parceiro (item 28: taxas de cartão e parcelamentos)
    recebiveis(forma, valor, pg.parcelas, agora(), cfg.taxas || {}).forEach((r) => tx.create(c.tenantRef.collection('titulos').doc(), {
      tipo: 'RECEBER', origem: forma === 'FINANCIAMENTO' ? 'FINANCIAMENTO' : 'ADQUIRENTE', descricao: `${FORMAS[forma as keyof typeof FORMAS]} ${v.protocolo} (${r.parcela}/${r.de})${comprovante.bandeira ? ' ' + comprovante.bandeira : ''}${comprovante.parceiro ? ' ' + comprovante.parceiro : ''}`,
      categoria: 'Vendas', natureza: 'VARIAVEL', lojaId: v.lojaId, valor: r.liquido, valorBruto: r.bruto, taxa: r.taxa, vencimento: r.vencimento, competencia: agora(), status: 'ABERTO',
      vendaId: ref.id, protocolo: v.protocolo, pagamentoId: pg.id, parcela: r.parcela, parcelas: r.de, nsu: comprovante.nsu, autorizacao: comprovante.autorizacao, criadoEm: agora(), criadoPor: c.uid }));
    a.registrar({ operacao: quitada ? 'Pagamento confirmado e venda concluída' : 'Pagamento parcial confirmado', uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, antes: { pago: v.valorPago, status: v.status }, depois: { pago, forma, valor, troco, comprovante, status: quitada ? 'PAGA' : upd.status || v.status } });
    a.fechar();
    return { quitada, restante: r2(v.total - pago), troco };
  });
});

/** Venda perdida (item 12): orçamento ou reserva vencida que não fechou, com o motivo. */
export const marcarPerdida = chamada('marcarPerdida', async (req) => {
  const c = await exigirEmpresa(req), motivoCodigo = String(req.data?.motivoCodigo || ''), obs = texto(req.data?.obs, 300);
  exigirPermissao(c, 'vendas.cadastrar');
  if (!MOTIVOS_PERDA[motivoCodigo]) throw erro('invalid-argument', 'Escolha o motivo de não fechamento.');
  const ref = c.tenantRef.collection('vendas').doc(String(req.data?.vendaId || ''));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Ordem não encontrada.');
    const v: any = s.data(); exigirLoja(c, v.lojaId);
    if (c.escopo === 'proprio' && v.vendedorUid !== c.uid) throw erro('permission-denied', 'Esta ordem é de outro vendedor.');
    if (!['ORCAMENTO', 'ORCAMENTO_VENCIDO', 'RESERVA_VENCIDA'].includes(v.status)) throw erro('failed-precondition', 'Venda pendente de pagamento só pode ser cancelada por quem tem autorização.');
    const L = await lerItens(tx, c.tenantRef, v);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    liberar(tx, c.tenantRef, v, ref.id, L, c, 'Venda perdida');
    tx.update(ref, { status: 'PERDIDA', reservado: false, motivoPerda: motivoCodigo, motivoPerdaTexto: MOTIVOS_PERDA[motivoCodigo], obsPerda: obs, perdidaEm: agora(), atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, `Venda perdida: ${MOTIVOS_PERDA[motivoCodigo]}`, obs)) });
    a.registrar({ operacao: 'Venda perdida registrada', uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo: `${MOTIVOS_PERDA[motivoCodigo]}${obs ? ': ' + obs : ''}` });
    a.fechar();
  });
  return { ok: true };
});

/** Reativa a reserva vencida, se os produtos ainda estiverem disponíveis. */
export const reativarReserva = chamada('reativarReserva', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'vendas.cadastrar');
  const ref = c.tenantRef.collection('vendas').doc(String(req.data?.vendaId || '')), cfg = (await c.tenantRef.get()).get('config') || {};
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Ordem não encontrada.');
    const v: any = s.data(); exigirLoja(c, v.lojaId);
    if (c.escopo === 'proprio' && v.vendedorUid !== c.uid) throw erro('permission-denied', 'Esta ordem é de outro vendedor.');
    if (v.status !== 'RESERVA_VENCIDA') throw erro('failed-precondition', 'A reserva não está vencida.');
    const L = await lerItens(tx, c.tenantRef, v); conferirDisponiveis(v, ref.id, L);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    reservar(tx, c.tenantRef, v, ref.id, L, c);
    tx.update(ref, { status: v.descontoAutorizado ? 'AGUARDANDO_PAGAMENTO' : 'DESCONTO_PENDENTE', reservado: true, reservaAte: agora() + (Number(cfg.reservaMinutos) || 60) * 60e3, atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, 'Reserva reativada')) });
    a.registrar({ operacao: 'Reserva reativada', uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo });
    a.fechar();
  });
  return { ok: true };
});

/** Cancelamento de ordem aberta pela empresa: só com a permissão "protocolos.cancelar" (vendedor nunca). */
export const cancelarVenda = chamada('cancelarVenda', async (req) => {
  const c = await exigirEmpresa(req), motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, 'protocolos.cancelar');
  throw erro('failed-precondition', 'O cancelamento de ordens é feito só pelo SOLUTION. Abra o chat, toque em "Cancelar uma venda" e informe o número da ordem e o motivo. Ordem sem pagamento é cancelada sozinha em 1 hora.');
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo do cancelamento.');
  const ref = c.tenantRef.collection('vendas').doc(String(req.data?.vendaId || ''));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Ordem não encontrada.');
    const v: any = s.data(); exigirLoja(c, v.lojaId);
    if (!STATUS_VENDA[v.status]?.aberta) throw erro('failed-precondition', 'A ordem não está aberta.');
    // pagamento parcial já confirmado: o cancelamento gera estorno autorizado (pago no caixa) e devolve crédito de troca
    const pagos = (v.pagamentos || []).filter((p: any) => p.forma !== 'CREDITO_TROCA'), creditos = (v.pagamentos || []).filter((p: any) => p.forma === 'CREDITO_TROCA');
    if (pagos.length && !pode(c.papel, 'devolucoes.aprovar', c.overrides)) throw erro('permission-denied', 'Há pagamento confirmado: o cancelamento gera estorno e precisa de quem autoriza estornos.');
    const origem = v.trocaDe && creditos.length ? await tx.get(c.tenantRef.collection('vendas').doc(v.trocaDe.id)) : null;
    const L = await lerItens(tx, c.tenantRef, v);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    liberar(tx, c.tenantRef, v, ref.id, L, c, 'Ordem cancelada');
    const valorEstorno = r2(pagos.reduce((s2: number, p: any) => s2 + p.valor, 0)), valorCredito = r2(creditos.reduce((s2: number, p: any) => s2 + p.valor, 0));
    if (origem?.exists && valorCredito) tx.update(origem.ref, { creditoTrocaUsado: r2(Math.max(0, (origem.get('creditoTrocaUsado') || 0) - valorCredito)), historico: FieldValue.arrayUnion(evento(c, 'Crédito de troca devolvido', `${v.protocolo} cancelada: R$ ${valorCredito.toFixed(2)}`)) });
    tx.update(ref, { status: 'CANCELADA', reservado: false, canceladoPor: c.nome, canceladoUid: c.uid, canceladoEm: agora(), motivoCancelamento: motivo, atualizadoEm: agora(),
      ...(valorEstorno ? { estornoPendente: true, estornoCancelamento: { valor: valorEstorno, pagamentos: pagos.map((p: any) => ({ forma: p.forma, valor: p.valor, nsu: p.nsu || null, txid: p.txid || null })), status: 'PENDENTE_CAIXA', autorizadoPor: c.nome, autorizadoUid: c.uid } } : {}),
      historico: FieldValue.arrayUnion(evento(c, 'Ordem cancelada', motivo + (valorEstorno ? ` · estorno de R$ ${valorEstorno.toFixed(2)} pendente no caixa` : ''))) });
    if (valorEstorno) notificar(tx, c.tid, 'LOJA', 'ESTORNO', `Estorno de R$ ${valorEstorno.toFixed(2)} da ordem cancelada ${v.protocolo}: pagar no caixa.`, ref.id, v.lojaId);
    notificar(tx, c.tid, v.vendedorUid, 'CANCELAMENTO', `Ordem ${v.protocolo} cancelada por ${c.nome}: ${motivo}`, ref.id);
    a.registrar({ operacao: 'Ordem cancelada', uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo, antes: { status: v.status }, depois: { status: 'CANCELADA' }, autorizacao: c.uid });
    a.fechar();
  });
  return { ok: true };
});

/** Pedido de cancelamento (gerente e vendedor não cancelam: pedem a quem tem autorização). */
export const solicitarCancelamento = chamada('solicitarCancelamento', async (req) => {
  const c = await exigirEmpresa(req), motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, 'vendas.ver');
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo.');
  const ref = c.tenantRef.collection('vendas').doc(String(req.data?.vendaId || ''));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Ordem não encontrada.');
    const v: any = s.data(); exigirLoja(c, v.lojaId);
    if (c.escopo === 'proprio' && v.vendedorUid !== c.uid) throw erro('permission-denied', 'Esta ordem é de outro vendedor.');
    if (!STATUS_VENDA[v.status]?.aberta) throw erro('failed-precondition', 'A ordem não está aberta.');
    tx.update(ref, { cancelamentoSolicitado: { por: c.nome, uid: c.uid, em: agora(), motivo }, historico: FieldValue.arrayUnion(evento(c, 'Cancelamento solicitado', motivo)) });
    notificar(tx, c.tid, 'ADMIN', 'CANCELAMENTO_SOLICITADO', `${c.nome} pediu o cancelamento da ordem ${v.protocolo}: ${motivo}`, ref.id);
  });
  return { ok: true };
});

/**
 * Devolução e troca (item 12). O produto volta ao estoque (ou fica como defeituoso), o valor devolvido vira estorno
 * (pendente no caixa) ou crédito de troca para uma nova venda. Estorno exige autorização ("devolucoes.aprovar").
 */
export const registrarDevolucao = chamada('registrarDevolucao', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, tipo: string = d.tipo === 'TROCA' ? 'TROCA' : 'DEVOLUCAO', motivo = texto(d.motivo, 300);
  exigirPermissao(c, 'devolucoes.cadastrar');
  if (tipo === 'DEVOLUCAO') throw erro('failed-precondition', 'Devolução com dinheiro de volta é um cancelamento: é feita só pelo SOLUTION. Abra o chat e toque em "Cancelar uma venda". A troca (crédito para nova venda) continua aqui.');
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo.');
  const estornoForma = String(d.estornoForma || '');
  if (tipo === 'DEVOLUCAO' && !['DINHEIRO', 'PIX', 'ESTORNO_CARTAO', 'FINANCIAMENTO'].includes(estornoForma)) throw erro('invalid-argument', 'Escolha como o valor será devolvido.');
  const ref = c.tenantRef.collection('vendas').doc(String(d.vendaId || ''));
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Venda não encontrada.');
    const v: any = s.data(); exigirLoja(c, v.lojaId);
    if (!['PAGA', 'DEVOLVIDA_PARCIAL'].includes(v.status)) throw erro('failed-precondition', 'Só venda paga pode ter devolução ou troca.');
    const ja: Record<string, number> = {}; (v.devolucoes || []).forEach((x: any) => x.itens.forEach((i: any) => { ja[i.itemId] = (ja[i.itemId] || 0) + i.qtd; }));
    const pedidos = (Array.isArray(d.itens) ? d.itens : []).map((i: any) => ({ itemId: String(i?.itemId || ''), qtd: arred3(Number(i?.qtd) || 0), defeituoso: i?.defeituoso === true })).filter((i: any) => i.qtd > 0);
    if (!pedidos.length) throw erro('invalid-argument', 'Escolha os itens devolvidos.');
    const fator = v.subtotal - v.descontoTotal > 0 ? (v.total / Math.max(0.01, v.itens.reduce((s2: number, i: any) => s2 + i.total, 0))) : 0; // rateio do desconto geral
    const itensDev = pedidos.map((p: any) => {
      const it = v.itens.find((i: any) => i.itemId === p.itemId); if (!it) throw erro('invalid-argument', 'Item não pertence à venda.');
      if (p.qtd > it.qtd - (ja[p.itemId] || 0)) throw erro('invalid-argument', `${it.codigo}: quantidade maior que a vendida.`);
      return { ...p, itemTipo: it.itemTipo, semEstoque: it.semEstoque === true, codigo: it.codigo, descricao: it.descricao, valor: r2((it.total / it.qtd) * p.qtd * fator) };
    });
    const aps = await Promise.all(itensDev.filter((i: any) => i.itemTipo === 'APARELHO').map((i: any) => tx.get(c.tenantRef.collection('aparelhos').doc(i.itemId))));
    const sds = await Promise.all(itensDev.filter((i: any) => i.itemTipo === 'ACESSORIO' && !i.semEstoque && !i.defeituoso).map((i: any) => tx.get(c.tenantRef.collection('saldos').doc(`${v.lojaId}_${i.itemId}`))));
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const valor = r2(itensDev.reduce((s2: number, i: any) => s2 + i.valor, 0)), base = { protocolo: v.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora(), motivo };
    aps.forEach((ap) => {
      const i = itensDev.find((x: any) => x.itemId === ap.id), para = i.defeituoso ? 'DANIFICADO' : 'DISPONIVEL';
      tx.update(ap.ref, { status: para, lojaId: v.lojaId, lojaNome: v.lojaNome, venda: FieldValue.delete(), devolvidoEm: agora(), ultimaMovEm: agora() });
      tx.create(c.tenantRef.collection('movimentacoes').doc(), { ...base, tipo: i.defeituoso ? 'DEVOLUCAO_DEFEITO' : 'DEVOLUCAO_VENDA', itemTipo: 'APARELHO', itemId: ap.id, codigo: ap.get('codigo'), imei: ap.get('imei'), descricao: i.descricao, lojaId: v.lojaId, qtd: 1, statusAntes: 'VENDIDO', statusDepois: para });
    });
    itensDev.filter((i: any) => i.itemTipo === 'ACESSORIO' && !i.semEstoque).forEach((i: any) => {
      if (i.defeituoso) { tx.create(c.tenantRef.collection('movimentacoes').doc(), { ...base, tipo: 'DEVOLUCAO_DEFEITO', itemTipo: 'ACESSORIO', itemId: i.itemId, codigo: i.codigo, descricao: i.descricao, lojaId: v.lojaId, qtd: 0, motivo: `${i.qtd} unidade(s) defeituosa(s) devolvida(s): ${motivo}` }); return; }
      const sd = sds.find((x) => x.id === `${v.lojaId}_${i.itemId}`)!, antes = sd.exists ? Number(sd.get('qtd')) || 0 : 0;
      tx.set(sd.ref, { lojaId: v.lojaId, acessorioId: i.itemId, codigo: i.codigo, qtd: antes + i.qtd, atualizadoEm: agora() }, { merge: true });
      tx.create(c.tenantRef.collection('movimentacoes').doc(), { ...base, tipo: 'DEVOLUCAO_VENDA', itemTipo: 'ACESSORIO', itemId: i.itemId, codigo: i.codigo, descricao: i.descricao, lojaId: v.lojaId, qtd: i.qtd, saldoAntes: antes, saldoDepois: antes + i.qtd });
    });
    const totalDevolvido = Object.values({ ...ja }).reduce((s2, n) => s2 + n, 0) + itensDev.reduce((s2: number, i: any) => s2 + i.qtd, 0), totalVendido = v.itens.reduce((s2: number, i: any) => s2 + i.qtd, 0);
    const dev = { id: String(Date.now()), tipo, itens: itensDev, valor, motivo, por: c.nome, uid: c.uid, em: agora(), estorno: tipo === 'DEVOLUCAO' ? { forma: estornoForma, valor, status: 'PENDENTE_CAIXA', autorizadoPor: c.nome, autorizadoUid: c.uid } : null };
    tx.update(ref, { status: totalDevolvido >= totalVendido ? 'DEVOLVIDA' : 'DEVOLVIDA_PARCIAL', devolucoes: FieldValue.arrayUnion(dev), ...(tipo === 'DEVOLUCAO' ? { estornoPendente: true } : {}), ...(tipo === 'TROCA' ? { creditoTroca: r2((v.creditoTroca || 0) + valor) } : {}), atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, tipo === 'TROCA' ? `Troca: crédito de R$ ${valor.toFixed(2)}` : `Devolução: estorno de R$ ${valor.toFixed(2)} autorizado`, motivo)) });
    if (tipo === 'DEVOLUCAO') notificar(tx, c.tid, 'LOJA', 'ESTORNO', `Estorno de R$ ${valor.toFixed(2)} autorizado na venda ${v.protocolo}: pagar no caixa (${estornoForma}).`, ref.id, v.lojaId);
    a.registrar({ operacao: tipo === 'TROCA' ? 'Troca registrada' : 'Devolução registrada com estorno autorizado', uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo, depois: { itens: itensDev.map((i: any) => `${i.codigo} x${i.qtd}${i.defeituoso ? ' (defeituoso)' : ''}`), valor, estorno: dev.estorno }, autorizacao: tipo === 'DEVOLUCAO' ? c.uid : null });
    a.fechar();
    return { valor, credito: tipo === 'TROCA' ? valor : 0 };
  });
});

/** Vencimento automático de orçamentos e reservas (controle de reservas vencidas, item 12). A cada 10 minutos. */
export const expirarVendas = onSchedule({ schedule: 'every 10 minutes', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  const sis = { uid: 'sistema', nome: 'DATACON (automático)', papel: 'SISTEMA' };
  const venc = await db.collectionGroup('vendas').where('status', '==', 'ORCAMENTO').where('validadeEm', '<', agora()).limit(300).get();
  const res = await db.collectionGroup('vendas').where('status', 'in', RESERVAM).where('reservaAte', '<', agora()).limit(300).get();
  const velhas = await db.collectionGroup('vendas').where('status', '==', 'RESERVA_VENCIDA').where('reservaAte', '<', agora()).limit(300).get();
  for (const d of velhas.docs) {
    await db.runTransaction(async (tx) => {
      const s = await tx.get(d.ref), v: any = s.data();
      if (v.status !== 'RESERVA_VENCIDA' || (v.pagamentos || []).length) return;
      tx.update(d.ref, { status: 'CANCELADA', reservado: false, canceladoPor: sis.nome, canceladoEm: agora(), motivoCancelamento: 'Sem pagamento em até 1 hora', atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(sis, 'Ordem cancelada', 'Sem pagamento em até 1 hora')) });
    });
  }
  for (const d of [...venc.docs, ...res.docs]) await expirarVendaAgora(d.ref, sis);
});

/** Vence uma ordem que passou do prazo (orçamento ou reserva), como a rotina faz. Devolve o que aconteceu, ou '' se não estava vencida. */
export async function expirarVendaAgora(ref: FirebaseFirestore.DocumentReference, sis: { uid: string; nome: string; papel?: string }): Promise<string> {
  const T = ref.parent.parent!;
  let feito = '';
  await db.runTransaction(async (tx) => {
      const s = await tx.get(ref), v: any = s.data();
      const orc = v.status === 'ORCAMENTO' && v.validadeEm < agora(), reserva = RESERVAM.includes(v.status) && v.reservaAte < agora();
      if (!orc && !reserva) return;
      feito = orc ? 'ORCAMENTO_VENCIDO' : (v.pagamentos || []).length ? 'RESERVA_VENCIDA' : 'CANCELADA';
      const L = v.reservado ? await lerItens(tx, T, v) : null;
      if (L) liberar(tx, T, v, ref.id, L, sis, orc ? 'Orçamento vencido' : 'Reserva vencida');
      // sem nenhum pagamento em 1 hora: a ordem é cancelada e some do caixa; com pagamento parcial fica "reserva vencida" para o SOLUTION resolver
      const cancela = reserva && !(v.pagamentos || []).length;
      tx.update(ref, { status: orc ? 'ORCAMENTO_VENCIDO' : cancela ? 'CANCELADA' : 'RESERVA_VENCIDA', reservado: false, atualizadoEm: agora(), ...(cancela ? { canceladoPor: sis.nome, canceladoEm: agora(), motivoCancelamento: 'Sem pagamento em até 1 hora' } : {}),
        historico: FieldValue.arrayUnion(evento(sis, orc ? 'Orçamento vencido' : cancela ? 'Ordem cancelada' : 'Reserva vencida: produtos liberados', cancela ? 'Sem pagamento em até 1 hora: produtos de volta ao estoque' : null)) });
      if (reserva) notificar(tx, T.id, v.vendedorUid, cancela ? 'CANCELAMENTO' : 'RESERVA_VENCIDA', cancela ? `A ordem ${v.protocolo} foi cancelada: sem pagamento em até 1 hora. Os produtos voltaram ao estoque.` : `A reserva da venda ${v.protocolo} venceu com pagamento parcial. Fale com o SOLUTION.`, ref.id);
  });
  return feito;
}

/**
 * Equipe técnica (Admin Master), pelo chamado técnico: destrava uma ordem parada em "aguardando" depois do prazo, ou um
 * aparelho (IMEI) que ficou reservado por uma ordem que já não está pendente, ou que não saiu do estoque numa venda paga.
 * Só faz o que a rotina ou o pagamento já fariam; o que muda fica na auditoria da empresa. Não mostra cliente nem valores.
 */
export async function destravarVendaTecnica(tid: string, d: { protocolo?: string; imei?: string }, quem: { uid: string; nome: string; papel: string }, motivo: string, executar: boolean) {
  const T = db.collection('tenants').doc(tid);
  const sis = { uid: quem.uid, nome: `${quem.nome} (equipe técnica DATACON)`, papel: 'PLATAFORMA' };
  const auditar = (operacao: string, alvo: string) => db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${tid}`);
    a.registrar({ operacao, uid: quem.uid, nome: sis.nome, papel: 'PLATAFORMA', alvo, motivo }); a.fechar();
  });
  if (d.protocolo) {
    const { ref } = await ordemPorProtocolo(tid, d.protocolo), s = await ref.get(), v: any = s.data();
    if (!v) throw erro('not-found', 'Ordem não encontrada.');
    const prazo = RESERVAM.includes(v.status) ? Number(v.reservaAte) || 0 : v.status === 'ORCAMENTO' ? Number(v.validadeEm) || 0 : 0;
    const info = { protocolo: v.protocolo, situacao: STATUS_VENDA[v.status]?.rotulo || v.status, loja: v.lojaNome || '', prazo: prazo || null };
    if (!prazo) return { ...info, travada: false, explicacao: 'Esta ordem não está parada em "aguardando": não há o que destravar aqui.' };
    if (prazo > agora()) return { ...info, travada: false, explicacao: `Ainda está no prazo (até ${new Date(prazo).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}). Depois disso ela pode ser destravada.` };
    if (!executar) return { ...info, travada: true, explicacao: (v.pagamentos || []).length ? 'Passou do prazo com pagamento parcial: os produtos voltam ao estoque e a ordem fica "reserva vencida" para a loja resolver.' : 'Passou do prazo sem pagamento: a ordem é cancelada e os produtos voltam ao estoque, como a rotina faz.' };
    const r = await expirarVendaAgora(ref, sis);
    if (r) await auditar(`Equipe técnica destravou a ordem ${v.protocolo} (${r === 'CANCELADA' ? 'cancelada por falta de pagamento' : r === 'RESERVA_VENCIDA' ? 'reserva vencida' : 'orçamento vencido'})`, String(v.protocolo));
    return { ...info, travada: false, feito: r, explicacao: r ? 'Ordem destravada.' : 'A ordem já tinha sido destravada.' };
  }
  const imei = String(d.imei || '').replace(/\D/g, '');
  if (imei.length < 14) throw erro('invalid-argument', 'Informe o número da ordem ou o IMEI (15 números).');
  const q = await T.collection('aparelhos').where('imei', '==', imei).limit(3).get();
  if (!q.size) throw erro('not-found', 'Nenhum aparelho com este IMEI nesta empresa.');
  const ap = q.docs[0], res = ap.get('reserva'), vRef = res?.id ? T.collection('vendas').doc(String(res.id)) : null, vs = vRef ? await vRef.get() : null, v: any = vs?.data();
  const info = { imei, codigo: ap.get('codigo') || '', aparelho: `${ap.get('marca') || ''} ${ap.get('modelo') || ''}`.trim(), situacao: String(ap.get('status')), ordem: v?.protocolo || res?.protocolo || null, situacaoOrdem: v ? STATUS_VENDA[v.status]?.rotulo || v.status : null };
  let caso: '' | 'liberar' | 'vencer' | 'baixar' = '', explicacao = '';
  if (ap.get('status') === 'RESERVADO') {
    if (!v) { caso = 'liberar'; explicacao = 'Está reservado por uma ordem que não existe mais: volta a ficar disponível.'; }
    else if (RESERVAM.includes(v.status)) { if ((Number(v.reservaAte) || 0) < agora()) { caso = 'vencer'; explicacao = `Reservado pela ordem ${v.protocolo}, que passou do prazo: a ordem é destravada e o aparelho volta ao estoque.`; } else explicacao = `Reservado pela ordem ${v.protocolo}, que ainda está no prazo de pagamento.`; }
    else if (v.status === 'PAGA') { caso = 'baixar'; explicacao = `A ordem ${v.protocolo} está paga, mas o aparelho não saiu do estoque: ele é baixado como vendido.`; }
    else { caso = 'liberar'; explicacao = `Reservado pela ordem ${v.protocolo}, que está "${info.situacaoOrdem}": volta a ficar disponível.`; }
  } else explicacao = `O aparelho está "${info.situacao}": não está preso por reserva.`;
  if (!executar || !caso) return { ...info, travada: !!caso, explicacao };
  if (caso === 'vencer') { const r = await expirarVendaAgora(vRef!, sis); if (r) await auditar(`Equipe técnica destravou a ordem ${v.protocolo} pelo IMEI`, String(v.protocolo)); return { ...info, travada: false, feito: r || 'nada', explicacao: 'Destravado.' }; }
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ap.ref), cfg = caso === 'baixar' ? (await tx.get(T)).get('config') || {} : {};
    if (s.get('status') !== 'RESERVADO' || (s.get('reserva')?.id || '') !== (res?.id || '')) throw erro('failed-precondition', 'O aparelho mudou enquanto você olhava. Confira de novo.');
    const a = await prepararAuditoria(db, tx, `tenants/${tid}`), base = { itemTipo: 'APARELHO', itemId: s.id, codigo: s.get('codigo'), imei: s.get('imei'), descricao: `${s.get('marca')} ${s.get('modelo')}`, lojaId: s.get('lojaId'), uid: quem.uid, nome: sis.nome, papel: 'PLATAFORMA', em: agora() };
    if (caso === 'liberar') {
      tx.update(s.ref, { status: 'DISPONIVEL', reserva: FieldValue.delete(), ultimaMovEm: agora() });
      tx.create(T.collection('movimentacoes').doc(), { ...base, tipo: 'RESERVA_LIBERADA', qtd: 0, statusAntes: 'RESERVADO', statusDepois: 'DISPONIVEL', protocolo: info.ordem, motivo: `Equipe técnica: ${motivo}` });
      a.registrar({ operacao: 'Equipe técnica liberou aparelho preso em reserva', uid: quem.uid, nome: sis.nome, papel: 'PLATAFORMA', loja: s.get('lojaId'), alvo: `${s.get('codigo')} · IMEI ${imei}`, motivo });
    } else {
      tx.update(s.ref, { status: 'VENDIDO', reserva: FieldValue.delete(), venda: { id: vRef!.id, protocolo: v.protocolo, clienteId: v.clienteId || null, em: Number(v.pagaEm) || agora() }, garantiaAte: (Number(v.pagaEm) || agora()) + (Number(cfg.garantiaDias) || 90) * DIA, ultimaMovEm: agora() });
      tx.create(T.collection('movimentacoes').doc(), { ...base, tipo: 'VENDA', qtd: -1, statusAntes: 'RESERVADO', statusDepois: 'VENDIDO', protocolo: v.protocolo, vendedorUid: v.vendedorUid || null, motivo: `Equipe técnica: ${motivo}` });
      a.registrar({ operacao: 'Equipe técnica baixou aparelho de venda paga que ficou no estoque', uid: quem.uid, nome: sis.nome, papel: 'PLATAFORMA', loja: s.get('lojaId'), alvo: `${s.get('codigo')} · IMEI ${imei}`, protocolo: v.protocolo, motivo });
    }
    a.fechar();
  });
  return { ...info, travada: false, feito: caso, explicacao: caso === 'liberar' ? 'Aparelho liberado: está disponível de novo.' : 'Aparelho baixado como vendido.' };
}

// ======================= Cancelamento administrativo pela plataforma (item 6) =======================
async function ordemPorProtocolo(tid: string, protocolo: string) {
  const T = db.collection('tenants').doc(tid), t = await T.get();
  if (!t.exists) throw erro('not-found', 'Empresa não encontrada.');
  const ix = await T.collection('indices').doc('prot_' + protocolo.trim().toUpperCase()).get();
  if (!ix.exists) throw erro('not-found', 'Protocolo não encontrado nesta empresa.');
  return { T, ref: T.collection('vendas').doc(String(ix.get('id'))), empresaNome: String(t.get('nome')) };
}
/** Só os dados mínimos: protocolo, situação, data, loja e se pode ser cancelada. Sem cliente, produtos ou valores. */
const minimo = (v: any) => ({ protocolo: v.protocolo, tipo: v.tipo === 'ORCAMENTO' ? 'Orçamento' : 'Venda', situacao: STATUS_VENDA[v.status]?.rotulo || v.status, criadaEm: v.criadoEm, loja: v.lojaNome, cancelamentoSolicitadoPelaEmpresa: Boolean(v.cancelamentoSolicitado) });

export const consultarOrdemAdministrativa = chamada('consultarOrdemAdministrativa', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const tid = String(req.data?.tenantId || ''), protocolo = String(req.data?.protocolo || '');
  const { ref, empresaNome } = await ordemPorProtocolo(tid, protocolo);
  const v: any = (await ref.get()).data();
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, 'plataforma');
    a.registrar({ operacao: 'Consulta de ordem para cancelamento administrativo', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: `${tid}/${v.protocolo}` });
    a.fechar();
  });
  return { empresa: empresaNome, ...minimo(v), motivoInelegivel: elegivelCancelamentoAdm(v) };
});

export const cancelamentoAdministrativo = chamada('cancelamentoAdministrativo', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const tid = String(req.data?.tenantId || ''), protocolo = String(req.data?.protocolo || ''), motivo = texto(req.data?.motivo, 300), referencia = texto(req.data?.referencia, 60);
  const excluir = req.data?.acao === 'EXCLUIR';
  if (motivo.length < 10) throw erro('invalid-argument', 'Descreva o motivo e a solicitação da empresa.');
  if (!referencia) throw erro('invalid-argument', 'Informe a referência da solicitação (protocolo do chamado ou documento).');
  const { T, ref } = await ordemPorProtocolo(tid, protocolo);
  const quem = { uid: p.uid, nome: `Plataforma DATACON (${p.nome})`, papel: 'PLATAFORMA' };
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref), v: any = s.data();
    const inel = elegivelCancelamentoAdm(v); if (inel) throw erro('failed-precondition', inel);
    const L = await lerItens(tx, T, v);
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    liberar(tx, T, v, ref.id, L, quem, 'Cancelamento administrativo');
    tx.update(ref, { status: 'CANCELADA', reservado: false, excluida: excluir, canceladoPor: quem.nome, canceladoUid: p.uid, canceladoEm: agora(), motivoCancelamento: motivo, cancelamentoAdministrativo: { referencia, acao: excluir ? 'EXCLUIR' : 'CANCELAR', em: agora() }, atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(quem, excluir ? 'Ordem excluída administrativamente (histórico preservado)' : 'Cancelamento administrativo', `${motivo} · Ref. ${referencia}`)) });
    notificar(tx, tid, 'ADMIN', 'CANCELAMENTO_ADMINISTRATIVO', `A plataforma DATACON ${excluir ? 'excluiu' : 'cancelou'} a ordem ${v.protocolo} (ref. ${referencia}): ${motivo}`, ref.id);
    notificar(tx, tid, 'LOJA', 'ORDEM_CANCELADA_ADM', `A ordem ${v.protocolo} foi ${excluir ? 'excluída' : 'cancelada'} pelo DATACON a pedido da empresa (ref. ${referencia}): ${motivo}. Não receba pagamento desta ordem.`, ref.id, v.lojaId);
    aP.registrar({ operacao: excluir ? 'Exclusão administrativa de ordem aberta' : 'Cancelamento administrativo de ordem', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: `${tid}/${v.protocolo}`, motivo, autorizacao: referencia, protocolo: v.protocolo });
    aT.registrar({ operacao: excluir ? 'Ordem excluída pela plataforma (histórico preservado)' : 'Ordem cancelada pela plataforma', uid: p.uid, nome: quem.nome, papel: 'PLATAFORMA', loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo, autorizacao: referencia, antes: { status: v.status }, depois: { status: 'CANCELADA' } });
    aP.fechar(); aT.fechar();
    return { ...minimo({ ...v, status: 'CANCELADA' }) };
  });
});


// ======================= SOLUTION: cancelamento de venda paga por desistência do cliente =======================
// Fase 3 (regra do SaaS): o SOLUTION só cancela ordem em aberto. Venda paga (com estorno no caixa) é a própria loja que cancela.
// O trecho da venda paga continua abaixo, desligado pela verificação do início, para não perder o histórico do código.
const VENDA_PAGA_E_DA_LOJA = 'Venda já paga: o cancelamento e o estorno ao cliente são feitos pela própria loja, na devolução do caixa. O SOLUTION cancela só ordem em aberto.';
/**
 * O atendente do SOLUTION cancela, dentro de um chamado da empresa, uma venda já paga por desistência do cliente.
 * Os produtos voltam ao estoque da loja e o estorno é sempre em DINHEIRO, saindo do caixa aberto da loja
 * (o lançamento entra no caixa e o dinheiro esperado no fechamento já cai sozinho). Sem caixa aberto,
 * o estorno fica pendente e o caixa paga em dinheiro ao abrir.
 */
export const consultarVendaSolution = chamada('consultarVendaSolution', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const ch = await db.collection('suporteChamados').doc(String(req.data?.chamadoId || '')).get();
  if (!ch.exists) throw erro('not-found', 'Chamado não encontrado.');
  // Fase 3 (regra do SaaS): só com o atendimento aberto, cliente só com o primeiro nome, e a consulta fica na auditoria da empresa.
  if (ch.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'Este atendimento já foi concluído. Para consultar a venda, abra um atendimento novo.');
  const tidC = String(ch.get('tid'));
  const { ref } = await ordemPorProtocolo(tidC, String(req.data?.protocolo || ''));
  const v: any = (await ref.get()).data();
  await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${tidC}`);
    aT.registrar({ operacao: 'SOLUTION consultou uma venda para cancelamento', uid: p.uid, nome: `${p.nome} (SOLUTION)`, papel: 'PLATAFORMA', alvo: v.protocolo, protocolo: v.protocolo, motivo: `Atendimento ${ch.get('protocolo') || ch.id}` });
    aT.fechar();
  });
  const credito = r2((v.pagamentos || []).filter((p: any) => p.forma === 'CREDITO_TROCA').reduce((s: number, p: any) => s + p.valor, 0));
  const pagoDin = r2((v.pagamentos || []).filter((p: any) => p.forma !== 'CREDITO_TROCA' && p.forma !== 'CASHBACK').reduce((s: number, p: any) => s + p.valor, 0));
  const cashbackVolta = r2((v.pagamentos || []).filter((p: any) => p.forma === 'CASHBACK').reduce((s: number, p: any) => s + p.valor, 0));
  return { protocolo: v.protocolo, situacao: STATUS_VENDA[v.status]?.rotulo || v.status, status: v.status, loja: v.lojaNome, vendedor: v.vendedorNome || null, cliente: v.cliente?.nome ? String(v.cliente.nome).trim().split(/\s+/)[0] : null, total: v.total,
    pagamentos: (v.pagamentos || []).map((p: any) => ({ forma: p.forma, valor: p.valor })), estornoDinheiro: STATUS_VENDA[v.status]?.aberta ? pagoDin : r2(v.total - credito), creditoDevolvido: credito, cashbackDevolvido: cashbackVolta,
    itens: (v.itens || []).map((i: any) => ({ codigo: i.codigo, descricao: i.descricao, qtd: i.qtd, total: i.total })), pagaEm: v.pagaEm || null,
    aberta: STATUS_VENDA[v.status]?.aberta === true,
    motivoInelegivel: STATUS_VENDA[v.status]?.aberta ? null : v.status === 'PAGA' ? VENDA_PAGA_E_DA_LOJA : `A ordem está "${STATUS_VENDA[v.status]?.rotulo || v.status}": não há o que cancelar.` };
});

export const cancelarVendaSolution = chamada('cancelarVendaSolution', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const motivo = texto(req.data?.motivo, 300) || 'Desistência do cliente';
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo.');
  const chRef = db.collection('suporteChamados').doc(String(req.data?.chamadoId || '')), ch = await chRef.get();
  if (!ch.exists) throw erro('not-found', 'Chamado não encontrado.');
  if (ch.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'Este atendimento já foi concluído. Para cancelar a ordem, abra um atendimento novo.');
  const tid = String(ch.get('tid')), referencia = String(ch.get('protocolo') || ch.id);
  if (!['ADMIN', 'GERENTE'].includes(String(ch.get('papel')))) throw erro('failed-precondition', 'Este atendimento foi aberto por um vendedor ou caixa. O cancelamento só pode ser pedido pelo gerente ou pelo administrador da loja: peça para o gerente chamar o SOLUTION.');
  const { T, ref } = await ordemPorProtocolo(tid, String(req.data?.protocolo || ''));
  const pre: any = (await ref.get()).data();
  if (pre?.status === 'PAGA') throw erro('failed-precondition', VENDA_PAGA_E_DA_LOJA);
  // caixa aberto da loja da venda (o mais recente), para o estorno sair em dinheiro na hora
  const abertos = (await T.collection('caixas').where('lojaId', '==', pre.lojaId).where('status', '==', 'ABERTO').get()).docs.sort((a, b) => (b.get('abertoEm') || 0) - (a.get('abertoEm') || 0));
  const quem = { uid: p.uid, nome: `SOLUTION (${p.nome})`, papel: 'PLATAFORMA' };
  const fidDias = cfgFidelidade((await T.get()).get('config') || {}).validadeDias;
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref), v: any = s.data();
    const aberta = STATUS_VENDA[v.status]?.aberta === true;
    if (v.status === 'PAGA') throw erro('failed-precondition', VENDA_PAGA_E_DA_LOJA);
    if (!aberta) throw erro('failed-precondition', 'Só ordem em aberto é cancelada pelo SOLUTION.');
    const cx = abertos.length ? await tx.get(abertos[0].ref) : null, caixaOk = cx?.exists && cx.get('status') === 'ABERTO';
    if (aberta) {
      // ordem aberta: libera a reserva; o que já foi pago (menos crédito de troca) volta em dinheiro pelo caixa
      const pagos = (v.pagamentos || []).filter((x: any) => x.forma !== 'CREDITO_TROCA' && x.forma !== 'CASHBACK'), cred = (v.pagamentos || []).filter((x: any) => x.forma === 'CREDITO_TROCA');
      const vEst = r2(pagos.reduce((a: number, x: any) => a + x.valor, 0)), vCred = r2(cred.reduce((a: number, x: any) => a + x.valor, 0));
      const vCash = r2((v.pagamentos || []).filter((x: any) => x.forma === 'CASHBACK').reduce((a: number, x: any) => a + x.valor, 0));
      const orig = v.trocaDe && vCred ? await tx.get(T.collection('vendas').doc(v.trocaDe.id)) : null;
      const cliC = vCash > 0 && v.clienteId ? await tx.get(T.collection('clientes').doc(String(v.clienteId))) : null;
      const L = await lerItens(tx, T, v);
      const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
      liberar(tx, T, v, ref.id, L, quem, 'Cancelada pelo SOLUTION');
      // cashback usado nesta ordem volta para o saldo do cliente (não sai dinheiro do caixa)
      if (cliC?.exists) tx.set(cliC.ref, { fidelidadeSaldo: r2(saldoValido(cliC.data(), agora()) + vCash), fidelidadeExpiraEm: Math.max(Number(cliC.get('fidelidadeExpiraEm')) || 0, agora() + fidDias * DIA), fidelidadeAtualizadoEm: agora() }, { merge: true });
      if (orig?.exists) tx.update(orig.ref, { creditoTrocaUsado: r2(Math.max(0, (orig.get('creditoTrocaUsado') || 0) - vCred)), historico: FieldValue.arrayUnion(evento(quem, 'Crédito de troca devolvido', `${v.protocolo} cancelada: R$ ${vCred.toFixed(2)}`)) });
      const pg = Boolean(caixaOk && vEst > 0);
      tx.update(ref, { status: 'CANCELADA', reservado: false, canceladoPor: quem.nome, canceladoUid: p.uid, canceladoEm: agora(), motivoCancelamento: motivo, canceladaPeloSolution: { referencia, atendente: p.nome, motivo, em: agora() }, atualizadoEm: agora(),
        ...(vEst ? { estornoPendente: !pg, estornoCancelamento: { valor: vEst, forma: 'DINHEIRO', solution: true, pagamentos: pagos.map((x: any) => ({ forma: x.forma, valor: x.valor })), status: pg ? 'PAGO' : 'PENDENTE_CAIXA', autorizadoPor: quem.nome, autorizadoUid: p.uid, ...(pg ? { pagoPor: 'Automático (SOLUTION)', pagoEm: agora(), caixaId: cx!.id, comprovante: referencia } : {}) } } : {}),
        historico: FieldValue.arrayUnion(evento(quem, 'Ordem cancelada pelo SOLUTION', `${motivo}${vEst ? ` · estorno de R$ ${vEst.toFixed(2)} em dinheiro ${pg ? `descontado do caixa ${cx!.get('codigo')}` : 'pendente no caixa'}` : ''}`)) });
      if (pg) tx.create(T.collection('lancamentosCaixa').doc(), { caixaId: cx!.id, lojaId: v.lojaId, tipo: 'ESTORNO', forma: 'DINHEIRO', valor: -vEst, vendaId: ref.id, protocolo: v.protocolo, comprovante: referencia, automatico: true, uid: p.uid, nome: quem.nome, em: agora() });
      const msgC = !vEst ? '' : pg ? ` Devolva R$ ${vEst.toFixed(2)} em dinheiro ao cliente: o valor já saiu do caixa ${cx!.get('codigo')}.` : ` O estorno de R$ ${vEst.toFixed(2)} em dinheiro sai sozinho do caixa quando ele for aberto.`;
      notificar(tx, tid, 'LOJA', 'ORDEM_CANCELADA_ADM', `Ordem ${v.protocolo} cancelada pelo SOLUTION (${referencia}): ${motivo}. Não receba pagamento desta ordem.${msgC}`, ref.id, v.lojaId);
      if (v.vendedorUid) notificar(tx, tid, v.vendedorUid, 'CANCELAMENTO', `Ordem ${v.protocolo} cancelada pelo SOLUTION: ${motivo}`, ref.id);
      tx.update(chRef, { msgs: FieldValue.arrayUnion({ de: 'atendente', auto: true, t: `Ordem ${v.protocolo} cancelada (${motivo}). Os produtos voltaram ao estoque.${vEst ? ` Estorno de R$ ${vEst.toFixed(2)} em dinheiro ${pg ? 'já descontado do caixa da loja' : 'sai do caixa da loja quando ele for aberto'}.` : ''}`, em: agora(), por: p.nome }), atualizadoEm: agora() });
      aP.registrar({ operacao: 'SOLUTION: cancelamento de ordem aberta', uid: p.uid, nome: p.nome, papel: p.papel, alvo: `${tid}/${v.protocolo}`, motivo, autorizacao: referencia, protocolo: v.protocolo });
      aT.registrar({ operacao: 'Ordem cancelada pelo SOLUTION', uid: p.uid, nome: quem.nome, papel: 'PLATAFORMA', loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo, autorizacao: referencia, antes: { status: v.status }, depois: { status: 'CANCELADA', estorno: vEst } });
      aP.fechar(); aT.fechar();
      return { protocolo: v.protocolo, valor: vEst, credito: vCred, cashback: cliC?.exists ? vCash : 0, pago: pg, caixa: pg ? cx!.get('codigo') : null };
    }
    const creditos = (v.pagamentos || []).filter((x: any) => x.forma === 'CREDITO_TROCA'), valorCredito = r2(creditos.reduce((a: number, x: any) => a + x.valor, 0));
    const valor = r2(v.total - valorCredito);
    const origem = v.trocaDe && valorCredito ? await tx.get(T.collection('vendas').doc(v.trocaDe.id)) : null;
    const itensDev = (v.itens || []).map((i: any) => ({ itemId: i.itemId, qtd: i.qtd, defeituoso: false, itemTipo: i.itemTipo, semEstoque: i.semEstoque === true, codigo: i.codigo, descricao: i.descricao, valor: r2(i.total) }));
    const aps = await Promise.all(itensDev.filter((i: any) => i.itemTipo === 'APARELHO').map((i: any) => tx.get(T.collection('aparelhos').doc(i.itemId))));
    const sds = await Promise.all(itensDev.filter((i: any) => i.itemTipo === 'ACESSORIO' && !i.semEstoque).map((i: any) => tx.get(T.collection('saldos').doc(`${v.lojaId}_${i.itemId}`))));
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    const base = { protocolo: v.protocolo, uid: p.uid, nome: quem.nome, papel: quem.papel, em: agora(), motivo: `Cancelada pelo SOLUTION (${referencia}): ${motivo}` };
    aps.forEach((ap) => {
      if (!ap.exists) return; const i = itensDev.find((x: any) => x.itemId === ap.id);
      tx.update(ap.ref, { status: 'DISPONIVEL', lojaId: v.lojaId, lojaNome: v.lojaNome, venda: FieldValue.delete(), devolvidoEm: agora(), ultimaMovEm: agora() });
      tx.create(T.collection('movimentacoes').doc(), { ...base, tipo: 'DEVOLUCAO_VENDA', itemTipo: 'APARELHO', itemId: ap.id, codigo: ap.get('codigo'), imei: ap.get('imei'), descricao: i.descricao, lojaId: v.lojaId, qtd: 1, statusAntes: 'VENDIDO', statusDepois: 'DISPONIVEL' });
    });
    itensDev.filter((i: any) => i.itemTipo === 'ACESSORIO' && !i.semEstoque).forEach((i: any) => {
      const sd = sds.find((x) => x.id === `${v.lojaId}_${i.itemId}`)!, antes = sd.exists ? Number(sd.get('qtd')) || 0 : 0;
      tx.set(sd.ref, { lojaId: v.lojaId, acessorioId: i.itemId, codigo: i.codigo, qtd: antes + i.qtd, atualizadoEm: agora() }, { merge: true });
      tx.create(T.collection('movimentacoes').doc(), { ...base, tipo: 'DEVOLUCAO_VENDA', itemTipo: 'ACESSORIO', itemId: i.itemId, codigo: i.codigo, descricao: i.descricao, lojaId: v.lojaId, qtd: i.qtd, saldoAntes: antes, saldoDepois: antes + i.qtd });
    });
    if (origem?.exists) tx.update(origem.ref, { creditoTrocaUsado: r2(Math.max(0, (origem.get('creditoTrocaUsado') || 0) - valorCredito)), historico: FieldValue.arrayUnion(evento(quem, 'Crédito de troca devolvido', `${v.protocolo} cancelada: R$ ${valorCredito.toFixed(2)}`)) });
    const pago = Boolean(caixaOk && valor > 0);
    const estorno = valor > 0 ? { forma: 'DINHEIRO', valor, status: pago ? 'PAGO' : 'PENDENTE_CAIXA', autorizadoPor: quem.nome, autorizadoUid: p.uid, ...(pago ? { pagoPor: 'Automático (SOLUTION)', pagoEm: agora(), caixaId: cx!.id, comprovante: referencia } : {}) } : null;
    const dev = { id: String(Date.now()), tipo: 'DEVOLUCAO', itens: itensDev, valor, motivo: base.motivo, por: quem.nome, uid: p.uid, em: agora(), estorno, solution: { referencia, atendente: p.nome } };
    tx.update(ref, { status: 'DEVOLVIDA', devolucoes: FieldValue.arrayUnion(dev), estornoPendente: Boolean(estorno && !pago), canceladaPeloSolution: { referencia, atendente: p.nome, motivo, em: agora() }, atualizadoEm: agora(),
      historico: FieldValue.arrayUnion(evento(quem, 'Venda cancelada pelo SOLUTION', `${motivo} · estorno de R$ ${valor.toFixed(2)} em dinheiro ${pago ? `descontado do caixa ${cx!.get('codigo')}` : 'pendente no caixa'}`)) });
    if (pago) tx.create(T.collection('lancamentosCaixa').doc(), { caixaId: cx!.id, lojaId: v.lojaId, tipo: 'ESTORNO', forma: 'DINHEIRO', valor: -valor, vendaId: ref.id, protocolo: v.protocolo, comprovante: referencia, automatico: true, uid: p.uid, nome: quem.nome, em: agora() });
    const msgCaixa = !valor ? '' : pago ? ` Devolva R$ ${valor.toFixed(2)} em dinheiro ao cliente: o valor já saiu do caixa ${cx!.get('codigo')}.` : ` Estorno de R$ ${valor.toFixed(2)} em dinheiro pendente: pague no caixa ao abrir.`;
    notificar(tx, tid, 'LOJA', 'ESTORNO', `Venda ${v.protocolo} cancelada pelo SOLUTION (${referencia}): ${motivo}.${msgCaixa}`, ref.id, v.lojaId);
    notificar(tx, tid, 'ADMIN', 'CANCELAMENTO_ADMINISTRATIVO', `O SOLUTION cancelou a venda paga ${v.protocolo} (${referencia}) por ${motivo.toLowerCase()}. Produtos de volta ao estoque.${msgCaixa}`, ref.id);
    if (v.vendedorUid) notificar(tx, tid, v.vendedorUid, 'CANCELAMENTO', `Venda ${v.protocolo} cancelada pelo SOLUTION: ${motivo}`, ref.id);
    tx.update(chRef, { msgs: FieldValue.arrayUnion({ de: 'atendente', auto: true, t: `Venda ${v.protocolo} cancelada (${motivo}). Produtos voltaram ao estoque. ${valor ? `Estorno de R$ ${valor.toFixed(2)} em dinheiro ${pago ? 'já descontado do caixa da loja' : 'pendente no caixa da loja'}.` : ''}`, em: agora(), por: p.nome }), atualizadoEm: agora() });
    aP.registrar({ operacao: 'SOLUTION: cancelamento de venda paga', uid: p.uid, nome: p.nome, papel: p.papel, alvo: `${tid}/${v.protocolo}`, motivo, autorizacao: referencia, protocolo: v.protocolo });
    aT.registrar({ operacao: 'Venda paga cancelada pelo SOLUTION', uid: p.uid, nome: quem.nome, papel: 'PLATAFORMA', loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo, autorizacao: referencia, antes: { status: 'PAGA' }, depois: { status: 'DEVOLVIDA', estorno: valor, forma: 'DINHEIRO', caixa: pago ? cx!.get('codigo') : 'pendente' } });
    aP.fechar(); aT.fechar();
    return { protocolo: v.protocolo, valor, credito: valorCredito, pago, caixa: pago ? cx!.get('codigo') : null };
  });
});
