import { useOnline, useFila } from './contingencia';
import { ReactNode, useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Menu, LogOut } from 'lucide-react';
import { useSessao } from './sessao';
import { Marca } from './ui';
import { AMBIENTE, api } from './fb';
import { iniciais } from './ui';
import { PORTAL } from './portal';

export interface ItemMenu { para: string; rotulo: string; icone: ReactNode; grupo?: string }

export default function Casca({ itens, sub, rodape, topo, children }: { itens: ItemMenu[]; sub: string; rodape?: ReactNode; topo?: ReactNode; children: ReactNode }) {
  const s = useSessao(), [aberta, setAberta] = useState(false), loc = useLocation();
  let grupo = '';
  return <>
    <FaixaContingencia />
    {AMBIENTE === 'homologacao' && <div className="faixa-amb">Ambiente de testes (homologação). Os dados daqui não valem para a produção.</div>}
    <div className="casca">
      <aside className={'lateral' + (aberta ? ' aberta' : '')} onClick={() => setAberta(false)}>
        <Marca sub={sub} />
        {itens.map((i) => {
          const g = i.grupo && i.grupo !== grupo ? (grupo = i.grupo) : null;
          return <div key={i.para}>{g && <div className="grupo">{g}</div>}
            <NavLink to={i.para} end={i.para.split('/').length <= 2} className={({ isActive }) => 'item' + (isActive ? ' ativo' : '')}>{i.icone}<span>{i.rotulo}</span></NavLink></div>;
        })}
        <div className="rodape">
          <div style={{ color: '#fff', fontWeight: 600 }}>{s.membro?.nome || s.user?.displayName || s.user?.email}</div>
          {rodape}
          <a className="item" href="#" onClick={(e) => { e.preventDefault(); s.sair(); }} style={{ paddingLeft: 0 }}><LogOut size={16} /> Sair</a>
        </div>
      </aside>
      <main className="conteudo" key={loc.pathname}>
        <button className="btn sec sm menu-movel" style={{ marginBottom: 12 }} onClick={() => setAberta(true)}><Menu size={16} /> Menu</button>
        <FaixaUsuario extra={topo} />
        {children}
      </main>
    </div>
  </>;
}

function FaixaContingencia() {
  const on = useOnline(), s = useSessao(), fila = useFila(s.tid), pend = fila.filter((i) => i.status === 'PENDENTE' || i.status === 'ENVIANDO').length, conf = fila.filter((i) => i.status === 'CONFLITO').length;
  if (on && !pend && !conf) return null;
  return <div className="faixa-amb" style={{ background: on ? (conf ? '#b91c1c' : '#1d4ed8') : '#92400e' }} role="status">
    {!on ? 'Sem internet: modo contingência. Vendas (aguardando pagamento), contagens de inventário e chamados ficam guardados neste aparelho e são enviados quando a conexão voltar. Pagamentos só com internet.' : pend ? `Enviando ${pend} operação(ões) feitas sem internet…` : ''}
    {conf > 0 && <> {conf} operação(ões) recusada(s) pelo servidor. </>}{s.tid && (pend > 0 || conf > 0) && <NavLink to="/app/contingencia" style={{ color: '#fff', textDecoration: 'underline', marginLeft: 6 }}>Ver</NavLink>}
  </div>;
}

const PERFIL: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor', CAIXA: 'Caixa', FINANCEIRO: 'Financeiro', SUPORTE_INT: 'Suporte interno', OWNER: 'Admin Master', SUPORTE: 'SOLUTION' };
/** Matrícula, nome e perfil de quem está no sistema, no topo de todas as telas. */
function FaixaUsuario({ extra }: { extra?: ReactNode }) {
  const s = useSessao(), chave = `dc-mat-${s.user?.uid}-${s.plat ? 'plat' : s.tid}`;
  const [mat, setMat] = useState<string>(() => (s.plat ? '' : (s.membro as any)?.matricula) || sessionStorage.getItem(chave) || '');
  useEffect(() => {
    const m = s.plat ? '' : (s.membro as any)?.matricula; if (m) { setMat(m); return; }
    if (mat || !s.user || (!s.plat && !s.tid)) return;
    api<{ matricula: string }>('minhaMatricula', { tid: s.plat ? '' : s.tid }).then((r) => { setMat(r.matricula); try { sessionStorage.setItem(chave, r.matricula); } catch { /* sem armazenamento */ } }).catch(() => null);
  }, [s.membro, s.tid, s.plat, s.user]);
  if (!s.user) return null;
  const membro = s.plat && (PORTAL === 'master' || PORTAL === 'suporte') ? null : s.membro;
  const nome = membro?.nome || s.user.displayName || s.user.email || '', perfil = membro ? PERFIL[membro.papel] || membro.papel : s.plat ? PERFIL[s.plat] : '';
  return <div className="faixa-user">{extra}<div className="fu" title="Sua matrícula: use os números para entrar">
    <span className="av">{iniciais(nome)}</span>{mat && <span className="mt">MATRÍCULA {mat}</span>}<span className="nm">{nome}</span>{perfil && <span className="pf">· {perfil}{s.empresa?.nome && membro ? ` · ${s.empresa.nome}` : ''}</span>}
  </div></div>;
}
