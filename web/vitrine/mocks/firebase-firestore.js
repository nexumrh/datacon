import { lerColecao, lerDoc } from './dados.js';
export class Query {} export class DocumentReference {}
const db = { tipo: 'db' };
export function getFirestore() { return db; }
export function initializeFirestore() { return db; }
export const persistentLocalCache = () => ({}), persistentMultipleTabManager = () => ({}), memoryLocalCache = () => ({});
export async function terminate() {} export async function clearIndexedDbPersistence() {}
const segs = (base, rest) => [...(base && base.caminho ? base.caminho : []), ...rest.map(String)];
let auto = 0;
export function collection(base, ...rest) { return { tipo: 'col', caminho: segs(base, rest), filtros: [] }; }
export function collectionGroup(db, nome) { return { tipo: 'col', caminho: ['*grupo*', nome], filtros: [] }; }
export function doc(base, ...rest) {
  if (base && base.tipo === 'col' && !rest.length) rest = ['novo' + (++auto)];
  const c = segs(base, rest); return { tipo: 'doc', caminho: c, id: c[c.length - 1], path: c.join('/') };
}
export function query(ref, ...f) { return { ...ref, filtros: [...(ref.filtros || []), ...f] }; }
export const where = (campo, op, valor) => ({ k: 'where', campo, op, valor });
export const orderBy = (campo, dir = 'asc') => ({ k: 'orderBy', campo, dir });
export const limit = (n) => ({ k: 'limit', n });
export const limitToLast = (n) => ({ k: 'limit', n });
export const startAfter = () => ({ k: 'nada' }), startAt = () => ({ k: 'nada' }), endBefore = () => ({ k: 'nada' }), documentId = () => '__id__';
export const serverTimestamp = () => Date.now(), increment = (n) => n, arrayUnion = (...a) => a, arrayRemove = () => [], deleteField = () => null;
export const Timestamp = { now: () => ({ toMillis: () => Date.now() }), fromMillis: (m) => ({ toMillis: () => m }) };
const pega = (o, campo) => String(campo).split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function aplicar(lista, filtros) {
  let r = lista.slice();
  for (const f of filtros || []) {
    if (f.k === 'where') r = r.filter((d) => { const v = f.campo === '__id__' ? d.id : pega(d, f.campo); switch (f.op) {
      case '==': return v === f.valor; case '!=': return v !== f.valor; case 'in': return (f.valor || []).includes(v); case 'not-in': return !(f.valor || []).includes(v);
      case 'array-contains': return Array.isArray(v) && v.includes(f.valor); case 'array-contains-any': return Array.isArray(v) && v.some((x) => (f.valor || []).includes(x));
      case '>=': return v >= f.valor; case '<=': return v <= f.valor; case '>': return v > f.valor; case '<': return v < f.valor; default: return true; } });
  }
  const ob = (filtros || []).filter((f) => f.k === 'orderBy');
  if (ob.length) r.sort((a, b) => { for (const o of ob) { const x = pega(a, o.campo), y = pega(b, o.campo); if (x === y) continue; const c = x > y ? 1 : -1; return o.dir === 'desc' ? -c : c; } return 0; });
  const lim = (filtros || []).filter((f) => f.k === 'limit').pop(); if (lim) r = r.slice(0, lim.n);
  return r;
}
const snapDoc = (ref, dado) => ({ id: ref.id, ref, exists: () => dado != null, data: () => (dado == null ? undefined : { ...dado }), get: (k) => (dado == null ? undefined : pega(dado, k)), metadata: { fromCache: false, hasPendingWrites: false } });
function snapCol(ref) {
  const lista = aplicar(lerColecao(ref.caminho), ref.filtros);
  const docs = lista.map((d) => snapDoc({ tipo: 'doc', caminho: [...ref.caminho, d.id], id: d.id, path: [...ref.caminho, d.id].join('/') }, (({ id, ...x }) => x)(d)));
  return { docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f), docChanges: () => [], metadata: { fromCache: false, hasPendingWrites: false } };
}
const ler = (ref) => (ref.tipo === 'doc' ? snapDoc(ref, lerDoc(ref.caminho)) : snapCol(ref));
export function onSnapshot(ref, a, b) { const next = typeof a === 'function' ? a : (a && a.next) || b; const t = setTimeout(() => { try { next && next(ler(ref)); } catch (e) { console.error(e); } }, 5); return () => clearTimeout(t); }
export async function getDoc(ref) { return ler(ref); }
export async function getDocs(ref) { return ler(ref); }
export async function getCountFromServer(ref) { const s = ler(ref); return { data: () => ({ count: s.size }) }; }
export async function updateDoc() {} export async function setDoc() {} export async function deleteDoc() {} export async function addDoc(c) { return doc(c); }
export function writeBatch() { return { set() { return this; }, update() { return this; }, delete() { return this; }, commit: async () => {} }; }
export async function runTransaction(db, f) { return f({ get: getDoc, set() {}, update() {}, delete() {} }); }
