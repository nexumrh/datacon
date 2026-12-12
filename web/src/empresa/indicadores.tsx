/**
 * Indicadores da empresa (fase 11): lucro por loja, inadimplência, cancelamentos, estoque mínimo por modelo e XML das
 * notas fiscais guardado no DATACON. Tudo pelo servidor (functions/src/indicadores.ts); cada aba aparece só para quem tem
 * a permissão dela.
 */
import { useEffect, useState } from 'react';
import { FileBarChart, TrendingUp, Wallet, Ban, Boxes, FileDown, Download, AlertTriangle } from 'lucide-react';
import { api } from '../fb';
import { useSessao } from '../sessao';
import { useLojas } from './paginas';
import { Topo, Aviso, BotaoAcao, Modal, Campo, Kpi, Abas, Carregando, Vazio, fmtData, brl, useToast } from '../ui';
import { zipBytes, baixarArquivo } from '../zip';

const DIA = 864e5;
const pctTxt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}%`);
const dataCurta = (ms?: number | null) => (ms ? new Date(ms).toLocaleDateString('pt-BR') : '—');
const mesAtual = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 7);

function Periodo({ dias, setDias }: { dias: number; setDias: (n: number) => void }) {
  return <div className="linha"><span className="peq">Período</span><select className="inp" style={{ width: 'auto' }} value={dias} onChange={(e) => setDias(Number(e.target.value))}>{[7, 30, 90, 180, 365].map((d) => <option key={d} value={d}>Últimos {d} dias</option>)}</select></div>;
}
function useConsulta(nome: string, dados: any, deps: unknown[]) {
  const toast = useToast(); const [r, setR] = useState<any>(null); const [n, setN] = useState(0);
  useEffect(() => { setR(null); api(nome, dados).then(setR).catch((e) => { toast(e.message, true); setR({ erro: e.message }); }); }, [...deps, n]);
  return [r, () => setN((x) => x + 1)] as const;
}

function LucroPorLoja() {
  const [dias, setDias] = useState(30);
  const [r] = useConsulta('rentabilidadeLojas', { de: Date.now() - dias * DIA, ate: Date.now() }, [dias]);
  return <div className="col">
    <Periodo dias={dias} setDias={setDias} />
    {!r ? <Carregando /> : r.erro ? <Aviso tipo="erro">{r.erro}</Aviso> : <>
      <div className="kpis">
        <Kpi rotulo="Faturamento líquido" valor={brl(r.total.faturamentoLiquido)} icone={<TrendingUp />} />
        <Kpi rotulo="Margem bruta" valor={brl(r.total.margemBruta)} det={pctTxt(r.total.margemPct)} />
        <Kpi rotulo="Despesas gerais (sem loja)" valor={brl(r.despesasGerais)} det="Rateadas pelo faturamento de cada loja" />
        <Kpi rotulo="Lucro estimado da empresa" valor={brl(r.total.lucroEstimado)} det={pctTxt(r.total.lucroPct)} tom={r.total.lucroEstimado < 0 ? 'erro' : 'ok'} />
      </div>
      {r.itensSemCusto > 0 && <Aviso tipo="alerta">{r.itensSemCusto} item(ns) vendido(s) sem custo cadastrado: o lucro dessas vendas aparece maior do que é. Cadastre o custo em Estoque.</Aviso>}
      <div className="card rolagem">{!r.lojas.length ? <Vazio icone={<TrendingUp />} titulo="Nenhuma venda nem despesa no período" /> : <table className="tab"><thead><tr><th>Loja</th><th>Vendas</th><th>Faturamento líquido</th><th>Margem</th><th>Despesas da loja</th><th>Lucro da loja</th><th>Rateio geral</th><th>Lucro após rateio</th></tr></thead><tbody>
        {r.lojas.map((l: any) => <tr key={l.lojaId}><td><b>{l.nome}</b></td><td>{l.vendas}</td><td>{brl(l.faturamentoLiquido)}</td><td>{brl(l.margemBruta)} <span className="peq mut">{pctTxt(l.margemPct)}</span></td><td>{brl(l.despesas + l.taxasCartao)}</td><td>{brl(l.lucroEstimado)}</td><td>{brl(l.despesasGeraisRateadas)}</td><td><span className={'selo ' + (l.lucroAposRateio < 0 ? 'erro' : 'ok')}>{brl(l.lucroAposRateio)} · {pctTxt(l.lucroAposRateioPct)}</span></td></tr>)}
      </tbody></table>}</div>
      <p className="peq mut">{r.observacao} Despesas da loja incluem as taxas de cartão das vendas dela.</p>
    </>}
  </div>;
}

function Inadimplencia() {
  const [r] = useConsulta('inadimplencia', {}, []);
  if (!r) return <Carregando />;
  if (r.erro) return <Aviso tipo="erro">{r.erro}</Aviso>;
  return <div className="col">
    <div className="kpis">
      <Kpi rotulo="Vencido e não recebido" valor={brl(r.resumo.totalVencido)} det={`${r.resumo.quantidadeVencidos} conta(s), ${pctTxt(r.resumo.pctVencido)} do que está em aberto`} icone={<Wallet />} tom={r.resumo.totalVencido ? 'erro' : 'ok'} />
      <Kpi rotulo="Em aberto (total)" valor={brl(r.resumo.totalAberto)} />
      <Kpi rotulo="Vence nos próximos 30 dias" valor={brl(r.resumo.aVencer30)} />
      <Kpi rotulo="Maior atraso" valor={`${r.resumo.maiorAtrasoDias} dia(s)`} tom={r.resumo.maiorAtrasoDias > 30 ? 'alerta' : 'neutro'} />
    </div>
    <div className="grade g3">
      <div className="card"><b>Por tempo de atraso</b><table className="tab"><tbody>{r.faixas.map((f: any) => <tr key={f.faixa}><td>{f.faixa}</td><td>{f.quantidade}</td><td>{brl(f.valor)}</td></tr>)}</tbody></table></div>
      <div className="card"><b>Por origem</b>{!r.porOrigem.length ? <p className="peq mut">Nada vencido.</p> : <table className="tab"><tbody>{r.porOrigem.map((x: any) => <tr key={x.nome}><td>{x.nome}</td><td>{x.quantidade}</td><td>{brl(x.valor)}</td></tr>)}</tbody></table>}</div>
      <div className="card"><b>Por loja</b>{!r.porLoja.length ? <p className="peq mut">Nada vencido.</p> : <table className="tab"><tbody>{r.porLoja.map((x: any) => <tr key={x.nome}><td>{x.nome}</td><td>{x.quantidade}</td><td>{brl(x.valor)}</td></tr>)}</tbody></table>}</div>
    </div>
    <div className="card rolagem">{!r.itens.length ? <Vazio icone={<Wallet />} titulo="Nenhuma conta a receber vencida" /> : <table className="tab"><thead><tr><th>Conta</th><th>Origem</th><th>Loja</th><th>Vencimento</th><th>Atraso</th><th>Valor</th></tr></thead><tbody>
      {r.itens.map((t: any) => <tr key={t.id}><td>{t.descricao}</td><td className="peq">{t.origem}</td><td className="peq">{t.lojaNome}</td><td>{dataCurta(t.vencimento)}</td><td><span className={'selo ' + (t.atrasoDias > 30 ? 'erro' : 'alerta')}>{t.atrasoDias} dia(s)</span></td><td>{brl(t.valor)}</td></tr>)}
    </tbody></table>}</div>
    <p className="peq mut">{r.observacao}</p>
  </div>;
}

const TIPO_EV: Record<string, string> = { CANCELAMENTO: 'Cancelamento', DEVOLUCAO: 'Devolução', TROCA: 'Troca', PERDA: 'Venda perdida' };
function Cancelamentos() {
  const [dias, setDias] = useState(30);
  const [r] = useConsulta('relatorioCancelamentos', { de: Date.now() - dias * DIA, ate: Date.now() }, [dias]);
  return <div className="col">
    <Periodo dias={dias} setDias={setDias} />
    {!r ? <Carregando /> : r.erro ? <Aviso tipo="erro">{r.erro}</Aviso> : <>
      <div className="kpis">
        <Kpi rotulo="Cancelamentos" valor={r.resumo.cancelamentos} det={`${r.resumo.pelaLoja} pela loja, ${r.resumo.automaticos} automáticos (sem pagamento), ${r.resumo.pelaPlataforma} a pedido da empresa`} icone={<Ban />} />
        <Kpi rotulo="Taxa de cancelamento" valor={pctTxt(r.resumo.taxaCancelamentoPct)} det={`sobre ${r.resumo.ordensCriadas} ordem(ns) criadas; não conta os automáticos`} />
        <Kpi rotulo="Devoluções e trocas" valor={r.resumo.devolucoes + r.resumo.trocas} det={`${brl(r.resumo.valorDevolvido)} devolvido(s)`} />
        <Kpi rotulo="Vendas perdidas" valor={r.resumo.perdas} det={brl(r.resumo.valorPerdido)} />
      </div>
      {r.atencao.map((a: any) => <Aviso key={a.nome} tipo="alerta">{a.nome} fez {a.quantidade} cancelamentos no período, mais que o dobro da média da equipe ({String(a.mediaDosOutros).replace('.', ',')}). Vale conferir os motivos.</Aviso>)}
      <div className="grade g3">
        <div className="card"><b>Motivos dos cancelamentos da loja</b>{!r.porMotivo.length ? <p className="peq mut">Nenhum.</p> : <table className="tab"><tbody>{r.porMotivo.map((x: any) => <tr key={x.nome}><td>{x.nome}</td><td>{x.quantidade}</td></tr>)}</tbody></table>}</div>
        <div className="card"><b>Por operador</b>{!r.porOperador.length ? <p className="peq mut">Nenhum.</p> : <table className="tab"><tbody>{r.porOperador.map((x: any) => <tr key={x.nome}><td>{x.nome}</td><td>{x.quantidade}</td><td>{brl(x.valor)}</td></tr>)}</tbody></table>}</div>
        <div className="card"><b>Motivos das vendas perdidas</b>{!r.perdasPorMotivo.length ? <p className="peq mut">Nenhuma.</p> : <table className="tab"><tbody>{r.perdasPorMotivo.map((x: any) => <tr key={x.nome}><td>{x.nome}</td><td>{x.quantidade}</td></tr>)}</tbody></table>}</div>
      </div>
      <div className="card rolagem">{!r.eventos.length ? <Vazio icone={<Ban />} titulo="Nada cancelado, devolvido ou perdido no período" /> : <table className="tab"><thead><tr><th>Quando</th><th>Tipo</th><th>Ordem</th><th>Loja</th><th>Quem</th><th>Motivo</th><th>Valor</th></tr></thead><tbody>
        {r.eventos.map((e: any, i: number) => <tr key={i}><td className="peq">{fmtData(e.em)}</td><td>{TIPO_EV[e.tipo]}</td><td className="mono">{e.protocolo}</td><td className="peq">{e.lojaNome}</td><td className="peq">{e.quem}</td><td className="peq">{e.motivo}</td><td>{brl(e.valor)}{e.estorno ? <div className="peq mut">estorno {brl(e.estorno)}</div> : null}</td></tr>)}
      </tbody></table>}</div>
    </>}
  </div>;
}

const SIT: Record<string, [string, string]> = { ZERADO: ['Sem estoque', 'erro'], ABAIXO: ['Abaixo do mínimo', 'alerta'], OK: ['Normal', 'ok'] };
function NovoMinimo({ inicial, aoFechar }: { inicial: any; aoFechar: (ok?: boolean) => void }) {
  const s = useSessao(), lojas = useLojas() || [], toast = useToast();
  const [f, setF] = useState<any>({ marca: '', modelo: '', capacidade: '', lojaId: s.escopo === 'todas' ? '' : (s.membro?.lojas || [])[0] || '', minimo: 2, ...inicial });
  return <Modal titulo="Estoque mínimo do modelo" aoFechar={() => aoFechar()} rodape={<BotaoAcao acao={async () => { await api('salvarEstoqueMinimoModelo', { ...f, lojaId: f.lojaId || null, minimo: Number(f.minimo) }); toast('Mínimo salvo'); aoFechar(true); }}>Salvar</BotaoAcao>}>
    <div className="col">
      <div className="grade g2"><Campo rotulo="Marca"><input className="inp" value={f.marca} onChange={(e) => setF({ ...f, marca: e.target.value })} /></Campo><Campo rotulo="Modelo"><input className="inp" value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value })} /></Campo></div>
      <div className="grade g2"><Campo rotulo="Capacidade" dica="Em branco vale para todas as capacidades."><input className="inp" value={f.capacidade} onChange={(e) => setF({ ...f, capacidade: e.target.value })} /></Campo>
        <Campo rotulo="Mínimo de aparelhos disponíveis"><input type="number" min={1} max={999} className="inp" value={f.minimo} onChange={(e) => setF({ ...f, minimo: e.target.value })} /></Campo></div>
      <Campo rotulo="Loja" dica="Todas as lojas: cada loja precisa ter pelo menos esse número."><select className="inp" value={f.lojaId} onChange={(e) => setF({ ...f, lojaId: e.target.value })}>{s.escopo === 'todas' && <option value="">Todas as lojas (cada uma)</option>}{lojas.map((l: any) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo>
      <p className="peq mut">Quando o modelo fica abaixo do mínimo, a loja recebe um aviso uma vez por dia de verificação, até o estoque voltar ao normal.</p>
    </div>
  </Modal>;
}
function EstoqueMinimo() {
  const [r, recarregar] = useConsulta('estoqueMinimoModelos', {}, []);
  const [novo, setNovo] = useState<any>(null);
  if (!r) return <Carregando />;
  if (r.erro) return <Aviso tipo="erro">{r.erro}</Aviso>;
  const abaixo = r.linhas.filter((l: any) => l.situacao !== 'OK').length;
  return <div className="col">
    {novo && <NovoMinimo inicial={novo} aoFechar={(ok) => { setNovo(null); if (ok) recarregar(); }} />}
    <div className="linha" style={{ justifyContent: 'space-between' }}><span className="peq">{r.linhas.length ? `${abaixo} de ${r.linhas.length} modelo(s) abaixo do mínimo` : 'Nenhum mínimo definido para aparelhos.'}</span>{r.podeAlterar && <button className="btn" onClick={() => setNovo({})}>Definir mínimo</button>}</div>
    <div className="card rolagem">{!r.linhas.length ? <Vazio icone={<Boxes />} titulo="Sem mínimos por modelo">Defina o mínimo dos modelos que mais vendem. Os acessórios continuam com o mínimo no próprio cadastro.</Vazio> : <table className="tab"><thead><tr><th>Modelo</th><th>Loja</th><th>Disponíveis</th><th>Mínimo</th><th>Vendidos em 30 dias</th><th>Dura cerca de</th><th>Situação</th><th></th></tr></thead><tbody>
      {r.linhas.map((l: any) => <tr key={l.regraId + l.lojaId}><td><b>{l.marca} {l.modelo}</b>{l.capacidade && <span className="peq mut"> {l.capacidade}</span>}</td><td className="peq">{l.lojaNome}{l.todasAsLojas && <div className="mut">regra de todas as lojas</div>}</td><td>{l.disponivel}{l.reservado ? <span className="peq mut"> +{l.reservado} reservado(s)</span> : null}</td><td>{l.minimo}</td><td>{l.vendidos30}</td><td>{l.coberturaDias === null ? '—' : `${l.coberturaDias} dia(s)`}</td><td><span className={'selo ' + SIT[l.situacao][1]}>{SIT[l.situacao][0]}{l.faltam ? `: faltam ${l.faltam}` : ''}</span></td>
        <td>{r.podeAlterar && <BotaoAcao classe="btn sec sm" confirmar="Tirar este mínimo?" acao={async () => { await api('removerEstoqueMinimoModelo', { id: l.regraId }); recarregar(); }}>Tirar</BotaoAcao>}</td></tr>)}
    </tbody></table>}</div>
    {r.sugestoes.length > 0 && <div className="card"><b>Modelos que vendem e não têm mínimo</b><p className="peq mut">Sugestão: o mínimo cobre cerca de uma semana de venda no ritmo dos últimos 30 dias.</p><table className="tab"><thead><tr><th>Modelo</th><th>Loja</th><th>Vendidos em 30 dias</th><th>Disponíveis</th><th>Mínimo sugerido</th><th></th></tr></thead><tbody>
      {r.sugestoes.map((g: any, i: number) => <tr key={i}><td>{g.marca} {g.modelo} <span className="peq mut">{g.capacidade}</span></td><td className="peq">{g.lojaNome}</td><td>{g.vendidos30}</td><td>{g.disponivel}</td><td>{g.minimoSugerido}</td><td>{r.podeAlterar && <button className="btn sec sm" onClick={() => setNovo({ marca: g.marca, modelo: g.modelo, capacidade: g.capacidade, lojaId: g.lojaId, minimo: g.minimoSugerido })}>Usar</button>}</td></tr>)}
    </tbody></table></div>}
  </div>;
}

function XmlFiscal() {
  const toast = useToast();
  const [mes, setMes] = useState(mesAtual());
  const [r, recarregar] = useConsulta('xmlFiscaisMes', { mes }, [mes]);
  const baixarTodos = async () => {
    const arqs: { nome: string; texto: string }[] = [];
    for (let pagina = 0; ; pagina++) {
      const p = await api('xmlFiscaisMes', { mes, pagina, incluirXml: true });
      p.itens.forEach((x: any) => arqs.push({ nome: `${x.chave || x.protocolo}-nfce.xml`, texto: x.xml }));
      if (!p.temMais) break;
    }
    if (!arqs.length) throw new Error('Nenhum XML guardado neste mês.');
    baixarArquivo(`nfce-${mes}.zip`, zipBytes(arqs) as unknown as BlobPart, 'application/zip');
    toast(`${arqs.length} XML(s) no arquivo nfce-${mes}.zip`);
  };
  return <div className="col">
    <div className="linha"><span className="peq">Mês</span><input type="month" className="inp" style={{ width: 'auto' }} value={mes} onChange={(e) => setMes(e.target.value || mesAtual())} />
      {r && !r.erro && r.total > 0 && <BotaoAcao classe="btn sec" acao={baixarTodos}><Download size={15} />Baixar todos do mês (ZIP)</BotaoAcao>}</div>
    {!r ? <Carregando /> : r.erro ? <Aviso tipo="erro">{r.erro}</Aviso> : <>
      <div className="kpis">
        <Kpi rotulo="XMLs guardados no DATACON" valor={r.total} icone={<FileDown />} tom="ok" />
        <Kpi rotulo="Notas ainda não guardadas" valor={r.pendentes} det="A guarda roda de hora em hora" tom={r.pendentes ? 'alerta' : 'neutro'} icone={<AlertTriangle />} />
        <Kpi rotulo="Última verificação" valor={r.ultimaRodada ? fmtData(r.ultimaRodada) : '—'} />
      </div>
      {r.errosRecentes.length > 0 && <Aviso tipo="alerta">Na última verificação, {r.errosRecentes.length} nota(s) não puderam ser guardadas: {r.errosRecentes.join('; ')}</Aviso>}
      {r.pendentesLista.length > 0 && <div className="card"><b>Notas para guardar</b><table className="tab"><tbody>{r.pendentesLista.map((p: any) => <tr key={p.vendaId}><td className="mono">{p.protocolo}</td><td>NFC-e {p.numero || '—'}</td><td><BotaoAcao classe="btn sec sm" acao={async () => { await api('guardarXmlFiscalAgora', { vendaId: p.vendaId }); toast('XML guardado'); recarregar(); }}>Guardar agora</BotaoAcao></td></tr>)}</tbody></table></div>}
      <div className="card rolagem">{!r.itens.length ? <Vazio icone={<FileDown />} titulo="Nenhum XML guardado neste mês">A emissão de NFC-e precisa estar ligada em Configurações, com a conta da empresa no provedor fiscal.</Vazio> : <table className="tab"><thead><tr><th>NFC-e</th><th>Ordem</th><th>Loja</th><th>Situação</th><th>Guardado em</th><th></th></tr></thead><tbody>
        {r.itens.map((x: any) => <tr key={x.vendaId}><td>{x.numero || '—'}{x.serie ? `/${x.serie}` : ''}{x.ambiente === 'homologacao' && <div className="peq mut">homologação</div>}</td><td className="mono">{x.protocolo}</td><td className="peq">{x.lojaNome}</td><td><span className={'selo ' + (x.situacaoNota === 'CANCELADA' ? 'alerta' : 'ok')}>{x.situacaoNota === 'CANCELADA' ? 'Cancelada' : 'Autorizada'}</span></td><td className="peq">{fmtData(x.guardadoEm)}</td>
          <td><BotaoAcao classe="btn sec sm" acao={async () => { const d = await api('baixarXmlFiscal', { vendaId: x.vendaId }); baixarArquivo(d.nome, d.xml, 'application/xml'); }}><Download size={14} />XML</BotaoAcao></td></tr>)}
      </tbody></table>}{r.temMais && <p className="peq mut">Mostrando as 100 primeiras. O ZIP traz todas.</p>}</div>
      <p className="peq mut">O XML é a nota fiscal oficial e precisa ser guardado por 5 anos. Cada arquivo fica com a soma de conferência (SHA-256) e cada download fica na auditoria, porque o XML pode trazer o CPF do consumidor.</p>
    </>}
  </div>;
}

export function Indicadores() {
  const s = useSessao();
  const abas = [
    ...(s.pode('administracao.ver') ? [{ k: 'lucro', t: 'Lucro por loja' }] : []),
    ...(s.pode('financeiro.ver') ? [{ k: 'inadimplencia', t: 'Inadimplência' }] : []),
    ...(s.pode('vendas.relatorios') ? [{ k: 'cancelamentos', t: 'Cancelamentos' }] : []),
    ...(s.pode('estoque.ver') && (s.pode('relatorios.ver') || s.pode('estoque.alterar')) ? [{ k: 'estoque', t: 'Estoque mínimo por modelo' }] : []),
    ...(s.pode('vendas.relatorios') ? [{ k: 'xml', t: 'XML das notas' }] : []),
  ];
  const [aba, setAba] = useState(abas[0]?.k || 'lucro');
  return <div className="col">
    <Topo titulo="Indicadores da empresa" sub="Lucro por loja, contas vencidas, cancelamentos, mínimo de estoque por modelo e os XMLs das notas fiscais. Os números são só da sua empresa." />
    {!abas.length ? <Vazio icone={<FileBarChart />} titulo="Seu perfil não tem acesso a estes indicadores" /> : <>
      <Abas valor={aba} aoMudar={setAba} opcoes={abas} />
      {aba === 'lucro' && <LucroPorLoja />}{aba === 'inadimplencia' && <Inadimplencia />}{aba === 'cancelamentos' && <Cancelamentos />}{aba === 'estoque' && <EstoqueMinimo />}{aba === 'xml' && <XmlFiscal />}
    </>}
  </div>;
}
