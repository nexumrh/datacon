/**
 * Ramo RESTAURANTE — mesas, comandas, cozinha e delivery.
 * O garçom abre a comanda (mesa, balcão ou entrega) e lança os pedidos; a cozinha vê os pedidos e marca o preparo;
 * no fechamento a comanda vira uma venda comum (com taxa de serviço e de entrega) e é cobrada no DATACON CAIXA.
 * Pratos são itens do cardápio "sem estoque"; bebidas e itens de revenda podem ter estoque e dão baixa no pagamento.
 */
import { FieldValue } from 'firebase-admin/firestore';
import { db, erro, exigirEmpresa, exigirPermissao, exigirLoja, CtxEmpresa, agora } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto, soDigitos, codigo } from './lib/valida';
import { qtdValida, arred3 } from './lib/ramos';
import { criarVendaInterna } from './vendas';

const r2 = (n: number) => Math.round(n * 100) / 100;
const col = (c: CtxEmpresa, nome: string) => c.tenantRef.collection(nome);
const TIPOS = ['MESA', 'BALCAO', 'DELIVERY'] as const;
const STATUS_ITEM = ['PENDENTE', 'PREPARO', 'PRONTO', 'ENTREGUE'] as const;
export const TAXA_SERVICO = 'taxa-servico', TAXA_ENTREGA = 'taxa-entrega';

async function lojaOk(c: CtxEmpresa, lojaId: string) {
  exigirLoja(c, lojaId);
  const l = await col(c, 'lojas').doc(lojaId).get();
  if (!l.exists || l.get('situacao') !== 'ATIVA') throw erro('invalid-argument', 'Loja inexistente ou inativa.');
  return l;
}
const totalComanda = (itens: any[]) => r2(itens.filter((i) => i.status !== 'CANCELADO').reduce((s, i) => s + i.total, 0));

/** Mesas da loja: define a quantidade (cria as que faltam, desativa as excedentes que estão livres). */
export const salvarMesas = chamada('salvarMesas', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'restaurante.alterar');
  const lojaId = String(d.lojaId || ''); await lojaOk(c, lojaId);
  const qtd = Math.floor(Number(d.quantidade));
  if (!(qtd >= 0 && qtd <= 200)) throw erro('invalid-argument', 'Informe de 0 a 200 mesas.');
  const atuais = await col(c, 'mesas').where('lojaId', '==', lojaId).get();
  const b = db.batch();
  for (let n = 1; n <= qtd; n++) {
    const ref = col(c, 'mesas').doc(`${lojaId}_${n}`), ja = atuais.docs.find((x) => x.id === ref.id);
    b.set(ref, { lojaId, numero: n, ativa: true, ...(ja ? {} : { comandaId: null }) }, { merge: true });
  }
  for (const m of atuais.docs) if (Number(m.get('numero')) > qtd) {
    if (m.get('comandaId')) throw erro('failed-precondition', `A mesa ${m.get('numero')} está ocupada: feche a comanda antes de reduzir.`);
    b.set(m.ref, { ativa: false }, { merge: true });
  }
  await b.commit();
  return { ok: true };
});

/** Abre a comanda (mesa, balcão ou entrega). */
export const abrirComanda = chamada('abrirComanda', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'restaurante.cadastrar');
  const lojaId = String(d.lojaId || ''); await lojaOk(c, lojaId);
  const tipo = String(d.tipo || 'MESA') as (typeof TIPOS)[number];
  if (!TIPOS.includes(tipo)) throw erro('invalid-argument', 'Tipo de comanda inválido.');
  const t = await c.tenantRef.get(), cfg = t.get('config') || {};
  const cliente = { nome: texto(d.clienteNome, 120), telefone: soDigitos(d.clienteTelefone), endereco: texto(d.endereco, 240), referencia: texto(d.referencia, 120) };
  if (tipo === 'DELIVERY' && (!cliente.nome || cliente.telefone.length < 10 || cliente.endereco.length < 8)) throw erro('invalid-argument', 'Na entrega informe nome, telefone com DDD e endereço.');
  const mesaNum = tipo === 'MESA' ? Math.floor(Number(d.mesa)) : null;
  const mesaRef = mesaNum ? col(c, 'mesas').doc(`${lojaId}_${mesaNum}`) : null;
  if (tipo === 'MESA' && !mesaRef) throw erro('invalid-argument', 'Escolha a mesa.');
  const ref = col(c, 'comandas').doc();
  return db.runTransaction(async (tx) => {
    const [ct, mesa] = await Promise.all([tx.get(c.tenantRef.collection('meta').doc('contadores')), mesaRef ? tx.get(mesaRef) : Promise.resolve(null)]);
    if (mesaRef && (!mesa?.exists || mesa.get('ativa') === false)) throw erro('not-found', 'Mesa não cadastrada.');
    if (mesa?.get('comandaId')) throw erro('failed-precondition', `A mesa ${mesaNum} já está ocupada.`);
    const n = (Number(ct.get('COM')) || 0) + 1, numero = codigo('COM', n, 6);
    tx.set(c.tenantRef.collection('meta').doc('contadores'), { COM: n }, { merge: true });
    tx.create(ref, {
      numero, lojaId, tipo, mesa: mesaNum, pessoas: Math.max(1, Math.min(50, Math.floor(Number(d.pessoas) || 1))), cliente: tipo === 'MESA' && !cliente.nome ? null : cliente,
      status: 'ABERTA', itens: [], total: 0, taxaServicoPct: tipo === 'MESA' ? Number(cfg.taxaServicoPct) || 0 : 0, taxaEntrega: tipo === 'DELIVERY' ? Number(cfg.taxaEntrega) || 0 : 0,
      statusEntrega: tipo === 'DELIVERY' ? 'RECEBIDO' : null, garcomUid: c.uid, garcomNome: c.nome, abertaEm: agora(), atualizadoEm: agora(),
    });
    if (mesaRef) tx.update(mesaRef, { comandaId: ref.id, comandaNumero: numero, abertaEm: agora() });
    return { id: ref.id, numero };
  });
});

/** Lança pedidos na comanda: preço do cardápio (o navegador não define preço); vão para a cozinha como PENDENTE. */
export const lancarPedido = chamada('lancarPedido', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'restaurante.cadastrar');
  const ref = col(c, 'comandas').doc(String(d.comandaId || ''));
  const entrada = Array.isArray(d.itens) ? d.itens.slice(0, 40) : [];
  if (!entrada.length) throw erro('invalid-argument', 'Escolha os itens do pedido.');
  const prods = await Promise.all(entrada.map((e: any) => col(c, 'acessorios').doc(String(e?.itemId || '')).get()));
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Comanda não encontrada.');
    exigirLoja(c, s.get('lojaId'));
    if (s.get('status') !== 'ABERTA') throw erro('failed-precondition', 'A comanda não está aberta.');
    const novos = entrada.map((e: any, n: number) => {
      const p = prods[n]; if (!p.exists || p.get('ativo') === false) throw erro('invalid-argument', 'Item do cardápio indisponível.');
      const qtd = qtdValida(e.qtd, p.get('unidade'), 500); if (!qtd) throw erro('invalid-argument', `Quantidade inválida em ${p.get('descricao')}.`);
      const precoUnit = Number(p.get('preco')) || 0;
      return { id: `${agora().toString(36)}${n}${Math.random().toString(36).slice(2, 6)}`, itemId: p.id, codigo: p.get('codigo'), descricao: p.get('descricao') || p.get('codigo'),
        unidade: p.get('unidade') || 'UN', qtd, precoUnit, total: r2(precoUnit * qtd), obs: texto(e.obs, 140) || null, setor: p.get('setorCozinha') || (p.get('semEstoque') ? 'Cozinha' : 'Bar'),
        status: p.get('semEstoque') === true ? 'PENDENTE' : 'ENTREGUE', em: agora(), por: c.nome };
    });
    const itens = [...(s.get('itens') || []), ...novos];
    if (itens.length > 200) throw erro('failed-precondition', 'Comanda com itens demais: feche e abra outra.');
    tx.update(ref, { itens, total: totalComanda(itens), atualizadoEm: agora() });
    if (novos.some((i: any) => i.status === 'PENDENTE')) notificar(tx, c.tid, 'LOJA', 'COZINHA', `Novo pedido ${s.get('mesa') ? 'da mesa ' + s.get('mesa') : s.get('numero')}.`, ref.id, s.get('lojaId'));
    return { ok: true, total: totalComanda(itens) };
  });
});

/** Cozinha: avança o preparo do item (PENDENTE, PREPARO, PRONTO, ENTREGUE). */
export const statusPedido = chamada('statusPedido', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'restaurante.cadastrar');
  const para = String(d.status || '') as (typeof STATUS_ITEM)[number];
  if (!STATUS_ITEM.includes(para)) throw erro('invalid-argument', 'Situação inválida.');
  const ref = col(c, 'comandas').doc(String(d.comandaId || '')), ids: string[] = Array.isArray(d.itens) ? d.itens.map(String) : [String(d.item || '')];
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Comanda não encontrada.');
    exigirLoja(c, s.get('lojaId'));
    const itens = (s.get('itens') || []).map((i: any) => (ids.includes(i.id) && i.status !== 'CANCELADO' ? { ...i, status: para, [`em${para}`]: agora() } : i));
    tx.update(ref, { itens, atualizadoEm: agora() });
    if (para === 'PRONTO' && s.get('garcomUid')) notificar(tx, c.tid, s.get('garcomUid'), 'COZINHA', `Pedido pronto: ${s.get('mesa') ? 'mesa ' + s.get('mesa') : s.get('numero')}.`, ref.id, s.get('lojaId'));
    return { ok: true };
  });
});

/** Entrega (delivery): RECEBIDO, PREPARO, SAIU, ENTREGUE. */
export const statusEntrega = chamada('statusEntrega', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'restaurante.cadastrar');
  const para = String(d.status || '');
  if (!['RECEBIDO', 'PREPARO', 'SAIU', 'ENTREGUE'].includes(para)) throw erro('invalid-argument', 'Situação inválida.');
  const ref = col(c, 'comandas').doc(String(d.comandaId || ''));
  const s = await ref.get(); if (!s.exists || s.get('tipo') !== 'DELIVERY') throw erro('not-found', 'Pedido de entrega não encontrado.');
  exigirLoja(c, s.get('lojaId'));
  await ref.update({ statusEntrega: para, entregador: texto(d.entregador, 60) || s.get('entregador') || null, [`entrega${para}Em`]: agora(), atualizadoEm: agora() });
  return { ok: true };
});

/** Cancela um item lançado (gerente ou administrador, com motivo). */
export const cancelarPedido = chamada('cancelarPedido', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'restaurante.cancelar');
  const motivo = texto(d.motivo, 200); if (motivo.length < 3) throw erro('invalid-argument', 'Informe o motivo do cancelamento.');
  const ref = col(c, 'comandas').doc(String(d.comandaId || ''));
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Comanda não encontrada.');
    exigirLoja(c, s.get('lojaId'));
    if (s.get('status') !== 'ABERTA') throw erro('failed-precondition', 'A comanda não está aberta.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const alvo = (s.get('itens') || []).find((i: any) => i.id === String(d.item)); if (!alvo) throw erro('not-found', 'Item não encontrado.');
    const itens = (s.get('itens') || []).map((i: any) => (i.id === alvo.id ? { ...i, status: 'CANCELADO', canceladoPor: c.nome, motivo } : i));
    tx.update(ref, { itens, total: totalComanda(itens), atualizadoEm: agora() });
    a.registrar({ operacao: 'Item da comanda cancelado', uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get('lojaId'), alvo: s.get('numero'), motivo, antes: { item: alvo.descricao, qtd: alvo.qtd, total: alvo.total } });
    a.fechar();
    return { ok: true };
  });
});

/** Transfere a comanda para outra mesa. */
export const trocarMesa = chamada('trocarMesa', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'restaurante.cadastrar');
  const ref = col(c, 'comandas').doc(String(d.comandaId || '')), nova = Math.floor(Number(d.mesa));
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists || s.get('tipo') !== 'MESA' || s.get('status') !== 'ABERTA') throw erro('failed-precondition', 'Comanda de mesa aberta não encontrada.');
    exigirLoja(c, s.get('lojaId'));
    const de = col(c, 'mesas').doc(`${s.get('lojaId')}_${s.get('mesa')}`), para = col(c, 'mesas').doc(`${s.get('lojaId')}_${nova}`);
    const m = await tx.get(para); if (!m.exists || m.get('ativa') === false) throw erro('not-found', 'Mesa não cadastrada.');
    if (m.get('comandaId')) throw erro('failed-precondition', `A mesa ${nova} está ocupada.`);
    tx.update(de, { comandaId: null, comandaNumero: null }); tx.update(para, { comandaId: ref.id, comandaNumero: s.get('numero'), abertaEm: s.get('abertaEm') });
    tx.update(ref, { mesa: nova, atualizadoEm: agora() });
    return { ok: true };
  });
});

/** Garante os itens de taxa (serviço e entrega) no cardápio, sem estoque e fora da pesquisa. */
async function itensDeTaxa(c: CtxEmpresa) {
  const base = { tipo: 'OUTRO', categoria: 'Taxas', semEstoque: true, unidade: 'UN', ativo: false, interno: true, preco: 0.01, atualizadoEm: agora() };
  await Promise.all([
    col(c, 'acessorios').doc(TAXA_SERVICO).set({ ...base, codigo: 'TAXA-SERVICO', descricao: 'Taxa de serviço' }, { merge: true }),
    col(c, 'acessorios').doc(TAXA_ENTREGA).set({ ...base, codigo: 'TAXA-ENTREGA', descricao: 'Taxa de entrega' }, { merge: true }),
  ]);
}

/** Fecha a conta: a comanda vira venda (aguardando pagamento) e vai para o DATACON CAIXA. Libera a mesa. */
export const fecharComanda = chamada('fecharComanda', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'restaurante.cadastrar');
  const ref = col(c, 'comandas').doc(String(d.comandaId || ''));
  const s = await ref.get(); if (!s.exists) throw erro('not-found', 'Comanda não encontrada.');
  exigirLoja(c, s.get('lojaId'));
  if (s.get('status') !== 'ABERTA') throw erro('failed-precondition', 'A comanda já foi fechada.');
  const validos = (s.get('itens') || []).filter((i: any) => i.status !== 'CANCELADO');
  if (!validos.length) throw erro('failed-precondition', 'A comanda não tem itens. Cancele em vez de fechar.');
  // junta o mesmo item lançado várias vezes (a venda não aceita item repetido)
  // o preço é o do momento do lançamento (mudança no cardápio não altera conta já aberta)
  const soma: Record<string, number> = {}, valor: Record<string, number> = {};
  for (const i of validos) { soma[i.itemId] = arred3((soma[i.itemId] || 0) + i.qtd); valor[i.itemId] = r2((valor[i.itemId] || 0) + i.total); }
  const precos: Record<string, number> = {};
  for (const id of Object.keys(soma)) precos[id] = r2(valor[id] / soma[id]);
  const consumo = r2(Object.keys(soma).reduce((t, id) => t + r2(precos[id] * soma[id]), 0));
  const servicoPct = d.semServico === true ? 0 : Number(s.get('taxaServicoPct')) || 0;
  const servico = r2(consumo * servicoPct / 100), entrega = r2(Number(s.get('taxaEntrega')) || 0);
  const itens: any[] = Object.entries(soma).map(([itemId, qtd]) => ({ itemTipo: 'ACESSORIO', itemId, qtd }));
  if (servico > 0 || entrega > 0) await itensDeTaxa(c);
  if (servico > 0) { itens.push({ itemTipo: 'ACESSORIO', itemId: TAXA_SERVICO, qtd: 1 }); precos[TAXA_SERVICO] = servico; }
  if (entrega > 0) { itens.push({ itemTipo: 'ACESSORIO', itemId: TAXA_ENTREGA, qtd: 1 }); precos[TAXA_ENTREGA] = entrega; }
  const totalConta = r2(consumo + servico + entrega);
  const pagamentos = Array.isArray(d.pagamentos) && d.pagamentos.length ? d.pagamentos : [{ forma: String(d.forma || 'DINHEIRO'), valor: totalConta, parcelas: Math.max(1, Math.floor(Number(d.parcelas) || 1)) }];
  const quem = s.get('tipo') === 'MESA' ? `Mesa ${s.get('mesa')}` : s.get('tipo') === 'DELIVERY' ? 'Entrega' : 'Balcão';
  const venda = await criarVendaInterna(c, { lojaId: s.get('lojaId'), itens, clienteId: d.clienteId || null, pagamentos, obs: `${quem} · ${s.get('numero')}${s.get('cliente')?.nome ? ' · ' + s.get('cliente').nome : ''}` },
    { comanda: { id: ref.id, numero: s.get('numero'), tipo: s.get('tipo'), mesa: s.get('mesa') || null, pessoas: s.get('pessoas') || 1 } }, { precos });
  await db.runTransaction(async (tx) => {
    const atual = await tx.get(ref);
    if (atual.get('status') !== 'ABERTA') throw erro('failed-precondition', 'A comanda já foi fechada.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: 'FECHADA', fechadaEm: agora(), fechadaPor: c.nome, vendaId: venda.id, protocolo: venda.protocolo, taxaServico: servico, total: r2(consumo + servico + entrega), atualizadoEm: agora() });
    if (s.get('tipo') === 'MESA') tx.update(col(c, 'mesas').doc(`${s.get('lojaId')}_${s.get('mesa')}`), { comandaId: null, comandaNumero: null, abertaEm: FieldValue.delete() });
    a.registrar({ operacao: 'Comanda fechada', uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get('lojaId'), alvo: s.get('numero'), protocolo: venda.protocolo, depois: { consumo, servico, entrega, total: venda.total } });
    a.fechar();
  });
  return { ...venda, consumo, servico, entrega };
});

/** Cancela a comanda inteira (sem itens, ou pelo gerente com motivo). */
export const cancelarComanda = chamada('cancelarComanda', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  const ref = col(c, 'comandas').doc(String(d.comandaId || ''));
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Comanda não encontrada.');
    exigirLoja(c, s.get('lojaId'));
    if (s.get('status') !== 'ABERTA') throw erro('failed-precondition', 'A comanda não está aberta.');
    const temItens = (s.get('itens') || []).some((i: any) => i.status !== 'CANCELADO');
    exigirPermissao(c, temItens ? 'restaurante.cancelar' : 'restaurante.cadastrar');
    const motivo = texto(d.motivo, 200); if (temItens && motivo.length < 3) throw erro('invalid-argument', 'Informe o motivo.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: 'CANCELADA', canceladaEm: agora(), canceladaPor: c.nome, motivo: motivo || null, atualizadoEm: agora() });
    if (s.get('tipo') === 'MESA') tx.update(col(c, 'mesas').doc(`${s.get('lojaId')}_${s.get('mesa')}`), { comandaId: null, comandaNumero: null });
    a.registrar({ operacao: 'Comanda cancelada', uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get('lojaId'), alvo: s.get('numero'), motivo: motivo || null, antes: { total: s.get('total') } });
    a.fechar();
    return { ok: true };
  });
});
