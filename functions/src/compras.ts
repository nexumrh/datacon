/**
 * Compras e fornecedores (item 31): pedido com loja solicitante, aprovação interna, envio, recebimento com conferência
 * (pedido × nota fiscal × quantidade recebida), entrada automática no estoque e contas a pagar pela condição combinada.
 */
import { FieldValue } from 'firebase-admin/firestore';
import { db, erro, exigirEmpresa, exigirPermissao, exigirLoja, CtxEmpresa, agora } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { codigo, texto } from './lib/valida';
import { r2 } from './lib/vendas';
import { normalizarItensAparelho, prepararEntrada, fornecedorDe } from './estoque';

const col = (c: CtxEmpresa, n: string) => c.tenantRef.collection(n);
const ev = (c: CtxEmpresa, e: string, obs?: string | null) => ({ evento: e, em: agora(), uid: c.uid, por: c.nome, obs: obs || null });
const dataIso = (s: unknown) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], 15) : null; };

export const criarPedidoCompra = chamada('criarPedidoCompra', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'compras.cadastrar');
  const lojaId = String(d.lojaId || ''); exigirLoja(c, lojaId);
  const [loja, forn] = await Promise.all([col(c, 'lojas').doc(lojaId).get(), fornecedorDe(c, d.fornecedorId)]);
  if (!loja.exists || loja.get('situacao') !== 'ATIVA') throw erro('invalid-argument', 'Loja inválida.');
  if (!forn.fornecedorId) throw erro('invalid-argument', 'Escolha o fornecedor.');
  const linhas: any[] = [];
  for (const i of (Array.isArray(d.itens) ? d.itens : []).slice(0, 50)) {
    const qtd = Math.floor(Number(i?.qtd)), preco = r2(Number(i?.preco) || 0);
    if (!(qtd >= 1 && qtd <= 10000) || !(preco >= 0)) throw erro('invalid-argument', 'Quantidade ou preço inválido.');
    if (i?.tipo === 'ACESSORIO') {
      const ac = await col(c, 'acessorios').doc(String(i.acessorioId || '')).get();
      if (!ac.exists) throw erro('invalid-argument', 'Produto não encontrado.');
      linhas.push({ tipo: 'ACESSORIO', acessorioId: ac.id, codigo: ac.get('codigo'), descricao: ac.get('descricao') || `${ac.get('tipoProduto') || ''} ${ac.get('modeloCompativel') || ''}`.trim(), qtd, preco, recebido: 0 });
    } else {
      const marca = texto(i?.marca, 40), modelo = texto(i?.modelo, 80), precoVenda = r2(Number(i?.precoVenda) || 0);
      if (!marca || !modelo) throw erro('invalid-argument', 'Informe marca e modelo dos aparelhos.');
      linhas.push({ tipo: 'APARELHO', marca, modelo, capacidade: texto(i?.capacidade, 20), cor: texto(i?.cor, 40), descricao: `${marca} ${modelo} ${texto(i?.capacidade, 20)} ${texto(i?.cor, 40)}`.trim(), qtd, preco, precoVenda, recebido: 0 });
    }
  }
  if (!linhas.length) throw erro('invalid-argument', 'Informe os itens do pedido.');
  const cond = { parcelas: Math.max(1, Math.min(12, Math.floor(Number(d.condicaoPagamento?.parcelas) || 1))), primeiroVencimentoDias: Math.max(0, Math.min(180, Math.floor(Number(d.condicaoPagamento?.primeiroVencimentoDias) || 30))), intervaloDias: Math.max(1, Math.min(90, Math.floor(Number(d.condicaoPagamento?.intervaloDias) || 30))) };
  const total = r2(linhas.reduce((s, l) => s + l.qtd * l.preco, 0)), ref = col(c, 'pedidosCompra').doc();
  return db.runTransaction(async (tx) => {
    const ct = await tx.get(col(c, 'meta').doc('contadores')), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const n = (Number(ct.get('PC')) || 0) + 1, cod = codigo('PC', n, 6);
    tx.set(col(c, 'meta').doc('contadores'), { PC: n }, { merge: true });
    tx.create(ref, { codigo: cod, ...forn, lojaId, lojaNome: loja.get('nome'), linhas, total, condicaoPagamento: cond, previsaoEntrega: dataIso(d.previsaoEntrega), obs: texto(d.obs, 300), status: 'SOLICITADO', solicitadoPor: c.uid, solicitadoPorNome: c.nome, criadoEm: agora(), atualizadoEm: agora(), recebimentos: [], historico: [ev(c, 'Pedido solicitado')] });
    notificar(tx, c.tid, 'ADMIN', 'COMPRA', `Pedido de compra ${cod} (${forn.fornecedorNome}, R$ ${total.toFixed(2)}) aguardando aprovação.`, ref.id);
    a.registrar({ operacao: 'Pedido de compra solicitado', uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: cod, depois: { fornecedor: forn.fornecedorNome, total, linhas: linhas.map((l) => `${l.qtd}x ${l.descricao} a ${l.preco}`) } });
    a.fechar();
    return { id: ref.id, codigo: cod, total };
  });
});

async function mudar(req: any, perm: 'compras.aprovar' | 'compras.alterar', de: string[], para: (aprovar: boolean) => string, rotulo: (aprovar: boolean) => string, exigeMotivo: (aprovar: boolean) => boolean) {
  const c = await exigirEmpresa(req), aprovar = req.data?.aprovar !== false, motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, perm);
  if (exigeMotivo(aprovar) && motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo.');
  await db.runTransaction(async (tx) => {
    const ref = col(c, 'pedidosCompra').doc(String(req.data?.id || '')), p = await tx.get(ref);
    if (!p.exists) throw erro('not-found', 'Pedido não encontrado.');
    exigLojaOuTodas(c, p.get('lojaId'));
    if (!de.includes(p.get('status'))) throw erro('failed-precondition', `O pedido está ${p.get('status')}.`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: para(aprovar), atualizadoEm: agora(), ...(perm === 'compras.aprovar' ? { aprovadoPor: c.nome, aprovadoUid: c.uid } : {}), historico: FieldValue.arrayUnion(ev(c, rotulo(aprovar), motivo)) });
    notificar(tx, c.tid, p.get('solicitadoPor'), 'COMPRA', `Pedido ${p.get('codigo')}: ${rotulo(aprovar).toLowerCase()}${motivo ? ' (' + motivo + ')' : ''}.`, ref.id);
    a.registrar({ operacao: `Pedido de compra: ${rotulo(aprovar).toLowerCase()}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: p.get('lojaId'), alvo: p.get('codigo'), motivo: motivo || null, autorizacao: perm === 'compras.aprovar' ? c.uid : null });
    a.fechar();
  });
  return { ok: true };
}
function exigLojaOuTodas(c: CtxEmpresa, lojaId: string) { exigirLoja(c, lojaId); }

export const aprovarPedidoCompra = chamada('aprovarPedidoCompra', (req) => mudar(req, 'compras.aprovar', ['SOLICITADO'], (a) => (a ? 'APROVADO' : 'REPROVADO'), (a) => (a ? 'Pedido aprovado' : 'Pedido reprovado'), (a) => !a));
export const enviarPedidoCompra = chamada('enviarPedidoCompra', (req) => mudar(req, 'compras.alterar', ['APROVADO'], () => 'ENVIADO', () => 'Pedido enviado ao fornecedor', () => false));
export const cancelarPedidoCompra = chamada('cancelarPedidoCompra', (req) => mudar({ ...req, data: { ...req.data, aprovar: true } }, 'compras.aprovar', ['SOLICITADO', 'APROVADO', 'ENVIADO'], () => 'CANCELADO', () => 'Pedido cancelado', () => true));

/** Recebimento com conferência: entrada no estoque, comparação com a nota e contas a pagar. */
export const receberPedidoCompra = chamada('receberPedidoCompra', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'compras.receber');
  const nf = { numero: texto(d.notaFiscal?.numero, 30), serie: texto(d.notaFiscal?.serie, 5), valorTotal: r2(Number(d.notaFiscal?.valorTotal) || 0), data: dataIso(d.notaFiscal?.data) || agora() };
  if (!nf.numero || !(nf.valorTotal > 0)) throw erro('invalid-argument', 'Informe o número e o valor total da nota fiscal do fornecedor.');
  const pRef = col(c, 'pedidosCompra').doc(String(d.id || '')), p0 = await pRef.get();
  if (!p0.exists) throw erro('not-found', 'Pedido não encontrado.');
  exigirLoja(c, p0.get('lojaId'));
  const linhas: any[] = p0.get('linhas'), recebidas: { indice: number; qtd: number; itens?: any[] }[] = [];
  for (const r of Array.isArray(d.linhas) ? d.linhas : []) {
    const i = Number(r?.indice), l = linhas[i], qtd = Math.floor(Number(r?.qtd) || 0);
    if (!l || qtd <= 0) continue;
    if (qtd > l.qtd - l.recebido) throw erro('invalid-argument', `${l.descricao}: recebendo ${qtd}, pendente ${l.qtd - l.recebido}.`);
    if (l.tipo === 'APARELHO') {
      const itens = normalizarItensAparelho(r.imeis);
      if (itens.length !== qtd) throw erro('invalid-argument', `${l.descricao}: informe ${qtd} IMEI(s).`);
      if (!(l.precoVenda > 0) && !(Number(r.precoVenda) > 0)) throw erro('invalid-argument', `${l.descricao}: informe o preço de venda.`);
      recebidas.push({ indice: i, qtd, itens: itens.map((x) => ({ ...x })), ...(Number(r.precoVenda) > 0 ? { precoVenda: r2(Number(r.precoVenda)) } : {}) } as any);
    } else recebidas.push({ indice: i, qtd });
  }
  if (!recebidas.length) throw erro('invalid-argument', 'Informe o que chegou.');
  return db.runTransaction(async (tx) => {
    const p = await tx.get(pRef);
    if (!['APROVADO', 'ENVIADO', 'RECEBIDO_PARCIAL'].includes(p.get('status'))) throw erro('failed-precondition', 'O pedido precisa estar aprovado para ser recebido.');
    const ls: any[] = p.get('linhas').map((x: any) => ({ ...x }));
    for (const r of recebidas) if (r.qtd > ls[r.indice].qtd - ls[r.indice].recebido) throw erro('failed-precondition', 'Este recebimento já foi registrado por outra pessoa.');
    const lojaNome = p.get('lojaNome'), forn = { fornecedorId: p.get('fornecedorId'), fornecedorNome: p.get('fornecedorNome') };
    const lotes = recebidas.filter((r) => ls[r.indice].tipo === 'APARELHO').map((r: any) => { const l = ls[r.indice]; return { lojaId: p.get('lojaId'), lojaNome, base: { marca: l.marca, modelo: l.modelo, cor: l.cor, capacidade: l.capacidade }, preco: r.precoVenda || l.precoVenda, custo: l.preco, forn, documento: `NF ${nf.numero}`, tipo: 'COMPRA', itens: r.itens, pedido: p.get('codigo') }; });
    const escrever = lotes.length ? await prepararEntrada(tx, c, lotes) : () => [];
    const acs = recebidas.filter((r) => ls[r.indice].tipo === 'ACESSORIO');
    const sds = acs.length ? await tx.getAll(...acs.map((r) => col(c, 'saldos').doc(`${p.get('lojaId')}_${ls[r.indice].acessorioId}`))) : [];
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const criados = escrever();
    acs.forEach((r, n) => {
      const l = ls[r.indice], s = sds[n], antes = s.exists ? Number(s.get('qtd')) || 0 : 0;
      tx.set(s.ref, { lojaId: p.get('lojaId'), acessorioId: l.acessorioId, codigo: l.codigo, qtd: antes + r.qtd, atualizadoEm: agora() }, { merge: true });
      tx.set(col(c, 'custos').doc(l.acessorioId), { itemTipo: 'ACESSORIO', codigo: l.codigo, custo: l.preco, em: agora() }, { merge: true });
      tx.create(col(c, 'movimentacoes').doc(), { tipo: 'COMPRA', itemTipo: 'ACESSORIO', itemId: l.acessorioId, codigo: l.codigo, descricao: l.descricao, lojaId: p.get('lojaId'), qtd: r.qtd, saldoAntes: antes, saldoDepois: antes + r.qtd, documento: `NF ${nf.numero}`, protocolo: p.get('codigo'), fornecedorNome: forn.fornecedorNome, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
    });
    recebidas.forEach((r) => { ls[r.indice].recebido += r.qtd; });
    const valorRecebido = r2(recebidas.reduce((s, r) => s + r.qtd * ls[r.indice].preco, 0));
    const divergencias: string[] = [];
    if (Math.abs(valorRecebido - nf.valorTotal) > 0.01) divergencias.push(`Nota fiscal de R$ ${nf.valorTotal.toFixed(2)} e itens recebidos a preço do pedido somam R$ ${valorRecebido.toFixed(2)}`);
    const completo = ls.every((l) => l.recebido >= l.qtd);
    if (!completo) divergencias.push(`Faltam: ${ls.filter((l) => l.recebido < l.qtd).map((l) => `${l.qtd - l.recebido}x ${l.descricao}`).join(', ')}`);
    // contas a pagar pela condição combinada, com base no valor da nota
    const cp = p.get('condicaoPagamento'), vp = r2(nf.valorTotal / cp.parcelas);
    for (let i = 0; i < cp.parcelas; i++) tx.create(col(c, 'titulos').doc(), { tipo: 'PAGAR', origem: 'COMPRA', descricao: `${forn.fornecedorNome} · NF ${nf.numero} (${p.get('codigo')})${cp.parcelas > 1 ? ` ${i + 1}/${cp.parcelas}` : ''}`, categoria: 'Fornecedores', natureza: 'VARIAVEL', lojaId: p.get('lojaId'), fornecedorId: forn.fornecedorId, documento: `NF ${nf.numero}`, valor: i === cp.parcelas - 1 ? r2(nf.valorTotal - vp * (cp.parcelas - 1)) : vp, vencimento: nf.data + (cp.primeiroVencimentoDias + i * cp.intervaloDias) * 864e5, competencia: nf.data, parcela: cp.parcelas > 1 ? i + 1 : null, parcelas: cp.parcelas > 1 ? cp.parcelas : null, pedidoCompraId: pRef.id, status: 'ABERTO', criadoEm: agora(), criadoPor: c.uid });
    const rec = { em: agora(), por: c.nome, uid: c.uid, notaFiscal: nf, itens: recebidas.map((r) => ({ indice: r.indice, qtd: r.qtd })), aparelhos: criados.flat().map((x: any) => `${x.codigo} ${x.imei}`), valorRecebido, divergencias, obs: texto(d.obs, 300) };
    tx.update(pRef, { linhas: ls, status: completo ? 'RECEBIDO' : 'RECEBIDO_PARCIAL', recebimentos: FieldValue.arrayUnion(rec), atualizadoEm: agora(), historico: FieldValue.arrayUnion(ev(c, completo ? 'Pedido recebido' : 'Recebimento parcial', divergencias.join(' · ') || null)) });
    if (divergencias.length) notificar(tx, c.tid, 'ADMIN', 'COMPRA', `Recebimento do pedido ${p.get('codigo')} com divergência: ${divergencias.join('; ')}.`, pRef.id);
    a.registrar({ operacao: completo ? 'Pedido de compra recebido' : 'Pedido de compra recebido em parte', uid: c.uid, nome: c.nome, papel: c.papel, loja: p.get('lojaId'), alvo: p.get('codigo'), depois: { notaFiscal: nf, valorRecebido, aparelhos: rec.aparelhos, divergencias } });
    a.fechar();
    return { status: completo ? 'RECEBIDO' : 'RECEBIDO_PARCIAL', divergencias, aparelhos: rec.aparelhos };
  });
});
