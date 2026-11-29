// Peças comuns ao Worker (chamadas) e ao executor de rotinas (GitHub Actions): mapa das funções e gatilhos do Firestore.
import * as F from '../functions/src/index';
import { contexto } from './compat/env.js';
import { getFirestore } from './compat/firestore.js';

export const CHAMADAS = {}, GATILHOS = [], ROTINAS = {};
for (const [nome, d] of Object.entries(F)) {
  if (d?.__datacon === 'chamada') CHAMADAS[nome] = d.handler;
  else if (d?.__datacon === 'rotina') ROTINAS[nome] = d;
  else if (d?.__datacon === 'gatilho') GATILHOS.push({ nome, ...d, re: new RegExp('^' + d.padrao.replace(/\{(\w+)\}/g, '(?<$1>[^/]+)') + '$') });
}

/**
 * O Firestore do plano grátis não chama funções quando um documento muda. Cada pedido anota o que gravou
 * e, depois, roda aqui os gatilhos correspondentes (e os que eles gravarem, até 3 níveis).
 */
export async function gatilhos(escritas, nivel = 0) {
  if (!escritas.length || nivel > 2) return;
  const db = getFirestore();
  for (const g of GATILHOS) {
    const vistosG = new Set();
    for (const e of escritas) {
      const m = e.caminho.match(g.re); if (!m || vistosG.has(e.caminho)) continue;
      if (g.tipo === 'criacao' && e.tipo !== 'criacao') continue;
      vistosG.add(e.caminho);
      const novas = [];
      await contexto.run({ escritas: novas }, async () => {
        try {
          const depois = await db.doc(e.caminho).get();
          if (g.tipo === 'criacao' && !depois.exists) return;
          const evento = g.tipo === 'criacao' ? { params: m.groups || {}, data: depois } : { params: m.groups || {}, data: { before: { data: () => undefined, exists: false }, after: { data: () => depois.data(), exists: depois.exists } } };
          await g.handler(evento);
        } catch (x) { console.error('gatilho', g.nome, e.caminho, x?.message || x); }
      });
      await gatilhos(novas, nivel + 1);
    }
  }
}
/** Roda uma função dentro do contexto que anota as escritas e, ao fim, os gatilhos. */
export async function comGatilhos(fn) {
  const escritas = [];
  try { return await contexto.run({ escritas }, fn); } finally { await gatilhos(escritas); }
}
