/**
 * Modo contingência (item 45). Sem internet, as operações essenciais ficam numa fila NESTE aparelho (IndexedDB) e são
 * enviadas em ordem quando a conexão volta. Cada operação leva uma chave única (_idem): o servidor devolve o resultado
 * da primeira vez se a mesma operação chegar de novo, então não há venda, contagem ou chamado em dobro.
 * Pagamentos nunca entram na fila: a venda feita em contingência fica aguardando pagamento até o caixa confirmar online.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { httpsCallable } from 'firebase/functions';
import { fns, auth } from './fb';

export const NA_FILA = new Set(['criarVenda', 'registrarContagem', 'abrirChamado']);
export type ItemFila = { id: string; fn: string; dados: any; rotulo: string; uid: string; tid: string; criadoEm: number; status: 'PENDENTE' | 'ENVIANDO' | 'ENVIADO' | 'CONFLITO'; resultado?: any; erro?: string; enviadoEm?: number };

// ---------------------------------------------------------------- IndexedDB mínimo
const abrir = () => new Promise<IDBDatabase>((ok, nao) => { const r = indexedDB.open('datacon-contingencia', 1); r.onupgradeneeded = () => r.result.createObjectStore('fila', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => nao(r.error); });
async function op<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await abrir(); return new Promise((ok, nao) => { const t = d.transaction('fila', modo), r = f(t.objectStore('fila')); r.onsuccess = () => ok(r.result); r.onerror = () => nao(r.error); });
}
const todos = () => op<ItemFila[]>('readonly', (s) => s.getAll() as IDBRequest<ItemFila[]>);
const gravar = (i: ItemFila) => op('readwrite', (s) => s.put(i));
export const remover = (id: string) => op('readwrite', (s) => s.delete(id)).then(avisar);

// ---------------------------------------------------------------- estado observável
let ouvintes: (() => void)[] = [], cache: ItemFila[] = [];
async function avisar() { cache = (await todos()).sort((a, b) => a.criadoEm - b.criadoEm); ouvintes.forEach((f) => f()); }
export function useFila(tid?: string | null) {
  const l = useSyncExternalStore((f) => { ouvintes.push(f); return () => { ouvintes = ouvintes.filter((x) => x !== f); }; }, () => cache);
  useEffect(() => { avisar(); }, []);
  const uid = auth.currentUser?.uid;
  return l.filter((i) => i.uid === uid && (!tid || i.tid === tid));
}
export function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => { const a = () => setOn(true), b = () => setOn(false); addEventListener('online', a); addEventListener('offline', b); return () => { removeEventListener('online', a); removeEventListener('offline', b); }; }, []);
  return on;
}

const chave = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9-]/g, '');
export const novaChave = chave;
const semRede = (e: any) => e?.code === 'functions/unavailable' || e?.code === 'functions/deadline-exceeded' || /network|Failed to fetch|internet/i.test(String(e?.message));

/** Guarda a operação na fila do aparelho. Devolve o id local (aparece como "pendente" até sincronizar). */
export async function enfileirar(fn: string, dados: any, rotulo: string, tid: string) {
  if (!NA_FILA.has(fn)) throw new Error('Esta operação precisa de internet.');
  const uid = auth.currentUser?.uid; if (!uid) throw new Error('Entre no sistema para registrar.');
  const id = chave(), i: ItemFila = { id, fn, dados: { ...dados, _idem: id, _offlineEm: Date.now() }, rotulo, uid, tid, criadoEm: Date.now(), status: 'PENDENTE' };
  await gravar(i); await avisar(); return id;
}

let sincronizando = false;
/** Envia a fila em ordem. Para no primeiro sinal de falta de rede; recusa do servidor vira "conflito" para a pessoa ver. */
export async function sincronizar(): Promise<{ enviados: number; conflitos: number }> {
  if (sincronizando || !navigator.onLine) return { enviados: 0, conflitos: 0 };
  sincronizando = true; let enviados = 0, conflitos = 0;
  try {
    const uid = auth.currentUser?.uid, tid = (await auth.currentUser?.getIdTokenResult())?.claims.tid;
    for (const i of (await todos()).filter((x) => x.uid === uid && x.tid === tid && (x.status === 'PENDENTE' || x.status === 'ENVIANDO')).sort((a, b) => a.criadoEm - b.criadoEm)) {
      await gravar({ ...i, status: 'ENVIANDO' }); await avisar();
      try { const r = (await httpsCallable(fns, i.fn)(i.dados)).data; await gravar({ ...i, status: 'ENVIADO', resultado: r, enviadoEm: Date.now(), erro: undefined }); enviados++; }
      catch (e: any) {
        if (semRede(e) || e?.code === 'functions/aborted') { await gravar({ ...i, status: 'PENDENTE' }); break; }
        await gravar({ ...i, status: 'CONFLITO', erro: String(e?.message || e).replace(/^FirebaseError:\s*/, '') }); conflitos++;
      }
      await avisar();
    }
    // enviados com sucesso ficam visíveis por 24 h e saem da fila
    for (const i of await todos()) if (i.status === 'ENVIADO' && (i.enviadoEm || 0) < Date.now() - 864e5) await op('readwrite', (s) => s.delete(i.id));
    await avisar();
  } finally { sincronizando = false; }
  return { enviados, conflitos };
}

/** Liga a sincronização automática: ao voltar a internet, ao abrir o app e a cada minuto. */
export function iniciarContingencia() {
  addEventListener('online', () => { sincronizar(); });
  auth.onAuthStateChanged((u) => { if (u) sincronizar(); });
  setInterval(() => { if (navigator.onLine) sincronizar(); }, 60e3);
  avisar();
}

/** Itens da fila deste usuário que ainda não foram para o servidor (para avisar antes de sair). */
export async function pendentesDoUsuario() { const uid = auth.currentUser?.uid; return (await todos()).filter((i) => i.uid === uid && ['PENDENTE', 'ENVIANDO'].includes(i.status)).length; }
