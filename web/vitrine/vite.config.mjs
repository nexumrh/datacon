// Vitrine do treinamento: o próprio DATACON compilado com o Firebase trocado por dados de exemplo (mocks/).
// Nada aqui chama o servidor nem grava no aparelho. Usado pelo site nexumrh/TREINAMENTO-DATACON.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), WEB = path.resolve(AQUI, '..'), M = path.join(AQUI, 'mocks');
const troca = { 'firebase/app': 'firebase-app.js', 'firebase/auth': 'firebase-auth.js', 'firebase/firestore': 'firebase-firestore.js', 'firebase/functions': 'firebase-functions.js' };
export default defineConfig({
  root: WEB,
  base: process.env.VITE_BASE || '/',
  envDir: path.join(AQUI, 'env'),
  plugins: [react(), {
    name: 'vitrine-mocks', enforce: 'pre',
    resolveId(id, de) {
      if (troca[id]) return path.join(M, troca[id]);
      if (de && /(^|\/)contingencia$/.test(id) && de.startsWith(WEB)) return path.join(M, 'contingencia.ts');
      return null;
    },
    transformIndexHtml(html) { return html.replace('<head>', '<head>\n<script src="' + (process.env.VITE_BASE || '/') + 'isolar.js"></script>'); },
  }],
  resolve: { alias: { '@nucleo': path.resolve(WEB, '../functions/src/lib') } },
  define: { 'import.meta.env.PROD': 'false' },
  build: { minify: process.env.MINIFY !== '0', outDir: process.env.SAIDA, emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 4000, modulePreload: false, ...(process.env.IIFE ? { rollupOptions: { output: { format: 'iife', inlineDynamicImports: true } } } : {}) },
});
