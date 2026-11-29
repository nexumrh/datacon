// Substituto do firebase-admin/storage: no plano grátis os arquivos ficam no próprio Firestore, em partes de até
// 700 KB (coleção _arquivos, que as regras negam a todos — só o servidor lê e grava).
import { getFirestore } from './firestore.js';
const PARTE = 700 * 1024;
const id = (cam) => cam.replace(/[^A-Za-z0-9._-]/g, '_').slice(-400);
const arquivo = (cam) => {
  const db = getFirestore(), base = db.collection('_arquivos').doc(id(cam));
  return {
    async save(bytes, o = {}) {
      const b = bytes instanceof Uint8Array ? bytes : Buffer.from(bytes), partes = Math.max(1, Math.ceil(b.length / PARTE));
      for (let i = 0; i < partes; i++) await db.collection('_arquivos').doc(`${id(cam)}__${i}`).set({ dados: b.subarray(i * PARTE, (i + 1) * PARTE) });
      await base.set({ caminho: cam, partes, tamanho: b.length, tipo: o.contentType || null, em: Date.now() });
    },
    async download() {
      const m = await base.get(); if (!m.exists) throw Object.assign(new Error('Arquivo não encontrado'), { code: 404 });
      const ps = await db.getAll(...Array.from({ length: m.get('partes') }, (_, i) => db.collection('_arquivos').doc(`${id(cam)}__${i}`)));
      return [Buffer.concat(ps.map((p) => Buffer.from(p.get('dados'))))];
    },
    async delete() { const m = await base.get(); if (!m.exists) return; for (let i = 0; i < m.get('partes'); i++) await db.collection('_arquivos').doc(`${id(cam)}__${i}`).delete(); await base.delete(); },
  };
};
export const getStorage = () => ({ bucket: () => ({ file: arquivo }) });
