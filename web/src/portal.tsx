/**
 * Portais separados (um site por perfil, como na NexumCell): o mesmo aplicativo compilado com VITE_PORTAL.
 * master = proprietário da plataforma; suporte = equipe do Suporte DATACON (central de atendimento); admin = administrador e financeiro da empresa; gerente; vendedor.
 * O operador de caixa usa o DATACON CAIXA. Sem VITE_PORTAL, é o sistema completo (todos os perfis).
 * Quem entra no portal errado vê o endereço do portal certo. A segurança continua no servidor e nas regras.
 */
import { ReactNode, useEffect } from 'react';
import { useSessao } from './sessao';
import { Marca } from './ui';

export type ChavePortal = 'master' | 'suporte' | 'admin' | 'gerente' | 'vendedor' | 'caixa';
const RAIZ = String(import.meta.env.VITE_URL_RAIZ || 'https://nexumrh.github.io/').replace(/\/?$/, '/');
export const PORTAIS: Record<ChavePortal, { nome: string; url: string; papeis: string[] }> = {
  master: { nome: 'ADMIN MASTER', url: RAIZ + 'admin-master/', papeis: [] },
  suporte: { nome: 'SUPORTE', url: RAIZ + 'suporte-datacon/', papeis: [] },
  admin: { nome: 'ADMINISTRADOR', url: RAIZ + 'administrador/', papeis: ['ADMIN', 'FINANCEIRO', 'SUPORTE_INT'] },
  gerente: { nome: 'GERENTE', url: RAIZ + 'gerente-datacon/', papeis: ['GERENTE'] },
  vendedor: { nome: 'VENDEDOR', url: RAIZ + 'vendedor-datacon/', papeis: ['VENDEDOR'] },
  caixa: { nome: 'CAIXA', url: RAIZ + 'datacon-caixa/', papeis: ['CAIXA'] },
};
export const PORTAL = (String(import.meta.env.VITE_PORTAL || '') in PORTAIS ? String(import.meta.env.VITE_PORTAL) : '') as ChavePortal | '';
export const NOME_PORTAL = PORTAL ? PORTAIS[PORTAL].nome : '';
export const portalDoPapel = (papel: string): ChavePortal => (Object.keys(PORTAIS) as ChavePortal[]).find((k) => PORTAIS[k].papeis.includes(papel)) || 'admin';

function Errado({ certo }: { certo: ChavePortal }) {
  const s = useSessao(), p = PORTAIS[certo];
  return <div className="acesso"><div className="card col" style={{ maxWidth: 480 }}><Marca sub={NOME_PORTAL} />
    <h2>Este é o portal do {NOME_PORTAL.toLowerCase()}</h2>
    <p className="mut" style={{ margin: 0 }}>O seu acesso é pelo portal <b>{p.nome}</b>. Use o mesmo login e a mesma senha.</p>
    <div className="linha"><a className="btn" href={p.url}>Abrir o portal {p.nome.toLowerCase()}</a><button className="btn sec" onClick={() => s.sair()}>Sair</button></div>
    {certo === 'master' && <p className="peq" style={{ margin: 0 }}>Para testar este portal com a conta do Admin Master, abra o Admin Master e use <b>Empresa de teste</b>.</p>}
    <p className="peq mut mono" style={{ margin: 0 }}>{p.url}</p></div></div>;
}

/** Envolve as áreas internas: confere se o perfil de quem entrou é deste portal. */
export function PortalCerto({ children }: { children: ReactNode }) {
  const s = useSessao();
  useEffect(() => { if (PORTAL) document.title = `DATACON ${NOME_PORTAL}`; }, []);
  if (!PORTAL) return <>{children}</>;
  if (PORTAL === 'master') return s.plat === 'SUPORTE' ? <Errado certo="suporte" /> : s.plat ? <>{children}</> : s.membro ? <Errado certo={portalDoPapel(s.membro.papel)} /> : <>{children}</>;
  if (PORTAL === 'suporte') return s.plat ? <>{children}</> : s.membro ? <Errado certo={portalDoPapel(s.membro.papel)} /> : <>{children}</>;
  if (s.plat && !s.tid) return <Errado certo="master" />;
  if (s.membro && !PORTAIS[PORTAL].papeis.includes(s.membro.papel)) return <Errado certo={portalDoPapel(s.membro.papel)} />;
  return <>{children}</>;
}
