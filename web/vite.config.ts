import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'url';
import { existsSync, copyFileSync } from 'fs';

// @nucleo: a mesma matriz de permissões e validações usadas nas Cloud Functions (uma fonte só).
// base: endereço do site (GitHub Pages usa /datacon/). Vem de VITE_BASE no build.
export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react(), { name: 'pages-404', closeBundle() { /* GitHub Pages: rotas internas abrem o mesmo app */ if (existsSync('dist/index.html')) copyFileSync('dist/index.html', 'dist/404.html'); } }],
  resolve: { alias: { '@nucleo': fileURLToPath(new URL('../functions/src/lib', import.meta.url)) } },
  server: { fs: { allow: ['..'] } },
  build: { sourcemap: false, chunkSizeWarningLimit: 900 },
});
