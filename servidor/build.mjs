// Empacota o servidor do Worker num arquivo só (servidor-colar.js), igual ao da NexumCell:
// o código das funções (functions/src) com firebase-admin/firebase-functions trocados pelos substitutos de compat/.
import { build } from 'esbuild';
import { fileURLToPath } from 'url';
const c = (f) => fileURLToPath(new URL('./compat/' + f, import.meta.url));
const alias = {
  'firebase-admin/app': c('app.js'), 'firebase-admin/firestore': c('firestore.js'), 'firebase-admin/auth': c('auth.js'), 'firebase-admin/storage': c('storage.js'),
  'firebase-functions/v2/https': c('functions.js'), 'firebase-functions/v2/scheduler': c('functions.js'), 'firebase-functions/v2/firestore': c('functions.js'),
  'firebase-functions/v2/identity': c('functions.js'), 'firebase-functions/params': c('functions.js'),
  '@google-cloud/kms': c('kms.js'), '@google-cloud/firestore': c('gcf.js'),
};
const comum = { bundle: true, format: 'esm', target: 'es2022', alias, mainFields: ['module', 'main'], logLevel: 'warning', legalComments: 'none' };
await build({
  ...comum, entryPoints: [fileURLToPath(new URL('./worker.js', import.meta.url))], platform: 'neutral',
  outfile: fileURLToPath(new URL('./servidor-colar.js', import.meta.url)), external: ['node:*', 'crypto'],
  banner: { js: '// DATACON — servidor para o Cloudflare Workers (cole este arquivo inteiro no editor do Worker). Gerado por servidor/build.mjs; não edite à mão.\nimport { Buffer } from "node:buffer"; globalThis.Buffer ??= Buffer;' },
});
// rotinas agendadas e backup (GitHub Actions, Node 20)
await build({ ...comum, entryPoints: [fileURLToPath(new URL('./rotinas.js', import.meta.url))], platform: 'node', outfile: fileURLToPath(new URL('./rotinas.mjs', import.meta.url)), banner: { js: '// DATACON — rotinas e backup (gerado por servidor/build.mjs)' } });
console.log('servidor-colar.js e rotinas.mjs gerados');
