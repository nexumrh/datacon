import { useMemo, useState } from 'react';
import { collection, query, orderBy, limit, where } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista } from '../dados';
import { Topo, Aviso, Modal, Campo, BotaoAcao, fmtData, brl, useToast } from '../ui';
import { useLojas } from './paginas';

const T = (tid: string, c: string) => collection(db, 'tenants', tid, c);
const Carregando = () => <p className="mut">Carregando…</p>;
const dia = (ms: number) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);
const hojeIso = () => dia(Date.now());

export function Financeiro() {
  const [aba, setAba] = useState('PAGAR');
  return <div className="col">
    <Topo titulo="Financeiro" sub="Contas a pagar e a receber, despesas fixas e variáveis, recebíveis de cartão, antecipações, fluxo de caixa e projeções." />
    <div className="abas" style={{ maxWidth: 640 }}>{[['PAGAR', 'Contas a pagar'], ['RECEBER', 'Contas a receber'], ['FLUXO', 'Fluxo de caixa']].map(([k, t]) => <button key={k} className={aba === k ? 'on' : ''} onClick={() => setAba(k)}>{t}</button>)}</div>
    {aba === 'FLUXO' ? <Fluxo /> : <Titulos key={aba} tipo={aba as 'PAGAR' | 'RECEBER'} />}
  </div>;
}

function Titulos({ tipo }: { tipo: 'PAGAR' | 'RECEBER' }) {
  const s = useSessao(), toast = useToast(), lojas = useLojas() || [];
  const [status, setStatus] = useState('ABERTO'); const [f, setF] = useState<any>(null); const [baixa, setBaixa] = useState<any>(null); const [sel, setSel] = useState<Set<string>>(new Set()); const [ant, setAnt] = useState<any>(null);
  const q = useMemo(() => query(T(s.tid!, 'titulos'), where('tipo', '==', tipo), where('status', '==', status), orderBy('vencimento', status === 'ABERTO' ? 'asc' : 'desc'), limit(500)), [s.tid, tipo, status]);
  const { itens, erro } = useLista(q, [q]);
  const nomeLoja = (id: string) => lojas.find((l) => l.id === id)?.nome || 'Geral';
  const total = (itens || []).reduce((a: number, t: any) => a + (t.valorPago ?? t.valor), 0), vencidos = (itens || []).filter((t: any) => t.status === 'ABERTO' && t.vencimento < Date.now() - 864e5);
  return <div className="col">
    <div className="linha entre"><div className="linha"><select className="inp" style={{ width: 'auto' }} value={status} onChange={(e) => { setStatus(e.target.value); setSel(new Set()); }}><option value="ABERTO">Em aberto</option><option value={tipo === 'PAGAR' ? 'PAGO' : 'RECEBIDO'}>{tipo === 'PAGAR' ? 'Pagos' : 'Recebidos'}</option><option value="CANCELADO">Cancelados</option></select>
      <span className="peq mut">{itens?.length || 0} título(s) · {brl(total)}{vencidos.length ? ` · ${vencidos.length} vencido(s)` : ''}</span></div>
      <div className="linha">{tipo === 'RECEBER' && sel.size > 0 && s.pode('financeiro.aprovar') && <button className="btn sec" onClick={() => setAnt({ valorRecebido: '', data: hojeIso(), instituicao: '' })}>Antecipar {sel.size}</button>}
        {s.pode('financeiro.cadastrar') && <button className="btn" onClick={() => setF({ tipo, descricao: '', categoria: '', natureza: 'VARIAVEL', lojaId: '', valor: '', vencimento: hojeIso(), parcelas: 1, repetirMeses: 1, documento: '' })}>{tipo === 'PAGAR' ? 'Nova conta a pagar' : 'Nova conta a receber'}</button>}</div></div>
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <div className="card rolagem">{!itens ? <Carregando /> : !itens.length ? <div className="vazio">Nada aqui.</div> : <table className="tab"><thead><tr>{tipo === 'RECEBER' && status === 'ABERTO' && <th></th>}<th>Vencimento</th><th>Descrição</th><th>Categoria</th><th>Loja</th><th>Valor</th><th></th></tr></thead><tbody>
      {itens.map((t: any) => { const venc = t.status === 'ABERTO' && t.vencimento < Date.now() - 864e5; return <tr key={t.id}>
        {tipo === 'RECEBER' && status === 'ABERTO' && <td>{['ADQUIRENTE', 'FINANCIAMENTO'].includes(t.origem) && <input type="checkbox" checked={sel.has(t.id)} onChange={(e) => { const n = new Set(sel); e.target.checked ? n.add(t.id) : n.delete(t.id); setSel(n); }} />}</td>}
        <td style={{ color: venc ? 'var(--erro)' : undefined }}>{dia(t.vencimento).split('-').reverse().join('/')}{venc && <div className="peq">vencido</div>}</td>
        <td><b>{t.descricao}</b>{t.parcela && <span className="peq mut"> ({t.parcela}/{t.parcelas})</span>}<div className="peq mut">{t.natureza === 'FIXA' ? 'Fixa' : 'Variável'}{t.origem && t.origem !== 'MANUAL' ? ` · gerado por ${t.origem === 'ADQUIRENTE' ? 'venda no cartão' : t.origem === 'FINANCIAMENTO' ? 'financiamento' : 'antecipação'}` : ''}{t.documento ? ` · doc. ${t.documento}` : ''}</div></td>
        <td>{t.categoria}</td><td className="peq">{nomeLoja(t.lojaId)}</td>
        <td><b>{brl(t.valorPago ?? t.valor)}</b>{t.taxa ? <div className="peq mut">bruto {brl(t.valorBruto)} · taxa {brl(t.taxa)}</div> : null}{t.antecipacao && <div className="peq mut">antecipado · custo {brl(t.antecipacao.custo)}</div>}</td>
        <td>{t.status === 'ABERTO' && <div className="linha fim">{s.pode('financeiro.alterar') && <button className="btn sm" onClick={() => setBaixa({ t, data: hojeIso(), valorPago: t.valor, juros: '', desconto: '', forma: 'PIX', conta: '' })}>{tipo === 'PAGAR' ? 'Pagar' : 'Receber'}</button>}
          {s.pode('financeiro.aprovar') && (!t.origem || t.origem === 'MANUAL') && <BotaoAcao classe="btn perigo sm" acao={async () => { const m = prompt('Motivo do cancelamento:'); if (m) await api('cancelarTitulo', { id: t.id, motivo: m }); }}>Cancelar</BotaoAcao>}</div>}
          {t.status !== 'ABERTO' && <span className="peq mut">{fmtData(t.pagoEm)} · {t.baixadoPor || ''}</span>}</td></tr>; })}
    </tbody></table>}</div>
    {f && <Modal titulo={tipo === 'PAGAR' ? 'Conta a pagar' : 'Conta a receber'} aoFechar={() => setF(null)} rodape={<BotaoAcao acao={async () => { const r = await api('salvarTitulo', { ...f, valor: Number(f.valor) }); toast(`${r.ids.length} título(s) lançado(s)`); setF(null); }}>Lançar</BotaoAcao>}>
      <div className="grade g2">
        <Campo rotulo="Descrição"><input className="inp" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Campo>
        <Campo rotulo="Categoria"><input className="inp" list="categorias" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })} /><datalist id="categorias">{['Aluguel', 'Energia', 'Água', 'Internet e telefone', 'Folha de pagamento', 'Impostos', 'Fornecedores', 'Marketing', 'Manutenção', 'Taxas financeiras', 'Serviços', 'Outros'].map((x) => <option key={x} value={x} />)}</datalist></Campo>
        <Campo rotulo="Valor (total)"><input className="inp" type="number" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></Campo>
        <Campo rotulo="Vencimento"><input className="inp" type="date" value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} /></Campo>
        <Campo rotulo="Despesa ou receita"><select className="inp" value={f.natureza} onChange={(e) => setF({ ...f, natureza: e.target.value })}><option value="VARIAVEL">Variável</option><option value="FIXA">Fixa (todo mês)</option></select></Campo>
        <Campo rotulo="Loja"><select className="inp" value={f.lojaId} onChange={(e) => setF({ ...f, lojaId: e.target.value })}><option value="">Geral (empresa)</option>{lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo>
        {f.natureza === 'FIXA' ? <Campo rotulo="Lançar para quantos meses"><input className="inp" type="number" min={1} max={24} value={f.repetirMeses} onChange={(e) => setF({ ...f, repetirMeses: e.target.value })} /></Campo>
          : <Campo rotulo="Parcelas (mensais)"><input className="inp" type="number" min={1} max={60} value={f.parcelas} onChange={(e) => setF({ ...f, parcelas: e.target.value })} /></Campo>}
        <Campo rotulo="Documento (nota, boleto)"><input className="inp" value={f.documento} onChange={(e) => setF({ ...f, documento: e.target.value })} /></Campo>
      </div></Modal>}
    {baixa && <Modal titulo={`${tipo === 'PAGAR' ? 'Pagar' : 'Receber'}: ${baixa.t.descricao}`} aoFechar={() => setBaixa(null)} rodape={<BotaoAcao acao={async () => { await api('baixarTitulo', { id: baixa.t.id, data: baixa.data, valorPago: Number(baixa.valorPago), juros: Number(baixa.juros) || 0, desconto: Number(baixa.desconto) || 0, forma: baixa.forma, conta: baixa.conta }); toast('Baixa registrada'); setBaixa(null); }}>Confirmar</BotaoAcao>}>
      <div className="grade g2"><Campo rotulo="Data"><input className="inp" type="date" value={baixa.data} onChange={(e) => setBaixa({ ...baixa, data: e.target.value })} /></Campo><Campo rotulo="Valor pago"><input className="inp" type="number" step="0.01" value={baixa.valorPago} onChange={(e) => setBaixa({ ...baixa, valorPago: e.target.value })} /></Campo>
        <Campo rotulo="Juros / multa"><input className="inp" type="number" step="0.01" value={baixa.juros} onChange={(e) => setBaixa({ ...baixa, juros: e.target.value })} /></Campo><Campo rotulo="Desconto"><input className="inp" type="number" step="0.01" value={baixa.desconto} onChange={(e) => setBaixa({ ...baixa, desconto: e.target.value })} /></Campo>
        <Campo rotulo="Forma"><select className="inp" value={baixa.forma} onChange={(e) => setBaixa({ ...baixa, forma: e.target.value })}>{['PIX', 'Boleto', 'Transferência', 'Dinheiro', 'Cartão', 'Débito automático', 'Repasse da adquirente'].map((x) => <option key={x}>{x}</option>)}</select></Campo><Campo rotulo="Conta bancária"><input className="inp" value={baixa.conta} onChange={(e) => setBaixa({ ...baixa, conta: e.target.value })} /></Campo></div></Modal>}
    {ant && <Modal titulo={`Antecipar ${sel.size} recebível(is)`} aoFechar={() => setAnt(null)} rodape={<BotaoAcao acao={async () => { const r = await api('registrarAntecipacao', { ids: [...sel], ...ant, valorRecebido: Number(ant.valorRecebido) }); toast(`Antecipado. Custo: ${brl(r.custo)}`); setAnt(null); setSel(new Set()); }}>Registrar antecipação</BotaoAcao>}>
      <p className="mut" style={{ marginTop: 0 }}>Total dos recebíveis: {brl((itens || []).filter((t: any) => sel.has(t.id)).reduce((a: number, t: any) => a + t.valor, 0))}. A diferença para o valor recebido é lançada como custo de antecipação.</p>
      <div className="grade g3"><Campo rotulo="Valor recebido"><input className="inp" type="number" step="0.01" value={ant.valorRecebido} onChange={(e) => setAnt({ ...ant, valorRecebido: e.target.value })} /></Campo><Campo rotulo="Data"><input className="inp" type="date" value={ant.data} onChange={(e) => setAnt({ ...ant, data: e.target.value })} /></Campo><Campo rotulo="Instituição"><input className="inp" value={ant.instituicao} onChange={(e) => setAnt({ ...ant, instituicao: e.target.value })} /></Campo></div></Modal>}
  </div>;
}

function Fluxo() {
  const lojas = useLojas() || []; const [p, setP] = useState({ de: dia(Date.now() - 30 * 864e5), ate: dia(Date.now() + 60 * 864e5), lojaId: '' }); const [r, setR] = useState<any>(null);
  return <div className="col">
    <div className="card linha"><input className="inp" type="date" style={{ width: 'auto' }} value={p.de} onChange={(e) => setP({ ...p, de: e.target.value })} /><input className="inp" type="date" style={{ width: 'auto' }} value={p.ate} onChange={(e) => setP({ ...p, ate: e.target.value })} />
      <select className="inp" style={{ width: 'auto' }} value={p.lojaId} onChange={(e) => setP({ ...p, lojaId: e.target.value })}><option value="">Empresa toda</option>{lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select>
      <BotaoAcao acao={async () => setR(await api('fluxoCaixa', p))}>Gerar</BotaoAcao></div>
    {r && <><div className="grade g4"><div className="card kpi"><b>{brl(r.projecao.d30)}</b><span>Saldo previsto em 30 dias</span></div><div className="card kpi"><b>{brl(r.projecao.d60)}</b><span>Em 60 dias</span></div><div className="card kpi"><b>{brl(r.projecao.d90)}</b><span>Em 90 dias</span></div><div className="card kpi"><b style={{ color: 'var(--erro)' }}>{brl(r.vencidos.pagar)}</b><span>Contas vencidas a pagar (a receber vencido: {brl(r.vencidos.receber)})</span></div></div>
      <div className="card rolagem">{!r.dias.length ? <div className="vazio">Sem movimento no período.</div> : <table className="tab"><thead><tr><th>Dia</th><th>Entradas</th><th>Saídas</th><th>Previsto entrar</th><th>Previsto sair</th><th>Saldo acumulado</th></tr></thead><tbody>{r.dias.map((d: any) => <tr key={d.dia}><td>{d.dia.split('-').reverse().join('/')}</td><td style={{ color: 'var(--ok)' }}>{d.entradas ? brl(d.entradas) : ''}</td><td style={{ color: 'var(--erro)' }}>{d.saidas ? brl(d.saidas) : ''}</td><td className="mut">{d.previstoEntradas ? brl(d.previstoEntradas) : ''}</td><td className="mut">{d.previstoSaidas ? brl(d.previstoSaidas) : ''}</td><td><b>{brl(d.saldoAcumulado)}</b></td></tr>)}</tbody></table>}</div>
      <p className="peq mut">Realizado: contas pagas e recebidas e as entradas em dinheiro e PIX do caixa. Previsto: contas em aberto pela data de vencimento (as vencidas entram no dia de hoje).</p></>}
  </div>;
}

export function Conciliacao() {
  const s = useSessao(), toast = useToast();
  const { itens: imps } = useLista(query(T(s.tid!, 'importacoes'), orderBy('em', 'desc'), limit(20)), [s.tid]);
  const { itens: execs } = useLista(query(T(s.tid!, 'conciliacoes'), orderBy('em', 'desc'), limit(10)), [s.tid]);
  const [p, setP] = useState({ de: dia(Date.now() - 30 * 864e5), ate: hojeIso() }); const [conf, setConf] = useState<any>(null);
  const ultima = execs?.[0];
  async function importar(tipo: string, arq: File) { const txt = await arq.text(); const r = await api('importarArquivoConciliacao', { tipo, nome: arq.name, conteudo: txt }); toast(`${r.linhas} linha(s) importada(s)`); }
  return <div className="col">
    <Topo titulo="Conciliação financeira" sub="Cruza venda, protocolo, pagamento, caixa, adquirente, banco, taxas, parcelas e nota fiscal. A venda só fica conciliada com todas as etapas obrigatórias confirmadas." />
    <div className="grade g2">
      <div className="card col"><h3>Arquivo da adquirente (CSV)</h3><p className="peq mut" style={{ margin: 0 }}>Colunas: data, nsu, autorizacao, valor_bruto, taxa, valor_liquido, parcelas, bandeira (exportado do portal da maquininha).</p>{s.pode('financeiro.cadastrar') && <input type="file" accept=".csv,text/csv" onChange={(e) => e.target.files?.[0] && importar('ADQUIRENTE', e.target.files[0]).catch((er) => toast(er.message, true))} />}</div>
      <div className="card col"><h3>Extrato do banco (OFX)</h3><p className="peq mut" style={{ margin: 0 }}>Exportado do internet banking. Os PIX são encontrados pelo ID da transação no histórico.</p>{s.pode('financeiro.cadastrar') && <input type="file" accept=".ofx" onChange={(e) => e.target.files?.[0] && importar('BANCO', e.target.files[0]).catch((er) => toast(er.message, true))} />}</div>
    </div>
    <div className="card linha"><span>Período das vendas</span><input className="inp" type="date" style={{ width: 'auto' }} value={p.de} onChange={(e) => setP({ ...p, de: e.target.value })} /><input className="inp" type="date" style={{ width: 'auto' }} value={p.ate} onChange={(e) => setP({ ...p, ate: e.target.value })} />
      {s.pode('financeiro.alterar') && <BotaoAcao acao={async () => { const r = await api('executarConciliacao', { de: new Date(p.de + 'T00:00:00-03:00').getTime(), ate: new Date(p.ate + 'T23:59:59-03:00').getTime() }); toast(`${r.conciliadas} conciliada(s), ${r.pendentes} pendente(s)`); }}>Conciliar</BotaoAcao>}</div>
    {ultima && <div className="card col">
      <div className="linha entre"><h2>Última conciliação · {fmtData(ultima.em)}</h2><span className="peq mut">{ultima.vendas} venda(s): {ultima.conciliadas} conciliada(s), {ultima.pendentes} pendente(s)</span></div>
      {ultima.duplicados.length > 0 && <Aviso tipo="erro">Possíveis pagamentos duplicados: {ultima.duplicados.join('; ')}</Aviso>}
      {ultima.semVenda.length > 0 && <Aviso tipo="alerta">Na adquirente sem venda no DATACON: {ultima.semVenda.slice(0, 10).join('; ')}{ultima.semVenda.length > 10 ? '…' : ''}</Aviso>}
      <table className="tab"><thead><tr><th>Pagamento</th><th>Situação</th><th>Detalhe</th><th></th></tr></thead><tbody>{ultima.resultados.filter((x: any) => x.situacao !== 'CONCILIADO').map((x: any) => { const [vendaId, pagamentoId] = x.chave.split('#'); return <tr key={x.chave}><td className="mono peq">{x.chave}</td><td><span className={'selo ' + (x.situacao === 'SUGESTAO' ? 'azul' : x.situacao === 'DIVERGENTE' ? 'erro' : 'alerta')}>{({ SUGESTAO: 'Sugestão', DIVERGENTE: 'Divergente', PENDENTE: 'Pendente' } as any)[x.situacao]}</span></td><td className="peq">{x.detalhe}</td>
        <td>{s.pode('financeiro.aprovar') && <button className="btn sec sm" onClick={() => setConf({ vendaId, pagamentoId, justificativa: '' })}>Confirmar</button>}</td></tr>; })}</tbody></table>
      {!ultima.resultados.some((x: any) => x.situacao !== 'CONCILIADO') && <Aviso tipo="ok">Todos os pagamentos de cartão e PIX do período foram encontrados.</Aviso>}
    </div>}
    <div className="card"><h3>Arquivos importados</h3>{!imps ? <Carregando /> : !imps.length ? <div className="vazio">Nenhum arquivo.</div> : <table className="tab"><tbody>{imps.map((i: any) => <tr key={i.id}><td>{i.tipo === 'BANCO' ? 'Banco' : 'Adquirente'}</td><td>{i.nome}</td><td>{i.linhas} linha(s)</td><td className="peq">{dia(i.de)} a {dia(i.ate)}</td><td className="peq">{i.por} · {fmtData(i.em)}</td></tr>)}</tbody></table>}</div>
    {conf && <Modal titulo="Confirmar conciliação manual" aoFechar={() => setConf(null)} rodape={<BotaoAcao acao={async () => { await api('confirmarConciliacao', conf); toast('Confirmado'); setConf(null); }}>Confirmar</BotaoAcao>}><Campo rotulo="Justificativa (o que foi conferido)"><textarea className="inp" value={conf.justificativa} onChange={(e) => setConf({ ...conf, justificativa: e.target.value })} /></Campo></Modal>}
  </div>;
}
