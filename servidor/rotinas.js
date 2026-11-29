/**
 * Rotinas agendadas do DATACON no plano grátis: rodam pelo GitHub Actions (a cada ~5 min), com o MESMO código
 * das funções e os gatilhos do Firestore emulados. Cada rotina guarda quando rodou em plataforma/tecnico/rotinas/{nome}
 * e só roda quando chega a sua hora (horário de Brasília).
 *
 *   node rotinas.mjs                          roda as rotinas que estão na hora
 *   node rotinas.mjs --forcar nome[,nome]     roda já (ignora o horário)
 *   node rotinas.mjs --backup arquivo         cópia completa do banco, compactada e cifrada (AES-256-GCM)
 *   node rotinas.mjs --restaurar arquivo [--empresa ID] [--confirmo]   restaura (tudo ou uma empresa)
 * Variáveis: FIREBASE_SERVICE_ACCOUNT, CHAVE_MESTRA (e as mesmas do Worker); BACKUP_CHAVE (opcional, senão CHAVE_MESTRA).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createCipheriv, createDecipheriv, randomBytes, createHash } from 'node:crypto';
import { definirEnv } from './compat/env.js';
import { getFirestore, percorrerBanco, regravarDoc } from './compat/firestore.js';
import { ROTINAS, comGatilhos } from './nucleo.js';

definirEnv({ ...process.env });
const db = getFirestore(), TEC = db.collection('plataforma').doc('tecnico');
const FUSO = -3 * 3600e3; // Brasília (sem horário de verão desde 2019)
const FORA = new Set(['exportacaoSemanal']); // substituída pelo backup do GitHub Actions (--backup)

/** Último horário previsto pela agenda até "agora" (ms). Aceita "every N minutes|hours" e cron de 5 campos. */
export function ultimaPrevista(agenda, agora) {
  const ev = /^every (\d+) (minute|minutes|hour|hours)$/.exec(agenda.trim());
  if (ev) { const p = Number(ev[1]) * (ev[2].startsWith('hour') ? 3600e3 : 60e3); return Math.floor(agora / p) * p; }
  const [mi, ho, dm, me, ds] = agenda.trim().split(/\s+/);
  const casa = (campo, v) => campo === '*' || campo.split(',').some((x) => { const st = /^\*\/(\d+)$/.exec(x); if (st) return v % Number(st[1]) === 0; const r = /^(\d+)-(\d+)$/.exec(x); return r ? v >= +r[1] && v <= +r[2] : +x === v; });
  for (let t = Math.floor(agora / 60e3) * 60e3, n = 0; n < 60 * 24 * 8; n++, t -= 60e3) {
    const d = new Date(t + FUSO);
    if (casa(mi, d.getUTCMinutes()) && casa(ho, d.getUTCHours()) && casa(dm, d.getUTCDate()) && casa(me, d.getUTCMonth() + 1) && casa(ds, d.getUTCDay())) return t;
  }
  return 0;
}

async function rodar(nome, r) {
  const ini = Date.now();
  try { await comGatilhos(() => r.handler({ scheduleTime: new Date().toISOString() })); await TEC.collection('rotinas').doc(nome).set({ ultima: ini, ok: true, duracaoMs: Date.now() - ini, mensagem: null }); console.log('ok   ', nome, Date.now() - ini, 'ms'); return true; }
  catch (e) { await TEC.collection('rotinas').doc(nome).set({ ultima: ini, ok: false, duracaoMs: Date.now() - ini, mensagem: String(e?.message || e).slice(0, 300) }).catch(() => null); console.error('FALHA', nome, e?.message || e); return false; }
}

async function agendadas(forcar) {
  const agora = Date.now(); let falhas = 0;
  const ult = Object.fromEntries((await TEC.collection('rotinas').get()).docs.map((d) => [d.id, Number(d.get('ultima') || 0)]));
  for (const [nome, r] of Object.entries(ROTINAS)) {
    if (forcar ? !forcar.includes(nome) : FORA.has(nome)) continue;
    const prevista = ultimaPrevista(r.agenda, agora);
    if (!forcar && !(prevista > (ult[nome] || 0))) continue;
    if (!(await rodar(nome, r))) falhas++;
  }
  return falhas;
}

// ---------------------------------------------------------------- backup
const chaveBackup = () => { const k = Buffer.from(String(process.env.BACKUP_CHAVE || process.env.CHAVE_MESTRA || ''), 'base64'); if (k.length !== 32) throw new Error('BACKUP_CHAVE/CHAVE_MESTRA precisa ter 32 bytes em base64.'); return k; };
async function backup(arquivo) {
  const docs = []; await percorrerBanco(async (cam, campos) => { docs.push([cam, campos]); });
  const corpo = gzipSync(Buffer.from(JSON.stringify({ versao: 1, em: Date.now(), docs })));
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', chaveBackup(), iv), ct = Buffer.concat([c.update(corpo), c.final()]);
  const saida = Buffer.concat([Buffer.from('DCBK1'), iv, c.getAuthTag(), ct]);
  writeFileSync(arquivo, saida);
  const sha256 = createHash('sha256').update(saida).digest('hex');
  await TEC.collection('backups').doc(new Date(Date.now() + FUSO).toISOString().slice(0, 10)).set({ em: Date.now(), ok: true, documentos: docs.length, bytes: saida.length, sha256, destino: 'GitHub Actions (artefato "backup-datacon")', mensagem: 'Cópia completa cifrada.' });
  console.log(`backup: ${docs.length} documentos, ${saida.length} bytes, sha256 ${sha256}`);
}
async function restaurar(arquivo, empresa, confirmo) {
  const b = readFileSync(arquivo); if (b.subarray(0, 5).toString() !== 'DCBK1') throw new Error('Arquivo não é um backup DATACON.');
  const d = createDecipheriv('aes-256-gcm', chaveBackup(), b.subarray(5, 17)); d.setAuthTag(b.subarray(17, 33));
  const dados = JSON.parse(gunzipSync(Buffer.concat([d.update(b.subarray(33)), d.final()])).toString());
  const alvo = dados.docs.filter(([cam]) => !empresa || cam === `tenants/${empresa}` || cam.startsWith(`tenants/${empresa}/`));
  console.log(`backup de ${new Date(dados.em).toISOString()}: ${alvo.length} documentos ${empresa ? 'da empresa ' + empresa : '(banco inteiro)'}`);
  if (!confirmo) { console.log('Simulação: nada foi gravado. Rode de novo com --confirmo para restaurar.'); return; }
  let n = 0; for (const [cam, campos] of alvo) { await regravarDoc(cam, campos); if (++n % 200 === 0) console.log(n); }
  console.log(`restaurados ${n} documentos`);
}

const a = process.argv.slice(2), arg = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
try {
  if (a.includes('--backup')) await backup(arg('--backup'));
  else if (a.includes('--restaurar')) await restaurar(arg('--restaurar'), arg('--empresa'), a.includes('--confirmo'));
  else { const f = await agendadas(arg('--forcar')?.split(',')); process.exitCode = f ? 1 : 0; }
} catch (e) { console.error(e?.message || e); process.exitCode = 1; }
