// Variáveis do Worker (segredos e vars do Cloudflare) e o contexto de cada pedido (escritas para os gatilhos).
import { AsyncLocalStorage } from 'node:async_hooks';
export const contexto = new AsyncLocalStorage();
let ENV = {};
export const definirEnv = (e) => { ENV = e || {}; globalThis.process ??= { env: {} }; Object.assign(globalThis.process.env, Object.fromEntries(Object.entries(ENV).filter(([, v]) => typeof v === 'string'))); };
export const env = (k, padrao) => (ENV[k] ?? globalThis.process?.env?.[k] ?? padrao);
/** Registra cada documento gravado no pedido atual (para disparar os gatilhos depois da resposta). */
export function registrarEscrita(caminho, tipo) { const c = contexto.getStore(); if (c) c.escritas.push({ caminho, tipo }); }
