/**
 * Recupera os dados de UMA empresa a partir de um banco restaurado (backup gerenciado ou PITR restaurado em outro banco).
 * Nada é apagado: documentos que sumiram são recriados e documentos alterados voltam ao conteúdo do backup.
 * A auditoria nunca é sobrescrita (é só acréscimo): a própria recuperação vira um registro novo na cadeia.
 *
 * 1) restaure o backup num banco separado:
 *    gcloud firestore backups list --project=P
 *    gcloud firestore databases restore --source-backup=projects/P/locations/southamerica-east1/backups/ID --destination-database=recuperacao --project=P
 *    (ou PITR: gcloud firestore databases clone --source-database='(default)' --snapshot-time=2026-11-29T10:00:00Z --destination-database=recuperacao)
 * 2) compare (não grava nada):  GOOGLE_APPLICATION_CREDENTIALS=conta.json node scripts/restaurar-empresa.mjs TENANT-0001 recuperacao
 * 3) aplique:                   ... node scripts/restaurar-empresa.mjs TENANT-0001 recuperacao --aplicar "motivo da recuperação"
 * 4) apague o banco auxiliar:   gcloud firestore databases delete --database=recuperacao --project=P
 */
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(new URL('../tests/package.json', import.meta.url));
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { prepararAuditoria } = require('../functions/lib/lib/auditoria.js');

const [, , tid, banco, flag, motivo] = process.argv;
if (!tid || !banco) { console.error('Uso: node scripts/restaurar-empresa.mjs TENANT-0001 banco-restaurado [--aplicar "motivo"]'); process.exit(1); }
const aplicar = flag === '--aplicar';
if (aplicar && !(motivo || '').trim()) { console.error('Informe o motivo da recuperação.'); process.exit(1); }
const sa = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
const app = initializeApp({ credential: cert(sa) });
const prod = getFirestore(app), orig = getFirestore(app, banco);
const PULAR = new Set(['auditoria', 'idempotencia', 'iaUso']); // cadeia imutável e controles temporários
const PULAR_DOCS = new Set(['meta/auditoria']);

async function* percorrer(ref, caminho = '') {
  for (const col of await ref.listCollections()) {
    if (PULAR.has(col.id)) continue;
    for (const d of (await col.get()).docs) {
      const rel = `${caminho}${col.id}/${d.id}`;
      if (!PULAR_DOCS.has(rel)) yield { rel, dados: d.data() };
      yield* percorrer(d.ref, `${rel}/`);
    }
  }
}
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const base = orig.collection('tenants').doc(tid);
if (!(await base.get()).exists) { console.error(`A empresa ${tid} não existe no banco ${banco}.`); process.exit(1); }
const faltando = [], diferentes = []; let total = 0;
for await (const x of percorrer(base)) {
  total++;
  const atual = await prod.doc(`tenants/${tid}/${x.rel}`).get();
  if (!atual.exists) faltando.push(x); else if (!igual(atual.data(), x.dados)) diferentes.push(x);
}
console.log(`${tid}: ${total} documento(s) no backup · ${faltando.length} faltando na produção · ${diferentes.length} diferente(s)`);
faltando.slice(0, 20).forEach((x) => console.log('  + ' + x.rel)); diferentes.slice(0, 20).forEach((x) => console.log('  ~ ' + x.rel));
if (!aplicar) { console.log('\nNada foi gravado. Para aplicar, rode de novo com --aplicar "motivo".'); process.exit(0); }
const todos = [...faltando, ...diferentes];
for (let i = 0; i < todos.length; i += 400) {
  const lote = prod.batch(); todos.slice(i, i + 400).forEach((x) => lote.set(prod.doc(`tenants/${tid}/${x.rel}`), x.dados)); await lote.commit();
}
await prod.runTransaction(async (tx) => {
  const a = await prepararAuditoria(prod, tx, `tenants/${tid}`);
  a.registrar({ operacao: 'Recuperação de dados a partir de backup', uid: 'sistema', nome: 'Suporte técnico DATACON', papel: 'PLATAFORMA', motivo, depois: { banco, recriados: faltando.length, restaurados: diferentes.length } });
  a.fechar();
});
console.log(`Aplicado: ${faltando.length} recriado(s), ${diferentes.length} restaurado(s). Registrado na auditoria da empresa.`);
process.exit(0);
