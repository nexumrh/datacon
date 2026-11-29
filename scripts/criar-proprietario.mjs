/**
 * Cria (uma única vez) a conta do proprietário da plataforma DATACON.
 * Uso: GOOGLE_APPLICATION_CREDENTIALS=conta-servico.json node scripts/criar-proprietario.mjs seu@email.com "Seu Nome"
 * Depois: entre no DATACON com este e-mail (link de senha impresso abaixo) e ative a verificação em duas etapas.
 */
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(new URL('../tests/package.json', import.meta.url));
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const [, , email, nome] = process.argv;
if (!email || !nome) { console.error('Informe o e-mail e o nome.'); process.exit(1); }
const sa = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
initializeApp({ credential: cert(sa) });
const auth = getAuth(), db = getFirestore();
const jaExiste = await db.collection('plataforma').doc('equipe').collection('usuarios').where('papel', '==', 'OWNER').where('teste', '!=', true).get().catch(() => ({ size: 0 }));
let u; try { u = await auth.getUserByEmail(email); } catch { u = await auth.createUser({ email, displayName: nome }); }
if ((u.customClaims || {}).tid) { console.error('Este e-mail já é usado como usuário de empresa. Use outro e-mail para o proprietário.'); process.exit(1); }
await auth.setCustomUserClaims(u.uid, { plat: 'OWNER' });
await db.doc(`plataforma/equipe/usuarios/${u.uid}`).set({ nome, email, papel: 'OWNER', ativo: true, criadoEm: Date.now() }, { merge: true });
console.log(`Proprietário pronto em ${sa.project_id}: ${email}${jaExiste.size ? ' (já havia outro proprietário cadastrado)' : ''}`);
console.log('Crie a senha por este link:\n' + await auth.generatePasswordResetLink(email));
