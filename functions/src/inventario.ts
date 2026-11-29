/**
 * Inventário (item 22): compara a quantidade registrada com a contada (leitura por QR Code ou código de barras),
 * aponta faltantes, excedentes, divergências, danificados e não localizados. Ajustes só com permissão e justificativa.
 */
import { db, erro, exigirEmpresa, exigirPermissao, exigirLoja, CtxEmpresa, agora } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { codigo, soDigitos, texto } from './lib/valida';
import { serialNormal } from './lib/estoque';
import { STATUS_FISICOS, divergencia, resumoInventario, disponivel } from './lib/analise';

const col = (c: CtxEmpresa, n: string) => c.tenantRef.collection(n);

async function inventarioAberto(c: CtxEmpresa, id: string) {
  const ref = col(c, 'inventarios').doc(id), s = await ref.get();
  if (!s.exists) throw erro('not-found', 'Inventário não encontrado.');
  exigirLoja(c, String(s.get('lojaId')));
  return { ref, s };
}

/** Resolve o que foi lido (código da etiqueta, IMEI, serial ou código de barras do fabricante). */
async function resolver(c: CtxEmpresa, termo: string): Promise<{ tipo: 'APARELHO' | 'ACESSORIO'; id: string } | null> {
  const t = termo.trim().toUpperCase(), m = t.match(/^(APA|CAP|PEL|ACE)-?(\d{1,6})$/);
  if (m) {
    const s = await col(c, m[1] === 'APA' ? 'aparelhos' : 'acessorios').where('codigo', '==', codigo(m[1], Number(m[2]))).limit(1).get();
    return s.empty ? null : { tipo: m[1] === 'APA' ? 'APARELHO' : 'ACESSORIO', id: s.docs[0].id };
  }
  const d = soDigitos(t);
  const chaves = [d.length === 15 && `imei_${d}`, `serial_${serialNormal(t)}`, d.length >= 8 && d.length <= 14 && `ean_${d}`].filter(Boolean) as string[];
  for (const s of await db.getAll(...chaves.map((k) => col(c, 'indices').doc(k)))) if (s.exists) return { tipo: s.get('tipo'), id: s.get('id') };
  return null;
}

export const abrirInventario = chamada('abrirInventario', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'inventario.cadastrar');
  const lojaId = String(d.lojaId || ''); exigirLoja(c, lojaId);
  const escopo = ['APARELHOS', 'ACESSORIOS', 'TUDO'].includes(d.escopo) ? d.escopo : 'TUDO';
  const tipoAcessorio = ['CAPA', 'PELICULA', 'OUTRO'].includes(d.tipoAcessorio) ? d.tipoAcessorio : null;
  const loja = await col(c, 'lojas').doc(lojaId).get();
  if (!loja.exists || loja.get('situacao') !== 'ATIVA') throw erro('invalid-argument', 'Loja inválida.');
  const ab = await col(c, 'inventarios').where('lojaId', '==', lojaId).where('status', '==', 'ABERTO').limit(1).get();
  if (!ab.empty) throw erro('failed-precondition', `Já existe inventário aberto nesta loja (${ab.docs[0].get('codigo')}). Finalize ou cancele antes.`);
  // Fotografia do que o sistema diz que está na loja.
  const esperados: Record<string, any>[] = [];
  if (escopo !== 'ACESSORIOS') {
    const ap = await col(c, 'aparelhos').where('lojaId', '==', lojaId).where('status', 'in', STATUS_FISICOS).get();
    ap.docs.forEach((x) => esperados.push({ itemTipo: 'APARELHO', itemId: x.id, codigo: x.get('codigo'), imei: x.get('imei'), descricao: `${x.get('marca')} ${x.get('modelo')} ${x.get('capacidade') || ''} ${x.get('cor') || ''}`.trim(), statusSistema: x.get('status'), esperado: 1 }));
  }
  if (escopo !== 'APARELHOS') {
    let q: FirebaseFirestore.Query = col(c, 'saldos').where('lojaId', '==', lojaId);
    if (tipoAcessorio) q = q.where('tipo', '==', tipoAcessorio);
    const sd = (await q.get()).docs.filter((x) => (Number(x.get('qtd')) || 0) > 0);
    const prods = sd.length ? await db.getAll(...sd.map((x) => col(c, 'acessorios').doc(String(x.get('acessorioId'))))) : [];
    sd.forEach((x, i) => esperados.push({ itemTipo: 'ACESSORIO', itemId: x.get('acessorioId'), codigo: x.get('codigo'), descricao: prods[i].get('descricao') || `${prods[i].get('tipoProduto') || ''} ${prods[i].get('modeloCompativel') || ''}`.trim(), tipoAcessorio: x.get('tipo'), esperado: Number(x.get('qtd')) || 0 }));
  }
  const ref = col(c, 'inventarios').doc();
  const cod = await db.runTransaction(async (tx) => {
    const ct = await tx.get(col(c, 'meta').doc('contadores')), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const n = (Number(ct.get('INV')) || 0) + 1, k = codigo('INV', n);
    tx.set(col(c, 'meta').doc('contadores'), { INV: n }, { merge: true });
    tx.create(ref, { codigo: k, lojaId, lojaNome: loja.get('nome'), escopo, tipoAcessorio, status: 'PREPARANDO', abertoPor: c.uid, abertoPorNome: c.nome, abertoEm: agora(), itensEsperados: esperados.length, unidadesEsperadas: esperados.reduce((s, x) => s + x.esperado, 0) });
    a.registrar({ operacao: 'Inventário aberto', uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: k, depois: { escopo, tipoAcessorio, itens: esperados.length } });
    a.fechar();
    return k;
  });
  for (let i = 0; i < esperados.length; i += 400) {
    const b = db.batch();
    esperados.slice(i, i + 400).forEach((x) => b.set(ref.collection('itens').doc(x.itemId), { ...x, contado: 0, danificado: false, naoEsperado: false, leituras: 0 }));
    await b.commit();
  }
  await ref.update({ status: 'ABERTO' });
  return { id: ref.id, codigo: cod, itens: esperados.length };
});

/** Uma leitura da contagem. Aparelho conta 1 (leitura repetida é avisada, não soma); acessório soma a quantidade. */
export const registrarContagem = chamada('registrarContagem', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'inventario.cadastrar');
  const { ref, s } = await inventarioAberto(c, String(d.inventarioId || ''));
  if (s.get('status') !== 'ABERTO') throw erro('failed-precondition', 'Este inventário não está aberto para contagem.');
  const termo = texto(d.termo, 60), qtd = Math.max(1, Math.min(10000, Math.floor(Number(d.qtd) || 1))), danificado = d.danificado === true;
  if (termo.length < 3) throw erro('invalid-argument', 'Leitura inválida.');
  const r = await resolver(c, termo);
  if (r && s.get('escopo') === 'APARELHOS' && r.tipo === 'ACESSORIO') throw erro('failed-precondition', 'Este inventário é só de aparelhos.');
  if (r && s.get('escopo') === 'ACESSORIOS' && r.tipo === 'APARELHO') throw erro('failed-precondition', 'Este inventário é só de acessórios.');
  return db.runTransaction(async (tx) => {
    if (!r) {
      const iRef = ref.collection('itens').doc('sem_' + termo.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40)), it = await tx.get(iRef);
      if (it.exists) return { resultado: 'REPETIDO', item: it.data() };
      const novo = { itemTipo: 'DESCONHECIDO', itemId: null, codigo: termo.toUpperCase(), descricao: 'Sem entrada registrada no sistema', esperado: 0, contado: 1, naoEsperado: true, semCadastro: true, danificado, leituras: 1, ultimaLeituraEm: agora(), por: c.nome };
      tx.set(iRef, novo);
      return { resultado: 'SEM_CADASTRO', item: novo };
    }
    const iRef = ref.collection('itens').doc(r.id), it = await tx.get(iRef);
    if (r.tipo === 'APARELHO') {
      if (it.exists && it.get('contado') >= 1) { tx.update(iRef, { leituras: (it.get('leituras') || 0) + 1 }); return { resultado: 'REPETIDO', item: it.data() }; }
      if (it.exists) { tx.update(iRef, { contado: 1, danificado, leituras: 1, ultimaLeituraEm: agora(), por: c.nome }); return { resultado: 'OK', item: { ...it.data(), contado: 1 } }; }
      const ap = await tx.get(col(c, 'aparelhos').doc(r.id));
      const novo = { itemTipo: 'APARELHO', itemId: r.id, codigo: ap.get('codigo'), imei: ap.get('imei'), descricao: `${ap.get('marca')} ${ap.get('modelo')}`, statusSistema: ap.get('status'), lojaSistemaId: ap.get('lojaId'), lojaSistemaNome: ap.get('lojaNome'), esperado: 0, contado: 1, naoEsperado: true, danificado, leituras: 1, ultimaLeituraEm: agora(), por: c.nome };
      tx.set(iRef, novo);
      return { resultado: 'NAO_ESPERADO', item: novo };
    }
    if (it.exists) { const n = (it.get('contado') || 0) + qtd; tx.update(iRef, { contado: n, leituras: (it.get('leituras') || 0) + 1, ultimaLeituraEm: agora(), por: c.nome }); return { resultado: 'OK', item: { ...it.data(), contado: n } }; }
    const ac = await tx.get(col(c, 'acessorios').doc(r.id));
    const novo = { itemTipo: 'ACESSORIO', itemId: r.id, codigo: ac.get('codigo'), descricao: ac.get('descricao') || `${ac.get('tipoProduto') || ''} ${ac.get('modeloCompativel') || ''}`.trim(), tipoAcessorio: ac.get('tipo'), esperado: 0, contado: qtd, naoEsperado: false, danificado: false, leituras: 1, ultimaLeituraEm: agora(), por: c.nome };
    tx.set(iRef, novo);
    return { resultado: 'OK', item: novo };
  });
});

/** Correção manual da contagem de um item (ex.: contou 12 películas de uma vez). */
export const definirContagem = chamada('definirContagem', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'inventario.cadastrar');
  const { ref, s } = await inventarioAberto(c, String(req.data?.inventarioId || ''));
  if (s.get('status') !== 'ABERTO') throw erro('failed-precondition', 'Este inventário não está aberto.');
  const iRef = ref.collection('itens').doc(String(req.data?.itemId || '')), it = await iRef.get();
  if (!it.exists) throw erro('not-found', 'Item não está neste inventário.');
  const n = Math.max(0, Math.floor(Number(req.data?.contado) || 0));
  if (it.get('itemTipo') === 'APARELHO' && n > 1) throw erro('invalid-argument', 'Aparelho conta 0 ou 1.');
  await iRef.update({ contado: n, danificado: req.data?.danificado === true, ultimaLeituraEm: agora(), por: c.nome, manual: true });
  return { ok: true };
});

export const finalizarInventario = chamada('finalizarInventario', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'inventario.cadastrar');
  const { ref, s } = await inventarioAberto(c, String(req.data?.inventarioId || ''));
  if (s.get('status') !== 'ABERTO') throw erro('failed-precondition', 'Este inventário não está aberto.');
  const itens = (await ref.collection('itens').get()).docs.map((x) => x.data() as any);
  const resumo = resumoInventario(itens);
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: 'FINALIZADO', resumo, finalizadoPor: c.uid, finalizadoPorNome: c.nome, finalizadoEm: agora() });
    const div = resumo.FALTANTE + resumo.EXCEDENTE + resumo.NAO_ESPERADO + resumo.DANIFICADO;
    if (div) notificar(tx, c.tid, 'ADMIN', 'DIVERGENCIA_ESTOQUE', `Inventário ${s.get('codigo')} (${s.get('lojaNome')}) finalizado com ${div} divergência(s): ${resumo.FALTANTE} faltante(s), ${resumo.EXCEDENTE} excedente(s), ${resumo.NAO_ESPERADO} não esperado(s), ${resumo.DANIFICADO} danificado(s).`, ref.id, s.get('lojaId'));
    a.registrar({ operacao: 'Inventário finalizado', uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get('lojaId'), alvo: s.get('codigo'), depois: resumo });
    a.fechar();
  });
  return { resumo };
});

export const cancelarInventario = chamada('cancelarInventario', async (req) => {
  const c = await exigirEmpresa(req), motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, 'inventario.cadastrar');
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo.');
  const { ref, s } = await inventarioAberto(c, String(req.data?.inventarioId || ''));
  if (!['ABERTO', 'PREPARANDO'].includes(s.get('status'))) throw erro('failed-precondition', 'Só inventário aberto pode ser cancelado.');
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: 'CANCELADO', motivoCancelamento: motivo, canceladoPor: c.uid, canceladoEm: agora() });
    a.registrar({ operacao: 'Inventário cancelado', uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get('lojaId'), alvo: s.get('codigo'), motivo });
    a.fechar();
  });
  return { ok: true };
});

/**
 * Ajuste autorizado a partir de um inventário finalizado (exige 'estoque.aprovar' e justificativa).
 * Aparelho faltante → PERDIDO ou EXTRAVIADO; contado como danificado → DANIFICADO; encontrado aqui mas registrado em outra
 * loja ou como perdido/extraviado → passa a constar nesta loja, disponível; acessório → saldo igual ao contado.
 */
export const ajustarPeloInventario = chamada('ajustarPeloInventario', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, justificativa = texto(d.justificativa, 300), acao = String(d.acao || '');
  exigirPermissao(c, 'estoque.aprovar');
  if (justificativa.length < 5) throw erro('invalid-argument', 'Informe a justificativa do ajuste.');
  const { ref, s } = await inventarioAberto(c, String(d.inventarioId || ''));
  if (s.get('status') !== 'FINALIZADO') throw erro('failed-precondition', 'Ajustes só depois de finalizar o inventário.');
  const lojaId = String(s.get('lojaId'));
  return db.runTransaction(async (tx) => {
    const iRef = ref.collection('itens').doc(String(d.itemId || '')), it = await tx.get(iRef);
    if (!it.exists) throw erro('not-found', 'Item não encontrado.');
    if (it.get('ajuste')) throw erro('failed-precondition', 'Este item já foi ajustado.');
    const i = it.data() as any, dv = divergencia(i);
    const base = { uid: c.uid, nome: c.nome, papel: c.papel, em: agora(), motivo: justificativa, inventarioId: ref.id, inventario: s.get('codigo') };
    const a0 = { operacao: '', loja: lojaId, alvo: i.codigo, motivo: justificativa, autorizacao: c.uid };
    if (i.itemTipo === 'APARELHO') {
      const apRef = col(c, 'aparelhos').doc(i.itemId), ap = await tx.get(apRef), st = ap.get('status');
      const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
      let para: string, novoLoja: Record<string, unknown> = {};
      if (dv === 'FALTANTE' && ['PERDIDO', 'EXTRAVIADO'].includes(acao)) { if (!['DISPONIVEL', 'DANIFICADO'].includes(st)) throw erro('failed-precondition', `O aparelho está ${st}: não pode ser baixado pelo inventário.`); para = acao; }
      else if (dv === 'DANIFICADO' && acao === 'DANIFICADO') { if (st !== 'DISPONIVEL') throw erro('failed-precondition', `O aparelho está ${st}.`); para = 'DANIFICADO'; }
      else if (dv === 'NAO_ESPERADO' && acao === 'TRAZER_PARA_LOJA') {
        if (['VENDIDO', 'DEVOLVIDO_FORNECEDOR', 'RESERVADO', 'EM_TRANSFERENCIA'].includes(st)) throw erro('failed-precondition', `O aparelho está ${st} no sistema: resolva pela venda ou transferência correspondente.`);
        para = i.danificado ? 'DANIFICADO' : 'DISPONIVEL';
        const lj = await col(c, 'lojas').doc(lojaId).get(); novoLoja = { lojaId, lojaNome: lj.get('nome') };
      } else throw erro('invalid-argument', 'Ajuste não se aplica a este item.');
      tx.update(apRef, { status: para, ultimaMovEm: agora(), ...novoLoja });
      tx.create(col(c, 'movimentacoes').doc(), { ...base, tipo: 'AJUSTE_INVENTARIO', itemTipo: 'APARELHO', itemId: i.itemId, codigo: i.codigo, imei: ap.get('imei'), descricao: i.descricao, lojaId, lojaAnteriorId: novoLoja.lojaId ? ap.get('lojaId') : null, qtd: para === 'DISPONIVEL' ? 1 : -1, statusAntes: st, statusDepois: para });
      tx.update(iRef, { ajuste: { acao, por: c.nome, em: agora(), justificativa } });
      a.registrar({ ...a0, operacao: `Ajuste de inventário: aparelho ${para.toLowerCase()}`, uid: c.uid, nome: c.nome, papel: c.papel, antes: { status: st, loja: ap.get('lojaId') }, depois: { status: para, loja: lojaId } });
      a.fechar();
      return { ok: true };
    }
    if (i.itemTipo === 'ACESSORIO' && acao === 'AJUSTAR_SALDO' && ['FALTANTE', 'EXCEDENTE'].includes(dv)) {
      const sRef = col(c, 'saldos').doc(`${lojaId}_${i.itemId}`), sd = await tx.get(sRef);
      const antes = sd.exists ? Number(sd.get('qtd')) || 0 : 0, reservado = sd.exists ? Number(sd.get('reservado')) || 0 : 0, depois = i.contado;
      if (depois < reservado) throw erro('failed-precondition', `${reservado} unidade(s) estão reservadas para transferência (disponível ${disponivel(antes, reservado)}).`);
      const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
      tx.set(sRef, { lojaId, acessorioId: i.itemId, codigo: i.codigo, tipo: i.tipoAcessorio, qtd: depois, atualizadoEm: agora() }, { merge: true });
      tx.create(col(c, 'movimentacoes').doc(), { ...base, tipo: 'AJUSTE_INVENTARIO', itemTipo: 'ACESSORIO', itemId: i.itemId, codigo: i.codigo, descricao: i.descricao, lojaId, qtd: depois - antes, saldoAntes: antes, saldoDepois: depois });
      tx.update(iRef, { ajuste: { acao, por: c.nome, em: agora(), justificativa } });
      a.registrar({ ...a0, operacao: 'Ajuste de inventário: saldo corrigido', uid: c.uid, nome: c.nome, papel: c.papel, antes: { saldo: antes }, depois: { saldo: depois } });
      a.fechar();
      return { ok: true };
    }
    throw erro('invalid-argument', i.semCadastro ? 'Item sem cadastro: registre a entrada pelo estoque (com documento de origem).' : 'Ajuste não se aplica a este item.');
  });
});

