import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ImageIcon } from 'lucide-react';
import { collection, query, orderBy, limit, where } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista } from '../dados';
import { Topo, Aviso, Modal, Campo, BotaoAcao, fmtData, brl, useToast, BotoesRelatorio, Carregando } from '../ui';
import { pdfRelatorio, entregarPdf } from '../documentos';
import { useLojas } from './paginas';
import { Ranking } from '../graficos';

const T = (tid: string, c: string) => collection(db, 'tenants', tid, c);
const hojeIso = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const mesHoje = () => hojeIso().slice(0, 7);
const mesNome = (k: string) => { const [y, m] = k.split('-'); return `${['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][+m - 1]} de ${y}`; };
const mesesProx = (n: number, desde = -6) => Array.from({ length: n }, (_, i) => { const d = new Date(Date.now() - 3 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + desde + i); return d.toISOString().slice(0, 7); }).reverse();
const num = (v: number, tipo?: string) => (tipo === 'rs' ? brl(v) : String(v).replace('.', ','));


const CAT: Record<string, string> = { TODAS: 'Todos os produtos', APARELHO: 'Aparelhos', CAPA: 'Capas', PELICULA: 'Películas', ACESSORIO: 'Acessórios' };
const IND: Record<string, [string, string]> = { faturamento: ['Faturamento total', 'rs'], aparelhos: ['Aparelhos (quantidade)', 'qtd'], aparelhosValor: ['Aparelhos (R$)', 'rs'], capas: ['Capas', 'qtd'], peliculas: ['Películas', 'qtd'], acessorios: ['Acessórios (quantidade)', 'qtd'], acessoriosValor: ['Capas, películas e acessórios (R$)', 'rs'] };
const CRIT: Record<string, string> = { aparelhos: 'Quantidade de aparelhos', faturamento: 'Faturamento', acessorios: 'Capas, películas e acessórios', metas: 'Metas atingidas', desempenho: 'Desempenho nas metas (%)' };
const ST: Record<string, [string, string]> = { PREVISTA: ['Prevista', ''], PENDENTE: ['Pendente', 'alerta'], CONFIRMADA: ['Confirmada', 'azul'], APROVADA: ['Aprovada', 'azul'], PAGA: ['Paga', 'ok'], ESTORNADA: ['Estornada', ''] };
const TIPO: Record<string, string> = { VENDA: 'Venda', AJUSTE: 'Ajuste', BONUS_META: 'Bonificação de meta', PREMIO_CAMPANHA: 'Prêmio de campanha' };
const Selo = ({ s }: { s: string }) => <span className={'selo ' + (ST[s]?.[1] ?? '')}>{ST[s]?.[0] || s}</span>;

function Barra({ pct, proj }: { pct: number; proj?: number }) {
  const cor = pct >= 100 ? 'var(--ok)' : '#257de0';
  return <div style={{ position: 'relative', height: 8, borderRadius: 4, background: 'var(--linha2)', overflow: 'hidden' }} title={`${String(pct).replace('.', ',')}% atingido${proj !== undefined ? ` · projeção ${String(proj).replace('.', ',')}%` : ''}`}>
    {proj !== undefined && proj > pct && <div style={{ position: 'absolute', inset: 0, width: `${Math.min(100, proj)}%`, background: cor, opacity: 0.25 }} />}
    <div style={{ position: 'absolute', inset: 0, width: `${Math.min(100, pct)}%`, background: cor, borderRadius: 4 }} /></div>;
}

// ====================================================================================================== Comissões

export function Comissoes() {
  const s = useSessao(), toast = useToast(), todas = s.escopo === 'todas';
  const [mes, setMes] = useState(mesHoje()); const [status, setStatus] = useState(''); const [pessoa, setPessoa] = useState(''); const [sel, setSel] = useState<Record<string, boolean>>({});
  const [aba, setAba] = useState('lista'); const [pagar, setPagar] = useState<any>(null); const [det, setDet] = useState<any>(null);
  const q = useMemo(() => todas ? query(T(s.tid!, 'comissoes'), where('mes', '==', mes), orderBy('criadoEm', 'desc'), limit(1000)) : query(T(s.tid!, 'comissoes'), where('uid', '==', s.user!.uid), where('mes', '==', mes), orderBy('criadoEm', 'desc'), limit(500)), [s.tid, mes, todas]);
  const { itens } = useLista(q, [q]);
  const l = (itens || []).filter((c: any) => (!status || c.status === status) && (!pessoa || c.uid === pessoa));
  const soma = (st: string) => (itens || []).filter((c: any) => c.status === st && (!pessoa || c.uid === pessoa)).reduce((a: number, c: any) => a + c.total, 0);
  const pessoas = [...new Map((itens || []).map((c: any) => [c.uid, c.nome])).entries()];
  const marcadas = l.filter((c: any) => sel[c.id]);
  const aprovar = s.pode('comissoes.aprovar');
  return <div className="col">
    <Topo titulo="Comissões" sub={todas ? 'Calculadas sozinhas a cada venda pela regra da empresa e pelas campanhas. Só contam vendas válidas; a comissão é confirmada quando a venda está paga e recebida.' : 'Suas comissões do mês. Ficam confirmadas quando a venda está paga e recebida.'} />
    {s.pode('comissoes.alterar') && <div className="abas" style={{ maxWidth: 360 }}>{[['lista', 'Comissões'], ['regras', 'Regras de comissão']].map(([k, t]) => <button key={k} className={aba === k ? 'on' : ''} onClick={() => setAba(k)}>{t}</button>)}</div>}
    {aba === 'regras' ? <Regras mes={mes} /> : <>
      <div className="linha">
        <select className="inp" style={{ width: 'auto' }} value={mes} onChange={(e) => setMes(e.target.value)}>{mesesProx(13, -12).map((m) => <option key={m} value={m}>{mesNome(m)}</option>)}</select>
        <select className="inp" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todas as situações</option>{Object.entries(ST).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
        {todas && <select className="inp" style={{ width: 'auto' }} value={pessoa} onChange={(e) => setPessoa(e.target.value)}><option value="">Todas as pessoas</option>{pessoas.map(([u, n]) => <option key={u} value={u}>{n}</option>)}</select>}
      </div>
      <div className="grade g4">{['PREVISTA', 'PENDENTE', 'CONFIRMADA', 'APROVADA', 'PAGA'].map((k) => <div key={k} className="card kpi"><b>{brl(soma(k))}</b><span>{ST[k][0]}</span></div>)}</div>
      {aprovar && marcadas.length > 0 && <div className="card linha entre"><span>{marcadas.length} selecionada(s) · {brl(marcadas.reduce((a: number, c: any) => a + c.total, 0))}</span><div className="linha">
        {marcadas.every((c: any) => c.status === 'CONFIRMADA') && <BotaoAcao acao={async () => { const r = await api('aprovarComissoes', { ids: marcadas.map((c: any) => c.id) }); toast(`${r.aprovadas} aprovada(s)`); setSel({}); }}>Aprovar</BotaoAcao>}
        {s.pode('financeiro.cadastrar') && marcadas.every((c: any) => c.status === 'APROVADA' && c.uid === marcadas[0].uid) && <button className="btn" onClick={() => setPagar({ uid: marcadas[0].uid, nome: marcadas[0].nome, ids: marcadas.map((c: any) => c.id), total: marcadas.reduce((a: number, c: any) => a + c.total, 0), data: hojeIso(), forma: 'PIX' })}>Pagar</button>}
      </div></div>}
      <div className="card rolagem">{!itens ? <Carregando /> : !l.length ? <div className="vazio">Nenhuma comissão neste mês.</div> : <table className="tab"><thead><tr>{aprovar && <th></th>}<th>Origem</th>{todas && <th>Pessoa</th>}<th>Loja</th><th>Itens</th><th>Valor</th><th>Situação</th></tr></thead><tbody>
        {l.map((c: any) => <tr key={c.id}>
          {aprovar && <td>{['CONFIRMADA', 'APROVADA'].includes(c.status) && <input type="checkbox" checked={!!sel[c.id]} onChange={(e) => setSel({ ...sel, [c.id]: e.target.checked })} />}</td>}
          <td style={{ cursor: 'pointer' }} onClick={() => setDet(c)}><span className="mono">{c.protocolo || ''}</span><div className="peq mut">{TIPO[c.tipo] || c.tipo}</div></td>
          {todas && <td>{c.nome}<div className="peq mut">{c.papel === 'GERENTE' ? 'Gerente' : 'Vendedor'}</div></td>}
          <td className="peq">{c.lojaNome || '—'}</td><td className="peq">{c.linhas.map((x: any) => x.descricao).join(' · ')}</td>
          <td style={{ color: c.total < 0 ? 'var(--erro)' : undefined, fontWeight: 600 }}>{brl(c.total)}</td><td><Selo s={c.status} /></td></tr>)}
      </tbody></table>}</div>
    </>}
    {det && <Modal titulo={`${TIPO[det.tipo] || det.tipo} ${det.protocolo || ''}`} aoFechar={() => setDet(null)}><div className="col">
      <div className="linha entre"><Selo s={det.status} /><b>{brl(det.total)}</b></div>
      <table className="tab"><thead><tr><th>Item</th><th>Base</th><th>Regra</th><th>Comissão</th></tr></thead><tbody>{det.linhas.map((x: any, i: number) => <tr key={i}><td>{x.descricao}</td><td>{x.base ? brl(x.base) : '—'}</td><td className="peq">{x.regra}</td><td>{brl(x.valor)}</td></tr>)}</tbody></table>
      <table className="tab"><tbody>{(det.historico || []).map((h: any, i: number) => <tr key={i}><td className="peq">{fmtData(h.em)}</td><td>{h.evento}</td><td className="peq">{h.por}</td></tr>)}</tbody></table></div></Modal>}
    {pagar && <Modal titulo={`Pagar comissões de ${pagar.nome}`} aoFechar={() => setPagar(null)} rodape={<BotaoAcao acao={async () => { const r = await api('pagarComissoes', pagar); toast(`Pago ${brl(r.total)}: lançado no financeiro`); setPagar(null); setSel({}); }}>Confirmar pagamento de {brl(pagar.total)}</BotaoAcao>}>
      <div className="col"><Aviso>O pagamento entra no financeiro como conta paga (despesa variável "Comissões"). Ajustes negativos selecionados são descontados.</Aviso>
        <div className="grade g2"><Campo rotulo="Data do pagamento"><input className="inp" type="date" value={pagar.data} onChange={(e) => setPagar({ ...pagar, data: e.target.value })} /></Campo>
          <Campo rotulo="Forma"><select className="inp" value={pagar.forma} onChange={(e) => setPagar({ ...pagar, forma: e.target.value })}>{['PIX', 'Transferência', 'Dinheiro', 'Folha de pagamento'].map((f) => <option key={f}>{f}</option>)}</select></Campo></div></div></Modal>}
  </div>;
}

function Regras({ mes }: { mes: string }) {
  const s = useSessao(), toast = useToast(), lojas = useLojas() || [];
  const { itens } = useLista(query(T(s.tid!, 'comissaoRegras'), orderBy('nome')), [s.tid]);
  const membros = useLista(query(T(s.tid!, 'membros'), orderBy('nome')), [s.tid]).itens || [];
  const [f, setF] = useState<any>(null);
  const novo = () => setF({ nome: '', ativo: true, beneficiario: 'VENDEDOR', categoria: 'APARELHO', calculo: 'PCT', valor: '', lojaId: '', uid: '', marca: '', de: '', ate: '' });
  return <div className="col">
    <Aviso>Para cada item vendido vale a regra mais específica: pessoa, depois loja, depois marca, depois categoria. Assim você define a regra geral e só as exceções. Campanhas podem somar uma comissão extra por cima.</Aviso>
    <div className="linha entre"><BotaoAcao classe="btn sec" confirmar={`Recalcular as comissões de ${mesNome(mes)} com as regras atuais? O que já foi pago não muda (vira ajuste se o valor cair).`} acao={async () => { const r = await api('recalcularComissoes', { mes }); toast(`${r.vendas} venda(s) recalculada(s)`); }}>Recalcular {mesNome(mes)}</BotaoAcao><button className="btn" onClick={novo}>Nova regra</button></div>
    <div className="card rolagem">{!itens ? <Carregando /> : !itens.length ? <div className="vazio">Nenhuma regra. Sem regra, não há comissão.</div> : <table className="tab"><thead><tr><th>Regra</th><th>Para</th><th>Produtos</th><th>Cálculo</th><th>Vale para</th><th></th></tr></thead><tbody>
      {itens.map((r: any) => <tr key={r.id} style={{ opacity: r.ativo ? 1 : 0.5 }}><td>{r.nome}</td><td>{r.beneficiario === 'GERENTE' ? 'Gerente da loja' : 'Vendedor'}</td><td>{CAT[r.categoria]}{r.marca ? ` · ${r.marca}` : ''}</td><td>{r.calculo === 'PCT' ? `${String(r.valor).replace('.', ',')}% do valor` : `${brl(r.valor)} por unidade`}</td>
        <td className="peq">{[r.nomePessoa, lojas.find((l) => l.id === r.lojaId)?.nome, r.de ? `de ${fmtData(r.de).slice(0, 10)}` : '', r.ate ? `até ${fmtData(r.ate).slice(0, 10)}` : ''].filter(Boolean).join(' · ') || 'Toda a empresa'}{!r.ativo && ' · desativada'}</td>
        <td><button className="btn sec sm" onClick={() => setF({ ...r, lojaId: r.lojaId || '', uid: r.uid || '', marca: r.marca || '', de: r.de ? new Date(r.de - 3 * 3600e3).toISOString().slice(0, 10) : '', ate: r.ate ? new Date(r.ate - 3 * 3600e3).toISOString().slice(0, 10) : '' })}>Editar</button></td></tr>)}
    </tbody></table>}</div>
    {f && <Modal titulo={f.id ? 'Editar regra' : 'Nova regra de comissão'} aoFechar={() => setF(null)} rodape={<BotaoAcao acao={async () => { await api('salvarRegraComissao', { ...f, valor: Number(f.valor) }); toast('Regra salva. Vale para as próximas mudanças de venda; use Recalcular para o mês.'); setF(null); }}>Salvar</BotaoAcao>}>
      <div className="grade g2">
        <Campo rotulo="Nome"><input className="inp" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Ex.: 1% em aparelhos" /></Campo>
        <Campo rotulo="Quem recebe"><select className="inp" value={f.beneficiario} onChange={(e) => setF({ ...f, beneficiario: e.target.value })}><option value="VENDEDOR">Vendedor da venda</option><option value="GERENTE">Gerente da loja</option></select></Campo>
        <Campo rotulo="Produtos"><select className="inp" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}>{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
        <Campo rotulo="Marca (opcional)"><input className="inp" value={f.marca} onChange={(e) => setF({ ...f, marca: e.target.value })} placeholder="Ex.: Samsung" /></Campo>
        <Campo rotulo="Cálculo"><select className="inp" value={f.calculo} onChange={(e) => setF({ ...f, calculo: e.target.value })}><option value="PCT">Percentual do valor vendido</option><option value="FIXO">Valor fixo por unidade</option></select></Campo>
        <Campo rotulo={f.calculo === 'PCT' ? 'Percentual (%)' : 'Valor por unidade (R$)'}><input className="inp" type="number" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></Campo>
        <Campo rotulo="Só nesta loja (opcional)"><select className="inp" value={f.lojaId} onChange={(e) => setF({ ...f, lojaId: e.target.value })}><option value="">Todas</option>{lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo>
        <Campo rotulo="Só para esta pessoa (opcional)"><select className="inp" value={f.uid} onChange={(e) => setF({ ...f, uid: e.target.value })}><option value="">Todas</option>{membros.filter((m: any) => m.papel === f.beneficiario).map((m: any) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></Campo>
        <Campo rotulo="Vale de (opcional)"><input className="inp" type="date" value={f.de} onChange={(e) => setF({ ...f, de: e.target.value })} /></Campo>
        <Campo rotulo="Vale até (opcional)"><input className="inp" type="date" value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} /></Campo>
        <label className="linha"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Regra ativa</label>
      </div></Modal>}
  </div>;
}

// ====================================================================================================== Metas

export function Metas() {
  const s = useSessao(), toast = useToast(); const [mes, setMes] = useState(mesHoje()); const [r, setR] = useState<any>(null); const [f, setF] = useState<any>(null); const [n, setN] = useState(0);
  useEffect(() => { setR(null); api('painelMetas', { mes }).then(setR).catch((e) => toast(e.message, true)); }, [mes, n]);
  const adm = s.pode('metas.cadastrar');
  return <div className="col">
    <Topo titulo="Metas" sub="Metas individuais, de gerentes e de lojas, com projeção para o fim do mês e bonificação por faixa. Contam só vendas válidas e pagas." acoes={adm && r?.podeEditar && <button className="btn" onClick={() => setF({ mes, alvoTipo: 'VENDEDOR', alvoId: '', itens: [{ indicador: 'aparelhos', alvo: '', faixas: [{ pct: 100, valor: '' }] }], bonusExtra: '' })}>Nova meta</button>} />
    <div className="linha"><select className="inp" style={{ width: 'auto' }} value={mes} onChange={(e) => setMes(e.target.value)}>{mesesProx(10, -6).map((m) => <option key={m} value={m}>{mesNome(m)}</option>)}</select>
      {r && <span className="peq mut">{r.dias.passados} de {r.dias.total} dias</span>}
      {adm && s.pode('metas.aprovar') && mes < mesHoje() && r?.metas.some((m: any) => !m.fechado) && <BotaoAcao classe="btn sec" confirmar={`Fechar ${mesNome(mes)}? O resultado fica congelado no histórico e as bonificações entram nas comissões para aprovação.`} acao={async () => { const x = await api('fecharMesMetas', { mes }); toast(`${x.metas} meta(s) fechada(s), ${brl(x.bonificacoes)} em bonificações`); setN(n + 1); }}>Fechar o mês</BotaoAcao>}</div>
    {!r ? <Carregando /> : !r.metas.length ? <div className="card vazio">Nenhuma meta {adm ? 'neste mês.' : 'para você neste mês.'}</div> : <div className="grade g2">
      {r.metas.map((m: any) => <div key={m.id} className="card col">
        <div className="linha entre"><div><b>{m.alvo.nome}</b><div className="peq mut">{m.alvo.tipo === 'LOJA' ? 'Meta da loja' : m.alvo.tipo === 'GERENTE' ? 'Gerente (equipe das lojas dele)' : 'Vendedor'}{m.fechado ? ' · mês fechado' : ''}</div></div>
          <div style={{ textAlign: 'right' }}><b>{m.atingidas} de {m.total}</b><div className="peq mut">metas batidas</div></div></div>
        {m.linhas.map((l: any) => <div key={l.indicador} className="col" style={{ gap: 4 }}>
          <div className="linha entre peq"><span>{l.nome}</span><span><b>{num(l.realizado, l.tipo)}</b> de {num(l.alvo, l.tipo)} · {String(l.pct).replace('.', ',')}%</span></div>
          <Barra pct={l.pct} proj={m.fechado ? undefined : l.pctProj} />
          <div className="linha entre peq mut"><span>{m.fechado ? '' : `Projeção ${num(l.projecao, l.tipo)} (${String(l.pctProj).replace('.', ',')}%)`}{l.falta > 0 ? ` · faltam ${num(l.falta, l.tipo)}` : ''}</span>{l.faixas?.length > 0 && <span>bônus {brl(l.bonus)}{!m.fechado && l.bonusProjetado !== l.bonus ? ` · projetado ${brl(l.bonusProjetado)}` : ''}</span>}</div>
        </div>)}
        {m.alvo.tipo !== 'LOJA' && <div className="linha entre" style={{ borderTop: '1px solid var(--linha2)', paddingTop: 8 }}><span className="peq">Bonificação{m.bonusExtra ? ` (+${brl(m.bonusExtra)} batendo todas)` : ''}</span><b>{brl(m.bonus)}{!m.fechado && m.bonusProjetado !== m.bonus ? <span className="peq mut"> · projeção {brl(m.bonusProjetado)}</span> : null}</b></div>}
        {adm && !m.fechado && r.podeEditar && <div className="linha"><button className="btn sec sm" onClick={() => setF({ mes, alvoTipo: m.alvo.tipo, alvoId: m.alvo.id, itens: m.linhas.map((l: any) => ({ indicador: l.indicador, alvo: l.alvo, faixas: l.faixas })), bonusExtra: m.bonusExtra || '' })}>Editar</button>
          <BotaoAcao classe="btn sec sm" confirmar="Excluir esta meta?" acao={async () => { await api('excluirMeta', { id: m.id }); setN(n + 1); }}>Excluir</BotaoAcao></div>}
      </div>)}</div>}
    {adm && <IntegracaoMinhasMetas />}
    {f && <FormMeta f={f} setF={setF} aoSalvar={() => { setF(null); setN(n + 1); }} />}
  </div>;
}

function FormMeta({ f, setF, aoSalvar }: { f: any; setF: (x: any) => void; aoSalvar: () => void }) {
  const s = useSessao(), lojas = useLojas() || [];
  const membros = useLista(query(T(s.tid!, 'membros'), where('status', '==', 'ATIVO')), [s.tid]).itens || [];
  const alvos = f.alvoTipo === 'LOJA' ? lojas.map((l) => ({ id: l.id, nome: l.nome })) : membros.filter((m: any) => m.papel === f.alvoTipo).map((m: any) => ({ id: m.id, nome: m.nome }));
  const it = (i: number, x: any) => setF({ ...f, itens: f.itens.map((y: any, k: number) => (k === i ? { ...y, ...x } : y)) });
  return <Modal larga titulo={`Meta de ${mesNome(f.mes)}`} aoFechar={() => setF(null)} rodape={<BotaoAcao acao={async () => { await api('salvarMeta', { ...f, bonusExtra: Number(f.bonusExtra) || 0, itens: f.itens.map((x: any) => ({ ...x, alvo: Number(x.alvo), faixas: x.faixas.map((y: any) => ({ pct: Number(y.pct), valor: Number(y.valor) || 0 })) })) }); aoSalvar(); }}>Salvar meta</BotaoAcao>}>
    <div className="col">
      <div className="grade g3">
        <Campo rotulo="Meta de"><select className="inp" value={f.alvoTipo} onChange={(e) => setF({ ...f, alvoTipo: e.target.value, alvoId: '' })}><option value="VENDEDOR">Vendedor</option><option value="GERENTE">Gerente</option><option value="LOJA">Loja</option></select></Campo>
        <Campo rotulo={f.alvoTipo === 'LOJA' ? 'Loja' : 'Pessoa'}><select className="inp" value={f.alvoId} onChange={(e) => setF({ ...f, alvoId: e.target.value })}><option value="">Escolha</option>{alvos.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select></Campo>
        {f.alvoTipo !== 'LOJA' && <Campo rotulo="Bônus extra batendo todas (R$)"><input className="inp" type="number" value={f.bonusExtra} onChange={(e) => setF({ ...f, bonusExtra: e.target.value })} /></Campo>}
      </div>
      {f.alvoTipo === 'GERENTE' && <Aviso>A meta do gerente conta as vendas das lojas em que ele é o gerente responsável.</Aviso>}
      {f.itens.map((x: any, i: number) => <div key={i} className="card col" style={{ boxShadow: 'none', background: 'var(--fundo)' }}>
        <div className="linha"><select className="inp" style={{ flex: 1 }} value={x.indicador} onChange={(e) => it(i, { indicador: e.target.value })}>{Object.entries(IND).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
          <input className="inp" type="number" style={{ width: 160 }} placeholder={IND[x.indicador]?.[1] === 'rs' ? 'Meta em R$' : 'Meta (quantidade)'} value={x.alvo} onChange={(e) => it(i, { alvo: e.target.value })} />
          <button className="btn sec sm" onClick={() => setF({ ...f, itens: f.itens.filter((_: any, k: number) => k !== i) })}>Tirar</button></div>
        {f.alvoTipo !== 'LOJA' && <div className="linha peq">Bônus por faixa:{x.faixas.map((y: any, j: number) => <span key={j} className="linha" style={{ gap: 4 }}><input className="inp" type="number" style={{ width: 70 }} value={y.pct} onChange={(e) => it(i, { faixas: x.faixas.map((z: any, k: number) => (k === j ? { ...z, pct: e.target.value } : z)) })} />% =<input className="inp" type="number" style={{ width: 90 }} placeholder="R$" value={y.valor} onChange={(e) => it(i, { faixas: x.faixas.map((z: any, k: number) => (k === j ? { ...z, valor: e.target.value } : z)) })} /></span>)}
          <button className="btn sec sm" onClick={() => it(i, { faixas: [...x.faixas, { pct: 120, valor: '' }] })}>Faixa</button></div>}
      </div>)}
      <div><button className="btn sec sm" onClick={() => setF({ ...f, itens: [...f.itens, { indicador: Object.keys(IND).find((k) => !f.itens.some((y: any) => y.indicador === k)) || 'faturamento', alvo: '', faixas: [{ pct: 100, valor: '' }] }] })}>Adicionar indicador</button></div>
    </div></Modal>;
}

/** Endereço do app Minhas Metas. */
export const URL_MINHAS_METAS = (import.meta as any).env?.VITE_URL_MINHAS_METAS || 'https://nexumrh.github.io/metas/';

/** As metas ficam no app Minhas Metas: o DATACON manda as vendas de cada vendedor e gerente para lá, de hora em hora. */
export function MinhasMetas() {
  const s = useSessao(), papel = s.membro?.papel, adm = s.pode('configuracoes.alterar');
  return <div className="col">
    <Topo titulo="Minhas Metas" sub="As metas e o bônus ficam no app Minhas Metas. As vendas pagas daqui entram lá sozinhas, de hora em hora." acoes={<a className="btn" href={URL_MINHAS_METAS} target="_blank" rel="noopener">Abrir o Minhas Metas</a>} />
    <div className="grade g2" style={{ alignItems: 'start' }}>
      <div className="card col">
        <b>Como entrar</b>
        <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8 }}>
          <li>Abra o <a href={URL_MINHAS_METAS} target="_blank" rel="noopener">Minhas Metas</a> (dá para instalar no celular).</li>
          <li>No primeiro acesso, abra o link que chega no seu e-mail e crie a sua senha (não existe senha padrão).</li>
          <li>Depois entre com a sua <b>matrícula</b> ou o seu <b>CPF</b>{s.membro?.cpf ? <> ({String(s.membro.cpf).replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')})</> : null}.</li>
        </ol>
        <span className="peq mut">O seu cadastro lá é feito sozinho pelo DATACON, com o mesmo CPF e a mesma loja.</span>
      </div>
      <div className="card col">
        <b>{papel === 'GERENTE' ? 'Você define as metas da sua loja' : papel === 'VENDEDOR' ? 'O que aparece para você' : 'Como funciona'}</b>
        {papel === 'GERENTE' ? <span>Entrando com o seu CPF, você vê a equipe da loja e cria as metas do mês (aparelhos, capas, películas, acessórios e faturamento), o bônus de cada faixa e o bônus extra. Os vendedores veem só as metas deles.</span>
          : papel === 'VENDEDOR' ? <span>As suas metas do mês, quanto já vendeu, a projeção até o fim do mês e o bônus que vai ganhar. Aparelhos, capas, películas e acessórios contam sozinhos quando o caixa confirma o pagamento.</span>
            : <span>Cada loja da empresa vira uma loja no Minhas Metas. O gerente de cada loja define as metas e o bônus; vendedores e gerentes acompanham pelo celular. Só contam vendas válidas e pagas; devolução e cancelamento descontam.</span>}
      </div>
    </div>
    {adm && <IntegracaoMinhasMetas />}
  </div>;
}

export function IntegracaoMinhasMetas() {
  const toast = useToast(); const [st, setSt] = useState<any>(null); const [f, setF] = useState<any>(null); const [n, setN] = useState(0);
  useEffect(() => { api('statusIntegracaoMetas').then((x) => { setSt(x); setF({ ativo: x.ativo, url: x.url, segredo: '' }); }).catch(() => setSt(false)); }, [n]);
  if (!st || !f) return null;
  // Fase 3 (regra do SaaS): o envio pelo servidor da plataforma só acontece se a empresa marcar que quer enviar
  if (st.plataforma && !st.ativo) return <div className="card col"><b>Minhas Metas</b>
    <span className="peq mut">O Minhas Metas fica dentro do DATACON: as vendas pagas da equipe entram lá sozinhas, e quem o Admin Master libera já entra, sem precisar desta marcação.</span>
    <span className="peq mut">A marcação abaixo é só para mandar também uma cópia para o app antigo do Minhas Metas, na NexumCell: nome, CPF, matrícula, loja e as quantidades e valores vendidos de cada vendedor e gerente. Nada sai do DATACON sem ela.</span>
    <label className="linha"><input type="checkbox" checked={!!st.usarPlataforma} onChange={async (e) => { const v = e.target.checked; try { await api('salvarIntegracaoMetas', { ativo: false, url: st.url || '', segredo: '', usarPlataforma: v }); toast(v ? 'Cópia para o app antigo autorizada' : 'Cópia para o app antigo desligada'); } catch (er: any) { toast(er.message, true); } setN(n + 1); }} /> Autorizo mandar a cópia para o app antigo (NexumCell)</label>
    {st.consentimento && <span className="peq mut">{st.consentimento.usarPlataforma ? 'Autorizado' : 'Desligado'} por {st.consentimento.nome} em {fmtData(st.consentimento.em)}.</span>}
    {st.ultimoEnvio ? <Aviso tipo={st.ultimoEnvio.ok ? 'ok' : 'erro'}>Último envio {fmtData(st.ultimoEnvio.em)} ({st.ultimoEnvio.mes}): {st.ultimoEnvio.mensagem}</Aviso> : <span className="peq mut">Ainda não houve envio.</span>}
    <div><BotaoAcao classe="btn sec" acao={async () => { const r = await api('enviarMinhasMetasAgora'); toast(r.mensagem, !r.ok); setN(n + 1); }}>Atualizar o Minhas Metas agora</BotaoAcao></div></div>;
  return <div className="card col"><b>Integração com o app Minhas Metas</b>
    {!st.plataforma && <Aviso tipo="alerta">O envio automático para todas as empresas ainda não foi ligado pela plataforma DATACON. Enquanto isso, dá para configurar aqui.</Aviso>}
    <span className="peq mut">Envia de hora em hora, assinado, o realizado do mês de cada vendedor e gerente (por CPF): aparelhos, capas, películas, acessórios e faturamento, só de vendas válidas e pagas. As pessoas precisam estar cadastradas no Minhas Metas com o mesmo CPF.</span>
    <div className="grade g3"><label className="linha"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ligada</label>
      <Campo rotulo="Endereço do servidor"><input className="inp" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://…/api/metas" /></Campo>
      <Campo rotulo={st.temSegredo ? 'Segredo (deixe vazio para manter)' : 'Segredo compartilhado'}><input className="inp" type="password" autoComplete="new-password" value={f.segredo} onChange={(e) => setF({ ...f, segredo: e.target.value })} /></Campo></div>
    {st.ultimoEnvio && <Aviso tipo={st.ultimoEnvio.ok ? 'ok' : 'erro'}>Último envio {fmtData(st.ultimoEnvio.em)} ({st.ultimoEnvio.mes}): {st.ultimoEnvio.mensagem}</Aviso>}
    <div className="linha"><BotaoAcao acao={async () => { await api('salvarIntegracaoMetas', f); toast('Integração salva'); setN(n + 1); }}>Salvar</BotaoAcao>
      {(st.ativo || st.usarPlataforma) && <BotaoAcao classe="btn sec" acao={async () => { const r = await api('enviarMinhasMetasAgora'); toast(r.mensagem, !r.ok); setN(n + 1); }}>Enviar agora</BotaoAcao>}</div></div>;
}

// ====================================================================================================== Campanhas

const SITU = (k: any) => k.status === 'CANCELADA' ? ['Cancelada', 'erro'] : k.status === 'ENCERRADA' ? ['Encerrada', ''] : Date.now() < k.de ? ['Agendada', 'azul'] : Date.now() > k.ate ? ['Aguardando encerramento', 'alerta'] : ['Em andamento', 'ok'];
const diasEntre = (a: number, b: number) => Math.max(0, Math.ceil((b - a) / 864e5));
const dataBr = (d: string) => d.split('-').reverse().join('/');
const fmtCrit = (k: any, v: number) => (k.criterio === 'faturamento' ? brl(v) : String(v));
const descCrit = (k: any) => `${CRIT[k.criterio] || k.criterio}${k.filtro?.categoria && !(k.criterio === 'aparelhos' && k.filtro.categoria === 'APARELHO') ? ` de ${CAT[k.filtro.categoria].toLowerCase()}` : ''}${k.filtro?.marca ? ` ${k.filtro.marca.charAt(0)}${k.filtro.marca.slice(1).toLowerCase()}` : ''}`;

function CartaoCampanha({ k, lojas, onClick }: { k: any; lojas: any[]; onClick: () => void }) {
  const s = useSessao(), [r, setR] = useState<any>(null), [tx, cls] = SITU(k), ativa = k.status === 'ATIVA' && Date.now() >= k.de;
  useEffect(() => { if (k.status !== 'CANCELADA') api('resultadoCampanha', { id: k.id }).then(setR).catch(() => null); }, [k.id]);
  const total = Math.max(1, k.ate - k.de), passou = Math.min(100, Math.max(0, ((Date.now() - k.de) / total) * 100)), faltam = diasEntre(Date.now(), k.ate);
  const lider = r?.classificacao?.[0], eu = r?.classificacao?.find((x: any) => x.id === s.user?.uid);
  return <div className={'camp-card ' + cls} onClick={onClick}>
    {k.imagem && <img src={k.imagem} alt="" style={{ width: 'calc(100% + 36px)', margin: '-18px -18px 4px', maxHeight: 180, objectFit: 'cover', borderRadius: '12px 12px 0 0' }} />}
    <div className="camp-topo"><div><b className="camp-nome">{k.nome}</b>{k.descricao && <div className="peq mut">{k.descricao}</div>}</div><span className={'selo ' + cls}>{tx}</span></div>
    <div className="camp-chips"><span>{descCrit(k)}</span><span>{k.participantes === 'LOJA' ? 'Lojas' : k.participantes === 'GERENTE' ? 'Gerentes' : 'Vendedores'}</span><span>{k.lojaIds?.length ? k.lojaIds.map((l: string) => lojas.find((x) => x.id === l)?.nome || l).join(', ') : 'Todas as lojas'}</span>{k.metaMinima > 0 && <span>Mínimo {fmtCrit(k, k.metaMinima)}</span>}</div>
    <div className="col" style={{ gap: 4 }}>
      <div className="linha entre peq"><span>{dataBr(k.dataDe)} a {dataBr(k.dataAte)}</span><b>{k.status !== 'ATIVA' ? '' : Date.now() < k.de ? `Começa em ${diasEntre(Date.now(), k.de)} dia(s)` : faltam ? `Faltam ${faltam} dia(s)` : 'Terminou'}</b></div>
      <div className="camp-tempo"><div style={{ width: `${k.status === 'ATIVA' ? passou : 100}%` }} /></div>
    </div>
    {k.premios?.length > 0 && <div className="camp-premios">{k.premios.slice(0, 3).map((p: any) => <div key={p.posicao}><span className="podio-medalha peq-m" style={{ background: MEDALHA[p.posicao - 1] || '#94A3B8' }}>{p.posicao}º</span><span>{p.descricao || brl(p.valor)}</span></div>)}</div>}
    {(ativa || k.status === 'ENCERRADA') && <div className="camp-lider">{!r ? <span className="peq mut">Apurando…</span> : !lider ? <span className="peq mut">Ninguém pontuou ainda.</span> : <>
      <span className="peq mut">{k.status === 'ENCERRADA' ? 'Campeão' : 'Liderando'}</span><b>{lider.nome}</b><span className="peq">{fmtCrit(k, lider.valor)}</span>
      {eu && <span className="selo azul" style={{ marginLeft: 'auto' }}>Você: {eu.posicao}º · {fmtCrit(k, eu.valor)}</span>}</>}</div>}
    {k.comissaoExtra && <span className="peq mut">Extra por venda: {k.comissaoExtra.calculo === 'PCT' ? `${k.comissaoExtra.valor}%` : `${brl(k.comissaoExtra.valor)}/un.`} em {CAT[k.comissaoExtra.categoria].toLowerCase()}{k.comissaoExtra.marca ? ` ${k.comissaoExtra.marca}` : ''}</span>}
  </div>;
}

export function Campanhas() {
  const s = useSessao(), toast = useToast(), lojas = useLojas() || [];
  const { itens } = useLista(query(T(s.tid!, 'campanhas'), orderBy('de', 'desc'), limit(100)), [s.tid]);
  const [f, setF] = useState<any>(null); const [ver, setVer] = useState<any>(null); const [aba, setAba] = useState('ATIVAS');
  const minhas = (itens || []).filter((k: any) => s.escopo === 'todas' || !k.lojaIds?.length || k.lojaIds.some((l: string) => (s.membro?.lojas || []).includes(l)));
  const adm = s.pode('campanhas.cadastrar'), agora = Date.now();
  const grupos: Record<string, any[]> = { ATIVAS: minhas.filter((k: any) => k.status === 'ATIVA' && agora >= k.de), PROXIMAS: minhas.filter((k: any) => k.status === 'ATIVA' && agora < k.de), ENCERRADAS: minhas.filter((k: any) => k.status !== 'ATIVA') };
  const premiosAtivos = grupos.ATIVAS.reduce((t, k) => t + (k.premios || []).reduce((a: number, p: any) => a + (Number(p.valor) || 0), 0), 0);
  const acabando = grupos.ATIVAS.filter((k) => k.ate - agora < 3 * 864e5 && k.ate > agora).length;
  const lista = grupos[aba];
  return <div className="col">
    <Topo titulo="Campanhas" sub="Desafios de vendas com período, regras e premiação. A classificação é apurada ao vivo e só contam vendas válidas e pagas dentro do período." acoes={adm && <button className="btn" onClick={() => setF({ nome: '', descricao: '', regras: '', de: hojeIso(), ate: hojeIso(), lojaIds: [], participantes: 'VENDEDOR', criterio: 'aparelhos', filtro: { categoria: '', marca: '' }, metaMinima: '', premios: [{ posicao: 1, descricao: '', valor: '' }, { posicao: 2, descricao: '', valor: '' }, { posicao: 3, descricao: '', valor: '' }], extra: false, comissaoExtra: { beneficiario: 'VENDEDOR', categoria: 'APARELHO', marca: '', calculo: 'FIXO', valor: '' } })}>Nova campanha</button>} />
    <div className="grade g4">
      <div className="card col camp-kpi"><span className="peq mut">Em andamento</span><b>{grupos.ATIVAS.length}</b></div>
      <div className="card col camp-kpi"><span className="peq mut">Terminam em até 3 dias</span><b>{acabando}</b></div>
      <div className="card col camp-kpi"><span className="peq mut">Agendadas</span><b>{grupos.PROXIMAS.length}</b></div>
      <div className="card col camp-kpi"><span className="peq mut">Prêmios em jogo</span><b>{brl(premiosAtivos)}</b></div>
    </div>
    <div className="abas" style={{ maxWidth: 480 }}>{[['ATIVAS', `Em andamento (${grupos.ATIVAS.length})`], ['PROXIMAS', `Agendadas (${grupos.PROXIMAS.length})`], ['ENCERRADAS', `Encerradas (${grupos.ENCERRADAS.length})`]].map(([k, t]) => <button key={k} className={aba === k ? 'on' : ''} onClick={() => setAba(k)}>{t}</button>)}</div>
    {!itens ? <Carregando /> : !lista.length ? <div className="card vazio">{aba === 'ATIVAS' ? 'Nenhuma campanha em andamento.' : aba === 'PROXIMAS' ? 'Nenhuma campanha agendada.' : 'Nenhuma campanha encerrada.'}{adm && aba !== 'ENCERRADAS' && <div style={{ marginTop: 8 }}><span className="peq">Crie uma em “Nova campanha”.</span></div>}</div>
      : <div className="grade g2">{lista.map((k: any) => <CartaoCampanha key={k.id} k={k} lojas={lojas} onClick={() => setVer(k)} />)}</div>}
    {ver && <DetalheCampanha k={ver} lojas={lojas} aoFechar={() => setVer(null)} aoEditar={() => { setF({ ...ver, de: ver.dataDe, ate: ver.dataAte, filtro: { categoria: ver.filtro?.categoria || '', marca: ver.filtro?.marca || '' }, extra: !!ver.comissaoExtra, comissaoExtra: ver.comissaoExtra || { beneficiario: 'VENDEDOR', categoria: 'APARELHO', marca: '', calculo: 'FIXO', valor: '' } }); setVer(null); }} />}
    {f && <Modal larga titulo={f.id ? 'Editar campanha' : 'Nova campanha'} aoFechar={() => setF(null)} rodape={<BotaoAcao acao={async () => { await api('salvarCampanha', { ...f, metaMinima: Number(f.metaMinima) || 0, premios: f.premios.map((p: any) => ({ ...p, valor: Number(p.valor) || 0 })), comissaoExtra: f.extra ? { ...f.comissaoExtra, valor: Number(f.comissaoExtra.valor) } : null }); toast('Campanha salva'); setF(null); }}>Salvar</BotaoAcao>}>
      <div className="col"><div className="sec-form">Identificação e período</div><div className="grade g3">
        <Campo rotulo="Nome"><input className="inp" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
        <Campo rotulo="De"><input className="inp" type="date" value={f.de} onChange={(e) => setF({ ...f, de: e.target.value })} /></Campo>
        <Campo rotulo="Até"><input className="inp" type="date" value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} /></Campo>
        <Campo rotulo="Quem disputa"><select className="inp" value={f.participantes} onChange={(e) => setF({ ...f, participantes: e.target.value })}><option value="VENDEDOR">Vendedores</option><option value="GERENTE">Gerentes</option><option value="LOJA">Lojas</option></select></Campo>
        <Campo rotulo="Critério"><select className="inp" value={f.criterio} onChange={(e) => setF({ ...f, criterio: e.target.value })}>{[['aparelhos', 'Quantidade de aparelhos'], ['faturamento', 'Faturamento (R$)'], ['acessorios', 'Capas, películas e acessórios (qtd)'], ['capas', 'Capas'], ['peliculas', 'Películas']].map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
        <Campo rotulo="Mínimo para ganhar prêmio"><input className="inp" type="number" value={f.metaMinima} onChange={(e) => setF({ ...f, metaMinima: e.target.value })} /></Campo>
        <Campo rotulo="Só estes produtos"><select className="inp" value={f.filtro.categoria} onChange={(e) => setF({ ...f, filtro: { ...f.filtro, categoria: e.target.value } })}><option value="">Todos</option>{Object.entries(CAT).filter(([k]) => k !== 'TODAS').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
        <Campo rotulo="Só esta marca"><input className="inp" value={f.filtro.marca} onChange={(e) => setF({ ...f, filtro: { ...f.filtro, marca: e.target.value } })} placeholder="Ex.: Motorola" /></Campo>
        <Campo rotulo="Lojas"><select className="inp" multiple style={{ height: 70 }} value={f.lojaIds} onChange={(e) => setF({ ...f, lojaIds: [...e.target.selectedOptions].map((o) => o.value) })}>{lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo>
      </div>
      <span className="peq mut">Sem loja marcada, vale para todas. Segure Ctrl para marcar mais de uma.</span>
      <div className="sec-form">Comunicação</div>
      <div className="linha" style={{ gap: 12, alignItems: 'flex-start' }}>{f.imagem ? <img src={f.imagem} alt="Arte da campanha" style={{ maxHeight: 140, maxWidth: 260, borderRadius: 10, border: '1px solid var(--linha)' }} /> : <div className="vazio2" style={{ padding: 16, border: '1.5px dashed var(--linha)', borderRadius: 12, minWidth: 220 }}><ImageIcon /><span className="peq">Sem imagem</span></div>}
        <div className="col" style={{ gap: 6 }}><b className="peq">Arte da campanha (opcional)</b><span className="peq mut">Aparece no início do sistema dos gerentes e vendedores das lojas participantes.</span>
          <div className="linha"><label className="btn sec sm">Anexar imagem<input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={async (e) => { const a = e.target.files?.[0]; e.target.value = ''; if (!a) return; const img = new Image(); img.src = URL.createObjectURL(a); await img.decode(); const k2 = Math.min(1, 1200 / img.width), c = document.createElement('canvas'); c.width = Math.round(img.width * k2); c.height = Math.round(img.height * k2); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); setF({ ...f, imagem: c.toDataURL('image/jpeg', .82) }); }} /></label>{f.imagem && <button className="btn sec sm" onClick={() => setF({ ...f, imagem: null })}>Tirar</button>}</div></div></div>
      <Campo rotulo="Descrição"><input className="inp" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Campo>
      <Campo rotulo="Regras (texto que a equipe vê)"><textarea className="inp" rows={3} value={f.regras} onChange={(e) => setF({ ...f, regras: e.target.value })} /></Campo>
      <div className="sec-form">Premiação</div>{f.premios.map((p: any, i: number) => <div key={i} className="linha"><input className="inp" type="number" style={{ width: 80 }} value={p.posicao} onChange={(e) => setF({ ...f, premios: f.premios.map((x: any, k: number) => (k === i ? { ...x, posicao: e.target.value } : x)) })} />º lugar
        <input className="inp" style={{ flex: 1 }} placeholder="Descrição do prêmio" value={p.descricao} onChange={(e) => setF({ ...f, premios: f.premios.map((x: any, k: number) => (k === i ? { ...x, descricao: e.target.value } : x)) })} />
        <input className="inp" type="number" style={{ width: 120 }} placeholder="Valor (R$)" value={p.valor} onChange={(e) => setF({ ...f, premios: f.premios.map((x: any, k: number) => (k === i ? { ...x, valor: e.target.value } : x)) })} />
        <button className="btn sec sm" onClick={() => setF({ ...f, premios: f.premios.filter((_: any, k: number) => k !== i) })}>Tirar</button></div>)}
      <div><button className="btn sec sm" onClick={() => setF({ ...f, premios: [...f.premios, { posicao: f.premios.length + 1, descricao: '', valor: '' }] })}>Adicionar posição</button></div>
      <span className="peq mut">Os premiados recebem os parabéns pelo sistema quando a campanha é encerrada.</span>
      <div className="sec-form">Bônus durante a campanha (opcional)</div><label className="linha"><input type="checkbox" checked={f.extra} onChange={(e) => setF({ ...f, extra: e.target.checked })} /> Pagar um valor extra por venda durante a campanha</label>
      {f.extra && <div className="grade g4">
        <select className="inp" value={f.comissaoExtra.beneficiario} onChange={(e) => setF({ ...f, comissaoExtra: { ...f.comissaoExtra, beneficiario: e.target.value } })}><option value="VENDEDOR">Vendedor</option><option value="GERENTE">Gerente</option></select>
        <select className="inp" value={f.comissaoExtra.categoria} onChange={(e) => setF({ ...f, comissaoExtra: { ...f.comissaoExtra, categoria: e.target.value } })}>{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="inp" value={f.comissaoExtra.calculo} onChange={(e) => setF({ ...f, comissaoExtra: { ...f.comissaoExtra, calculo: e.target.value } })}><option value="FIXO">R$ por unidade</option><option value="PCT">% do valor</option></select>
        <input className="inp" type="number" step="0.01" placeholder="Valor" value={f.comissaoExtra.valor} onChange={(e) => setF({ ...f, comissaoExtra: { ...f.comissaoExtra, valor: e.target.value } })} />
        <input className="inp" placeholder="Marca (opcional)" value={f.comissaoExtra.marca || ''} onChange={(e) => setF({ ...f, comissaoExtra: { ...f.comissaoExtra, marca: e.target.value } })} /></div>}
      </div></Modal>}
  </div>;
}

function DetalheCampanha({ k, lojas, aoFechar, aoEditar }: { k: any; lojas: any[]; aoFechar: () => void; aoEditar: () => void }) {
  const s = useSessao(), toast = useToast(); const [r, setR] = useState<any>(null);
  useEffect(() => { api('resultadoCampanha', { id: k.id }).then(setR).catch((e) => toast(e.message, true)); }, [k.id]);
  const adm = s.pode('campanhas.cadastrar'), fmt = (v: number) => fmtCrit(k, v), [tx, cls] = SITU(k);
  const lider = r?.classificacao?.[0]?.valor || 1;
  const relatorio = (modo: 'imprimir' | 'baixar') => entregarPdf(pdfRelatorio({ empresa: s.empresa!.nome, titulo: `Campanha ${k.nome}`, emitidoPor: s.membro?.nome, sub: `${dataBr(k.dataDe)} a ${dataBr(k.dataAte)} · ${descCrit(k)} · ${tx}`,
    colunas: [{ t: 'Posição', w: 10 }, { t: 'Participante', w: 40 }, { t: CRIT[k.criterio] || 'Resultado', w: 20, dir: true }, { t: 'Prêmio', w: 26 }],
    linhas: (r?.classificacao || []).map((x: any) => [`${x.posicao}º`, x.nome, fmt(x.valor), x.premio ? x.premio.descricao || brl(x.premio.valor) : '']) }), `campanha-${k.nome}`, modo);
  return <Modal larga titulo={k.nome} aoFechar={aoFechar} rodape={<>
    <BotoesRelatorio gerar={relatorio} desabilitado={!r} />
    {adm && k.status === 'ATIVA' && <>
      <BotaoAcao classe="btn perigo" acao={async () => { const m = prompt('Motivo do cancelamento:'); if (m) { await api('encerrarCampanha', { id: k.id, cancelar: true, motivo: m }); aoFechar(); } }}>Cancelar</BotaoAcao>
      <button className="btn sec" onClick={aoEditar}>Editar</button>
      {Date.now() > k.ate && <BotaoAcao confirmar="Encerrar e premiar? O resultado fica congelado e os premiados recebem os parabéns." acao={async () => { await api('encerrarCampanha', { id: k.id }); toast('Campanha encerrada'); aoFechar(); }}>Encerrar e premiar</BotaoAcao>}</>}</>}>
    <div className="col">
      <div className="camp-hero"><div><span className={'selo ' + cls}>{tx}</span><div className="peq" style={{ marginTop: 6 }}>{dataBr(k.dataDe)} a {dataBr(k.dataAte)} · {descCrit(k)} · {k.lojaIds?.length ? k.lojaIds.map((l: string) => lojas.find((x) => x.id === l)?.nome || l).join(', ') : 'todas as lojas'}</div>{k.descricao && <p style={{ margin: '6px 0 0' }}>{k.descricao}</p>}</div>
        {k.premios?.length > 0 && <div className="camp-premios">{k.premios.map((p: any) => <div key={p.posicao}><span className="podio-medalha peq-m" style={{ background: MEDALHA[p.posicao - 1] || '#94A3B8' }}>{p.posicao}º</span><span>{p.descricao || brl(p.valor)}</span></div>)}</div>}</div>
      {k.regras && <div><div className="sec-form">Regras</div><div className="peq" style={{ whiteSpace: 'pre-wrap' }}>{k.regras}</div></div>}
      <div className="sec-form">{r?.encerrada ? 'Resultado final' : 'Classificação ao vivo'}</div>
      {!r ? <Carregando /> : !r.classificacao.length ? <div className="vazio">Ninguém pontuou ainda.</div> : <>
        <Podio itens={r.classificacao} fmt={fmt} premios={k.premios} eu={s.user?.uid} />
        <table className="tab"><thead><tr><th>Posição</th><th>Participante</th><th style={{ width: '35%' }}>Desempenho</th><th style={{ textAlign: 'right' }}>Resultado</th><th>Prêmio</th></tr></thead><tbody>
          {r.classificacao.map((x: any) => <tr key={x.id} style={x.id === s.user?.uid ? { background: '#EEF3FF' } : undefined}><td><b>{x.posicao}º</b></td><td>{x.nome}{x.id === s.user?.uid ? ' (você)' : ''}</td>
            <td><div style={{ height: 8, borderRadius: 4, background: 'var(--linha2)' }}><div style={{ height: 8, borderRadius: 4, width: `${Math.max(2, (x.valor / lider) * 100)}%`, background: MEDALHA[x.posicao - 1] || '#257de0' }} /></div>{k.metaMinima > 0 && x.valor < k.metaMinima && <span className="peq mut">faltam {fmt(k.metaMinima - x.valor)} para o mínimo</span>}</td>
            <td style={{ textAlign: 'right' }}><b>{fmt(x.valor)}</b></td><td>{x.premio ? <span className="podio-premio">{x.premio.descricao || brl(x.premio.valor)}</span> : '—'}</td></tr>)}
        </tbody></table></>}
    </div></Modal>;
}

// ====================================================================================================== Ranking

const MEDALHA = ['#D4A017', '#94A3B8', '#B86B2B'];
const CRIT_PREMIO: Record<string, string> = { aparelhos: 'Quantidade de aparelhos', faturamento: 'Faturamento total (R$)', aparelhosValor: 'Faturamento de aparelhos (R$)', acessorios: 'Capas, películas e acessórios', capas: 'Capas', peliculas: 'Películas' };
const premioTxt = (p: any) => (p ? [p.valor > 0 ? brl(p.valor) : '', p.descricao].filter(Boolean).join(' · ') : '');

function Podio({ itens, fmt, premios, eu }: { itens: any[]; fmt: (v: number) => string; premios?: any[]; eu?: string }) {
  const top = [itens[1], itens[0], itens[2]];
  return <div className="podio">{top.map((x, k) => { if (!x) return <div key={k} />; const pos = x.posicao, alt = pos === 1 ? 150 : pos === 2 ? 118 : 96, pr = premios?.find((p) => p.posicao === pos);
    return <div key={x.id} className="podio-col">
      <div className="podio-medalha" style={{ background: MEDALHA[pos - 1] || '#CBD5E1' }}>{pos}º</div>
      <b className="podio-nome">{x.nome}{x.id === eu ? ' (você)' : ''}</b>
      <span className="podio-valor">{fmt(x.valor)}</span>
      {pr && premioTxt(pr) && <span className="podio-premio">Prêmio: {premioTxt(pr)}</span>}
      <div className="podio-base" style={{ height: alt, background: `linear-gradient(180deg, ${MEDALHA[pos - 1]}, ${MEDALHA[pos - 1]}CC)` }}>{pos}</div>
    </div>; })}</div>;
}

export function RankingPag() {
  const s = useSessao(), toast = useToast(), lojas = useLojas() || [];
  const [p, setP] = useState({ periodo: 'MES', criterio: 'aparelhos', entidade: 'VENDEDOR', data: hojeIso(), lojaId: '' }); const [r, setR] = useState<any>(null);
  const [pr, setPr] = useState<any>(null), [n, setN] = useState(0), [edit, setEdit] = useState<any>(null);
  useEffect(() => { setR(null); api('ranking', { ...p, lojaId: p.lojaId || null }).then(setR).catch((e) => toast(e.message, true)); }, [p]);
  useEffect(() => { api('statusPremiacaoRanking').then(setPr).catch(() => setPr(false)); }, [n]);
  const fmt = (v: number) => (p.criterio === 'faturamento' ? brl(v) : p.criterio === 'desempenho' ? `${String(v).replace('.', ',')}%` : String(v));
  const cfg = pr?.config, mostraPremio = cfg?.ativo && p.periodo === 'MES' && p.criterio === cfg.criterio && p.entidade === cfg.entidade && p.data.slice(0, 7) === hojeIso().slice(0, 7);
  const titulo = r ? `${CRIT[r.criterio]} · ${fmtData(r.de).slice(0, 10)}${r.periodo !== 'DIA' ? ` a ${fmtData(r.ate).slice(0, 10)}` : ''}` : '';
  const relatorio = (modo: 'imprimir' | 'baixar') => entregarPdf(pdfRelatorio({ empresa: s.empresa!.nome, titulo: 'Ranking', emitidoPor: s.membro?.nome, sub: `${titulo} · ${p.entidade === 'VENDEDOR' ? 'Vendedores' : p.entidade === 'GERENTE' ? 'Gerentes' : 'Lojas'} · ${p.lojaId ? lojas.find((l) => l.id === p.lojaId)?.nome : 'todas as lojas'}`,
    colunas: [{ t: 'Posição', w: 10 }, { t: 'Nome', w: 50 }, { t: CRIT[p.criterio], w: 22, dir: true }], linhas: (r?.classificacao || []).map((x: any) => [`${x.posicao}º`, x.nome, fmt(x.valor)]) }), `ranking-${p.periodo.toLowerCase()}-${p.data}`, modo);
  return <div className="col">
    <Topo titulo="Ranking" sub="Diário, semanal e mensal. Só vendas válidas e pagas. Visível só para o administrador e os gerentes." acoes={<BotoesRelatorio gerar={relatorio} desabilitado={!r?.classificacao?.length} />} />
    <div className="card col" style={{ gap: 10 }}>
      <div className="abas" style={{ maxWidth: 360 }}>{[['DIA', 'Hoje'], ['SEMANA', 'Semana'], ['MES', 'Mês']].map(([k, t]) => <button key={k} className={p.periodo === k ? 'on' : ''} onClick={() => setP({ ...p, periodo: k, criterio: k !== 'MES' && ['metas', 'desempenho'].includes(p.criterio) ? 'aparelhos' : p.criterio })}>{t}</button>)}</div>
      <div className="linha" style={{ flexWrap: 'wrap' }}>
        <select className="inp" style={{ width: 'auto' }} value={p.criterio} onChange={(e) => setP({ ...p, criterio: e.target.value })}>{Object.entries(CRIT).filter(([k]) => !['metas', 'desempenho'].includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="inp" style={{ width: 'auto' }} value={p.entidade} onChange={(e) => setP({ ...p, entidade: e.target.value })}><option value="VENDEDOR">Vendedores</option><option value="GERENTE">Gerentes</option><option value="LOJA">Lojas</option></select>
        <select className="inp" style={{ width: 'auto' }} value={p.lojaId} onChange={(e) => setP({ ...p, lojaId: e.target.value })}><option value="">{s.escopo === 'todas' ? 'Todas as lojas' : 'Minhas lojas'}</option>{lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select>
        <input className="inp" type="date" style={{ width: 'auto' }} value={p.data} onChange={(e) => setP({ ...p, data: e.target.value })} />
      </div>
    </div>
    {!r ? <Carregando /> : !r.classificacao.length ? <div className="card vazio">Sem vendas no período.</div> : <div className="card col">
      <b>{titulo}</b>
      <Podio itens={r.classificacao} fmt={fmt} premios={mostraPremio ? cfg.premios : undefined} eu={s.user?.uid} />
      {r.classificacao.length > 3 && <Ranking titulo="Demais posições" itens={r.classificacao.slice(3).map((x: any) => ({ nome: `${x.posicao}º ${x.nome}${x.id === s.user!.uid ? ' (você)' : ''}`, total: x.valor }))} formato={fmt} />}
    </div>}
    {pr && <div className="card col">
      <div className="linha entre"><div><b>Premiação do mês</b><div className="peq mut">{cfg.ativo ? `Ligada: no dia 1º o DATACON fecha o ranking do mês anterior (${(CRIT_PREMIO[cfg.criterio] || cfg.criterio).toLowerCase()}, ${cfg.entidade === 'GERENTE' ? 'gerentes' : 'vendedores'}) e manda os parabéns e o prêmio extra para o 1º, o 2º e o 3º colocados, por notificação e e-mail.` : 'Desligada. Ligue para premiar automaticamente o 1º, o 2º e o 3º colocados de cada mês.'}</div></div>
        {pr.podeEditar && <button className="btn sec" onClick={() => setEdit({ ...cfg, premios: [0, 1, 2].map((i) => cfg.premios[i] || { posicao: i + 1, descricao: '', valor: '' }) })}>Configurar</button>}</div>
      {cfg.ativo && <div className="grade g3">{cfg.premios.map((x: any) => <div key={x.posicao} className="premio-card"><span className="podio-medalha peq-m" style={{ background: MEDALHA[x.posicao - 1] }}>{x.posicao}º</span><div><b>{premioTxt(x) || '—'}</b><div className="peq mut">{x.posicao}º lugar</div></div></div>)}</div>}
      {pr.podeEditar && !pr.historico.some((h: any) => h.mes === pr.mesAnterior) && <div><BotaoAcao classe="btn sec" confirmar={`Fechar o ranking de ${mesNome(pr.mesAnterior)} agora e mandar os parabéns aos 3 primeiros?`} acao={async () => { const x = await api('fecharRankingAgora', { mes: pr.mesAnterior }); toast(x.vencedores?.length ? 'Ranking fechado e parabéns enviados.' : 'Ranking fechado: ninguém pontuou.'); setN(n + 1); }}>Fechar {mesNome(pr.mesAnterior)} agora</BotaoAcao></div>}
      {pr.historico.length > 0 && <><b style={{ marginTop: 6 }}>Premiados</b>
        <div className="rolagem"><table className="tab"><thead><tr><th>Mês</th><th>Colocação</th><th>Prêmio</th><th>Situação</th></tr></thead><tbody>
          {pr.historico.map((h: any) => !h.vencedores.length ? <tr key={h.mes}><td>{mesNome(h.mes)}</td><td colSpan={3} className="mut">Ninguém pontuou.</td></tr> : h.vencedores.map((v: any, k: number) => <tr key={h.mes + v.posicao}>
            {k === 0 && <td rowSpan={h.vencedores.length}><b>{mesNome(h.mes)}</b><div className="peq mut">{h.criterioNome}</div></td>}
            <td><span className="podio-medalha peq-m" style={{ background: MEDALHA[v.posicao - 1] }}>{v.posicao}º</span> {v.nome} <span className="peq mut">· {v.valorTxt}</span></td>
            <td>{premioTxt(v.premio) || '—'}</td>
            <td>{!v.premio ? '—' : v.pago ? <span className="selo ok">Pago</span> : pr.podeEditar ? <BotaoAcao classe="btn sec sm" confirmar={`Confirmar que o prêmio de ${v.nome} foi pago?`} acao={async () => { await api('marcarPremioPago', { mes: h.mes, posicao: v.posicao }); setN(n + 1); }}>Marcar como pago</BotaoAcao> : <span className="selo alerta">A pagar</span>}</td></tr>))}
        </tbody></table></div></>}
    </div>}
    {edit && <Modal titulo="Premiação do mês" aoFechar={() => setEdit(null)} rodape={<BotaoAcao acao={async () => { await api('salvarPremiacaoRanking', { ...edit, premios: edit.premios.map((x: any) => ({ ...x, valor: Number(x.valor) || 0 })) }); toast('Premiação salva'); setEdit(null); setN(n + 1); }}>Salvar</BotaoAcao>}>
      <div className="col">
        <label className="linha"><input type="checkbox" checked={edit.ativo} onChange={(e) => setEdit({ ...edit, ativo: e.target.checked })} /> <b>Premiar automaticamente o 1º, o 2º e o 3º de cada mês</b></label>
        <div className="grade g2">
          <Campo rotulo="Critério"><select className="inp" value={edit.criterio} onChange={(e) => setEdit({ ...edit, criterio: e.target.value })}>{Object.entries(CRIT_PREMIO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
          <Campo rotulo="Quem disputa"><select className="inp" value={edit.entidade} onChange={(e) => setEdit({ ...edit, entidade: e.target.value })}><option value="VENDEDOR">Vendedores</option><option value="GERENTE">Gerentes</option></select></Campo>
          <Campo rotulo="Mínimo para ser premiado (opcional)"><input className="inp" type="number" value={edit.minimo || ''} onChange={(e) => setEdit({ ...edit, minimo: e.target.value })} /></Campo>
        </div>
        {edit.premios.map((x: any, i: number) => <div key={i} className="linha"><span className="podio-medalha peq-m" style={{ background: MEDALHA[i] }}>{i + 1}º</span>
          <input className="inp" type="number" style={{ width: 130 }} placeholder="Valor (R$)" value={x.valor} onChange={(e) => setEdit({ ...edit, premios: edit.premios.map((y: any, k: number) => (k === i ? { ...y, valor: e.target.value } : y)) })} />
          <input className="inp" style={{ flex: 1 }} placeholder="Ou descreva o prêmio (ex.: folga, fone de ouvido)" value={x.descricao} onChange={(e) => setEdit({ ...edit, premios: edit.premios.map((y: any, k: number) => (k === i ? { ...y, descricao: e.target.value } : y)) })} /></div>)}
        <Campo rotulo="Mensagem junto dos parabéns (opcional)"><textarea className="inp" rows={2} maxLength={300} value={edit.mensagem} onChange={(e) => setEdit({ ...edit, mensagem: e.target.value })} placeholder="Ex.: O prêmio é pago junto com o salário." /></Campo>
      </div></Modal>}
  </div>;
}

/** Início do gerente e do vendedor: campanhas em andamento das lojas deles, com a arte. */
export function CampanhasDaLoja() {
  const s = useSessao(), nav = useNavigate();
  const { itens } = useLista(s.pode('campanhas.ver') ? query(T(s.tid!, 'campanhas'), where('status', '==', 'ATIVA'), limit(30)) : null, [s.tid]);
  const agora = Date.now(), minhas = (itens || []).filter((k: any) => agora >= k.de && agora <= k.ate && (s.escopo === 'todas' || !k.lojaIds?.length || k.lojaIds.some((l: string) => (s.membro?.lojas || []).includes(l))));
  if (!minhas.length) return null;
  return <div className="col" style={{ gap: 8 }}><div className="secao"><h2>Campanhas da sua loja</h2><button className="btn sec sm" onClick={() => nav('/app/campanhas')}>Ver todas</button></div>
    <div className="grade g3">{minhas.slice(0, 3).map((k: any) => <button key={k.id} className="card col" style={{ padding: 0, overflow: 'hidden', textAlign: 'left', cursor: 'pointer', gap: 0 }} onClick={() => nav('/app/campanhas')}>
      {k.imagem && <img src={k.imagem} alt="" style={{ width: '100%', maxHeight: 160, objectFit: 'cover' }} />}
      <div style={{ padding: 14 }}><b>{k.nome}</b>{k.descricao && <div className="peq mut">{k.descricao}</div>}<div className="peq" style={{ marginTop: 6 }}>Até {dataBr(k.dataAte)}</div></div></button>)}</div></div>;
}
