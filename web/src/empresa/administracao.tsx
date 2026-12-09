import { useEffect, useRef, useState } from 'react';
import { Building, Radio, TrendingUp, Wallet, Receipt, Smartphone } from 'lucide-react';
import { api } from '../fb';
import { Topo, Aviso, BotaoAcao, brl, Kpi, Abas, Carregando } from '../ui';
import { useLojas } from './paginas';
import { Colunas, Ranking } from '../graficos';

const iso = (ms: number) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);
const pct = (v: number | null) => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : ''}${String(v).replace('.', ',')}%`);
const mesNome = (k: string) => { const [y, m] = k.split('-'); return `${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+m - 1]}/${y.slice(2)}`; };
const PRESETS: [string, () => [number, number]][] = [
  ['Últimos 30 dias', () => [Date.now() - 30 * 864e5, Date.now()]],
  ['Este mês', () => { const d = new Date(Date.now() - 3 * 3600e3); return [Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 3), Date.now()]; }],
  ['Mês passado', () => { const d = new Date(Date.now() - 3 * 3600e3); return [Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1, 3), Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 3) - 1]; }],
  ['Este ano', () => { const d = new Date(Date.now() - 3 * 3600e3); return [Date.UTC(d.getUTCFullYear(), 0, 1, 3), Date.now()]; }],
];

/** DATACON ADMINISTRAÇÃO EMPRESARIAL: exclusivo do administrador da empresa. */
export function Administracao() {
  const lojas = useLojas() || []; const [p, setP] = useState({ de: iso(Date.now() - 30 * 864e5), ate: iso(Date.now()), lojaId: '' }); const [r, setR] = useState<any>(null); const [aba, setAba] = useState('geral'); const [grao, setGrao] = useState('dia');
  const gerar = async (de = p.de, ate = p.ate) => setR(await api('painelEmpresarial', { de: new Date(de + 'T00:00:00-03:00').getTime(), ate: new Date(ate + 'T23:59:59-03:00').getTime(), lojaId: p.lojaId || null }));
  const R = r?.resultado;
  // tempo real: carrega ao abrir e atualiza sozinho a cada 60 segundos enquanto a tela estiver aberta
  const [em, setEm] = useState(0), pRef = useRef(p); pRef.current = p;
  const atualizar = async () => { const q = pRef.current; await gerar(q.de, q.ate); setEm(Date.now()); };
  useEffect(() => { atualizar().catch(() => null); const t = setInterval(() => { if (!document.hidden) atualizar().catch(() => null); }, 60e3); return () => clearInterval(t); }, []);
  useEffect(() => { if (em) atualizar().catch(() => null); }, [p.de, p.ate, p.lojaId]);
  return <div className="col">
    <Topo titulo="Administração empresarial" sub="Faturamento, custos e lucro, despesas, desempenho e crescimento, consolidado ou por loja." acoes={em ? <span className="selo ok" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Radio size={14} />Ao vivo · {new Date(em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span> : null} />
    <div className="card linha">
      {PRESETS.map(([t, f]) => <button key={t} className="btn sec sm" onClick={() => { const [a, b] = f(); setP({ ...p, de: iso(a), ate: iso(b) }); }}>{t}</button>)}
      <input className="inp" type="date" style={{ width: 'auto' }} value={p.de} onChange={(e) => setP({ ...p, de: e.target.value })} /><input className="inp" type="date" style={{ width: 'auto' }} value={p.ate} onChange={(e) => setP({ ...p, ate: e.target.value })} />
      <select className="inp" style={{ width: 'auto' }} value={p.lojaId} onChange={(e) => setP({ ...p, lojaId: e.target.value })}><option value="">Todas as lojas (consolidado)</option>{lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select>
      <BotaoAcao classe="btn sec" acao={atualizar}>Atualizar agora</BotaoAcao>
    </div>
    {!r ? <Carregando /> : <>
      <Abas valor={aba as any} aoMudar={(k: string) => setAba(k)} opcoes={[['geral', 'Visão geral'], ['faturamento', 'Faturamento'], ['resultado', 'Custos e lucro'], ['despesas', 'Despesas'], ['desempenho', 'Desempenho'], ['crescimento', 'Crescimento']].map(([k, t]) => ({ k, t })) as any} />
      {r.indicadores.itensSemCusto > 0 && <Aviso tipo="alerta">{r.indicadores.itensSemCusto} item(ns) vendido(s) sem custo cadastrado: o custo e o lucro estão subestimados para eles.</Aviso>}
      {aba === 'geral' && <><div className="kpis">
        <Kpi rotulo="Faturamento líquido" valor={brl(R.faturamentoLiquido)} det={`${pct(r.comparativo.faturamento)} vs. período anterior`} icone={<TrendingUp />} tom={(r.comparativo.faturamento ?? 0) < 0 ? 'alerta' : 'ok'} />
        <Kpi rotulo="Lucro estimado" valor={brl(R.lucroEstimado)} det={`${String(R.lucroPct).replace('.', ',')}% · ${pct(r.comparativo.lucro)}`} icone={<Wallet />} tom={R.lucroEstimado < 0 ? 'erro' : 'ok'} />
        <Kpi rotulo="Vendas" valor={r.indicadores.vendas} det={`ticket médio ${brl(r.indicadores.ticketMedio)}`} icone={<Receipt />} />
        <Kpi rotulo="Aparelhos vendidos" valor={r.indicadores.aparelhos} det={`${r.indicadores.acessorios} acessório(s)`} icone={<Smartphone />} /></div>
        <div className="grade g4"><div className="card kpi"><b>{brl(R.margemBruta)}</b><span>Margem bruta ({String(R.margemPct).replace('.', ',')}%)</span></div><div className="card kpi"><b>{String(r.indicadores.acessoriosPorVenda).replace('.', ',')}</b><span>Acessórios por venda ({r.indicadores.acessorios} no total)</span></div>
        <div className="card kpi"><b>{r.indicadores.conversaoPct === null ? '—' : `${String(r.indicadores.conversaoPct).replace('.', ',')}%`}</b><span>Conversão de orçamentos e vendas iniciadas</span></div>
        <div className="card kpi"><b>{String(r.indicadores.descontoMedioPct).replace('.', ',')}%</b><span>Desconto médio</span></div></div>
        <Colunas titulo="Faturamento por dia" dados={r.faturamento.dia.map((x: any) => ({ chave: x.chave, valor: x.total }))} formato={brl} rotuloX={(k) => k.slice(8, 10) + '/' + k.slice(5, 7)} /></>}
      {aba === 'faturamento' && <><div className="abas" style={{ maxWidth: 420 }}>{[['dia', 'Diário'], ['semana', 'Semanal'], ['mes', 'Mensal'], ['ano', 'Anual']].map(([k, t]) => <button key={k} className={grao === k ? 'on' : ''} onClick={() => setGrao(k)}>{t}</button>)}</div>
        <Colunas titulo={`Faturamento ${({ dia: 'diário', semana: 'semanal', mes: 'mensal', ano: 'anual' } as any)[grao]}`} dados={r.faturamento[grao].map((x: any) => ({ chave: x.chave, valor: x.total }))} formato={brl} rotuloX={(k) => (grao === 'mes' ? mesNome(k) : grao === 'ano' ? k : k.slice(8, 10) + '/' + k.slice(5, 7))} />
        <Ranking titulo="Faturamento por loja" itens={r.faturamentoPorLoja} formato={brl} extra={(i) => `${i.vendas} venda(s)`} /></>}
      {aba === 'resultado' && <div className="card"><table className="tab"><tbody>
        {[['Faturamento bruto', R.faturamentoBruto], ['(−) Devoluções', -R.devolucoes], ['= Faturamento líquido', R.faturamentoLiquido], ['(−) Custo das mercadorias vendidas', -R.cmv], ['= Margem bruta', R.margemBruta], ['(−) Despesas pagas no período', -R.despesas], ['(−) Taxas de cartão e financiamento', -R.taxasCartao], ['= Lucro estimado', R.lucroEstimado]].map(([t, v]) => <tr key={t as string}><td style={{ fontWeight: String(t).startsWith('=') ? 700 : 400 }}>{t}</td><td style={{ textAlign: 'right', fontWeight: String(t).startsWith('=') ? 700 : 400 }}>{brl(v as number)}</td><td className="peq mut" style={{ textAlign: 'right' }}>período anterior {brl((({ 'Faturamento bruto': r.anterior.faturamentoBruto, '(−) Devoluções': -r.anterior.devolucoes, '= Faturamento líquido': r.anterior.faturamentoLiquido, '(−) Custo das mercadorias vendidas': -r.anterior.cmv, '= Margem bruta': r.anterior.margemBruta, '(−) Despesas pagas no período': -r.anterior.despesas, '(−) Taxas de cartão e financiamento': -r.anterior.taxasCartao, '= Lucro estimado': r.anterior.lucroEstimado } as any)[t as string]))}</td></tr>)}
      </tbody></table><p className="peq mut">Estimativa gerencial: custo das mercadorias pelo custo cadastrado de cada item vendido; despesas pelo pagamento (regime de caixa), sem as compras de mercadoria (que entram no custo quando vendidas). Não substitui a contabilidade.</p></div>}
      {aba === 'despesas' && <><div className="grade g3"><div className="card kpi"><b>{brl(r.despesas.total)}</b><span>Despesas pagas</span></div><div className="card kpi"><b>{brl(r.despesas.fixas)}</b><span>Fixas</span></div><div className="card kpi"><b>{brl(r.despesas.variaveis)}</b><span>Variáveis</span></div></div>
        <Ranking titulo="Despesas por categoria (por loja ou gerais)" itens={r.despesas.detalhe.map((x: any) => ({ nome: x.chave, total: x.total }))} formato={brl} /></>}
      {aba === 'desempenho' && <div className="grade g2">
        <Ranking titulo="Lojas" itens={r.desempenho.lojas} formato={brl} extra={(i) => `${i.qtd} aparelho(s) · ticket ${brl(i.ticketMedio)}`} />
        <Ranking titulo="Gerentes" itens={r.desempenho.gerentes} formato={brl} extra={(i) => `${i.vendas} venda(s)`} />
        <Ranking titulo="Vendedores" itens={r.desempenho.vendedores} formato={brl} extra={(i) => `${i.vendas} venda(s) · ${i.qtd} aparelho(s)`} />
        <Ranking titulo="Produtos" itens={r.desempenho.produtos} formato={brl} extra={(i) => `${i.qtd} un.`} />
        <div className="card col"><h3>Por que não fechou</h3>{!r.desempenho.perdas.length ? <div className="vazio">Nenhuma venda perdida no período.</div> : r.desempenho.perdas.map((x: any) => <div key={x.motivo} className="linha entre"><span>{x.motivo}</span><b>{x.quantidade}</b></div>)}</div>
        </div>}
      {aba === 'crescimento' && <><Colunas titulo="Evolução mensal do faturamento (12 meses)" dados={r.crescimento.evolucao.map((x: any) => ({ chave: x.mes, valor: x.faturamento }))} formato={brl} rotuloX={mesNome} />
        <div className="grade g3"><div className="card kpi"><b>{pct(r.crescimento.mesAtualVsAnterior)}</b><span>Mês atual (até hoje) vs. mês anterior</span></div>
          <div className="card kpi">{r.crescimento.previsaoProximoMes ? <><b>{brl(r.crescimento.previsaoProximoMes.proximo)}</b><span>Previsão para o mês atual pela tendência (faixa {brl(r.crescimento.previsaoProximoMes.faixa[0])} a {brl(r.crescimento.previsaoProximoMes.faixa[1])})</span></> : <><b>—</b><span>Previsão precisa de ao menos 3 meses com vendas</span></>}</div>
          <div className="card kpi"><b>{brl(r.crescimento.previsaoProximoMes?.tendenciaPorPeriodo ?? 0)}</b><span>Tendência por mês</span></div></div>
        <p className="peq mut">A previsão é uma projeção estatística simples (tendência linear dos meses fechados) e serve de referência, não de garantia.</p></>}
    </>}
  </div>;
}
