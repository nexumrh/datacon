import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { onIdTokenChanged, User, signOut } from 'firebase/auth';
import { terminate, clearIndexedDbPersistence } from 'firebase/firestore';
import { pendentesDoUsuario } from './contingencia';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from './fb';
import { pode as podeMatriz, Chave, Overrides, ESCOPO, PapelEmpresa } from '@nucleo/perms';

export interface Sessao {
  carregando: boolean; user: User | null; plat: 'OWNER' | 'SUPORTE' | null; tid: string | null; doisFatores: boolean;
  membro: { nome: string; papel: PapelEmpresa; lojas: string[]; status: string; cpf?: string; email?: string } | null;
  empresa: { nome: string; situacao: string; permissoes?: Overrides; config?: Record<string, any> } | null;
  pode: (chave: Chave) => boolean; escopo: 'todas' | 'lojas' | 'proprio'; sair: () => Promise<void>; recarregar: () => Promise<void>;
}
const Ctx = createContext<Sessao | null>(null);
export const useSessao = () => useContext(Ctx)!;

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [claims, setClaims] = useState<{ plat: any; tid: string | null; mfa: boolean }>({ plat: null, tid: null, mfa: false });
  const [carregando, setCarregando] = useState(true);
  const [membro, setMembro] = useState<Sessao['membro']>(null);
  const [empresa, setEmpresa] = useState<Sessao['empresa']>(null);

  useEffect(() => onIdTokenChanged(auth, async (u) => {
    setUser(u);
    if (!u) { setClaims({ plat: null, tid: null, mfa: false }); setCarregando(false); return; }
    const t = await u.getIdTokenResult();
    setClaims({ plat: (t.claims.plat as any) || null, tid: (t.claims.tid as string) || null, mfa: Boolean(t.signInSecondFactor) });
    setCarregando(false);
  }), []);

  useEffect(() => {
    if (!user || !claims.tid) { setMembro(null); setEmpresa(null); return; }
    const u1 = onSnapshot(doc(db, 'tenants', claims.tid, 'membros', user.uid), (s) => setMembro(s.exists() ? (s.data() as any) : null), () => setMembro(null));
    const u2 = onSnapshot(doc(db, 'tenants', claims.tid), (s) => setEmpresa(s.exists() ? (s.data() as any) : null), () => setEmpresa(null));
    return () => { u1(); u2(); };
  }, [user, claims.tid]);

  const valor = useMemo<Sessao>(() => ({
    carregando, user, plat: claims.plat, tid: claims.tid, doisFatores: claims.mfa, membro, empresa,
    pode: (k) => Boolean(membro && membro.status === 'ATIVO' && podeMatriz(membro.papel, k, empresa?.permissoes)),
    escopo: membro ? ESCOPO[membro.papel] : 'proprio',
    sair: async () => {
      const n = await pendentesDoUsuario().catch(() => 0);
      if (n && !confirm(`Há ${n} operação(ões) feitas sem internet que ainda não foram enviadas. Se sair agora, elas só serão enviadas quando você entrar de novo neste aparelho. Sair mesmo assim?`)) return;
      await signOut(auth);
      // aparelho compartilhado: apaga a cópia local dos dados da empresa (a fila de contingência fica, presa ao usuário)
      try { await terminate(db); await clearIndexedDbPersistence(db); } catch { /* outra aba aberta: o cache some ao fechar */ }
      location.assign('/entrar');
    },
    recarregar: async () => { if (auth.currentUser) await auth.currentUser.getIdToken(true); },
  }), [carregando, user, claims, membro, empresa]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}
