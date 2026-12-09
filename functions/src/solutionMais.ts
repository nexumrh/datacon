/**
 * SOLUTION · pacote de ferramentas da equipe:
 * retorno agendado, consulta de IMEI no chat, escala e plantão, saúde das empresas e tutoriais guiados.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, erro, exigirPlataforma, agora, REGIAO } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';
import { atendente } from './centralSuporte';

const CH = db.collection('suporteChamados');
const P = db.collection('plataforma');
const EMPRESAS = P.doc('registro').collection('empresas');
const ESCALA = P.doc('suporteEscala');
const T = (tid: string) => db.collection('tenants').doc(tid);
const DIA = 864e5;
const protFmt = (p: string) => (/^\d{10}$/.test(p || '') ? `${p.slice(0, 4)}.${p.slice(4)}` : p || '(sem protocolo)');

// ------------------------------------------------------------------------------------------------ retorno agendado
/** "Me lembre de voltar neste chamado": na hora marcada o chamado volta para o topo da fila de quem agendou. */
export const agendarRetorno = chamada('agendarRetorno', async (req) => {
  const a = await atendente(req), d = req.data || {}, ref = CH.doc(String(d.id || ''));
  const em = Number(d.em) || 0, nota = texto(d.nota, 300);
  if (d.cancelar) { await ref.update({ retorno: null }); return { ok: true }; }
  if (em < agora() + 60e3 || em > agora() + 30 * DIA) throw erro('invalid-argument', 'Escolha uma data e hora entre agora e 30 dias.');
  const s = await ref.get(); if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
  await ref.update({ retorno: { em, nota, uid: a.uid, nome: a.nome, pendente: true, criadoEm: agora() } });
  return { ok: true };
});
/** A cada 5 minutos: retornos vencidos voltam para a fila de quem agendou. */
export const retornosSuporte = onSchedule({ schedule: 'every 5 minutes', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  const q = await CH.where('retorno.pendente', '==', true).limit(200).get();
  for (const c of q.docs) {
    const r = c.get('retorno'); if (!r || r.em > agora()) continue;
    await c.ref.update({ 'retorno.pendente': false, 'retorno.venceuEm': agora(), naoLidoEquipe: true, atualizadoEm: agora(), ...(c.get('status') === 'BOT' ? { status: 'HUMANO', encaminhadoEm: agora() } : {}) }).catch(() => null);
  }
});

// ------------------------------------------------------------------------------------------------ IMEI no chat
export const consultarImeiSuporte = chamada('consultarImeiSuporte', async (req) => {
  const a = await atendente(req), d = req.data || {}, imei = String(d.imei || '').replace(/\D/g, '');
  if (imei.length !== 15) throw erro('invalid-argument', 'O IMEI tem 15 números.');
  const ch = await CH.doc(String(d.id || '')).get(); if (!ch.exists) throw erro('not-found', 'Chamado não encontrado.');
  const tid = String(ch.get('tid')), ap = (await T(tid).collection('aparelhos').where('imei', '==', imei).limit(1).get()).docs[0];
  await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    aT.registrar({ operacao: 'SOLUTION consultou um IMEI', uid: a.uid, nome: `${a.nome} (SOLUTION)`, papel: 'PLATAFORMA', alvo: imei.slice(0, 6) + '…' + imei.slice(-3), motivo: `Atendimento ${protFmt(ch.get('protocolo'))}` });
    aT.fechar();
  });
  if (!ap) return { achou: false };
  const x = ap.data() as any;
  return { achou: true, codigo: x.codigo, descricao: [x.marca, x.modelo, x.capacidade, x.cor].filter(Boolean).join(' '), status: x.status, loja: x.lojaNome || '', preco: x.preco ?? null,
    entradaEm: x.criadoEm || x.entradaEm || null, venda: x.venda ? { protocolo: x.venda.protocolo || null, em: x.venda.em || null } : null, garantiaAte: x.garantiaAte || null };
});

// ------------------------------------------------------------------------------------------------ escala e plantão
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
export const salvarEscala = chamada('salvarEscala', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), d = req.data || {};
  const dias: Record<string, any[]> = {};
  for (let k = 0; k < 7; k++) dias[k] = (Array.isArray(d.dias?.[k]) ? d.dias[k] : []).slice(0, 12).filter((x: any) => x?.uid && HORA.test(x.ini) && HORA.test(x.fim))
    .map((x: any) => ({ uid: String(x.uid), nome: texto(x.nome, 80), ini: x.ini, fim: x.fim }));
  await ESCALA.set({ dias, atualizadoEm: agora(), atualizadoPor: p.nome });
  return { ok: true };
});

// ------------------------------------------------------------------------------------------------ saúde das empresas
/**
 * Nota de 0 a 100 por empresa: chamados e problemas nos últimos 30 dias, avaliações, cliente em risco,
 * mensalidade em atraso, bloqueios e uso do sistema (última venda). Mostra quem corre risco de cancelar.
 */
export const saudeEmpresas = chamada('saudeEmpresas', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const desde = agora() - 30 * DIA;
  const [es, chs, cobs] = await Promise.all([EMPRESAS.limit(1000).get(), CH.where('criadoEm', '>=', desde).limit(3000).get(), db.collection('cobrancas').where('situacao', '==', 'ABERTA').limit(1000).get()]);
  const porTid = new Map<string, FirebaseFirestore.QueryDocumentSnapshot[]>();
  chs.docs.forEach((c) => porTid.set(c.get('tid'), [...(porTid.get(c.get('tid')) || []), c]));
  const atraso = new Map<string, { qtd: number; total: number; dias: number }>();
  cobs.docs.forEach((c) => { const v = Number(c.get('vencimento')) || 0; if (v >= agora()) return; const a = atraso.get(c.get('tid')) || { qtd: 0, total: 0, dias: 0 }; a.qtd++; a.total += Number(c.get('valor')) || 0; a.dias = Math.max(a.dias, Math.floor((agora() - v) / DIA)); atraso.set(c.get('tid'), a); });
  const lista = await Promise.all(es.docs.filter((e) => e.get('situacao') !== 'CANCELADA').map(async (e) => {
    const tid = e.id, cs = porTid.get(tid) || [];
    const ult = await T(tid).collection('vendas').orderBy('criadoEm', 'desc').limit(1).get().catch(() => null);
    const ultimaVenda = ult?.docs[0]?.get('criadoEm') || null, diasSemVenda = ultimaVenda ? Math.floor((agora() - ultimaVenda) / DIA) : null;
    const notas = cs.map((c) => c.get('avaliacao')?.nota).filter((n) => typeof n === 'number') as number[];
    const media = notas.length ? Math.round((notas.reduce((a, n) => a + n, 0) / notas.length) * 10) / 10 : null;
    const problemas = cs.filter((c) => ['PROBLEMA', 'CANCELAMENTO'].includes(c.get('categoria'))).length, risco = cs.filter((c) => c.get('risco')).length, at = atraso.get(tid);
    const bloqueio = e.get('vendasBloqueadas') || e.get('situacao') === 'SUSPENSA';
    let nota = 100; const motivos: string[] = [];
    if (cs.length >= 8) { nota -= Math.min(20, (cs.length - 7) * 2); motivos.push(`${cs.length} chamados em 30 dias`); }
    if (problemas) { nota -= Math.min(15, problemas * 4); motivos.push(`${problemas} problema(s) ou pedido(s) de cancelamento`); }
    if (media !== null && media < 4) { nota -= Math.round((4 - media) * 10); motivos.push(`nota média ${String(media).replace('.', ',')}`); }
    if (risco) { nota -= Math.min(20, risco * 8); motivos.push(`${risco} atendimento(s) com cliente em risco`); }
    if (at) { nota -= Math.min(25, 10 + at.dias); motivos.push(`${at.qtd} mensalidade(s) em atraso há ${at.dias} dia(s)`); }
    if (bloqueio) { nota -= 15; motivos.push('acesso ou vendas bloqueados'); }
    if (diasSemVenda === null) { nota -= 10; motivos.push('nenhuma venda registrada'); } else if (diasSemVenda > 7) { nota -= Math.min(25, diasSemVenda); motivos.push(`sem vendas há ${diasSemVenda} dia(s)`); }
    nota = Math.max(0, Math.min(100, nota));
    return { tid, nome: e.get('nomeFantasia') || e.get('razaoSocial') || tid, codigo: e.get('codigo') || '', idEmpresa: e.get('idEmpresa') || '', responsavel: e.get('responsavel')?.nome || e.get('adminNome') || '',
      nota, faixa: nota >= 80 ? 'SAUDAVEL' : nota >= 60 ? 'ATENCAO' : 'RISCO', motivos, chamados: cs.length, media, problemas, risco, atraso: at || null, ultimaVenda, diasSemVenda };
  }));
  lista.sort((a, b) => a.nota - b.nota);
  return { itens: lista, em: agora() };
});

// ------------------------------------------------------------------------------------------------ tutoriais guiados
export const TOURS_VALIDOS = ['venda', 'estoque', 'acessorio', 'usuario', 'transferencia', 'garantia', 'sininho', 'solution', 'clientes', 'inventario'];
export const enviarTutorial = chamada('enviarTutorial', async (req) => {
  const a = await atendente(req), d = req.data || {}, tour = String(d.tour || ''), titulo = texto(d.titulo, 80);
  if (!TOURS_VALIDOS.includes(tour)) throw erro('invalid-argument', 'Tutorial inválido.');
  const ref = CH.doc(String(d.id || ''));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
    if (s.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'O atendimento já foi concluído.');
    const msg = { de: 'atendente', t: `Preparei um tutorial guiado para você: ${titulo || 'passo a passo'}. Toque em "Começar o tutorial" e siga as setas na tela.`, tour, em: agora(), por: `${a.nome} · ${a.matricula}` };
    tx.update(ref, { msgs: [...(s.get('msgs') || []), msg].slice(-300), naoLidoUsuario: true, atualizadoEm: agora(), ...(s.get('primeiraRespostaEm') ? {} : { primeiraRespostaEm: agora() }) });
    notificar(tx, s.get('tid'), s.get('uid'), 'CHAMADO_RESPONDIDO', `O SOLUTION mandou um tutorial guiado no atendimento ${protFmt(s.get('protocolo'))}.`, s.id);
  });
  return { ok: true };
});
