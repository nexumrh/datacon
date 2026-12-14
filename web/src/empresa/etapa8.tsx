import { visivelNaEmpresa } from './chat';
import { useEffect, useMemo, useState } from 'react';
import { collection, query, orderBy, limit, where, doc, updateDoc, writeBatch, getDocs } from 'firebase/firestore';
import { Paperclip, Star, FileText, FolderOpen } from 'lucide-react';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { Topo, Aviso, Modal, Campo, BotaoAcao, fmtData, useToast, Kpi } from '../ui';
import { useLojas, useNotificacoes } from './paginas';
import { useLojaSel } from './estoque';
import { pdfAssistencia, pdfGuiaGarantia, TEXTO_GARANTIA_PADRAO } from '../documentos';
import { enfileirar, novaChave } from '../contingencia';
import { ARTIGOS } from '@nucleo/ajuda';

const T = (tid: string, c: string) => collection(db, 'tenants', tid, c);
import { lerArquivo, baixarArquivo, ChipArquivo, ACEITA } from '../anexos';
const Carregando = () => <p className="mut">Carregando…</p>;
const dia = (ms?: number | null) => (ms ? fmtData(ms).slice(0, 10) : '—');

// ====================================================================================================== arquivos

export const CATS: Record<string, string> = { NOTA_FISCAL: 'Nota fiscal', COMPROVANTE: 'Comprovante', FORNECEDOR: 'Documento de fornecedor', PEDIDO_COMPRA: 'Pedido de compra', TERMO: 'Termo', TRANSFERENCIA: 'Transferência', ASSISTENCIA: 'Assistência técnica', ADMINISTRATIVO: 'Documento administrativo' };
const CATS_LOJA = Object.keys(CATS).filter((k) => k !== 'ADMINISTRATIVO');
const MAX = 6 * 1024 * 1024;
const paraBase64 = (b: Blob) => new Promise<string>((ok, nao) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => nao(r.error); r.readAsDataURL(b); });
export async function enviarArquivo(arq: Blob, dados: { categoria: string; nome: string; lojaId?: string | null; vinculo?: { tipo: string; id: string } | null; descricao?: string }) {
  if (arq.size > MAX) throw new Error('O arquivo precisa ter até 6 MB.');
  return api('enviarDocumento', { ...dados, base64: await paraBase64(arq) });
}
export async function baixar(id: string, abrir = false) {
  const r = await api('baixarDocumento', { id });
  const bin = atob(r.base64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([u8], { type: r.mime }));
  if (abrir) window.open(url, '_blank'); else { const a = document.createElement('a'); a.href = url; a.download = r.nome; a.click(); }
  setTimeout(() => URL.revokeObjectURL(url), 60e3);
}
const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.ceil(n / 1024)} KB`);

/** Consulta de documentos respeitando as regras: administrador/financeiro tudo; demais por loja e sem administrativos. */
function useDocumentos(filtro: { lojaId?: string; vinculoId?: string }) {
  const s = useSessao(), adm = ['ADMIN', 'FINANCEIRO'].includes(s.membro?.papel || ''), todas = s.escopo === 'todas';
  const q = useMemo(() => {
    const base = [where('status', '==', 'ATIVO')];
    if (filtro.vinculoId) return adm || todas ? query(T(s.tid!, 'documentos'), ...base, where('vinculo.id', '==', filtro.vinculoId), orderBy('enviadoEm', 'desc'), limit(50))
      : filtro.lojaId ? query(T(s.tid!, 'documentos'), ...base, where('lojaId', '==', filtro.lojaId), where('categoria', 'in', CATS_LOJA), orderBy('enviadoEm', 'desc'), limit(300)) : null;
    if (adm) return filtro.lojaId ? query(T(s.tid!, 'documentos'), ...base, where('lojaId', '==', filtro.lojaId), where('categoria', 'in', CATS_LOJA), orderBy('enviadoEm', 'desc'), limit(500)) : query(T(s.tid!, 'documentos'), ...base, orderBy('enviadoEm', 'desc'), limit(500));
    if (!filtro.lojaId) return null;
    return query(T(s.tid!, 'documentos'), ...base, where('lojaId', '==', filtro.lojaId), where('categoria', 'in', CATS_LOJA), orderBy('enviadoEm', 'desc'), limit(500));
  }, [s.tid, filtro.lojaId, filtro.vinculoId, adm]);
  const r = useLista(q, [q]).itens;
  return filtro.vinculoId && r ? r.filter((d: any) => d.vinculo?.id === filtro.vinculoId) : r;
}

function EnviarDocumento({ inicial, lojas, aoFechar }: { inicial: any; lojas: any[]; aoFechar: () => void }) {
  const s = useSessao(), toast = useToast(); const [f, setF] = useState<any>(inicial); const [arq, setArq] = useState<File | null>(null);
  const adm = ['ADMIN', 'FINANCEIRO'].includes(s.membro?.papel || '');
  return <Modal titulo="Enviar documento" aoFechar={aoFechar} rodape={<BotaoAcao desabilitado={!arq || !f.categoria} acao={async () => { await enviarArquivo(arq!, f); toast('Documento guardado'); aoFechar(); }}>Enviar</BotaoAcao>}>
    <div className="col">
      <Campo rotulo="Arquivo (PDF, JPG, PNG, WEBP ou XML de nota, até 6 MB)"><input className="inp" type="file" accept="application/pdf,image/jpeg,image/png,image/webp,.xml,text/xml,application/xml" onChange={(e) => { const a = e.target.files?.[0] || null; setArq(a); if (a && !f.nome) setF({ ...f, nome: a.name.replace(/\.[^.]+$/, '') }); }} /></Campo>
      {arq && arq.size > MAX && <Aviso tipo="erro">Arquivo com {kb(arq.size)}: o limite é 6 MB.</Aviso>}
      <div className="grade g2">
        <Campo rotulo="Categoria"><select className="inp" value={f.categoria} disabled={!!inicial.vinculo} onChange={(e) => setF({ ...f, categoria: e.target.value })}><option value="">Escolha</option>{Object.entries(CATS).filter(([k]) => adm || k !== 'ADMINISTRATIVO').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
        <Campo rotulo="Nome"><input className="inp" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
        {!inicial.vinculo && f.categoria !== 'ADMINISTRATIVO' && <Campo rotulo="Loja"><select className="inp" value={f.lojaId || ''} onChange={(e) => setF({ ...f, lojaId: e.target.value })}>{s.escopo === 'todas' && <option value="">Empresa (todas as lojas)</option>}{lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo>}
        <Campo rotulo="Descrição (opcional)"><input className="inp" value={f.descricao || ''} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Campo>
      </div>
      {inicial.vinculo && <span className="peq mut">Será ligado a {inicial.vinculoRotulo || 'este registro'}.</span>}
    </div></Modal>;
}

function TabelaDocs({ itens, podeExcluir }: { itens: any[]; podeExcluir: boolean }) {
  const toast = useToast();
  if (!itens.length) return <div className="vazio">Nenhum documento.</div>;
  return <table className="tab"><thead><tr><th>Documento</th><th>Categoria</th><th>Ligado a</th><th>Enviado</th><th></th></tr></thead><tbody>
    {itens.map((d: any) => <tr key={d.id}><td>{d.nome}<div className="peq mut">{d.mime.split('/')[1].toUpperCase()} · {kb(d.tamanho)}{d.descricao ? ` · ${d.descricao}` : ''}</div></td><td className="peq">{CATS[d.categoria]}</td><td className="peq mono">{d.vinculo?.rotulo || '—'}</td><td className="peq">{fmtData(d.enviadoEm)}<div className="mut">{d.enviadoPor}</div></td>
      <td><div className="linha" style={{ flexWrap: 'nowrap' }}>{['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(d.mime) && <BotaoAcao classe="btn sec sm" acao={() => baixar(d.id, true)}>Abrir</BotaoAcao>}<BotaoAcao classe="btn sec sm" acao={() => baixar(d.id)}>Baixar</BotaoAcao>
        {podeExcluir && <BotaoAcao classe="btn sec sm" acao={async () => { const m = prompt('Motivo da exclusão (o arquivo continua guardado para a auditoria):'); if (m) { await api('excluirDocumento', { id: d.id, motivo: m }); toast('Documento excluído'); } }}>Excluir</BotaoAcao>}</div></td></tr>)}
  </tbody></table>;
}

/** Anexos de um registro (pedido de compra, fornecedor, transferência, assistência, venda). */
export function Anexos({ tipo, id, rotulo, categoria, lojaId }: { tipo: string; id: string; rotulo: string; categoria: string; lojaId?: string | null }) {
  const s = useSessao(), [novo, setNovo] = useState(false);
  const itens = useDocumentos({ vinculoId: id, lojaId: lojaId || undefined });
  if (!s.pode('documentos.ver')) return null;
  return <div className="col" style={{ marginTop: 10 }}><div className="linha entre"><b className="linha" style={{ gap: 6 }}><Paperclip size={15} /> Documentos</b>{s.pode('documentos.cadastrar') && <button className="btn sec sm" onClick={() => setNovo(true)}>Anexar</button>}</div>
    {!itens ? <Carregando /> : <TabelaDocs itens={itens} podeExcluir={s.pode('documentos.alterar')} />}
    {novo && <EnviarDocumento lojas={[]} inicial={{ categoria, nome: '', vinculo: { tipo, id }, vinculoRotulo: rotulo, lojaId: lojaId || null }} aoFechar={() => setNovo(false)} />}</div>;
}

export function Documentos() {
  const s = useSessao(), L = useLojaSel(), [cat, setCat] = useState(''), [q, setQ] = useState(''), [novo, setNovo] = useState(false);
  const itens = useDocumentos({ lojaId: L.loja || undefined });
  const l = (itens || []).filter((d: any) => (!cat || d.categoria === cat) && (!q || `${d.nome} ${d.descricao || ''} ${d.vinculo?.rotulo || ''}`.toLowerCase().includes(q.toLowerCase())));
  return <div className="col">
    <Topo titulo="Documentos" sub="Notas fiscais, comprovantes, documentos de fornecedores, pedidos, termos e transferências. Cada download fica registrado na auditoria." acoes={s.pode('documentos.cadastrar') && <button className="btn" onClick={() => setNovo(true)}>Enviar documento</button>} />
    {itens && <div className="kpis"><Kpi rotulo="Documentos" valor={itens.length} icone={<FileText />} /><Kpi rotulo="Neste mês" valor={itens.filter((d: any) => (d.em || d.criadoEm || 0) >= new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime()).length} icone={<Paperclip />} tom="ok" /><Kpi rotulo="Categorias em uso" valor={new Set(itens.map((d: any) => d.categoria)).size} icone={<FolderOpen />} tom="neutro" /></div>}
    <div className="linha">{L.seletor}<select className="inp" style={{ width: 'auto' }} value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Todas as categorias</option>{Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v as string}{itens ? ` (${itens.filter((d: any) => d.categoria === k).length})` : ''}</option>)}</select><input className="inp" style={{ maxWidth: 260 }} placeholder="Buscar por nome ou protocolo" value={q} onChange={(e) => setQ(e.target.value)} /></div>
    <div className="card rolagem">{!itens ? (L.loja || ['ADMIN', 'FINANCEIRO'].includes(s.membro?.papel || '') ? <Carregando /> : <div className="vazio">Escolha a loja.</div>) : <TabelaDocs itens={l} podeExcluir={s.pode('documentos.alterar')} />}</div>
    {novo && <EnviarDocumento lojas={L.lojas} inicial={{ categoria: '', nome: '', lojaId: L.loja || (s.escopo === 'todas' ? '' : L.lojas[0]?.id) }} aoFechar={() => setNovo(false)} />}
  </div>;
}

// ====================================================================================================== garantias

const ST_AST: Record<string, [string, string]> = { ABERTA: ['Aberta', 'alerta'], ENVIADA: ['Na assistência técnica', 'azul'], EM_REPARO: ['Em reparo', 'azul'], PRONTA: ['Pronta para retirada', 'ok'], ENTREGUE: ['Entregue', 'ok'], RECUSADA: ['Recusada', ''], TROCA: ['Troca do aparelho', 'ok'], CANCELADA: ['Cancelada', ''] };
const SeloAst = ({ s }: { s: string }) => <span className={'selo ' + (ST_AST[s]?.[1] ?? '')}>{ST_AST[s]?.[0] || s}</span>;
const PROX: Record<string, string[]> = { ABERTA: ['ENVIADA', 'EM_REPARO', 'PRONTA', 'RECUSADA', 'TROCA', 'CANCELADA'], ENVIADA: ['EM_REPARO', 'PRONTA', 'RECUSADA', 'TROCA'], EM_REPARO: ['PRONTA', 'RECUSADA', 'TROCA'], PRONTA: ['ENTREGUE', 'TROCA'] };
const ROT_ETAPA: Record<string, string> = { ENVIADA: 'Enviar à assistência técnica', EM_REPARO: 'Em reparo', PRONTA: 'Pronta para retirada', ENTREGUE: 'Entregar ao cliente', RECUSADA: 'Recusar', TROCA: 'Resolver com troca', CANCELADA: 'Cancelar' };
const ACESS = ['Carregador', 'Cabo', 'Fone', 'Capa', 'Caixa', 'Chip', 'Cartão de memória'];

export function Garantias() {
  const s = useSessao(), toast = useToast(), L = useLojaSel(), [aba, setAba] = useState('consulta'), [busca, setBusca] = useState(''), [g, setG] = useState<any>(null), [abrir, setAbrir] = useState<any>(null), [sel, setSel] = useState<string | null>(null), [venc, setVenc] = useState<any>(null);
  const q = useMemo(() => (L.loja ? query(T(s.tid!, 'assistencias'), where('lojaId', '==', L.loja), orderBy('criadoEm', 'desc'), limit(300)) : null), [s.tid, L.loja]);
  const ass = useLista(s.pode('garantias.cadastrar') ? q : null, [q]).itens;
  useEffect(() => { if (aba === 'vencendo' && !venc) api('garantiasVencendo', { dias: 30 }).then(setVenc).catch((e) => toast(e.message, true)); }, [aba]);
  async function consultar() { const t = busca.trim(), d = t.replace(/\D/g, ''); setG(null); setG(await api('consultarGarantia', d.length === 15 ? { imei: d } : /^[A-Z]{3}-\d+$/i.test(t) ? { codigo: t } : { protocolo: t })); }
  return <div className="col">
    <Topo titulo="Garantias e assistência" sub="Consulta pelo IMEI, código do aparelho ou protocolo da venda. A assistência registra o defeito, gera o termo e controla o prazo legal de 30 dias." />
    <div className="abas" style={{ maxWidth: 520 }}>{[['consulta', 'Consultar garantia'], ['guia', 'Guia de garantia'], ...(s.pode('garantias.cadastrar') ? [['assistencias', 'Assistências']] : []), ['vencendo', 'Vencendo em 30 dias']].map(([k, t]) => <button key={k} className={aba === k ? 'on' : ''} onClick={() => setAba(k)}>{t}</button>)}</div>
    {aba === 'guia' && <GuiaGarantia />}
    {aba === 'consulta' && <>
      <div className="card linha"><input className="inp mono" style={{ flex: 1 }} autoFocus placeholder="IMEI, APA-00001 ou protocolo da venda" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && busca.trim()) consultar().catch((x) => toast(x.message, true)); }} /><BotaoAcao desabilitado={!busca.trim()} acao={consultar}>Consultar</BotaoAcao></div>
      {g && <div className="card col">
        <div className="linha entre"><div><b>{g.aparelho.descricao}</b><div className="peq mono">IMEI {g.aparelho.imei} · {g.aparelho.codigo}</div></div>
          <span className={'selo ' + (g.situacao === 'EM_GARANTIA' ? 'ok' : g.situacao === 'VENCIDA' ? 'alerta' : '')}>{g.situacao === 'EM_GARANTIA' ? `Em garantia · ${g.diasRestantes} dia(s)` : g.situacao === 'VENCIDA' ? 'Garantia vencida' : 'Sem garantia ao cliente'}</span></div>
        <div className="grade g3 peq">
          <div><span className="mut">Cliente</span><div>{g.cliente?.nome || '—'}{g.cliente?.cpfMasc ? ` · ${g.cliente.cpfMasc}` : ''}</div></div>
          <div><span className="mut">Venda</span><div className="mono">{g.venda ? `${g.venda.protocolo} · ${dia(g.venda.em)}` : '—'}</div><div>{g.venda?.lojaNome}{g.venda?.vendedorNome ? ` · ${g.venda.vendedorNome}` : ''}</div></div>
          <div><span className="mut">Nota fiscal · garantia até</span><div>{g.venda?.notaFiscal ? `NFC-e ${g.venda.notaFiscal.numero} série ${g.venda.notaFiscal.serie}` : 'Sem NFC-e'} · {dia(g.garantiaAte)}</div></div>
        </div>
        {g.assistencias.length > 0 && <table className="tab"><tbody>{g.assistencias.map((a: any) => <tr key={a.id} style={{ cursor: s.pode('garantias.cadastrar') ? 'pointer' : 'default' }} onClick={() => s.pode('garantias.cadastrar') && setSel(a.id)}><td className="mono">{a.codigo}</td><td>{a.defeito}</td><td className="peq">{dia(a.criadoEm)}</td><td><SeloAst s={a.status} /></td></tr>)}</tbody></table>}
        {s.pode('garantias.cadastrar') && g.aparelho.status === 'VENDIDO' && !g.assistencias.some((a: any) => !['ENTREGUE', 'RECUSADA', 'TROCA', 'CANCELADA'].includes(a.status)) && <div><button className="btn" onClick={() => setAbrir({ aparelhoId: g.aparelho.id, lojaId: L.loja || L.lojas[0]?.id || '', defeito: '', estado: '', acessorios: [], senhaInformada: false, contato: '', foraDaGarantia: g.situacao !== 'EM_GARANTIA' })}>Abrir assistência</button></div>}
      </div>}
    </>}
    {aba === 'assistencias' && <><div className="linha">{L.seletor}</div><div className="card rolagem">{!L.loja ? <div className="vazio">Escolha a loja.</div> : !ass ? <Carregando /> : !ass.length ? <div className="vazio">Nenhuma assistência.</div> : <table className="tab"><thead><tr><th>Nº</th><th>Aparelho</th><th>Cliente</th><th>Aberta</th><th>Prazo legal</th><th>Situação</th></tr></thead><tbody>
      {ass.map((a: any) => { const falta = Math.ceil((a.prazoLegal - Date.now()) / 864e5), aberta = ['ABERTA', 'ENVIADA', 'EM_REPARO'].includes(a.status);
        return <tr key={a.id} style={{ cursor: 'pointer' }} onClick={() => setSel(a.id)}><td className="mono">{a.codigo}</td><td>{a.aparelho.descricao}<div className="peq mono mut">{a.aparelho.imei}</div></td><td className="peq">{a.cliente?.nome || '—'}</td><td className="peq">{dia(a.criadoEm)}</td>
          <td className="peq" style={{ color: aberta && falta <= 5 ? 'var(--erro)' : undefined }}>{aberta ? (falta >= 0 ? `${falta} dia(s)` : `${-falta} dia(s) atrasada`) : '—'}</td><td><SeloAst s={a.status} />{!a.emGarantia && <div className="peq mut">fora da garantia</div>}</td></tr>; })}
    </tbody></table>}</div></>}
    {aba === 'vencendo' && <div className="card rolagem">{!venc ? <Carregando /> : !venc.itens.length ? <div className="vazio">Nenhuma garantia vence nos próximos 30 dias.</div> : <table className="tab"><thead><tr><th>Aparelho</th><th>Cliente</th><th>Venda</th><th>Vence em</th></tr></thead><tbody>
      {venc.itens.map((x: any) => <tr key={x.aparelho.id}><td>{x.aparelho.descricao}<div className="peq mono mut">{x.aparelho.imei}</div></td><td className="peq">{x.cliente?.nome || '—'}</td><td className="peq mono">{x.venda?.protocolo}</td><td>{dia(x.garantiaAte)} <span className="peq mut">({x.diasRestantes} dia(s))</span></td></tr>)}</tbody></table>}</div>}
    {abrir && <Modal larga titulo="Abrir assistência" aoFechar={() => setAbrir(null)} rodape={<BotaoAcao desabilitado={!abrir.defeito.trim() || !abrir.lojaId} acao={async () => {
      const r = await api('abrirAssistencia', abrir); const pdf = pdfAssistencia({ ...r, criadoPor: s.membro?.nome }, s.empresa?.nome || 'DATACON', 'ENTRADA');
      if (s.pode('documentos.cadastrar')) await enviarArquivo(pdf.output('blob'), { categoria: 'TERMO', nome: `Termo de entrada ${r.codigo}`, vinculo: { tipo: 'ASSISTENCIA', id: r.id } }).catch(() => toast('Termo gerado, mas não foi arquivado nos documentos', true));
      pdf.save(`termo-${r.codigo}.pdf`); toast(`Assistência ${r.codigo} aberta. Imprima o termo para o cliente assinar.`); setAbrir(null); setSel(r.id); consultar().catch(() => null); }}>Abrir e gerar termo</BotaoAcao>}>
      <div className="col">
        {abrir.foraDaGarantia && <Aviso tipo="alerta">A garantia deste aparelho já venceu. A assistência será registrada como serviço fora da garantia.</Aviso>}
        <div className="grade g2"><Campo rotulo="Loja que recebe"><select className="inp" value={abrir.lojaId} onChange={(e) => setAbrir({ ...abrir, lojaId: e.target.value })}>{L.lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo>
          <Campo rotulo="Contato do cliente (opcional)"><input className="inp" value={abrir.contato} onChange={(e) => setAbrir({ ...abrir, contato: e.target.value })} /></Campo></div>
        <Campo rotulo="Defeito relatado pelo cliente"><textarea className="inp" rows={3} value={abrir.defeito} onChange={(e) => setAbrir({ ...abrir, defeito: e.target.value })} /></Campo>
        <Campo rotulo="Estado do aparelho (riscos, trincas, umidade)"><input className="inp" value={abrir.estado} onChange={(e) => setAbrir({ ...abrir, estado: e.target.value })} /></Campo>
        <div className="linha">{ACESS.map((x) => <label key={x} className="linha peq" style={{ gap: 4 }}><input type="checkbox" checked={abrir.acessorios.includes(x)} onChange={(e) => setAbrir({ ...abrir, acessorios: e.target.checked ? [...abrir.acessorios, x] : abrir.acessorios.filter((y: string) => y !== x) })} />{x}</label>)}</div>
        <label className="linha peq"><input type="checkbox" checked={abrir.senhaInformada} onChange={(e) => setAbrir({ ...abrir, senhaInformada: e.target.checked })} /> O cliente informou a senha de desbloqueio à loja (não anote a senha no sistema)</label>
      </div></Modal>}
    {sel && <DetalheAssistencia id={sel} aoFechar={() => setSel(null)} />}
  </div>;
}

function DetalheAssistencia({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const s = useSessao(), toast = useToast(), a = useDoc(doc(db, 'tenants', s.tid!, 'assistencias', id), [id]); const [et, setEt] = useState<any>(null);
  if (!a) return null;
  const final = ['ENTREGUE', 'RECUSADA', 'TROCA', 'CANCELADA'].includes(a.status);
  return <Modal larga titulo={`Assistência ${a.codigo}`} aoFechar={aoFechar} rodape={<>
    <button className="btn sec" onClick={() => pdfAssistencia(a, s.empresa?.nome || 'DATACON', 'ENTRADA').save(`termo-${a.codigo}.pdf`)}>Termo de entrada</button>
    {final && a.status !== 'CANCELADA' && <button className="btn sec" onClick={() => pdfAssistencia(a, s.empresa?.nome || 'DATACON', 'ENTREGA').save(`entrega-${a.codigo}.pdf`)}>Comprovante de entrega</button>}
    {(PROX[a.status] || []).map((e) => <button key={e} className={e === 'CANCELADA' || e === 'RECUSADA' ? 'btn sec' : 'btn'} onClick={() => setEt({ etapa: e, obs: '', assistenciaTecnica: '', os: '', laudo: '', protocoloTroca: '' })}>{ROT_ETAPA[e]}</button>)}</>}>
    <div className="col">
      <div className="linha entre"><SeloAst s={a.status} /><span className="peq mut">{a.lojaNome} · aberta {fmtData(a.criadoEm)} por {a.criadoPor}{a.emGarantia ? ' · na garantia' : ' · fora da garantia'}</span></div>
      <div className="grade g3 peq"><div><span className="mut">Aparelho</span><div>{a.aparelho.descricao}</div><div className="mono">{a.aparelho.imei}</div></div><div><span className="mut">Cliente</span><div>{a.cliente?.nome || '—'}</div><div>{a.contato || ''}</div></div><div><span className="mut">Venda</span><div className="mono">{a.venda?.protocolo || '—'}</div><div>garantia até {dia(a.garantiaAte)}</div></div></div>
      <div className="peq"><b>Defeito:</b> {a.defeito}{a.estado ? <> · <b>Estado:</b> {a.estado}</> : null}{a.acessorios?.length ? <> · <b>Acessórios:</b> {a.acessorios.join(', ')}</> : null}</div>
      {a.assistenciaTecnica && <div className="peq"><b>Assistência técnica:</b> {a.assistenciaTecnica.nome}{a.assistenciaTecnica.os ? ` · OS ${a.assistenciaTecnica.os}` : ''}</div>}
      {a.laudo && <div className="peq"><b>Laudo:</b> {a.laudo}</div>}
      {!final && <span className="peq" style={{ color: a.prazoLegal - Date.now() < 5 * 864e5 ? 'var(--erro)' : undefined }}>Prazo legal para a solução: {dia(a.prazoLegal)}</span>}
      <table className="tab"><tbody>{a.historico.map((h: any, n: number) => <tr key={n}><td className="peq">{fmtData(h.em)}</td><td>{h.evento}{h.obs && <div className="peq mut">{h.obs}</div>}</td><td className="peq">{h.por}</td></tr>)}</tbody></table>
      <div className="linha"><BotaoAcao classe="btn sec sm" acao={async () => { const o = prompt('Anotação:'); if (o) await api('atualizarAssistencia', { id, etapa: 'NOTA', obs: o }); }}>Anotar</BotaoAcao></div>
      <Anexos tipo="ASSISTENCIA" id={id} rotulo={a.codigo} categoria="ASSISTENCIA" lojaId={a.lojaId} />
    </div>
    {et && <Modal titulo={ROT_ETAPA[et.etapa]} aoFechar={() => setEt(null)} rodape={<BotaoAcao acao={async () => { await api('atualizarAssistencia', { id, ...et }); toast('Assistência atualizada'); setEt(null); }}>Confirmar</BotaoAcao>}>
      <div className="col">
        {et.etapa === 'ENVIADA' && <div className="grade g2"><Campo rotulo="Assistência técnica"><input className="inp" value={et.assistenciaTecnica} onChange={(e) => setEt({ ...et, assistenciaTecnica: e.target.value })} /></Campo><Campo rotulo="Nº da OS (opcional)"><input className="inp" value={et.os} onChange={(e) => setEt({ ...et, os: e.target.value })} /></Campo></div>}
        {['PRONTA', 'RECUSADA'].includes(et.etapa) && <Campo rotulo="Laudo técnico"><textarea className="inp" rows={3} value={et.laudo} onChange={(e) => setEt({ ...et, laudo: e.target.value })} /></Campo>}
        {et.etapa === 'TROCA' && <><Aviso>A troca do aparelho é feita em Vendas, com "Troca ou devolução" na venda original. Informe aqui o protocolo para ligar os dois.</Aviso><Campo rotulo="Protocolo da troca"><input className="inp mono" value={et.protocoloTroca} onChange={(e) => setEt({ ...et, protocoloTroca: e.target.value })} /></Campo></>}
        <Campo rotulo={['RECUSADA', 'CANCELADA', 'TROCA'].includes(et.etapa) ? 'Motivo' : 'Observação (opcional)'}><input className="inp" value={et.obs} onChange={(e) => setEt({ ...et, obs: e.target.value })} /></Campo>
      </div></Modal>}
  </Modal>;
}

// ====================================================================================================== SOLUTION

const CAT_SUP: Record<string, string> = { LOGIN: 'Login e acesso', CADASTRO: 'Cadastro', FUNCIONALIDADE: 'Dúvida sobre o sistema', PROBLEMA: 'Problema técnico', CANCELAMENTO: 'Solicitação de cancelamento', OUTRO: 'Outro assunto' };
const ST_SUP: Record<string, [string, string]> = { BOT: ['Com a VIVI', ''], HUMANO: ['Com o atendente', 'azul'], CONCLUIDO: ['Concluído', 'ok'] };

const ST_COR: Record<string, string> = { BOT: '#7C3AED', HUMANO: '#D97706', CONCLUIDO: '#16A34A' };
const protFmt = (p: string) => (/^\d{10}$/.test(p || '') ? `${p.slice(0, 4)}.${p.slice(4)}` : p || '—');
const abrirChat = () => window.dispatchEvent(new Event('dc-abrir-chat'));

export function Suporte() {
  const s = useSessao(), toast = useToast(), interno = s.pode('suporte.alterar'), [ver, setVer] = useState<'meus' | 'empresa'>('meus'), [novo, setNovo] = useState<any>(null), [sel, setSel] = useState<string | null>(null);
  const [aba, setAba] = useState('TODOS'), [busca, setBusca] = useState(''), [ajuda, setAjuda] = useState(''), [art, setArt] = useState<string | null>(null);
  const q = useMemo(() => (ver === 'empresa' && interno ? query(collection(db, 'suporteChamados'), where('tid', '==', s.tid), orderBy('atualizadoEm', 'desc'), limit(200)) : query(collection(db, 'suporteChamados'), where('tid', '==', s.tid), where('uid', '==', s.user!.uid), orderBy('atualizadoEm', 'desc'), limit(100))), [s.tid, ver]);
  const { itens } = useLista(q, [q]);
  const L = useLojas() || [];
  const todos = (itens || []).filter(visivelNaEmpresa), abertos = todos.filter((c: any) => c.status !== 'CONCLUIDO'), notas = (itens || []).filter((c: any) => c.avaliacao).map((c: any) => c.avaliacao.nota);
  const inicioMes = (() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d.getTime(); })();
  const b = busca.trim().toLowerCase(), lista = todos.filter((c: any) => (aba === 'TODOS' || (aba === 'ABERTOS' ? c.status !== 'CONCLUIDO' : c.status === 'CONCLUIDO')) && (!b || `${c.protocolo} ${c.assunto} ${c.nome}`.toLowerCase().includes(b)));
  const nb = ajuda.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const kb: any[] = useLista(useMemo(() => query(collection(db, 'baseConhecimento'), where('ativo', '==', true), limit(200)), []), []).itens || [];
  const artigos = [...kb.map((k) => ({ id: 'kb_' + k.id, titulo: k.titulo, texto: k.texto, palavras: k.palavras || [] })), ...ARTIGOS].filter((a) => !nb || `${a.titulo} ${a.texto} ${(a.palavras || []).join(' ')}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(nb)).slice(0, nb ? 8 : 6);
  return <div className="col">
    <Topo titulo="SOLUTION" sub="Ajuda na hora com a VIVI, a assistente virtual, atendimento humano quando precisar e o histórico de todos os seus atendimentos." />
    <div className="sup-hero">
      <div className="col" style={{ gap: 6, flex: 1, minWidth: 260 }}>
        <b style={{ fontSize: 20 }}>Como podemos ajudar, {(s.membro?.nome || '').split(' ')[0]}?</b>
        <span style={{ opacity: .85 }}>A VIVI, assistente virtual, responde na hora sobre vendas, caixa, estoque, acesso e Minhas Metas. Se não resolver, um atendente do SOLUTION assume a conversa e informa o número do protocolo.</span>
        <div className="linha" style={{ gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
          {s.pode('suporte.cadastrar') && <button className="btn sup-btn" onClick={abrirChat}>Conversar agora</button>}
          {s.pode('suporte.cadastrar') && <button className="btn sup-btn sec" onClick={() => setNovo({ categoria: 'FUNCIONALIDADE', assunto: '', mensagem: '', lojaId: '', referencia: '', atendente: false })}>Abrir chamado detalhado</button>}
        </div>
      </div>
      <div className="sup-busca"><span className="peq" style={{ opacity: .85 }}>Buscar na ajuda</span><input className="inp" placeholder="Ex.: abrir o caixa, trocar senha, IMEI" value={ajuda} onChange={(e) => setAjuda(e.target.value)} /></div>
    </div>
    <div className="grade g2" style={{ alignItems: 'start' }}>
      <div className="card col"><b>{nb ? 'Resultados da ajuda' : 'Perguntas frequentes'}</b>
        {!artigos.length ? <span className="peq mut">Nada encontrado. Converse com a VIVI: ela procura por você.</span> : artigos.map((a) => <div key={a.id} className="sup-art">
          <button onClick={() => setArt(art === a.id ? null : a.id)}><span>{a.titulo}</span><span>{art === a.id ? '−' : '+'}</span></button>
          {art === a.id && <div className="peq" style={{ whiteSpace: 'pre-wrap', padding: '4px 2px 8px', lineHeight: 1.6 }}>{a.texto}</div>}</div>)}</div>
      <div className="col" style={{ gap: 12 }}>
        <div className="grade g2">
          <div className="card col" style={{ gap: 2 }}><span className="peq mut">Em aberto</span><b style={{ fontSize: 22 }}>{abertos.length}</b></div>
          <div className="card col" style={{ gap: 2 }}><span className="peq mut">Com atendente</span><b style={{ fontSize: 22 }}>{todos.filter((c: any) => c.status === 'HUMANO').length}</b></div>
          <div className="card col" style={{ gap: 2 }}><span className="peq mut">Concluídos no mês</span><b style={{ fontSize: 22 }}>{(itens || []).filter((c: any) => c.status === 'CONCLUIDO' && c.atualizadoEm >= inicioMes).length}</b></div>
          <div className="card col" style={{ gap: 2 }}><span className="peq mut">Avaliação média</span><b style={{ fontSize: 22 }}>{notas.length ? (notas.reduce((a: number, x: number) => a + x, 0) / notas.length).toFixed(1).replace('.', ',') : '—'}<span className="peq mut"> / 5</span></b></div>
        </div>
        <div className="card col peq" style={{ gap: 4 }}><b>Como funciona</b><span className="mut">A VIVI atende a qualquer hora. Quando passa para um atendente, ele informa o número do protocolo e o chat mostra um aviso.</span><span className="mut">Nunca escreva CPF, telefone ou dados de clientes: o suporte não precisa deles.</span></div>
      </div>
    </div>
    <div className="card col">
      <div className="linha entre" style={{ flexWrap: 'wrap' }}>
        <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
          {interno && <div className="abas sup-abas">{[['meus', 'Meus'], ['empresa', 'Da empresa']].map(([k, t]) => <button key={k} className={ver === k ? 'on' : ''} onClick={() => setVer(k as any)}>{t}</button>)}</div>}
          <span className="peq mut">Atendimentos concluídos ficam registrados no SOLUTION. Para um assunto novo, abra um novo atendimento informando o protocolo anterior, se tiver.</span>
        </div>
        <input className="inp" style={{ maxWidth: 280 }} placeholder="Protocolo, assunto ou pessoa" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      <div className="rolagem">{!itens ? <Carregando /> : !lista.length ? <div className="vazio">{aba === 'ABERTOS' ? 'Nenhum atendimento em aberto.' : 'Nenhum atendimento.'}</div> : <table className="tab"><thead><tr><th>Protocolo</th><th>Assunto</th>{ver === 'empresa' && <th>Aberto por</th>}<th>Canal</th><th>Atualizado</th><th>Situação</th><th>Nota</th></tr></thead><tbody>
        {lista.map((c: any) => { const novoMsg = c.naoLidoUsuario && c.uid === s.user!.uid; return <tr key={c.id} className="clic" style={{ fontWeight: novoMsg ? 600 : 400 }} onClick={() => setSel(c.id)}>
          <td className="mono">{novoMsg && <i className="sup-ponto" title="Resposta nova" />}{protFmt(c.protocolo)}</td><td>{c.assunto}<div className="peq mut">{CAT_SUP[c.categoria]}</div></td>{ver === 'empresa' && <td className="peq">{c.nome}</td>}
          <td className="peq">{c.origemChat ? 'Chat' : 'Chamado'}</td><td className="peq">{fmtData(c.atualizadoEm)}</td>
          <td><span className="sup-st" style={{ color: ST_COR[c.status], background: ST_COR[c.status] + '18' }}>{ST_SUP[c.status][0]}</span></td>
          <td className="peq" style={{ color: '#F59E0B', whiteSpace: 'nowrap' }}>{c.avaliacao ? '★'.repeat(c.avaliacao.nota) : '—'}</td></tr>; })}
      </tbody></table>}</div>
    </div>
    {novo && <Modal larga titulo="Novo chamado" aoFechar={() => setNovo(null)} rodape={<BotaoAcao desabilitado={!novo.assunto.trim() || !novo.mensagem.trim()} acao={async () => { if (!navigator.onLine) { await enfileirar('abrirChamado', novo, `Chamado: ${novo.assunto}`, s.tid!); setNovo(null); toast('Sem internet: o chamado será enviado quando a conexão voltar.'); return; } const r = await api('abrirChamado', { ...novo, _idem: novaChave() }); setNovo(null); setSel(r.id); }}>Abrir chamado</BotaoAcao>}>
      <div className="col">
        <Aviso>Não escreva CPF, telefone ou outros dados de clientes no chamado: a equipe do SOLUTION não precisa deles e não tem acesso aos dados da sua empresa.</Aviso>
        <div className="grade g3"><Campo rotulo="Assunto do chamado"><select className="inp" value={novo.categoria} onChange={(e) => setNovo({ ...novo, categoria: e.target.value })}>{Object.entries(CAT_SUP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
          <Campo rotulo="Loja (opcional)"><select className="inp" value={novo.lojaId} onChange={(e) => setNovo({ ...novo, lojaId: e.target.value })}><option value="">—</option>{L.filter((l) => s.escopo === 'todas' || (s.membro?.lojas || []).includes(l.id)).map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo>
          {novo.categoria === 'CANCELAMENTO' && <Campo rotulo="Protocolo (ordem ou venda)"><input className="inp mono" value={novo.referencia} onChange={(e) => setNovo({ ...novo, referencia: e.target.value })} /></Campo>}</div>
        <Campo rotulo="Título"><input className="inp" value={novo.assunto} onChange={(e) => setNovo({ ...novo, assunto: e.target.value })} /></Campo>
        <Campo rotulo="Descreva o que aconteceu ou a sua dúvida"><textarea className="inp" rows={5} value={novo.mensagem} onChange={(e) => setNovo({ ...novo, mensagem: e.target.value })} /></Campo>
        <label className="linha peq"><input type="checkbox" checked={!!novo.atendente} onChange={(e) => setNovo({ ...novo, atendente: e.target.checked })} /> Prefiro falar direto com um atendente</label>
      </div></Modal>}
    {sel && <ChatChamado id={sel} aoFechar={() => setSel(null)} />}
  </div>;
}

function ChatChamado({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const s = useSessao(), toast = useToast(), c = useDoc(doc(db, 'suporteChamados', id), [id]), [t, setT] = useState(''), [nota, setNota] = useState(0), [com, setCom] = useState('');
  const meu = c?.uid === s.user!.uid;
  const [anexo, setAnexo] = useState<File | null>(null);
  useEffect(() => { api('atualizarChamado', { id }).catch(() => null); }, [id, c?.naoLidoUsuario]);
  if (!c) return null;
  const cor: Record<string, string> = { user: 'var(--pri)', interno: '#6b7280', bot: '#475569', atendente: '#0f766e' };
  return <Modal larga titulo={`${c.protocolo ? `Protocolo ${protFmt(c.protocolo)}` : 'Atendimento'} · ${c.assunto}`} aoFechar={aoFechar} rodape={c.status !== 'CONCLUIDO' ? <>
    {c.status === 'BOT' && meu && <><BotaoAcao classe="btn sec" acao={() => api('concluirChamado', { id })}>Isso resolveu</BotaoAcao><BotaoAcao classe="btn sec" acao={() => api('pedirAtendente', { id })}>Falar com um atendente</BotaoAcao></>}
    {c.status === 'HUMANO' && meu && <BotaoAcao classe="btn sec" confirmar="Concluir o chamado?" acao={() => api('concluirChamado', { id })}>Concluir</BotaoAcao>}</> : null}>
    <div className="col">
      <div className="linha entre peq"><span className={'selo ' + ST_SUP[c.status][1]}>{ST_SUP[c.status][0]}</span><span className="mut">{CAT_SUP[c.categoria]}{c.lojaNome ? ` · ${c.lojaNome}` : ''} · aberto por {c.nome} em {fmtData(c.criadoEm)}</span></div>
      <div className="col" style={{ maxHeight: 380, overflow: 'auto', gap: 8, padding: 4 }}>
        {c.msgs.map((m: any, n: number) => { const minha = m.de === 'user' || m.de === 'interno';
          return <div key={n} style={{ alignSelf: minha ? 'flex-end' : 'flex-start', maxWidth: '82%', background: minha ? 'var(--fundo)' : '#fff', border: '1px solid var(--linha2)', borderLeft: `3px solid ${cor[m.de] || '#999'}`, borderRadius: 8, padding: '8px 10px' }}>
            <div className="peq" style={{ fontWeight: 600, color: cor[m.de] }}>{m.por}</div>{!(m.arquivo && m.t === `Arquivo: ${m.arquivo.nome}`) && <div style={{ whiteSpace: 'pre-wrap' }}>{m.t}</div>}{m.link?.url && /^https:\/\//.test(m.link.url) && <a className="btn sec sm" href={m.link.url} target="_blank" rel="noopener noreferrer">{m.link.texto || 'Abrir o link'}</a>}{m.arquivo && <ChipArquivo a={m.arquivo} baixar={() => baixarArquivo({ id, arquivo: m.arquivo.id })} />}<div className="peq mut" style={{ textAlign: 'right' }}>{fmtData(m.em)}</div></div>; })}
      </div>
      {c.status === 'CONCLUIDO' && <span className="peq mut">Atendimento encerrado. Para continuar, inicie um novo chat.</span>}
      {c.status !== 'CONCLUIDO' && <div className="linha"><textarea className="inp" rows={2} style={{ flex: 1 }} placeholder="Escreva sua mensagem" value={t} onChange={(e) => setT(e.target.value)} />
        <label className="btn sec" title="Anexar arquivo (até 5 MB)">Anexo{anexo ? ' (1)' : ''}<input type="file" hidden accept={ACEITA} onChange={(e) => { setAnexo(e.target.files?.[0] || null); e.target.value = ''; }} /></label>
        <BotaoAcao desabilitado={!t.trim() && !anexo} acao={async () => { await api('mensagemChamado', { id, texto: t, ...(anexo ? { anexo: await lerArquivo(anexo) } : {}) }); setT(''); setAnexo(null); }}>Enviar</BotaoAcao></div>}
      {anexo && <span className="peq mut">Arquivo: {anexo.name} <button className="btn sec sm" onClick={() => setAnexo(null)}>Tirar</button></span>}
      {c.status === 'CONCLUIDO' && meu && !c.avaliacao && <div className="card col" style={{ boxShadow: 'none' }}><b>Como foi o atendimento?</b>
        <div className="linha">{[1, 2, 3, 4, 5].map((n) => <button key={n} className="btn sec sm" aria-label={`${n} estrela(s)`} onClick={() => setNota(n)}><Star size={16} fill={n <= nota ? '#f59e0b' : 'none'} color={n <= nota ? '#f59e0b' : '#94a3b8'} /></button>)}</div>
        <input className="inp" placeholder="Comentário (opcional)" value={com} onChange={(e) => setCom(e.target.value)} />
        <div><BotaoAcao desabilitado={!nota} acao={async () => { await api('avaliarChamado', { id, nota, comentario: com }); toast('Obrigado pela avaliação'); }}>Enviar avaliação</BotaoAcao></div></div>}
      {c.avaliacao && <span className="peq mut">Avaliado com nota {c.avaliacao.nota}.</span>}
    </div></Modal>;
}

// ====================================================================================================== Central de notificações

const TIPOS: Record<string, { nome: string; critico?: boolean }> = {
  NOVA_VENDA: { nome: 'Nova venda' }, PAGAMENTO_CONFIRMADO: { nome: 'Pagamento confirmado' }, PAGAMENTO_PENDENTE: { nome: 'Pagamento pendente' }, RESERVA_VENCIDA: { nome: 'Reserva vencida' }, DESCONTO: { nome: 'Desconto para autorizar' }, CANCELAMENTO: { nome: 'Venda cancelada' },
  CANCELAMENTO_SOLICITADO: { nome: 'Cancelamento solicitado', critico: true }, CANCELAMENTO_ADMINISTRATIVO: { nome: 'Cancelamento pela plataforma', critico: true }, ESTORNO: { nome: 'Estorno' }, ESTOQUE_BAIXO: { nome: 'Estoque baixo' }, ESTOQUE_ESGOTADO: { nome: 'Estoque esgotado' },
  PRODUTO_PARADO: { nome: 'Produto parado' }, IDADE_ESTOQUE: { nome: 'Idade do estoque' }, DIVERGENCIA_ESTOQUE: { nome: 'Divergência de estoque', critico: true }, DIVERGENCIA_CAIXA: { nome: 'Divergência de caixa', critico: true },
  TRANSFERENCIA: { nome: 'Transferência' }, COMPRA: { nome: 'Compras' }, APROVACAO_USUARIO: { nome: 'Aprovação de cadastro' }, APROVACAO_CADASTRO: { nome: 'Cadastro da empresa' }, USUARIO_ATIVO: { nome: 'Acesso ativado' },
  CHAMADO_RESPONDIDO: { nome: 'Chamado respondido' }, PREMIO_RANKING: { nome: 'Premiação do ranking' }, META: { nome: 'Metas' }, META_ATINGIDA: { nome: 'Meta atingida' }, COMISSAO: { nome: 'Comissões' }, CAMPANHA: { nome: 'Campanhas' }, ASSISTENCIA: { nome: 'Assistência técnica' },
  ASSISTENCIA_PRAZO: { nome: 'Prazo da assistência', critico: true }, GARANTIA_VENCENDO: { nome: 'Garantia vencendo' }, RESUMO_DIARIO: { nome: 'Resumo diário' }, SITUACAO_EMPRESA: { nome: 'Situação da empresa', critico: true }, ATIVIDADE_SUSPEITA: { nome: 'Atividade suspeita', critico: true },
};
export function usePreferenciasAvisos() { const s = useSessao(); return useDoc(doc(db, 'tenants', s.tid!, 'preferencias', s.user!.uid), [s.tid]) as any; }

export function CentralNotificacoes() {
  const s = useSessao(), toast = useToast(), itens = useNotificacoes(300), pref = usePreferenciasAvisos(), mudos: string[] = pref?.mudos || [];
  const [tipo, setTipo] = useState(''), [so, setSo] = useState(false), [aba, setAba] = useState('avisos');
  const l = (itens || []).filter((n: any) => !mudos.includes(n.tipo) && (!tipo || n.tipo === tipo) && (!so || !n.lida));
  const naoLidas = l.filter((n: any) => !n.lida);
  return <div className="col">
    <Topo titulo="Notificações" acoes={aba === 'avisos' && naoLidas.length > 0 && <BotaoAcao classe="btn sec" acao={async () => { const b = writeBatch(db); naoLidas.slice(0, 400).forEach((n: any) => b.update(doc(db, 'tenants', s.tid!, 'notificacoes', n.id), { lida: true })); await b.commit(); toast('Todas marcadas como lidas'); }}>Marcar todas como lidas</BotaoAcao>} />
    <div className="abas" style={{ maxWidth: 480 }}>{[['avisos', 'Avisos'], ['preferencias', 'Preferências'], ...(s.pode('configuracoes.alterar') ? [['integracao', 'Integração externa']] : [])].map(([k, t]) => <button key={k} className={aba === k ? 'on' : ''} onClick={() => setAba(k)}>{t}</button>)}</div>
    {aba === 'avisos' && <><div className="linha"><select className="inp" style={{ width: 'auto' }} value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(TIPOS).filter(([k]) => !mudos.includes(k)).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}</select><label className="linha peq"><input type="checkbox" checked={so} onChange={(e) => setSo(e.target.checked)} /> Só não lidas</label></div>
      <div className="card">{!itens ? <Carregando /> : !l.length ? <div className="vazio">Nenhuma notificação.</div> : l.map((n: any) => <div key={n.id} className="linha entre" style={{ padding: '10px 0', borderBottom: '1px solid var(--linha2)' }}>
        <div><div style={{ fontWeight: n.lida ? 400 : 600 }}>{n.texto}</div><div className="peq mut">{TIPOS[n.tipo]?.nome || n.tipo} · {fmtData(n.em)}</div></div>
        {!n.lida && <button className="btn sec sm" onClick={() => updateDoc(doc(db, 'tenants', s.tid!, 'notificacoes', n.id), { lida: true })}>Marcar como lida</button>}</div>)}</div></>}
    {aba === 'preferencias' && <div className="card col"><span className="peq mut">Desmarque os avisos que você não quer ver. Avisos críticos (divergências, cancelamentos, prazos e atividade suspeita) não podem ser desligados.</span>
      <div className="grade g3">{Object.entries(TIPOS).map(([k, v]) => <label key={k} className="linha peq" style={{ opacity: v.critico ? 0.6 : 1 }}><input type="checkbox" disabled={v.critico} checked={!mudos.includes(k)} onChange={async (e) => { await api('salvarPreferenciasAvisos', { mudos: e.target.checked ? mudos.filter((x) => x !== k) : [...mudos, k] }); }} />{v.nome}{v.critico ? ' (crítico)' : ''}</label>)}</div></div>}
    {aba === 'integracao' && <WebhookAvisos />}
  </div>;
}

function WebhookAvisos() {
  const toast = useToast(), [st, setSt] = useState<any>(null), [f, setF] = useState<any>(null), [n, setN] = useState(0);
  useEffect(() => { api('statusWebhookAvisos').then((x) => { setSt(x); setF({ ativo: x.ativo, url: x.url, tipos: x.tipos, segredo: '' }); }); }, [n]);
  if (!st || !f) return <Carregando />;
  return <div className="card col"><b>Enviar avisos para outro sistema</b>
    <span className="peq mut">Cada aviso escolhido é enviado na hora, por POST em JSON, para o endereço https informado, assinado com HMAC-SHA256 (cabeçalhos X-Datacon-Ts e X-Datacon-Assinatura, sobre "ts.corpo"). O envio leva o tipo, o texto, a loja e a data; nunca dados de clientes além do que o próprio aviso já mostra.</span>
    <div className="grade g3"><label className="linha"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ligado</label>
      <Campo rotulo="Endereço"><input className="inp" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" /></Campo>
      <Campo rotulo={st.temSegredo ? 'Segredo (deixe vazio para manter)' : 'Segredo (32+ caracteres)'}><input className="inp" type="password" autoComplete="new-password" value={f.segredo} onChange={(e) => setF({ ...f, segredo: e.target.value })} /></Campo></div>
    <div className="grade g3">{Object.entries(TIPOS).map(([k, v]) => <label key={k} className="linha peq"><input type="checkbox" checked={f.tipos.includes(k)} onChange={(e) => setF({ ...f, tipos: e.target.checked ? [...f.tipos, k] : f.tipos.filter((x: string) => x !== k) })} />{v.nome}</label>)}</div>
    {st.ultimoEnvio && <Aviso tipo={st.ultimoEnvio.ok ? 'ok' : 'erro'}>Último envio {fmtData(st.ultimoEnvio.em)} ({TIPOS[st.ultimoEnvio.tipo]?.nome || st.ultimoEnvio.tipo}): {st.ultimoEnvio.mensagem}</Aviso>}
    <div><BotaoAcao acao={async () => { await api('salvarWebhookAvisos', f); toast('Integração salva'); setN(n + 1); }}>Salvar</BotaoAcao></div></div>;
}

/** Guia (certificado) de garantia em PDF: emitir pela venda e, para o administrador, logo, texto e prazos. */
function GuiaGarantia() {
  const s = useSessao(), toast = useToast(), g0 = (s.empresa as any)?.guiaGarantia || {}, admin = s.pode('configuracoes.alterar');
  const [prot, setProt] = useState(''), [f, setF] = useState<any>({ titulo: g0.titulo || 'Certificado de garantia', texto: g0.texto || TEXTO_GARANTIA_PADRAO, rodape: g0.rodape || '', logo: g0.logo || null,
    diasLojaAparelho: g0.diasLojaAparelho ?? 90, diasFabricanteAparelho: g0.diasFabricanteAparelho ?? 365, diasLojaAcessorio: g0.diasLojaAcessorio ?? 90, diasFabricanteAcessorio: g0.diasFabricanteAcessorio ?? 0 });
  const abrir = (v: any) => window.open(URL.createObjectURL(pdfGuiaGarantia(v, s.empresa!.nome, { ...g0, ...(admin ? f : {}) }).output('blob')), '_blank');
  async function emitir() {
    const r = await getDocs(query(T(s.tid!, 'vendas'), where('protocolo', '==', prot.trim().toUpperCase()), limit(1)));
    if (r.empty) throw new Error('Venda não encontrada. Confira o protocolo (ex.: VEN-000123).');
    const v: any = { id: r.docs[0].id, ...r.docs[0].data() };
    if (v.status !== 'PAGA') throw new Error('A guia de garantia sai só para venda paga.');
    abrir(v);
  }
  async function logo(e: any) {
    const a = e.target.files?.[0]; e.target.value = ''; if (!a) return;
    const img = new Image(); img.src = URL.createObjectURL(a); await img.decode();
    const k = Math.min(1, 600 / img.width, 300 / img.height), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', .85); if (url.length > 200000) return toast('Imagem grande demais mesmo reduzida. Use uma logo mais simples.', true);
    setF({ ...f, logo: url });
  }
  const exemplo = { protocolo: 'VEN-000000', criadoEm: Date.now(), lojaNome: 'Loja exemplo', vendedorNome: s.membro?.nome, clienteNome: 'Nome do cliente', clienteCpfMasc: '***.123.***-00', itens: [{ itemTipo: 'APARELHO', qtd: 1, descricao: 'Apple iPhone 15 128 GB Preto', imei: '356789012345678', codigo: 'APA-00001' }, { itemTipo: 'ACESSORIO', qtd: 1, descricao: 'Capa anti-impacto iPhone 15', codigo: 'CAP-00001' }] };
  return <div className="grade g2" style={{ alignItems: 'start' }}>
    <div className="card col"><h2>Emitir a guia</h2><span className="peq mut">Digite o protocolo da venda paga. A guia sai em PDF com a logo e o texto da loja, pronta para imprimir e entregar ao cliente.</span>
      <div className="linha" style={{ flexWrap: 'nowrap' }}><input className="inp mono" placeholder="VEN-000123" value={prot} onChange={(e) => setProt(e.target.value.toUpperCase())} /><BotaoAcao desabilitado={!prot.trim()} acao={emitir}>Emitir guia</BotaoAcao></div>
      <span className="peq mut">A guia também sai pelo botão "Guia de garantia" no comprovante, ao finalizar a venda.</span></div>
    {admin ? <div className="card col"><div className="linha entre"><h2>Como a guia aparece</h2><button className="btn sec sm" onClick={() => abrir(exemplo)}>Ver exemplo</button></div>
      <div className="linha" style={{ gap: 12 }}>{f.logo ? <img src={f.logo} alt="Logo da loja" style={{ maxHeight: 60, maxWidth: 180, border: '1px solid var(--linha)', borderRadius: 8, padding: 4 }} /> : <span className="peq mut">Sem logo</span>}
        <label className="btn sec sm">Enviar logo<input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={logo} /></label>{f.logo && <button className="btn sec sm" onClick={() => setF({ ...f, logo: null })}>Tirar</button>}</div>
      <Campo rotulo="Título"><input className="inp" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Campo>
      <div className="grade g2"><Campo rotulo="Aparelhos: garantia da loja (dias)"><input className="inp" type="number" value={f.diasLojaAparelho} onChange={(e) => setF({ ...f, diasLojaAparelho: e.target.value })} /></Campo><Campo rotulo="Aparelhos: garantia do fabricante (dias)"><input className="inp" type="number" value={f.diasFabricanteAparelho} onChange={(e) => setF({ ...f, diasFabricanteAparelho: e.target.value })} /></Campo>
        <Campo rotulo="Acessórios: garantia da loja (dias)"><input className="inp" type="number" value={f.diasLojaAcessorio} onChange={(e) => setF({ ...f, diasLojaAcessorio: e.target.value })} /></Campo><Campo rotulo="Acessórios: garantia do fabricante (dias)" dica="0 = conforme o fabricante"><input className="inp" type="number" value={f.diasFabricanteAcessorio} onChange={(e) => setF({ ...f, diasFabricanteAcessorio: e.target.value })} /></Campo></div>
      <Campo rotulo="Texto da garantia" dica="Use {loja} e {cliente}: o sistema troca pelos nomes."><textarea className="inp" rows={8} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} /></Campo>
      <Campo rotulo="Rodapé (opcional)"><input className="inp" value={f.rodape} onChange={(e) => setF({ ...f, rodape: e.target.value })} placeholder="Ex.: Assistência: (45) 99999-9999 · Rua..., Centro" /></Campo>
      <div className="linha fim"><button className="btn sec sm" onClick={() => setF({ ...f, texto: TEXTO_GARANTIA_PADRAO })}>Texto padrão</button><BotaoAcao acao={async () => { await api('salvarGuiaGarantia', f); toast('Guia de garantia salva'); }}>Salvar</BotaoAcao></div></div>
      : <div className="card col"><b>Logo, texto e prazos</b><span className="peq mut">Quem define é o administrador da empresa.</span></div>}
  </div>;
}
