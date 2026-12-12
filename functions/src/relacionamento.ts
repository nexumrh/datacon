/**
 * Relacionamento com o cliente (fase 10 da auditoria): agenda de contatos, pós-venda automático, recuperação de clientes,
 * reclamações do consumidor com prazo e relatório de relacionamento. Tudo fica dentro da empresa (tenants/{tid}); a
 * plataforma DATACON não vê nada disto (exigirEmpresa já barra as contas da plataforma).
 * LGPD: a lista de recuperação traz só clientes que autorizaram ofertas; quem pede para não ser contatado sai das listas.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { FieldValue } from 'firebase-admin/firestore';
import { db, erro, exigirEmpresa, exigirPermissao, exigirLoja, agora, REGIAO, CtxEmpresa } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';
import { pode } from './lib/perms';

const relDIA = 864e5;
export const REL_MOTIVOS: Record<string, string> = { POS_VENDA: 'Pós-venda', RECUPERACAO: 'Recuperação de cliente', ORCAMENTO: 'Orçamento perdido', RECLAMACAO: 'Retorno de reclamação', ANIVERSARIO: 'Aniversário', OUTRO: 'Outro' };
export const REL_RESULTADOS: Record<string, string> = { FALOU_INTERESSE: 'Falou, tem interesse', FALOU_SEM_INTERESSE: 'Falou, sem interesse', SEM_RESPOSTA: 'Não atendeu', NUMERO_ERRADO: 'Número errado', COMPROU: 'Comprou', RESOLVIDO: 'Resolvido', NAO_QUER_CONTATO: 'Pediu para não ser contatado', CANCELADO: 'Contato cancelado' };
/** Canal da reclamação: [nome, prazo sugerido em dias, protocolo obrigatório]. O prazo vale o que está escrito na notificação. */
export const REL_CANAIS: Record<string, [string, number, boolean]> = {
  LOJA: ['Na loja', 5, false], TELEFONE: ['Telefone', 5, false], WHATSAPP: ['WhatsApp', 5, false], EMAIL: ['E-mail', 5, false],
  PROCON: ['Procon', 10, true], CONSUMIDOR_GOV: ['consumidor.gov.br', 10, true], RECLAME_AQUI: ['Reclame Aqui', 3, false], OUTRO: ['Outro', 5, false],
};
const REL_ABERTAS = ['ABERTA', 'EM_ANALISE', 'RESPONDIDA'];

/** Data AAAA-MM-DD de hoje no horário de Brasília. */
export function relHoje(ms: number = agora()) { return new Date(ms - 3 * 36e5).toISOString().slice(0, 10); }
export function relData(v: unknown) { const s = String(v || ''); return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) ? s : ''; }
export function relDias(de: string, ate: string) { return Math.round((Date.parse(ate) - Date.parse(de)) / relDIA); }
/** Situação do prazo de uma reclamação: dias que faltam (negativo = vencida). Respondida não conta como vencida. */
export function relPrazo(r: any, hoje: string) {
  if (!REL_ABERTAS.includes(r.status) || r.status === 'RESPONDIDA' || !r.prazoEm) return { diasParaPrazo: null, vencida: false };
  const d = relDias(hoje, r.prazoEm); return { diasParaPrazo: d, vencida: d < 0 };
}
/** O que o usuário enxerga: empresa toda, só as lojas dele, ou só o que é dele. */
export function relNoAlcance(c: CtxEmpresa, x: any, dono: string) {
  if (c.escopo === 'todas') return true;
  if (c.escopo === 'lojas') return !x.lojaId || c.lojas.includes(x.lojaId);
  return x[dono] === c.uid;
}
const relCol = (c: CtxEmpresa, n: string) => c.tenantRef.collection(n);
const relContato = (id: string, x: any) => ({ id, clienteId: x.clienteId, clienteNome: x.clienteNome, telefoneFinal: x.telefoneFinal || '', motivo: x.motivo, motivoNome: REL_MOTIVOS[x.motivo] || x.motivo, quando: x.quando, obs: x.obs || '', lojaId: x.lojaId || null, lojaNome: x.lojaNome || '', responsavelUid: x.responsavelUid, responsavelNome: x.responsavelNome, origem: x.origem || null, status: x.status, resultado: x.resultado || null, resultadoNome: x.resultado ? REL_RESULTADOS[x.resultado] : null, retorno: x.retorno || '', feitoEm: x.feitoEm || null, feitoPor: x.feitoPor || null, criadoEm: x.criadoEm });

async function relCliente(c: CtxEmpresa, id: string) {
  const s = await relCol(c, 'clientes').doc(String(id || '')).get();
  if (!s.exists || s.get('anonimizado')) throw erro('not-found', 'Cliente não encontrado.');
  if (s.get('naoContatarEm')) throw erro('failed-precondition', 'Este cliente pediu para não ser contatado.');
  return s;
}

// ------------------------------------------------------------------ agenda de contatos
export const agendarContato = chamada('agendarContato', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'clientes.cadastrar');
  const motivo = String(d.motivo || ''), quando = relData(d.quando), obs = texto(d.obs, 500);
  if (!REL_MOTIVOS[motivo]) throw erro('invalid-argument', 'Escolha o motivo do contato.');
  if (!quando) throw erro('invalid-argument', 'Informe o dia do contato.');
  if (quando < relHoje()) throw erro('invalid-argument', 'O dia do contato não pode ser no passado.');
  if (motivo === 'OUTRO' && obs.length < 5) throw erro('invalid-argument', 'Escreva o assunto do contato.');
  const cl = await relCliente(c, d.clienteId);
  const lojaId = String(d.lojaId || cl.get('lojaOrigemId') || (c.escopo !== 'todas' ? c.lojas[0] || '' : '')) || null;
  if (lojaId) exigirLoja(c, lojaId);
  let resp = { uid: c.uid, nome: c.nome };
  if (d.responsavelUid && d.responsavelUid !== c.uid) {
    if (c.escopo === 'proprio') throw erro('permission-denied', 'Você só agenda contatos para você mesmo.');
    const m = await relCol(c, 'membros').doc(String(d.responsavelUid)).get();
    if (!m.exists || m.get('status') !== 'ATIVO') throw erro('invalid-argument', 'Responsável não encontrado.');
    resp = { uid: m.id, nome: m.get('nome') || 'Usuário' };
  }
  const loja = lojaId ? await relCol(c, 'lojas').doc(lojaId).get() : null;
  const doc = { clienteId: cl.id, clienteNome: cl.get('nome'), telefoneFinal: cl.get('telefoneFinal') || '', motivo, quando, obs, lojaId, lojaNome: loja?.exists ? loja.get('nome') || '' : '', responsavelUid: resp.uid, responsavelNome: resp.nome,
    origem: d.origem && typeof d.origem === 'object' ? { tipo: texto(d.origem.tipo, 20), id: texto(d.origem.id, 60) } : null, status: 'PENDENTE', criadoEm: agora(), criadoPor: c.uid, criadoPorNome: c.nome };
  const ref = await relCol(c, 'contatosAgendados').add(doc);
  return { id: ref.id };
});

export const agendaContatos = chamada('agendaContatos', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'clientes.ver');
  const feitos = req.data?.status === 'FEITOS', hoje = relHoje();
  const s = feitos ? await relCol(c, 'contatosAgendados').where('feitoEm', '>=', agora() - 30 * relDIA).limit(500).get()
    : await relCol(c, 'contatosAgendados').where('status', '==', 'PENDENTE').limit(500).get();
  const itens = s.docs.map((x) => relContato(x.id, x.data())).filter((x) => relNoAlcance(c, x, 'responsavelUid'))
    .map((x) => ({ ...x, atrasado: !feitos && x.quando < hoje, hoje: !feitos && x.quando === hoje }))
    .sort((a, b) => (feitos ? (b.feitoEm || 0) - (a.feitoEm || 0) : a.quando.localeCompare(b.quando) || a.criadoEm - b.criadoEm));
  return { itens, hoje };
});

export const registrarContato = chamada('registrarContato', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'clientes.ver');
  const resultado = String(d.resultado || ''), obs = texto(d.obs, 1000), reagendar = relData(d.reagendarPara);
  if (!REL_RESULTADOS[resultado]) throw erro('invalid-argument', 'Escolha como foi o contato.');
  if (['CANCELADO', 'NAO_QUER_CONTATO'].includes(resultado) && obs.length < 5) throw erro('invalid-argument', 'Escreva o motivo.');
  if (reagendar && reagendar < relHoje()) throw erro('invalid-argument', 'O novo dia não pode ser no passado.');
  if (reagendar && ['NAO_QUER_CONTATO', 'CANCELADO', 'NUMERO_ERRADO'].includes(resultado)) throw erro('invalid-argument', 'Este resultado não permite agendar outro contato.');
  const ref = relCol(c, 'contatosAgendados').doc(String(d.id || ''));
  let novo: string | null = null;
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Contato não encontrado.');
    const x = s.data() as any;
    if (x.status !== 'PENDENTE') throw erro('failed-precondition', 'Este contato já foi registrado.');
    if (x.responsavelUid !== c.uid && !(pode(c.papel, 'clientes.alterar', c.overrides) && relNoAlcance(c, x, 'responsavelUid'))) throw erro('permission-denied', 'Este contato está com outra pessoa.');
    const cliRef = relCol(c, 'clientes').doc(x.clienteId), cli = resultado === 'NAO_QUER_CONTATO' ? await tx.get(cliRef) : null;
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: resultado === 'CANCELADO' ? 'CANCELADO' : 'FEITO', resultado, retorno: obs, feitoEm: agora(), feitoPor: c.nome, feitoUid: c.uid });
    if (reagendar) {
      const n = relCol(c, 'contatosAgendados').doc(); novo = n.id;
      tx.set(n, { ...x, quando: reagendar, obs: obs ? `Retorno: ${obs}`.slice(0, 500) : x.obs, origem: { tipo: 'REAGENDADO', id: ref.id }, status: 'PENDENTE', criadoEm: agora(), criadoPor: c.uid, criadoPorNome: c.nome, resultado: null, retorno: null, feitoEm: null, feitoPor: null, feitoUid: null });
    }
    // pedido de não contato (LGPD, art. 18): sai das listas e perde a autorização de ofertas
    if (cli?.exists) {
      tx.set(cliRef, { naoContatarEm: agora(), naoContatarPor: c.nome, consentimento: { marketing: false, em: agora(), por: c.uid } }, { merge: true });
      a.registrar({ operacao: 'Cliente pediu para não ser contatado', uid: c.uid, nome: c.nome, papel: c.papel, alvo: cliRef.id, motivo: obs });
    }
    a.registrar({ operacao: `Contato com cliente: ${REL_RESULTADOS[resultado]}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: x.lojaId || undefined, alvo: ref.id, depois: { motivo: x.motivo, resultado, reagendadoPara: reagendar || null } });
    a.fechar();
  });
  return { ok: true, novo };
});

// ------------------------------------------------------------------ recuperação de clientes
export const clientesRecuperar = chamada('clientesRecuperar', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'clientes.alterar');
  const dias = Math.max(60, Math.min(730, Math.floor(Number(req.data?.dias) || 120))), lim = agora() - dias * relDIA;
  const [cls, pend, perd] = await Promise.all([
    relCol(c, 'clientes').where('ultimaCompraEm', '<=', lim).orderBy('ultimaCompraEm', 'desc').limit(600).get(),
    relCol(c, 'contatosAgendados').where('status', '==', 'PENDENTE').limit(1000).get(),
    relCol(c, 'vendas').where('perdidaEm', '>=', agora() - 30 * relDIA).limit(400).get(),
  ]);
  const comContato = new Set(pend.docs.map((x) => x.get('clienteId')));
  let semAutorizacao = 0;
  const loja = (x: any) => c.escopo === 'todas' || (x.lojaOrigemId ? c.lojas.includes(x.lojaOrigemId) : false);
  const inativos = cls.docs.map((x) => ({ id: x.id, ...(x.data() as any) })).filter((x) => !x.anonimizado && !x.naoContatarEm && x.ultimaCompraEm && loja(x))
    .filter((x) => { if (x.consentimento?.marketing === true) return true; semAutorizacao++; return false; })
    .slice(0, 300).map((x) => ({ id: x.id, nome: x.nome, cpfMasc: x.cpfMasc, telefoneFinal: x.telefoneFinal || '', compras: x.compras || 0, ultimaCompraEm: x.ultimaCompraEm, diasSemComprar: Math.floor((agora() - x.ultimaCompraEm) / relDIA), contatoAgendado: comContato.has(x.id) }));
  const vistas = new Set<string>();
  const orcamentos = perd.docs.map((x) => ({ id: x.id, ...(x.data() as any) })).filter((v) => v.status === 'PERDIDA' && v.clienteId && relNoAlcance(c, v, 'vendedorUid'))
    .sort((a, b) => b.perdidaEm - a.perdidaEm).filter((v) => (vistas.has(v.clienteId) ? false : (vistas.add(v.clienteId), true)))
    .map((v) => ({ vendaId: v.id, protocolo: v.protocolo, clienteId: v.clienteId, clienteNome: v.clienteNome, total: v.total, motivo: v.motivoPerdaTexto || v.motivoPerda || 'Outro', perdidaEm: v.perdidaEm, lojaNome: v.lojaNome || '', vendedorNome: v.vendedorNome || '', contatoAgendado: comContato.has(v.clienteId) }));
  // quem pediu para não ser contatado também sai da lista de orçamentos
  const nc = orcamentos.length ? await db.getAll(...orcamentos.map((o) => relCol(c, 'clientes').doc(o.clienteId))) : [];
  const bloqueados = new Set(nc.filter((x) => x.exists && (x.get('naoContatarEm') || x.get('anonimizado'))).map((x) => x.id));
  return { dias, inativos, semAutorizacao, orcamentos: orcamentos.filter((o) => !bloqueados.has(o.clienteId)) };
});

// ------------------------------------------------------------------ reclamações do consumidor
function relReclamacao(id: string, x: any, hoje: string) {
  return { id, codigo: x.codigo, canal: x.canal, canalNome: REL_CANAIS[x.canal]?.[0] || x.canal, protocoloExterno: x.protocoloExterno || '', clienteId: x.clienteId || null, nome: x.nome, contato: x.contato || '', vendaProtocolo: x.vendaProtocolo || '',
    assunto: x.assunto, relato: x.relato, lojaId: x.lojaId || null, lojaNome: x.lojaNome || '', status: x.status, aberta: !!x.aberta, recebidaEm: x.recebidaEm, prazoEm: x.prazoEm, respondidaEm: x.respondidaEm || null, noPrazo: x.noPrazo ?? null, resposta: x.resposta || '',
    encerradaEm: x.encerradaEm || null, responsavelNome: x.responsavelNome || '', criadoEm: x.criadoEm, criadoPor: x.criadoPor, historico: (x.historico || []).slice(-50), ...relPrazo(x, hoje) };
}

export const salvarReclamacaoConsumidor = chamada('salvarReclamacaoConsumidor', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'clientes.cadastrar');
  const canal = String(d.canal || ''), hoje = relHoje();
  if (!REL_CANAIS[canal]) throw erro('invalid-argument', 'Escolha por onde a reclamação chegou.');
  const protocoloExterno = texto(d.protocoloExterno, 60), nome = texto(d.nome, 120), assunto = texto(d.assunto, 140), relato = texto(d.relato, 4000);
  const recebidaEm = relData(d.recebidaEm) || hoje, prazoEm = relData(d.prazoEm);
  if (REL_CANAIS[canal][2] && protocoloExterno.length < 3) throw erro('invalid-argument', `Informe o protocolo do ${REL_CANAIS[canal][0]}.`);
  if (recebidaEm > hoje) throw erro('invalid-argument', 'A data de recebimento não pode ser no futuro.');
  if (!prazoEm) throw erro('invalid-argument', 'Informe o prazo para responder.');
  if (prazoEm < recebidaEm) throw erro('invalid-argument', 'O prazo não pode ser antes do recebimento.');
  if (assunto.length < 5) throw erro('invalid-argument', 'Escreva o assunto.');
  if (relato.length < 15) throw erro('invalid-argument', 'Escreva o que o cliente relatou (pelo menos 15 letras).');
  let clienteId: string | null = null, nomeFinal = nome;
  if (d.clienteId) { const cl = await relCol(c, 'clientes').doc(String(d.clienteId)).get(); if (!cl.exists || cl.get('anonimizado')) throw erro('not-found', 'Cliente não encontrado.'); clienteId = cl.id; nomeFinal = nome || cl.get('nome'); }
  if (nomeFinal.length < 3) throw erro('invalid-argument', 'Informe o nome de quem reclamou.');
  const lojaId = String(d.lojaId || (c.escopo !== 'todas' ? c.lojas[0] || '' : '')) || null;
  if (lojaId) exigirLoja(c, lojaId);
  const vendaProtocolo = texto(d.vendaProtocolo, 30);
  if (vendaProtocolo) { const v = await relCol(c, 'vendas').where('protocolo', '==', vendaProtocolo).limit(1).get(); if (v.empty) throw erro('not-found', 'Venda não encontrada com este protocolo.'); }
  if (protocoloExterno) { const dup = await relCol(c, 'reclamacoesConsumidor').where('protocoloExterno', '==', protocoloExterno).limit(5).get(); if (dup.docs.some((x) => x.get('canal') === canal)) throw erro('already-exists', 'Esta reclamação já está registrada.'); }
  const loja = lojaId ? await relCol(c, 'lojas').doc(lojaId).get() : null;
  const ref = relCol(c, 'reclamacoesConsumidor').doc();
  const codigo = 'RC' + hoje.slice(2).replace(/-/g, '') + ref.id.slice(0, 4).toUpperCase();
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(ref, { codigo, canal, protocoloExterno, clienteId, nome: nomeFinal, contato: texto(d.contato, 120), vendaProtocolo, assunto, relato, lojaId, lojaNome: loja?.exists ? loja.get('nome') || '' : '', status: 'ABERTA', aberta: true, recebidaEm, prazoEm,
      responsavelUid: c.uid, responsavelNome: c.nome, criadoEm: agora(), criadoPor: c.uid, historico: [{ em: agora(), por: c.nome, evento: 'Reclamação registrada', obs: null }] });
    notificar(tx, c.tid, 'ADMIN', 'RECLAMACAO', `Reclamação ${codigo} (${REL_CANAIS[canal][0]}) registrada. Prazo: ${prazoEm.split('-').reverse().join('/')}.`, ref.id, lojaId || undefined);
    a.registrar({ operacao: 'Reclamação do consumidor registrada', uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId || undefined, alvo: codigo, depois: { canal, prazoEm } });
    a.fechar();
  });
  return { id: ref.id, codigo };
});

export const reclamacoesConsumidor = chamada('reclamacoesConsumidor', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'clientes.ver');
  const todas = req.data?.status === 'TODAS', hoje = relHoje();
  const s = todas ? await relCol(c, 'reclamacoesConsumidor').where('criadoEm', '>=', agora() - 365 * relDIA).limit(500).get() : await relCol(c, 'reclamacoesConsumidor').where('aberta', '==', true).limit(500).get();
  const itens = s.docs.map((x) => relReclamacao(x.id, x.data(), hoje)).filter((x) => relNoAlcance(c, x, 'criadoPor'))
    .sort((a, b) => Number(b.vencida) - Number(a.vencida) || (a.diasParaPrazo ?? 9999) - (b.diasParaPrazo ?? 9999) || b.criadoEm - a.criadoEm);
  return { itens, hoje };
});

export const atualizarReclamacaoConsumidor = chamada('atualizarReclamacaoConsumidor', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, acao = String(d.acao || ''), obs = texto(d.texto, 4000);
  exigirPermissao(c, acao === 'anotar' ? 'clientes.cadastrar' : 'clientes.alterar');
  if (!['anotar', 'assumir', 'prazo', 'responder', 'encerrar', 'reabrir'].includes(acao)) throw erro('invalid-argument', 'Ação inválida.');
  if (acao === 'reabrir' && !['ADMIN', 'GERENTE'].includes(c.papel)) throw erro('permission-denied', 'Só o administrador ou o gerente reabre uma reclamação.');
  const ref = relCol(c, 'reclamacoesConsumidor').doc(String(d.id || '')), hoje = relHoje();
  let saida: any = { ok: true };
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Reclamação não encontrada.');
    const x = s.data() as any;
    if (!relNoAlcance(c, x, 'criadoPor')) throw erro('permission-denied', 'Esta reclamação não está no seu alcance.');
    if (acao !== 'reabrir' && !x.aberta) throw erro('failed-precondition', 'Esta reclamação está encerrada.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const ev = (evento: string, o: string | null) => FieldValue.arrayUnion({ em: agora(), por: c.nome, evento, obs: o });
    let upd: any;
    if (acao === 'anotar') { if (obs.length < 3) throw erro('invalid-argument', 'Escreva o andamento.'); upd = { status: x.status === 'ABERTA' ? 'EM_ANALISE' : x.status, historico: ev('Andamento', obs) }; }
    else if (acao === 'assumir') upd = { responsavelUid: c.uid, responsavelNome: c.nome, status: x.status === 'ABERTA' ? 'EM_ANALISE' : x.status, historico: ev('Assumiu a reclamação', null) };
    else if (acao === 'prazo') {
      const p = relData(d.prazoEm); if (!p || p < x.recebidaEm) throw erro('invalid-argument', 'Informe um prazo válido.');
      if (obs.length < 5) throw erro('invalid-argument', 'Escreva o motivo da mudança de prazo.');
      upd = { prazoEm: p, avisoPrazo: FieldValue.delete(), historico: ev(`Prazo mudou de ${x.prazoEm} para ${p}`, obs) };
    } else if (acao === 'responder') {
      if (x.respondidaEm) throw erro('failed-precondition', 'A resposta já foi registrada.');
      if (obs.length < 15) throw erro('invalid-argument', 'Escreva a resposta dada ao cliente (pelo menos 15 letras).');
      const noPrazo = hoje <= x.prazoEm; saida = { ok: true, noPrazo };
      upd = { status: 'RESPONDIDA', resposta: obs, respondidaEm: agora(), respondidaPor: c.nome, noPrazo, historico: ev(noPrazo ? 'Resposta registrada no prazo' : 'Resposta registrada fora do prazo', obs) };
    } else if (acao === 'encerrar') {
      const r = String(d.resultado || ''); if (!['RESOLVIDA', 'NAO_RESOLVIDA'].includes(r)) throw erro('invalid-argument', 'Diga se foi resolvida ou não.');
      upd = { status: r, aberta: false, encerradaEm: agora(), encerradaPor: c.nome, historico: ev(r === 'RESOLVIDA' ? 'Encerrada: resolvida' : 'Encerrada: não resolvida', obs || null) };
    } else {
      if (x.aberta) throw erro('failed-precondition', 'Esta reclamação já está aberta.');
      if (obs.length < 5) throw erro('invalid-argument', 'Escreva por que está reabrindo.');
      upd = { status: 'EM_ANALISE', aberta: true, encerradaEm: null, historico: ev('Reabriu a reclamação', obs) };
    }
    tx.update(ref, { ...upd, atualizadoEm: agora() });
    a.registrar({ operacao: `Reclamação do consumidor: ${acao}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: x.lojaId || undefined, alvo: x.codigo, antes: { status: x.status }, depois: { status: upd.status || x.status } });
    a.fechar();
  });
  return saida;
});

// ------------------------------------------------------------------ relatório de relacionamento
export function relResumoContatos(itens: any[]) {
  const porResultado: Record<string, number> = {}, porMotivo: Record<string, { feitos: number; comprou: number }> = {}, porPessoa: Record<string, { nome: string; feitos: number; comprou: number }> = {};
  let feitos = 0, comprou = 0;
  for (const x of itens) {
    if (x.status !== 'FEITO') continue;
    feitos++; if (x.resultado === 'COMPROU') comprou++;
    porResultado[x.resultado] = (porResultado[x.resultado] || 0) + 1;
    const m = (porMotivo[x.motivo] ||= { feitos: 0, comprou: 0 }); m.feitos++; if (x.resultado === 'COMPROU') m.comprou++;
    const p = (porPessoa[x.feitoUid || x.responsavelUid] ||= { nome: x.feitoPor || x.responsavelNome, feitos: 0, comprou: 0 }); p.feitos++; if (x.resultado === 'COMPROU') p.comprou++;
  }
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
  return { feitos, comprou, conversao: pct(comprou, feitos),
    porResultado: Object.entries(porResultado).map(([k, n]) => ({ resultado: REL_RESULTADOS[k] || k, quantidade: n })).sort((a, b) => b.quantidade - a.quantidade),
    porMotivo: Object.entries(porMotivo).map(([k, v]) => ({ motivo: REL_MOTIVOS[k] || k, ...v, conversao: pct(v.comprou, v.feitos) })).sort((a, b) => b.feitos - a.feitos),
    porPessoa: Object.values(porPessoa).sort((a, b) => b.feitos - a.feitos).slice(0, 30) };
}
export function relResumoReclamacoes(itens: any[], hoje: string) {
  const resp = itens.filter((x) => x.respondidaEm), noPrazo = resp.filter((x) => x.noPrazo === true).length;
  const horas = resp.map((x) => (x.respondidaEm - x.criadoEm) / 36e5).filter((h) => h >= 0);
  const porCanal: Record<string, number> = {};
  itens.forEach((x) => { porCanal[x.canal] = (porCanal[x.canal] || 0) + 1; });
  return { recebidas: itens.length, respondidas: resp.length, respondidasNoPrazo: noPrazo, pctNoPrazo: resp.length ? Math.round((noPrazo / resp.length) * 1000) / 10 : null,
    tempoMedioRespostaHoras: horas.length ? Math.round((horas.reduce((s, h) => s + h, 0) / horas.length) * 10) / 10 : null,
    resolvidas: itens.filter((x) => x.status === 'RESOLVIDA').length, naoResolvidas: itens.filter((x) => x.status === 'NAO_RESOLVIDA').length,
    vencidasAgora: itens.filter((x) => relPrazo(x, hoje).vencida).length,
    porCanal: Object.entries(porCanal).map(([k, n]) => ({ canal: REL_CANAIS[k]?.[0] || k, quantidade: n })).sort((a, b) => b.quantidade - a.quantidade) };
}

export const relatorioRelacionamento = chamada('relatorioRelacionamento', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'relatorios.ver');
  const dias = [7, 30, 90, 180, 365].includes(Number(req.data?.dias)) ? Number(req.data.dias) : 30, de = agora() - dias * relDIA, hoje = relHoje();
  const lojaId = String(req.data?.lojaId || '');
  if (lojaId) exigirLoja(c, lojaId);
  const filtro = (x: any) => (c.escopo === 'todas' || (x.lojaId && c.lojas.includes(x.lojaId))) && (!lojaId || x.lojaId === lojaId);
  const [ct, pend, rc] = await Promise.all([
    relCol(c, 'contatosAgendados').where('feitoEm', '>=', de).limit(3000).get(),
    relCol(c, 'contatosAgendados').where('status', '==', 'PENDENTE').limit(3000).get(),
    relCol(c, 'reclamacoesConsumidor').where('criadoEm', '>=', de).limit(1000).get(),
  ]);
  const contatos = ct.docs.map((x) => x.data()).filter(filtro), pendentes = pend.docs.map((x) => x.data()).filter(filtro);
  // recuperados: contato de recuperação ou de orçamento seguido de compra do mesmo cliente
  const alvo = contatos.filter((x: any) => x.status === 'FEITO' && ['RECUPERACAO', 'ORCAMENTO'].includes(x.motivo)).slice(0, 300);
  const cls = alvo.length ? await db.getAll(...[...new Set(alvo.map((x: any) => x.clienteId))].map((id) => relCol(c, 'clientes').doc(id))) : [];
  const ult: Record<string, number> = Object.fromEntries(cls.filter((x) => x.exists).map((x) => [x.id, Number(x.get('ultimaCompraEm') || 0)]));
  const recuperados = new Set(alvo.filter((x: any) => (ult[x.clienteId] || 0) > x.feitoEm).map((x: any) => x.clienteId)).size;
  return { dias, contatos: { ...relResumoContatos(contatos), pendentes: pendentes.length, atrasados: pendentes.filter((x: any) => x.quando < hoje).length, tentativasRecuperacao: new Set(alvo.map((x: any) => x.clienteId)).size, recuperados },
    reclamacoes: relResumoReclamacoes(rc.docs.map((x) => x.data()).filter(filtro), hoje) };
});

// ------------------------------------------------------------------ pós-venda automático
export const salvarConfigRelacionamento = chamada('salvarConfigRelacionamento', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'configuracoes.alterar');
  const cfg = { posVendaAtivo: d.posVendaAtivo === true, posVendaDias: Math.max(2, Math.min(60, Math.floor(Number(d.posVendaDias) || 7))) };
  await db.runTransaction(async (tx) => {
    const t = await tx.get(c.tenantRef), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(c.tenantRef, { 'config.relacionamento': cfg });
    a.registrar({ operacao: 'Pós-venda automático alterado', uid: c.uid, nome: c.nome, papel: c.papel, antes: t.get('config')?.relacionamento || null, depois: cfg });
    a.fechar();
  });
  return cfg;
});

/** Contatos de pós-venda das vendas pagas há N dias (uma vez por venda) e avisos de prazo das reclamações. */
export async function relDiarioEmpresa(t: FirebaseFirestore.DocumentSnapshot, ms: number = agora()) {
  const cfg = t.get('config')?.relacionamento || {}, hoje = relHoje(ms), lote = db.batch(); let n = 0, posVenda = 0, avisos = 0;
  if (cfg.posVendaAtivo === true) {
    const dias = Math.max(2, Math.min(60, Number(cfg.posVendaDias) || 7)), fim = ms - dias * relDIA, ini = fim - relDIA;
    const vs = (await t.ref.collection('vendas').where('pagaEm', '>=', ini).where('pagaEm', '<', fim).limit(500).get()).docs.filter((v) => v.get('status') === 'PAGA' && v.get('clienteId') && v.get('tipo') !== 'ORCAMENTO');
    const refs = vs.map((v) => t.ref.collection('contatosAgendados').doc('pv_' + v.id));
    const ja = refs.length ? await db.getAll(...refs) : [];
    const cls = vs.length ? await db.getAll(...vs.map((v) => t.ref.collection('clientes').doc(v.get('clienteId')))) : [];
    vs.forEach((v, i) => {
      const cl = cls[i];
      if (ja[i]?.exists || !cl?.exists || cl.get('anonimizado') || cl.get('naoContatarEm')) return;
      lote.set(refs[i], { clienteId: cl.id, clienteNome: cl.get('nome'), telefoneFinal: cl.get('telefoneFinal') || '', motivo: 'POS_VENDA', quando: hoje, obs: `Compra ${v.get('protocolo') || ''} de ${relHoje(v.get('pagaEm'))}: perguntar se está tudo certo com o produto.`.trim(), lojaId: v.get('lojaId') || null, lojaNome: v.get('lojaNome') || '',
        responsavelUid: v.get('vendedorUid') || null, responsavelNome: v.get('vendedorNome') || 'Equipe da loja', origem: { tipo: 'VENDA', id: v.id }, status: 'PENDENTE', criadoEm: ms, criadoPor: 'SISTEMA', criadoPorNome: 'Pós-venda automático' });
      n++; posVenda++;
    });
  }
  const rcs = await t.ref.collection('reclamacoesConsumidor').where('aberta', '==', true).limit(500).get();
  for (const r of rcs.docs) {
    const p = relPrazo(r.data(), hoje); if (p.diasParaPrazo === null) continue;
    const marco = p.vencida ? 'vencido' : p.diasParaPrazo <= 2 ? '2' : null;
    if (!marco || r.get('avisoPrazo') === marco) continue;
    const txt = marco === 'vencido' ? `Reclamação ${r.get('codigo')} (${REL_CANAIS[r.get('canal')]?.[0] || ''}) passou do prazo de resposta (${String(r.get('prazoEm')).split('-').reverse().join('/')}).` : `Reclamação ${r.get('codigo')}: ${p.diasParaPrazo === 0 ? 'o prazo vence hoje' : `faltam ${p.diasParaPrazo} dia(s) para o prazo`}.`;
    lote.create(t.ref.collection('notificacoes').doc(), { para: 'LOJA', lojaId: r.get('lojaId') || null, tipo: 'RECLAMACAO_PRAZO', texto: txt, ref: r.id, lida: false, em: ms });
    lote.create(t.ref.collection('notificacoes').doc(), { para: 'ADMIN', lojaId: r.get('lojaId') || null, tipo: 'RECLAMACAO_PRAZO', texto: txt, ref: r.id, lida: false, em: ms });
    lote.update(r.ref, { avisoPrazo: marco }); n++; avisos++;
  }
  if (n) await lote.commit();
  return { posVenda, avisos };
}

export const relacionamentoDiario = onSchedule({ schedule: '40 7 * * *', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  const ts = await db.collection('tenants').where('situacao', '==', 'ATIVA').get();
  for (const t of ts.docs) { try { await relDiarioEmpresa(t); } catch (e) { console.error('relacionamentoDiario', t.id, (e as Error)?.message); } }
});
