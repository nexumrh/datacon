import { PERFIL } from './perfil.js';
import { COLECOES, DOCS, API } from './fixtures.js';
// caminho -> padrão: troca ids variáveis por *
const chave = (c) => c.map((s, i) => (i % 2 === 1 ? '*' : s)).join('/');
const LOG = (globalThis.__VITRINE_LOG__ ||= new Set());
export function lerColecao(c) {
  LOG.add('C ' + chave(c));
  const k = chave(c), v = COLECOES[k] ?? COLECOES[c[c.length - 1]];
  return typeof v === 'function' ? v(c) : (v || []);
}
export function lerDoc(c) {
  LOG.add('D ' + chave(c));
  const exato = c.join('/'); if (DOCS[exato] !== undefined) return typeof DOCS[exato] === 'function' ? DOCS[exato](c) : DOCS[exato];
  const k = chave(c); if (DOCS[k] !== undefined) return typeof DOCS[k] === 'function' ? DOCS[k](c) : DOCS[k];
  const lista = lerColecao(c.slice(0, -1)); const d = lista.find((x) => x.id === c[c.length - 1]);
  if (d) { const { id, ...x } = d; return x; }
  return null;
}
export function respostaApi(nome, dados) { LOG.add('A ' + nome + (API[nome] === undefined ? ' (sem)' : '')); const v = API[nome]; return typeof v === 'function' ? v(dados, PERFIL) : v; }
