/** PARTE 1 (item 3) e PARTE 3 (item 10) — administração da própria empresa: configuração, permissões e lojas. */
import { ramoDe } from './lib/ramos';
import { db, erro, exigirEmpresa, exigirPermissao, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { sha256 } from './lib/cadeia';
import { limparOverrides } from './lib/perms';
import { cnpjValido, soDigitos, texto, codigo, UFS } from './lib/valida';
import { REFS } from './plataforma';

export const salvarConfiguracoes = chamada('salvarConfiguracoes', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'configuracoes.alterar');
  const d = req.data || {};
  const config = {
    vendedorExigeAprovacaoAdmin: d.vendedorExigeAprovacaoAdmin !== false,
    descontoMaxVendedorPct: Math.max(0, Math.min(100, Number(d.descontoMaxVendedorPct) || 0)),
    descontoMaxGerentePct: Math.max(0, Math.min(100, Number(d.descontoMaxGerentePct) || 0)),
    parcelasMax: [10, 12].includes(Number(d.parcelasMax)) ? Number(d.parcelasMax) : 12,
    validadeOrcamentoDias: Math.max(1, Math.min(60, Number(d.validadeOrcamentoDias) || 7)),
    reservaMinutos: Math.max(10, Math.min(72 * 60, Number(d.reservaMinutos) || 60)),
    garantiaDias: Math.max(90, Math.min(1095, Number(d.garantiaDias) || 90)),
    // ramo do negócio: muda menus, nomes e regras (os dados já cadastrados continuam)
    ramo: ramoDe(d.ramo),
    taxaServicoPct: Math.max(0, Math.min(20, Number(d.taxaServicoPct) || 0)),
    taxaEntrega: Math.max(0, Math.min(500, Math.round((Number(d.taxaEntrega) || 0) * 100) / 100)),
    alertaValidadeDias: Math.max(7, Math.min(180, Math.floor(Number(d.alertaValidadeDias) || 60))),
    // cashback da loja (novidade 19): desligado por padrão
    fidelidadeAtivo: d.fidelidadeAtivo === true,
    fidelidadePct: Math.max(0, Math.min(10, Math.round((Number(d.fidelidadePct) || 0) * 100) / 100)),
    fidelidadeValidadeDias: Math.max(30, Math.min(730, Math.floor(Number(d.fidelidadeValidadeDias) || 180))),
  };
  const permissoes = limparOverrides(d.permissoes);
  // senha do caixa (padrão datacon123): guardada só como resumo (hash), nunca em texto
  const senhaCaixa = d.senhaCaixa === undefined || d.senhaCaixa === null || d.senhaCaixa === '' ? null : String(d.senhaCaixa);
  if (senhaCaixa !== null && (senhaCaixa.length < 6 || senhaCaixa.length > 40)) throw erro('invalid-argument', 'A senha do caixa precisa ter de 6 a 40 caracteres.');
  await db.runTransaction(async (tx) => {
    const t = await tx.get(c.tenantRef), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    // grava campo a campo para não apagar outras partes da configuração (taxas, fiscal)
    tx.update(c.tenantRef, { ...Object.fromEntries(Object.entries(config).map(([k, v]) => [`config.${k}`, v])), ...(senhaCaixa !== null ? { 'config.senhaCaixaHash': sha256(senhaCaixa) } : {}), permissoes });
    a.registrar({ operacao: 'Configurações e permissões alteradas', uid: c.uid, nome: c.nome, papel: c.papel, antes: { config: t.get('config'), permissoes: t.get('permissoes') }, depois: { config, permissoes } });
    a.fechar();
  });
  return { ok: true };
});

export const salvarLoja = chamada('salvarLoja', async (req) => {
  const c = await exigirEmpresa(req);
  const d = req.data || {}, novo = !d.id;
  exigirPermissao(c, novo ? 'lojas.cadastrar' : 'lojas.alterar');
  const loja = {
    nome: texto(d.nome, 100), cnpj: soDigitos(d.cnpj) || null,
    endereco: { logradouro: texto(d.logradouro, 150), numero: texto(d.numero, 20), bairro: texto(d.bairro, 80), cidade: texto(d.cidade, 80), uf: texto(d.uf, 2).toUpperCase(), cep: soDigitos(d.cep) },
    telefone: soDigitos(d.telefone), responsavel: texto(d.responsavel, 120), atualizadoEm: agora(),
  };
  if (loja.nome.length < 2) throw erro('invalid-argument', 'Informe o nome da loja.');
  if (loja.cnpj && !cnpjValido(loja.cnpj)) throw erro('invalid-argument', 'CNPJ da loja inválido.');
  if (!loja.endereco.logradouro || !loja.endereco.cidade || !UFS.includes(loja.endereco.uf)) throw erro('invalid-argument', 'Informe o endereço completo (rua, cidade e UF).');
  const L = c.tenantRef.collection('lojas'), ref = novo ? L.doc() : L.doc(String(d.id));
  const r = await db.runTransaction(async (tx) => {
    const cont = c.tenantRef.collection('meta').doc('contadores');
    const [ant, ct, emp] = await Promise.all([tx.get(ref), tx.get(cont), tx.get(REFS.EMPRESAS.doc(c.tid))]);
    if (!novo && !ant.exists) throw erro('not-found', 'Loja não encontrada.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (novo) {
      const lim = emp.get('limiteLojas'), qtd = Number(emp.get('qtdLojas')) || 0;
      if (lim && qtd >= lim) throw erro('resource-exhausted', `O plano da empresa permite ${lim} loja(s). Fale com o suporte DATACON para ampliar.`);
      const n = (Number(ct.get('loja')) || 0) + 1;
      tx.set(cont, { loja: n }, { merge: true });
      tx.create(ref, { ...loja, codigo: codigo('LOJ', n, 3), situacao: 'ATIVA', criadoEm: agora(), criadoPor: c.uid });
      tx.update(REFS.EMPRESAS.doc(c.tid), { qtdLojas: qtd + 1 });
    } else tx.update(ref, loja);
    a.registrar({ operacao: novo ? 'Loja cadastrada' : 'Loja alterada', uid: c.uid, nome: c.nome, papel: c.papel, loja: ref.id, alvo: ref.id, antes: ant.data() || null, depois: loja });
    a.fechar();
    return { id: ref.id };
  });
  return r;
});

export const alterarSituacaoLoja = chamada('alterarSituacaoLoja', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'lojas.alterar');
  const id = String(req.data?.id || ''), situacao = String(req.data?.situacao || ''), motivo = texto(req.data?.motivo, 300);
  if (!['ATIVA', 'INATIVA'].includes(situacao)) throw erro('invalid-argument', 'Situação inválida.');
  if (motivo.length < 3) throw erro('invalid-argument', 'Informe o motivo.');
  await db.runTransaction(async (tx) => {
    const ref = c.tenantRef.collection('lojas').doc(id), l = await tx.get(ref);
    if (!l.exists) throw erro('not-found', 'Loja não encontrada.');
    if (l.get('suspensaPlataforma')) throw erro('failed-precondition', `Esta loja foi suspensa pelo SOLUTION (${l.get('situacaoMotivo') || 'sem motivo'}). Fale com o SOLUTION.`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { situacao, situacaoMotivo: motivo, situacaoEm: agora() });
    a.registrar({ operacao: situacao === 'ATIVA' ? 'Loja reativada' : 'Loja desativada', uid: c.uid, nome: c.nome, papel: c.papel, loja: id, alvo: id, motivo, antes: { situacao: l.get('situacao') }, depois: { situacao } });
    a.fechar();
  });
  return { ok: true };
});

/** Nomes das lojas da empresa (para escolher origem e destino de transferências). Sem endereço nem outros dados. */
export const lojasDaEmpresa = chamada('lojasDaEmpresa', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'transferencias.ver');
  const s = await c.tenantRef.collection('lojas').orderBy('codigo').get();
  return { lojas: s.docs.map((d) => ({ id: d.id, codigo: d.get('codigo'), nome: d.get('nome'), situacao: d.get('situacao'), minha: c.escopo === 'todas' || c.lojas.includes(d.id) })) };
});

/** Guia (certificado) de garantia: logo da loja, texto e prazos da loja e do fabricante. Só o administrador altera. */
export const salvarGuiaGarantia = chamada('salvarGuiaGarantia', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'configuracoes.alterar');
  const d = req.data || {}, n = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
  const logo = typeof d.logo === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(d.logo) && d.logo.length <= 200000 ? d.logo : d.logo === null ? null : undefined;
  if (typeof d.logo === 'string' && logo === undefined) throw erro('invalid-argument', 'Logo inválida ou grande demais (até 150 KB).');
  const g = { titulo: texto(d.titulo, 80) || 'Certificado de garantia', texto: String(d.texto || '').slice(0, 2500).trim(), rodape: texto(d.rodape, 300),
    diasLojaAparelho: n(d.diasLojaAparelho, 1095), diasFabricanteAparelho: n(d.diasFabricanteAparelho, 1095), diasLojaAcessorio: n(d.diasLojaAcessorio, 1095), diasFabricanteAcessorio: n(d.diasFabricanteAcessorio, 1095),
    ...(logo !== undefined ? { logo } : {}), atualizadoEm: agora() };
  if (g.texto.length < 20) throw erro('invalid-argument', 'Escreva o texto da garantia.');
  await db.runTransaction(async (tx) => {
    const t = await tx.get(c.tenantRef), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(c.tenantRef, { guiaGarantia: { ...(t.get('guiaGarantia') || {}), ...g } });
    a.registrar({ operacao: 'Guia de garantia alterada', uid: c.uid, nome: c.nome, papel: c.papel, depois: { ...g, logo: logo ? '(imagem)' : logo } });
    a.fechar();
  });
  return { ok: true };
});
