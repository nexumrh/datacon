/**
 * Emissão de NFC-e (item 29) por provedor fiscal autorizado: integração com a API v2 da Focus NFe.
 * Cada empresa contrata a própria conta no provedor (com certificado digital A1, CSC e inscrição estadual cadastrados lá)
 * e informa o token aqui. O token é guardado cifrado com a chave da empresa. Sem configuração, a emissão fica desligada.
 */
import { FieldValue } from 'firebase-admin/firestore';
import { db, erro, exigirEmpresa, exigirPermissao, CtxEmpresa, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { cifrar, decifrar } from './lib/cifra';
import { texto, soDigitos } from './lib/valida';
import { montarNfce, validarNfce, cnpjEmitenteDe, ConfigFiscal } from './lib/nfce';
import { REFS } from './plataforma';
import { chaveDaEmpresa } from './chaves';

const URL_FOCUS = { homologacao: 'https://homologacao.focusnfe.com.br', producao: 'https://api.focusnfe.com.br' } as const;
const metaFiscal = (c: CtxEmpresa) => c.tenantRef.collection('meta').doc('fiscal');

export const salvarConfigFiscal = chamada('salvarConfigFiscal', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'configuracoes.alterar');
  const ambiente = d.ambiente === 'producao' ? 'producao' : 'homologacao';
  const cfg: ConfigFiscal = {
    regime: d.regime === 'NORMAL' ? 'NORMAL' : 'SIMPLES', cfopPadrao: soDigitos(d.cfopPadrao) || '5102', csosnPadrao: soDigitos(d.csosnPadrao) || '102', cstIcmsPadrao: soDigitos(d.cstIcmsPadrao) || '00',
    aliquotaIcms: Math.max(0, Math.min(40, Number(d.aliquotaIcms) || 0)), pisCst: soDigitos(d.pisCst) || undefined, cofinsCst: soDigitos(d.cofinsCst) || undefined, origem: soDigitos(d.origem) || '0',
    ncm: { APARELHO: soDigitos(d.ncm?.APARELHO), CAPA: soDigitos(d.ncm?.CAPA), PELICULA: soDigitos(d.ncm?.PELICULA), OUTRO: soDigitos(d.ncm?.OUTRO) },
  };
  for (const [k, v] of Object.entries(cfg.ncm)) if (v && v.length !== 8) throw erro('invalid-argument', `NCM de ${k.toLowerCase()} precisa ter 8 dígitos.`);
  const habilitado = d.habilitado === true, token = String(d.token || '').trim();
  const k = await chaveDaEmpresa(c.tid);
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(metaFiscal(c));
    if (habilitado && !token && !ant.get('token')) throw erro('invalid-argument', 'Informe o token da conta da empresa no provedor fiscal.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(metaFiscal(c), { provedor: 'FOCUS', ambiente, cfg, ...(token ? { token: cifrar(k, token) } : {}), atualizadoEm: agora() }, { merge: true });
    tx.update(c.tenantRef, { 'config.fiscal': { habilitado, ambiente, provedor: 'FOCUS', cfg } });
    a.registrar({ operacao: 'Configuração fiscal (NFC-e) alterada', uid: c.uid, nome: c.nome, papel: c.papel, depois: { habilitado, ambiente, regime: cfg.regime, cfopPadrao: cfg.cfopPadrao, tokenAlterado: Boolean(token) } });
    a.fechar();
  });
  return { ok: true };
});

async function chamarFocus(c: CtxEmpresa, metodo: 'GET' | 'POST' | 'DELETE', caminho: string, corpo?: unknown) {
  const m = await metaFiscal(c).get();
  if (!m.exists || !m.get('token')) throw erro('failed-precondition', 'Emissão de NFC-e não configurada: informe o token do provedor fiscal em Configurações.');
  const token = decifrar<string>(await chaveDaEmpresa(c.tid), m.get('token')), base = URL_FOCUS[(m.get('ambiente') as 'producao') || 'homologacao'];
  let r: Response;
  try { r = await fetch(base + caminho, { method: metodo, headers: { Authorization: 'Basic ' + Buffer.from(token + ':').toString('base64'), 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(25000) }); }
  catch { throw erro('failed-precondition', 'O provedor fiscal não respondeu. A nota fica pendente: tente de novo em instantes.'); }
  const json: any = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403) throw erro('failed-precondition', 'O provedor fiscal recusou o token da empresa. Confira a configuração.');
  return { http: r.status, json, base, ambiente: m.get('ambiente') };
}
const situacao = (s: string) => ({ autorizado: 'AUTORIZADA', cancelado: 'CANCELADA', erro_autorizacao: 'REJEITADA', denegado: 'DENEGADA', processando_autorizacao: 'PROCESSANDO' } as Record<string, string>)[s] || 'PROCESSANDO';
function dadosNota(json: any, base: string, ref: string) {
  const url = (p?: string) => (p ? (p.startsWith('http') ? p : base + p) : null);
  return { ref, status: situacao(json.status), statusProvedor: json.status || null, statusSefaz: json.status_sefaz || null, mensagem: json.mensagem_sefaz || json.mensagem || null, chave: json.chave_nfe || null, numero: json.numero || null, serie: json.serie || null, xmlUrl: url(json.caminho_xml_nota_fiscal), danfeUrl: url(json.caminho_danfe), qrcodeUrl: json.qrcode_url || null, consultaUrl: json.url_consulta_nf || null, erros: json.erros || null, atualizadaEm: agora() };
}

export const emitirNfce = chamada('emitirNfce', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'caixa.receber');
  const vRef = c.tenantRef.collection('vendas').doc(String(req.data?.vendaId || '')), v: any = (await vRef.get()).data();
  if (!v) throw erro('not-found', 'Venda não encontrada.');
  if (v.status !== 'PAGA') throw erro('failed-precondition', 'A NFC-e é emitida depois da venda paga.');
  if (['AUTORIZADA', 'PROCESSANDO'].includes(v.notaFiscal?.status)) throw erro('failed-precondition', 'Esta venda já tem nota emitida ou em processamento.');
  const [t, loja, m, emp, ativas] = await Promise.all([c.tenantRef.get(), c.tenantRef.collection('lojas').doc(v.lojaId).get(), metaFiscal(c).get(),
    REFS.EMPRESAS.doc(c.tid).get().catch(() => null), c.tenantRef.collection('lojas').where('situacao', '==', 'ATIVA').limit(2).get().catch(() => null)]);
  if (!t.get('config.fiscal.habilitado')) throw erro('failed-precondition', 'A emissão de NFC-e está desligada nesta empresa.');
  if (!m.get('cfg')) throw erro('failed-precondition', 'A configuração da nota fiscal não foi salva. O administrador abre Configurações > Nota fiscal e toca em Salvar.');
  // 13/12: sem CNPJ na loja, usa o CNPJ da empresa quando ela tem uma loja só; com várias, diz qual loja precisa do CNPJ
  const emit = cnpjEmitenteDe({ nome: loja.get('nome'), cnpj: loja.get('cnpj') }, ativas?.size ?? 2, emp?.get('cnpj'));
  if (!emit.cnpj) throw erro('failed-precondition', emit.problema || 'A loja da venda não tem CNPJ cadastrado.');
  const fiscalItens: Record<string, any> = {};
  for (const i of v.itens) { const p = await c.tenantRef.collection(i.itemTipo === 'APARELHO' ? 'aparelhos' : 'acessorios').doc(i.itemId).get(); fiscalItens[i.itemId] = { ncm: p.get('ncm'), cest: p.get('cest'), cfop: p.get('cfop'), tipo: p.get('tipo') }; }
  let cpf: string | null = null;
  if (v.clienteId && req.data?.cpfNaNota !== false) { const cl = await c.tenantRef.collection('clientes').doc(v.clienteId).get(); if (cl.exists && !cl.get('anonimizado')) cpf = decifrar<any>(await chaveDaEmpresa(c.tid), cl.get('dados')).cpf; }
  const nota = montarNfce(v, emit.cnpj, m.get('cfg'), fiscalItens, cpf), inv = validarNfce(nota);
  if (inv) throw erro('failed-precondition', inv);
  const tentativa = (v.notaFiscal?.tentativas || 0) + 1, ref = `${c.tid}-${v.protocolo}-${tentativa}`;
  await vRef.update({ notaFiscal: { status: 'PROCESSANDO', ref, tentativas: tentativa, atualizadaEm: agora() } });
  const r = await chamarFocus(c, 'POST', `/v2/nfce?ref=${encodeURIComponent(ref)}`, nota);
  const dados = { ...dadosNota(r.json, r.base, ref), tentativas: tentativa, ambiente: r.ambiente };
  if (r.http >= 400 && !r.json.status) Object.assign(dados, { status: 'REJEITADA', mensagem: r.json.mensagem || `Erro ${r.http} no provedor` });
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(vRef, { notaFiscal: dados, historico: FieldValue.arrayUnion({ evento: `NFC-e: ${dados.status.toLowerCase()}`, em: agora(), uid: c.uid, por: c.nome, obs: dados.mensagem }) });
    a.registrar({ operacao: `Emissão de NFC-e: ${dados.status}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, depois: { chave: dados.chave, numero: dados.numero, mensagem: dados.mensagem, ambiente: r.ambiente } });
    a.fechar();
  });
  return dados;
});

export const consultarNfce = chamada('consultarNfce', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'vendas.ver');
  const vRef = c.tenantRef.collection('vendas').doc(String(req.data?.vendaId || '')), v: any = (await vRef.get()).data();
  if (!v?.notaFiscal?.ref) throw erro('failed-precondition', 'Esta venda não tem NFC-e.');
  const r = await chamarFocus(c, 'GET', `/v2/nfce/${encodeURIComponent(v.notaFiscal.ref)}?completa=0`);
  const dados = { ...v.notaFiscal, ...dadosNota(r.json, r.base, v.notaFiscal.ref) };
  await vRef.update({ notaFiscal: dados });
  return dados;
});

/** Cancelamento da NFC-e dentro do prazo da SEFAZ, com justificativa de 15 a 255 caracteres. */
export const cancelarNfce = chamada('cancelarNfce', async (req) => {
  const c = await exigirEmpresa(req), just = texto(req.data?.justificativa, 255);
  exigirPermissao(c, 'devolucoes.aprovar');
  if (just.length < 15) throw erro('invalid-argument', 'A justificativa do cancelamento fiscal precisa ter ao menos 15 caracteres.');
  const vRef = c.tenantRef.collection('vendas').doc(String(req.data?.vendaId || '')), v: any = (await vRef.get()).data();
  if (v?.notaFiscal?.status !== 'AUTORIZADA') throw erro('failed-precondition', 'Só nota autorizada pode ser cancelada.');
  const r = await chamarFocus(c, 'DELETE', `/v2/nfce/${encodeURIComponent(v.notaFiscal.ref)}`, { justificativa: just });
  const dados = { ...v.notaFiscal, ...dadosNota(r.json, r.base, v.notaFiscal.ref), justificativaCancelamento: just };
  if (r.json.status !== 'cancelado') dados.status = 'AUTORIZADA', dados.mensagem = r.json.mensagem_sefaz || r.json.mensagem || 'Cancelamento recusado pela SEFAZ (prazo ou situação).';
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(vRef, { notaFiscal: dados, historico: FieldValue.arrayUnion({ evento: dados.status === 'CANCELADA' ? 'NFC-e cancelada' : 'Cancelamento da NFC-e recusado', em: agora(), uid: c.uid, por: c.nome, obs: just }) });
    a.registrar({ operacao: dados.status === 'CANCELADA' ? 'NFC-e cancelada' : 'Cancelamento de NFC-e recusado', uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo: just, depois: { mensagem: dados.mensagem } });
    a.fechar();
  });
  return dados;
});
