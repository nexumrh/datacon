/**
 * Fase 13: ponte de financiamento com a NexumCell (a empresa liga com um código que a NexumCell gera para ela).
 * Autorização dupla: (1) o administrador da empresa liga a ponte com o código; (2) o caixa registra a autorização do
 * cliente em cada proposta. A plataforma DATACON não vê as propostas: tudo fica em tenants/{tid} e só a empresa lê.
 * Guarda mínima: o CPF fica mascarado; os dados completos ficam cifrados só até a NexumCell receber a proposta.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { db, erro, exigirEmpresa, exigirPermissao, exigirLoja, CtxEmpresa, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto, codigoEmpresa, cpfValido } from './lib/valida';
import { cifrar, decifrar } from './lib/cifra';
import { chaveDaEmpresa, chaveDaPlataforma } from './chaves';

const nxcEnv = (k: string) => String(process.env[k] || '');
const nxcErro = (tipo: string, msg: string) => erro(tipo as Parameters<typeof erro>[0], msg);
const nxcMeta = (c: CtxEmpresa) => c.tenantRef.collection('meta').doc('creditoNexum');
const nxcCol = (c: CtxEmpresa) => c.tenantRef.collection('propostasNexum');
const NXC_ABERTAS = ['ENVIADA', 'EM_ANALISE', 'APROVADA'];
const NXC_DADOS_HORAS = 24;
const nxcDig = (v: unknown) => String(v ?? '').replace(/\D/g, '');
const nxcMasc = (cpf: string) => (cpf.length === 11 ? `***.${cpf.slice(3, 6)}.***-${cpf.slice(9)}` : '');
const nxcNomeCurto = (n: string) => { const p = n.split(' ').filter(Boolean); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0] || ''; };
const NXC_TEXTO_AUTORIZACAO = 'O cliente autorizou a loja a enviar nome, CPF, data de nascimento, WhatsApp, cidade, renda e profissão à NexumCell para análise de crédito do aparelho.';

/** Destino: o mesmo servidor NexumCell do Minhas Metas (segredo da plataforma), na rota /api/datacon-credito. */
async function nxcDestino(): Promise<{ url: string; segredo: string } | null> {
  let base = nxcEnv('MINHAS_METAS_URL') || 'https://nexumcell-servidor.wevellenerrera21.workers.dev/api/datacon-metas', segredo = '';
  if (nxcEnv('MINHAS_METAS_SEGREDO').length >= 32) segredo = nxcEnv('MINHAS_METAS_SEGREDO');
  else {
    const p = await db.collection('plataforma').doc('integracaoMetas').get();
    if (!p.get('ativo') || !p.get('segredo')) return null;
    base = String(p.get('url') || base);
    segredo = decifrar<string>(await chaveDaPlataforma(), p.get('segredo'));
  }
  let origem = '';
  try { origem = new URL(base).origin; } catch { return null; }
  return { url: nxcEnv('NEXUM_CREDITO_URL') || `${origem}/api/datacon-credito`, segredo };
}

/** Chama a NexumCell com a mesma assinatura do Minhas Metas (v1 e v2, destino datacon-credito). */
async function nxcChamar(acao: string, dados: Record<string, unknown>): Promise<any> {
  const dest = await nxcDestino();
  if (!dest) throw erro('failed-precondition', 'A ligação com a NexumCell ainda não foi configurada na plataforma DATACON. Fale com o suporte DATACON.');
  const corpo = JSON.stringify({ origem: 'DATACON', ...dados, acao }), ts = String(agora()), idMsg = randomBytes(16).toString('hex');
  const v1 = createHmac('sha256', dest.segredo).update(`${ts}.${corpo}`).digest('hex');
  const v2 = createHmac('sha256', dest.segredo).update(`v2.${ts}.${idMsg}.datacon-credito.${corpo}`).digest('hex');
  const r = await fetch(dest.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Datacon-Ts': ts, 'X-Datacon-Assinatura': v1, 'X-Datacon-Versao': '2', 'X-Datacon-Id': idMsg, 'X-Datacon-Destino': 'datacon-credito', 'X-Datacon-Assinatura-V2': v2 }, body: corpo, signal: AbortSignal.timeout(20000) })
    .catch((e: any) => { throw Object.assign(nxcErro('unavailable', e?.name === 'TimeoutError' ? 'A NexumCell não respondeu. Tente de novo em instantes.' : 'Não foi possível falar com a NexumCell agora. Tente de novo em instantes.'), { rede: true }); });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = texto(j?.erro, 300) || `A NexumCell recusou o pedido (HTTP ${r.status}).`;
    const tipo = r.status === 401 ? 'permission-denied' : r.status === 404 ? 'not-found' : r.status === 409 ? 'already-exists' : r.status === 429 ? 'resource-exhausted' : r.status >= 500 ? 'unavailable' : 'invalid-argument';
    throw Object.assign(nxcErro(tipo, msg), { rede: r.status >= 500, http: r.status });
  }
  return j;
}

async function nxcPonte(c: CtxEmpresa) {
  const m = await nxcMeta(c).get();
  if (!m.get('ativo') || !m.get('token') || !m.get('parceiroId')) throw erro('failed-precondition', 'O financiamento NexumCell não está ligado nesta empresa. Quem administra a empresa liga em Configurações, Integrações.');
  return { parceiroId: String(m.get('parceiroId')), token: decifrar<string>(await chaveDaEmpresa(c.tid), m.get('token')), empresaTid: c.tid };
}

function nxcAplicar(s: any) {
  return {
    situacao: ['EM_ANALISE', 'APROVADA', 'NEGADA', 'CONTRATO_INICIADO', 'CANCELADA'].includes(s?.situacao) ? s.situacao : 'EM_ANALISE',
    resposta: texto(s?.resposta, 400), limite: Number(s?.limite) || 0, parcelaMax: Number(s?.parcelaMax) || 0, parcelas: Number(s?.parcelas) || 0,
    contratoNumero: texto(s?.contratoNumero, 40) || null, novaTentativaEm: Number(s?.novaTentativaEm) || null, atualizadoEm: agora(),
  };
}

const nxcSaida = (d: FirebaseFirestore.DocumentSnapshot) => {
  const x: any = d.data() || {};
  return {
    id: d.id, lojaId: x.lojaId, lojaNome: x.lojaNome || '', clienteNome: x.clienteNome || '', cpfMasc: x.cpfMasc || '', aparelho: x.aparelho || '', preco: Number(x.preco) || 0,
    situacao: x.situacao, resposta: x.resposta || '', erro: x.erro || '', limite: x.limite || 0, parcelaMax: x.parcelaMax || 0, parcelas: x.parcelas || 0, contratoNumero: x.contratoNumero || null,
    novaTentativaEm: x.novaTentativaEm || null, criadaEm: x.criadaEm, atualizadoEm: x.atualizadoEm || x.criadaEm, operadorNome: x.operadorNome || '', podeReenviar: x.situacao === 'NAO_ENVIADA' && !!x.dados,
  };
};

/** Estado da ponte (sem o token): para as Configurações e para o DATACON CAIXA mostrar a aba. */
export const nexumCreditoStatus = chamada('nexumCreditoStatus', async (req) => {
  const c = await exigirEmpresa(req), m = await nxcMeta(c).get();
  const admin = c.papel === 'ADMIN';
  return {
    ativo: !!m.get('ativo'), vinculadoEm: m.get('vinculadoEm') || null, vinculadoPor: admin ? m.get('vinculadoPor') || '' : '', desligadoEm: m.get('desligadoEm') || null,
    plataformaPronta: admin ? !!(await nxcDestino().catch(() => null)) : undefined, admin,
  };
});

/** Liga a ponte com o código que a NexumCell gerou para esta empresa (só o administrador da empresa). */
export const nexumCreditoVincular = chamada('nexumCreditoVincular', async (req) => {
  const c = await exigirEmpresa(req);
  if (c.papel !== 'ADMIN') throw erro('permission-denied', 'Só quem administra a empresa liga o financiamento NexumCell.');
  const codigo = String(req.data?.codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^NXC/, '');
  if (codigo.length !== 8) throw erro('invalid-argument', 'Código inválido. Ele tem o formato NXC-XXXX-XXXX.');
  if (req.data?.concordo !== true) throw erro('failed-precondition', 'Confirme que a empresa quer enviar propostas de financiamento à NexumCell.');
  const ref = nxcMeta(c), hora = agora() - 3600e3;
  const tent = (((await ref.get()).get('tentativas') as number[]) || []).filter((t) => t > hora);
  if (tent.length >= 5) throw erro('resource-exhausted', 'Muitas tentativas na última hora. Confira o código com a NexumCell e tente de novo mais tarde.');
  await ref.set({ tentativas: [...tent, agora()] }, { merge: true });
  const emp = await c.tenantRef.get();
  const r = await nxcChamar('vincular', { codigo, empresaTid: c.tid, empresaCodigo: c.tid.startsWith('DEMO-') ? c.tid : String(emp.get('codigo') || codigoEmpresa(c.tid)), empresaNome: c.empresaNome, por: c.nome });
  if (!r?.parceiroId || !r?.token) throw nxcErro('unavailable', 'A NexumCell não confirmou a ligação. Tente de novo.');
  const token = cifrar(await chaveDaEmpresa(c.tid), String(r.token));
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(ref, { ativo: true, parceiroId: String(r.parceiroId), token, vinculadoEm: agora(), vinculadoPor: c.nome, vinculadoUid: c.uid, desligadoEm: null, tentativas: [] }, { merge: true });
    a.registrar({ operacao: 'Financiamento NexumCell ligado', uid: c.uid, nome: c.nome, papel: c.papel, alvo: 'NexumCell', depois: { parceiro: String(r.parceiroId) } });
    a.fechar();
  });
  return { ok: true, ativo: true };
});

/** Desliga a ponte (a NexumCell para de aceitar propostas desta empresa). */
export const nexumCreditoDesligar = chamada('nexumCreditoDesligar', async (req) => {
  const c = await exigirEmpresa(req);
  if (c.papel !== 'ADMIN') throw erro('permission-denied', 'Só quem administra a empresa desliga o financiamento NexumCell.');
  let avisoNexum = '';
  try { await nxcChamar('desligar', { ...(await nxcPonte(c)), por: c.nome }); }
  catch { avisoNexum = 'A NexumCell não confirmou agora, mas o DATACON parou de enviar propostas.'; }
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(nxcMeta(c), { ativo: false, token: null, desligadoEm: agora(), desligadoPor: c.nome }, { merge: true });
    a.registrar({ operacao: 'Financiamento NexumCell desligado', uid: c.uid, nome: c.nome, papel: c.papel, alvo: 'NexumCell' });
    a.fechar();
  });
  return { ok: true, aviso: avisoNexum };
});

async function nxcEnviar(c: CtxEmpresa, ref: FirebaseFirestore.DocumentReference, dados: any, consentimento: { em: number; por: string }) {
  try {
    const r = await nxcChamar('proposta', {
      ...(await nxcPonte(c)), propostaId: ref.id, empresaNome: c.empresaNome, operador: c.nome, loja: { id: dados.lojaId, nome: dados.lojaNome },
      cliente: dados.cliente, aparelho: dados.aparelho, entrada: dados.entrada, consentimento: { aceite: true, em: consentimento.em, por: consentimento.por, texto: NXC_TEXTO_AUTORIZACAO },
    });
    // a NexumCell recebeu: os dados completos saem do DATACON
    await ref.set({ ...nxcAplicar(r), dados: null, erro: '', enviadaEm: agora() }, { merge: true });
  } catch (e: any) {
    // erro de rede ou da NexumCell fora do ar: guarda cifrado por até 24 horas para reenviar; dado recusado: apaga
    const guardar = e?.rede === true;
    await ref.set({ situacao: 'NAO_ENVIADA', erro: texto(e?.message, 300), atualizadoEm: agora(), ...(guardar ? {} : { dados: null }) }, { merge: true });
  }
  return nxcSaida(await ref.get());
}

/** O caixa envia a proposta, com a autorização do cliente registrada. */
export const nexumEnviarProposta = chamada('nexumEnviarProposta', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'caixa.receber');
  const lojaId = String(d.lojaId || '');
  exigirLoja(c, lojaId);
  if (d.autorizado !== true) throw erro('failed-precondition', 'Marque que o cliente autorizou o envio dos dados à NexumCell.');
  const cl = d.cliente || {}, cpf = nxcDig(cl.cpf), nome = texto(cl.nome, 120), tel = nxcDig(cl.telefone), nasc = String(cl.nasc || '');
  if (!cpfValido(cpf)) throw erro('invalid-argument', 'CPF inválido.');
  if (nome.split(' ').filter(Boolean).length < 2) throw erro('invalid-argument', 'Informe o nome completo do cliente.');
  if (tel.length < 10 || tel.length > 13) throw erro('invalid-argument', 'Informe o WhatsApp do cliente com DDD.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nasc)) throw erro('invalid-argument', 'Informe a data de nascimento.');
  const idade = Math.floor((agora() - Date.parse(nasc + 'T12:00:00Z')) / 315576e5);
  if (!(idade >= 18 && idade <= 110)) throw erro('invalid-argument', 'O cliente precisa ter 18 anos ou mais.');
  const descricao = texto(d.aparelho?.descricao, 120), preco = Math.round((Number(d.aparelho?.preco) || 0) * 100) / 100;
  if (descricao.length < 2) throw erro('invalid-argument', 'Informe o aparelho.');
  if (!(preco > 0)) throw erro('invalid-argument', 'Informe o preço do aparelho.');
  await nxcPonte(c);
  const loja = await c.tenantRef.collection('lojas').doc(lojaId).get();
  if (!loja.exists) throw erro('not-found', 'Loja não encontrada.');
  const dados = {
    lojaId, lojaNome: String(loja.get('nome') || 'Loja'), entrada: Math.max(0, Number(d.entrada) || 0),
    cliente: { nome, cpf, nasc, telefone: tel, cidade: texto(cl.cidade, 60), renda: Math.max(0, Number(cl.renda) || 0), profissao: texto(cl.profissao, 60) },
    aparelho: { descricao, preco },
  };
  let dadosCifrados: unknown = null;
  try { dadosCifrados = cifrar(await chaveDaEmpresa(c.tid), dados); } catch { dadosCifrados = null; } // sem a chave da empresa, nada pessoal fica gravado
  const ref = nxcCol(c).doc(), consentimento = { em: agora(), por: c.nome };
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.create(ref, {
      lojaId, lojaNome: dados.lojaNome, operadorUid: c.uid, operadorNome: c.nome, clienteNome: nxcNomeCurto(nome), cpfMasc: nxcMasc(cpf), aparelho: descricao, preco,
      situacao: 'ENVIANDO', criadaEm: agora(), consentimento: { ...consentimento, texto: NXC_TEXTO_AUTORIZACAO }, dados: dadosCifrados, dadosAte: agora() + NXC_DADOS_HORAS * 3600e3,
    });
    a.registrar({ operacao: 'Proposta de financiamento enviada à NexumCell', uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: ref.id, depois: { cliente: nxcMasc(cpf), aparelho: descricao, preco, autorizacaoDoCliente: true } });
    a.fechar();
  });
  return nxcEnviar(c, ref, dados, consentimento);
});

/** Reenvia uma proposta que não chegou à NexumCell (até 24 horas depois; depois disso os dados já foram apagados). */
export const nexumReenviarProposta = chamada('nexumReenviarProposta', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'caixa.receber');
  const ref = nxcCol(c).doc(String(req.data?.id || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 40) || '-'), s = await ref.get();
  if (!s.exists) throw erro('not-found', 'Proposta não encontrada.');
  exigirLoja(c, s.get('lojaId'));
  if (s.get('situacao') !== 'NAO_ENVIADA') throw erro('failed-precondition', 'Esta proposta já chegou à NexumCell.');
  if (!s.get('dados') || Number(s.get('dadosAte')) < agora()) {
    if (s.get('dados')) await ref.set({ dados: null }, { merge: true });
    throw erro('failed-precondition', 'Os dados desta proposta já foram apagados. Faça uma proposta nova com o cliente.');
  }
  const dados = decifrar<any>(await chaveDaEmpresa(c.tid), s.get('dados'));
  return nxcEnviar(c, ref, dados, { em: Number(s.get('consentimento')?.em) || agora(), por: String(s.get('consentimento')?.por || c.nome) });
});

/** Lista as propostas (cada perfil vê o seu alcance) e atualiza as abertas com a NexumCell. */
export const nexumPropostas = chamada('nexumPropostas', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'caixa.ver');
  const lojaId = String(req.data?.lojaId || '');
  if (lojaId) exigirLoja(c, lojaId);
  const docs = (await nxcCol(c).orderBy('criadaEm', 'desc').limit(150).get()).docs.filter((d) => (lojaId ? d.get('lojaId') === lojaId : true) && (c.escopo === 'todas' || (c.escopo === 'lojas' ? c.lojas.includes(d.get('lojaId')) : d.get('operadorUid') === c.uid))).slice(0, 60);
  // dados que passaram de 24 horas sem chegar à NexumCell: apaga
  const vencidos = docs.filter((d) => d.get('dados') && Number(d.get('dadosAte')) < agora());
  if (vencidos.length) { const b = db.batch(); vencidos.forEach((d) => b.set(d.ref, { dados: null }, { merge: true })); await b.commit(); }
  const abertas = docs.filter((d) => NXC_ABERTAS.includes(d.get('situacao')) || d.get('situacao') === 'ENVIANDO');
  let aviso = '', saida: FirebaseFirestore.DocumentSnapshot[] = docs;
  const m = await nxcMeta(c).get();
  if (abertas.length && m.get('ativo') && agora() - (Number(m.get('consultaEm')) || 0) > 15000) {
    try {
      await nxcMeta(c).set({ consultaEm: agora() }, { merge: true });
      const r = await nxcChamar('status', { ...(await nxcPonte(c)), ids: abertas.map((d) => d.id) });
      const porId = new Map<string, any>(((r?.propostas as any[]) || []).map((p) => [String(p.propostaId), p]));
      const b = db.batch(); let n = 0;
      for (const d of abertas) {
        const p = porId.get(d.id);
        if (p) { b.set(d.ref, { ...nxcAplicar(p), dados: null, erro: '' }, { merge: true }); n++; }
        // ficou em "enviando" e a NexumCell não tem: não chegou (pode reenviar enquanto os dados estiverem guardados)
        else if (d.get('situacao') === 'ENVIANDO' && agora() - Number(d.get('criadaEm')) > 120000) { b.set(d.ref, { situacao: 'NAO_ENVIADA', erro: 'A proposta não chegou à NexumCell.', atualizadoEm: agora() }, { merge: true }); porId.set(d.id, null); n++; }
      }
      if (n) await b.commit();
      if (n) saida = await Promise.all(docs.map((d) => (porId.has(d.id) ? d.ref.get() : Promise.resolve(d))));
    } catch (e: any) { aviso = texto(e?.message, 200); }
  }
  return { propostas: saida.map(nxcSaida), ativo: !!m.get('ativo'), aviso };
});

/** O cliente desistiu antes do contrato: avisa a NexumCell. */
export const nexumDesistirProposta = chamada('nexumDesistirProposta', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'caixa.receber');
  const ref = nxcCol(c).doc(String(req.data?.id || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 40) || '-'), s = await ref.get();
  if (!s.exists) throw erro('not-found', 'Proposta não encontrada.');
  exigirLoja(c, s.get('lojaId'));
  const motivo = texto(req.data?.motivo, 200);
  if (s.get('situacao') === 'NAO_ENVIADA') await ref.set({ situacao: 'CANCELADA', dados: null, resposta: 'Cancelada antes de chegar à NexumCell.', atualizadoEm: agora() }, { merge: true });
  else {
    if (['CONTRATO_INICIADO', 'CANCELADA'].includes(s.get('situacao'))) throw erro('failed-precondition', s.get('situacao') === 'CANCELADA' ? 'Esta proposta já está cancelada.' : 'A NexumCell já iniciou o contrato. Para cancelar, fale com a NexumCell.');
    const r = await nxcChamar('desistir', { ...(await nxcPonte(c)), propostaId: ref.id, motivo, por: c.nome });
    await ref.set({ ...nxcAplicar(r), dados: null }, { merge: true });
  }
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    a.registrar({ operacao: 'Cliente desistiu da proposta de financiamento NexumCell', uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get('lojaId'), alvo: ref.id, motivo: motivo || null });
    a.fechar();
  });
  return nxcSaida(await ref.get());
});
