import { randomInt } from 'node:crypto';
import { db, erro, agora } from './contexto';
import { ehIdEmpresa } from './lib/idEmpresa';

const IDS = db.collection('idsEmpresa');
const EMPRESAS = db.collection('plataforma').doc('registro').collection('empresas');

/** Garante o ID de identificação da empresa (gera e registra na primeira vez). */
export async function garantirIdEmpresa(tid: string): Promise<string> {
  const t = await db.collection('tenants').doc(tid).get();
  if (!t.exists) throw erro('not-found', 'Empresa não encontrada.');
  if (ehIdEmpresa(t.get('idEmpresa'))) return t.get('idEmpresa');
  for (let i = 0; i < 12; i++) {
    const id = `DC${randomInt(10000000, 100000000)}`;
    const ok = await db.runTransaction(async (tx) => {
      const [s, tt] = await Promise.all([tx.get(IDS.doc(id)), tx.get(db.collection('tenants').doc(tid))]);
      if (s.exists) return false;
      if (ehIdEmpresa(tt.get('idEmpresa'))) return true;
      tx.create(IDS.doc(id), { tid, criadoEm: agora() });
      tx.update(tt.ref, { idEmpresa: id });
      tx.set(EMPRESAS.doc(tid), { idEmpresa: id }, { merge: true });
      return true;
    }).catch(() => false);
    if (ok) return (await db.collection('tenants').doc(tid).get()).get('idEmpresa');
  }
  throw erro('resource-exhausted', 'Não foi possível gerar o ID da empresa.');
}
/** Empresa pelo ID de identificação. */
export async function tidPorIdEmpresa(id: string): Promise<string | null> {
  const s = await IDS.doc(id).get(); return s.exists ? String(s.get('tid')) : null;
}
