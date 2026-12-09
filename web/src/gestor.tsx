/**
 * DATACON Gestor: app de celular do administrador e do gerente da loja (instalável na tela inicial).
 * Só três coisas, rápidas: chat com o SOLUTION, vendas do dia da loja e o caixa (abrir e fechar o caixa
 * que ficou aberto). Quem tem mais de uma loja escolhe a loja antes de entrar.
 */
import { useEffect, useMemo, useState } from 'react';
import { collection, query, where, orderBy, limit } from 'firebase/firestore';
import { Store, LifeBuoy, Receipt, Wallet, LogOut, ChevronRight, Lock, Unlock, RefreshCw, TrendingUp, Clock, Check, ArrowLeftRight } from 'lucide-react';
import { db, api } from './fb';
import { useSessao } from './sessao';
import { useLista } from './dados';
import { useLojas } from './empresa/paginas';
import ChatSuporte from './empresa/chat';
import { Modal, Campo, BotaoAcao, Aviso, brl, useToast } from './ui';
import { esperadoCaixa } from '@nucleo/financeiro';
import { PORTAL } from './portal';

const T = (tid: string, c: string) => collection(db, 'tenants', tid, c);
const FORMA: Record<string, string> = { DINHEIRO: 'Dinheiro', PIX: 'PIX', DEBITO: 'Débito', CREDITO: 'Crédito', FINANCIAMENTO: 'Financiamento', CREDITO_TROCA: 'Crédito de troca' };
const ST: Record<string, [string, string]> = { PAGA: ['Paga', 'ok'], AGUARDANDO_PAGAMENTO: ['Aguardando pagamento', 'alerta'], DESCONTO_PENDENTE: ['Desconto pendente', 'alerta'], CANCELADA: ['Cancelada', 'erro'], DEVOLVIDA: ['Devolvida', 'erro'], DEVOLVIDA_PARCIAL: ['Devolução parcial', 'alerta'], ORCAMENTO: ['Orçamento', ''], RESERVA_VENCIDA: ['Reserva vencida', 'alerta'] };
const CHAVE = 'dc.gestor.loja';
const hora = (ms?: number) => (ms ? new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');
const num = (v: string) => Number(String(v || '').replace(/\./g, '').replace(',', '.')) || 0;

export default function Gestor() {
  const s = useSessao(), lojas = useLojas(), [lojaId, setLojaId] = useState<string>(() => { try { return localStorage.getItem(CHAVE) || ''; } catch { return ''; } });
  // link direto para o chat: .../gestor/solution (ou /gestor/caixa) já abre na aba certa
  const [aba, setAba] = useState<'hoje' | 'caixa' | 'solution'>(() => (location.pathname.endsWith('/solution') ? 'solution' : location.pathname.endsWith('/caixa') ? 'caixa' : 'hoje'));
  useEffect(() => { document.title = 'DATACON Gestor'; }, []);
  const papel = s.membro?.papel || '';
  // Admin Master: abre o Gestor na Empresa de teste com o perfil deste portal (administrador ou gerente)
  const [teste, setTeste] = useState('');
  useEffect(() => {
    if (!s.plat || ['ADMIN', 'GERENTE'].includes(papel) || teste) return;
    setTeste('abrindo');
    api('entrarEmpresaTeste', { papel: PORTAL === 'gerente' ? 'GERENTE' : 'ADMIN' }).then(() => s.recarregar()).catch((e: any) => setTeste(e?.message || 'Não foi possível abrir a Empresa de teste.'));
  }, [s.plat, papel]);
  if (s.plat && !['ADMIN', 'GERENTE'].includes(papel)) return <div className="gs-tela gs-centro"><Marca />{teste && teste !== 'abrindo' ? <><Aviso tipo="erro">{teste}</Aviso><button className="btn" onClick={() => location.reload()}>Tentar de novo</button></> : <p className="mut">Abrindo a Empresa de teste…</p>}</div>;
  if (!['ADMIN', 'GERENTE'].includes(papel)) return <div className="gs-tela gs-centro"><Marca /><Aviso tipo="alerta">O DATACON Gestor é do administrador e do gerente da loja.</Aviso><button className="btn sec" onClick={() => s.sair()}>Sair</button></div>;
  if (!lojas) return <div className="gs-tela gs-centro"><Marca /><p className="mut">Carregando as suas lojas…</p></div>;
  const ativas = lojas.filter((l: any) => l.situacao === 'ATIVA'), loja = ativas.find((l: any) => l.id === lojaId) || (ativas.length === 1 ? ativas[0] : null);
  const escolher = (id: string) => { setLojaId(id); try { localStorage.setItem(CHAVE, id); } catch { /* sem armazenamento */ } };
  if (!loja) return <div className="gs-tela"><div className="gs-escolha"><Marca /><h1>Escolha a loja</h1><p className="mut">Você tem {ativas.length} lojas. O app mostra as vendas e o caixa da loja escolhida; dá para trocar depois.</p>
    <div className="col" style={{ gap: 10 }}>{ativas.map((l: any) => <button key={l.id} className="gs-loja" onClick={() => escolher(l.id)}><span className="gs-ic"><Store size={22} /></span><span style={{ flex: 1, textAlign: 'left' }}><b>{l.nome}</b><small>{l.codigo}{l.endereco?.cidade ? ` · ${l.endereco.cidade}/${l.endereco.uf}` : ''}</small></span><ChevronRight size={20} /></button>)}
      {!ativas.length && <Aviso tipo="alerta">Nenhuma loja ativa liberada para você.</Aviso>}</div>
    <button className="btn sec" style={{ marginTop: 18 }} onClick={() => s.sair()}><LogOut size={16} />Sair</button></div></div>;
  return <div className="gs-tela">
    <header className="gs-topo"><div className="gs-marca"><b>DATACON</b><span>Gestor</span></div>
      <button className="gs-loja-bt" onClick={() => ativas.length > 1 && escolher('')} disabled={ativas.length < 2}><Store size={15} /><span>{loja.nome}</span>{ativas.length > 1 && <ArrowLeftRight size={14} />}</button>
      <button className="gs-sair" aria-label="Sair" title="Sair" onClick={() => s.sair()}><LogOut size={18} /></button></header>
    <main className="gs-corpo">{aba === 'hoje' && <Hoje loja={loja} />}{aba === 'caixa' && <Caixas loja={loja} />}{aba === 'solution' && <div className="gs-chat"><ChatSuporte embutido /></div>}</main>
    <nav className="gs-abas">{([['hoje', 'Vendas do dia', <Receipt key="r" />], ['caixa', 'Caixa', <Wallet key="w" />], ['solution', 'SOLUTION', <LifeBuoy key="l" />]] as const).map(([k, t, ic]) => <button key={k} className={aba === k ? 'on' : ''} onClick={() => setAba(k)}>{ic}<span>{t}</span></button>)}</nav>
  </div>;
}

function Marca() { return <div className="gs-marca grande"><b>DATACON</b><span>Gestor</span></div>; }

/** Vendas do dia da loja, ao vivo. */
function Hoje({ loja }: { loja: any }) {
  const s = useSessao(), ini = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }, []);
  const q = useMemo(() => query(T(s.tid!, 'vendas'), where('lojaId', '==', loja.id), where('criadoEm', '>=', ini), orderBy('criadoEm', 'desc'), limit(400)), [loja.id, ini]);
  const { itens, erro } = useLista(q, [q]) as any;
  const l: any[] = itens || [], pagas = l.filter((v) => ['PAGA', 'DEVOLVIDA_PARCIAL'].includes(v.status)), abertas = l.filter((v) => ['AGUARDANDO_PAGAMENTO', 'DESCONTO_PENDENTE'].includes(v.status));
  const fat = pagas.reduce((a, v) => a + (Number(v.total) || 0), 0), formas = new Map<string, number>();
  pagas.forEach((v) => (v.pagamentos || []).forEach((p: any) => formas.set(p.forma, (formas.get(p.forma) || 0) + (Number(p.valor) || 0))));
  const vend = new Map<string, { n: number; t: number }>(); pagas.forEach((v) => { const k = v.vendedorNome || '—', x = vend.get(k) || { n: 0, t: 0 }; x.n++; x.t += Number(v.total) || 0; vend.set(k, x); });
  if (erro) return <Aviso tipo="erro">Não deu para carregar as vendas: {String(erro.message || erro)}</Aviso>;
  return <div className="col" style={{ gap: 12 }}>
    <div className="gs-hero"><small>Faturamento de hoje · {loja.nome}</small><b>{itens ? brl(fat) : '…'}</b><span>{pagas.length} venda(s) paga(s){pagas.length ? ` · ticket médio ${brl(fat / pagas.length)}` : ''}</span></div>
    <div className="gs-kpis"><div><TrendingUp size={18} /><b>{pagas.length}</b><span>pagas</span></div><div className={abertas.length ? 'alerta' : ''}><Clock size={18} /><b>{abertas.length}</b><span>aguardando</span></div><div className={l.some((v) => v.status === 'CANCELADA') ? 'erro' : ''}><Receipt size={18} /><b>{l.filter((v) => v.status === 'CANCELADA').length}</b><span>canceladas</span></div></div>
    {formas.size > 0 && <div className="card col" style={{ gap: 8 }}><b>Por forma de pagamento</b>{[...formas.entries()].sort((a, b) => b[1] - a[1]).map(([f, v]) => <div key={f} className="gs-barra"><span>{FORMA[f] || f}</span><i style={{ width: `${Math.max(4, (v / Math.max(1, fat)) * 100)}%` }} /><b>{brl(v)}</b></div>)}</div>}
    {vend.size > 0 && <div className="card col" style={{ gap: 6 }}><b>Por vendedor</b>{[...vend.entries()].sort((a, b) => b[1].t - a[1].t).map(([k, x]) => <div key={k} className="linha entre peq"><span>{k} · {x.n} venda(s)</span><b>{brl(x.t)}</b></div>)}</div>}
    <div className="card col" style={{ gap: 0, padding: 0 }}><b style={{ padding: '12px 14px' }}>Vendas de hoje</b>
      {!itens ? <p className="mut" style={{ padding: 14 }}>Carregando…</p> : !l.length ? <p className="mut" style={{ padding: '0 14px 14px' }}>Nenhuma venda hoje ainda.</p> :
        l.slice(0, 60).map((v) => <div key={v.id} className="gs-venda"><div><b className="mono">{v.protocolo}</b><small>{hora(v.criadoEm)} · {v.vendedorNome || '—'}{v.cliente?.nome ? ` · ${v.cliente.nome}` : ''}</small></div><div style={{ textAlign: 'right' }}><b>{brl(v.total)}</b><span className={'selo ' + (ST[v.status]?.[1] || '')}>{ST[v.status]?.[0] || v.status}</span></div></div>)}</div>
  </div>;
}

/** Caixas da loja: abrir e fechar o caixa que ficou aberto. */
function Caixas({ loja }: { loja: any }) {
  const s = useSessao(), toast = useToast(), [abrir, setAbrir] = useState(false), [fechar, setFechar] = useState<any>(null), [valor, setValor] = useState(''), [n, setN] = useState(0);
  const q = useMemo(() => query(T(s.tid!, 'caixas'), where('lojaId', '==', loja.id), where('status', '==', 'ABERTO'), limit(10)), [loja.id, n]);
  const { itens } = useLista(q, [q]) as any;
  const cxs: any[] = itens || [];
  return <div className="col" style={{ gap: 12 }}>
    <div className="linha entre"><div><b style={{ fontSize: 17 }}>Caixa da loja</b><div className="peq mut">{loja.nome}</div></div><button className="btn sec sm" onClick={() => setN(n + 1)}><RefreshCw size={14} />Atualizar</button></div>
    {!itens ? <p className="mut">Carregando…</p> : !cxs.length ? <div className="card gs-vazio"><Lock size={30} /><b>Nenhum caixa aberto</b><span>Se a loja precisa vender e ninguém abriu o caixa, abra por aqui.</span><button className="btn" onClick={() => { setValor(''); setAbrir(true); }}><Unlock size={16} />Abrir caixa</button></div>
      : cxs.map((c) => <CaixaCartao key={c.id} c={c} aoFechar={() => setFechar(c)} />)}
    {cxs.length > 0 && <p className="peq mut">Quem esqueceu o caixa aberto: confira o resumo e feche por aqui. O fechamento fica registrado no seu nome, com a observação, e o administrador é avisado se houver diferença.</p>}
    {abrir && <Modal titulo="Abrir caixa" sub={loja.nome} icone={<Unlock />} aoFechar={() => setAbrir(false)} rodape={<BotaoAcao acao={async () => { const r: any = await api('abrirCaixa', { lojaId: loja.id, valorInicial: num(valor), obs: 'Aberto pelo DATACON Gestor' }); toast(`Caixa ${r.codigo} aberto`); setAbrir(false); setN(n + 1); }}>Abrir caixa</BotaoAcao>}>
      <Campo rotulo="Troco inicial na gaveta (R$)"><input className="inp" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} style={{ fontSize: 22, height: 54 }} /></Campo>
      <span className="peq mut">O caixa fica aberto no seu nome até o fechamento.</span></Modal>}
    {fechar && <FecharRemoto c={fechar} aoFechar={(ok) => { setFechar(null); if (ok) setN(n + 1); }} />}
  </div>;
}

function useLancamentos(c: any) {
  const s = useSessao(), q = useMemo(() => query(T(s.tid!, 'lancamentosCaixa'), where('caixaId', '==', c.id), where('lojaId', '==', c.lojaId), orderBy('em', 'desc')), [c.id]);
  return (useLista(q, [q]) as any).itens as any[] | null;
}

function CaixaCartao({ c, aoFechar }: { c: any; aoFechar: () => void }) {
  const l = useLancamentos(c), e = l ? esperadoCaixa(Number(c.valorInicial) || 0, l) : null, horas = Math.floor((Date.now() - (c.abertoEm || Date.now())) / 3600e3);
  return <div className="card col gs-cx" style={{ gap: 10 }}>
    <div className="linha entre"><div><b>Caixa {c.codigo}</b><div className="peq mut">{c.operadorNome} · aberto às {hora(c.abertoEm)}{horas >= 1 ? ` (há ${horas} h)` : ''}</div></div><span className={'selo ' + (horas >= 12 ? 'alerta' : 'ok')}>{horas >= 12 ? 'Aberto há muito tempo' : 'Aberto'}</span></div>
    {!e ? <p className="mut peq">Calculando…</p> : <>
      <div className="gs-hero mini"><small>Recebido no caixa</small><b>{brl(e.totais.recebido)}</b><span>{l!.filter((x) => x.tipo === 'RECEBIMENTO').length} recebimento(s)</span></div>
      <div className="col" style={{ gap: 4 }}>{Object.entries(e.esperado).filter(([, v]) => v).map(([f, v]) => <div key={f} className="linha entre peq"><span>{FORMA[f] || f}{f === 'DINHEIRO' ? ' (na gaveta)' : ''}</span><b>{brl(v as number)}</b></div>)}
        {(e.totais.sangrias > 0 || e.totais.estornos > 0) && <div className="peq mut">Sangrias {brl(e.totais.sangrias)} · estornos {brl(e.totais.estornos)}</div>}</div></>}
    <button className="btn perigo" onClick={aoFechar}><Lock size={16} />Fechar este caixa</button></div>;
}

function FecharRemoto({ c, aoFechar }: { c: any; aoFechar: (ok?: boolean) => void }) {
  const toast = useToast(), l = useLancamentos(c), e = l ? esperadoCaixa(Number(c.valorInicial) || 0, l) : null;
  const [cont, setCont] = useState<Record<string, string> | null>(null), [obs, setObs] = useState('');
  useEffect(() => { if (e && !cont) setCont(Object.fromEntries(Object.entries(e.esperado).map(([k, v]) => [k, (v as number).toFixed(2).replace('.', ',')]))); }, [!!e]);
  const formas = e ? Object.keys(e.esperado).filter((k) => e.esperado[k] || num(cont?.[k] || '')) : [];
  const dif = e && cont ? formas.reduce((a, k) => a + Math.abs(num(cont[k] || '') - e.esperado[k]), 0) : 0;
  return <Modal titulo={`Fechar o caixa ${c.codigo}`} sub={`${c.operadorNome} · aberto às ${hora(c.abertoEm)}`} icone={<Lock />} tom="erro" aoFechar={() => aoFechar()}
    rodape={e && cont && <BotaoAcao classe="btn perigo" desabilitado={dif > 0.009 && obs.trim().length < 5} acao={async () => { await api('fecharCaixa', { caixaId: c.id, contado: Object.fromEntries(Object.entries(cont).map(([k, v]) => [k, num(v)])), obs: `[DATACON Gestor] ${obs}`.trim() }); toast(`Caixa ${c.codigo} fechado`); aoFechar(true); }}><Check size={16} />Fechar caixa</BotaoAcao>}>
    {!e || !cont ? <p className="mut">Calculando o esperado…</p> : <div className="col">
      <Aviso>Os valores já vêm com o esperado pelo sistema. Se alguém contou a gaveta, ajuste o que foi contado; se houver diferença, explique na observação.</Aviso>
      {formas.map((k) => <div key={k} className="linha entre" style={{ gap: 10 }}><span style={{ flex: 1 }}><b>{FORMA[k] || k}</b><div className="peq mut">esperado {brl(e.esperado[k])}</div></span><input className="inp" inputMode="decimal" style={{ width: 130, textAlign: 'right' }} value={cont[k] || ''} onChange={(ev) => setCont({ ...cont, [k]: ev.target.value })} /></div>)}
      {dif > 0.009 && <Aviso tipo="alerta">Diferença de {brl(dif)} entre o esperado e o contado.</Aviso>}
      <Campo rotulo={dif > 0.009 ? 'Observação (obrigatória)' : 'Observação'}><input className="inp" value={obs} maxLength={250} placeholder="Ex.: operador esqueceu de fechar; conferido pelo gerente" onChange={(ev) => setObs(ev.target.value)} /></Campo></div>}
  </Modal>;
}
