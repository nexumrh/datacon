/** Apoio do teste de restauração: grava a marca e compara o banco restaurado com o original. */
import fs from 'fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
const sa = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
if (!/homolog/.test(sa.project_id)) { console.error('Só roda em homologação.'); process.exit(1); }
const app = initializeApp({ credential: cert(sa) }), prod = getFirestore(app);
const [, , acao, banco, marca] = process.argv;
const contar = async (db, ref) => { let n = 0; for (const c of await ref.listCollections()) { const s = await db.collection(c.path).get(); n += s.size; for (const d of s.docs) n += await contar(db, d.ref); } return n; };
if (acao === 'marcar') {
  const id = 'restauracao-' + Date.now(), contagem = {};
  for (const t of (await prod.collection('tenants').get()).docs) contagem[t.id] = await contar(prod, t.ref);
  await prod.collection('plataforma').doc('tecnico').collection('testesRestauracao').doc(id).set({ em: Date.now(), marca: id, contagem });
  console.log(id); process.exit(0);
}
const rest = getFirestore(app, banco);
const antes = (await prod.collection('plataforma').doc('tecnico').collection('testesRestauracao').doc(marca).get()).get('contagem') || {};
const falhas = [];
const m = await rest.collection('plataforma').doc('tecnico').collection('testesRestauracao').doc(marca).get();
if (!m.exists) falhas.push('marca não encontrada no banco restaurado');
const ts = (await prod.collection('tenants').get()).docs;
for (const t of ts) {
  if (!(t.id in antes)) continue; // empresa criada depois da marca
  const b = await contar(rest, rest.collection('tenants').doc(t.id)), a = antes[t.id];
  // o restaurado precisa ter pelo menos tudo o que existia na hora da marca (rotinas podem ter gravado algo entre a marca e a exportação)
  console.log(`${t.id}: na marca ${a} · restaurado ${b}`);
  if (b < a) falhas.push(`${t.id}: ${a - b} documento(s) a menos`);
}
const r = { em: new Date().toISOString(), empresas: ts.length, falhas };
await prod.collection('plataforma').doc('tecnico').collection('testesRestauracao').doc(marca).set({ resultado: r }, { merge: true });
console.log(falhas.length ? `RESTAURACAO FALHOU: ${falhas.join('; ')}` : `RESTAURACAO OK: ${ts.length} empresa(s) e a marca recuperadas`);
process.exit(falhas.length ? 1 : 0);
