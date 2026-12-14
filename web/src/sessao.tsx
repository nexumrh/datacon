import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react';
import { onIdTokenChanged, User, signOut } from 'firebase/auth';
import { terminate, clearIndexedDbPersistence } from 'firebase/firestore';
import { pendentesDoUsuario } from './contingencia';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from './fb';
import { pode as podeMatriz, Chave, Overrides, ESCOPO, PapelEmpresa } from '@nucleo/perms';

export interface Sessao {
  carregando: boolean; user: User | null; plat: 'OWNER' | 'SUPORTE' | null; tid: string | null; doisFatores: boolean; precisaCodigo: boolean;
  membro: { nome: string; papel: PapelEmpresa; lojas: string[]; status: string; cpf?: string; email?: string } | null;
  empresa: { nome: string; codigo?: string; situacao: string; permissoes?: Overrides; config?: Record<string, any>; mmDesligado?: { motivo?: string; em?: number } | null; treinoDesligado?: { motivo?: string; em?: number } | null } | null;
  pode: (chave: Chave) => boolean; escopo: 'todas' | 'lojas' | 'proprio'; sair: () => Promise<void>; recarregar: () => Promise<void>;
}
const Ctx = createContext<Sessao | null>(null);
export const useSessao = () => useContext(Ctx)!;

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [claims, setClaims] = useState<{ plat: any; tid: string | null; mfa: boolean; exige: boolean }>({ plat: null, tid: null, mfa: false, exige: false });
  const [carregando, setCarregando] = useState(true);
  const [membro, setMembro] = useState<Sessao['membro']>(null);
  const [empresa, setEmpresa] = useState<Sessao['empresa']>(null);

  useEffect(() => onIdTokenChanged(auth, async (u) => {
    setUser(u);
    if (!u) { setClaims({ plat: null, tid: null, mfa: false, exige: false }); setCarregando(false); return; }
    const t = await u.getIdTokenResult();
    // código do autenticador confirmado neste login: mfa == auth_time (verificação própria) ou fator do Identity Platform
    const at = Number(t.claims.auth_time), lista = Array.isArray(t.claims.mfas) ? (t.claims.mfas as number[]).map(Number) : [];
    const mfa = (t.claims.mfa != null && Number(t.claims.mfa) === at) || lista.includes(at) || Boolean(t.signInSecondFactor);
    setClaims({ plat: (t.claims.plat as any) || null, tid: (t.claims.tid as string) || null, mfa, exige: Boolean(t.claims.exige2fa) });
    setCarregando(false);
  }), []);

  useEffect(() => {
    if (!user || !claims.tid) { setMembro(null); setEmpresa(null); return; }
    const u1 = onSnapshot(doc(db, 'tenants', claims.tid, 'membros', user.uid), (s) => setMembro(s.exists() ? (s.data() as any) : null), () => setMembro(null));
    const u2 = onSnapshot(doc(db, 'tenants', claims.tid), (s) => setEmpresa(s.exists() ? (s.data() as any) : null), () => setEmpresa(null));
    return () => { u1(); u2(); };
  }, [user, claims.tid]);

  // reset do sistema feito pelo SOLUTION: sessão anterior ao reset limpa tudo o que ficou guardado e volta para o login
  useEffect(() => {
    const r = Number((membro as any)?.resetSistemaEm) || 0;
    if (!r || !user) return;
    user.getIdTokenResult().then(async (t) => {
      if (new Date(t.authTime).getTime() >= r) return;
      try { localStorage.clear(); sessionStorage.clear(); } catch { /* sem armazenamento */ }
      try { const ks = await caches.keys(); await Promise.all(ks.map((k) => caches.delete(k))); } catch { /* sem cache */ }
      try { const rs = await navigator.serviceWorker?.getRegistrations(); await Promise.all((rs || []).map((x) => x.unregister())); } catch { /* sem service worker */ }
      await signOut(auth).catch(() => null);
      location.replace(`${import.meta.env.BASE_URL}entrar`);
    }).catch(() => null);
  }, [(membro as any)?.resetSistemaEm, user]);

  const valor = useMemo<Sessao>(() => ({
    carregando, user, plat: claims.plat, tid: claims.tid, doisFatores: claims.mfa, precisaCodigo: claims.exige && !claims.mfa, membro, empresa,
    pode: (k) => Boolean(membro && membro.status === 'ATIVO' && podeMatriz(membro.papel, k, empresa?.permissoes)),
    escopo: membro ? ESCOPO[membro.papel] : 'proprio',
    sair: async () => {
      const n = await pendentesDoUsuario().catch(() => 0);
      if (n && !confirm(`Há ${n} operação(ões) feitas sem internet que ainda não foram enviadas. Se sair agora, elas só serão enviadas quando você entrar de novo neste aparelho. Sair mesmo assim?`)) return;
      await signOut(auth);
      // aparelho compartilhado: apaga a cópia local dos dados da empresa (a fila de contingência fica, presa ao usuário)
      try { await terminate(db); await clearIndexedDbPersistence(db); } catch { /* outra aba aberta: o cache some ao fechar */ }
      location.assign(`${import.meta.env.BASE_URL}entrar`);
    },
    recarregar: async () => { if (auth.currentUser) await auth.currentUser.getIdToken(true); },
  }), [carregando, user, claims, membro, empresa]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}
