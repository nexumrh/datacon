/**
 * Premiação do ranking do mês: no dia 1º o DATACON fecha o ranking do mês anterior e manda os parabéns,
 * com o prêmio extra, para o 1º, o 2º e o 3º colocados (notificação no sistema e e-mail). O administrador
 * escolhe o critério e os prêmios; o resultado fica guardado e o pagamento do prêmio é marcado na tela.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, erro, exigirEmpresa, exigirPermissao, agora, REGIAO } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';
import { r2 } from './lib/vendas';
import { CRITERIOS, valorCriterio, classificar, zerados } from './lib/comissoes';
import { realizados } from './comissoes';
import { enviarEmail, emailLigado } from './email';

const BR = 3 * 3600e3, MES = /^\d{4}-\d{2}$/;
const T = (tid: string) => db.collection('tenants').doc(tid);
const CFG = (tid: string) => T(tid).collection('meta').doc('premiacaoRanking');
const PREM = (tid: string) => T(tid).collection('premiacoesRanking');
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (m: string) => `${MESES[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}`;
const brl = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const mesAnterior = (ms = agora()) => { const d = new Date(ms - BR); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
const limites = (mes: string) => { const [y, m] = mes.split('-').map(Number); return { de: Date.UTC(y, m - 1, 1) + BR, ate: Date.UTC(y, m, 1) + BR - 1 }; };
const CRIT_OK = ['aparelhos', 'faturamento', 'acessorios', 'capas', 'peliculas', 'aparelhosValor'];
const unidade = (crit: string, v: number) => (['faturamento', 'aparelhosValor'].includes(crit) ? brl(v) : `${v} ${crit === 'aparelhos' ? 'aparelho(s)' : crit === 'capas' ? 'capa(s)' : crit === 'peliculas' ? 'película(s)' : 'item(ns)'}`);
const PADRAO = { ativo: false, criterio: 'aparelhos', entidade: 'VENDEDOR', minimo: 0, premios: [{ posicao: 1, descricao: '', valor: 300 }, { posicao: 2, descricao: '', valor: 200 }, { posicao: 3, descricao: '', valor: 100 }], mensagem: '' };

export const statusPremiacaoRanking = chamada('statusPremiacaoRanking', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'ranking.ver');
  const [cfg, hist] = await Promise.all([CFG(c.tid).get(), PREM(c.tid).orderBy('mes', 'desc').limit(12).get()]);
  return { config: { ...PADRAO, ...(cfg.data() || {}) }, podeEditar: c.papel === 'ADMIN', historico: hist.docs.map((d) => ({ id: d.id, ...d.data() })), mesAnterior: mesAnterior() };
});

export const salvarPremiacaoRanking = chamada('salvarPremiacaoRanking', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}; exigirPermissao(c, 'configuracoes.alterar');
  const premios = (Array.isArray(d.premios) ? d.premios : []).slice(0, 3).map((p: any, i: number) => ({ posicao: i + 1, descricao: texto(p?.descricao, 80), valor: Math.max(0, r2(Number(p?.valor) || 0)) }));
  if (d.ativo && !premios.some((p: any) => p.valor > 0 || p.descricao)) throw erro('invalid-argument', 'Informe o prêmio de pelo menos uma posição.');
  const cfg = { ativo: d.ativo === true, criterio: CRIT_OK.includes(d.criterio) ? d.criterio : 'aparelhos', entidade: d.entidade === 'GERENTE' ? 'GERENTE' : 'VENDEDOR', minimo: Math.max(0, Number(d.minimo) || 0), premios, mensagem: texto(d.mensagem, 300), atualizadoEm: agora(), atualizadoPor: c.nome };
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(CFG(c.tid)), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(CFG(c.tid), cfg);
    a.registrar({ operacao: 'Premiação do ranking do mês alterada', uid: c.uid, nome: c.nome, papel: c.papel, antes: ant.data() || null, depois: cfg });
    a.fechar();
  });
  return { ok: true };
});

/** Fecha o ranking do mês (uma vez só por mês) e manda os parabéns aos premiados. */
export async function fecharRankingMes(tid: string, mes: string, por = 'Sistema DATACON') {
  const ref = PREM(tid).doc(mes), ja = await ref.get();
  if (ja.exists) return { ok: true, jaFechado: true, ...ja.data() };
  const cfgS = await CFG(tid).get(), cfg: any = { ...PADRAO, ...(cfgS.data() || {}) };
  const { de, ate } = limites(mes), porTipo = await realizados(tid, de, ate);
  const ent = cfg.entidade as 'VENDEDOR' | 'GERENTE';
  const lista = Object.entries(porTipo[ent]).map(([id, i]: [string, any]) => ({ id, nome: i.nome || '', valor: r2(valorCriterio(cfg.criterio, i || zerados())) })).filter((x) => x.valor > 0 && x.valor >= (cfg.minimo || 0));
  const top = classificar(lista).filter((x) => x.posicao <= 3).slice(0, 3);
  const empresa = (await T(tid).get()).get('nome') || '';
  const vencedores = top.map((x) => { const p = cfg.premios.find((k: any) => k.posicao === x.posicao) || null; return { posicao: x.posicao, id: x.id, nome: x.nome, valor: x.valor, valorTxt: unidade(cfg.criterio, x.valor), premio: p && (p.valor > 0 || p.descricao) ? p : null, pago: false }; });
  const doc = { mes, criterio: cfg.criterio, criterioNome: CRITERIOS[cfg.criterio] || cfg.criterio, entidade: ent, vencedores, totalPremios: r2(vencedores.reduce((s, v) => s + (v.premio?.valor || 0), 0)), fechadoEm: agora(), fechadoPor: por };
  const membros = await Promise.all(vencedores.map((v) => T(tid).collection('membros').doc(v.id).get()));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (s.exists) return;
    tx.create(ref, doc);
    vencedores.forEach((v) => notificar(tx, tid, v.id, 'PREMIO_RANKING',
      `Parabéns, ${v.nome.split(' ')[0]}! Você ficou em ${v.posicao}º lugar no ranking de ${nomeMes(mes)} (${v.valorTxt}).${v.premio ? ` Prêmio extra: ${[v.premio.valor > 0 ? brl(v.premio.valor) : '', v.premio.descricao].filter(Boolean).join(' · ')}.` : ''}${cfg.mensagem ? ' ' + cfg.mensagem : ''}`, mes));
    notificar(tx, tid, 'ADMIN', 'PREMIO_RANKING', vencedores.length ? `Ranking de ${nomeMes(mes)} fechado: ${vencedores.map((v) => `${v.posicao}º ${v.nome}`).join(', ')}. Prêmios a pagar: ${brl(doc.totalPremios)}.` : `Ranking de ${nomeMes(mes)} fechado sem premiados.`, mes);
  });
  if (emailLigado()) await Promise.all(vencedores.map((v, i) => {
    const email = membros[i].get('email'); if (!email) return null;
    return enviarEmail(email, `Parabéns! ${v.posicao}º lugar no ranking de ${nomeMes(mes)}`, `Olá, ${v.nome.split(' ')[0]}!\n\nParabéns! Você ficou em ${v.posicao}º lugar no ranking de ${nomeMes(mes)} da ${empresa}, com ${v.valorTxt} (${doc.criterioNome.toLowerCase()}).${v.premio ? `\n\nSeu prêmio extra: ${[v.premio.valor > 0 ? brl(v.premio.valor) : '', v.premio.descricao].filter(Boolean).join(' · ')}.` : ''}${cfg.mensagem ? `\n\n${cfg.mensagem}` : ''}\n\nContinue assim!\nEquipe ${empresa}`, 'premiacaoRanking').catch(() => null);
  }));
  return { ok: true, jaFechado: false, ...doc };
}

export const fecharRankingAgora = chamada('fecharRankingAgora', async (req) => {
  const c = await exigirEmpresa(req), mes = String(req.data?.mes || mesAnterior()); exigirPermissao(c, 'configuracoes.alterar');
  if (!MES.test(mes) || mes >= new Date(agora() - BR).toISOString().slice(0, 7)) throw erro('failed-precondition', 'Só dá para fechar um mês que já terminou.');
  return fecharRankingMes(c.tid, mes, c.nome);
});

export const marcarPremioPago = chamada('marcarPremioPago', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}; exigirPermissao(c, 'configuracoes.alterar');
  const ref = PREM(c.tid).doc(String(d.mes || '')), pos = Number(d.posicao);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Premiação não encontrada.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { vencedores: (s.get('vencedores') || []).map((v: any) => (v.posicao === pos ? { ...v, pago: true, pagoEm: agora(), pagoPor: c.nome } : v)) });
    a.registrar({ operacao: 'Prêmio do ranking marcado como pago', uid: c.uid, nome: c.nome, papel: c.papel, alvo: `${s.id} · ${pos}º lugar` });
    a.fechar();
  });
  return { ok: true };
});

/** Dia 1º, logo depois da meia-noite: fecha o mês anterior das empresas com a premiação ligada. */
export const premiacaoRankingMensal = onSchedule({ schedule: '15 0 1 * *', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  const mes = mesAnterior(), cfgs = await db.collectionGroup('meta').where('ativo', '==', true).get().catch(() => null);
  const tids = cfgs ? cfgs.docs.filter((d) => d.id === 'premiacaoRanking').map((d) => d.ref.parent.parent!.id) : (await db.collection('tenants').where('situacao', '==', 'ATIVA').get()).docs.map((d) => d.id);
  for (const tid of tids) {
    const [e, cfg] = await Promise.all([T(tid).get(), CFG(tid).get()]);
    if (e.get('situacao') !== 'ATIVA' || !cfg.get('ativo')) continue;
    await fecharRankingMes(tid, mes).catch((x) => console.error('premiação', tid, x?.message));
  }
});
