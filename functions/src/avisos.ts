/**
 * Central de notificações (item 40): avisos que faltavam (nova venda, pagamento pendente, meta atingida),
 * preferências de cada pessoa (silenciar tipos não críticos) e integração externa autorizada (webhook assinado
 * configurado pelo administrador da empresa).
 */
import { createHmac } from 'node:crypto';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, erro, exigirEmpresa, exigirPermissao, agora, REGIAO } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { cifrar, decifrar } from './lib/cifra';
import { chaveDaEmpresa } from './chaves';
import { TIPOS_AVISO, silenciaveis } from './lib/avisos';
import { progressoMeta, diasDoMes, limitesMes } from './lib/comissoes';
import { realizados, doAlvo, Alvo } from './comissoes';

const T = (tid: string) => db.collection('tenants').doc(tid);
const brl = (v: number) => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',');
const aviso = (tid: string, x: { para: string; tipo: string; texto: string; ref?: string | null; lojaId?: string | null }) =>
  T(tid).collection('notificacoes').doc().create({ ref: null, lojaId: null, ...x, lida: false, em: agora() });

export const avisoNovaVenda = onDocumentCreated({ document: 'tenants/{tid}/vendas/{vid}', region: REGIAO }, async (ev) => {
  const v = ev.data?.data(); if (!v || v.tipo !== 'VENDA') return;
  await aviso(ev.params.tid, { para: 'LOJA', lojaId: v.lojaId, tipo: 'NOVA_VENDA', texto: `Nova venda ${v.protocolo} de ${v.vendedorNome}: ${brl(v.total)}.`, ref: ev.params.vid });
});

/** De hora em hora: vendas aguardando pagamento há mais de 2 horas e metas que acabaram de ser atingidas. */
export const avisosPeriodicos = onSchedule({ schedule: '5 * * * *', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  const ts = await db.collection('tenants').where('situacao', '==', 'ATIVA').get();
  const mes = new Date(agora() - 3 * 3600e3).toISOString().slice(0, 7);
  for (const t of ts.docs) {
    try {
      const pend = await t.ref.collection('vendas').where('status', '==', 'AGUARDANDO_PAGAMENTO').where('criadoEm', '<=', agora() - 2 * 3600e3).limit(200).get();
      for (const v of pend.docs) {
        if (v.get('avisoPendente')) continue;
        await aviso(t.id, { para: 'LOJA', lojaId: v.get('lojaId'), tipo: 'PAGAMENTO_PENDENTE', texto: `Venda ${v.get('protocolo')} (${v.get('vendedorNome')}) aguarda pagamento há mais de 2 horas: ${brl(v.get('total'))}.`, ref: v.id });
        await v.ref.update({ avisoPendente: agora() });
      }
      const ms = (await t.ref.collection('metas').where('mes', '==', mes).get()).docs.filter((m) => !m.get('fechamento'));
      if (!ms.length) continue;
      const { de, ate } = limitesMes(mes), dias = diasDoMes(mes, agora()), por = await realizados(t.id, de, ate);
      for (const m of ms) {
        const alvo = m.get('alvo') as Alvo, p = progressoMeta(m.get('itens'), doAlvo(por, alvo), dias.passados, dias.total), ja = m.get('avisos') || {};
        const novas = p.linhas.filter((l) => l.pct >= 100 && !ja[l.indicador]);
        if (!novas.length) continue;
        const txt = `${alvo.tipo === 'LOJA' ? `A loja ${alvo.nome}` : alvo.nome} bateu a meta de ${novas.map((l) => l.nome.toLowerCase()).join(', ')} (${novas.map((l) => `${l.pct}%`.replace('.', ',')).join(', ')}).`;
        if (alvo.tipo === 'LOJA') await aviso(t.id, { para: 'LOJA', lojaId: alvo.id, tipo: 'META_ATINGIDA', texto: txt });
        else await aviso(t.id, { para: alvo.id, tipo: 'META_ATINGIDA', texto: `Parabéns! Você bateu a meta de ${novas.map((l) => l.nome.toLowerCase()).join(', ')}.` });
        await aviso(t.id, { para: 'ADMIN', tipo: 'META_ATINGIDA', texto: txt });
        await m.ref.update(Object.fromEntries(novas.map((l) => [`avisos.${l.indicador}`, agora()])));
      }
    } catch (e) { console.error('avisosPeriodicos', t.id, e); }
  }
});

// ------------------------------------------------------------------ preferências

export const salvarPreferenciasAvisos = chamada('salvarPreferenciasAvisos', async (req) => {
  const c = await exigirEmpresa(req), mudos = silenciaveis(req.data?.mudos);
  await c.tenantRef.collection('preferencias').doc(c.uid).set({ mudos, atualizadoEm: agora() }, { merge: true });
  return { mudos };
});

// ------------------------------------------------------------------ integração externa (webhook)

const WH = (tid: string) => T(tid).collection('meta').doc('webhookAvisos');

export const salvarWebhookAvisos = chamada('salvarWebhookAvisos', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}; exigirPermissao(c, 'configuracoes.alterar');
  const ativo = d.ativo === true, url = String(d.url || '').trim(), segredo = String(d.segredo || '');
  const tipos = (Array.isArray(d.tipos) ? d.tipos : []).map(String).filter((x: string) => TIPOS_AVISO[x]);
  if (ativo && !/^https:\/\/[^\s/]+\.[^\s]+$/.test(url)) throw erro('invalid-argument', 'Informe um endereço https.');
  if (ativo && !tipos.length) throw erro('invalid-argument', 'Escolha os tipos de aviso enviados.');
  if (segredo && segredo.length < 32) throw erro('invalid-argument', 'O segredo precisa ter pelo menos 32 caracteres.');
  const ant = await WH(c.tid).get();
  if (ativo && !segredo && !ant.get('segredo')) throw erro('invalid-argument', 'Informe o segredo para assinar os envios.');
  const k = segredo ? await chaveDaEmpresa(c.tid) : null;
  await db.runTransaction(async (tx) => {
    await tx.get(WH(c.tid));
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(WH(c.tid), { ativo, url, tipos, ...(k ? { segredo: cifrar(k, segredo) } : {}), atualizadoEm: agora(), atualizadoPor: c.nome }, { merge: true });
    a.registrar({ operacao: ativo ? 'Integração de avisos ligada' : 'Integração de avisos desligada', uid: c.uid, nome: c.nome, papel: c.papel, alvo: url || null, depois: { ativo, url, tipos } });
    a.fechar();
  });
  return { ok: true };
});

export const statusWebhookAvisos = chamada('statusWebhookAvisos', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'configuracoes.alterar');
  const s = await WH(c.tid).get();
  return { ativo: !!s.get('ativo'), url: s.get('url') || '', tipos: s.get('tipos') || [], temSegredo: !!s.get('segredo'), ultimoEnvio: s.get('ultimoEnvio') || null };
});

/** Corpo enviado: sem uid interno (para pessoa vai "PESSOA"); assinatura HMAC-SHA256 de "ts.corpo". */
export const enviarWebhookAviso = onDocumentCreated({ document: 'tenants/{tid}/notificacoes/{id}', region: REGIAO }, async (ev) => {
  const n = ev.data?.data(); if (!n) return;
  const cfg = await WH(ev.params.tid).get();
  if (!cfg.get('ativo') || !(cfg.get('tipos') || []).includes(n.tipo)) return;
  const segredo = decifrar<string>(await chaveDaEmpresa(ev.params.tid), cfg.get('segredo'));
  const corpo = JSON.stringify({ origem: 'DATACON', id: ev.params.id, tipo: n.tipo, tipoNome: TIPOS_AVISO[n.tipo]?.nome || n.tipo, texto: n.texto, destino: ['ADMIN', 'LOJA'].includes(n.para) ? n.para : 'PESSOA', lojaId: n.lojaId || null, em: n.em });
  const ts = String(agora());
  let ok = false, msg = '';
  try {
    const r = await fetch(cfg.get('url'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Datacon-Ts': ts, 'X-Datacon-Assinatura': createHmac('sha256', segredo).update(`${ts}.${corpo}`).digest('hex') }, body: corpo, signal: AbortSignal.timeout(10000) });
    ok = r.ok; msg = ok ? 'Entregue' : `HTTP ${r.status}`;
  } catch (e: any) { msg = String(e?.message || e).slice(0, 200); }
  await WH(ev.params.tid).set({ ultimoEnvio: { em: agora(), tipo: n.tipo, ok, mensagem: msg } }, { merge: true });
});
