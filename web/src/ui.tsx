import { ReactNode, useEffect, useState, createContext, useContext, useCallback } from 'react';
import { X } from 'lucide-react';

type Toast = { id: number; texto: string; erro?: boolean };
const ToastCtx = createContext<(t: string, erro?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ProvedorToast({ children }: { children: ReactNode }) {
  const [l, setL] = useState<Toast[]>([]);
  const add = useCallback((texto: string, erro?: boolean) => {
    const id = Date.now() + Math.random(); setL((x) => [...x, { id, texto, erro }]);
    setTimeout(() => setL((x) => x.filter((t) => t.id !== id)), erro ? 10000 : 4000);
  }, []);
  return <ToastCtx.Provider value={add}>{children}<div className="toasts">{l.map((t) => <div key={t.id} className={'toast' + (t.erro ? ' erro' : '')}>{t.texto}{t.erro && typeof (window as any).__dcReportar === 'function' && <button className="toast-rep" onClick={() => { setL((x) => x.filter((y) => y.id !== t.id)); (window as any).__dcReportar(t.texto); }}>Reportar o erro ao suporte</button>}</div>)}</div></ToastCtx.Provider>;
}

export function Modal({ titulo, sub, icone, tom, aoFechar, children, rodape, larga, xl }: { titulo: string; sub?: ReactNode; icone?: ReactNode; tom?: 'ok' | 'alerta' | 'erro'; aoFechar: () => void; children: ReactNode; rodape?: ReactNode; larga?: boolean; xl?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [aoFechar]);
  return <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
    <div className={'modal' + (xl ? ' xl' : larga ? ' larga' : '')} role="dialog" aria-label={titulo}>
      <header><div className="mh">{icone && <span className={'mi ' + (tom || '')}>{icone}</span>}<div style={{ minWidth: 0 }}><h2 style={{ margin: 0 }}>{titulo}</h2>{sub && <small>{sub}</small>}</div></div><button className="x" onClick={aoFechar} aria-label="Fechar"><X size={18} /></button></header>
      <div className="corpo">{children}</div>{rodape && <footer>{rodape}</footer>}
    </div></div>;
}

export function Campo({ rotulo, dica, children }: { rotulo: string; dica?: string; children: ReactNode }) {
  return <label className="campo">{rotulo}{children}{dica && <span className="dica">{dica}</span>}</label>;
}

export function Aviso({ tipo = 'info', children }: { tipo?: 'info' | 'ok' | 'alerta' | 'erro'; children: ReactNode }) {
  return <div className={'aviso ' + tipo}>{children}</div>;
}

export function Topo({ titulo, sub, acoes }: { titulo: string; sub?: string; acoes?: ReactNode }) {
  return <div className="topo"><div><h1>{titulo}</h1>{sub && <p className="mut" style={{ margin: '4px 0 0' }}>{sub}</p>}</div>{acoes && <div className="linha">{acoes}</div>}</div>;
}

/** Botão que executa uma ação assíncrona, mostra "Aguarde" e trata o erro com aviso. */
export function BotaoAcao({ acao, children, classe = 'btn', confirmar, desabilitado }: { acao: () => Promise<unknown>; children: ReactNode; classe?: string; confirmar?: string; desabilitado?: boolean }) {
  const [ocupado, setOcupado] = useState(false); const toast = useToast();
  return <button className={classe} disabled={ocupado || desabilitado} onClick={async () => {
    if (confirmar && !confirm(confirmar)) return;
    setOcupado(true);
    try { await acao(); } catch (e: any) { toast(e?.message || 'Erro', true); } finally { setOcupado(false); }
  }}>{ocupado ? 'Aguarde…' : children}</button>;
}

export const fmtData = (ms?: number | null) => ms ? new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
export const fmtCpf = (c?: string) => { const d = String(c || '').replace(/\D/g, ''); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : c || '—'; };
export const fmtCnpj = (c?: string) => { const d = String(c || '').replace(/\D/g, ''); return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : c || '—'; };
export const fmtTel = (t?: string) => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}` : t || '—'; };
export const brl = (v?: number) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const mascaraCpf = (v: string) => v.replace(/\D/g, '').slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
export const mascaraCnpj = (v: string) => v.replace(/\D/g, '').slice(0, 14).replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2');
export const mascaraTel = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 11); return d.length > 10 ? d.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3') : d.replace(/(\d{2})(\d{0,4})(\d{0,4})/, (_m, a, b, c) => (a ? `(${a}` : '') + (a.length === 2 ? ') ' : '') + b + (c ? '-' + c : '')); };

export function Marca({ sub }: { sub?: string }) {
  return <div className="marca"><svg width="30" height="30" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1D4ED8"/><path d="M18 16h14c11 0 18 7 18 16s-7 16-18 16H18z" fill="none" stroke="#fff" strokeWidth="5"/><circle cx="32" cy="32" r="5" fill="#fff"/></svg><div>DATACON<small>{sub || 'Gestão empresarial'}</small></div></div>;
}

export function SeloStatus({ s }: { s: string }) {
  const m: Record<string, [string, string]> = {
    ATIVA: ['Ativa', 'ok'], ATIVO: ['Ativo', 'ok'], SUSPENSA: ['Suspensa', 'erro'], BLOQUEADO: ['Bloqueado', 'erro'], INATIVA: ['Inativa', ''],
    PENDENTE: ['Pendente', 'alerta'], APROVADA: ['Aprovada', 'ok'], REPROVADA: ['Reprovada', 'erro'], REPROVADO: ['Reprovado', 'erro'],
    PENDENTE_ADMIN: ['Aguardando aprovação da empresa', 'alerta'], PENDENTE_PLATAFORMA: ['Aguardando liberação da plataforma', 'alerta'],
    AGUARDANDO_ATIVACAO: ['Aguardando ativação', 'azul'], ATIVADO: ['Ativado', 'ok'], REVOGADO: ['Revogado', ''], EXPIRADO: ['Expirado', ''],
    EM_DIA: ['Em dia', 'ok'], ATRASADA: ['Atrasada', 'erro'], CANCELADA: ['Cancelada', ''], CORTESIA: ['Cortesia', 'azul'], SEM_PLANO: ['Sem plano', ''],
  };
  const [t, c] = m[s] || [s, ''];
  return <span className={'selo ' + c}>{t}</span>;
}

/** Código da empresa mostrado às pessoas (o identificador TENANT-0001 é interno): TENANT-0001 → 1001. */
export const codigoEmpresa = (tid?: string | null, codigo?: string | null): string => { if (codigo) return String(codigo); const n = Number(String(tid || '').split('-')[1]); return Number.isFinite(n) && n > 0 ? String(1000 + n) : String(tid || ''); };

/** Botões "Imprimir" e "Salvar PDF" de um relatório. */
export function BotoesRelatorio({ gerar, desabilitado }: { gerar: (modo: 'imprimir' | 'baixar') => void; desabilitado?: boolean }) {
  return <div className="linha" style={{ gap: 6 }}>
    <button className="btn sec" disabled={desabilitado} onClick={() => gerar('imprimir')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6, verticalAlign: -3 }}><path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><path d="M6 14h12v8H6z" /></svg>Imprimir</button>
    <button className="btn sec" disabled={desabilitado} onClick={() => gerar('baixar')}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6, verticalAlign: -3 }}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>Salvar PDF</button>
  </div>;
}

/** Indicador (KPI) com ícone. */
export function Kpi({ rotulo, valor, det, icone, tom }: { rotulo: string; valor: ReactNode; det?: ReactNode; icone?: ReactNode; tom?: 'ok' | 'alerta' | 'erro' | 'neutro' }) {
  return <div className={'kp ' + (tom || '')}>{icone && <span className="ki">{icone}</span>}<div className="kt"><div className="kr" title={typeof rotulo === 'string' ? rotulo : undefined}>{rotulo}</div><div className="kv">{valor}</div>{det && <div className="kd">{det}</div>}</div></div>;
}
/** Abas com contador opcional. */
export function Abas<T extends string>({ valor, opcoes, aoMudar }: { valor: T; opcoes: { k: T; t: string; n?: number }[]; aoMudar: (k: T) => void }) {
  return <div className="abas" role="tablist">{opcoes.map((o) => <button key={o.k} role="tab" aria-selected={valor === o.k} className={valor === o.k ? 'on' : ''} onClick={() => aoMudar(o.k)}>{o.t}{o.n !== undefined && <i>{o.n}</i>}</button>)}</div>;
}
/** Estado vazio com ícone. */
export function Vazio({ icone, titulo, children }: { icone?: ReactNode; titulo: string; children?: ReactNode }) {
  return <div className="vazio2">{icone}<b>{titulo}</b>{children && <span className="peq">{children}</span>}</div>;
}
export const iniciais = (n?: string) => String(n || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '?';
export const Carregando = () => <div className="vazio2 mut" style={{ padding: 24 }}>Carregando…</div>;
