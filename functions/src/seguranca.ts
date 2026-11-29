import { beforeUserSignedIn, HttpsError } from 'firebase-functions/v2/identity';
import { db, erro, exigirEmpresa, exigirPermissao, exigirPlataforma, agora, REGIAO } from './contexto';
import { chamada } from './comum';
import { colecaoAuditoria } from './lib/auditoria';
import { verificarCadeia, RegistroAuditoria, ResultadoVerificacao } from './lib/cadeia';

export async function verificar(escopo: string): Promise<ResultadoVerificacao> {
  const col = colecaoAuditoria(db, escopo), regs: RegistroAuditoria[] = [];
  let ultimo: FirebaseFirestore.QueryDocumentSnapshot | null = null;
  for (;;) {
    let q = col.orderBy('seq').limit(1000);
    if (ultimo) q = q.startAfter(ultimo);
    const s = await q.get();
    s.docs.forEach((d) => regs.push(d.data() as RegistroAuditoria));
    if (s.size < 1000) break;
    ultimo = s.docs[s.docs.length - 1];
  }
  const meta = escopo === 'plataforma' ? await db.collection('plataforma').doc('auditoriaMeta').get() : await db.doc(escopo).collection('meta').doc('auditoria').get();
  const r = verificarCadeia(regs);
  if (r.ok && meta.exists && (Number(meta.get('seq')) !== regs.length || (regs.length && meta.get('ultimoHash') !== regs[regs.length - 1].hash))) return { ok: false, total: regs.length, motivo: 'registros finais removidos' };
  return r;
}

/** Controle de integridade da auditoria da empresa (item 43). */
export const verificarAuditoria = chamada('verificarAuditoria', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'auditoria.ver');
  return verificar(`tenants/${c.tid}`);
});

export const verificarAuditoriaPlataforma = chamada('verificarAuditoriaPlataforma', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  return verificar('plataforma');
});

/**
 * Antes de cada login (exige Identity Platform): bloqueio da plataforma e registro de acesso (auditoria SaaS: acessos).
 * Guarda só o mínimo técnico: conta, data, IP e navegador.
 */
export const antesDoLogin = beforeUserSignedIn({ region: REGIAO }, async (ev) => {
  const uid = ev.data?.uid;
  if (!uid) return;
  const conta = await db.collection('contas').doc(uid).get();
  await db.collection('plataforma').doc('tecnico').collection('acessos').add({ uid, em: agora(), ip: ev.ipAddress || null, navegador: String(ev.userAgent || '').slice(0, 200), metodo: ev.eventType || null, recusado: conta.get('bloqueadoPlataforma') === true });
  if (conta.get('bloqueadoPlataforma') === true) throw new HttpsError('permission-denied', 'Acesso bloqueado. Fale com o suporte DATACON.');
});

export { erro };
