/**
 * PARTE 4 — Estoque e rastreabilidade (itens 14 a 21). Toda alteração de estoque passa por aqui: valida permissão e loja,
 * impede duplicidade de códigos, IMEIs e seriais, gera a movimentação (histórico) e o registro de auditoria na mesma
 * transação. Nenhum aparelho sai do estoque sem movimentação registrada.
 */
import { db, erro, exigirEmpresa, exigirPermissao, exigirLoja, CtxEmpresa, agora } from './contexto';
import { chamada, notificar } from './comum';
import { disponivel } from './lib/analise';
import { prepararAuditoria } from './lib/auditoria';
import { pode } from './lib/perms';
import { cnpjValido, soDigitos, texto, codigo, UFS, emailValido } from './lib/valida';
import { unidadeDe, fracionada, qtdValida, arred3 } from './lib/ramos';
import { imeiValido, serialNormal, TIPOS_ACESSORIO, TipoAcessorio, PREFIXO_APARELHO, MOV_APARELHO, MOV_ACESSORIO, novoSaldo, termosBusca } from './lib/estoque';

const MAX_LOTE = 50;
const dinheiro = (v: unknown) => Math.round(Number(v) * 100) / 100;
const col = (c: CtxEmpresa, nome: string) => c.tenantRef.collection(nome);
const idx = (c: CtxEmpresa, chave: string) => c.tenantRef.collection('indices').doc(chave);
const contadores = (c: CtxEmpresa) => c.tenantRef.collection('meta').doc('contadores');

async function lojaAtiva(c: CtxEmpresa, lojaId: string) {
  exigirLoja(c, lojaId);
  const l = await col(c, 'lojas').doc(lojaId).get();
  if (!l.exists || l.get('situacao') !== 'ATIVA') throw erro('invalid-argument', 'Loja inexistente ou inativa.');
  return l;
}
/** Lote e validade informados na entrada (farmácia, alimentos, cosméticos). */
function loteDe(d: any, exigir = true) {
  const lote = texto(d.lote, 40).toUpperCase(), validade = String(d.validade || '').slice(0, 10);
  if (!lote && !exigir) return null;
  if (!lote) throw erro('invalid-argument', 'Informe o número do lote.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validade)) throw erro('invalid-argument', 'Informe a validade do lote.');
  return { lote, validade };
}
/** Baixa por lote: primeiro o que vence antes (PVPS). */
export function consumirLotes(tx: FirebaseFirestore.Transaction, lotes: FirebaseFirestore.QueryDocumentSnapshot[], qtd: number) {
  let falta = qtd;
  for (const l of [...lotes].sort((a, b) => String(a.get('validade')).localeCompare(String(b.get('validade'))))) {
    if (falta <= 0) break;
    const tem = Number(l.get('qtd')) || 0, usa = Math.min(tem, falta);
    tx.update(l.ref, { qtd: arred3(tem - usa), atualizadoEm: agora() }); falta = arred3(falta - usa);
  }
}
function mov(tx: FirebaseFirestore.Transaction, c: CtxEmpresa, d: Record<string, unknown>) {
  const ref = col(c, 'movimentacoes').doc();
  tx.create(ref, { ...d, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
  return ref.id;
}

// ---------------- Fornecedores (base usada pelo estoque; a central completa vem na administração empresarial) ----------------
export const salvarFornecedor = chamada('salvarFornecedor', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, novo = !d.id;
  exigirPermissao(c, novo ? 'fornecedores.cadastrar' : 'fornecedores.alterar');
  const f = {
    nome: texto(d.nome, 120), razaoSocial: texto(d.razaoSocial, 150), cnpj: soDigitos(d.cnpj) || null, contato: texto(d.contato, 120),
    telefone: soDigitos(d.telefone), email: String(d.email || '').trim().toLowerCase(), cidade: texto(d.cidade, 80), uf: texto(d.uf, 2).toUpperCase(),
    observacoes: texto(d.observacoes, 500), ativo: d.ativo !== false, atualizadoEm: agora(),
    condicoes: texto(d.condicoes, 300), prazoEntregaDias: Math.max(0, Math.min(180, Math.floor(Number(d.prazoEntregaDias) || 0))), prazoPagamentoDias: Math.max(0, Math.min(365, Math.floor(Number(d.prazoPagamentoDias) || 0))),
    produtos: (Array.isArray(d.produtos) ? d.produtos : []).slice(0, 200).map((x: any) => ({ descricao: texto(x?.descricao, 120), codigo: texto(x?.codigo, 40), preco: dinheiro(x?.preco) || 0 })).filter((x: any) => x.descricao),
  };
  if (f.nome.length < 2) throw erro('invalid-argument', 'Informe o nome do fornecedor.');
  if (f.cnpj && !cnpjValido(f.cnpj)) throw erro('invalid-argument', 'CNPJ inválido.');
  if (f.email && !emailValido(f.email)) throw erro('invalid-argument', 'E-mail inválido.');
  if (f.uf && !UFS.includes(f.uf)) throw erro('invalid-argument', 'UF inválida.');
  const ref = novo ? col(c, 'fornecedores').doc() : col(c, 'fornecedores').doc(String(d.id));
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(ref), ix = f.cnpj ? await tx.get(idx(c, 'forn_' + f.cnpj)) : null;
    if (!novo && !ant.exists) throw erro('not-found', 'Fornecedor não encontrado.');
    if (ix?.exists && ix.get('id') !== ref.id) throw erro('already-exists', 'Já existe fornecedor com este CNPJ.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (!novo && ant.get('cnpj') && ant.get('cnpj') !== f.cnpj) tx.delete(idx(c, 'forn_' + ant.get('cnpj')));
    if (f.cnpj) tx.set(idx(c, 'forn_' + f.cnpj), { tipo: 'FORNECEDOR', id: ref.id });
    tx.set(ref, novo ? { ...f, criadoEm: agora() } : f, { merge: true });
    a.registrar({ operacao: novo ? 'Fornecedor cadastrado' : 'Fornecedor alterado', uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, antes: ant.data() || null, depois: f });
    a.fechar();
  });
  return { id: ref.id };
});

export async function fornecedorDe(c: CtxEmpresa, id: unknown) {
  if (!id) return { fornecedorId: null, fornecedorNome: '' };
  const f = await col(c, 'fornecedores').doc(String(id)).get();
  if (!f.exists) throw erro('invalid-argument', 'Fornecedor não encontrado.');
  return { fornecedorId: f.id, fornecedorNome: String(f.get('nome')) };
}

// ---------------- Aparelhos (item 14 e 20): cada unidade é um registro com IMEI, serial e código APA ----------------
export const entradaAparelhos = chamada('entradaAparelhos', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'estoque.cadastrar');
  const lojaId = String(d.lojaId || ''), loja = await lojaAtiva(c, lojaId);
  const base = { marca: texto(d.marca, 40), modelo: texto(d.modelo, 80), cor: texto(d.cor, 40), capacidade: texto(d.capacidade, 20) };
  if (!base.marca || !base.modelo) throw erro('invalid-argument', 'Informe a marca e o modelo.');
  const preco = dinheiro(d.preco), custo = dinheiro(d.custo);
  if (!(preco > 0)) throw erro('invalid-argument', 'Informe o preço de venda.');
  if (!(custo >= 0) || Number.isNaN(custo)) throw erro('invalid-argument', 'Custo inválido.');
  const tipo = d.tipo === 'ENTRADA' ? 'ENTRADA' : 'COMPRA', documento = texto(d.documento, 60);
  if (tipo === 'COMPRA' && !documento) throw erro('invalid-argument', 'Na entrada por compra, informe o documento (número da nota fiscal).');
  const forn = await fornecedorDe(c, d.fornecedorId);
  const itens = normalizarItensAparelho(d.itens);
  return db.runTransaction(async (tx) => {
    const escrever = await prepararEntrada(tx, c, [{ lojaId, lojaNome: loja.get('nome'), base, preco, custo, forn, documento: documento || null, tipo, itens }]);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const [criados] = escrever();
    a.registrar({ operacao: `Entrada de ${criados.length} aparelho(s)`, uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, motivo: tipo === 'COMPRA' ? `Compra, documento ${documento}` : 'Entrada', depois: { ...base, preco, custo, fornecedor: forn.fornecedorNome, itens: criados.map((x) => `${x.codigo} ${x.imei}`) } });
    a.fechar();
    return { criados };
  });
});

/** Confere IMEIs (dígito verificador) e seriais, sem repetição na lista. */
export function normalizarItensAparelho(entrada: unknown) {
  const itens = (Array.isArray(entrada) ? entrada : []).map((i: any) => ({ imei: soDigitos(i?.imei), imei2: soDigitos(i?.imei2) || null, serial: serialNormal(i?.serial) || null }));
  if (!itens.length) throw erro('invalid-argument', 'Informe ao menos um aparelho (IMEI).');
  if (itens.length > MAX_LOTE) throw erro('invalid-argument', `No máximo ${MAX_LOTE} aparelhos por entrada.`);
  const vistos = new Set<string>();
  for (const [n, i] of itens.entries()) {
    if (!imeiValido(i.imei)) throw erro('invalid-argument', `Aparelho ${n + 1}: IMEI ${i.imei || '(vazio)'} inválido.`);
    if (i.imei2 && !imeiValido(i.imei2)) throw erro('invalid-argument', `Aparelho ${n + 1}: IMEI 2 inválido.`);
    for (const k of [`imei_${i.imei}`, i.imei2 && `imei_${i.imei2}`, i.serial && `serial_${i.serial}`].filter(Boolean) as string[]) {
      if (vistos.has(k)) throw erro('invalid-argument', `IMEI ou serial repetido na lista (aparelho ${n + 1}).`);
      vistos.add(k);
    }
  }
  return itens;
}

export interface LoteEntrada {
  lojaId: string; lojaNome: string; base: { marca: string; modelo: string; cor: string; capacidade: string }; preco: number; custo: number;
  forn: { fornecedorId: string | null; fornecedorNome: string }; documento: string | null; tipo: string; itens: ReturnType<typeof normalizarItensAparelho>; pedido?: string | null;
}
/**
 * Entrada de aparelhos dentro de uma transação (usada pela entrada avulsa e pelo recebimento de pedidos de compra).
 * Faz as leituras (índices de IMEI/serial e contador) e devolve a função que grava, para respeitar "ler antes de gravar".
 */
export async function prepararEntrada(tx: FirebaseFirestore.Transaction, c: CtxEmpresa, lotes: LoteEntrada[]) {
  const chaves = new Set<string>();
  for (const l of lotes) for (const i of l.itens) [`imei_${i.imei}`, i.imei2 && `imei_${i.imei2}`, i.serial && `serial_${i.serial}`].filter(Boolean).forEach((k) => { if (chaves.has(k as string)) throw erro('invalid-argument', `IMEI ou serial repetido: ${String(k).split('_')[1]}.`); chaves.add(k as string); });
  const ixs = chaves.size ? await tx.getAll(...[...chaves].map((k) => idx(c, k))) : [];
  const dup = ixs.find((s) => s.exists);
  if (dup) throw erro('already-exists', `${dup.id.startsWith('imei_') ? 'IMEI' : 'Serial'} ${dup.id.split('_')[1]} já está cadastrado (${dup.get('codigo')}).`);
  const ct = await tx.get(contadores(c));
  return () => {
    let n = Number(ct.get(PREFIXO_APARELHO)) || 0;
    const saida = lotes.map((l) => l.itens.map((i) => {
      const ref = col(c, 'aparelhos').doc(), cod = codigo(PREFIXO_APARELHO, ++n);
      tx.create(ref, {
        codigo: cod, ...i, ...l.base, ...l.forn, documentoEntrada: l.documento, pedidoCompra: l.pedido || null, preco: l.preco, lojaId: l.lojaId, lojaNome: l.lojaNome, status: 'DISPONIVEL',
        entradaEm: agora(), ultimaMovEm: agora(), criadoPor: c.uid, busca: termosBusca(cod, l.base.marca, l.base.modelo, l.base.cor, l.base.capacidade, i.imei, i.imei2, i.serial),
      });
      tx.create(col(c, 'custos').doc(ref.id), { itemTipo: 'APARELHO', codigo: cod, custo: l.custo, em: agora() });
      tx.create(idx(c, `imei_${i.imei}`), { tipo: 'APARELHO', id: ref.id, codigo: cod });
      if (i.imei2) tx.create(idx(c, `imei_${i.imei2}`), { tipo: 'APARELHO', id: ref.id, codigo: cod });
      if (i.serial) tx.create(idx(c, `serial_${i.serial}`), { tipo: 'APARELHO', id: ref.id, codigo: cod });
      mov(tx, c, { tipo: l.tipo, itemTipo: 'APARELHO', itemId: ref.id, codigo: cod, imei: i.imei, descricao: `${l.base.marca} ${l.base.modelo}`, lojaId: l.lojaId, qtd: 1, statusAntes: null, statusDepois: 'DISPONIVEL', documento: l.documento, fornecedorNome: l.forn.fornecedorNome, protocolo: l.pedido || null, motivo: null });
      return { id: ref.id, codigo: cod, imei: i.imei };
    }));
    tx.set(contadores(c), { [PREFIXO_APARELHO]: n }, { merge: true });
    return saida;
  };
}

export const movimentarAparelho = chamada('movimentarAparelho', async (req) => {
  const c = await exigirEmpresa(req), id = String(req.data?.id || ''), tipo = String(req.data?.tipo || ''), motivo = texto(req.data?.motivo, 300);
  const m = MOV_APARELHO[tipo];
  if (!m) throw erro('invalid-argument', 'Movimentação inválida.');
  exigirPermissao(c, m.aprovar ? 'estoque.aprovar' : 'estoque.alterar');
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe a justificativa.');
  await db.runTransaction(async (tx) => {
    const ref = col(c, 'aparelhos').doc(id), ap = await tx.get(ref);
    if (!ap.exists) throw erro('not-found', 'Aparelho não encontrado.');
    exigirLoja(c, String(ap.get('lojaId')));
    if (!m.de.includes(ap.get('status'))) throw erro('failed-precondition', `Não é possível "${m.rotulo.toLowerCase()}" com o aparelho na situação ${ap.get('status')}.`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: m.para, ultimaMovEm: agora() });
    mov(tx, c, { tipo, itemTipo: 'APARELHO', itemId: id, codigo: ap.get('codigo'), imei: ap.get('imei'), descricao: `${ap.get('marca')} ${ap.get('modelo')}`, lojaId: ap.get('lojaId'), qtd: m.para === 'DISPONIVEL' ? 1 : -1, statusAntes: ap.get('status'), statusDepois: m.para, motivo });
    a.registrar({ operacao: `Aparelho: ${m.rotulo.toLowerCase()}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: ap.get('lojaId'), alvo: ap.get('codigo'), motivo, antes: { status: ap.get('status') }, depois: { status: m.para }, autorizacao: m.aprovar ? c.uid : null });
    a.fechar();
  });
  return { ok: true };
});

/** Correção de cadastro. Troca de IMEI ou serial exige aprovação (ajuste autorizado); custo exige permissão de custos. */
export const alterarAparelho = chamada('alterarAparelho', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, id = String(d.id || ''), motivo = texto(d.motivo, 300);
  exigirPermissao(c, 'estoque.alterar');
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo da alteração.');
  await db.runTransaction(async (tx) => {
    const ref = col(c, 'aparelhos').doc(id), ap = await tx.get(ref);
    if (!ap.exists) throw erro('not-found', 'Aparelho não encontrado.');
    exigirLoja(c, String(ap.get('lojaId')));
    if (['VENDIDO', 'DEVOLVIDO_FORNECEDOR'].includes(ap.get('status'))) throw erro('failed-precondition', 'Aparelho vendido ou devolvido não pode ter o cadastro alterado.');
    const novo: Record<string, any> = {};
    for (const k of ['marca', 'modelo', 'cor', 'capacidade']) if (d[k] !== undefined && texto(d[k], 80) !== ap.get(k)) novo[k] = texto(d[k], 80);
    if (d.preco !== undefined && dinheiro(d.preco) !== ap.get('preco')) { if (!(dinheiro(d.preco) > 0)) throw erro('invalid-argument', 'Preço inválido.'); novo.preco = dinheiro(d.preco); }
    const trocas: [string, string | null, string | null][] = [];
    if (d.imei !== undefined && soDigitos(d.imei) !== ap.get('imei')) { if (!imeiValido(d.imei)) throw erro('invalid-argument', 'IMEI inválido.'); trocas.push(['imei', ap.get('imei'), soDigitos(d.imei)]); }
    if (d.imei2 !== undefined && (soDigitos(d.imei2) || null) !== (ap.get('imei2') || null)) { if (d.imei2 && !imeiValido(d.imei2)) throw erro('invalid-argument', 'IMEI 2 inválido.'); trocas.push(['imei2', ap.get('imei2') || null, soDigitos(d.imei2) || null]); }
    if (d.serial !== undefined && (serialNormal(d.serial) || null) !== (ap.get('serial') || null)) trocas.push(['serial', ap.get('serial') || null, serialNormal(d.serial) || null]);
    if (trocas.length && !pode(c.papel, 'estoque.aprovar', c.overrides)) throw erro('permission-denied', 'Trocar IMEI ou serial é um ajuste que exige autorização do administrador.');
    const custoNovo = d.custo !== undefined ? dinheiro(d.custo) : null;
    if (custoNovo !== null && !pode(c.papel, 'custos.alterar', c.overrides)) throw erro('permission-denied', 'Seu perfil não altera custos.');
    const ixNovos = trocas.filter(([, , v]) => v).map(([k, , v]) => idx(c, `${k === 'serial' ? 'serial' : 'imei'}_${v}`));
    const ixSnaps = ixNovos.length ? await tx.getAll(...ixNovos) : [];
    const dup = ixSnaps.find((s) => s.exists && s.get('id') !== id);
    if (dup) throw erro('already-exists', `${dup.id.split('_')[1]} já está cadastrado em ${dup.get('codigo')}.`);
    const custoAnt = custoNovo !== null ? await tx.get(col(c, 'custos').doc(id)) : null;
    if (!Object.keys(novo).length && !trocas.length && (custoNovo === null || custoAnt?.get('custo') === custoNovo)) throw erro('failed-precondition', 'Nada foi alterado.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    for (const [k, antigo, v] of trocas) {
      if (antigo) tx.delete(idx(c, `${k === 'serial' ? 'serial' : 'imei'}_${antigo}`));
      if (v) tx.set(idx(c, `${k === 'serial' ? 'serial' : 'imei'}_${v}`), { tipo: 'APARELHO', id, codigo: ap.get('codigo') });
      novo[k] = v;
    }
    const final = { ...ap.data(), ...novo };
    if (Object.keys(novo).length) tx.update(ref, { ...novo, busca: termosBusca(final.codigo, final.marca, final.modelo, final.cor, final.capacidade, final.imei, final.imei2, final.serial) });
    if (custoNovo !== null) tx.set(col(c, 'custos').doc(id), { itemTipo: 'APARELHO', codigo: ap.get('codigo'), custo: custoNovo, em: agora() }, { merge: true });
    mov(tx, c, { tipo: 'CORRECAO_CADASTRO', itemTipo: 'APARELHO', itemId: id, codigo: ap.get('codigo'), imei: final.imei, descricao: `${final.marca} ${final.modelo}`, lojaId: ap.get('lojaId'), qtd: 0, statusAntes: ap.get('status'), statusDepois: ap.get('status'), motivo, campos: [...Object.keys(novo), ...(custoNovo !== null ? ['custo'] : [])] });
    const antes: Record<string, unknown> = Object.fromEntries(Object.keys(novo).map((k) => [k, ap.get(k) ?? null]));
    if (custoNovo !== null) antes.custo = custoAnt?.get('custo') ?? null;
    a.registrar({ operacao: 'Cadastro de aparelho corrigido', uid: c.uid, nome: c.nome, papel: c.papel, loja: ap.get('lojaId'), alvo: ap.get('codigo'), motivo, antes, depois: { ...novo, ...(custoNovo !== null ? { custo: custoNovo } : {}) }, autorizacao: trocas.length ? c.uid : null });
    a.fechar();
  });
  return { ok: true };
});

// ---------------- Capas, películas e outros acessórios (itens 15 a 17): catálogo + saldo por loja ----------------
export const salvarAcessorio = chamada('salvarAcessorio', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, novo = !d.id;
  exigirPermissao(c, novo ? 'estoque.cadastrar' : 'estoque.alterar');
  const tipo = String(d.tipo || '') as TipoAcessorio;
  if (!(tipo in TIPOS_ACESSORIO)) throw erro('invalid-argument', 'Tipo de acessório inválido.');
  const f = {
    tipo, marca: texto(d.marca, 40), modeloCompativel: texto(d.modeloCompativel, 120), cor: texto(d.cor, 40), tipoProduto: texto(d.tipoProduto, 60),
    tamanho: texto(d.tamanho, 30), categoria: texto(d.categoria, 60), descricao: texto(d.descricao, 200), preco: dinheiro(d.preco),
    codigoBarras: soDigitos(d.codigoBarras) || null, estoqueMinimo: Math.max(0, Math.floor(Number(d.estoqueMinimo) || 0)), ativo: d.ativo !== false,
    ncm: soDigitos(d.ncm) || null, cest: soDigitos(d.cest) || null,
    // por ramo: unidade de venda, item sem controle de estoque (prato, serviço), medicamento controlado, controle por lote
    unidade: unidadeDe(d.unidade), semEstoque: d.semEstoque === true, controlado: d.controlado === true, usaLote: d.usaLote === true || d.controlado === true,
    principioAtivo: texto(d.principioAtivo, 120) || null, registroMs: soDigitos(d.registroMs) || null,
    grupoGrade: texto(d.grupoGrade, 40) || null, setorCozinha: texto(d.setorCozinha, 30) || null, tempoPreparoMin: Math.max(0, Math.min(240, Math.floor(Number(d.tempoPreparoMin) || 0))) || null,
  };
  if (f.semEstoque && f.usaLote) throw erro('invalid-argument', 'Item sem controle de estoque não usa lote.');
  if (f.ncm && f.ncm.length !== 8) throw erro('invalid-argument', 'NCM precisa ter 8 dígitos.');
  if (!(f.preco > 0)) throw erro('invalid-argument', 'Informe o preço de venda.');
  if (tipo === 'OUTRO' && !f.descricao && f.tipoProduto) f.descricao = [f.tipoProduto, f.marca].filter(Boolean).join(' ');
  if (tipo === 'OUTRO' ? !f.categoria || !f.descricao : !f.modeloCompativel) throw erro('invalid-argument', tipo === 'OUTRO' ? 'Informe a categoria e a descrição.' : 'Informe o modelo compatível.');
  if (f.codigoBarras && (f.codigoBarras.length < 8 || f.codigoBarras.length > 14)) throw erro('invalid-argument', 'Código de barras do fabricante inválido (8 a 14 números).');
  const forn = await fornecedorDe(c, d.fornecedorId);
  const custo = d.custo !== undefined && d.custo !== '' ? dinheiro(d.custo) : null;
  if (custo !== null && (Number.isNaN(custo) || custo < 0)) throw erro('invalid-argument', 'Custo inválido.');
  if (!novo && custo !== null && !pode(c.papel, 'custos.alterar', c.overrides)) throw erro('permission-denied', 'Seu perfil não altera custos.');
  const qtdInicial = novo && !f.semEstoque ? qtdValida(d.qtdInicial, f.unidade) : 0, lojaInicial = String(d.lojaId || '');
  const loteIni = qtdInicial && f.usaLote ? loteDe(d) : null;
  if (qtdInicial) { await lojaAtiva(c, lojaInicial); exigirPermissao(c, 'movimentacoes.cadastrar'); }
  const ref = novo ? col(c, 'acessorios').doc() : col(c, 'acessorios').doc(String(d.id));
  return db.runTransaction(async (tx) => {
    const [ant, ct, ix] = await Promise.all([tx.get(ref), tx.get(contadores(c)), f.codigoBarras ? tx.get(idx(c, 'ean_' + f.codigoBarras)) : Promise.resolve(null)]);
    if (!novo && !ant.exists) throw erro('not-found', 'Produto não encontrado.');
    if (!novo && ant.get('tipo') !== tipo) throw erro('invalid-argument', 'O tipo do produto não pode ser trocado.');
    if (ix?.exists && ix.get('id') !== ref.id) throw erro('already-exists', `Código de barras já usado em ${ix.get('codigo')}.`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const pref = TIPOS_ACESSORIO[tipo];
    let cod = ant.get('codigo') as string;
    if (novo) { const n = (Number(ct.get(pref)) || 0) + 1; cod = codigo(pref, n); tx.set(contadores(c), { [pref]: n }, { merge: true }); }
    if (!novo && ant.get('codigoBarras') && ant.get('codigoBarras') !== f.codigoBarras) tx.delete(idx(c, 'ean_' + ant.get('codigoBarras')));
    if (f.codigoBarras) tx.set(idx(c, 'ean_' + f.codigoBarras), { tipo: 'ACESSORIO', id: ref.id, codigo: cod });
    const dados = { ...f, ...forn, codigo: cod, busca: termosBusca(cod, f.marca, f.modeloCompativel, f.cor, f.tipoProduto, f.tamanho, f.categoria, f.descricao, f.codigoBarras), atualizadoEm: agora() };
    tx.set(ref, novo ? { ...dados, criadoEm: agora(), criadoPor: c.uid } : dados, { merge: true });
    if (custo !== null) tx.set(col(c, 'custos').doc(ref.id), { itemTipo: 'ACESSORIO', codigo: cod, custo, em: agora() }, { merge: true });
    if (qtdInicial) {
      tx.create(col(c, 'saldos').doc(`${lojaInicial}_${ref.id}`), { lojaId: lojaInicial, acessorioId: ref.id, codigo: cod, tipo, qtd: qtdInicial, atualizadoEm: agora() });
      if (loteIni) tx.set(col(c, 'lotes').doc(), { lojaId: lojaInicial, acessorioId: ref.id, codigo: cod, descricao: f.descricao || f.modeloCompativel, ...loteIni, qtd: qtdInicial, entradaEm: agora() });
      mov(tx, c, { tipo: 'ENTRADA', itemTipo: 'ACESSORIO', itemId: ref.id, codigo: cod, descricao: f.descricao || `${f.tipoProduto} ${f.modeloCompativel}`.trim(), lojaId: lojaInicial, qtd: qtdInicial, saldoAntes: 0, saldoDepois: qtdInicial, documento: texto(d.documento, 60) || null, motivo: 'Quantidade inicial do cadastro' });
    }
    a.registrar({ operacao: novo ? 'Produto cadastrado' : 'Produto alterado', uid: c.uid, nome: c.nome, papel: c.papel, alvo: cod, loja: qtdInicial ? lojaInicial : null, antes: ant.data() || null, depois: { ...f, fornecedor: forn.fornecedorNome, ...(custo !== null ? { custo } : {}), ...(qtdInicial ? { qtdInicial } : {}) } });
    a.fechar();
    return { id: ref.id, codigo: cod };
  });
});

export const movimentarAcessorio = chamada('movimentarAcessorio', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, tipo = String(d.tipo || ''), m = MOV_ACESSORIO[tipo];
  if (!m) throw erro('invalid-argument', 'Movimentação inválida.');
  exigirPermissao(c, m.aprovar ? 'estoque.aprovar' : 'movimentacoes.cadastrar');
  const lojaId = String(d.lojaId || ''); await lojaAtiva(c, lojaId);
  const qtd = arred3(Number(d.qtd)), motivo = texto(d.motivo, 300), documento = texto(d.documento, 60);
  if (!qtd || Math.abs(qtd) > 100000) throw erro('invalid-argument', 'Quantidade inválida.');
  if (m.sinal !== 0 && qtd < 0) throw erro('invalid-argument', 'Informe a quantidade sem sinal.');
  if (m.documento && !documento) throw erro('invalid-argument', 'Informe o documento (número da nota fiscal).');
  if (!['COMPRA', 'ENTRADA'].includes(tipo) && motivo.length < 5) throw erro('invalid-argument', 'Informe a justificativa.');
  const aRef = col(c, 'acessorios').doc(String(d.acessorioId || '')), sRef = col(c, 'saldos').doc(`${lojaId}_${aRef.id}`);
  return db.runTransaction(async (tx) => {
    const [ac, sd] = await Promise.all([tx.get(aRef), tx.get(sRef)]);
    if (!ac.exists) throw erro('not-found', 'Produto não encontrado.');
    if (ac.get('semEstoque') === true) throw erro('failed-precondition', 'Este item não controla estoque.');
    if (!fracionada(ac.get('unidade')) && !Number.isInteger(qtd)) throw erro('invalid-argument', 'Quantidade inteira para esta unidade.');
    const usaLote = ac.get('usaLote') === true, entrada = m.sinal === 1 || (m.sinal === 0 && qtd > 0);
    const loteNovo = usaLote && entrada ? loteDe(d, true) : null;
    const lotesAbertos = usaLote && !entrada ? (await tx.get(col(c, 'lotes').where('acessorioId', '==', aRef.id).where('lojaId', '==', lojaId).where('qtd', '>', 0))).docs : [];
    const antes = sd.exists ? Number(sd.get('qtd')) || 0 : 0, depois = novoSaldo(antes, tipo, qtd), reservado = sd.exists ? Number(sd.get('reservado')) || 0 : 0;
    if (depois === null) throw erro('failed-precondition', `Saldo insuficiente: a loja tem ${antes} unidade(s).`);
    if (depois < antes && depois < reservado) throw erro('failed-precondition', `${reservado} unidade(s) estão reservadas para transferência; disponíveis: ${disponivel(antes, reservado)}.`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(sRef, { lojaId, acessorioId: aRef.id, codigo: ac.get('codigo'), tipo: ac.get('tipo'), qtd: depois, atualizadoEm: agora() }, { merge: true });
    if (loteNovo) tx.set(col(c, 'lotes').doc(), { lojaId, acessorioId: aRef.id, codigo: ac.get('codigo'), descricao: ac.get('descricao') || '', ...loteNovo, qtd: arred3(depois - antes), entradaEm: agora(), documento: documento || null });
    if (lotesAbertos.length) consumirLotes(tx, lotesAbertos, arred3(antes - depois));
    mov(tx, c, { tipo, itemTipo: 'ACESSORIO', itemId: aRef.id, codigo: ac.get('codigo'), descricao: ac.get('descricao') || `${ac.get('tipoProduto')} ${ac.get('modeloCompativel')}`.trim(), lojaId, qtd: depois - antes, saldoAntes: antes, saldoDepois: depois, documento: documento || null, motivo: motivo || null });
    if (depois < antes && depois <= (Number(ac.get('estoqueMinimo')) || 0)) notificar(tx, c.tid, 'LOJA', depois === 0 ? 'ESTOQUE_ESGOTADO' : 'ESTOQUE_BAIXO', `${ac.get('codigo')} ${depois === 0 ? 'esgotou' : `está com estoque baixo (${depois})`} na loja.`, aRef.id, lojaId);
    a.registrar({ operacao: `Estoque: ${m.rotulo.toLowerCase()}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: ac.get('codigo'), motivo: motivo || (documento ? `Documento ${documento}` : null), antes: { saldo: antes }, depois: { saldo: depois }, autorizacao: m.aprovar ? c.uid : null });
    a.fechar();
    return { saldo: depois };
  });
});

// ---------------- Leitor e pesquisa (item 19) ----------------
/** Localiza por código (APA/CAP/PEL/ACE), IMEI, serial ou código de barras do fabricante, respeitando as lojas do usuário. */
export const localizarItem = chamada('localizarItem', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'estoque.ver');
  const bruto = String(req.data?.termo || '').trim(), termo = bruto.toUpperCase();
  if (termo.length < 3) throw erro('invalid-argument', 'Digite ou leia ao menos 3 caracteres.');
  const ids: { tipo: string; id: string }[] = [];
  const m = termo.match(/^(APA|CAP|PEL|ACE)-?(\d{1,6})$/);
  if (m) {
    const cod = codigo(m[1], Number(m[2]));
    const s = await col(c, m[1] === 'APA' ? 'aparelhos' : 'acessorios').where('codigo', '==', cod).limit(1).get();
    s.docs.forEach((x) => ids.push({ tipo: m[1] === 'APA' ? 'APARELHO' : 'ACESSORIO', id: x.id }));
  } else {
    const dig = soDigitos(termo);
    const chaves = [dig.length === 15 && `imei_${dig}`, `serial_${serialNormal(termo)}`, dig.length >= 8 && dig.length <= 14 && `ean_${dig}`].filter(Boolean) as string[];
    const snaps = await db.getAll(...chaves.map((k) => idx(c, k)));
    snaps.filter((s) => s.exists).forEach((s) => ids.push({ tipo: s.get('tipo'), id: s.get('id') }));
  }
  const itens = [];
  for (const i of ids) {
    if (i.tipo === 'APARELHO') {
      const ap = await col(c, 'aparelhos').doc(i.id).get();
      if (!ap.exists) continue;
      const noEscopo = c.escopo === 'todas' || c.lojas.includes(ap.get('lojaId'));
      itens.push(noEscopo ? { itemTipo: 'APARELHO', id: ap.id, ...ap.data(), busca: undefined }
        : { itemTipo: 'APARELHO', id: ap.id, codigo: ap.get('codigo'), marca: ap.get('marca'), modelo: ap.get('modelo'), cor: ap.get('cor'), capacidade: ap.get('capacidade'), lojaNome: ap.get('lojaNome'), status: ap.get('status'), foraDasSuasLojas: true });
    } else if (i.tipo === 'ACESSORIO') {
      const ac = await col(c, 'acessorios').doc(i.id).get();
      if (!ac.exists) continue;
      const sd = await col(c, 'saldos').where('acessorioId', '==', i.id).get();
      const saldos = sd.docs.filter((x) => c.escopo === 'todas' || c.lojas.includes(x.get('lojaId'))).map((x) => ({ lojaId: x.get('lojaId'), qtd: x.get('qtd'), reservado: x.get('reservado') || 0 }));
      itens.push({ itemTipo: 'ACESSORIO', id: ac.id, ...ac.data(), busca: undefined, saldos });
    }
  }
  return { itens };
});

/** Histórico de um item (item 20): todas as movimentações, das lojas que o usuário pode ver. */
export const historicoItem = chamada('historicoItem', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'movimentacoes.ver');
  const id = String(req.data?.itemId || '');
  const s = await col(c, 'movimentacoes').where('itemId', '==', id).orderBy('em', 'desc').limit(300).get();
  return { itens: s.docs.filter((d) => c.escopo === 'todas' || c.lojas.includes(d.get('lojaId')) || c.lojas.includes(d.get('lojaDestinoId'))).map((d) => ({ id: d.id, ...d.data() })) };
});

/** Registro das etiquetas impressas (item 18: histórico e reimpressão). */
export const registrarEtiquetas = chamada('registrarEtiquetas', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'etiquetas.cadastrar');
  const itens = (Array.isArray(req.data?.itens) ? req.data.itens : []).slice(0, 500).map((i: any) => ({ codigo: texto(i?.codigo, 20).toUpperCase(), descricao: texto(i?.descricao, 120), qtd: Math.max(1, Math.min(500, Math.floor(Number(i?.qtd) || 1))) }));
  if (!itens.length || itens.some((i: any) => !/^(APA|CAP|PEL|ACE)-\d{5,}$/.test(i.codigo))) throw erro('invalid-argument', 'Lista de etiquetas inválida.');
  const lojaId = req.data?.lojaId ? String(req.data.lojaId) : null;
  if (lojaId) exigirLoja(c, lojaId);
  const ref = await col(c, 'etiquetas').add({ itens, total: itens.reduce((a: number, i: any) => a + i.qtd, 0), formato: texto(req.data?.formato, 20), lojaId, uid: c.uid, nome: c.nome, em: agora(), codigos: itens.map((i: any) => i.codigo) });
  return { id: ref.id };
});

// ---------------- Grade (roupas, calçados): um produto por tamanho e cor ----------------
/** Cria de uma vez as variações (tamanho x cor) de um modelo. Cada variação vira um produto com código e saldo próprios. */
export const salvarGrade = chamada('salvarGrade', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'estoque.cadastrar');
  const descricao = texto(d.descricao, 160), categoria = texto(d.categoria, 60), marca = texto(d.marca, 40);
  const tamanhos = [...new Set((Array.isArray(d.tamanhos) ? d.tamanhos : []).map((x: unknown) => texto(x, 12).toUpperCase()).filter(Boolean))].slice(0, 20) as string[];
  const cores = [...new Set((Array.isArray(d.cores) ? d.cores : []).map((x: unknown) => texto(x, 30)).filter(Boolean))].slice(0, 12) as string[];
  if (!descricao || !categoria) throw erro('invalid-argument', 'Informe a descrição e a categoria do modelo.');
  if (!tamanhos.length) throw erro('invalid-argument', 'Escolha ao menos um tamanho.');
  const lista = (cores.length ? cores : ['']).flatMap((cor) => tamanhos.map((tam) => ({ cor, tam })));
  if (lista.length > 60) throw erro('invalid-argument', 'No máximo 60 variações por modelo.');
  const preco = dinheiro(d.preco); if (!(preco > 0)) throw erro('invalid-argument', 'Informe o preço de venda.');
  const custo = d.custo !== undefined && d.custo !== '' ? dinheiro(d.custo) : null;
  const qtdCada = Math.max(0, Math.floor(Number(d.qtdCada) || 0)), lojaId = String(d.lojaId || '');
  if (qtdCada) { await lojaAtiva(c, lojaId); exigirPermissao(c, 'movimentacoes.cadastrar'); }
  const grupo = col(c, 'acessorios').doc().id, forn = await fornecedorDe(c, d.fornecedorId);
  return db.runTransaction(async (tx) => {
    const ct = await tx.get(contadores(c)), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    let n = Number(ct.get('ACE')) || 0; const criados: string[] = [];
    for (const v of lista) {
      const ref = col(c, 'acessorios').doc(), cod = codigo('ACE', ++n);
      const f = { tipo: 'OUTRO', marca, modeloCompativel: '', cor: v.cor, tipoProduto: '', tamanho: v.tam, categoria, descricao: `${descricao} ${v.tam}${v.cor ? ' ' + v.cor : ''}`.trim(), preco, codigoBarras: null, estoqueMinimo: Math.max(0, Math.floor(Number(d.estoqueMinimo) || 0)), ativo: true, ncm: soDigitos(d.ncm) || null, cest: null, unidade: 'UN', semEstoque: false, controlado: false, usaLote: false, grupoGrade: grupo, modeloGrade: descricao };
      tx.set(ref, { ...f, ...forn, codigo: cod, busca: termosBusca(cod, marca, f.descricao, categoria), criadoEm: agora(), criadoPor: c.uid, atualizadoEm: agora() });
      if (custo !== null) tx.set(col(c, 'custos').doc(ref.id), { itemTipo: 'ACESSORIO', codigo: cod, custo, em: agora() });
      if (qtdCada) {
        tx.create(col(c, 'saldos').doc(`${lojaId}_${ref.id}`), { lojaId, acessorioId: ref.id, codigo: cod, tipo: 'OUTRO', qtd: qtdCada, atualizadoEm: agora() });
        mov(tx, c, { tipo: 'ENTRADA', itemTipo: 'ACESSORIO', itemId: ref.id, codigo: cod, descricao: f.descricao, lojaId, qtd: qtdCada, saldoAntes: 0, saldoDepois: qtdCada, documento: texto(d.documento, 60) || null, motivo: 'Grade cadastrada' });
      }
      criados.push(cod);
    }
    tx.set(contadores(c), { ACE: n }, { merge: true });
    a.registrar({ operacao: 'Grade cadastrada', uid: c.uid, nome: c.nome, papel: c.papel, alvo: descricao, loja: qtdCada ? lojaId : null, depois: { variacoes: criados.length, tamanhos, cores, preco } });
    a.fechar();
    return { grupo, codigos: criados };
  });
});
