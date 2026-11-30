/** Recebimentos: tudo o que entrou no caixa (crédito, débito, dinheiro, PIX e financeiras), com relatório para imprimir ou salvar em PDF. */
import { useEffect, useState } from 'react';
import { api } from '../fb';
import { useSessao } from '../sessao';
import { Topo, Aviso, fmtData, brl, useToast, BotoesRelatorio } from '../ui';
import { useLojas } from './paginas';
import { pdfRelatorio, entregarPdf } from '../documentos';

const FORMA: Record<string, string> = { DINHEIRO: 'Dinheiro', PIX: 'PIX', DEBITO: 'Cartão de débito', CREDITO: 'Cartão de crédito', FINANCIAMENTO: 'Financeira', ESTORNO_CARTAO: 'Estorno no cartão' };
const COR: Record<string, string> = { CREDITO: '#2563EB', DEBITO: '#0EA5E9', DINHEIRO: '#16A34A', PIX: '#0D9488', FINANCIAMENTO: '#9333EA' };
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const inicioMes = () => hoje().slice(0, 8) + '01';
const dataBR = (d: string) => d.split('-').reverse().join('/');
const formaTxt = (l: any) => `${FORMA[l.forma] || l.forma}${l.forma === 'FINANCIAMENTO' && l.financeira ? ` · ${l.financeira}` : ''}${l.parcelas > 1 ? ` · ${l.parcelas}x` : ''}`;

export function Recebimentos() {
  const s = useSessao(), toast = useToast(), lojas = useLojas() || [];
  const [f, setF] = useState({ de: inicioMes(), ate: hoje(), lojaId: '', forma: '', financeira: '' }), [r, setR] = useState<any>(null), [busca, setBusca] = useState('');
  useEffect(() => { setR(null); api('relatorioRecebimentos', { ...f, lojaId: f.lojaId || null }).then(setR).catch((e) => { toast(e.message, true); setR({ erro: e.message }); }); }, [f]);
  const atalho = (de: string, ate: string) => setF({ ...f, de, ate });
  const ontem = new Date(Date.now() - 3 * 3600e3 - 864e5).toISOString().slice(0, 10), mesPassado = (() => { const d = new Date(Date.now() - 3 * 3600e3); d.setUTCDate(0); return [d.toISOString().slice(0, 8) + '01', d.toISOString().slice(0, 10)]; })();
  const b = busca.trim().toLowerCase(), linhas = (r?.linhas || []).filter((l: any) => !b || `${l.protocolo} ${l.vendedor} ${l.operador} ${l.financeira || ''} ${l.cliente}`.toLowerCase().includes(b));
  const lojaTxt = f.lojaId ? lojas.find((l) => l.id === f.lojaId)?.nome || '' : s.escopo === 'todas' ? 'Todas as lojas' : 'Minhas lojas';
  const relatorio = (modo: 'imprimir' | 'baixar') => entregarPdf(pdfRelatorio({
    empresa: s.empresa!.nome, titulo: 'Relatório de recebimentos', deitado: true, emitidoPor: s.membro?.nome,
    sub: `${dataBR(f.de)} a ${dataBR(f.ate)} · ${lojaTxt}${f.forma ? ` · ${FORMA[f.forma]}` : ''}${f.financeira ? ` · ${f.financeira}` : ''}`,
    colunas: [{ t: 'Data', w: 15 }, { t: 'Protocolo', w: 14 }, { t: 'Loja', w: 17 }, { t: 'Forma de recebimento', w: 30 }, { t: 'Vendedor', w: 19 }, { t: 'Caixa', w: 17 }, { t: 'Valor', w: 14, dir: true }],
    linhas: linhas.map((l: any) => [fmtData(l.em), l.protocolo, l.loja, `${l.tipo === 'ESTORNO' ? 'Estorno · ' : ''}${formaTxt(l)}`, l.vendedor || '—', l.operador, brl(l.valor)]),
    resumo: [['Recebido', brl(r.recebido)], ['Estornos', brl(r.estornos)], ['Líquido', brl(r.liquido)], ['Lançamentos', String(r.total)],
      ...r.porForma.map((x: any) => [FORMA[x.nome] || x.nome, `${brl(x.valor)} (${x.qtd})`] as [string, string]), ...r.porFinanceira.map((x: any) => [`Financeira ${x.nome}`, `${brl(x.valor)} (${x.qtd})`] as [string, string])],
  }), `recebimentos-${f.de}-a-${f.ate}`, modo);
  const maxForma = Math.max(1, ...(r?.porForma || []).map((x: any) => Math.abs(x.valor)));
  return <div className="col">
    <Topo titulo="Recebimentos" sub="Tudo o que o caixa recebeu: cartão de crédito, cartão de débito, dinheiro, PIX e financeiras, com o nome de cada financeira." acoes={<BotoesRelatorio gerar={relatorio} desabilitado={!r || r.erro} />} />
    <div className="card col" style={{ gap: 10 }}>
      <div className="linha" style={{ flexWrap: 'wrap' }}>
        <label className="linha peq">De <input className="inp" type="date" style={{ width: 'auto' }} value={f.de} onChange={(e) => setF({ ...f, de: e.target.value })} /></label>
        <label className="linha peq">até <input className="inp" type="date" style={{ width: 'auto' }} value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} /></label>
        <select className="inp" style={{ width: 'auto' }} value={f.lojaId} onChange={(e) => setF({ ...f, lojaId: e.target.value })}><option value="">{s.escopo === 'todas' ? 'Todas as lojas' : 'Minhas lojas'}</option>{lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select>
        <select className="inp" style={{ width: 'auto' }} value={f.forma} onChange={(e) => setF({ ...f, forma: e.target.value, financeira: e.target.value === 'FINANCIAMENTO' ? f.financeira : '' })}><option value="">Todas as formas</option>{['CREDITO', 'DEBITO', 'DINHEIRO', 'PIX', 'FINANCIAMENTO'].map((k) => <option key={k} value={k}>{FORMA[k]}</option>)}</select>
        {(f.forma === 'FINANCIAMENTO' || f.financeira) && <select className="inp" style={{ width: 'auto' }} value={f.financeira} onChange={(e) => setF({ ...f, financeira: e.target.value })}><option value="">Todas as financeiras</option>{[...new Set([...(r?.financeiras || []), f.financeira].filter(Boolean))].map((x: any) => <option key={x}>{x}</option>)}</select>}
      </div>
      <div className="linha" style={{ gap: 6, flexWrap: 'wrap' }}>
        {[['Hoje', hoje(), hoje()], ['Ontem', ontem, ontem], ['Este mês', inicioMes(), hoje()], ['Mês passado', mesPassado[0], mesPassado[1]]].map(([t, de, ate]) => <button key={t} className={'btn sm ' + (f.de === de && f.ate === ate ? '' : 'sec')} onClick={() => atalho(de, ate)}>{t}</button>)}
      </div>
    </div>
    {!r ? <p className="mut">Carregando…</p> : r.erro ? <Aviso tipo="erro">{r.erro}</Aviso> : <>
      <div className="grade g4">
        <div className="card col" style={{ gap: 2 }}><span className="peq mut">Recebido</span><b style={{ fontSize: 22 }}>{brl(r.recebido)}</b></div>
        <div className="card col" style={{ gap: 2 }}><span className="peq mut">Estornos</span><b style={{ fontSize: 22, color: r.estornos ? 'var(--erro)' : undefined }}>{brl(r.estornos)}</b></div>
        <div className="card col" style={{ gap: 2 }}><span className="peq mut">Líquido</span><b style={{ fontSize: 22 }}>{brl(r.liquido)}</b></div>
        <div className="card col" style={{ gap: 2 }}><span className="peq mut">Lançamentos</span><b style={{ fontSize: 22 }}>{r.total}</b></div>
      </div>
      <div className="grade g2" style={{ alignItems: 'start' }}>
        <div className="card col"><b>Por forma de recebimento</b>
          {!r.porForma.length ? <span className="mut peq">Nada no período.</span> : r.porForma.map((x: any) => <div key={x.nome} className="col" style={{ gap: 3, cursor: 'pointer' }} onClick={() => setF({ ...f, forma: f.forma === x.nome ? '' : x.nome })}>
            <div className="linha entre peq"><span>{FORMA[x.nome] || x.nome} <span className="mut">· {x.qtd}</span></span><b>{brl(x.valor)}</b></div>
            <div style={{ height: 8, borderRadius: 4, background: 'var(--linha2)' }}><div style={{ height: 8, borderRadius: 4, width: `${(Math.abs(x.valor) / maxForma) * 100}%`, background: COR[x.nome] || '#64748B' }} /></div></div>)}</div>
        <div className="card col"><b>Financeiras</b>
          {!r.porFinanceira.length ? <span className="mut peq">Nenhum recebimento por financeira no período.</span> : <table className="tab"><thead><tr><th>Financeira</th><th style={{ textAlign: 'right' }}>Vendas</th><th style={{ textAlign: 'right' }}>Valor</th></tr></thead><tbody>
            {r.porFinanceira.map((x: any) => <tr key={x.nome} className="clic" onClick={() => setF({ ...f, forma: 'FINANCIAMENTO', financeira: x.nome })}><td><b>{x.nome}</b></td><td style={{ textAlign: 'right' }}>{x.qtd}</td><td style={{ textAlign: 'right' }}>{brl(x.valor)}</td></tr>)}</tbody></table>}
          {r.porLoja.length > 1 && <><b style={{ marginTop: 8 }}>Por loja</b>{r.porLoja.map((x: any) => <div key={x.nome} className="linha entre peq"><span>{x.nome}</span><b>{brl(x.valor)}</b></div>)}</>}</div>
      </div>
      <div className="card col">
        <div className="linha entre"><b>Lançamentos</b><input className="inp" style={{ maxWidth: 320 }} placeholder="Protocolo, vendedor, caixa ou financeira" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
        <div className="rolagem"><table className="tab"><thead><tr><th>Data</th><th>Protocolo</th><th>Loja</th><th>Forma</th><th>Vendedor</th><th>Caixa</th><th style={{ textAlign: 'right' }}>Valor</th></tr></thead><tbody>
          {!linhas.length ? <tr><td colSpan={7} className="mut">Nenhum recebimento.</td></tr> : linhas.slice(0, 500).map((l: any) => <tr key={l.id}>
            <td className="peq">{fmtData(l.em)}</td><td className="mono">{l.protocolo}</td><td>{l.loja}</td>
            <td><span className="selo" style={{ background: (COR[l.forma] || '#64748B') + '1A', color: COR[l.forma] || '#475569' }}>{l.tipo === 'ESTORNO' ? 'Estorno · ' : ''}{FORMA[l.forma] || l.forma}</span>{l.forma === 'FINANCIAMENTO' && <div className="peq"><b>{l.financeira || 'Financeira não informada'}</b></div>}{l.parcelas > 1 && <div className="peq mut">{l.parcelas}x de {brl(l.valor / l.parcelas)}</div>}</td>
            <td>{l.vendedor || '—'}</td><td>{l.operador}</td><td style={{ textAlign: 'right', color: l.valor < 0 ? 'var(--erro)' : undefined }}><b>{brl(l.valor)}</b></td></tr>)}
        </tbody></table></div>
        {linhas.length > 500 && <p className="peq mut">Mostrando 500 de {linhas.length} na tela. O relatório em PDF traz todos.</p>}
      </div>
    </>}
  </div>;
}
