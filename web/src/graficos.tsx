import { useState } from 'react';

/**
 * Gráfico de colunas de uma série (paleta de referência: série 1 #257de0). Colunas com até 24px, ponta arredondada
 * de 4px presa à linha de base, grade discreta, dica ao passar o mouse e alternância para tabela (acessibilidade).
 */
export function Colunas({ dados, formato, titulo, rotuloX = (k) => k }: { dados: { chave: string; valor: number }[]; formato: (v: number) => string; titulo: string; rotuloX?: (k: string) => string }) {
  const [tabela, setTabela] = useState(false); const [foco, setFoco] = useState<number | null>(null);
  const max = Math.max(1, ...dados.map((d) => d.valor)), H = 180, passo = dados.length > 40 ? 10 : dados.length > 20 ? 18 : 36, W = Math.max(320, dados.length * passo + 56);
  const larg = Math.min(24, Math.max(4, passo - 6)), escala = (v: number) => (Math.max(0, v) / max) * (H - 24);
  const marcas = [0, 0.5, 1].map((f) => f * max);
  const rotulosCada = Math.ceil(dados.length / 12);
  return <div className="card col" style={{ ['--serie' as any]: '#257de0' }}>
    <div className="linha entre"><h3>{titulo}</h3><button className="btn sec sm" onClick={() => setTabela(!tabela)}>{tabela ? 'Ver gráfico' : 'Ver tabela'}</button></div>
    {!dados.length ? <div className="vazio">Sem dados no período.</div> : tabela ? <table className="tab"><tbody>{dados.map((d) => <tr key={d.chave}><td>{rotuloX(d.chave)}</td><td style={{ textAlign: 'right' }}>{formato(d.valor)}</td></tr>)}</tbody></table> :
      <div className="rolagem" style={{ position: 'relative' }}>
        <svg width={W} height={H + 28} role="img" aria-label={titulo} style={{ display: 'block' }}>
          {marcas.map((m) => <g key={m}><line x1={48} x2={W} y1={H - escala(m)} y2={H - escala(m)} stroke="#E3E8F0" strokeWidth={1} /><text x={44} y={H - escala(m) + 4} textAnchor="end" fontSize={10} fill="#5B6577">{formato(m).replace(/,\d\d$/, '')}</text></g>)}
          {dados.map((d, i) => { const h = escala(d.valor), x = 52 + i * passo + (passo - larg) / 2, y = H - h, r = Math.min(4, h / 2, larg / 2);
            return <g key={d.chave} onMouseEnter={() => setFoco(i)} onMouseLeave={() => setFoco(null)}>
              <rect x={52 + i * passo} y={0} width={passo} height={H} fill="transparent" />
              {h > 0 && <path d={`M${x},${H} V${y + r} Q${x},${y} ${x + r},${y} H${x + larg - r} Q${x + larg},${y} ${x + larg},${y + r} V${H} Z`} fill="var(--serie)" opacity={foco === null || foco === i ? 1 : 0.55} />}
              {i % rotulosCada === 0 && <text x={52 + i * passo + passo / 2} y={H + 16} textAnchor="middle" fontSize={10} fill="#5B6577">{rotuloX(d.chave)}</text>}
            </g>; })}
          <line x1={48} x2={W} y1={H} y2={H} stroke="#CBD5E1" strokeWidth={1} />
        </svg>
        {foco !== null && <div style={{ position: 'absolute', left: Math.min(W - 160, 52 + foco * passo), top: 0, background: '#0B1F3A', color: '#fff', borderRadius: 8, padding: '6px 10px', fontSize: 12, pointerEvents: 'none', whiteSpace: 'nowrap' }}>{rotuloX(dados[foco].chave)}: <b>{formato(dados[foco].valor)}</b></div>}
      </div>}
  </div>;
}

/** Barras horizontais para rankings (uma série, valor escrito ao lado em texto, não na cor da barra). */
export function Ranking({ itens, formato, titulo, extra }: { itens: { nome: string; total: number }[]; formato: (v: number) => string; titulo: string; extra?: (i: any) => string }) {
  const max = Math.max(1, ...itens.map((i) => i.total));
  return <div className="card col"><h3>{titulo}</h3>{!itens.length ? <div className="vazio">Sem dados.</div> : itens.slice(0, 12).map((i) => <div key={i.nome} title={`${i.nome}: ${formato(i.total)}`}>
    <div className="linha entre peq"><span>{i.nome}</span><span><b>{formato(i.total)}</b>{extra && <span className="mut"> · {extra(i)}</span>}</span></div>
    <div style={{ height: 8, background: '#EEF1F6', borderRadius: 4 }}><div style={{ width: `${(Math.max(0, i.total) / max) * 100}%`, height: 8, background: '#257de0', borderRadius: 4 }} /></div></div>)}</div>;
}
