import { useEffect, useState } from 'react';
import { onSnapshot, Query, DocumentReference } from 'firebase/firestore';

/** Lista ao vivo do Firestore. erro = mensagem quando as regras negam (útil para ver o isolamento funcionando). */
export function useLista<T = any>(q: Query | null, deps: unknown[] = []) {
  const [itens, setItens] = useState<(T & { id: string })[] | null>(null); const [erro, setErro] = useState('');
  useEffect(() => {
    if (!q) { setItens([]); return; }
    setItens(null); setErro('');
    return onSnapshot(q, (s) => setItens(s.docs.map((d) => ({ id: d.id, ...(d.data() as T) }))), (e) => { setErro(e.code === 'permission-denied' ? 'Sem permissão para ver estes dados.' : e.message); setItens([]); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { itens, erro };
}

export function useDoc<T = any>(r: DocumentReference | null, deps: unknown[] = []) {
  const [d, setD] = useState<(T & { id: string }) | null | undefined>(undefined);
  useEffect(() => { if (!r) { setD(null); return; } return onSnapshot(r, (s) => setD(s.exists() ? { id: s.id, ...(s.data() as T) } : null), () => setD(null)); }, deps);
  return d;
}
