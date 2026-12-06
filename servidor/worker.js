/**
 * Servidor do DATACON no Cloudflare Workers (plano grátis). Usa o MESMO código das Cloud Functions
 * (functions/src), com firebase-admin e firebase-functions trocados pelos substitutos de compat/ no empacotamento.
 *
 *  POST /{nome}       chamada (mesmo protocolo das funções "callable": {data} → {result} | {error})
 * Rotinas agendadas rodam pelo GitHub Actions (servidor/rotinas.js), não aqui.
 */
import { contexto, definirEnv, env } from './compat/env.js';
import { getAuth } from './compat/auth.js';
import { getFirestore } from './compat/firestore.js';
import { STATUS_HTTP } from './compat/functions.js';
import { CHAMADAS, ROTINAS, gatilhos, comGatilhos } from './nucleo.js';
import { conferirNexumPay, integracaoNexumPay } from '../functions/src/nexumPay';

const cors = (origem) => {
  const permitidas = String(env('ORIGENS', '*')).split(',').map((s) => s.trim());
  const ok = permitidas.includes('*') || permitidas.includes(origem);
  return { 'Access-Control-Allow-Origin': ok ? origem || '*' : permitidas[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Firebase-AppCheck, X-Client-Version, X-Firebase-GMPID', 'Access-Control-Max-Age': '3600', Vary: 'Origin' };
};
const json = (o, status, h) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...h } });

// conta bloqueada pela plataforma: recusa mesmo com token ainda válido (cache curto por isolamento)
const bloqueio = new Map();
async function bloqueada(uid) {
  const c = bloqueio.get(uid); if (c && Date.now() - c.em < 60e3) return c.v;
  const s = await getFirestore().collection('contas').doc(uid).get(), v = s.get('bloqueadoPlataforma') === true;
  bloqueio.set(uid, { v, em: Date.now() }); return v;
}
// registro de acesso (auditoria SaaS): uma vez por login (auth_time), com IP e navegador
const vistos = new Set();
async function registrarAcesso(tok, req) {
  const k = `${tok.uid}_${tok.auth_time}`; if (vistos.has(k)) return; vistos.add(k);
  await getFirestore().collection('plataforma').doc('tecnico').collection('acessos').doc(k)
    .create({ uid: tok.uid, em: Number(tok.auth_time) * 1000, ip: req.headers.get('CF-Connecting-IP') || null, navegador: String(req.headers.get('User-Agent') || '').slice(0, 200), metodo: tok.firebase?.sign_in_provider || null, recusado: false })
    .catch(() => null);
}

export default {
  async fetch(req, ambiente, ctx) {
    definirEnv(ambiente);
    const url = new URL(req.url), origem = req.headers.get('Origin') || '', h = cors(origem);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const nome = url.pathname.replace(/^\/+|\/+$/g, '').split('/').pop();
    if (req.method === 'GET' && (!nome || nome === 'saude')) return json({ ok: true, servidor: 'DATACON', funcoes: Object.keys(CHAMADAS).length }, 200, h);
    // integração com o Nexum Pay (servidor a servidor, assinatura HMAC)
    if (req.method === 'POST' && nome === 'nexumPay') {
      const corpo = await req.text();
      try { conferirNexumPay(req.headers.get('X-NexumPay-Ts') || '', req.headers.get('X-NexumPay-Assinatura') || '', corpo); const escritas = []; const r = await contexto.run({ escritas }, () => integracaoNexumPay(JSON.parse(corpo || '{}'))); ctx.waitUntil(gatilhos(escritas)); return json(r, 200, h); }
      catch (e) { return json({ erro: e?.status ? e.message : 'Erro interno.' }, e?.status || 500, h); }
    }
    const fn = CHAMADAS[nome];
    if (req.method !== 'POST' || !fn) return json({ error: { status: 'NOT_FOUND', message: 'Função não encontrada.' } }, 404, h);
    let corpo; try { corpo = await req.json(); } catch { return json({ error: { status: 'INVALID_ARGUMENT', message: 'Pedido inválido.' } }, 400, h); }
    let authInfo;
    const bearer = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (bearer) {
      try { const tok = await getAuth().verifyIdToken(bearer); authInfo = { uid: tok.uid, token: tok }; }
      catch { return json({ error: { status: 'UNAUTHENTICATED', message: 'Sessão vencida. Entre de novo.' } }, 401, h); }
      if (await bloqueada(authInfo.uid)) return json({ error: { status: 'PERMISSION_DENIED', message: 'Acesso bloqueado. Fale com o suporte DATACON.' } }, 403, h);
      ctx.waitUntil(registrarAcesso(authInfo.token, req));
    }
    const escritas = [];
    const pedido = { data: corpo?.data ?? null, auth: authInfo, rawRequest: { ip: req.headers.get('CF-Connecting-IP'), headers: Object.fromEntries(req.headers) } };
    try {
      const resultado = await contexto.run({ escritas }, () => fn(pedido));
      ctx.waitUntil(gatilhos(escritas));
      return json({ result: resultado === undefined ? null : resultado }, 200, h);
    } catch (e) {
      ctx.waitUntil(gatilhos(escritas));
      const status = e?.httpErrorCode?.status || 'INTERNAL';
      return json({ error: { status, message: status === 'INTERNAL' && !e?.httpErrorCode ? 'Erro interno.' : e.message, ...(e?.details ? { details: e.details } : {}) } }, STATUS_HTTP[status] || 500, h);
    }
  },
  // Cron Trigger do Cloudflare (opcional, ex.: */5 * * * *): roda o motor do suporte (fila, prazos e cobrança)
  // mesmo sem ninguém com o portal aberto. As demais rotinas continuam no GitHub Actions.
  async scheduled(evento, ambiente, ctx) {
    definirEnv(ambiente);
    const r = ROTINAS.suporteMotorAgendado;
    if (r) ctx.waitUntil(comGatilhos(() => r.handler({ scheduleTime: new Date().toISOString() })).catch(() => null));
  },
};
