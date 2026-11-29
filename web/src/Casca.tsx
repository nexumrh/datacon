import { useOnline, useFila } from './contingencia';
import { ReactNode, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Menu, LogOut } from 'lucide-react';
import { useSessao } from './sessao';
import { Marca } from './ui';
import { AMBIENTE } from './fb';

export interface ItemMenu { para: string; rotulo: string; icone: ReactNode; grupo?: string }

export default function Casca({ itens, sub, rodape, children }: { itens: ItemMenu[]; sub: string; rodape?: ReactNode; children: ReactNode }) {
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
