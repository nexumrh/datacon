/**
 * SOLUTION (parte 2) e recursos para as empresas:
 *  - Configuração do suporte: prazos (SLA), distribuição automática, motivos de conclusão e régua de cobrança.
 *  - Motor do suporte: distribui os chamados para quem está disponível, redistribui o que passou do prazo e aplica a
 *    régua de cobrança (aviso → bloqueio de vendas → suspensão; libera sozinho quando a mensalidade é paga).
 *    Roda quando um atendente está com o portal aberto (a cada ~1 min) e também pela rotina agendada.
 *  - Base de conhecimento editável (o assistente do chat usa antes de chamar um atendente), IA para o atendente
 *    (resumo e sugestão de resposta), etiquetas.
 *  - Mensalidades das empresas (cobranças).
 *  - Para as empresas: avisos gerais, status do sistema, pesquisa de satisfação (NPS) e exportação dos dados.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, erro, exigirEmpresa, exigirPlataforma, agora, REGIAO } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto, codigoEmpresa, soDigitos, emailValido } from './lib/valida';
import { Artigo, respostaAutomatica, ARTIGOS } from './lib/ajuda';
import { getStorage } from 'firebase-admin/storage';
import { exigirLogin } from './contexto';
import { corrigirModulo } from './lib/treinoSuporte';
import { modeloPlataforma as modelo, chat } from './ia';
import { enviarEmail, emailLigado, links } from './email';
import { chaveDaEmpresa } from './chaves';
import { decifrar } from './lib/cifra';
import { MODELOS_EXTRA, comCategoria, ModeloResposta } from './lib/modelosProntos';

const CH = db.collection('suporteChamados');
const P = db.collection('plataforma');
const EQUIPE = P.doc('equipe').collection('usuarios');
const EMPRESAS = P.doc('registro').collection('empresas');
const CFG = P.doc('suporteConfig');
const MOTOR = P.doc('suporteMotor');
const BASE = db.collection('baseConhecimento');
const COB = db.collection('cobrancas');
const AVISOS = db.collection('avisosPlataforma');
const STATUS = db.collection('statusSistema').doc('atual');
const NPS = db.collection('nps');
const T = (tid: string) => db.collection('tenants').doc(tid);
const MAX_MSGS = 300, DIA = 864e5, MIN = 60e3;
const protFmt = (p: string) => (/^\d{10}$/.test(p || '') ? `${p.slice(0, 4)}.${p.slice(4)}` : p || '(sem protocolo)');
const primeiro = (n: string) => String(n || '').trim().split(/\s+/)[0] || '';
const brl = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (ms: number) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('/');

// ================================================================================================= configuração
export const MOTIVOS_PADRAO = ['Dúvida de uso do sistema', 'Acesso e senha', 'Caixa e recebimento', 'Venda e orçamento', 'Estoque e IMEI', 'Impressora e etiquetas', 'Nota fiscal', 'Cancelamento', 'Erro do sistema', 'Financeiro e mensalidade', 'Outro'];
export type Dia = { aberto: boolean; abre: string; fecha: string };
export interface ConfigSuporte {
  slaPrimeiraMin: number; slaResolverHoras: number; autoDistribuir: boolean; maxPorAtendente: number; motivos: string[];
  encerrarSemRespostaMin: number; exigirTreinamento: boolean; incidenteLimiar: number; incidenteJanelaMin: number;
  horario: { ativo: boolean; dias: Dia[]; plantao: string; mensagem: string };
  cobranca: { ligado: boolean; avisarDias: number; bloquearVendasDias: number; suspenderDias: number; diaGerar: number };
  contatoWhatsapp: string; contatoEmail: string; mensagemBloqueio: string; maxChamadosHora: number; avisarSlaEstourado: boolean; reabrirAteHoras: number;
  prazoRetornoHoras: number; prazoTecnicoHoras: number; iaNoChat: boolean; avisosFila: boolean; formularioAuto: boolean; saudacaoModelo: string; mensagemFinal: string; pesquisaSatisfacao: boolean; pedirOrdem: boolean;
}
const DIAS_PADRAO: Dia[] = [{ aberto: false, abre: '08:00', fecha: '12:00' }, ...Array.from({ length: 5 }, () => ({ aberto: true, abre: '08:00', fecha: '18:00' })), { aberto: true, abre: '08:00', fecha: '12:00' }];
const PADRAO: ConfigSuporte = { slaPrimeiraMin: 15, slaResolverHoras: 4, autoDistribuir: true, maxPorAtendente: 6, motivos: MOTIVOS_PADRAO, encerrarSemRespostaMin: 3, exigirTreinamento: false, incidenteLimiar: 5, incidenteJanelaMin: 15,
  horario: { ativo: false, dias: DIAS_PADRAO, plantao: '', mensagem: '' }, cobranca: { ligado: false, avisarDias: 1, bloquearVendasDias: 10, suspenderDias: 30, diaGerar: 1 },
  prazoRetornoHoras: 72, prazoTecnicoHoras: 72, iaNoChat: true, avisosFila: true, formularioAuto: false, saudacaoModelo: '', mensagemFinal: '', pesquisaSatisfacao: true, pedirOrdem: true,
  contatoWhatsapp: '', contatoEmail: '', mensagemBloqueio: '', maxChamadosHora: 10, avisarSlaEstourado: true, reabrirAteHoras: 0 };
let cacheCfg: { em: number; c: ConfigSuporte } | null = null;
export async function configSuporte(): Promise<ConfigSuporte> {
  if (cacheCfg && agora() - cacheCfg.em < 30e3) return cacheCfg.c;
  const s = await CFG.get(), d = s.data() || {};
  const c = { ...PADRAO, ...d, cobranca: { ...PADRAO.cobranca, ...(d.cobranca || {}) }, horario: { ...PADRAO.horario, ...(d.horario || {}), dias: Array.isArray(d.horario?.dias) && d.horario.dias.length === 7 ? d.horario.dias : DIAS_PADRAO },
    motivos: Array.isArray(d.motivos) && d.motivos.length ? d.motivos : MOTIVOS_PADRAO } as ConfigSuporte;
  cacheCfg = { em: agora(), c }; modeloSaudacao = c.saudacaoModelo || ''; return c;
}

// ------------------------------------------------------------------------------------------------- horário
const NOMES_DIA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'], CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const hm = (x: string) => { const [h, m] = String(x || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const br = (ms: number) => new Date(ms - 3 * 3600e3); // horário de Brasília (sem horário de verão)
export function dentroDoHorario(c: ConfigSuporte, ms = agora()) {
  if (!c.horario.ativo) return true;
  const d = br(ms), dia = c.horario.dias[d.getUTCDay()], min = d.getUTCHours() * 60 + d.getUTCMinutes();
  return !!dia?.aberto && min >= hm(dia.abre) && min < hm(dia.fecha);
}
export function resumoHorario(c: ConfigSuporte) {
  const grupos: string[] = []; let i = 1;
  const ordem = [1, 2, 3, 4, 5, 6, 0];
  while (i <= 7) { const k = ordem[i - 1], d = c.horario.dias[k]; if (!d.aberto) { i++; continue; } let j = i; while (j < 7 && c.horario.dias[ordem[j]].aberto && c.horario.dias[ordem[j]].abre === d.abre && c.horario.dias[ordem[j]].fecha === d.fecha) j++;
    grupos.push(`${CURTO[k]}${j > i ? ' a ' + CURTO[ordem[j - 1]] : ''} ${d.abre}–${d.fecha}`); i = j + 1; }
  return grupos.join(', ') || 'sem horário definido';
}
function proximaAbertura(c: ConfigSuporte, ms = agora()) {
  const hoje = br(ms), minHoje = hoje.getUTCHours() * 60 + hoje.getUTCMinutes();
  for (let k = 0; k < 8; k++) {
    const d = new Date(hoje.getTime() + k * DIA), conf = c.horario.dias[d.getUTCDay()];
    if (!conf?.aberto || (k === 0 && minHoje >= hm(conf.abre))) continue;
    return `${k === 0 ? 'hoje' : k === 1 ? 'amanhã' : NOMES_DIA[d.getUTCDay()]} às ${conf.abre}`;
  }
  return 'no próximo dia útil';
}
/** Texto que o chat mostra quando o chamado vai para a equipe fora do horário (ou null dentro do horário). */
export async function avisoForaDoHorario(): Promise<string | null> {
  const c = await configSuporte(); if (dentroDoHorario(c)) return null;
  return `${c.horario.mensagem || 'Estamos fora do horário de atendimento humano'} (${resumoHorario(c)}). Seu chamado ficou registrado e a equipe responde ${proximaAbertura(c)}. Enquanto isso, o assistente continua respondendo por aqui.${c.horario.plantao ? `\n\nUrgência (sistema parado): ${c.horario.plantao}` : ''}`;
}
export const lerConfigSuporte = chamada('lerConfigSuporte', async (req) => { await exigirPlataforma(req, ['OWNER', 'SUPORTE']); return configSuporte(); });
export const salvarConfigSuporte = chamada('salvarConfigSuporte', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), d = req.data || {}, n = (v: any, min: number, max: number, pad: number) => Math.min(max, Math.max(min, Math.round(Number(v)) || pad));
  const c = d.cobranca || {};
  const cfg: ConfigSuporte = { ...PADRAO,
    slaPrimeiraMin: n(d.slaPrimeiraMin, 2, 240, 15), slaResolverHoras: n(d.slaResolverHoras, 1, 240, 4), autoDistribuir: d.autoDistribuir !== false, maxPorAtendente: n(d.maxPorAtendente, 1, 50, 6),
    motivos: (Array.isArray(d.motivos) ? d.motivos : MOTIVOS_PADRAO).map((x: any) => texto(x, 60)).filter(Boolean).slice(0, 30),
    cobranca: { ligado: c.ligado === true, avisarDias: n(c.avisarDias, 0, 60, 1), bloquearVendasDias: n(c.bloquearVendasDias, 1, 120, 10), suspenderDias: n(c.suspenderDias, 1, 180, 30), diaGerar: n(c.diaGerar, 1, 28, 1) },
    encerrarSemRespostaMin: Math.min(120, Math.max(0, Math.round(Number(d.encerrarSemRespostaMin)) || 0)), exigirTreinamento: d.exigirTreinamento === true,
    incidenteLimiar: n(d.incidenteLimiar, 2, 100, 5), incidenteJanelaMin: n(d.incidenteJanelaMin, 5, 240, 15),
    horario: { ativo: d.horario?.ativo === true, plantao: texto(d.horario?.plantao, 200), mensagem: texto(d.horario?.mensagem, 200),
      dias: Array.from({ length: 7 }, (_, i) => { const x = d.horario?.dias?.[i] || DIAS_PADRAO[i], ok = (v: any) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v)); return { aberto: x.aberto === true, abre: ok(x.abre) ? x.abre : '08:00', fecha: ok(x.fecha) ? x.fecha : '18:00' }; }) },
  };
  if (d.encerrarSemRespostaMin === undefined || d.encerrarSemRespostaMin === '') cfg.encerrarSemRespostaMin = 3;
  Object.assign(cfg, { prazoRetornoHoras: n(d.prazoRetornoHoras, 1, 240, 72), prazoTecnicoHoras: n(d.prazoTecnicoHoras, 1, 240, 72), iaNoChat: d.iaNoChat !== false, avisosFila: d.avisosFila !== false, formularioAuto: d.formularioAuto === true,
    saudacaoModelo: String(d.saudacaoModelo || '').slice(0, 400).trim(), mensagemFinal: String(d.mensagemFinal || '').slice(0, 400).trim(), pesquisaSatisfacao: d.pesquisaSatisfacao !== false, pedirOrdem: d.pedirOrdem !== false,
    contatoWhatsapp: soDigitos(d.contatoWhatsapp).slice(0, 13), contatoEmail: emailValido(String(d.contatoEmail || '').trim()) ? String(d.contatoEmail).trim().toLowerCase() : '', mensagemBloqueio: texto(d.mensagemBloqueio, 300),
    maxChamadosHora: n(d.maxChamadosHora, 1, 50, 10), avisarSlaEstourado: d.avisarSlaEstourado !== false, reabrirAteHoras: 0 });
  if (cfg.cobranca.suspenderDias <= cfg.cobranca.bloquearVendasDias) throw erro('invalid-argument', 'A suspensão precisa vir depois do bloqueio de vendas.');
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(CFG), a = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(CFG, { ...cfg, atualizadoEm: agora(), atualizadoPor: p.nome });
    tx.set(db.collection('statusSistema').doc('horario'), { ativo: cfg.horario.ativo, resumo: resumoHorario(cfg), plantao: cfg.horario.plantao, encerrarSemRespostaMin: cfg.encerrarSemRespostaMin, pedirOrdem: cfg.pedirOrdem, pesquisaSatisfacao: cfg.pesquisaSatisfacao, prazoRetornoHoras: cfg.prazoRetornoHoras, atualizadoEm: agora() });
    a.registrar({ operacao: 'Configuração do suporte e da cobrança alterada', uid: p.uid, nome: p.nome, papel: p.papel, antes: ant.data() || null, depois: cfg });
    a.fechar();
  });
  cacheCfg = null;
  return { ok: true };
});

// ================================================================================================= atribuição
const CONTADORES = db.collection('plataforma').doc('contadores');
/** Protocolo do atendimento: quem gera é o atendente (ao assumir ou responder), não o chat. Ler dentro da transação, antes das escritas. */
export async function reservarProtocolo(tx: FirebaseFirestore.Transaction) {
  const ano = new Date(agora() - 3 * 3600e3).getUTCFullYear(), k = await tx.get(CONTADORES), n = (Number(k.get(`suporte_${ano}`)) || 0) + 1;
  return { p: `${ano}${String(n).padStart(6, '0')}`, gravar: () => tx.set(CONTADORES, { [`suporte_${ano}`]: n }, { merge: true }) };
}
let modeloSaudacao = '';
export const saudacao = (nomeUsuario: string, a: { nome: string; matricula: string }, protocolo: string) => modeloSaudacao ? modeloSaudacao.replace(/\{nome\}/g, primeiro(nomeUsuario)).replace(/\{atendente\}/g, primeiro(a.nome) || a.nome).replace(/\{protocolo\}/g, protFmt(protocolo)) : saudacaoPadrao(nomeUsuario, a, protocolo);
const saudacaoPadrao = (nomeUsuario: string, a: { nome: string; matricula: string }, protocolo: string) =>
  `Olá, ${primeiro(nomeUsuario)}! Meu nome é ${primeiro(a.nome) || a.nome}, do SOLUTION. Já estou com o seu atendimento e o número do seu protocolo é ${protFmt(protocolo)}. Anote para acompanhar. Como posso ajudar?`;
export const assinatura = (a: { nome: string; matricula?: string }) => `${a.nome} · SOLUTION`;

// ================================================================================================= motor do suporte
const disponivel = (u: FirebaseFirestore.DocumentSnapshot) => u.get('ativo') === true && u.get('presenca') === 'disponivel' && agora() - (Number(u.get('presencaEm')) || 0) < 3 * MIN;
const ultimaDoUsuario = (msgs: any[]) => { const u = [...(msgs || [])].reverse().find((m) => m.de === 'user' || m.de === 'atendente'); return u?.de === 'user' ? Number(u.em) || 0 : 0; };

/** Distribui a fila e redistribui o que passou do prazo. Retorna quantos chamados mudaram de mãos. */
/** Minutos sem resposta da pessoa para encerrar: o chamado aberto pelo suporte espera a 1ª resposta por até 48 h. */
export const limiteEncerrarMin = (ms: any[], abertoPeloSuporte: boolean, cfg: ConfigSuporte) => (abertoPeloSuporte && !(ms || []).some((m) => m?.de === 'user') ? 48 * 60 : cfg.encerrarSemRespostaMin);
/** Última mensagem que conta para o encerramento (os avisos automáticos do sistema não contam). */
export const ultimaReal = (ms: any[]) => [...(ms || [])].reverse().find((m) => !m?.aviso);
const avisoBot = (t: string) => ({ de: 'bot', t, em: agora(), por: 'Assistente DATACON', aviso: true });
/** Mensagens automáticas da fila: posição na fila, demora do atendente e "ainda está aí?" antes de encerrar. */
async function avisar(ref: FirebaseFirestore.DocumentReference, campo: string, t: string, confere: (s: FirebaseFirestore.DocumentSnapshot) => boolean = (s) => !s.get(campo)) {
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists || s.get('status') !== 'HUMANO' || !confere(s)) return false;
    tx.update(ref, { [campo]: agora(), naoLidoUsuario: true, msgs: [...(s.get('msgs') || []), avisoBot(t)].slice(-MAX_MSGS) });
    return true;
  }).catch(() => false);
}
async function motorFila(cfg: ConfigSuporte) {
  const [eq, abertos] = await Promise.all([EQUIPE.where('ativo', '==', true).get(), CH.where('status', '==', 'HUMANO').limit(300).get()]);
  const treinado = (_u: FirebaseFirestore.DocumentSnapshot) => true; // o treinamento da equipe saiu do SOLUTION
  const disp = eq.docs.filter((u) => disponivel(u) && treinado(u)), noHorario = dentroDoHorario(cfg);
  const carga = new Map<string, number>(disp.map((u) => [u.id, 0]));
  for (const c of abertos.docs) { const uid = c.get('atendente.uid'); if (uid && carga.has(uid)) carga.set(uid, carga.get(uid)! + 1); }
  const escolher = (exceto?: string) => [...carga.entries()].filter(([uid, n]) => uid !== exceto && n < cfg.maxPorAtendente).sort((a, b) => a[1] - b[1])[0]?.[0] || null;
  const lim = cfg.slaPrimeiraMin * MIN;
  let mudou = 0, naFila = 0;
  const fila = abertos.docs.sort((a, b) => (a.get('encaminhadoEm') || a.get('atualizadoEm')) - (b.get('encaminhadoEm') || b.get('atualizadoEm')));
  for (const c of fila) {
    // a pessoa não respondeu a tempo depois da resposta do atendente: encerra com a pesquisa de satisfação
    const ms0: any[] = c.get('msgs') || [], ult = ultimaReal(ms0);
    const limE = limiteEncerrarMin(ms0, !!c.get('abertoPeloSuporte'), cfg);
    if (cfg.encerrarSemRespostaMin > 0 && ult?.de === 'atendente' && !ult.auto && agora() - Number(ult.em) > limE * MIN) {
      const fechou = await db.runTransaction(async (tx) => {
        const s = await tx.get(c.ref); if (!s.exists || s.get('status') !== 'HUMANO') return false;
        const ms = s.get('msgs') || [], u = ultimaReal(ms); if (u?.de !== 'atendente' || u.auto || agora() - Number(u.em) <= limE * MIN) return false;
        tx.update(c.ref, { status: 'CONCLUIDO', concluidoEm: agora(), concluidoPor: 'Encerrado automaticamente (sem resposta)', concluidoUid: s.get('atendente.uid') || null, motivoConclusao: 'Encerrado por falta de resposta', encerradoAuto: true, naoLidoUsuario: true, atualizadoEm: agora(),
          msgs: [...ms, { de: 'bot', t: `Como não recebemos resposta ${limE >= 120 ? `em ${Math.round(limE / 60)} horas` : `em ${limE} minuto(s)`}, este atendimento foi encerrado automaticamente. Se ainda precisar de ajuda, é só iniciar um novo chat.\n\nConta pra gente como foi o atendimento?`, em: agora(), por: 'Assistente DATACON' }].slice(-MAX_MSGS) });
        notificar(tx, s.get('tid'), s.get('uid'), 'CHAMADO_RESPONDIDO', `Atendimento ${protFmt(s.get('protocolo'))} encerrado por falta de resposta. Avalie o atendimento.`, c.ref.id);
        return true;
      });
      if (fechou) { const uid = c.get('atendente.uid'); if (uid && carga.has(uid)) carga.set(uid, Math.max(0, carga.get(uid)! - 1)); mudou++; continue; }
    }
    // "ainda está aí?": 1 minuto antes de encerrar (só quando o prazo é de 3 minutos ou mais)
    if (cfg.encerrarSemRespostaMin >= 3 && ult?.de === 'atendente' && !ult.auto && agora() - Number(ult.em) > (limE - 1) * MIN && Number(c.get('avisoEncerrarEm') || 0) < Number(ult.em))
      await avisar(c.ref, 'avisoEncerrarEm', `${primeiro(c.get('nome'))}, ainda está por aí? Se não responder ${limE >= 120 ? 'em breve' : 'em 1 minuto'}, o atendimento será encerrado.`, (s) => Number(s.get('avisoEncerrarEm') || 0) < Number(ult.em));
    const at = c.get('atendente'), esperando = ultimaDoUsuario(c.get('msgs')), espera = esperando && noHorario ? agora() - esperando : 0;
    const atual = at?.uid ? eq.docs.find((u) => u.id === at.uid) : null;
    let destino: string | null = null, motivo = '';
    if (!at?.uid) {
      if (cfg.autoDistribuir) { destino = escolher(); motivo = 'distribuição automática'; }
      // ninguém livre: avisa a posição na fila (uma vez) e, depois de 10 min, que continua na fila
      if (!destino && cfg.avisosFila !== false) {
        naFila++;
        const pos = naFila, espFila = agora() - Number(c.get('encaminhadoEm') || c.get('atualizadoEm'));
        if (!c.get('avisoFilaEm')) await avisar(c.ref, 'avisoFilaEm', pos > 1 ? `Todos os atendentes estão ocupados no momento. Você é o ${pos}º da fila e será atendido em seguida. Pode continuar escrevendo a sua dúvida por aqui.` : 'Você é o próximo da fila! Um atendente responde em instantes. Pode ir adiantando a sua dúvida por aqui.');
        else if (espFila > 10 * MIN && !c.get('avisoFila2Em') && noHorario) await avisar(c.ref, 'avisoFila2Em', `Obrigado pela paciência! Você continua na fila (${pos}º). Não precisa abrir outro chat: assim que um atendente ficar livre, ele responde aqui.`);
      }
    }
    else if (espera > lim && (!atual || !disponivel(atual))) { destino = escolher(at.uid); motivo = `passou do prazo (${cfg.slaPrimeiraMin} min) e ${atual?.get('nome') || 'o atendente'} não está disponível`; }
    else if (espera > 2 * lim) { destino = escolher(at.uid); motivo = `passou do dobro do prazo sem resposta de ${at.nome}`; }
    // marca o prazo estourado (aparece em vermelho e no Admin Master)
    if (esperando && espera > lim && !c.get('slaEstouradoEm')) await c.ref.update({ slaEstouradoEm: agora() }).catch(() => null);
    if (at?.uid && esperando && espera > lim && Number(c.get('avisoDemoraEm') || 0) < esperando) await avisar(c.ref, 'avisoDemoraEm', `Desculpe a demora, ${primeiro(c.get('nome'))}! O seu atendente já foi avisado e responde em instantes.`, (s) => Number(s.get('avisoDemoraEm') || 0) < esperando);
    if (!destino) continue;
    const u = eq.docs.find((x) => x.id === destino)!, ag = { uid: u.id, nome: String(u.get('nome') || ''), matricula: String(u.get('matricula') || 'SUP') };
    const ok = await db.runTransaction(async (tx) => {
      const s = await tx.get(c.ref); if (!s.exists || s.get('status') !== 'HUMANO') return false;
      if ((s.get('atendente.uid') || null) !== (at?.uid || null)) return false; // alguém mexeu no meio
      const msgs = [...(s.get('msgs') || [])], nRef = c.ref.collection('interno').doc('notas'), n = await tx.get(nRef);
      const novo = s.get('protocolo') ? null : await reservarProtocolo(tx), prot = s.get('protocolo') || novo!.p; novo?.gravar();
      if (at?.uid) msgs.push({ de: 'atendente', t: `Para agilizar, o seu atendimento passou para ${primeiro(ag.nome)}, do SOLUTION.`, em: agora(), por: 'SOLUTION', auto: true });
      msgs.push({ de: 'atendente', t: saudacao(s.get('nome'), ag, prot), em: agora() + 1, por: assinatura(ag), auto: true });
      tx.update(c.ref, { protocolo: prot, atendente: { ...ag, em: agora() }, assumidoEm: s.get('assumidoEm') || agora(), naoLidoEquipe: true, naoLidoUsuario: true, atualizadoEm: agora(), msgs: msgs.slice(-MAX_MSGS), ...(at?.uid ? { redistribuidoEm: agora() } : {}) });
      tx.set(nRef, { itens: [...(n.get('itens') || []), { t: `Atribuído a ${ag.nome} (${ag.matricula}) pelo sistema: ${motivo}.`, em: agora(), por: 'Sistema', acao: true }].slice(-200) });
      return true;
    });
    if (ok) { carga.set(destino, (carga.get(destino) || 0) + 1); if (at?.uid && carga.has(at.uid)) carga.set(at.uid, Math.max(0, carga.get(at.uid)! - 1)); mudou++; }
  }
  return mudou;
}

/** Régua de cobrança: aviso, bloqueio de vendas e suspensão automáticos por atraso. */
async function motorCobranca(cfg: ConfigSuporte) {
  // mensalidades cobradas pelo Nexum Pay: ele gera as faturas e avisa o atraso pela integração (nexumPay.ts)
  if ((await P.doc('nexumPay').get()).get('ligado') === true) return 0;
  await import('./asaas').then((m) => m.rotinaAsaas()).catch(() => null);
  if (!cfg.cobranca.ligado) return 0;
  await gerarMensalidadesDoMes(cfg).catch(() => null);
  const abertas = await COB.where('situacao', '==', 'ABERTA').limit(500).get();
  const porEmpresa = new Map<string, FirebaseFirestore.QueryDocumentSnapshot[]>();
  for (const c of abertas.docs) if (Number(c.get('vencimento')) < agora()) porEmpresa.set(c.get('tid'), [...(porEmpresa.get(c.get('tid')) || []), c]);
  let n = 0;
  for (const [tid, cobs] of porEmpresa) {
    const dias = Math.max(...cobs.map((c) => Math.floor((agora() - Number(c.get('vencimento'))) / DIA))), total = cobs.reduce((s, c) => s + (Number(c.get('valor')) || 0), 0);
    const [t, e] = await Promise.all([T(tid).get(), EMPRESAS.doc(tid).get()]); if (!t.exists) continue;
    const motivo = `Falta de pagamento: ${cobs.length} mensalidade(s) em atraso (${brl(total)}), há ${dias} dia(s)`;
    const passo = dias >= cfg.cobranca.suspenderDias ? 'SUSPENDER' : dias >= cfg.cobranca.bloquearVendasDias ? 'BLOQUEAR' : dias >= cfg.cobranca.avisarDias ? 'AVISAR' : null;
    if (!passo) continue;
    const jaAvisou = cobs.every((c) => Number(c.get('avisadoEm')) > agora() - 3 * DIA);
    if (passo === 'AVISAR' && jaAvisou) continue;
    if (passo === 'BLOQUEAR' && t.get('bloqueioVendas')?.ativo) continue;
    if (passo === 'SUSPENDER' && t.get('situacao') === 'SUSPENSA') continue;
    await db.runTransaction(async (tx) => {
      const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
      if (passo === 'BLOQUEAR' || passo === 'SUSPENDER') tx.update(T(tid), { bloqueioVendas: { ativo: true, motivo, categoria: 'FALTA_PAGAMENTO', em: agora(), por: 'Cobrança automática', auto: true } });
      if (passo === 'SUSPENDER') { tx.update(T(tid), { situacao: 'SUSPENSA' }); tx.update(EMPRESAS.doc(tid), { situacao: 'SUSPENSA', situacaoMotivo: motivo, situacaoEm: agora(), situacaoAuto: true }); }
      if (e.exists) tx.update(EMPRESAS.doc(tid), { 'assinatura.situacao': 'ATRASADA' });
      for (const c of cobs) tx.update(c.ref, { avisadoEm: agora(), ultimoPasso: passo });
      const op = passo === 'SUSPENDER' ? 'Empresa suspensa pela cobrança automática' : passo === 'BLOQUEAR' ? 'Vendas bloqueadas pela cobrança automática' : 'Aviso de mensalidade em atraso';
      aP.registrar({ operacao: op, uid: 'sistema', nome: 'Cobrança automática', papel: 'PLATAFORMA', alvo: tid, motivo });
      aT.registrar({ operacao: op, uid: 'sistema', nome: 'Cobrança automática DATACON', papel: 'PLATAFORMA', alvo: tid, motivo });
      notificar(tx, tid, 'ADMIN', 'SITUACAO_EMPRESA', passo === 'AVISAR' ? `Mensalidade do DATACON em atraso (${brl(total)}). Regularize para evitar o bloqueio das vendas em ${Math.max(0, cfg.cobranca.bloquearVendasDias - dias)} dia(s).`
        : passo === 'BLOQUEAR' ? `As vendas foram bloqueadas por falta de pagamento (${brl(total)} em atraso). Pague a mensalidade para liberar na hora.` : `O DATACON foi suspenso por falta de pagamento (${brl(total)} em atraso). Fale com o SOLUTION.`);
      aP.fechar(); aT.fechar();
    });
    const email = e.get('responsavelEmail');
    if (email && emailLigado() && passo !== 'SUSPENDER') await enviarEmail(email, passo === 'AVISAR' ? 'Mensalidade do DATACON em atraso' : 'Vendas bloqueadas no DATACON', `Olá, ${primeiro(e.get('responsavelNome'))}!\n\n${passo === 'AVISAR' ? 'Identificamos mensalidade em atraso' : 'As vendas da sua empresa foram bloqueadas por mensalidade em atraso'}: ${cobs.map((c) => `${c.get('descricao')} — ${brl(c.get('valor'))}, vencida em ${dataBR(c.get('vencimento'))}`).join('; ')}.\n\nAssim que o pagamento for confirmado, ${passo === 'AVISAR' ? 'tudo continua normalmente' : 'as vendas são liberadas na hora'}. Dúvidas: chat do SOLUTION, dentro do sistema.`, 'cobranca').catch(() => null);
    n++;
  }
  return n;
}

/** Roda o motor no máximo uma vez a cada 50 s (fila) e uma vez por hora (cobrança). */
/** E-mails do Admin Master (donos da plataforma), sem contas de teste nem desativadas. */
async function emailsDonosPlataforma(): Promise<string[]> {
  const s = await db.collection("plataforma").doc("equipe").collection("usuarios").where("papel", "==", "OWNER").get();
  return [...new Set<string>(s.docs.filter((u: any) => u.get("teste") !== true && u.get("ativo") !== false).map((u: any) => String(u.get("email") || "").trim().toLowerCase()).filter((e: string) => e.includes("@")))];
}
/** Manda um aviso por e-mail para o Admin Master. Devolve quantos e-mails saíram. */
async function avisarDonosPlataforma(assunto: string, corpo: string, origem: string) {
  if (!emailLigado()) return 0;
  let n = 0;
  for (const e of await emailsDonosPlataforma()) {
    const r = await enviarEmail(e, assunto, corpo, origem).catch(() => null);
    if (r?.ok) n++;
  }
  return n;
}
function linkPlataforma() {
  try { return `${links().sistema}plataforma`; } catch { return ""; }
}
/** Robô do prazo da equipe técnica: avisa o Admin Master por e-mail quando faltam menos de 12 h e quando o prazo passa (uma vez por chamado). */
async function motorPrazoTecnico() {
  const s = await db.collection("chamadosTecnicos").where("status", "==", "ABERTO").limit(300).get();
  const quando = (ms: number) => new Date(ms - 3 * 36e5).toISOString().slice(0, 16).replace(/^(\d{4})-(\d\d)-(\d\d)T/, "$3/$2/$1 ");
  const vencidos: string[] = [], vencendo: string[] = [];
  for (const d of s.docs) {
    const prazo = Number(d.get("prazoEm")) || 0;
    if (!prazo || d.get("respondidoTecnicoEm")) continue;
    const item = `${d.get("numero")} · ${d.get("assunto")} · aberto por ${d.get("criadoPor")?.nome || "atendente"} · prazo até ${quando(prazo)}`;
    if (prazo <= agora()) {
      if (!d.get("avisoVencidoEm")) { vencidos.push(item); await d.ref.update({ avisoVencidoEm: agora() }); }
    } else if (prazo - agora() <= 12 * 36e5 && !d.get("avisoPrazoEm")) { vencendo.push(item); await d.ref.update({ avisoPrazoEm: agora() }); }
  }
  let emails = 0;
  if (vencidos.length || vencendo.length) {
    const qtd = (n: number) => `${n} chamado${n > 1 ? "s" : ""} técnico${n > 1 ? "s" : ""}`;
    const assunto = vencidos.length ? `DATACON: ${qtd(vencidos.length)} com o prazo de resposta vencido` : `DATACON: ${qtd(vencendo.length)} perto do prazo de resposta`;
    const corpo = `Olá!\n\n${vencidos.length ? `Passaram do prazo de resposta da equipe técnica:\n${vencidos.map((x) => `- ${x}`).join("\n")}\n\n` : ""}${vencendo.length ? `Faltam menos de 12 horas para o prazo de resposta:\n${vencendo.map((x) => `- ${x}`).join("\n")}\n\n` : ""}Responda em Chamados técnicos, no Admin Master${linkPlataforma() ? `:\n${linkPlataforma()}` : "."}\n\nEste aviso é automático e sai uma vez por chamado.\n\nEquipe DATACON`;
    emails = await avisarDonosPlataforma(assunto, corpo, "prazo-tecnico");
  }
  return { vencidos: vencidos.length, vencendo: vencendo.length, emails };
}
/** E-mail para o Admin Master quando a verificação automática acha instabilidade (e quando normaliza). */
async function avisarStatusDonos(mudou: { k: string; status: string; motivo: string }[]) {
  const ruim = mudou.filter((x) => x.status !== "OK");
  const assunto = ruim.length ? `DATACON: instabilidade em ${ruim.map((x) => NOME_COMP[x.k]).join(", ")}` : `DATACON: normalizado (${mudou.map((x) => NOME_COMP[x.k]).join(", ")})`;
  const corpo = `Olá!\n\nA verificação automática do DATACON encontrou:\n${mudou.map((x) => `- ${NOME_COMP[x.k]}: ${x.status === "OK" ? "normalizado" : `instabilidade detectada (${x.motivo})`}`).join("\n")}\n\n${ruim.length ? "A página de status já mostra o aviso automático para as empresas. " : ""}Confira o status do sistema no Admin Master${linkPlataforma() ? `:\n${linkPlataforma()}` : "."}\n\nEste e-mail é automático: sai uma vez quando o serviço fica instável e outra quando normaliza.\n\nEquipe DATACON`;
  return avisarDonosPlataforma(assunto, corpo, "status-sistema");
}

export async function rodarMotor(forcar = false) {
  const m = await MOTOR.get(), cfg = await configSuporte(), r: any = {};
  if (forcar || agora() - (Number(m.get('filaEm')) || 0) > 50e3) { await MOTOR.set({ filaEm: agora() }, { merge: true }); r.fila = await motorFila(cfg).catch((e) => String(e?.message || e)); r.incidentes = await motorIncidentes(cfg).catch((e) => String(e?.message || e)); }
  if (forcar || agora() - (Number(m.get('statusEm')) || 0) > 120e3) { await MOTOR.set({ statusEm: agora() }, { merge: true }); r.status = await motorStatus().catch((e) => String(e?.message || e)); }
  if (forcar || agora() - (Number(m.get('cobrancaEm')) || 0) > 3600e3) { await MOTOR.set({ cobrancaEm: agora() }, { merge: true }); r.cobranca = await motorCobranca(cfg).catch((e) => String(e?.message || e)); }
  if (forcar || agora() - (Number(m.get('prazoTecEm')) || 0) > 1800e3) { await MOTOR.set({ prazoTecEm: agora() }, { merge: true }); r.prazoTecnico = await motorPrazoTecnico().catch((e) => String(e?.message || e)); }
  return r;
}
export const suporteMotorAgendado = onSchedule({ schedule: 'every 5 minutes', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => { await rodarMotor(); });
export const rodarMotorSuporte = chamada('rodarMotorSuporte', async (req) => { await exigirPlataforma(req, ['OWNER']); return rodarMotor(true); });

// ================================================================================================= etiquetas
export const etiquetarChamado = chamada('etiquetarChamado', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const etiquetas = (Array.isArray(req.data?.etiquetas) ? req.data.etiquetas : []).map((x: any) => texto(x, 30)).filter(Boolean).slice(0, 8);
  await CH.doc(String(req.data?.id || '')).update({ etiquetas });
  return { ok: true };
});

// ================================================================================================= base de conhecimento
let cacheBase: { em: number; itens: Artigo[] } | null = null;
/** Artigos ativos da base editável (o assistente do chat usa antes dos artigos fixos). Cache de 5 minutos. */
export async function artigosDaBase(): Promise<Artigo[]> {
  if (cacheBase && agora() - cacheBase.em < 5 * MIN) return cacheBase.itens;
  try {
    const s = await BASE.where('ativo', '==', true).limit(300).get();
    cacheBase = { em: agora(), itens: s.docs.map((d) => ({ id: 'kb_' + d.id, titulo: String(d.get('titulo') || ''), texto: String(d.get('texto') || ''), palavras: (d.get('palavras') || []) as string[], substitui: d.get('origem') || null, imagens: (d.get('passos') || []).filter((x: any) => x?.imagem).length })) };
  } catch { cacheBase = { em: agora(), itens: [] }; }
  return cacheBase.itens;
}
const CAT_BASE = ['LOGIN', 'CADASTRO', 'FUNCIONALIDADE', 'PROBLEMA', 'CANCELAMENTO', 'OUTRO', 'VENDAS', 'CAIXA', 'ESTOQUE', 'FINANCEIRO', 'FISCAL', 'IMPRESSORA', 'METAS'];
type Imagem = { id: string; nome: string; tipo: string; tamanho: number };
/** Artigo com passo a passo e imagens: o texto (usado pelo assistente e pela IA) é montado dos passos. */
export const salvarArtigoBase = chamada('salvarArtigoBase', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {};
  const passos = (Array.isArray(d.passos) ? d.passos : []).slice(0, 15).map((x: any) => ({ texto: String(x?.texto || '').slice(0, 800).trim(),
    imagem: x?.imagem?.id && /^[a-z0-9]+$/.test(String(x.imagem.id)) ? { id: String(x.imagem.id), nome: texto(x.imagem.nome, 120), tipo: String(x.imagem.tipo || 'image/jpeg'), tamanho: Number(x.imagem.tamanho) || 0 } as Imagem : null })).filter((x: any) => x.texto || x.imagem);
  const resumo = String(d.resumo || '').slice(0, 600).trim();
  const textoArt = passos.length ? `${resumo ? `${resumo}\n` : ''}${passos.filter((x: any) => x.texto).map((x: any, i: number) => `${i + 1}. ${x.texto}`).join('\n')}` : String(d.texto || '').slice(0, 6000).trim();
  const art = { titulo: texto(d.titulo, 120), resumo, passos, texto: textoArt, categoria: CAT_BASE.includes(d.categoria) ? d.categoria : 'FUNCIONALIDADE', ativo: d.ativo !== false, publico: d.publico !== false,
    palavras: (Array.isArray(d.palavras) ? d.palavras : String(d.palavras || '').split(',')).map((x: any) => texto(x, 40).toLowerCase()).filter((x: string) => x.length >= 3).slice(0, 25), atualizadoEm: agora(), atualizadoPor: p.nome };
  if (art.titulo.length < 4 || art.texto.length < 10) throw erro('invalid-argument', 'Escreva o título e pelo menos um passo do artigo.');
  if (!art.palavras.length) throw erro('invalid-argument', 'Informe palavras-chave (separadas por vírgula) para o assistente achar o artigo.');
  const ref = d.id ? BASE.doc(String(d.id)) : BASE.doc();
  await ref.set(d.id ? art : { ...art, criadoEm: agora(), criadoPor: p.nome, usos: 0, util: 0, naoUtil: 0, ...(d.origem ? { origem: texto(d.origem, 40) } : {}) }, { merge: true });
  cacheBase = null;
  return { id: ref.id };
});
export const excluirArtigoBase = chamada('excluirArtigoBase', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  await BASE.doc(String(req.data?.id || '')).delete(); cacheBase = null;
  return { ok: true };
});
/** Imagem de um passo do artigo (só imagem, até 5 MB). */
export const enviarImagemBase = chamada('enviarImagemBase', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const { salvarAnexo } = await import('./centralSuporte');
  const a = await salvarAnexo('base', req.data?.anexo, p.uid);
  if (!a.tipo.startsWith('image/')) { await getStorage().bucket().file(`base/${a.id}`).delete().catch(() => null); throw erro('invalid-argument', 'Envie uma imagem (JPG, PNG, WEBP ou GIF).'); }
  return a;
});
/** Qualquer pessoa logada (empresa ou plataforma) vê as imagens da base. */
export const imagemBase = chamada('imagemBase', async (req) => {
  exigirLogin(req);
  const id = String(req.data?.id || '');
  if (!/^[a-z0-9]{6,40}$/.test(id)) throw erro('invalid-argument', 'Imagem inválida.');
  const f = getStorage().bucket().file(`base/${id}`), [b] = await f.download().catch(() => { throw erro('not-found', 'Imagem não encontrada.'); });
  return { id, base64: b.toString('base64'), tipo: 'image/jpeg' };
});
/** "Isso ajudou?" no artigo. */
export const avaliarArtigoBase = chamada('avaliarArtigoBase', async (req) => {
  exigirLogin(req);
  const ref = BASE.doc(String(req.data?.id || '')), util = req.data?.util === true;
  await db.runTransaction(async (tx) => { const s = await tx.get(ref); if (s.exists) tx.update(ref, util ? { util: (Number(s.get('util')) || 0) + 1 } : { naoUtil: (Number(s.get('naoUtil')) || 0) + 1 }); });
  return { ok: true };
});
/** Copia os artigos fixos do assistente para a base, para a equipe colocar imagens e editar (o fixo deixa de valer). */
export const importarArtigosPadrao = chamada('importarArtigosPadrao', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const ja = new Set((await BASE.select('origem').get()).docs.map((x) => x.get('origem')).filter(Boolean));
  const cat: Record<string, string> = { login: 'LOGIN', senha: 'LOGIN', doisfatores: 'LOGIN', 'cadastro-empresa': 'CADASTRO', usuarios: 'CADASTRO', venda: 'VENDAS', pagamento: 'CAIXA', caixa: 'CAIXA', estoque: 'ESTOQUE', acessorios: 'ESTOQUE', transferencia: 'ESTOQUE', inventario: 'ESTOQUE', etiquetas: 'IMPRESSORA', devolucao: 'VENDAS', cancelamento: 'CANCELAMENTO', garantia: 'VENDAS', financeiro: 'FINANCEIRO', conciliacao: 'FINANCEIRO', nota: 'FISCAL', compras: 'ESTOQUE', metas: 'METAS', relatorios: 'FUNCIONALIDADE', documentos: 'FUNCIONALIDADE', lento: 'PROBLEMA' };
  const novos = ARTIGOS.filter((a) => !ja.has(a.id)), b = db.batch();
  for (const a of novos) {
    const passos = a.texto.split('\n').map((l) => l.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean).map((t) => ({ texto: t, imagem: null }));
    b.set(BASE.doc(), { titulo: a.titulo, resumo: '', passos, texto: a.texto, categoria: cat[a.id] || 'FUNCIONALIDADE', ativo: true, publico: true, palavras: a.palavras.slice(0, 25), origem: a.id, criadoEm: agora(), criadoPor: p.nome, atualizadoEm: agora(), atualizadoPor: p.nome, usos: 0, util: 0, naoUtil: 0 });
  }
  if (novos.length) await b.commit();
  cacheBase = null;
  return { criados: novos.length };
});

// ================================================================================================= IA do atendente
/** 13/12: fatos fixos do sistema para a IA do suporte não mandar a pessoa ao lugar errado (caso real: CNPJ da loja na NFC-e). */
const FATOS_SUPORTE = 'Fatos do sistema: o CNPJ de cada loja fica no menu Lojas (abrir a loja e tocar em Alterar), não em Configurações; com uma loja só, a nota usa o CNPJ da empresa. Provedor fiscal, token e NCMs ficam em Configurações > Nota fiscal. Só o administrador da empresa altera lojas e configurações. Não peça Ctrl+F5 para erro de cadastro ou de configuração, só quando a tela estiver desatualizada.';
/** Resumo da conversa ou sugestão de resposta, pelo provedor de IA da plataforma. Não manda CPF nem telefone. */
const semAcento = (t: string) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Sem provedor de IA (ou com ele fora do ar): resumo e sugestão montados pela base de conhecimento e pelas respostas prontas. */
async function iaLocal(s: FirebaseFirestore.DocumentSnapshot, modo: 'resumo' | 'sugestao') {
  const ms: any[] = (s.get('msgs') || []).filter((m: any) => !m.aviso), dele = ms.filter((m) => m.de === 'user'), ult = dele[dele.length - 1]?.t || s.get('assunto') || '';
  if (modo === 'sugestao') {
    const base = await artigosDaBase(), r = respostaAutomatica(ult, base);
    if (r) return r.texto.replace(/\n\nIsso resolveu\?.*$/s, '\n\nConseguiu fazer? Se aparecer alguma mensagem, me mande aqui.');
    const rp = await RP.where('ativo', '==', true).limit(200).get().catch(() => null), k = semAcento(ult).split(/\W+/).filter((x) => x.length >= 4);
    const melhor = rp?.docs.map((d) => ({ t: String(d.get('texto') || ''), n: k.filter((w) => semAcento(`${d.get('titulo')} ${d.get('texto')} ${(d.get('etiquetas') || []).join(' ')}`).includes(w)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0];
    if (melhor) return melhor.t.replace(/\{nome\}/g, primeiro(s.get('nome'))).replace(/\{empresa\}/g, s.get('empresaNome') || '').replace(/\{protocolo\}/g, protFmt(s.get('protocolo'))).replace(/\{codigoEmpresa\}/g, s.get('empresaCodigo') || '').replace(/\{ordem\}/g, s.get('ordemProtocolo') || 'a ordem').replace(/\{\w+\}/g, '');
    return `Entendi, ${primeiro(s.get('nome'))}. Pode me contar com mais detalhes em qual tela você estava e qual mensagem apareceu? Se puder, mande um print pelo clipe aqui do chat.`;
  }
  const tudo = semAcento(dele.map((m) => m.t).join(' ')), irritado = /absurd|pessim|horrivel|ridicul|vergonha|cansad|!!|nao aguento|descaso|procon|reclame aqui/.test(tudo), cancelar = /cancel|desistir|sair do sistema|rescind/.test(tudo);
  return [`1) Pedido: ${String(dele[0]?.t || s.get('assunto') || '').slice(0, 160)}${dele.length > 1 ? ` · última mensagem: ${String(ult).slice(0, 120)}` : ''}`,
    `2) Andamento: ${ms.filter((m) => m.de === 'atendente' && !m.auto).length} resposta(s) do suporte, ${dele.length} mensagem(ns) da pessoa${ms.some((m) => m.arquivo) ? ', com arquivo anexado' : ''}${s.get('ordemProtocolo') ? `, ordem ${s.get('ordemProtocolo')}` : ''}${s.get('tecnicoNumero') ? `, chamado técnico ${s.get('tecnicoNumero')}` : ''}.`,
    `3) Humor: ${irritado ? 'irritada/impaciente' : 'calma'}${cancelar ? ' · falou em cancelar' : ''}.`,
    `4) Próximo passo: ${s.get('status') === 'CONCLUIDO' ? 'atendimento concluído' : ms[ms.length - 1]?.de === 'user' ? 'responder a última mensagem da pessoa' : 'aguardar o retorno da pessoa'}.`].join('\n');
}

export const iaSuporte = chamada('iaSuporte', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const s = await CH.doc(String(req.data?.id || '')).get(); if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
  if (req.data?.modo === 'revisar') {
    const rasc = texto(req.data?.texto, 4000), estilo = ['corrigir', 'curta', 'acolhedora'].includes(req.data?.estilo) ? String(req.data.estilo) : 'corrigir';
    if (rasc.length < 3) throw erro('invalid-argument', 'Escreva a resposta antes de pedir a revisão.');
    const mr = await modelo().catch(() => null);
    if (!mr) return { texto: rasc, modo: 'revisar', semIA: true, aviso: 'Provedor de IA não configurado (Admin Master → Provedor de IA): o texto ficou como estava.' };
    const pedido = ({ corrigir: 'Corrija ortografia, acentuação, pontuação e concordância. Mantenha o mesmo tamanho, o mesmo tom e as mesmas informações.', curta: 'Deixe a mensagem mais curta e direta, sem perder nenhuma informação, número, passo ou prazo.', acolhedora: 'Deixe a mensagem mais acolhedora e educada, sem ficar longa e sem perder nenhuma informação, número, passo ou prazo.' } as Record<string, string>)[estilo];
    const sisR = `Você revisa a mensagem que um atendente do SOLUTION (suporte do sistema DATACON) vai mandar para o usuário. ${pedido} Português do Brasil. Não acrescente fatos, promessas, prazos, valores ou links que não estejam no texto. Não remova números de protocolo, ordem ou matrícula. Responda só com a mensagem revisada, sem aspas e sem comentários.`;
    try { const r = String(await chat(mr, sisR, rasc, false, 900)).trim().replace(/^["“]+|["”]+$/g, '').trim(); if (r) return { texto: r.slice(0, 4000), modo: 'revisar', estilo }; } catch (e: any) {
      return { texto: rasc, modo: 'revisar', semIA: true, aviso: `A IA não respondeu (${String(e?.message || e).slice(0, 80)}): o texto ficou como estava.` };
    }
    return { texto: rasc, modo: 'revisar', semIA: true, aviso: 'A IA respondeu vazio: o texto ficou como estava.' };
  }
  const modo = req.data?.modo === 'sugestao' ? 'sugestao' : 'resumo';
  const m = await modelo().catch(() => null);
  if (!m) return { texto: await iaLocal(s, modo), modo, semIA: true, aviso: 'Provedor de IA não configurado (Admin Master → Provedor de IA): texto montado pela base de conhecimento.' };
  const limpa = (t: string) => String(t || '').replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, '[CPF]').replace(/\(?\d{2}\)?\s?9?\d{4}-?\d{4}/g, '[telefone]').slice(0, 1200);
  const conversa = (s.get('msgs') || []).filter((x: any) => !x.aviso).slice(-40).map((x: any) => `${x.de === 'user' ? 'USUÁRIO' : x.de === 'bot' ? 'ASSISTENTE' : 'ATENDENTE'}: ${limpa(x.t)}`).join('\n');
  const base = (await artigosDaBase()).slice(0, 40).map((a) => `- ${a.titulo}: ${a.texto.slice(0, 300)}`).join('\n');
  const contexto = `Sistema: DATACON (vendas de celulares, caixa, estoque com IMEI, clientes, notas fiscais, Minhas Metas). Usuário: ${primeiro(s.get('nome'))} (${s.get('papel')}) da empresa ${s.get('empresaNome')}. Assunto: ${s.get('assunto')}.`;
  const sistema = modo === 'resumo'
    ? 'Você ajuda a equipe do SOLUTION. Resuma o atendimento em português do Brasil, em até 6 linhas: 1) o que a pessoa precisa; 2) o que já foi feito; 3) humor da pessoa (calma, impaciente ou irritada) e se falou em cancelar; 4) próximo passo sugerido. Não invente fatos.'
    : `Você escreve respostas para o atendente do SOLUTION mandar ao usuário. Português do Brasil, educado, direto, no máximo 6 linhas, com passo a passo numerado quando for instrução. Use os artigos da base quando servirem. Não prometa prazos nem devoluções de dinheiro. Não peça senha. Se não souber, sugira encaminhar à equipe técnica. Responda só com o texto da mensagem. ${FATOS_SUPORTE}\n\nArtigos da base:\n${base || '(nenhum)'}`;
  try { const t = (await chat(m, sistema, `${contexto}\n\nConversa:\n${conversa}`)).trim(); if (t) return { texto: t, modo }; } catch (e: any) {
    return { texto: await iaLocal(s, modo), modo, semIA: true, aviso: `A IA não respondeu (${/401|403/.test(String(e?.message)) ? 'chave recusada pelo provedor' : /429/.test(String(e?.message)) ? 'limite de uso atingido' : e?.name === 'TimeoutError' ? 'demorou demais' : String(e?.message || e).slice(0, 80)}): texto montado pela base de conhecimento.` };
  }
  return { texto: await iaLocal(s, modo), modo, semIA: true, aviso: 'A IA respondeu vazio: texto montado pela base de conhecimento.' };
});

/** Assistente do chat (lado da empresa): quando nenhum artigo serve, a IA tenta responder só com o que está na base. "NAO_SEI" → atendente humano. */
export async function respostaIAChat(pergunta: string): Promise<string | null> {
  if ((await configSuporte()).iaNoChat === false) return null;
  const m = await modelo().catch(() => null); if (!m || pergunta.trim().length < 8) return null;
  const base = (await artigosDaBase()).slice(0, 60).map((a) => `- ${a.titulo}: ${a.texto.slice(0, 400)}`).join('\n');
  const sis = `Você é o Assistente DATACON, que tira dúvidas de quem usa o sistema DATACON (lojas de celular: vendas, caixa, estoque com IMEI, clientes, nota fiscal, Minhas Metas). Responda em português do Brasil, em no máximo 6 linhas, com passo a passo numerado, USANDO SÓ as informações dos artigos abaixo. ${FATOS_SUPORTE} Se os artigos não respondem, se a pessoa relata erro, bloqueio, cobrança, cancelamento ou pede uma pessoa, responda exatamente NAO_SEI. Nunca peça senha nem dados de clientes.\n\nArtigos:\n${base || '(nenhum)'}`;
  try { const t = (await chat(m, sis, pergunta.slice(0, 800))).trim(); return !t || /NAO_SEI|NÃO_SEI/i.test(t) ? null : t.slice(0, 1500); } catch { return null; }
}

// ================================================================================================= mensalidades (cobranças)
const competenciaDe = (ms: number) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 7);
/** Gera as mensalidades do mês das empresas com assinatura (idempotente: uma por empresa e mês). */
async function gerarMensalidadesDoMes(cfg: ConfigSuporte, competencia = competenciaDe(agora()), forcar = false) {
  const hoje = new Date(agora() - 3 * 3600e3);
  if (!forcar && hoje.getUTCDate() < cfg.cobranca.diaGerar) return 0;
  const [ano, mes] = competencia.split('-').map(Number);
  const es = await EMPRESAS.limit(1000).get();
  let n = 0;
  for (const e of es.docs) {
    const a = e.get('assinatura') || {}, valor = Number(a.valor) || 0;
    if (!['EM_DIA', 'PENDENTE', 'ATRASADA'].includes(a.situacao) || valor <= 0 || e.get('situacao') === 'CANCELADA') continue;
    const ref = COB.doc(`${e.id}_${competencia}`);
    const venc = Date.UTC(ano, mes - 1, Math.min(28, Number(a.diaVencimento) || 10), 23 + 3, 59);
    const criou = await db.runTransaction(async (tx) => { const s = await tx.get(ref); if (s.exists) return false;
      tx.create(ref, { tid: e.id, empresaNome: e.get('nomeFantasia') || e.get('razaoSocial') || e.id, empresaCodigo: e.get('codigo') || codigoEmpresa(e.id), competencia, descricao: `Mensalidade ${String(mes).padStart(2, '0')}/${ano} · ${e.get('plano') || 'DATACON'}`, valor, vencimento: venc, situacao: 'ABERTA', criadoEm: agora(), criadoPor: 'Sistema', automatica: true });
      return true; });
    if (criou) n++;
  }
  return n;
}
export const gerarMensalidades = chamada('gerarMensalidades', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const comp = /^\d{4}-\d{2}$/.test(String(req.data?.competencia || '')) ? String(req.data.competencia) : competenciaDe(agora());
  return { criadas: await gerarMensalidadesDoMes(await configSuporte(), comp, true), competencia: comp };
});
/** Lança (ou edita) uma cobrança avulsa ou mensalidade. */
export const salvarCobranca = chamada('salvarCobranca', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {}, tid = String(d.tid || '');
  const valor = Math.round((Number(d.valor) || 0) * 100) / 100, venc = Number(d.vencimento), descricao = texto(d.descricao, 120);
  if (valor <= 0 || !venc || descricao.length < 3) throw erro('invalid-argument', 'Informe descrição, valor e vencimento.');
  const e = await EMPRESAS.doc(tid).get(); if (!e.exists) throw erro('not-found', 'Empresa não encontrada.');
  const ref = d.id ? COB.doc(String(d.id)) : COB.doc();
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (d.id && (!s.exists || s.get('situacao') !== 'ABERTA')) throw erro('failed-precondition', 'Só cobranças em aberto podem ser alteradas.');
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(ref, { tid, empresaNome: e.get('nomeFantasia') || e.get('razaoSocial') || tid, empresaCodigo: e.get('codigo') || codigoEmpresa(tid), competencia: competenciaDe(venc), descricao, valor, vencimento: venc, situacao: 'ABERTA', atualizadoEm: agora(), ...(d.id ? {} : { criadoEm: agora(), criadoPor: p.nome }) }, { merge: true });
    a.registrar({ operacao: d.id ? 'Cobrança alterada' : 'Cobrança lançada', uid: p.uid, nome: p.nome, papel: p.papel, alvo: tid, depois: { descricao, valor, vencimento: venc } });
    a.fechar();
  });
  return { id: ref.id };
});
/** Baixa (pagamento) ou cancelamento. Pagou tudo: libera sozinho o que a cobrança automática bloqueou. */
/** Depois de um pagamento: se não sobrou atraso, desfaz o bloqueio/suspensão automáticos e deixa a assinatura em dia. */
export async function liberarAposPagamento(tid: string, p: { uid: string; nome: string; papel: string }) {
  // ainda tem atraso? se não, desfaz o que a cobrança automática fez
  const resto = (await COB.where('tid', '==', tid).get()).docs.filter((c) => c.get('situacao') === 'ABERTA' && Number(c.get('vencimento')) < agora());
  let liberou = false;
  if (!resto.length) {
    liberou = await db.runTransaction(async (tx) => {
      const [t, e] = await Promise.all([tx.get(T(tid)), tx.get(EMPRESAS.doc(tid))]);
      const vendasAuto = !!t.get('bloqueioVendas')?.auto, suspAuto = t.get('situacao') === 'SUSPENSA' && !!e.get('situacaoAuto');
      const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
      if (vendasAuto) tx.update(T(tid), { bloqueioVendas: null });
      if (suspAuto) { tx.update(T(tid), { situacao: 'ATIVA' }); tx.update(EMPRESAS.doc(tid), { situacao: 'ATIVA', situacaoAuto: false, situacaoMotivo: 'Pagamento confirmado', situacaoEm: agora() }); }
      if (e.exists && ['ATRASADA', 'PENDENTE'].includes(e.get('assinatura')?.situacao)) tx.update(EMPRESAS.doc(tid), { 'assinatura.situacao': 'EM_DIA' });
      if (vendasAuto || suspAuto) {
        const op = suspAuto ? 'Empresa reativada: pagamento confirmado' : 'Vendas liberadas: pagamento confirmado';
        aP.registrar({ operacao: op, uid: p.uid, nome: p.nome, papel: p.papel, alvo: tid }); aT.registrar({ operacao: op, uid: 'sistema', nome: 'Cobrança automática DATACON', papel: 'PLATAFORMA', alvo: tid });
        notificar(tx, tid, 'ADMIN', 'SITUACAO_EMPRESA', 'Pagamento confirmado. Obrigado! Tudo liberado no DATACON.');
      }
      aP.fechar(); aT.fechar();
      return vendasAuto || suspAuto;
    });
  }
  return liberou;
}
export const baixarCobranca = chamada('baixarCobranca', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {}, ref = COB.doc(String(d.id || '')), cancelar = d.cancelar === true;
  const forma = texto(d.forma, 40) || 'PIX', obs = texto(d.obs, 200);
  if (cancelar && obs.length < 3) throw erro('invalid-argument', 'Informe o motivo do cancelamento.');
  const tid = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Cobrança não encontrada.');
    if (s.get('situacao') !== 'ABERTA') throw erro('failed-precondition', 'Esta cobrança não está em aberto.');
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.update(ref, cancelar ? { situacao: 'CANCELADA', canceladaEm: agora(), canceladaPor: p.nome, obs } : { situacao: 'PAGA', pagoEm: Number(d.pagoEm) || agora(), forma, baixadaPor: p.nome, obs });
    a.registrar({ operacao: cancelar ? 'Cobrança cancelada' : 'Pagamento de cobrança registrado', uid: p.uid, nome: p.nome, papel: p.papel, alvo: s.get('tid'), depois: { descricao: s.get('descricao'), valor: s.get('valor'), forma }, motivo: obs || undefined });
    a.fechar();
    return s.get('tid') as string;
  });
  const liberou = await liberarAposPagamento(tid, p);
  return { ok: true, liberou };
});
/** Cobranças de uma empresa (ficha do suporte) ou visão geral (Admin Master). */
export const listarCobrancas = chamada('listarCobrancas', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const tid = String(req.data?.tid || '');
  const s = tid ? await COB.where('tid', '==', tid).get() : await COB.where('situacao', '==', String(req.data?.situacao || 'ABERTA')).limit(500).get();
  const itens = s.docs.map((d) => ({ id: d.id, ...d.data(), diasAtraso: d.get('situacao') === 'ABERTA' && d.get('vencimento') < agora() ? Math.floor((agora() - d.get('vencimento')) / DIA) : 0 })).sort((a: any, b: any) => b.vencimento - a.vencimento);
  return { itens: itens.slice(0, 300) };
});

// ================================================================================================= avisos e status
const TIPOS_AVISO = ['INFO', 'NOVIDADE', 'ALERTA', 'MANUTENCAO'], PORTAIS = ['admin', 'gerente', 'vendedor', 'caixa'];
export const salvarAvisoPlataforma = chamada('salvarAvisoPlataforma', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {};
  const tidAlvo = d.tid ? String(d.tid) : null, empAlvo = tidAlvo ? await db.collection('tenants').doc(tidAlvo).get() : null;
  if (tidAlvo && !empAlvo?.exists) throw erro('not-found', 'Empresa não encontrada.');
  const av = { tid: tidAlvo, empresaNome: empAlvo?.get('nome') || null, autor: p.nome, itens: (Array.isArray(d.itens) ? d.itens : String(d.itens || '').split('\n')).map((x: any) => texto(x, 160)).filter(Boolean).slice(0, 12), titulo: texto(d.titulo, 80), texto: texto(d.texto, 400), tipo: TIPOS_AVISO.includes(d.tipo) ? d.tipo : 'INFO', inicio: Number(d.inicio) || agora(), fim: Number(d.fim) || agora() + 7 * DIA,
    portais: (Array.isArray(d.portais) ? d.portais : PORTAIS).filter((x: string) => PORTAIS.includes(x)), ativo: d.ativo !== false, link: /^https:\/\//.test(String(d.link || '')) ? String(d.link).slice(0, 300) : null, imagem: /^[a-z0-9]{6,40}$/.test(String(d.imagem?.id || '')) ? { id: String(d.imagem.id), nome: texto(d.imagem.nome, 120) } : null, popup: d.popup === true || !!d.imagem?.id, atualizadoEm: agora(), por: p.nome };
  if (av.titulo.length < 3 && !av.imagem) throw erro('invalid-argument', 'Escreva o título do aviso ou anexe a imagem.');
  if (!av.portais.length) throw erro('invalid-argument', 'Escolha ao menos um portal.');
  if (av.fim <= av.inicio) throw erro('invalid-argument', 'O fim precisa ser depois do início.');
  const ref = d.id ? AVISOS.doc(String(d.id)) : AVISOS.doc();
  await ref.set(d.id ? av : { ...av, criadoEm: agora() }, { merge: true });
  return { id: ref.id };
});
export const excluirAvisoPlataforma = chamada('excluirAvisoPlataforma', async (req) => { await exigirPlataforma(req, ['OWNER', 'SUPORTE']); await AVISOS.doc(String(req.data?.id || '')).delete(); return { ok: true }; });

const COMP = ['servidor', 'caixa', 'fiscal', 'metas', 'email', 'ia', 'cobranca'];
const NOME_COMP: Record<string, string> = { servidor: 'Sistema e acesso', caixa: 'Caixa e pagamentos', fiscal: 'Nota fiscal', metas: 'Minhas Metas', email: 'E-mails', ia: 'Inteligência artificial', cobranca: 'Boletos (Asaas)' };
/** Robô: testa os serviços externos (Brevo, provedor de IA e Asaas) a cada 15 minutos. */
async function testarExternos(): Promise<Record<string, { ok: boolean | null; ms: number; motivo: string }>> {
  const r: Record<string, { ok: boolean | null; ms: number; motivo: string }> = {};
  const medir = async (k: string, fn: () => Promise<boolean | null>) => { const t = Date.now(); try { const ok = await fn(); r[k] = { ok, ms: Date.now() - t, motivo: ok === false ? 'não respondeu como esperado' : '' }; } catch (e: any) { r[k] = { ok: false, ms: Date.now() - t, motivo: String(e?.message || e).slice(0, 80) }; } };
  await medir('email', async () => { const k = process.env.BREVO_API_KEY; if (!k) return null; const x = await fetch('https://api.brevo.com/v3/account', { headers: { 'api-key': String(k) }, signal: AbortSignal.timeout(10000) }); return x.ok; });
  await medir('ia', async () => { const m = await modelo().catch(() => null); if (!m) return null; const x = await fetch(m.url.replace(/\/chat\/completions\/?$/, '') + '/models', { headers: { Authorization: `Bearer ${m.chave}` }, signal: AbortSignal.timeout(10000) }); return x.ok; });
  await medir('cobranca', async () => { const a = await db.collection('plataforma').doc('asaas').get(); if (!a.get('chave') || a.get('ativo') === false) return null; const { statusAsaasInterno } = await import('./asaas'); return statusAsaasInterno(); });
  return r;
}
const NIVEL: Record<string, number> = { OK: 0, MANUTENCAO: 1, INSTAVEL: 2, FORA: 3 };
/**
 * Status do sistema: automático. A cada verificação (motor do suporte) o servidor olha os erros internos dos últimos
 * 15 minutos por serviço, os e-mails que falharam e os problemas gerais abertos no suporte. O Admin Master/suporte
 * pode fixar um serviço à mão (ex.: manutenção) por algumas horas; depois volta ao automático.
 * Quando a verificação automática acha instabilidade, o Admin Master recebe um e-mail (e outro quando normaliza).
 */
export async function motorStatus() {
  const desde = agora() - 15 * MIN, t0 = agora();
  const [st, erros, emails, inc] = await Promise.all([STATUS.get(), db.collection('plataforma').doc('tecnico').collection('erros').where('em', '>=', desde).limit(400).get(),
    db.collection('plataforma').doc('tecnico').collection('emails').where('em', '>=', agora() - 30 * MIN).limit(200).get(), INC.where('status', '==', 'ABERTO').get()]);
  const bancoMs = agora() - t0;
  const ext = agora() - (Number(st.get('externosEm')) || 0) > 15 * MIN ? await testarExternos().catch(() => null) : null;
  const externos = ext || st.get('externos') || {};
  const qtd: Record<string, number> = { servidor: erros.size, caixa: 0, fiscal: 0, metas: 0, email: 0 };
  for (const e of erros.docs) { const f = String(e.get('funcao') || ''); if (/caixa|pagament|receb|sangria|suprimento|maquin|cobrancapos|tef/i.test(f)) qtd.caixa++; else if (/fiscal|nfce|nota/i.test(f)) qtd.fiscal++; else if (/meta|comiss|ranking/i.test(f)) qtd.metas++; }
  const falhasEmail = emails.docs.filter((x) => !x.get('ok') && !/não configurado|inválido|sem e-mail/i.test(String(x.get('erro') || ''))).length;
  const auto: Record<string, { status: string; motivo: string }> = {};
  for (const k of COMP) auto[k] = { status: 'OK', motivo: '' };
  const marca = (k: string, status: string, motivo: string) => { if (NIVEL[status] > NIVEL[auto[k].status]) auto[k] = { status, motivo }; };
  if (bancoMs > 3000) marca('servidor', 'INSTAVEL', `banco de dados lento (${bancoMs} ms)`);
  if (qtd.servidor >= 15) marca('servidor', 'INSTAVEL', `${qtd.servidor} erros internos em 15 min`);
  for (const k of ['caixa', 'fiscal', 'metas']) if (qtd[k] >= 3) marca(k, 'INSTAVEL', `${qtd[k]} erros em 15 min`);
  if (falhasEmail >= 3 && falhasEmail >= emails.size / 2) marca('email', 'INSTAVEL', `${falhasEmail} e-mails falharam em 30 min`);
  for (const [k, x] of Object.entries(externos as Record<string, any>)) if (x?.ok === false) marca(k, k === 'email' && qtd.email === 0 ? 'INSTAVEL' : 'INSTAVEL', `teste automático falhou${x.motivo ? `: ${x.motivo}` : ''}`);
  const TEMA_COMP: Record<string, string> = { caixa: 'caixa', pagamento: 'caixa', impressao: 'caixa', fiscal: 'fiscal', metas: 'metas', lentidao: 'servidor', acesso: 'servidor', vendas: 'servidor', estoque: 'servidor' };
  for (const i of inc.docs) { const k = TEMA_COMP[i.get('tema')]; if (k) marca(k, 'INSTAVEL', `vários chamados sobre ${String(i.get('rotulo')).toLowerCase()}`); }
  const manual: Record<string, any> = { ...(st.get('manual') || {}) };
  for (const k of Object.keys(manual)) if (!manual[k]?.status || Number(manual[k].ate) < agora()) delete manual[k];
  const comp: Record<string, string> = {}, origem: Record<string, string> = {};
  for (const k of COMP) { comp[k] = manual[k]?.status || auto[k].status; origem[k] = manual[k] ? 'manual' : 'auto'; }
  const ant: Record<string, string> = st.get('componentes') || {}, hist = [...(st.get('historico') || [])];
  for (const k of COMP) if ((ant[k] || 'OK') !== comp[k] && origem[k] === 'auto')
    hist.unshift({ em: agora(), por: 'Verificação automática', mensagem: comp[k] === 'OK' ? `${NOME_COMP[k]}: normalizado.` : `${NOME_COMP[k]}: instabilidade detectada (${auto[k].motivo}).`, componentes: { [k]: comp[k] } });
  const problemas = COMP.filter((k) => comp[k] !== 'OK' && origem[k] === 'auto');
  const mensagemAuto = problemas.length ? `Identificamos instabilidade em ${problemas.map((k) => NOME_COMP[k].toLowerCase()).join(', ')}. A nossa equipe já está verificando.` : '';
  // e-mail para o Admin Master: uma vez quando fica instável (no máximo a cada 2 h por serviço) e outra quando normaliza
  const aviso: Record<string, any> = { ...(st.get('avisoEmail') || {}) }, mudou: { k: string; status: string; motivo: string }[] = [];
  for (const k of COMP) {
    if (origem[k] !== "auto") continue;
    const ult = aviso[k] || { status: "OK" };
    if (comp[k] !== "OK" && ult.status === "OK" && agora() - (Number(ult.instavelEm) || 0) > 2 * 36e5) {
      aviso[k] = { status: comp[k], em: agora(), instavelEm: agora() };
      mudou.push({ k, status: comp[k], motivo: auto[k].motivo });
    } else if (comp[k] === "OK" && ult.status !== "OK") {
      aviso[k] = { status: "OK", em: agora(), instavelEm: Number(ult.instavelEm) || 0 };
      mudou.push({ k, status: "OK", motivo: "" });
    }
  }
  await STATUS.set({ componentes: comp, origem, auto, manual, mensagemAuto, verificadoEm: agora(), bancoMs, historico: hist.slice(0, 30), avisoEmail: aviso, externos, ...(ext ? { externosEm: agora() } : {}) }, { merge: true });
  if (mudou.length) await avisarStatusDonos(mudou).catch(() => null);
  return { comp, problemas: problemas.length, avisados: mudou.length };
}

export const salvarStatusSistema = chamada('salvarStatusSistema', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {};
  const horas = Math.min(72, Math.max(1, Number(d.horas) || 4)), manual: Record<string, any> = {};
  for (const k of COMP) { const v = d.componentes?.[k]; if (['OK', 'INSTAVEL', 'FORA', 'MANUTENCAO'].includes(v)) manual[k] = { status: v, ate: agora() + horas * 3600e3, por: p.nome }; }
  const ant = await STATUS.get(), incidente = texto(d.mensagem, 300);
  const hist = [...(ant.get('historico') || [])];
  if (incidente && incidente !== ant.get('mensagem')) hist.unshift({ em: agora(), mensagem: incidente, por: p.nome, componentes: Object.fromEntries(Object.entries(manual).map(([k, v]) => [k, v.status])) });
  await STATUS.set({ manual, mensagem: incidente, atualizadoEm: agora(), por: p.nome, historico: hist.slice(0, 30) }, { merge: true });
  await motorStatus();
  return { ok: true };
});
export const verificarStatusSistema = chamada('verificarStatusSistema', async (req) => { await exigirPlataforma(req, ['OWNER', 'SUPORTE']); return motorStatus(); });
/** Teste rápido do servidor e do banco (para a página de status). Não precisa de login. */
export const pingSistema = chamada('pingSistema', async () => {
  const t0 = agora(); await STATUS.get();
  return { ok: true, em: agora(), bancoMs: agora() - t0 };
});

// ================================================================================================= NPS
const mesAtual = () => competenciaDe(agora());
export const responderNps = chamada('responderNps', async (req) => {
  const c = await exigirEmpresa(req), nota = Math.round(Number(req.data?.nota));
  if (!['ADMIN', 'FINANCEIRO', 'GERENTE'].includes(c.papel)) throw erro('permission-denied', 'A pesquisa é para administradores e gerentes.');
  const adiar = req.data?.adiar === true;
  if (!adiar && !(nota >= 0 && nota <= 10)) throw erro('invalid-argument', 'Escolha uma nota de 0 a 10.');
  const ref = NPS.doc(`${c.tid}_${mesAtual()}_${c.uid}`);
  await ref.set(adiar ? { tid: c.tid, uid: c.uid, mes: mesAtual(), adiadoEm: agora() } : { tid: c.tid, uid: c.uid, mes: mesAtual(), nota, comentario: texto(req.data?.comentario, 600), nome: c.nome, papel: c.papel, empresaNome: c.empresaNome, empresaCodigo: codigoEmpresa(c.tid), em: agora() }, { merge: true });
  return { ok: true };
});
export const resultadoNps = chamada('resultadoNps', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const s = await NPS.orderBy('em', 'desc').limit(1000).get();
  return { itens: s.docs.filter((d) => typeof d.get('nota') === 'number').map((d) => ({ id: d.id, ...d.data() })) };
});

// ================================================================================================= exportação dos dados da empresa
const TIPOS_EXPORT: Record<string, string> = { vendas: 'Vendas', clientes: 'Clientes', aparelhos: 'Estoque de aparelhos', acessorios: 'Capas, películas e acessórios' };
/** Administrador baixa os dados da empresa em planilha (portabilidade, LGPD). Cada exportação fica na auditoria. */
export const exportarDados = chamada('exportarDados', async (req) => {
  const c = await exigirEmpresa(req), tipo = String(req.data?.tipo || '');
  if (!['ADMIN'].includes(c.papel)) throw erro('permission-denied', 'Só o administrador da empresa exporta os dados.');
  if (!(tipo in TIPOS_EXPORT)) throw erro('invalid-argument', 'Tipo inválido.');
  const de = Number(req.data?.de) || 0, ate = Number(req.data?.ate) || agora() + DIA;
  const fd = (ms: number) => (ms ? new Date(ms - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') : '');
  let colunas: string[] = [], linhas: any[][] = [];
  if (tipo === 'vendas') {
    const s = await c.tenantRef.collection('vendas').where('criadoEm', '>=', de).where('criadoEm', '<=', ate).orderBy('criadoEm', 'desc').limit(20000).get();
    colunas = ['Protocolo', 'Data', 'Tipo', 'Situação', 'Loja', 'Vendedor', 'Cliente', 'Itens', 'Total', 'Valor pago', 'Formas de pagamento'];
    linhas = s.docs.map((v) => [v.get('protocolo'), fd(v.get('criadoEm')), v.get('tipo'), v.get('status'), v.get('lojaNome'), v.get('vendedorNome'), v.get('clienteNome') || '', (v.get('itens') || []).map((i: any) => `${i.qtd || 1}x ${i.descricao || i.codigo}`).join(' | '), Number(v.get('total')) || 0, Number(v.get('valorPago')) || 0, [...new Set((v.get('pagamentos') || []).map((p: any) => p.forma))].join(', ')]);
  } else if (tipo === 'clientes') {
    const [s, k] = await Promise.all([c.tenantRef.collection('clientes').limit(20000).get(), chaveDaEmpresa(c.tid)]);
    colunas = ['Nome', 'CPF', 'Celular', 'Telefone', 'E-mail', 'Nascimento', 'Cidade', 'UF', 'Cadastro'];
    linhas = s.docs.filter((x) => !x.get('anonimizado')).map((x) => { let p: any = {}; try { p = decifrar(k, x.get('dados')) || {}; } catch { p = {}; } return [x.get('nome'), p.cpf || x.get('cpfMasc') || '', p.celular || '', p.telefone || '', p.email || '', p.nascimento || '', p.endereco?.cidade || '', p.endereco?.uf || '', fd(x.get('criadoEm'))]; });
  } else if (tipo === 'aparelhos') {
    const s = await c.tenantRef.collection('aparelhos').limit(20000).get();
    colunas = ['Código', 'Marca', 'Modelo', 'Cor', 'Capacidade', 'IMEI', 'IMEI 2', 'Situação', 'Loja', 'Preço de venda', 'Entrada'];
    linhas = s.docs.map((a) => [a.get('codigo'), a.get('marca'), a.get('modelo'), a.get('cor') || '', a.get('capacidade') || '', a.get('imei') || '', a.get('imei2') || '', a.get('status'), a.get('lojaNome') || '', Number(a.get('preco')) || 0, fd(a.get('entradaEm'))]);
  } else {
    const [s, sal] = await Promise.all([c.tenantRef.collection('acessorios').limit(20000).get(), c.tenantRef.collection('saldos').limit(50000).get()]);
    const qtd = new Map<string, number>(); for (const x of sal.docs) qtd.set(x.get('acessorioId'), (qtd.get(x.get('acessorioId')) || 0) + (Number(x.get('qtd')) || 0));
    colunas = ['Código', 'Tipo', 'Descrição', 'Marca', 'Modelo compatível', 'Cor', 'Código de barras', 'Preço', 'Quantidade (todas as lojas)'];
    linhas = s.docs.map((a) => [a.get('codigo'), a.get('tipo'), a.get('descricao') || a.get('tipoProduto') || '', a.get('marca') || '', a.get('modeloCompativel') || '', a.get('cor') || '', a.get('codigoBarras') || '', Number(a.get('preco')) || 0, qtd.get(a.id) || 0]);
  }
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    a.registrar({ operacao: `Exportação de dados: ${TIPOS_EXPORT[tipo]}`, uid: c.uid, nome: c.nome, papel: c.papel, alvo: tipo, depois: { linhas: linhas.length, de: de || null, ate } });
    a.fechar();
  });
  return { titulo: TIPOS_EXPORT[tipo], colunas, linhas };
});

// ================================================================================================= ficha: dados financeiros
/** Resumo financeiro da empresa para a ficha do suporte. */
export async function financeiroEmpresa(tid: string) {
  const s = await COB.where('tid', '==', tid).get();
  const abertas = s.docs.filter((d) => d.get('situacao') === 'ABERTA').map((d) => ({ id: d.id, descricao: d.get('descricao'), valor: Number(d.get('valor')) || 0, vencimento: d.get('vencimento'), diasAtraso: d.get('vencimento') < agora() ? Math.floor((agora() - d.get('vencimento')) / DIA) : 0 })).sort((a, b) => a.vencimento - b.vencimento);
  const ultPaga = s.docs.filter((d) => d.get('situacao') === 'PAGA').sort((a, b) => b.get('pagoEm') - a.get('pagoEm'))[0];
  return { abertas, emAtraso: abertas.filter((a) => a.diasAtraso > 0).reduce((t, a) => t + a.valor, 0), maiorAtraso: Math.max(0, ...abertas.map((a) => a.diasAtraso)), ultimoPagamento: ultPaga ? { em: ultPaga.get('pagoEm'), valor: ultPaga.get('valor'), descricao: ultPaga.get('descricao') } : null };
}

// ================================================================================================= problema em massa
const INC = db.collection('incidentes');
export const TEMAS: Record<string, { rotulo: string; termos: string[] }> = {
  impressao: { rotulo: 'Impressora, etiqueta ou comprovante', termos: ['imprim', 'impressora', 'etiqueta', 'cupom', 'comprovante'] },
  caixa: { rotulo: 'Caixa e recebimento', termos: ['caixa', 'receb', 'baixa', 'sangria', 'troco'] },
  acesso: { rotulo: 'Acesso e login', termos: ['login', 'entrar', 'senha', 'acesso', 'bloquead', 'autenticador', 'codigo'] },
  fiscal: { rotulo: 'Nota fiscal (NFC-e)', termos: ['nota', 'nfc', 'nfce', 'sefaz', 'fiscal', 'rejei', 'xml'] },
  lentidao: { rotulo: 'Sistema lento ou fora do ar', termos: ['lento', 'carreg', 'travad', 'travou', 'tela branca', 'caiu', 'fora do ar', 'nao abre', 'erro interno'] },
  vendas: { rotulo: 'Vendas e orçamentos', termos: ['venda', 'finaliz', 'orcamento', 'desconto'] },
  estoque: { rotulo: 'Estoque e IMEI', termos: ['estoque', 'imei', 'aparelho', 'transfer', 'inventario'] },
  pagamento: { rotulo: 'Pagamento (PIX, cartão, maquininha)', termos: ['pix', 'cartao', 'maquin', 'pagamento', 'financeira'] },
  metas: { rotulo: 'Minhas Metas e comissões', termos: ['meta', 'comiss', 'ranking'] },
};
const normT = (t: string) => ` ${String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ')} `;
export const temasDoChamado = (c: FirebaseFirestore.DocumentData) => {
  const txt = normT(`${c.assunto || ''} ${(c.msgs || []).filter((m: any) => m.de === 'user').slice(0, 4).map((m: any) => m.t).join(' ')}`);
  return Object.entries(TEMAS).filter(([, v]) => v.termos.some((w) => txt.includes(w))).map(([k]) => k);
};
/** Vários chamados do mesmo tema em pouco tempo = possível problema geral. Também avisa os chamados novos do tema. */
async function motorIncidentes(cfg: ConfigSuporte) {
  const desde = agora() - cfg.incidenteJanelaMin * MIN;
  const [rec, abertos] = await Promise.all([CH.where('criadoEm', '>=', desde).limit(300).get(), INC.where('status', '==', 'ABERTO').get()]);
  const porTema = new Map<string, FirebaseFirestore.QueryDocumentSnapshot[]>();
  for (const c of rec.docs) { if (c.get('status') === 'BOT' && !(c.get('msgs') || []).some((m: any) => m.de === 'user')) continue; for (const t of temasDoChamado(c.data())) porTema.set(t, [...(porTema.get(t) || []), c]); }
  let n = 0;
  for (const [tema, cs] of porTema) {
    if (cs.length < cfg.incidenteLimiar) continue;
    const ex = abertos.docs.find((i) => i.get('tema') === tema);
    const ids = cs.map((c) => c.id), empresas = [...new Set(cs.map((c) => c.get('empresaNome')))];
    if (ex) { const novos = ids.filter((x) => !(ex.get('chamados') || []).includes(x)); if (novos.length) await ex.ref.update({ chamados: [...ex.get('chamados'), ...novos].slice(-300), qtd: (ex.get('chamados') || []).length + novos.length, empresas: [...new Set([...(ex.get('empresas') || []), ...empresas])].slice(0, 100), atualizadoEm: agora() }); continue; }
    await INC.add({ tema, rotulo: TEMAS[tema].rotulo, chamados: ids, qtd: ids.length, empresas: empresas.slice(0, 100), status: 'ABERTO', criadoEm: agora(), atualizadoEm: agora(), janelaMin: cfg.incidenteJanelaMin });
    n++;
  }
  // chamados novos de um problema já respondido em massa recebem o aviso sozinhos
  for (const inc of abertos.docs) {
    const msg = inc.get('mensagem'); if (!msg) continue;
    const avisados: string[] = inc.get('avisados') || [], desde2 = Number(inc.get('respondidoEm')) || agora();
    const novos = (await CH.where('criadoEm', '>=', desde2 - 5 * MIN).limit(200).get()).docs.filter((c) => !avisados.includes(c.id) && c.get('status') !== 'CONCLUIDO' && temasDoChamado(c.data()).includes(inc.get('tema')) && (c.get('msgs') || []).some((m: any) => m.de === 'user'));
    for (const c of novos) await c.ref.update({ msgs: [...(c.get('msgs') || []), { de: 'bot', t: `Aviso do SOLUTION: ${msg}`, em: agora(), por: 'SOLUTION' }].slice(-MAX_MSGS), naoLidoUsuario: true, incidenteId: inc.id, atualizadoEm: agora() }).catch(() => null);
    if (novos.length) await inc.ref.update({ avisados: [...avisados, ...novos.map((c) => c.id)].slice(-500), chamados: [...new Set([...(inc.get('chamados') || []), ...novos.map((c) => c.id)])].slice(-300) });
  }
  return n;
}
/** Responde todos os chamados do problema geral de uma vez (e os novos do tema recebem o mesmo aviso). */
export const responderIncidente = chamada('responderIncidente', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {}, ref = INC.doc(String(d.id || '')), t = texto(d.texto, 1500);
  if (t.length < 5) throw erro('invalid-argument', 'Escreva a mensagem.');
  const inc = await ref.get(); if (!inc.exists) throw erro('not-found', 'Problema não encontrado.');
  const eu = await EQUIPE.doc(p.uid).get(), ag = { nome: p.nome, matricula: String(eu.get('matricula') || (p.papel === 'OWNER' ? 'ADM' : 'SUP')) };
  const motivo = texto(d.motivo, 60) || 'Erro do sistema';
  let n = 0;
  for (const id of (inc.get('chamados') || []) as string[]) {
    const ok = await db.runTransaction(async (tx) => {
      const s = await tx.get(CH.doc(id)); if (!s.exists || s.get('status') === 'CONCLUIDO') return false;
      tx.update(s.ref, { msgs: [...(s.get('msgs') || []), { de: 'atendente', t, em: agora(), por: assinatura(ag), ...(d.concluir ? {} : { auto: true }) }].slice(-MAX_MSGS), naoLidoUsuario: true, naoLidoEquipe: false, incidenteId: ref.id, atualizadoEm: agora(),
        ...(s.get('primeiraRespostaEm') ? {} : { primeiraRespostaEm: agora() }), ...(d.concluir ? { status: 'CONCLUIDO', concluidoEm: agora(), concluidoPor: assinatura(ag), concluidoUid: p.uid, motivoConclusao: motivo } : { status: 'HUMANO' }) });
      notificar(tx, s.get('tid'), s.get('uid'), 'CHAMADO_RESPONDIDO', `Chamado ${protFmt(s.get('protocolo'))} respondido pelo SOLUTION.`, s.id);
      return true;
    });
    if (ok) n++;
  }
  await ref.update({ mensagem: t, respondidoEm: agora(), respondidoPor: p.nome, avisados: inc.get('chamados') || [] });
  await db.runTransaction(async (tx) => { const a = await prepararAuditoria(db, tx, 'plataforma'); a.registrar({ operacao: 'Problema geral respondido em massa', uid: p.uid, nome: p.nome, papel: p.papel, alvo: inc.get('rotulo'), depois: { chamados: n, concluir: !!d.concluir } }); a.fechar(); });
  return { respondidos: n };
});
export const fecharIncidente = chamada('fecharIncidente', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {}, st = d.status === 'DESCARTADO' ? 'DESCARTADO' : 'RESOLVIDO';
  await INC.doc(String(d.id || '')).update({ status: st, fechadoEm: agora(), fechadoPor: p.nome });
  return { ok: true };
});

// ================================================================================================= respostas prontas e macros
const RP = db.collection('respostasProntas');
const MODELOS_BASE: ModeloResposta[] = [
  // ---- conversa
  { titulo: 'Pedir detalhes', atalho: 'detalhes', texto: 'Pode me contar com mais detalhes o que aconteceu, {nome}? Em qual tela você estava e qual mensagem apareceu?' },
  { titulo: 'Pedir print', atalho: 'print', texto: 'Pode me mandar um print da tela com a mensagem? Use o clipe aqui do chat. (Não mande dados de clientes.)' },
  { titulo: 'Pedir o número da ordem', atalho: 'ordem', texto: 'Para eu localizar, me passe o número da ordem (protocolo da venda), {nome}. Ele começa com VEN, por exemplo VEN-000123, e aparece em Ordens e protocolos e no comprovante.' },
  { titulo: 'Pedir a loja', atalho: 'loja', texto: 'Em qual loja isso aconteceu, {nome}? Me diga o nome ou o código da loja.' },
  { titulo: 'Pedir o IMEI', atalho: 'imei', texto: 'Me passe o IMEI do aparelho (15 números). Ele aparece na etiqueta do estoque, na caixa do aparelho ou discando *#06#.' },
  { titulo: 'Verificando', atalho: 'verificando', texto: 'Estou verificando para você, {nome}. Em instantes eu retorno por aqui.' },
  { titulo: 'Ainda verificando', atalho: 'aguarde', texto: 'Ainda estou verificando, {nome}. Obrigado pela paciência, já já eu volto com a resposta.' },
  { titulo: 'Conseguiu?', atalho: 'conseguiu', texto: 'Conseguiu fazer, {nome}? Se aparecer qualquer mensagem, me mande aqui.' },
  { titulo: 'Mais alguma dúvida?', atalho: 'mais', texto: 'Posso ajudar em mais alguma coisa, {nome}?' },
  { titulo: 'Atualizar a página', atalho: 'f5', texto: 'Aperte Ctrl + F5 (ou feche e abra o aplicativo) para carregar a versão mais nova e tente de novo. Deu certo?' },
  { titulo: 'Limpar o cache', atalho: 'cache', texto: 'Vamos limpar os dados do navegador: no Chrome, aperte Ctrl + Shift + Delete, marque "Imagens e arquivos em cache", escolha "Todo o período" e toque em Limpar dados. Depois entre de novo. Melhorou?' },
  { titulo: 'Conferir a internet', atalho: 'internet', texto: 'Confira se a internet da loja está funcionando (abra outro site para testar). Se estiver lenta, reinicie o roteador e tente de novo.' },
  { titulo: 'Instalar o aplicativo', atalho: 'instalar', texto: 'Para instalar o DATACON no celular: abra o sistema no Chrome, toque nos três pontinhos e em "Instalar aplicativo" (no iPhone, pelo Safari: Compartilhar → Adicionar à Tela de Início).' },
  // ---- acesso
  { titulo: 'Senha de vendedor/gerente', atalho: 'senha', texto: 'Para criar uma senha nova, peça ao administrador da sua empresa: em Gerentes e vendedores, ele toca no seu nome e em "Link de nova senha". O link chega para você e vale por 24 horas. Conseguiu?', etiquetas: ['Acesso'] },
  { titulo: 'Esqueci a senha', atalho: 'esqueci', texto: 'Na tela de entrada, toque em "Esqueci a senha" e informe o seu e-mail ou CPF. O link chega no e-mail cadastrado e vale por 1 hora. A senha nova tem 6 números.', etiquetas: ['Acesso'] },
  { titulo: 'Acesso bloqueado por tentativas', atalho: 'bloqueado', texto: 'Depois de várias tentativas erradas o acesso fica bloqueado por alguns minutos, {nome}. Aguarde um pouco e tente de novo com calma; se não lembrar a senha, use "Esqueci a senha".', etiquetas: ['Acesso'] },
  { titulo: 'Aguardando aprovação', atalho: 'aprovacao', texto: 'O seu cadastro está aguardando liberação. Quem aprova é o administrador da sua empresa (em Gerentes e vendedores). Depois de liberado, você recebe o link para criar a senha.', etiquetas: ['Acesso'] },
  { titulo: 'Autenticador (duas etapas)', atalho: '2fa', texto: 'O código de 6 números vem do app Google Authenticator do seu celular e muda a cada 30 segundos. Confira se o horário do celular está automático. Se você trocou ou perdeu o celular, o administrador da empresa pede a redefinição para nós.', etiquetas: ['Acesso'] },
  { titulo: 'Cadastrar vendedor ou gerente', atalho: 'usuario', texto: 'O administrador cadastra em Gerentes e vendedores → "Cadastrar usuário", com nome, CPF, e-mail, perfil e lojas. Depois de liberado, a pessoa recebe o link para criar a senha.', etiquetas: ['Acesso'] },
  { titulo: 'Usuário suspenso', atalho: 'suspenso', texto: 'O seu acesso está suspenso, {nome}. Para regularizar, o administrador da sua empresa precisa falar com o SOLUTION.', etiquetas: ['Acesso'] },
  { titulo: 'Trocar de empresa', atalho: 'empresa', texto: 'Se você trabalha em mais de uma empresa, toque no seu nome no menu e em "Trocar de empresa" para escolher a outra.' },
  // ---- vendas
  { titulo: 'Como fazer uma venda', atalho: 'venda', texto: 'Em Vendas: escolha a loja, leia o código ou o IMEI do aparelho e dos acessórios, escolha o cliente e as formas de pagamento. A venda fica "aguardando pagamento" até o caixa confirmar e o aparelho fica reservado.', etiquetas: ['Vendas'] },
  { titulo: 'Orçamento', atalho: 'orcamento', texto: 'O orçamento fica salvo em Ordens e protocolos. Para virar venda, abra o orçamento e toque em "Converter em venda" (o aparelho precisa estar disponível).', etiquetas: ['Vendas'] },
  { titulo: 'Desconto acima do limite', atalho: 'desconto', texto: 'Desconto acima do limite do seu perfil precisa da autorização do gerente ou do administrador. A venda fica "desconto pendente" até alguém autorizar em Ordens e protocolos.', etiquetas: ['Vendas'] },
  { titulo: 'Aparelho reservado', atalho: 'reservado', texto: 'O aparelho está reservado para outra venda que ainda não foi paga. A reserva cai sozinha no prazo configurado, ou quem tem permissão libera em Ordens e protocolos.', etiquetas: ['Vendas', 'Estoque'] },
  { titulo: 'Cancelar uma venda', atalho: 'cancelar', texto: 'O cancelamento de ordens é feito só pelo SOLUTION, {nome}. Me passe o número da ordem (VEN-…) e o motivo. Se a venda já foi paga, os produtos voltam ao estoque e o valor é devolvido ao cliente em dinheiro, saindo do caixa da loja. Ordem sem pagamento em até 1 hora é cancelada sozinha.', etiquetas: ['Cancelamento'] },
  { titulo: 'Troca e devolução', atalho: 'troca', texto: 'Abra a venda em Ordens e protocolos e escolha "Troca ou devolução". A troca gera crédito para uma nova venda; devolução com estorno precisa da autorização do administrador e o valor é pago pelo caixa.', etiquetas: ['Vendas'] },
  { titulo: 'Garantia e assistência', atalho: 'garantia', texto: 'Em Garantias e assistência, consulte pelo IMEI ou pelo número da ordem. "Abrir assistência" registra o defeito e gera o termo para o cliente assinar; o sistema avisa quando o prazo de 30 dias está chegando.', etiquetas: ['Vendas'] },
  { titulo: 'Cadastro de cliente', atalho: 'cliente', texto: 'Em Clientes, toque em "Novo cliente" e informe nome, CPF e telefone. Por segurança, não mande dados de clientes aqui no chat.' },
  { titulo: 'Vendas bloqueadas', atalho: 'vendasbloq', texto: 'As vendas da {empresa} estão bloqueadas no momento. O resto do sistema continua funcionando. Para liberar, o administrador da empresa precisa regularizar com o SOLUTION.', etiquetas: ['Financeiro'] },
  // ---- caixa e pagamento
  { titulo: 'Senha do caixa', atalho: 'caixa', texto: 'No caixa, entre com o seu CPF e a senha do caixa (a padrão é datacon123, a não ser que o administrador tenha trocado em Configurações). Na primeira vez no computador, informe o código da empresa ({codigoEmpresa}). Deu certo?', etiquetas: ['Caixa'] },
  { titulo: 'Abrir e fechar o caixa', atalho: 'abrircaixa', texto: 'Abra o caixa no início do dia informando o dinheiro da gaveta. No fechamento, conte o dinheiro e informe os valores; se houver diferença, o sistema pede a justificativa e avisa o administrador.', etiquetas: ['Caixa'] },
  { titulo: 'Sangria e suprimento', atalho: 'sangria', texto: 'Sangria (retirada) e suprimento (reforço de troco) ficam em Movimentos, no DATACON CAIXA. Informe o valor e o motivo.', etiquetas: ['Caixa'] },
  { titulo: 'Confirmar pagamento', atalho: 'pagamento', texto: 'No DATACON CAIXA, abra a venda e escolha a forma de pagamento. PIX pede o identificador da transação; cartão pede NSU e bandeira. Ao quitar, o estoque baixa e a garantia começa a contar.', etiquetas: ['Caixa'] },
  { titulo: 'Maquininha integrada', atalho: 'maquininha', texto: 'Com a maquininha integrada, o caixa manda o valor direto para ela: é só o cliente pagar e o resultado volta sozinho. Se a maquininha não receber o valor, confira se ela está ligada, com internet e em modo PDV (o administrador ativa em Configurações → Maquininha integrada).', etiquetas: ['Caixa'] },
  { titulo: 'Caixa fechado', atalho: 'caixafechado', texto: 'Para receber, o caixa da loja precisa estar aberto por quem vai receber. Abra o caixa no DATACON CAIXA e tente de novo.', etiquetas: ['Caixa'] },
  // ---- estoque
  { titulo: 'Entrada de aparelhos', atalho: 'entrada', texto: 'Em Estoque de aparelhos → "Entrada de aparelhos", leia o IMEI de cada aparelho. Cada um ganha código e etiqueta com QR Code.', etiquetas: ['Estoque'] },
  { titulo: 'IMEI recusado', atalho: 'imeidup', texto: 'O sistema recusa IMEI inválido (precisa ter 15 números e ser válido) ou já cadastrado. Confira o número na caixa ou com *#06#. Se ele já existe, procure pelo IMEI em Estoque de aparelhos para ver em qual loja está.', etiquetas: ['Estoque'] },
  { titulo: 'Capas, películas e acessórios', atalho: 'acessorios', texto: 'Em Estoque de capas, Estoque de películas ou Outros acessórios, cadastre o produto com o estoque mínimo. A entrada soma no saldo da loja e o sistema avisa quando chega no mínimo.', etiquetas: ['Estoque'] },
  { titulo: 'Transferência entre lojas', atalho: 'transferencia', texto: 'Em Transferências, escolha a loja de origem, a de destino e os itens. A loja de destino confere item por item no recebimento; falta ou sobra fica registrada como divergência.', etiquetas: ['Estoque'] },
  { titulo: 'Inventário', atalho: 'inventario', texto: 'Em Inventário, abra a contagem da loja, leia todos os aparelhos e conte os acessórios. Ao finalizar aparecem as diferenças; o ajuste é feito por quem tem permissão e fica na auditoria.', etiquetas: ['Estoque'] },
  { titulo: 'Etiquetas e impressora', atalho: 'etiqueta', texto: 'Em Etiquetas, escolha os itens e gere o PDF para imprimir. Na impressão, deixe a escala em 100% (sem "ajustar à página") e use o tamanho de papel da sua etiqueta.', etiquetas: ['Impressora'] },
  { titulo: 'Leitor de código / câmera', atalho: 'leitor', texto: 'O Leitor QR Code usa a câmera do celular: permita o uso da câmera quando o navegador pedir. O leitor USB funciona como teclado: clique no campo de código antes de ler.', etiquetas: ['Impressora'] },
  // ---- financeiro, fiscal e relatórios
  { titulo: 'Nota fiscal (NFC-e)', atalho: 'nota', texto: 'O provedor fiscal e os NCMs ficam em Configurações → Nota fiscal, e o CNPJ de cada loja fica no menu Lojas (abra a loja e toque em Alterar). Com uma loja só, a nota usa o CNPJ da empresa. A nota é emitida na venda depois do pagamento. Se aparecer erro ou rejeição da SEFAZ, o motivo vem na tela: corrija e emita de novo. Me mande o print, se precisar.', etiquetas: ['Fiscal'] },
  { titulo: 'Metas e comissões', atalho: 'metas', texto: 'As metas e o bônus ficam no Minhas Metas (no primeiro acesso você cria a senha pelo link que chega no seu e-mail). As vendas pagas do DATACON entram lá sozinhas de hora em hora. A comissão fica confirmada quando a venda está paga.' },
  { titulo: 'Relatórios e exportar', atalho: 'relatorio', texto: 'Em Relatórios de estoque escolha o tipo e a loja; os números da empresa ficam em Administração empresarial (só administrador). As listas podem ser exportadas em planilha.' },
  { titulo: 'Mensalidade em atraso', atalho: 'mensalidade', texto: 'Identificamos mensalidade em aberto na {empresa}. Assim que o pagamento for confirmado, tudo é liberado na hora. Quer que eu mande os dados para pagamento?', etiquetas: ['Financeiro'] },
  { titulo: 'Pagamento confirmado', atalho: 'pago', texto: 'Pagamento confirmado, {nome}! O acesso da {empresa} já está liberado. Obrigado.', etiquetas: ['Financeiro'] },
  // ---- equipe técnica, instabilidade e encerramento
  { titulo: 'Equipe técnica (72 h)', atalho: 'tecnica', texto: 'Encaminhei a sua dúvida para a nossa equipe técnica, {nome}. O prazo de resposta é de até 72 horas e você recebe a resposta por e-mail, com o protocolo {protocolo}.' },
  { titulo: 'Instabilidade geral', atalho: 'instabilidade', texto: 'Identificamos uma instabilidade e a nossa equipe já está trabalhando na correção. Avisamos por aqui assim que normalizar. Pedimos desculpas pelo transtorno.', etiquetas: ['Bug'] },
  { titulo: 'Problema corrigido', atalho: 'corrigido', texto: 'O problema foi corrigido, {nome}! Atualize a página (Ctrl + F5) e tente de novo. Deu certo?' },
  { titulo: 'Fora do escopo', atalho: 'escopo', texto: 'Esse assunto não é do sistema DATACON, {nome}, então não consigo resolver por aqui. Posso ajudar em algo do sistema?' },
  { titulo: 'Pedido do administrador', atalho: 'admin', texto: 'Essa alteração só pode ser pedida pelo administrador da {empresa}, {nome}. Peça para ele entrar em contato com o SOLUTION.' },
  { titulo: 'Resolvido (macro: concluir)', atalho: 'resolvido', texto: 'Que bom que resolvemos, {nome}! Vou concluir o atendimento. Se precisar, é só abrir o chat de novo. Obrigado por falar com o SOLUTION.', concluir: true, motivo: 'Dúvida de uso do sistema' },
  { titulo: 'Senha resolvida (macro)', atalho: 'senhaok', texto: 'Acesso resolvido, {nome}! Vou concluir o atendimento. Qualquer coisa é só chamar.', concluir: true, motivo: 'Acesso e senha', etiquetas: ['Acesso'] },
  { titulo: 'Caixa resolvido (macro)', atalho: 'caixaok', texto: 'Caixa funcionando, {nome}! Vou concluir o atendimento. Bom trabalho!', concluir: true, motivo: 'Caixa e recebimento', etiquetas: ['Caixa'] },
  { titulo: 'Sem resposta (macro: concluir)', atalho: 'semresposta', texto: 'Como não tivemos retorno, vou concluir este atendimento, {nome}. Se ainda precisar, é só iniciar um novo chat.', concluir: true, motivo: 'Outro' },
  // ---- abertura e cordialidade
  { titulo: 'Boas-vindas', atalho: 'ola', texto: 'Olá, {nome}! Sou do SOLUTION, o suporte do DATACON. Já estou com o seu atendimento {protocolo}. Como posso ajudar?' },
  { titulo: 'Agradecer a paciência', atalho: 'obrigado', texto: 'Obrigado pela paciência, {nome}. Já estou cuidando disso para você.' },
  { titulo: 'Pedir desculpas', atalho: 'desculpa', texto: 'Peço desculpas pelo transtorno, {nome}. Vou resolver o mais rápido possível e te mantenho informado(a) por aqui.' },
  { titulo: 'Transferindo para colega', atalho: 'transferir', texto: 'Vou passar o seu atendimento para um colega especialista nesse assunto, {nome}. Ele continua daqui mesmo, sem você precisar repetir nada.' },
  { titulo: 'Retorno amanhã', atalho: 'amanha', texto: 'Já registrei tudo, {nome}. Preciso confirmar um detalhe com a equipe e retorno amanhã cedo por aqui, no atendimento {protocolo}.' },
  { titulo: 'Fora do horário', atalho: 'horario', texto: 'O nosso atendimento humano funciona em horário comercial, {nome}. Deixe a sua dúvida aqui que respondemos assim que a equipe voltar, no protocolo {protocolo}.' },
  { titulo: 'Confirmar dados da pessoa', atalho: 'confirmar', texto: 'Por segurança, me confirme o seu nome completo e a sua matrícula (aparece no topo do sistema, ao lado do seu nome), {nome}.' },
  // ---- vendas, estorno e cancelamento
  { titulo: 'Cancelamento de venda paga', atalho: 'cancelapaga', texto: 'Entendi, {nome}. Vou cancelar a venda {ordem} por desistência do cliente. Os produtos voltam para o estoque da loja e o estorno ao cliente é feito em dinheiro, saindo do caixa aberto da loja (o caixa já desconta sozinho).', etiquetas: ['Cancelamento', 'Vendas'] },
  { titulo: 'Venda cancelada (macro)', atalho: 'canceladaok', texto: 'Pronto, {nome}! A venda foi cancelada, os produtos voltaram ao estoque e o estorno em dinheiro já saiu do caixa da loja. Entregue o valor ao cliente. Vou concluir o atendimento.', concluir: true, motivo: 'Cancelamento de venda', etiquetas: ['Cancelamento'] },
  { titulo: 'Estorno pendente no caixa', atalho: 'estornocaixa', texto: 'O estorno ficou pendente porque a loja estava sem caixa aberto, {nome}. Ao abrir o caixa, vá em Estornos e pague em dinheiro: o valor sai do caixa automaticamente.', etiquetas: ['Caixa'] },
  { titulo: 'Comprovante de venda', atalho: 'comprovante', texto: 'Ao finalizar a venda aparece o comprovante na tela. Toque em "Comprovante em PDF" para imprimir ou mandar ao cliente. Também dá para gerar depois, abrindo a venda em Ordens e protocolos.', etiquetas: ['Vendas'] },
  { titulo: 'Guia de garantia', atalho: 'guiagarantia', texto: 'Com a venda paga, toque em "Guia de garantia" no comprovante. A guia sai em PDF com a logo da loja e os prazos da loja e do fabricante. O texto da guia é configurado pelo administrador em Garantias → Guia de garantia.', etiquetas: ['Garantia'] },
  { titulo: 'Venda não aparece no caixa', atalho: 'naoaparece', texto: 'A venda aparece no caixa só depois de finalizada pelo vendedor e na mesma loja do caixa, {nome}. Confira se o caixa está aberto na loja certa e toque em Atualizar.', etiquetas: ['Caixa', 'Vendas'] },
  // ---- estoque e transferências
  { titulo: 'Romaneio de transferência', atalho: 'romaneio', texto: 'Na transferência, toque em "Romaneio (PDF)" para imprimir a lista dos itens e mandar junto com os produtos. A loja de destino confere item por item no sistema ao receber.', etiquetas: ['Estoque'] },
  { titulo: 'Aparelho em outra loja', atalho: 'outraloja', texto: 'Esse aparelho está cadastrado em outra loja, {nome}. Para vender aqui, faça uma transferência da loja de origem para a sua; depois de conferida, ele fica disponível.', etiquetas: ['Estoque'] },
  { titulo: 'Cadastrar acessório', atalho: 'novoacessorio', texto: 'Em Acessórios → "Novo acessório", escolha Capa, Película ou Acessório, a categoria, o modelo, a marca, o custo e o preço. A quantidade inicial já entra no estoque da loja.', etiquetas: ['Estoque'] },
  // ---- acesso e conta
  { titulo: 'Gerente não cadastra equipe', atalho: 'soadmin', texto: 'Lojas, gerentes e vendedores são cadastrados só pelo administrador da empresa, {nome}. Peça para ele em Gerentes e vendedores → "Cadastrar usuário".', etiquetas: ['Acesso'] },
  { titulo: 'E-mail obrigatório no cadastro', atalho: 'email', texto: 'No cadastro de usuário todos os dados são obrigatórios, inclusive o e-mail: é por ele que a pessoa recebe a matrícula e o link para criar a senha.', etiquetas: ['Acesso'] },
  { titulo: 'Notificações (sininho)', atalho: 'sininho', texto: 'As notificações ficam no sininho no topo da tela. O número vermelho mostra as novas; ao abrir, elas são marcadas como lidas.' },
  // ---- conversa por e-mail e encerramento
  { titulo: 'Conversa enviada por e-mail', atalho: 'pdfemail', texto: 'Enviei a conversa completa deste atendimento em PDF para o e-mail informado, {nome}. Para abrir o arquivo, use como senha a sua matrícula do DATACON.' },
  { titulo: 'Pesquisa de satisfação', atalho: 'avaliar', texto: 'Antes de sair, {nome}, avalie o atendimento com as estrelas aqui do chat. A sua opinião ajuda o SOLUTION a melhorar.' },
  { titulo: 'Acesso liberado (macro)', atalho: 'liberadook', texto: 'Acesso liberado, {nome}! Já pode entrar de novo. Vou concluir o atendimento; qualquer coisa é só chamar.', concluir: true, motivo: 'Acesso e senha', etiquetas: ['Acesso'] },
  { titulo: 'Pedir e-mail para o QR Code do autenticador', atalho: 'qrcode', texto: 'Certo, {nome}! Vamos gerar um QR Code novo do Google Autenticador para você. Me informe o e-mail onde quer receber o link (de preferência o seu e-mail pessoal ou o da loja). O link vale por 24 horas.', etiquetas: ['Acesso'] },
  { titulo: 'QR Code do autenticador pedido', atalho: 'qrpedido', texto: 'Obrigado, {nome}! Já pedi o QR Code novo para a equipe técnica. Você recebe no e-mail informado um link: abra, escaneie o QR Code no Google Autenticador e entre com a sua senha e o código novo.', etiquetas: ['Acesso'] },
  { titulo: 'Encaminhado à equipe técnica (macro)', atalho: 'tecnicaok', texto: 'Encaminhei para a equipe técnica, {nome}. Você recebe a resposta por e-mail em até 72 horas, com o protocolo {protocolo}. Vou concluir este chat por aqui.', concluir: true, motivo: 'Outro' },
];
export const MODELOS_RESPOSTA = comCategoria([...MODELOS_BASE, ...MODELOS_EXTRA]);
export const salvarRespostaPronta = chamada('salvarRespostaPronta', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), d = req.data || {};
  const r = { titulo: texto(d.titulo, 60), atalho: texto(d.atalho, 20).toLowerCase().replace(/[^a-z0-9-]/g, ''), texto: String(d.texto || '').slice(0, 3000).trim(), etiquetas: (Array.isArray(d.etiquetas) ? d.etiquetas : String(d.etiquetas || '').split(',')).map((x: any) => texto(x, 30)).filter(Boolean).slice(0, 5),
    concluir: d.concluir === true, motivo: texto(d.motivo, 60), categoria: texto(d.categoria, 30), ativo: d.ativo !== false, atualizadoEm: agora(), atualizadoPor: p.nome };
  if (r.titulo.length < 2 || r.texto.length < 3) throw erro('invalid-argument', 'Escreva o título e o texto.');
  if (r.concluir && !(await configSuporte()).motivos.includes(r.motivo)) throw erro('invalid-argument', 'Macro que conclui precisa de um motivo da lista.');
  const ref = d.id ? RP.doc(String(d.id)) : RP.doc();
  await ref.set(d.id ? r : { ...r, criadoEm: agora(), criadoPor: p.nome, criadoUid: p.uid, usos: 0 }, { merge: true });
  return { id: ref.id };
});
export const excluirRespostaPronta = chamada('excluirRespostaPronta', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), ref = RP.doc(String(req.data?.id || '')), s = await ref.get();
  if (s.exists && p.papel !== 'OWNER' && s.get('criadoUid') !== p.uid) throw erro('permission-denied', 'Só quem criou (ou o Admin Master) exclui.');
  await ref.delete(); return { ok: true };
});
export const carregarModelosRespostas = chamada('carregarModelosRespostas', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const tem = new Set((await RP.select('atalho', 'titulo').get()).docs.flatMap((x) => [String(x.get('atalho') || ''), String(x.get('titulo') || '').toLowerCase()]));
  const faltam = MODELOS_RESPOSTA.filter((m) => !tem.has(m.atalho) && !tem.has(m.titulo.toLowerCase()));
  if (!faltam.length) return { criadas: 0 };
  const motivos = (await configSuporte()).motivos;
  const b = db.batch(); faltam.forEach((m, i) => b.set(RP.doc(), { etiquetas: [], concluir: false, motivo: '', ...m, ...(m.concluir && !motivos.includes(m.motivo || '') ? { motivo: motivos[0] } : {}), ativo: true, ordem: i, usos: 0, criadoEm: agora(), criadoPor: p.nome, atualizadoEm: agora(), atualizadoPor: p.nome }));
  await b.commit(); return { criadas: faltam.length };
});
export const usoRespostaPronta = chamada('usoRespostaPronta', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  await db.runTransaction(async (tx) => { const r = RP.doc(String(req.data?.id || '')), s = await tx.get(r); if (s.exists) tx.update(r, { usos: (Number(s.get('usos')) || 0) + 1 }); });
  return { ok: true };
});

// ================================================================================================= treinamento da equipe
export const concluirModuloSuporte = chamada('concluirModuloSuporte', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), id = String(req.data?.modulo || '');
  const r = corrigirModulo(id, Array.isArray(req.data?.respostas) ? req.data.respostas : []);
  if (!r) throw erro('not-found', 'Módulo não encontrado.');
  await db.runTransaction(async (tx) => {
    const ref = EQUIPE.doc(p.uid), s = await tx.get(ref), ant = s.get(`treino.${id}`) || {};
    tx.update(ref, { [`treino.${id}`]: { nota: Math.max(r.nota, ant.aprovado ? Number(ant.nota) || 0 : 0), aprovado: r.aprovado || ant.aprovado === true, tentativas: (Number(ant.tentativas) || 0) + 1, em: agora() } });
  });
  return r;
});

/** Atraso informado pelo Nexum Pay: aplica a mesma régua (aviso → bloqueio de vendas → suspensão) com os dias configurados. */
export async function aplicarAtrasoNexumPay(tid: string, dias: number, total: number, qtd: number) {
  const cfg = await configSuporte();
  const [t, e] = await Promise.all([T(tid).get(), EMPRESAS.doc(tid).get()]); if (!t.exists) throw erro('not-found', 'Empresa não encontrada.');
  const motivo = `Falta de pagamento: ${qtd} mensalidade(s) em atraso no Nexum Pay (${brl(total)}), há ${dias} dia(s)`;
  const passo = dias >= cfg.cobranca.suspenderDias ? 'SUSPENDER' : dias >= cfg.cobranca.bloquearVendasDias ? 'BLOQUEAR' : dias >= cfg.cobranca.avisarDias ? 'AVISAR' : null;
  if (!passo) return null;
  if (passo === 'AVISAR' && Number(e.get('nexumPayAvisoEm')) > agora() - 3 * DIA) return 'AVISAR';
  if (passo === 'BLOQUEAR' && t.get('bloqueioVendas')?.ativo) return passo;
  if (passo === 'SUSPENDER' && t.get('situacao') === 'SUSPENSA') return passo;
  await db.runTransaction(async (tx) => {
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    if (passo === 'BLOQUEAR' || passo === 'SUSPENDER') tx.update(T(tid), { bloqueioVendas: { ativo: true, motivo, categoria: 'FALTA_PAGAMENTO', em: agora(), por: 'Cobrança automática (Nexum Pay)', auto: true } });
    if (passo === 'SUSPENDER') { tx.update(T(tid), { situacao: 'SUSPENSA' }); tx.update(EMPRESAS.doc(tid), { situacao: 'SUSPENSA', situacaoMotivo: motivo, situacaoEm: agora(), situacaoAuto: true }); }
    if (e.exists) tx.update(EMPRESAS.doc(tid), { 'assinatura.situacao': 'ATRASADA', nexumPayAvisoEm: agora() });
    const op = passo === 'SUSPENDER' ? 'Empresa suspensa pela cobrança automática' : passo === 'BLOQUEAR' ? 'Vendas bloqueadas pela cobrança automática' : 'Aviso de mensalidade em atraso';
    aP.registrar({ operacao: op, uid: 'sistema', nome: 'Nexum Pay', papel: 'PLATAFORMA', alvo: tid, motivo });
    aT.registrar({ operacao: op, uid: 'sistema', nome: 'Cobrança automática DATACON', papel: 'PLATAFORMA', alvo: tid, motivo });
    notificar(tx, tid, 'ADMIN', 'SITUACAO_EMPRESA', passo === 'AVISAR' ? `Mensalidade do DATACON em atraso (${brl(total)}). Pague pelo app Nexum Pay para evitar o bloqueio das vendas.`
      : passo === 'BLOQUEAR' ? `As vendas foram bloqueadas por falta de pagamento (${brl(total)} em atraso). Pague pelo app Nexum Pay para liberar na hora.` : `O DATACON foi suspenso por falta de pagamento (${brl(total)} em atraso). Pague pelo app Nexum Pay ou fale com o SOLUTION.`);
    aP.fechar(); aT.fechar();
  });
  return passo;
}

// ================================================================================================= aprendizado automático do SOLUTION
/**
 * A IA aprende sozinha com os atendimentos concluídos: para cada atendimento resolvido por um atendente,
 * cria (quando ainda não existe nada parecido) um artigo na base de conhecimento, uma resposta pronta e,
 * quando o atendimento terminou resolvido, uma macro que responde e conclui. Tudo fica marcado "Criado pela IA"
 * para a equipe revisar, editar ou excluir. Roda todo dia de madrugada e pelo botão "Aprender agora".
 */
const APRENDIZADO = P.doc('suporteAprendizado');
const normA = (t: string) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
async function aprenderComAtendimentos(quem = 'IA SOLUTION') {
  const res = { analisados: 0, artigos: 0, respostas: 0, macros: 0, modelosPadrao: 0, artigosPadrao: 0, semIA: false };
  // 1) base e respostas padrão sempre presentes
  const ja = new Set((await BASE.select('origem').get()).docs.map((x) => x.get('origem')).filter(Boolean));
  const novosArt = ARTIGOS.filter((a) => !ja.has(a.id));
  if (novosArt.length) { const b = db.batch(); novosArt.forEach((a) => { const passos = a.texto.split('\n').map((l) => l.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean).map((t) => ({ texto: t, imagem: null })); b.set(BASE.doc(), { titulo: a.titulo, resumo: '', passos, texto: a.texto, categoria: 'FUNCIONALIDADE', ativo: true, publico: true, palavras: a.palavras.slice(0, 25), origem: a.id, criadoEm: agora(), criadoPor: quem, atualizadoEm: agora(), atualizadoPor: quem, usos: 0, util: 0, naoUtil: 0 }); }); await b.commit(); res.artigosPadrao = novosArt.length; }
  const rps = (await RP.get()).docs, temRp = new Set(rps.flatMap((x) => [String(x.get('atalho') || ''), normA(x.get('titulo'))]));
  const motivos = (await configSuporte()).motivos;
  const faltamRp = MODELOS_RESPOSTA.filter((m) => !temRp.has(m.atalho) && !temRp.has(normA(m.titulo)));
  if (faltamRp.length) { const b = db.batch(); faltamRp.forEach((m, i) => b.set(RP.doc(), { etiquetas: [], concluir: false, motivo: '', ...m, ...(m.concluir && !motivos.includes(m.motivo || '') ? { motivo: motivos[0] } : {}), ativo: true, ordem: 100 + i, usos: 0, criadoEm: agora(), criadoPor: quem })); await b.commit(); res.modelosPadrao = faltamRp.length; faltamRp.forEach((m) => { temRp.add(m.atalho); temRp.add(normA(m.titulo)); }); }
  // 2) atendimentos concluídos desde a última vez
  const est = await APRENDIZADO.get(), desde = Number(est.get('ultimoConcluidoEm')) || agora() - 14 * DIA;
  const chs = (await CH.where('status', '==', 'CONCLUIDO').where('concluidoEm', '>', desde).orderBy('concluidoEm').limit(25).get()).docs;
  const m = await modelo().catch(() => null);
  let ultimo = desde;
  if (!m) res.semIA = true;
  else {
    const titulosBase = new Set((await BASE.select('titulo').get()).docs.map((x) => normA(x.get('titulo'))));
    const limpa = (t: string) => String(t || '').replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, '[CPF]').replace(/\(?\d{2}\)?\s?9?\d{4}-?\d{4}/g, '[telefone]').replace(/\b\d{15}\b/g, '[IMEI]').slice(0, 900);
    const sis = 'Você analisa um atendimento concluído do suporte do sistema DATACON (lojas de celular: vendas, caixa, estoque com IMEI, clientes, nota fiscal, metas) e transforma o que o atendente ensinou em conhecimento reutilizável. Responda SÓ um JSON: {"util":true|false,"artigo":{"titulo":"","passos":["",""],"palavras":["",""]},"resposta":{"titulo":"","atalho":"","texto":""},"macro":true|false}. Regras: português do Brasil; "util" false se a conversa não ensinou nada geral (sem resposta, assunto pessoal, fora do sistema); NUNCA inclua nomes de pessoas, empresas, CPF, telefone, IMEI ou valores; na resposta use {nome} para o nome da pessoa; atalho só letras minúsculas sem espaço (até 15); passos curtos e numerados na ordem; "macro" true só se a resposta resolve e o atendimento pode ser concluído com ela.';
    for (const c of chs) {
      ultimo = Math.max(ultimo, Number(c.get('concluidoEm')) || 0);
      const msgs = (c.get('msgs') || []).filter((x: any) => !x.aviso && x.de !== 'interno');
      if (!msgs.some((x: any) => x.de === 'atendente' && !x.auto) || !msgs.some((x: any) => x.de === 'user')) continue;
      if (c.get('avaliacao')?.nota && c.get('avaliacao').nota <= 2) continue;
      res.analisados++;
      const conversa = msgs.slice(-30).map((x: any) => `${x.de === 'user' ? 'USUÁRIO' : x.de === 'bot' ? 'ASSISTENTE' : 'ATENDENTE'}: ${limpa(x.t)}`).join('\n');
      let j: any = null;
      try { j = JSON.parse(String(await chat(m, sis, `Assunto: ${c.get('assunto')}\nMotivo da conclusão: ${c.get('motivoConclusao') || ''}\n\n${conversa}`, true)).replace(/^```json|```$/g, '').trim()); } catch { continue; }
      if (!j?.util) continue;
      const a = j.artigo, r = j.resposta;
      if (a?.titulo && Array.isArray(a.passos) && a.passos.length && !titulosBase.has(normA(a.titulo))) {
        const passos = a.passos.slice(0, 12).map((t: any) => ({ texto: String(t || '').replace(/^\s*\d+[.)]\s*/, '').slice(0, 600), imagem: null })).filter((x: any) => x.texto);
        await BASE.add({ titulo: texto(a.titulo, 120), resumo: '', passos, texto: passos.map((x: any, i: number) => `${i + 1}. ${x.texto}`).join('\n'), categoria: 'FUNCIONALIDADE', ativo: true, publico: true,
          palavras: (Array.isArray(a.palavras) ? a.palavras : []).map((x: any) => texto(x, 40).toLowerCase()).filter((x: string) => x.length >= 3).slice(0, 25), origem: `ia:${c.id}`, ia: true, criadoEm: agora(), criadoPor: quem, atualizadoEm: agora(), atualizadoPor: quem, usos: 0, util: 0, naoUtil: 0 });
        titulosBase.add(normA(a.titulo)); res.artigos++;
      }
      const atalho = String(r?.atalho || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 15);
      if (r?.titulo && r?.texto && atalho && !temRp.has(atalho) && !temRp.has(normA(r.titulo))) {
        const macro = j.macro === true && motivos.includes(c.get('motivoConclusao'));
        await RP.add({ titulo: texto(r.titulo, 60), atalho, texto: String(r.texto).slice(0, 1500), etiquetas: (c.get('etiquetas') || []).slice(0, 5), concluir: macro, motivo: macro ? c.get('motivoConclusao') : '', ativo: true, ia: true, origem: `ia:${c.id}`, usos: 0, criadoEm: agora(), criadoPor: quem, atualizadoEm: agora(), atualizadoPor: quem });
        temRp.add(atalho); temRp.add(normA(r.titulo)); res.respostas++; if (macro) res.macros++;
      }
    }
  }
  const total = { artigos: (Number(est.get('total.artigos')) || 0) + res.artigos + res.artigosPadrao, respostas: (Number(est.get('total.respostas')) || 0) + res.respostas + res.modelosPadrao, macros: (Number(est.get('total.macros')) || 0) + res.macros };
  await APRENDIZADO.set({ ultimoConcluidoEm: res.semIA ? desde : ultimo, ultimaExecucao: agora(), ultimoResultado: res, total }, { merge: true });
  cacheBase = null;
  return res;
}
export const aprendizadoSuporte = onSchedule({ schedule: '40 3 * * *', region: REGIAO, timeZone: 'America/Sao_Paulo', timeoutSeconds: 540 }, async () => { await aprenderComAtendimentos(); });
export const aprenderAgora = chamada('aprenderAgora', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  return aprenderComAtendimentos(`IA SOLUTION (pedido por ${p.nome})`);
});
export const statusAprendizado = chamada('statusAprendizado', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const s = await APRENDIZADO.get();
  return { ultimaExecucao: s.get('ultimaExecucao') || null, ultimoResultado: s.get('ultimoResultado') || null, total: s.get('total') || { artigos: 0, respostas: 0, macros: 0 } };
});
