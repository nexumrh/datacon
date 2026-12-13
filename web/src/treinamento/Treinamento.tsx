/**
 * Treinamento obrigatório do DATACON dentro de cada portal (13/12).
 * Vendedor: vendedor e caixa. Gerente: gerente, caixa e vendedor. Administrador: administrador, gerente, vendedor e caixa.
 * Enquanto não conclui, o portal mostra só o treinamento, o SOLUTION e a conta, e o servidor recusa qualquer venda.
 */
import { useCallback, useEffect, useState } from 'react';
import { GraduationCap, PlayCircle, CheckCircle2, Clock, Lock, Users, Volume2 } from 'lucide-react';
import { api } from '../fb';
import { useSessao } from '../sessao';
import { Topo, Aviso, Carregando, useToast, fmtData } from '../ui';
import { abrirPlayer, escolherVoz, vozEhFeminina, ModuloPub } from './player';

export const URL_TREINAMENTO = String(import.meta.env.VITE_TREINO_URL || 'https://nexumrh.github.io/TREINAMENTO-DATACON/').replace(/\/?$/, '/');

export interface StatusTreino {
  papel: string; exigido: boolean; vendasLiberadas: boolean; empresaLiberada: boolean; liberadoAte: number | null;
  modulos: { id: string; titulo: string; descricao: string; passos: number; vistos: number; concluido: boolean; nota: number | null; em: number | null }[];
}

/** Situação do treinamento de quem está logado. Se o servidor não responder, não trava a tela (a venda continua travada no servidor). */
export function useTreino() {
  const s = useSessao();
  const [status, setStatus] = useState<StatusTreino | null>(null);
  const recarregar = useCallback(async () => {
    try { setStatus(await api<StatusTreino>('treinamentoStatus')); } catch { /* sem servidor: segue sem trava na tela */ }
  }, []);
  useEffect(() => { if (s.membro?.status === 'ATIVO') void recarregar(); }, [s.tid, s.membro?.papel, s.membro?.status, recarregar]);
  const travado = !!status && status.exigido && !status.vendasLiberadas;
  return { status, travado, recarregar };
}

function Voz() {
  const [v, setV] = useState<string | null>(null);
  useEffect(() => { void escolherVoz().then((x) => setV(x ? (vozEhFeminina(x) ? 'ok' : 'masc') : 'nenhuma')); }, []);
  if (!v || v === 'ok') return null;
  return <Aviso tipo="alerta">{v === 'nenhuma' ? 'Este aparelho não tem voz em português. O texto de cada tela aparece escrito; para ouvir, abra no Edge ou no Chrome.' : 'Este aparelho não tem voz feminina em português. No Edge (voz Francisca) ou no Chrome (voz do Google) a explicação sai com voz de mulher.'}</Aviso>;
}

export function PaginaTreinamento({ status, recarregar }: { status: StatusTreino | null; recarregar: () => Promise<void> }) {
  const s = useSessao(), toast = useToast();
  const [abrindo, setAbrindo] = useState<string | null>(null);
  useEffect(() => { if (!status) void recarregar(); }, [status, recarregar]);
  if (!status) return <Carregando />;
  const mods = status.modulos, feitos = mods.filter((m) => m.concluido).length;

  async function iniciar(id: string) {
    setAbrindo(id);
    try {
      const r = await api<{ modulo: ModuloPub; vistos: Record<string, number> }>('treinamentoConteudo', { modulo: id });
      const prox = mods.slice(mods.findIndex((m) => m.id === id) + 1).find((m) => !m.concluido);
      abrirPlayer({
        modulo: r.modulo, baseVitrine: URL_TREINAMENTO, vistos: r.vistos,
        rotuloFim: prox ? `Começar: ${prox.titulo}` : 'Concluir',
        marcarPasso: (passo) => api('treinamentoPasso', { modulo: id, passo }),
        concluir: (respostas) => api('treinamentoConcluir', { modulo: id, respostas }),
        aoFechar: (res) => { void recarregar(); if (res?.aprovado && prox) setTimeout(() => void iniciar(prox.id), 300); },
      });
    } catch (e: any) { toast(e.message, true); }
    finally { setAbrindo(null); }
  }

  return <div className="col" style={{ maxWidth: 900 }}>
    <Topo titulo="Treinamento do DATACON" sub="Cada tela do sistema explicada com imagem, seta e voz. Ao final de cada módulo tem uma prova curta." />
    {status.exigido && !status.vendasLiberadas && <Aviso tipo="alerta"><b>Treinamento obrigatório.</b> Conclua todos os módulos abaixo para liberar o sistema e as vendas. Você pode parar e continuar depois: o sistema guarda onde você parou.</Aviso>}
    {status.vendasLiberadas && mods.length > 0 && feitos === mods.length && <Aviso tipo="ok">Treinamento concluído. Você pode rever qualquer módulo quando quiser.</Aviso>}
    {status.empresaLiberada && feitos < mods.length && <Aviso tipo="info">A plataforma liberou as vendas da sua empresa sem o treinamento até {fmtData(status.liberadoAte)}. Aproveite para concluir os módulos.</Aviso>}
    <Voz />
    {!mods.length && <Aviso tipo="info">Seu perfil não tem treinamento obrigatório.</Aviso>}
    <div className="col">
      {mods.map((m, k) => {
        const anterior = k > 0 && !mods[k - 1].concluido && !m.concluido && m.vistos === 0;
        const pct = m.concluido ? 100 : Math.round((Math.min(m.vistos, m.passos) / Math.max(1, m.passos)) * 90);
        return <div key={m.id} className="card linha" style={{ alignItems: 'center', gap: 14 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, display: 'grid', placeItems: 'center', background: m.concluido ? '#DCFCE7' : '#DBEAFE', color: m.concluido ? '#15803D' : '#1D4ED8', flex: 'none' }}>
            {m.concluido ? <CheckCircle2 size={22} /> : anterior ? <Lock size={20} /> : <GraduationCap size={22} />}
          </div>
          <div className="col" style={{ gap: 4, flex: 1, minWidth: 0 }}>
            <b>{k + 1}. {m.titulo}</b>
            <span className="mut" style={{ fontSize: 13 }}>{m.descricao}</span>
            <div style={{ height: 6, background: '#E2E8F0', borderRadius: 6, overflow: 'hidden' }}><div style={{ width: pct + '%', height: '100%', background: m.concluido ? '#16A34A' : '#2563EB' }} /></div>
            <span className="mut" style={{ fontSize: 12 }}>{m.concluido ? `Aprovado com nota ${m.nota} em ${fmtData(m.em)}` : m.vistos ? `${Math.min(m.vistos, m.passos)} de ${m.passos} telas vistas` : `${m.passos} telas, com prova no final`}</span>
          </div>
          <button className={'btn' + (m.concluido ? ' sec' : '')} disabled={!!abrindo || anterior} onClick={() => void iniciar(m.id)} title={anterior ? 'Conclua o módulo anterior primeiro' : undefined}>
            {abrindo === m.id ? <Clock size={16} /> : <PlayCircle size={16} />} {m.concluido ? 'Rever' : m.vistos ? 'Continuar' : 'Começar'}
          </button>
        </div>;
      })}
    </div>
    <p className="mut" style={{ fontSize: 13 }}><Volume2 size={14} style={{ verticalAlign: -2 }} /> As telas do treinamento são do próprio DATACON com dados de exemplo: nada do que aparece nelas é da sua empresa.</p>
    {(s.membro?.papel === 'ADMIN' || s.membro?.papel === 'GERENTE') && <EquipeTreino />}
  </div>;
}

/** Quem da equipe já concluiu (administrador vê a empresa, gerente vê as lojas dele). */
function EquipeTreino() {
  const [l, setL] = useState<any[] | null>(null), [erro, setErro] = useState('');
  useEffect(() => { api<any[]>('treinamentoEquipe').then(setL).catch((e) => setErro(e.message)); }, []);
  const comCurso = (l || []).filter((x) => x.exigido);
  return <div className="card col">
    <b><Users size={16} style={{ verticalAlign: -3 }} /> Treinamento da equipe</b>
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    {!l && !erro && <Carregando />}
    {l && !comCurso.length && <span className="mut">Ninguém da equipe tem treinamento obrigatório.</span>}
    {comCurso.length > 0 && <div style={{ overflowX: 'auto' }}><table className="tab"><thead><tr><th>Pessoa</th><th>Perfil</th><th>Situação</th></tr></thead><tbody>
      {comCurso.map((x) => <tr key={x.uid}><td>{x.nome}</td><td>{PAPEL[x.papel] || x.papel}</td><td>{x.concluido ? <span style={{ color: '#15803D' }}>Concluído {x.concluidoEm ? 'em ' + fmtData(x.concluidoEm) : ''}</span> : <span style={{ color: '#B45309' }}>Falta: {x.faltam.join(', ')}</span>}</td></tr>)}
    </tbody></table></div>}
  </div>;
}
const PAPEL: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor', CAIXA: 'Caixa' };
