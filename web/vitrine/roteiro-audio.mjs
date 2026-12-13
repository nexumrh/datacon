// Gera o roteiro dos áudios gravados do treinamento: um item { id, texto } por tela de cada módulo e as frases fixas.
// O texto é exatamente o que o player fala (textoFalado), assim o áudio só é usado quando bate com o texto atual.
// uso: node web/vitrine/roteiro-audio.mjs <saida/roteiro.json>
import { build } from 'esbuild';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url)), RAIZ = join(AQUI, '..', '..');
const tmp = mkdtempSync(join(tmpdir(), 'roteiro-'));
const entrada = join(tmp, 'e.ts');
writeFileSync(entrada, `export { MODULOS } from ${JSON.stringify(join(RAIZ, 'functions/src/lib/treinamentoConteudo.ts'))};
export { textoFalado, FRASE_PROVA, FRASE_APROVADO, FRASE_MODULO } from ${JSON.stringify(join(RAIZ, 'web/src/treinamento/player.ts'))};`);
await build({ entryPoints: [entrada], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'e.mjs'), logLevel: 'warning' });
const { MODULOS, textoFalado, FRASE_PROVA, FRASE_APROVADO, FRASE_MODULO } = await import(pathToFileURL(join(tmp, 'e.mjs')).href);

const roteiro = [];
for (const m of MODULOS) for (const p of m.passos) roteiro.push({ id: `${m.id}-${p.id}`, texto: textoFalado(p) });
roteiro.push({ id: 'frase-prova', texto: FRASE_PROVA }, { id: 'frase-aprovado', texto: FRASE_APROVADO }, { id: 'frase-modulo', texto: FRASE_MODULO });
const ids = new Set(); for (const r of roteiro) { if (ids.has(r.id) || !/^[a-z0-9-]+$/.test(r.id)) throw new Error('id de áudio inválido ou repetido: ' + r.id); ids.add(r.id); }
const saida = process.argv[2] || join(AQUI, 'audio', 'roteiro.json');
writeFileSync(saida, JSON.stringify(roteiro, null, 1));
console.log(`roteiro: ${roteiro.length} áudios em ${saida}`);
