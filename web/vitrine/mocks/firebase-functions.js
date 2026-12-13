import { respostaApi } from './dados.js';
export function getFunctions() { return {}; }
const chamar = (nome) => async (dados) => {
  await new Promise((r) => setTimeout(r, 30));
  const r = respostaApi(nome, dados || {});
  if (r === undefined) { const e = new Error('Demonstração: esta consulta não tem dados de exemplo.'); e.code = 'functions/failed-precondition'; throw e; }
  return { data: JSON.parse(JSON.stringify(r)) };
};
export function httpsCallable(f, nome) { return chamar(nome); }
export function httpsCallableFromURL(f, url) { return chamar(String(url).split('/').pop()); }
