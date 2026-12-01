/**
 * SUPORTE DATACON (itens 7 e 37). Fluxo: o usuário abre o chamado → o sistema gera o protocolo → a assistente responde
 * pela base de ajuda → se não resolver, vai para o atendimento humano, encaminhado ao CRM de suporte da NexumCell
 * (quando a integração está configurada) → a equipe responde pelo CRM (ou pelo painel da plataforma) → a resposta
 * volta ao DATACON → o usuário é notificado.
 *
 * Privacidade: o chamado leva só o que a pessoa escreveu, o nome dela, o papel, a empresa e a loja. Nenhum dado de
 * cliente, venda ou financeiro é anexado. A plataforma lê os chamados, nunca os dados da empresa.
 * Os chamados ficam em suporteChamados/{id} (fora das empresas) com o tid: a empresa vê os dela, a plataforma vê todos.
 */
import { createHmac } from 'node:crypto';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { FieldValue } from 'firebase-admin/firestore';
import { db, erro, exigirEmpresa, exigirPermissao, exigirPlataforma, agora, REGIAO, CtxEmpresa } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';
import { pode } from './lib/perms';
import { respostaAutomatica, CATEGORIAS_SUPORTE, ARTIGOS } from './lib/ajuda';
import { codigoEmpresa } from './lib/valida';
import { cifrar, decifrar } from './lib/cifra';
import { chaveDaPlataforma } from './chaves';

const CH = db.collection('suporteChamados');
const CFG = db.collection('plataforma').doc('integracaoCrm');
const MAX_MSGS = 300;
type Botao = { id: string; t: string };
type Msg = { de: 'user' | 'bot' | 'atendente' | 'interno'; t: string; em: number; por: string; crm?: boolean; botoes?: Botao[] };

// ---------------------------------------------------------------------------- chat (igual ao da NexumCell e do NEXUM RH)
// O assistente responde primeiro, pelos assuntos do menu e pela base de ajuda; o atendente humano entra só em último caso.
const MENU_CHAT: Botao[] = [
  { id: 'venda', t: 'Fazer uma venda' }, { id: 'caixa', t: 'Caixa e pagamento' }, { id: 'estoque', t: 'Estoque e IMEI' }, { id: 'cliente', t: 'Cadastro de cliente' },
  { id: 'acesso', t: 'Acesso e senha' }, { id: 'metas', t: 'Minhas Metas e comissões' }, { id: 'troca', t: 'Troca e devolução' }, { id: 'cancelar', t: 'Cancelar uma venda' },
  { id: 'erro', t: 'Erro no sistema' }, { id: 'outro', t: 'Outro assunto' }, { id: 'atendente', t: 'Falar com um atendente' },
];
const OPCOES: Record<string, { categoria: string; artigo?: string; pede?: string }> = {
  venda: { categoria: 'FUNCIONALIDADE', artigo: 'venda' }, caixa: { categoria: 'FUNCIONALIDADE', artigo: 'caixa' }, estoque: { categoria: 'FUNCIONALIDADE', artigo: 'estoque' },
  cliente: { categoria: 'CADASTRO', pede: 'Qual é a dúvida sobre o cadastro do cliente? (Não escreva CPF nem telefone do cliente aqui.)' }, acesso: { categoria: 'LOGIN', artigo: 'login' },
  metas: { categoria: 'FUNCIONALIDADE', artigo: 'metas' }, troca: { categoria: 'FUNCIONALIDADE', artigo: 'devolucao' }, cancelar: { categoria: 'CANCELAMENTO', artigo: 'cancelamento' },
  erro: { categoria: 'PROBLEMA', pede: 'Descreva o erro: em qual tela aconteceu, o que você tocou e a mensagem que apareceu.' },
  outro: { categoria: 'OUTRO', pede: 'Pode escrever a sua dúvida (ex.: “como faço uma venda?”, “como abro o caixa?”).' },
};
const BOTOES_AJUDA: Botao[] = [{ id: 'resolvido', t: 'Resolveu' }, { id: 'atendente', t: 'Não resolveu, falar com um atendente' }, { id: 'menu', t: 'Outro assunto' }];
const FRASE_HUMANO = 'Sua solicitação precisa de detalhamentos mais precisos, então vou chamar um atendente.';
const ASSISTENTE = 'Assistente DATACON';
const msgHumano = (protocolo: string): Msg => ({ de: 'bot', t: `${FRASE_HUMANO}\n\nSeu protocolo é ${protocolo}. Um atendente responde por aqui, mesmo se você fechar e abrir o chat.`, em: agora() + 1, por: ASSISTENTE });
const pedeHumano = (t: string) => /(falar|chamar|quero|preciso).{0,15}(atendente|humano|pessoa|suporte)/.test(t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());

const ehDono = (c: CtxEmpresa, ch: FirebaseFirestore.DocumentSnapshot) => ch.get('uid') === c.uid;
/** Quem pode mexer no chamado dentro da empresa: quem abriu, ou o suporte interno/administrador (suporte.alterar). */
function exigirChamado(c: CtxEmpresa, ch: FirebaseFirestore.DocumentSnapshot) {
  if (!ch.exists || ch.get('tid') !== c.tid) throw erro('not-found', 'Chamado não encontrado.');
  if (!ehDono(c, ch) && !pode(c.papel, 'suporte.alterar', c.overrides)) throw erro('permission-denied', 'Este chamado é de outra pessoa.');
}

// ------------------------------------------------------------------------------------------------ integração CRM

async function configCrm() {
  const s = await CFG.get();
  if (!s.get('ativo') || !s.get('url') || !s.get('segredo')) return null;
  return { url: String(s.get('url')), segredo: decifrar<string>(await chaveDaPlataforma(), s.get('segredo')) };
}
/** Chamada assinada ao servidor da NexumCell (HMAC-SHA256 de "ts.corpo", válida por 5 minutos). */
async function crm(cfg: { url: string; segredo: string }, corpo: any) {
  const raw = JSON.stringify({ origem: 'DATACON', ...corpo }), ts = String(Date.now());
  const r = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Datacon-Ts': ts, 'X-Datacon-Assinatura': createHmac('sha256', cfg.segredo).update(`${ts}.${raw}`).digest('hex') }, body: raw, signal: AbortSignal.timeout(15000) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.erro || `HTTP ${r.status}`);
  return j;
}
const resumo = (d: any) => ({ id: d.id, protocolo: d.protocolo, empresa: d.empresaNome, loja: d.lojaNome || '', nome: d.nome, papel: d.papel, categoria: CATEGORIAS_SUPORTE[d.categoria] || d.categoria, assunto: d.assunto });

/** Envia ao CRM sem travar o usuário: se falhar, fica marcado e a rotina tenta de novo. */
async function encaminhar(id: string, acao: 'abrir' | 'mensagem' | 'equipe' | 'concluir' | 'avaliar', extra: any = {}) {
  const cfg = await configCrm(); if (!cfg) return;
  const ref = CH.doc(id);
  try {
    const d: any = { id, ...(await ref.get()).data() };
    await crm(cfg, acao === 'abrir' ? { acao: 'abrir', chamado: resumo(d), msgs: d.msgs } : { acao, id, ...extra });
    await ref.update({ 'crm.ativo': true, 'crm.erro': null, ...(acao === 'abrir' ? { 'crm.abertoEm': agora(), 'crm.idx': 0 } : {}) });
  } catch (e: any) {
    await ref.update({ 'crm.erro': String(e?.message || e).slice(0, 200), 'crm.pendente': FieldValue.arrayUnion(acao === 'abrir' ? 'abrir' : `${acao}:${agora()}`), ...(acao === 'abrir' ? { 'crm.ativo': false } : {}) });
  }
}

/**
 * Busca no CRM as respostas novas dos chamados em atendimento humano.
 * O CRM devolve as mensagens do atendimento; o que veio do DATACON vem marcado (dc) e é ignorado.
 */
export async function sincronizarCrm(ids?: string[]) {
  const cfg = await configCrm(); if (!cfg) return { sincronizados: 0 };
  const docs = ids ? (await Promise.all(ids.map((i) => CH.doc(i).get()))).filter((d) => d.exists) : (await CH.where('status', '==', 'HUMANO').limit(200).get()).docs;
  // primeiro reabre no CRM o que falhou ao abrir
  for (const d of docs) if (!d.get('crm.ativo')) await encaminhar(d.id, 'abrir');
  const ativos = docs.filter((d) => d.get('crm.ativo') || ids);
  if (!ativos.length) return { sincronizados: 0 };
  const r = await crm(cfg, { acao: 'novidades', ids: ativos.map((d) => d.id) });
  let n = 0;
  for (const x of r.chamados || []) {
    const ref = CH.doc(String(x.id));
    await db.runTransaction(async (tx) => {
      const s = await tx.get(ref); if (!s.exists) return;
      const idx = Number(s.get('crm.idx')) || 0, todas: any[] = Array.isArray(x.msgs) ? x.msgs : [];
      const novas: Msg[] = todas.slice(idx).filter((m) => !m.dc && m.tipo !== 'nota' && (m.de === 'atendente' || m.de === 'bot') && m.t)
        .map((m) => ({ de: 'atendente', t: String(m.t).slice(0, 4000), em: Number(m.em) || agora(), por: m.de === 'bot' ? 'Suporte DATACON' : `Suporte DATACON · ${String(m.por || 'Equipe').split(' ')[0]}`, crm: true }));
      const concluido = x.status === 'CONCLUIDO' && s.get('status') !== 'CONCLUIDO';
      if (!novas.length && !concluido && idx === todas.length) return;
      const tid = s.get('tid'), uid = s.get('uid');
      tx.update(ref, {
        'crm.idx': todas.length, 'crm.ultimoSync': agora(), 'crm.erro': null, atualizadoEm: agora(),
        ...(novas.length ? { msgs: [...(s.get('msgs') || []), ...novas].slice(-MAX_MSGS), naoLidoUsuario: true } : {}),
        ...(concluido ? { status: 'CONCLUIDO', concluidoEm: agora(), concluidoPor: 'Suporte DATACON' } : {}),
      });
      if (novas.length) notificar(tx, tid, uid, 'CHAMADO_RESPONDIDO', `Chamado ${s.get('protocolo')} respondido pelo Suporte DATACON.`, ref.id);
      else if (concluido) notificar(tx, tid, uid, 'CHAMADO_RESPONDIDO', `Chamado ${s.get('protocolo')} concluído pelo Suporte DATACON. Avalie o atendimento.`, ref.id);
      n++;
    });
  }
  return { sincronizados: n };
}

export const suporteSincronizarCrm = onSchedule({ schedule: 'every 2 minutes', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  if (!(await CH.where('status', '==', 'HUMANO').limit(1).get()).size) return;
  await sincronizarCrm().catch((e) => console.error('sincronizarCrm', e));
});

// ------------------------------------------------------------------------------------------------ usuário

export const abrirChamado = chamada('abrirChamado', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'suporte.cadastrar');
  const inicio = d.inicio === true;
  const categoria = d.categoria in CATEGORIAS_SUPORTE ? d.categoria : 'OUTRO', assunto = inicio ? 'Atendimento pelo chat' : texto(d.assunto, 120), msg = inicio ? '' : texto(d.mensagem, 4000);
  if (!assunto || (!msg && !inicio)) throw erro('invalid-argument', 'Escreva o assunto e a mensagem.');
  // mesmo índice da lista (uid + criadoEm decrescente): os 10 últimos chamados, contando os da última hora
  if ((await CH.where('uid', '==', c.uid).orderBy('criadoEm', 'desc').limit(10).get()).docs.filter((x) => Number(x.get('criadoEm')) >= agora() - 3600e3).length >= 10) throw erro('resource-exhausted', 'Você já abriu muitos chamados na última hora. Continue nos que estão abertos.');
  let lojaId: string | null = null, lojaNome: string | null = null;
  if (d.lojaId) { if (c.escopo !== 'todas' && !c.lojas.includes(String(d.lojaId))) throw erro('permission-denied', 'Loja não autorizada.'); const l = await c.tenantRef.collection('lojas').doc(String(d.lojaId)).get(); if (l.exists) { lojaId = l.id; lojaNome = l.get('nome'); } }
  // respostas automáticas primeiro; cancelamento e problema técnico vão direto para a equipe
  const direto = !inicio && (categoria === 'CANCELAMENTO' || d.atendente === true);
  const auto = direto || inicio ? null : respostaAutomatica(`${assunto} ${msg}`);
  const ano = new Date(agora() - 3 * 3600e3).getUTCFullYear(), ref = CH.doc(), cont = db.collection('plataforma').doc('contadores');
  const msgs: Msg[] = inicio ? [] : [{ de: 'user', t: msg, em: agora(), por: c.nome }];
  if (auto) msgs.push({ de: 'bot', t: auto.texto, em: agora() + 1, por: ASSISTENTE, botoes: BOTOES_AJUDA });
  else if (!direto && !inicio) msgs.push({ de: 'bot', t: 'Não encontrei uma resposta pronta para isso. Estou passando para a equipe do Suporte DATACON.', em: agora() + 1, por: ASSISTENTE });
  const humano = !auto && !inicio;
  const protocolo = await db.runTransaction(async (tx) => {
    const k = await tx.get(cont), n = (Number(k.get(`suporte_${ano}`)) || 0) + 1, p = `${ano}${String(n).padStart(6, '0')}`;
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(cont, { [`suporte_${ano}`]: n }, { merge: true });
    if (inicio) msgs.push({ de: 'bot', t: `Olá, ${c.nome.split(' ')[0]}! Seja bem-vindo(a) ao atendimento do DATACON.\nSeu protocolo é ${p}.\n\nComo posso ajudar?`, em: agora(), por: ASSISTENTE, botoes: MENU_CHAT });
    tx.create(ref, { protocolo: p, tid: c.tid, empresaCodigo: codigoEmpresa(c.tid), empresaNome: c.empresaNome, origemChat: inicio, lojaId, lojaNome, uid: c.uid, nome: c.nome, papel: c.papel, categoria, assunto,
      referencia: texto(d.referencia, 40) || null, status: humano ? 'HUMANO' : 'BOT', msgs, artigos: auto?.artigos || [], criadoEm: agora(), atualizadoEm: agora(),
      ...(humano ? { encaminhadoEm: agora(), naoLidoEquipe: true } : {}), naoLidoUsuario: false, crm: { ativo: false, idx: 0 } });
    if (categoria === 'CANCELAMENTO') notificar(tx, c.tid, 'ADMIN', 'CANCELAMENTO_SOLICITADO', `${c.nome} abriu a solicitação de cancelamento ${p} no Suporte DATACON${d.referencia ? ` (ref. ${texto(d.referencia, 40)})` : ''}.`, ref.id);
    if (!inicio) a.registrar({ operacao: 'Chamado aberto no Suporte DATACON', uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: p, depois: { categoria, assunto } });
    a.fechar();
    return p;
  });
  if (humano) await encaminhar(ref.id, 'abrir');
  return { id: ref.id, protocolo, status: humano ? 'HUMANO' : 'BOT' };
});

/** Botões do chat: assunto do menu, "outro assunto" e "falar com um atendente". */
export const opcaoChamado = chamada('opcaoChamado', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, opcao = String(d.opcao || ''), ref = CH.doc(String(d.id || ''));
  exigirPermissao(c, 'suporte.cadastrar');
  const rotulo = MENU_CHAT.find((b) => b.id === opcao)?.t || (opcao === 'menu' ? 'Outro assunto' : '');
  if (!rotulo) throw erro('invalid-argument', 'Opção inválida.');
  const r = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); exigirChamado(c, s);
    if (!ehDono(c, s)) throw erro('permission-denied', 'Este chamado é de outra pessoa.');
    if (s.get('status') !== 'BOT') throw erro('failed-precondition', 'O chamado já está com um atendente ou foi concluído.');
    const msgs: Msg[] = [{ de: 'user', t: rotulo, em: agora(), por: c.nome }], up: any = { atualizadoEm: agora() };
    if (opcao === 'atendente') { msgs.push(msgHumano(s.get('protocolo'))); Object.assign(up, { status: 'HUMANO', encaminhadoEm: agora(), naoLidoEquipe: true }); }
    else if (opcao === 'menu') msgs.push({ de: 'bot', t: 'Certo! Sobre o que você quer falar?', em: agora() + 1, por: ASSISTENTE, botoes: MENU_CHAT });
    else {
      const o = OPCOES[opcao], art = o.artigo ? ARTIGOS.find((x) => x.id === o.artigo) : null;
      Object.assign(up, { categoria: o.categoria, ...(s.get('assunto') === 'Atendimento pelo chat' ? { assunto: rotulo } : {}) });
      msgs.push(art ? { de: 'bot', t: `${art.titulo}\n${art.texto}\n\nIsso resolveu?`, em: agora() + 1, por: ASSISTENTE, botoes: BOTOES_AJUDA }
        : { de: 'bot', t: o.pede || 'Pode escrever.', em: agora() + 1, por: ASSISTENTE, botoes: [{ id: 'menu', t: 'Outro assunto' }] });
      if (o.categoria === 'CANCELAMENTO') notificar(tx, c.tid, 'ADMIN', 'CANCELAMENTO_SOLICITADO', `${c.nome} pediu ajuda para cancelar uma venda pelo chat (protocolo ${s.get('protocolo')}).`, ref.id);
    }
    tx.update(ref, { ...up, msgs: [...(s.get('msgs') || []), ...msgs].slice(-MAX_MSGS) });
    return up.status === 'HUMANO';
  });
  if (r) await encaminhar(ref.id, 'abrir');
  return { ok: true };
});

export const mensagemChamado = chamada('mensagemChamado', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, t = texto(d.texto, 4000);
  exigirPermissao(c, 'suporte.cadastrar');
  if (!t) throw erro('invalid-argument', 'Escreva a mensagem.');
  const ref = CH.doc(String(d.id || ''));
  const r = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); exigirChamado(c, s);
    if (s.get('status') === 'CONCLUIDO' && agora() - (s.get('concluidoEm') || 0) > 7 * 864e5) throw erro('failed-precondition', 'Chamado concluído há mais de 7 dias. Abra um novo.');
    const interno = !ehDono(c, s); // suporte interno da empresa respondendo um colega
    const msgs: Msg[] = [{ de: interno ? 'interno' : 'user', t, em: agora(), por: interno ? `${c.nome} (suporte interno)` : c.nome }];
    let status = s.get('status') === 'CONCLUIDO' ? 'HUMANO' : s.get('status');
    if (status === 'BOT' && !interno) {
      const auto = pedeHumano(t) ? null : respostaAutomatica(t);
      msgs.push(auto ? { de: 'bot', t: auto.texto, em: agora() + 1, por: ASSISTENTE, botoes: BOTOES_AJUDA } : msgHumano(s.get('protocolo')));
      if (!auto) status = 'HUMANO';
    }
    tx.update(ref, { msgs: [...(s.get('msgs') || []), ...msgs].slice(-MAX_MSGS), status, atualizadoEm: agora(), ...(status === 'HUMANO' ? { naoLidoEquipe: !interno || s.get('naoLidoEquipe') } : {}),
      ...(status === 'HUMANO' && s.get('status') !== 'HUMANO' ? { encaminhadoEm: agora(), concluidoEm: null } : {}),
      ...(interno ? { naoLidoUsuario: true } : {}) });
    if (interno) notificar(tx, c.tid, s.get('uid'), 'CHAMADO_RESPONDIDO', `Chamado ${s.get('protocolo')} respondido pelo suporte interno da empresa.`, ref.id);
    return { antes: s.get('status'), status, interno, crmAtivo: !!s.get('crm.ativo') };
  });
  if (r.status === 'HUMANO' && !r.interno) await encaminhar(ref.id, r.antes === 'HUMANO' && r.crmAtivo ? 'mensagem' : 'abrir', { texto: t, por: c.nome, em: agora() });
  return { status: r.status };
});

export const pedirAtendente = chamada('pedirAtendente', async (req) => {
  const c = await exigirEmpresa(req), ref = CH.doc(String(req.data?.id || ''));
  exigirPermissao(c, 'suporte.cadastrar');
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); exigirChamado(c, s);
    if (s.get('status') !== 'BOT') throw erro('failed-precondition', 'O chamado já está com a equipe ou foi concluído.');
    tx.update(ref, { status: 'HUMANO', encaminhadoEm: agora(), naoLidoEquipe: true, atualizadoEm: agora(), msgs: [...(s.get('msgs') || []), { de: 'bot', t: 'Certo. Passei o seu chamado para a equipe do Suporte DATACON. Você recebe uma notificação quando responderem.', em: agora(), por: 'Assistente DATACON' }].slice(-MAX_MSGS) });
  });
  await encaminhar(ref.id, 'abrir');
  return { ok: true };
});

export const concluirChamado = chamada('concluirChamado', async (req) => {
  const c = await exigirEmpresa(req), ref = CH.doc(String(req.data?.id || ''));
  exigirPermissao(c, 'suporte.cadastrar');
  const r = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); exigirChamado(c, s);
    if (s.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'Chamado já concluído.');
    tx.update(ref, { status: 'CONCLUIDO', concluidoEm: agora(), concluidoPor: c.nome, resolvidoPelaAssistente: s.get('status') === 'BOT', atualizadoEm: agora() });
    return { crm: !!s.get('crm.ativo') };
  });
  if (r.crm) await encaminhar(ref.id, 'concluir', { por: c.nome });
  return { ok: true };
});

export const avaliarChamado = chamada('avaliarChamado', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, ref = CH.doc(String(d.id || '')), nota = Math.round(Number(d.nota));
  if (!(nota >= 1 && nota <= 5)) throw erro('invalid-argument', 'Escolha uma nota de 1 a 5.');
  const r = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.get('tid') !== c.tid || !ehDono(c, s)) throw erro('permission-denied', 'Só quem abriu avalia o chamado.');
    if (s.get('status') !== 'CONCLUIDO') throw erro('failed-precondition', 'A avaliação abre quando o chamado for concluído.');
    if (s.get('avaliacao')) throw erro('already-exists', 'Chamado já avaliado.');
    const avaliacao = { nota, resolvido: d.resolvido === undefined ? null : !!d.resolvido, comentario: texto(d.comentario, 500), em: agora() };
    tx.update(ref, { avaliacao });
    return { crm: !!s.get('crm.ativo'), avaliacao };
  });
  if (r.crm) await encaminhar(ref.id, 'avaliar', { ...r.avaliacao, avaliador: c.nome });
  return { ok: true };
});

/** Atualiza na hora as respostas do CRM do chamado aberto na tela. */
export const atualizarChamado = chamada('atualizarChamado', async (req) => {
  const c = await exigirEmpresa(req), s = await CH.doc(String(req.data?.id || '')).get();
  exigirChamado(c, s);
  if (s.get('status') === 'HUMANO' && s.get('crm.ativo')) await sincronizarCrm([s.id]).catch(() => null);
  if (ehDono(c, s) && s.get('naoLidoUsuario')) await s.ref.update({ naoLidoUsuario: false });
  return { ok: true };
});

// ------------------------------------------------------------------------------------------------ plataforma

export const responderChamadoPlataforma = chamada('responderChamadoPlataforma', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {}, ref = CH.doc(String(d.id || '')), t = texto(d.texto, 4000);
  if (!t && !d.concluir) throw erro('invalid-argument', 'Escreva a resposta.');
  const r = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
    const aP = await prepararAuditoria(db, tx, 'plataforma');
    const msgs = t ? [{ de: 'atendente', t, em: agora(), por: `Suporte DATACON · ${p.nome.split(' ')[0]}` }] : [];
    tx.update(ref, { msgs: [...(s.get('msgs') || []), ...msgs].slice(-MAX_MSGS), naoLidoEquipe: false, atualizadoEm: agora(), ...(msgs.length ? { naoLidoUsuario: true } : {}),
      ...(d.concluir ? { status: 'CONCLUIDO', concluidoEm: agora(), concluidoPor: `Suporte DATACON · ${p.nome}` } : { status: s.get('status') === 'BOT' ? 'HUMANO' : s.get('status') }) });
    notificar(tx, s.get('tid'), s.get('uid'), 'CHAMADO_RESPONDIDO', `Chamado ${s.get('protocolo')} ${d.concluir && !t ? 'concluído' : 'respondido'} pelo Suporte DATACON.`, ref.id);
    aP.registrar({ operacao: d.concluir ? 'Chamado respondido e concluído' : 'Chamado respondido', uid: p.uid, nome: p.nome, papel: p.papel, alvo: s.get('protocolo'), depois: { empresa: s.get('empresaNome') } });
    aP.fechar();
    return { crm: !!s.get('crm.ativo') };
  });
  if (r.crm && t) await encaminhar(ref.id, 'equipe', { texto: t, por: p.nome });
  if (r.crm && d.concluir) await encaminhar(ref.id, 'concluir', { por: p.nome });
  return { ok: true };
});

export const marcarChamadoLidoPlataforma = chamada('marcarChamadoLidoPlataforma', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  await CH.doc(String(req.data?.id || '')).update({ naoLidoEquipe: false });
  return { ok: true };
});

export const salvarIntegracaoCrm = chamada('salvarIntegracaoCrm', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), d = req.data || {}, ativo = d.ativo === true, url = String(d.url || '').trim(), segredo = String(d.segredo || '');
  if (ativo && !/^https:\/\/[^\s/]+\.[^\s]+$/.test(url)) throw erro('invalid-argument', 'Informe o endereço https do servidor da NexumCell (…/api/datacon-suporte).');
  if (segredo && segredo.length < 32) throw erro('invalid-argument', 'O segredo compartilhado precisa ter pelo menos 32 caracteres.');
  const ant = await CFG.get();
  if (ativo && !segredo && !ant.get('segredo')) throw erro('invalid-argument', 'Informe o segredo compartilhado.');
  const k = segredo ? await chaveDaPlataforma() : null;
  await db.runTransaction(async (tx) => {
    await tx.get(CFG);
    const aP = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(CFG, { ativo, url, ...(k ? { segredo: cifrar(k, segredo) } : {}), atualizadoEm: agora(), atualizadoPor: p.nome }, { merge: true });
    aP.registrar({ operacao: ativo ? 'Integração com o CRM NexumCell ligada' : 'Integração com o CRM NexumCell desligada', uid: p.uid, nome: p.nome, papel: p.papel, alvo: url || null, depois: { ativo, url, segredoTrocado: !!segredo } });
    aP.fechar();
  });
  return { ok: true };
});

export const statusIntegracaoCrm = chamada('statusIntegracaoCrm', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const s = await CFG.get();
  let teste: { ok: boolean; mensagem: string } | null = null;
  if (req.data?.testar) {
    const cfg = await configCrm();
    try { if (!cfg) throw new Error('Integração desligada.'); const r = await crm(cfg, { acao: 'ping' }); teste = { ok: true, mensagem: `Conectado ao servidor da NexumCell (${r.servidor || 'ok'}).` }; }
    catch (e: any) { teste = { ok: false, mensagem: e?.name === 'TimeoutError' ? 'O servidor da NexumCell não respondeu.' : String(e?.message || e) }; }
  }
  return { ativo: !!s.get('ativo'), url: s.get('url') || '', temSegredo: !!s.get('segredo'), atualizadoPor: s.get('atualizadoPor') || null, teste };
});
