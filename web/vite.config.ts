import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'url';

// @nucleo: a mesma matriz de permissões e validações usadas nas Cloud Functions (uma fonte só).
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@nucleo': fileURLToPath(new URL('../functions/src/lib', import.meta.url)) } },
  server: { fs: { allow: ['..'] } },
  build: { sourcemap: false, chunkSizeWarningLimit: 900 },
});
