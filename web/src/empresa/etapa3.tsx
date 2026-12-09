import { enfileirar, novaChave } from '../contingencia';
import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, query, orderBy, limit, where, onSnapshot } from 'firebase/firestore';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { Topo, Aviso, Modal, Campo, BotaoAcao, fmtData, brl, useToast, Kpi, Abas } from '../ui';
import { Repeat2, Printer, Truck, AlertTriangle, FileBarChart } from 'lucide-react';
import { pdfTransferencia } from '../documentos';
import { useLojaSel, NOME_STATUS } from './estoque';
import { STATUS_TRANSF, ETAPAS_TRANSFERENCIA, NOME_ETAPA, NOME_FAIXA, divergencia } from '@nucleo/analise';

const T = (tid: string, c: string) => collection(db, 'tenants', tid, c);
const Carregando = () => <p className="mut">Carregando…</p>;
const NOME_DIV: Record<string, [string, string]> = { OK: ['Conferido', 'ok'], FALTANTE: ['Faltante', 'erro'], EXCEDENTE: ['Excedente', 'alerta'], NAO_ESPERADO: ['Não esperado', 'alerta'], DANIFICADO: ['Danificado', 'alerta'] };

/** Campo de leitura: leitor físico (Enter) ou câmera. */
function CampoLeitura({ aoLer, placeholder }: { aoLer: (t: string) => Promise<void>; placeholder: string }) {
  const [v, setV] = useState(''); const [cam, setCam] = useState(false); const [ocupado, setOcupado] = useState(false);
  const video = useRef<HTMLVideoElement>(null), ctrl = useRef<IScannerControls | null>(null), campo = useRef<HTMLInputElement>(null), toast = useToast();
  const ler = async (t: string) => { if (!t.trim() || ocupado) return; setOcupado(true); try { await aoLer(t.trim()); } catch (e: any) { toast(e.message, true); } finally { setOcupado(false); setV(''); campo.current?.focus(); } };
  useEffect(() => () => ctrl.current?.stop(), []);
  return <div className="col">
    <div className="linha"><input ref={campo} autoFocus className="inp mono" style={{ flex: 1, minWidth: 220 }} placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ler(v); } }} disabled={ocupado} />
      <button className="btn sec" onClick={async () => { if (cam) { ctrl.current?.stop(); setCam(false); return; } setCam(true); ctrl.current = await new BrowserMultiFormatReader().decodeFromVideoDevice(undefined, video.current!, (r) => { if (r) { navigator.vibrate?.(60); ler(r.getText()); } }).catch(() => { toast('Não foi possível abrir a câmera.', true); setCam(false); return null; }); }}>{cam ? 'Desligar câmera' : 'Câmera'}</button></div>
    <video ref={video} muted playsInline style={{ display: cam ? 'block' : 'none', width: '100%', maxWidth: 420, borderRadius: 10, background: '#0B1F3A' }} />
  </div>;
}

// ======================= INVENTÁRIO =======================
export function Inventario() {
  const s = useSessao(), L = useLojaSel(), toast = useToast();
  const q = useMemo(() => (L.loja ? query(T(s.tid!, 'inventarios'), where('lojaId', '==', L.loja), orderBy('abertoEm', 'desc'), limit(50)) : s.escopo === 'todas' ? query(T(s.tid!, 'inventarios'), orderBy('abertoEm', 'desc'), limit(50)) : null), [s.tid, L.loja]);
  const { itens } = useLista(q, [q]);
  const [novo, setNovo] = useState<any>(null); const [aberto, setAberto] = useState<string | null>(null);
  if (aberto) return <ContagemInventario id={aberto} voltar={() => setAberto(null)} />;
  return <div className="col">
    <Topo titulo="Inventário" sub="Compare o estoque registrado com o contado. A leitura é feita pelo QR Code ou código de barras da etiqueta, pelo IMEI ou pelo código do fabricante." acoes={s.pode('inventario.cadastrar') && <button className="btn" onClick={() => setNovo({ lojaId: L.loja || L.lojas[0]?.id, escopo: 'TUDO', tipoAcessorio: '' })}>Abrir inventário</button>} />
    <div className="linha">{L.seletor}</div>
    <div className="card rolagem">{!itens ? <Carregando /> : !itens.length ? <div className="vazio">Nenhum inventário.</div> :
      <table className="tab"><thead><tr><th>Inventário</th><th>Loja</th><th>Escopo</th><th>Aberto</th><th>Situação</th><th>Resultado</th><th></th></tr></thead><tbody>
        {itens.map((i: any) => <tr key={i.id}><td className="mono">{i.codigo}</td><td>{i.lojaNome}</td><td>{{ TUDO: 'Tudo', APARELHOS: 'Aparelhos', ACESSORIOS: 'Acessórios' }[i.escopo as string]}{i.tipoAcessorio ? ` (${i.tipoAcessorio.toLowerCase()})` : ''}</td><td className="peq">{fmtData(i.abertoEm)}<div className="mut">{i.abertoPorNome}</div></td>
          <td><span className={'selo ' + ({ ABERTO: 'azul', FINALIZADO: 'ok', CANCELADO: '', PREPARANDO: 'alerta' } as any)[i.status]}>{({ ABERTO: 'Em contagem', FINALIZADO: 'Finalizado', CANCELADO: 'Cancelado', PREPARANDO: 'Preparando' } as any)[i.status]}</span></td>
          <td className="peq">{i.resumo ? `${i.resumo.FALTANTE} faltante(s), ${i.resumo.EXCEDENTE} excedente(s), ${i.resumo.NAO_ESPERADO} não esperado(s), ${i.resumo.DANIFICADO} danificado(s)` : `${i.itensEsperados} item(ns) esperados`}</td>
          <td><button className="btn sec sm" onClick={() => setAberto(i.id)}>{i.status === 'ABERTO' ? 'Contar' : 'Ver'}</button></td></tr>)}
      </tbody></table>}</div>
    {novo && <Modal titulo="Abrir inventário" aoFechar={() => setNovo(null)} rodape={<BotaoAcao acao={async () => { const r = await api('abrirInventario', novo); toast(`Inventário ${r.codigo} aberto com ${r.itens} item(ns) esperados`); setNovo(null); setAberto(r.id); }}>Abrir e começar a contagem</BotaoAcao>}>
      <div className="grade g2">
        <Campo rotulo="Loja"><select className="inp" value={novo.lojaId} onChange={(e) => setNovo({ ...novo, lojaId: e.target.value })}>{L.lojas.filter((l) => l.situacao === 'ATIVA').map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo>
        <Campo rotulo="O que contar"><select className="inp" value={novo.escopo} onChange={(e) => setNovo({ ...novo, escopo: e.target.value })}><option value="TUDO">Aparelhos e acessórios</option><option value="APARELHOS">Só aparelhos</option><option value="ACESSORIOS">Só acessórios</option></select></Campo>
        {novo.escopo === 'ACESSORIOS' && <Campo rotulo="Tipo de acessório"><select className="inp" value={novo.tipoAcessorio} onChange={(e) => setNovo({ ...novo, tipoAcessorio: e.target.value })}><option value="">Todos</option><option value="CAPA">Capas</option><option value="PELICULA">Películas</option><option value="OUTRO">Outros</option></select></Campo>}
      </div>
      <p className="peq mut">O sistema guarda a fotografia do estoque registrado neste momento. Movimentações feitas durante a contagem podem gerar divergência.</p>
    </Modal>}
  </div>;
}

function ContagemInventario({ id, voltar }: { id: string; voltar: () => void }) {
  const s = useSessao(), toast = useToast();
  const inv = useDoc(doc(db, 'tenants', s.tid!, 'inventarios', id), [id]);
  const { itens } = useLista(query(collection(db, 'tenants', s.tid!, 'inventarios', id, 'itens')), [id]);
  const [qtd, setQtd] = useState('1'); const [danif, setDanif] = useState(false); const [filtro, setFiltro] = useState('TODOS'); const [ultimas, setUltimas] = useState<any[]>([]); const [aj, setAj] = useState<any>(null);
  if (inv === undefined || !itens) return <Carregando />;
  if (!inv) return <Aviso tipo="erro">Inventário não encontrado.</Aviso>;
  const aberto = inv.status === 'ABERTO';
  const lista = itens.map((i: any) => ({ ...i, dv: divergencia(i) })).filter((i: any) => filtro === 'TODOS' || (filtro === 'PENDENTES' ? i.contado < i.esperado : filtro === 'DIVERGENCIAS' ? i.dv !== 'OK' : i.contado > 0)).sort((a: any, b: any) => String(a.codigo).localeCompare(String(b.codigo)));
  const esperado = itens.reduce((a: number, i: any) => a + i.esperado, 0), contado = itens.reduce((a: number, i: any) => a + Math.min(i.contado, i.esperado), 0);
  const msg: Record<string, string> = { FILA: 'Guardado sem internet (enviado depois)', OK: 'Conferido', REPETIDO: 'Já contado: leitura repetida não soma', NAO_ESPERADO: 'Não esperado nesta loja', SEM_CADASTRO: 'Sem entrada registrada no sistema' };
  const acoesAjuste = (i: any): [string, string][] => i.ajuste || !s.pode('estoque.aprovar') || inv.status !== 'FINALIZADO' ? [] :
    i.itemTipo === 'APARELHO' ? (i.dv === 'FALTANTE' ? [['PERDIDO', 'Baixar como perdido'], ['EXTRAVIADO', 'Baixar como extraviado']] : i.dv === 'DANIFICADO' ? [['DANIFICADO', 'Marcar danificado']] : i.dv === 'NAO_ESPERADO' ? [['TRAZER_PARA_LOJA', 'Passar a constar nesta loja']] : [])
      : i.itemTipo === 'ACESSORIO' && ['FALTANTE', 'EXCEDENTE'].includes(i.dv) ? [['AJUSTAR_SALDO', `Ajustar saldo para ${i.contado}`]] : [];
  return <div className="col">
    <Topo titulo={`Inventário ${inv.codigo}`} sub={`${inv.lojaNome} · aberto por ${inv.abertoPorNome} em ${fmtData(inv.abertoEm)}`} acoes={<>
      <button className="btn sec" onClick={voltar}>Voltar</button>
      {aberto && s.pode('inventario.cadastrar') && <BotaoAcao classe="btn perigo" acao={async () => { const m = prompt('Motivo do cancelamento:'); if (!m) return; await api('cancelarInventario', { inventarioId: id, motivo: m }); voltar(); }}>Cancelar</BotaoAcao>}
      {aberto && s.pode('inventario.cadastrar') && <BotaoAcao confirmar="Finalizar a contagem? Depois disso não dá para contar mais neste inventário." acao={async () => { await api('finalizarInventario', { inventarioId: id }); toast('Inventário finalizado'); }}>Finalizar contagem</BotaoAcao>}</>} />
    <div className="grade g4">
      <div className="card kpi"><b>{contado}/{esperado}</b><span>Unidades esperadas conferidas</span></div>
      {inv.resumo ? <>
        <div className="card kpi"><b style={{ color: 'var(--erro)' }}>{inv.resumo.FALTANTE}</b><span>Faltantes / não localizados ({inv.resumo.unidadesFaltantes} un.)</span></div>
        <div className="card kpi"><b style={{ color: 'var(--alerta)' }}>{inv.resumo.EXCEDENTE + inv.resumo.NAO_ESPERADO}</b><span>Excedentes e não esperados</span></div>
        <div className="card kpi"><b>{inv.resumo.DANIFICADO}</b><span>Danificados</span></div></> : <div className="card kpi"><b>{itens.filter((i: any) => i.naoEsperado).length}</b><span>Lidos e não esperados</span></div>}
    </div>
    {aberto && <div className="card col">
      <CampoLeitura placeholder="Leia a etiqueta, o IMEI ou o código de barras" aoLer={async (t) => {
        if (!navigator.onLine) { await enfileirar('registrarContagem', { inventarioId: id, termo: t, qtd: Number(qtd) || 1, danificado: danif }, `Contagem ${t}`, s.tid!); setUltimas((u) => [{ t, resultado: 'FILA', em: Date.now() }, ...u].slice(0, 6)); setDanif(false); return; }
        const r = await api('registrarContagem', { inventarioId: id, termo: t, qtd: Number(qtd) || 1, danificado: danif, _idem: novaChave() });
        setUltimas((u) => [{ t, ...r, em: Date.now() }, ...u].slice(0, 6)); if (r.resultado !== 'OK') toast(`${t}: ${msg[r.resultado]}`, r.resultado !== 'OK'); setDanif(false);
      }} />
      <div className="linha"><Campo rotulo="Quantidade por leitura (acessórios)"><input className="inp" type="number" min={1} style={{ width: 120 }} value={qtd} onChange={(e) => setQtd(e.target.value)} /></Campo>
        <label className="linha peq" style={{ marginTop: 18 }}><input type="checkbox" checked={danif} onChange={(e) => setDanif(e.target.checked)} /> Próxima leitura: produto danificado</label></div>
      {ultimas.map((u) => <div key={u.em} className="linha entre peq"><span className="mono">{u.t}</span><span>{u.item?.descricao}</span><span className={'selo ' + (u.resultado === 'OK' ? 'ok' : 'alerta')}>{msg[u.resultado]}</span></div>)}
    </div>}
    <div className="abas" style={{ maxWidth: 560 }}>{[['TODOS', 'Todos'], ['PENDENTES', 'Não contados'], ['CONTADOS', 'Contados'], ['DIVERGENCIAS', 'Divergências']].map(([k, t]) => <button key={k} className={filtro === k ? 'on' : ''} onClick={() => setFiltro(k)}>{t}</button>)}</div>
    <div className="card rolagem">{!lista.length ? <div className="vazio">Nada aqui.</div> : <table className="tab"><thead><tr><th>Código</th><th>Item</th><th>Esperado</th><th>Contado</th><th>Situação</th><th></th></tr></thead><tbody>
      {lista.map((i: any) => <tr key={i.id}><td className="mono">{i.codigo}{i.imei && <div className="mut">{i.imei}</div>}</td><td>{i.descricao}{i.lojaSistemaNome && i.naoEsperado && <div className="peq mut">No sistema: {i.lojaSistemaNome}, {NOME_STATUS[i.statusSistema]}</div>}</td><td>{i.esperado}</td>
        <td>{aberto && s.pode('inventario.cadastrar') && i.itemTipo !== 'DESCONHECIDO' ? <input className="inp" type="number" min={0} style={{ width: 80, height: 30 }} defaultValue={i.contado} onBlur={(e) => { const n = Number(e.target.value); if (n !== i.contado) api('definirContagem', { inventarioId: id, itemId: i.id, contado: n }).catch((er) => toast(er.message, true)); }} /> : i.contado}</td>
        <td><span className={'selo ' + NOME_DIV[i.dv][1]}>{i.semCadastro ? 'Sem entrada registrada' : NOME_DIV[i.dv][0]}</span>{i.ajuste && <div className="peq mut">Ajustado: {i.ajuste.por}</div>}</td>
        <td><div className="linha fim">{acoesAjuste(i).map(([k, t]) => <button key={k} className="btn sec sm" onClick={() => setAj({ item: i, acao: k, rotulo: t, justificativa: '' })}>{t}</button>)}</div></td></tr>)}
    </tbody></table>}</div>
    {inv.status === 'FINALIZADO' && !s.pode('estoque.aprovar') && <Aviso>Os ajustes do estoque a partir deste inventário são feitos pelo administrador (exigem autorização e justificativa).</Aviso>}
    {aj && <Modal titulo={aj.rotulo} aoFechar={() => setAj(null)} rodape={<BotaoAcao desabilitado={aj.justificativa.length < 5} acao={async () => { await api('ajustarPeloInventario', { inventarioId: id, itemId: aj.item.id, acao: aj.acao, justificativa: aj.justificativa }); toast('Ajuste registrado'); setAj(null); }}>Confirmar ajuste</BotaoAcao>}>
      <p style={{ marginTop: 0 }}><span className="mono">{aj.item.codigo}</span> · {aj.item.descricao}</p>
      <Campo rotulo="Justificativa (obrigatória)"><textarea className="inp" value={aj.justificativa} onChange={(e) => setAj({ ...aj, justificativa: e.target.value })} /></Campo>
    </Modal>}
  </div>;
}

// ======================= TRANSFERÊNCIAS =======================
function useTransferencias(status: string) {
  const s = useSessao(), todas = s.escopo === 'todas', lojas = s.membro?.lojas || [];
  const g = useLista(todas ? query(T(s.tid!, 'transferencias'), orderBy('criadoEm', 'desc'), limit(300)) : null, [s.tid, todas]).itens;
  const [m, setM] = useState<Record<string, any[]>>({});
  useEffect(() => {
    if (todas || !s.tid) return;
    const subs = lojas.slice(0, 10).flatMap((l) => ['origemId', 'destinoId'].map((campo) => onSnapshot(query(T(s.tid!, 'transferencias'), where(campo, '==', l), orderBy('criadoEm', 'desc'), limit(200)), (q) => setM((x) => ({ ...x, [l + campo]: q.docs.map((d) => ({ id: d.id, ...d.data() })) })), () => {})));
    return () => subs.forEach((u) => u());
  }, [s.tid, todas, lojas.join(',')]);
  const l = todas ? g : Object.keys(m).length ? [...new Map(Object.values(m).flat().map((x: any) => [x.id, x])).values()].sort((a: any, b: any) => b.criadoEm - a.criadoEm) : (lojas.length ? null : []);
  return l?.filter((t: any) => !status || (status === 'ABERTAS' ? !['RECEBIDA', 'RECUSADA', 'CANCELADA'].includes(t.status) : t.status === status)) ?? null;
}

export function Transferencias() {
  const s = useSessao(); const [status, setStatus] = useState('ABERTAS'); const [nova, setNova] = useState(false); const [sel, setSel] = useState<string | null>(null);
  const lista = useTransferencias(status);
  return <div className="col">
    <Topo titulo="Transferências entre lojas" sub="Solicitação, aprovação, separação, reserva, envio, confirmação de recebimento e atualização do estoque, com protocolo." acoes={s.pode('transferencias.cadastrar') && <button className="btn" onClick={() => setNova(true)}>Solicitar transferência</button>} />
    <div className="kpis"><Kpi rotulo="Em andamento" valor={status === 'ABERTAS' && lista ? lista.length : '—'} icone={<Repeat2 />} tom="neutro" /><Kpi rotulo="Em trânsito" valor={lista ? lista.filter((t: any) => t.status === 'EM_TRANSITO').length : '…'} icone={<Truck />} tom="alerta" /><Kpi rotulo="Com divergência" valor={lista ? lista.filter((t: any) => t.divergencias?.length).length : '…'} icone={<AlertTriangle />} tom="erro" /></div>
    <Abas valor={status as any} aoMudar={(k: string) => setStatus(k)} opcoes={[{ k: 'ABERTAS', t: 'Em andamento' }, { k: 'RECEBIDA', t: 'Recebidas' }, { k: '', t: 'Todas' }] as any} />
    <Aviso>Ao enviar, imprima o romaneio (PDF) e mande junto com a mercadoria. A loja de destino confere cada item no sistema antes de dar entrada.</Aviso>
    <div className="card rolagem">{!lista ? <Carregando /> : !lista.length ? <div className="vazio">Nenhuma transferência.</div> :
      <table className="tab"><thead><tr><th>Protocolo</th><th>Origem → destino</th><th>Itens</th><th>Situação</th><th>Atualizada</th></tr></thead><tbody>
        {lista.map((t: any) => <tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => setSel(t.id)}><td className="mono">{t.protocolo}</td><td>{t.origemNome} → {t.destinoNome}</td><td className="peq">{t.linhas.map((l: any) => l.tipo === 'MODELO' ? `${l.qtd}x ${l.marca} ${l.modelo}` : l.tipo === 'APARELHO' ? l.codigo : `${l.qtd}x ${l.codigo}`).join(', ')}</td>
          <td><span className={'selo ' + (t.status === 'RECEBIDA' ? (t.divergencias?.length ? 'alerta' : 'ok') : ['RECUSADA', 'CANCELADA'].includes(t.status) ? '' : 'azul')}>{t.status === 'RECEBIDA' && t.divergencias?.length ? 'Recebida com divergência' : STATUS_TRANSF[t.status].rotulo}</span></td><td className="peq">{fmtData(t.atualizadoEm)}</td></tr>)}
      </tbody></table>}</div>
    {nova && <NovaTransferencia aoFechar={() => setNova(false)} />}
    {sel && <DetalheTransferencia id={sel} aoFechar={() => setSel(null)} />}
  </div>;
}

function NovaTransferencia({ aoFechar }: { aoFechar: () => void }) {
  const toast = useToast(); const [lojas, setLojas] = useState<any[]>([]);
  const [f, setF] = useState({ origemId: '', destinoId: '', obs: '' }); const [linhas, setLinhas] = useState<any[]>([]); const [m, setM] = useState({ marca: '', modelo: '', capacidade: '', cor: '', qtd: '1' }); const [cod, setCod] = useState(''); const [qa, setQa] = useState('1');
  useEffect(() => { api<{ lojas: any[] }>('lojasDaEmpresa').then((r) => { setLojas(r.lojas.filter((l) => l.situacao === 'ATIVA')); }).catch((e) => toast(e.message, true)); }, []);
  async function addCodigo() {
    const r = await api<{ itens: any[] }>('localizarItem', { termo: cod.trim() }), i = r.itens[0];
    if (!i) throw new Error('Nenhum produto com este código.');
    if (i.itemTipo === 'APARELHO') setLinhas([...linhas, { tipo: 'APARELHO', id: i.id, rotulo: `${i.codigo} · ${i.marca} ${i.modelo} (${i.lojaNome})` }]);
    else setLinhas([...linhas, { tipo: 'ACESSORIO', id: i.id, qtd: Number(qa) || 1, rotulo: `${Number(qa) || 1}x ${i.codigo} · ${i.descricao || i.modeloCompativel}` }]);
    setCod('');
  }
  return <Modal larga titulo="Solicitar transferência" aoFechar={aoFechar} rodape={<BotaoAcao desabilitado={!f.origemId || !f.destinoId || !linhas.length} acao={async () => { const r = await api('solicitarTransferencia', { ...f, itens: linhas }); toast(`Transferência ${r.protocolo} solicitada`); aoFechar(); }}>Solicitar</BotaoAcao>}>
    <div className="col">
      <div className="grade g2">
        <Campo rotulo="Loja de origem (envia)"><select className="inp" value={f.origemId} onChange={(e) => setF({ ...f, origemId: e.target.value })}><option value="">Escolha</option>{lojas.map((l) => <option key={l.id} value={l.id}>{l.codigo} · {l.nome}</option>)}</select></Campo>
        <Campo rotulo="Loja de destino (recebe)"><select className="inp" value={f.destinoId} onChange={(e) => setF({ ...f, destinoId: e.target.value })}><option value="">Escolha</option>{lojas.filter((l) => l.id !== f.origemId).map((l) => <option key={l.id} value={l.id}>{l.codigo} · {l.nome}</option>)}</select></Campo>
      </div>
      <div className="card col" style={{ boxShadow: 'none', background: 'var(--fundo)' }}><b>Aparelhos por modelo</b><div className="grade g4">
        <input className="inp" placeholder="Marca" value={m.marca} onChange={(e) => setM({ ...m, marca: e.target.value })} /><input className="inp" placeholder="Modelo" value={m.modelo} onChange={(e) => setM({ ...m, modelo: e.target.value })} />
        <input className="inp" placeholder="Capacidade (opcional)" value={m.capacidade} onChange={(e) => setM({ ...m, capacidade: e.target.value })} /><input className="inp" placeholder="Cor (opcional)" value={m.cor} onChange={(e) => setM({ ...m, cor: e.target.value })} /></div>
        <div className="linha"><input className="inp" type="number" min={1} style={{ width: 100 }} value={m.qtd} onChange={(e) => setM({ ...m, qtd: e.target.value })} /><button className="btn sec" disabled={!m.modelo} onClick={() => { setLinhas([...linhas, { tipo: 'MODELO', ...m, qtd: Number(m.qtd) || 1, rotulo: `${Number(m.qtd) || 1}x ${m.marca} ${m.modelo} ${m.capacidade} ${m.cor}`.trim() }]); setM({ marca: '', modelo: '', capacidade: '', cor: '', qtd: '1' }); }}>Adicionar modelo</button></div></div>
      <div className="card col" style={{ boxShadow: 'none', background: 'var(--fundo)' }}><b>Aparelho específico ou acessório</b><div className="linha"><input className="inp" style={{ flex: 1 }} placeholder="Código APA/CAP/PEL/ACE, IMEI ou código de barras" value={cod} onChange={(e) => setCod(e.target.value)} /><input className="inp" type="number" min={1} style={{ width: 90 }} title="Quantidade (acessórios)" value={qa} onChange={(e) => setQa(e.target.value)} /><BotaoAcao classe="btn sec" desabilitado={!cod.trim()} acao={addCodigo}>Adicionar</BotaoAcao></div></div>
      {linhas.map((l, n) => <div key={n} className="linha entre"><span>{l.rotulo}</span><button className="btn sec sm" onClick={() => setLinhas(linhas.filter((_, k) => k !== n))}>Tirar</button></div>)}
      <Campo rotulo="Observação"><input className="inp" value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></Campo>
    </div>
  </Modal>;
}

function DetalheTransferencia({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const s = useSessao(), toast = useToast(), t = useDoc(doc(db, 'tenants', s.tid!, 'transferencias', id), [id]);
  const [sep, setSep] = useState<any[]>([]); const [rec, setRec] = useState<Set<string>>(new Set()); const [recAc, setRecAc] = useState<Record<string, number>>({}); const [obs, setObs] = useState('');
  if (!t) return null;
  const naLoja = (l: string) => s.escopo === 'todas' || (s.membro?.lojas || []).includes(l);
  const feitas = new Set(t.etapas.map((e: any) => e.etapa));
  const acs = t.linhas.filter((l: any) => l.tipo === 'ACESSORIO');
  return <Modal larga titulo={`Transferência ${t.protocolo}`} sub={`${t.origemNome} para ${t.destinoNome} · ${STATUS_TRANSF[t.status].rotulo}`} icone={<Repeat2 />} aoFechar={aoFechar} rodape={<>
    <button className="btn sec" onClick={() => window.open(URL.createObjectURL(pdfTransferencia(t, s.empresa!.nome).output('blob')), '_blank')}><Printer size={15} />Romaneio (PDF)</button>
    {['SOLICITADA', 'APROVADA', 'SEPARADA'].includes(t.status) && (t.solicitadoPor === s.user!.uid || s.pode('transferencias.aprovar')) && <BotaoAcao classe="btn perigo" acao={async () => { const m = prompt('Motivo do cancelamento:'); if (!m) return; await api('cancelarTransferencia', { id, motivo: m }); toast('Cancelada'); }}>Cancelar</BotaoAcao>}
    {t.status === 'SOLICITADA' && s.pode('transferencias.aprovar') && <><BotaoAcao classe="btn sec" acao={async () => { const m = prompt('Motivo da recusa:'); if (!m) return; await api('aprovarTransferencia', { id, aprovar: false, motivo: m }); }}>Recusar</BotaoAcao><BotaoAcao acao={() => api('aprovarTransferencia', { id, aprovar: true })}>Aprovar</BotaoAcao></>}
    {t.status === 'APROVADA' && naLoja(t.origemId) && s.pode('transferencias.transferir') && <BotaoAcao acao={async () => { await api('separarTransferencia', { id, aparelhos: sep.map((x) => x.id) }); toast('Separada e reservada'); }}>Confirmar separação e reservar</BotaoAcao>}
    {t.status === 'SEPARADA' && naLoja(t.origemId) && s.pode('transferencias.transferir') && <BotaoAcao acao={async () => { await api('enviarTransferencia', { id, obs }); toast('Enviada'); }}>Registrar envio</BotaoAcao>}
    {t.status === 'EM_TRANSITO' && naLoja(t.destinoId) && s.pode('transferencias.transferir') && <BotaoAcao confirmar={rec.size < (t.separados?.length || 0) || acs.some((l: any) => (recAc[l.id] ?? l.qtd) < l.qtd) ? 'Há itens não conferidos: eles ficam registrados como divergência. Confirmar o recebimento?' : undefined} acao={async () => { const r = await api('receberTransferencia', { id, aparelhos: [...rec], acessorios: acs.map((l: any) => ({ id: l.id, qtd: recAc[l.id] ?? l.qtd })), obs }); toast(r.divergencias.length ? 'Recebida com divergência' : 'Recebida e estoque atualizado', r.divergencias.length > 0); }}>Confirmar recebimento</BotaoAcao>}
  </>}>
    <div className="col">
      <div className="linha entre"><div><b>{t.origemNome}</b> → <b>{t.destinoNome}</b><div className="peq mut">Solicitada por {t.solicitadoPorNome} em {fmtData(t.criadoEm)}{t.obs ? ` · ${t.obs}` : ''}</div></div><span className="selo azul">{STATUS_TRANSF[t.status].rotulo}</span></div>
      <div className="linha" style={{ gap: 6 }}>{ETAPAS_TRANSFERENCIA.map((e, n) => { const r = t.etapas.find((x: any) => x.etapa === e); return <div key={e} title={r ? `${r.por} · ${fmtData(r.em)}` : ''} className={'selo ' + (feitas.has(e) ? 'ok' : '')}>{n + 1}. {NOME_ETAPA[e]}</div>; })}</div>
      <table className="tab"><tbody>{t.etapas.map((e: any, n: number) => <tr key={n}><td className="peq">{fmtData(e.em)}</td><td><b>{e.nome}</b>{e.obs && <div className="peq mut">{e.obs}</div>}</td><td className="peq">{e.por}</td></tr>)}</tbody></table>
      <div><b>Pedido</b>{t.linhas.map((l: any, n: number) => <div key={n} className="peq">{l.tipo === 'MODELO' ? `${l.qtd}x ${l.marca} ${l.modelo} ${l.capacidade || ''} ${l.cor || ''}` : l.tipo === 'APARELHO' ? `${l.codigo} · ${l.descricao} · IMEI ${l.imei}` : `${l.qtd}x ${l.codigo} · ${l.descricao}`}</div>)}</div>
      {t.separados?.length > 0 && <div><b>Aparelhos separados</b>{t.separados.map((x: any) => <div key={x.id} className="linha entre peq"><span className="mono">{x.codigo} · {x.imei}</span><span>{x.descricao}</span>{t.status === 'EM_TRANSITO' && <span className={'selo ' + (rec.has(x.id) ? 'ok' : '')}>{rec.has(x.id) ? 'Conferido' : 'A conferir'}</span>}</div>)}</div>}
      {t.divergencias?.length > 0 && <Aviso tipo="alerta">Divergências no recebimento: {t.divergencias.join('; ')}</Aviso>}
      {t.status === 'APROVADA' && naLoja(t.origemId) && s.pode('transferencias.transferir') && <div className="card col" style={{ boxShadow: 'none', background: 'var(--fundo)' }}>
        <b>Separação: leia os aparelhos que vão na transferência</b>
        <CampoLeitura placeholder="IMEI ou código APA" aoLer={async (x) => { const r = await api<{ itens: any[] }>('localizarItem', { termo: x }), i = r.itens[0]; if (!i || i.itemTipo !== 'APARELHO') throw new Error('Aparelho não encontrado.'); if (i.lojaId !== t.origemId) throw new Error('Este aparelho não está na loja de origem.'); if (i.status !== 'DISPONIVEL') throw new Error(`Aparelho ${NOME_STATUS[i.status].toLowerCase()}.`); setSep((l) => l.some((y) => y.id === i.id) ? l : [...l, i]); }} />
        {sep.map((x) => <div key={x.id} className="linha entre peq"><span className="mono">{x.codigo} · {x.imei}</span><span>{x.marca} {x.modelo} {x.capacidade} {x.cor}</span><button className="btn sec sm" onClick={() => setSep(sep.filter((y) => y.id !== x.id))}>Tirar</button></div>)}
        {acs.length > 0 && <p className="peq mut">Os acessórios do pedido são reservados automaticamente na origem.</p>}
      </div>}
      {t.status === 'EM_TRANSITO' && naLoja(t.destinoId) && s.pode('transferencias.transferir') && <div className="card col" style={{ boxShadow: 'none', background: 'var(--fundo)' }}>
        <b>Conferência do recebimento</b>
        {t.separados?.length > 0 && <CampoLeitura placeholder="Leia o IMEI ou o código de cada aparelho recebido" aoLer={async (x) => { const v = x.replace(/\s/g, '').toUpperCase(); const i = t.separados.find((y: any) => y.imei === v.replace(/\D/g, '') || y.codigo === v); if (!i) throw new Error('Este aparelho não faz parte da transferência.'); setRec((r) => new Set(r).add(i.id)); }} />}
        {acs.map((l: any) => <div key={l.id} className="linha entre"><span className="peq">{l.codigo} · {l.descricao} (enviados {l.qtd})</span><input className="inp" type="number" min={0} max={l.qtd} style={{ width: 90 }} value={recAc[l.id] ?? l.qtd} onChange={(e) => setRecAc({ ...recAc, [l.id]: Number(e.target.value) })} /></div>)}
        <Campo rotulo="Observação"><input className="inp" value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
      </div>}
      {t.status === 'SEPARADA' && naLoja(t.origemId) && <Campo rotulo="Observação do envio (transportador, malote…)"><input className="inp" value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>}
    </div>
  </Modal>;
}

// ======================= RELATÓRIOS DE ESTOQUE =======================
const RELATORIOS: Record<string, string> = { ATUAL: 'Estoque atual', IDADE: 'Idade do estoque', NAO_VENDIDOS: 'Não vendidos', VENDIDOS: 'Produtos vendidos', PERDIDOS: 'Perdidos', EXTRAVIADOS: 'Extraviados', DANIFICADOS: 'Danificados', SEM_ENTRADA: 'Sem entrada registrada', BAIXO: 'Estoque baixo', ESGOTADO: 'Estoque esgotado', DIVERGENCIAS: 'Divergências', SEM_MOVIMENTACAO: 'Sem movimentação', REPOSICAO: 'Sugestão de reposição' };
const ROTULO_COL: Record<string, string> = { codigo: 'Código', aparelho: 'Aparelho', imei: 'IMEI', serial: 'Serial', loja: 'Loja', situacao: 'Situação', preco: 'Preço', custo: 'Custo', entrada: 'Entrada', dias: 'Dias', faixa: 'Idade', ultimaMovimentacao: 'Última movimentação', produto: 'Produto', tipo: 'Tipo', quantidade: 'Quantidade', reservado: 'Reservado', disponivel: 'Disponível', minimo: 'Mínimo', origem: 'Origem', data: 'Data', item: 'Item', divergencia: 'Divergência', esperado: 'Esperado', contado: 'Contado', ajustado: 'Ajuste', vendidosNoPeriodo: 'Vendidos no período', mediaPorDia: 'Média/dia', saldoAtual: 'Saldo atual', necessarioParaCobertura: 'Necessário', sugestaoDeCompra: 'Sugestão de compra' };
function fmtCel(k: string, v: any) { if (v === null || v === undefined || v === '') return '—'; if (['preco', 'custo'].includes(k)) return brl(v); if (['entrada', 'ultimaMovimentacao', 'data'].includes(k)) return fmtData(v); if (k === 'situacao') return NOME_STATUS[v] || v; if (k === 'faixa') return NOME_FAIXA[v as 'RECENTE'] || v; return String(v); }
function csv(linhas: any[], nome: string) {
  if (!linhas.length) return; const cols = Object.keys(linhas[0]);
  const esc = (v: any) => { const t = String(v ?? '').replace(/"/g, '""'); return /[;"\n]/.test(t) ? `"${t}"` : t; };
  const txt = '﻿' + [cols.map((c) => ROTULO_COL[c] || c).join(';'), ...linhas.map((l) => cols.map((c) => esc(['entrada', 'ultimaMovimentacao', 'data'].includes(c) && l[c] ? new Date(l[c]).toLocaleString('pt-BR') : typeof l[c] === 'number' ? String(l[c]).replace('.', ',') : c === 'situacao' ? NOME_STATUS[l[c]] || l[c] : l[c])).join(';'))].join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' })); a.download = `${nome}.csv`; a.click();
}
function Tabela({ linhas, nome }: { linhas: any[]; nome: string }) {
  if (!linhas?.length) return null; const cols = Object.keys(linhas[0]);
  return <div className="card rolagem"><div className="linha entre" style={{ marginBottom: 8 }}><b>{linhas.length} registro(s)</b><button className="btn sec sm" onClick={() => csv(linhas, nome)}>Exportar planilha (CSV)</button></div>
    <table className="tab"><thead><tr>{cols.map((c) => <th key={c}>{ROTULO_COL[c] || c}</th>)}</tr></thead><tbody>{linhas.slice(0, 1000).map((l, n) => <tr key={n}>{cols.map((c) => <td key={c} className={['codigo', 'imei', 'serial'].includes(c) ? 'mono' : ''}>{fmtCel(c, l[c])}</td>)}</tr>)}</tbody></table>
    {linhas.length > 1000 && <p className="peq mut">Mostrando 1.000 de {linhas.length}. A planilha traz todos.</p>}</div>;
}
export function RelatoriosEstoque() {
  const L = useLojaSel(); const [tipo, setTipo] = useState('IDADE'); const [ordem, setOrdem] = useState<'antigo' | 'novo'>('antigo'); const [dias, setDias] = useState(60); const [periodo, setPeriodo] = useState(30); const [cob, setCob] = useState(15); const [r, setR] = useState<any>(null);
  const aparelhos = r?.aparelhos ? [...r.aparelhos].sort((a: any, b: any) => (ordem === 'antigo' ? 1 : -1) * ((a.entrada || 0) - (b.entrada || 0))) : null;
  return <div className="col">
    <Topo titulo="Relatórios de estoque" sub="Escolha o relatório, a loja e gere. Toda tabela pode ser baixada em planilha." />
    <div className="rel-grade">{Object.entries(RELATORIOS).map(([k, t]) => <button key={k} type="button" className={'rel-card' + (tipo === k ? ' on' : '')} onClick={() => { setTipo(k); setR(null); }}><FileBarChart size={18} /><span>{t}</span></button>)}</div>
    <div className="card linha"><b style={{ marginRight: 'auto' }}>{RELATORIOS[tipo]}</b>{L.seletor}
      {tipo === 'SEM_MOVIMENTACAO' && <label className="linha peq">Sem movimentação há <input className="inp" type="number" style={{ width: 80 }} value={dias} onChange={(e) => setDias(Number(e.target.value))} /> dias</label>}
      {tipo === 'REPOSICAO' && <><label className="linha peq">Vendas dos últimos <input className="inp" type="number" style={{ width: 80 }} value={periodo} onChange={(e) => setPeriodo(Number(e.target.value))} /> dias</label><label className="linha peq">Cobrir <input className="inp" type="number" style={{ width: 80 }} value={cob} onChange={(e) => setCob(Number(e.target.value))} /> dias</label></>}
      <BotaoAcao acao={async () => setR(await api('relatorioEstoque', { tipo, lojaId: L.loja, dias, periodo, cobertura: cob }))}>Gerar</BotaoAcao>
    </div>
    {r && <>
      {r.resumo?.porFaixa && <div className="grade g4">{Object.entries(r.resumo.porFaixa).map(([k, v]) => <div key={k} className="card kpi"><b>{v as number}</b><span>{NOME_FAIXA[k as 'RECENTE']}</span></div>)}</div>}
      {r.resumo?.valorVenda !== undefined && <div className="grade g3"><div className="card kpi"><b>{r.resumo.aparelhos}</b><span>Aparelhos</span></div><div className="card kpi"><b>{brl(r.resumo.valorVenda)}</b><span>Valor de venda do estoque</span></div>{r.resumo.valorCusto !== null && <div className="card kpi"><b>{brl(r.resumo.valorCusto)}</b><span>Valor de custo do estoque</span></div>}</div>}
      {aparelhos && <><div className="linha entre"><h2>Aparelhos</h2><div className="abas"><button className={ordem === 'antigo' ? 'on' : ''} onClick={() => setOrdem('antigo')}>Mais antigo primeiro</button><button className={ordem === 'novo' ? 'on' : ''} onClick={() => setOrdem('novo')}>Mais novo primeiro</button></div></div>
        {aparelhos.length ? <Tabela linhas={aparelhos} nome={`aparelhos-${tipo.toLowerCase()}`} /> : <div className="card vazio">Nenhum aparelho.</div>}</>}
      {r.acessorios && <><h2>Acessórios</h2>{r.acessorios.length ? <Tabela linhas={r.acessorios} nome={`acessorios-${tipo.toLowerCase()}`} /> : <div className="card vazio">Nenhum acessório.</div>}</>}
      {r.divergencias && (r.divergencias.length ? <Tabela linhas={r.divergencias} nome={`estoque-${tipo.toLowerCase()}`} /> : <div className="card vazio">Nada encontrado nos inventários e transferências.</div>)}
      {r.reposicao && (r.resumo.semVendas ? <Aviso>Ainda não há vendas registradas no período. A sugestão de reposição usa o histórico de vendas, que começa com o módulo de vendas (próxima etapa).</Aviso> : <Tabela linhas={r.reposicao} nome="reposicao" />)}
    </>}
  </div>;
}
