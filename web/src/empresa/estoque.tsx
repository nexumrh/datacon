import { Anexos } from './etapa8';
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, query, orderBy, limit, where } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista } from '../dados';
import { Topo, Aviso, Modal, Campo, BotaoAcao, SeloStatus, fmtData, brl, fmtCnpj, fmtTel, mascaraCnpj, mascaraTel, useToast, BotoesRelatorio } from '../ui';
import { pdfRelatorio, entregarPdf } from '../documentos';
import { useLojas } from './paginas';
import { imeiValido, MOV_APARELHO, MOV_ACESSORIO, TipoAcessorio } from '@nucleo/estoque';
import { UFS } from '@nucleo/valida';
import { Abas, Kpi, Vazio } from '../ui';
import { Package, Activity, ArrowDownToLine, ArrowUpFromLine, AlertTriangle, Tag, Printer } from 'lucide-react';
import { BotaoLeitor } from './leitor';
import { perfilRamo, UNIDADES, GRADES_PADRAO, fracionada } from '@nucleo/ramos';
import { pdfEtiquetas, FORMATOS, Etiqueta } from '../etiquetas';

const T = (tid: string, c: string) => collection(db, 'tenants', tid, c);
const Carregando = () => <p className="mut">Carregando…</p>;
export const NOME_STATUS: Record<string, string> = { DISPONIVEL: 'Disponível', RESERVADO: 'Reservado', VENDIDO: 'Vendido', EM_TRANSFERENCIA: 'Em transferência', DANIFICADO: 'Danificado', PERDIDO: 'Perdido', EXTRAVIADO: 'Extraviado', ASSISTENCIA: 'Assistência', DEVOLVIDO_FORNECEDOR: 'Devolvido ao fornecedor' };
const COR_STATUS: Record<string, string> = { DISPONIVEL: 'ok', RESERVADO: 'azul', VENDIDO: '', EM_TRANSFERENCIA: 'azul', DANIFICADO: 'alerta', PERDIDO: 'erro', EXTRAVIADO: 'erro', ASSISTENCIA: 'alerta', DEVOLVIDO_FORNECEDOR: '' };
export const SeloAparelho = ({ s }: { s: string }) => <span className={'selo ' + (COR_STATUS[s] ?? '')}>{NOME_STATUS[s] || s}</span>;
const NOME_MOV: Record<string, string> = { COMPRA: 'Entrada por compra', ENTRADA: 'Entrada', CORRECAO_CADASTRO: 'Correção de cadastro', ...Object.fromEntries(Object.entries(MOV_APARELHO).map(([k, v]) => [k, v.rotulo])), ...Object.fromEntries(Object.entries(MOV_ACESSORIO).map(([k, v]) => [k, v.rotulo])) };
const dias = (ms: number) => Math.floor((Date.now() - ms) / 864e5);

/** Seletor de loja: administrador e financeiro podem ver todas; os demais escolhem entre as lojas autorizadas. */
export function useLojaSel() {
  const s = useSessao(), lojas = useLojas();
  const [loja, setLoja] = useState<string>(() => sessionStorage.getItem('dc_loja') || '');
  useEffect(() => { if (lojas && s.escopo !== 'todas' && !lojas.some((l) => l.id === loja) && lojas[0]) setLoja(lojas[0].id); }, [lojas]);
  useEffect(() => { sessionStorage.setItem('dc_loja', loja); }, [loja]);
  const seletor = <select className="inp" style={{ width: 'auto', minWidth: 200 }} value={loja} onChange={(e) => setLoja(e.target.value)}>
    {s.escopo === 'todas' && <option value="">Todas as lojas</option>}{(lojas || []).map((l) => <option key={l.id} value={l.id}>{l.codigo} · {l.nome}</option>)}</select>;
  return { loja, setLoja, lojas: lojas || [], seletor, nomeLoja: (id: string) => lojas?.find((l) => l.id === id)?.nome || id };
}

function Historico({ itemId }: { itemId: string }) {
  const [l, setL] = useState<any[] | null>(null); const s = useSessao();
  useEffect(() => { if (s.pode('movimentacoes.ver')) api<{ itens: any[] }>('historicoItem', { itemId }).then((r) => setL(r.itens)).catch(() => setL([])); }, [itemId]);
  if (!s.pode('movimentacoes.ver')) return null;
  return <div className="col"><h3>Histórico</h3>{!l ? <Carregando /> : !l.length ? <div className="vazio">Sem movimentações.</div> :
    <table className="tab"><tbody>{l.map((m) => <tr key={m.id}><td className="peq">{fmtData(m.em)}</td><td><b>{NOME_MOV[m.tipo] || m.tipo}</b>{m.motivo && <div className="peq mut">{m.motivo}</div>}{m.documento && <div className="peq mut">Documento {m.documento}</div>}</td>
      <td className="peq">{m.statusDepois ? `${NOME_STATUS[m.statusAntes] || '—'} → ${NOME_STATUS[m.statusDepois]}` : `${m.saldoAntes} → ${m.saldoDepois}`}</td><td className="peq">{m.nome}</td></tr>)}</tbody></table>}</div>;
}

async function imprimir(lista: Etiqueta[], formato = '50x30', lojaId?: string) {
  const pdf = await pdfEtiquetas(lista, formato);
  await api('registrarEtiquetas', { itens: lista.map((e) => ({ codigo: e.codigo, descricao: e.nome, qtd: e.qtd })), formato, lojaId: lojaId || null });
  window.open(URL.createObjectURL(pdf.output('blob')), '_blank');
}
const etiquetaAparelho = (a: any, loja?: string): Etiqueta => ({ codigo: a.codigo, nome: `${a.marca} ${a.modelo}`, modelo: [a.capacidade, a.cor].filter(Boolean).join(' · '), imei: a.imei, loja, preco: brl(a.preco), qtd: 1 });
const etiquetaAcessorio = (a: any, loja?: string): Etiqueta => ({ codigo: a.codigo, nome: a.descricao || `${a.tipoProduto || NOME_TIPO[a.tipo as TipoAcessorio]} ${a.marca || ''}`.trim(), modelo: a.modeloCompativel, loja, preco: brl(a.preco), qtd: 1 });

// ======================= APARELHOS =======================
export function Aparelhos() {
  const s = useSessao(), L = useLojaSel(), toast = useToast();
  const [status, setStatus] = useState('DISPONIVEL'); const [busca, setBusca] = useState(''); const [porModelo, setPorModelo] = useState(false);
  const [entrada, setEntrada] = useState(false); const [sel, setSel] = useState<any>(null);
  const q = useMemo(() => {
    if (s.escopo !== 'todas' && !L.loja) return null;
    const c: any[] = [where('status', '==', status)]; if (L.loja) c.unshift(where('lojaId', '==', L.loja));
    return query(T(s.tid!, 'aparelhos'), ...c, orderBy('entradaEm', 'desc'), limit(1000));
  }, [s.tid, L.loja, status]);
  const { itens, erro } = useLista(q, [q]);
  const b = busca.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const filtrados = (itens || []).filter((a: any) => !b || a.busca?.includes(b));
  const grupos = useMemo(() => { const g: Record<string, { chave: string; n: number; preco: number; maisAntigo: number }> = {}; for (const a of filtrados as any[]) { const k = `${a.marca} ${a.modelo} ${a.capacidade || ''} ${a.cor || ''}`.trim(); g[k] ??= { chave: k, n: 0, preco: a.preco, maisAntigo: a.entradaEm }; g[k].n++; g[k].maisAntigo = Math.min(g[k].maisAntigo, a.entradaEm); } return Object.values(g).sort((x, y) => y.n - x.n); }, [filtrados]);
  const relatorio = (modo: 'imprimir' | 'baixar') => {
    const lojaTxt = L.loja ? L.nomeLoja(L.loja) : 'Todas as lojas', total = (filtrados as any[]).reduce((t, a) => t + (Number(a.preco) || 0), 0);
    const pdf = porModelo
      ? pdfRelatorio({ empresa: s.empresa!.nome, titulo: 'Estoque de aparelhos por modelo', emitidoPor: s.membro?.nome, sub: `${lojaTxt} · ${NOME_STATUS[status]}${busca ? ` · pesquisa "${busca}"` : ''}`,
        colunas: [{ t: 'Modelo', w: 60 }, { t: 'Quantidade', w: 14, dir: true }, { t: 'Preço', w: 18, dir: true }, { t: 'Valor total', w: 20, dir: true }, { t: 'Mais antigo', w: 16, dir: true }],
        linhas: grupos.map((g) => [g.chave, String(g.n), brl(g.preco), brl(g.preco * g.n), `${dias(g.maisAntigo)} dias`]),
        resumo: [['Aparelhos', String(filtrados.length)], ['Modelos', String(grupos.length)], ['Valor em preço de venda', brl(total)], ['Situação', NOME_STATUS[status]]] })
      : pdfRelatorio({ empresa: s.empresa!.nome, titulo: 'Estoque de aparelhos', deitado: true, emitidoPor: s.membro?.nome, sub: `${lojaTxt} · ${NOME_STATUS[status]}${busca ? ` · pesquisa "${busca}"` : ''}`,
        colunas: [{ t: 'Código', w: 14 }, { t: 'Aparelho', w: 40 }, { t: 'IMEI / serial', w: 30 }, { t: 'Loja', w: 24 }, { t: 'Preço', w: 15, dir: true }, { t: 'Situação', w: 15 }, { t: 'Em estoque', w: 13, dir: true }],
        linhas: (filtrados as any[]).map((a) => [a.codigo, `${a.marca} ${a.modelo}${[a.capacidade, a.cor].filter(Boolean).length ? ' · ' + [a.capacidade, a.cor].filter(Boolean).join(' · ') : ''}`, `${a.imei || ''}${a.serial ? ' / ' + a.serial : ''}`, a.lojaNome || L.nomeLoja(a.lojaId), brl(a.preco), NOME_STATUS[a.status] || a.status, `${dias(a.entradaEm)} dias`]),
        resumo: [['Aparelhos', String(filtrados.length)], ['Modelos', String(grupos.length)], ['Valor em preço de venda', brl(total)], ['Loja', lojaTxt]] });
    entregarPdf(pdf, `estoque-aparelhos-${new Date().toISOString().slice(0, 10)}`, modo);
  };
  return <div className="col">
    <Topo titulo="Estoque de aparelhos" sub="Cada aparelho tem código APA, IMEI e serial, e histórico desde a entrada." acoes={<div className="linha"><BotaoLeitor /><BotoesRelatorio gerar={relatorio} desabilitado={!itens} />{s.pode('estoque.cadastrar') && <button className="btn" onClick={() => setEntrada(true)}>Entrada de aparelhos</button>}</div>} />
    <div className="linha">{L.seletor}
      <select className="inp" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}>{Object.entries(NOME_STATUS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      <input className="inp" style={{ flex: 1, minWidth: 220 }} placeholder="Pesquisar por nome, modelo, código, IMEI ou serial" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <div className="abas"><button className={!porModelo ? 'on' : ''} onClick={() => setPorModelo(false)}>Por aparelho</button><button className={porModelo ? 'on' : ''} onClick={() => setPorModelo(true)}>Por modelo</button></div>
    </div>
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <div className="card rolagem">{!itens ? <Carregando /> : !filtrados.length ? <div className="vazio">Nenhum aparelho {NOME_STATUS[status].toLowerCase()}{busca && ' para esta pesquisa'}.</div> : porModelo ?
      <table className="tab"><thead><tr><th>Modelo</th><th>Quantidade</th><th>Preço</th><th>Mais antigo</th></tr></thead><tbody>{grupos.map((g) => <tr key={g.chave}><td><b>{g.chave}</b></td><td>{g.n}</td><td>{brl(g.preco)}</td><td>{dias(g.maisAntigo)} dias</td></tr>)}</tbody></table> :
      <table className="tab"><thead><tr><th>Código</th><th>Aparelho</th><th>IMEI / serial</th>{!L.loja && <th>Loja</th>}<th>Preço</th><th>Situação</th><th>Em estoque</th></tr></thead><tbody>
        {(filtrados as any[]).slice(0, 500).map((a) => <tr key={a.id} onClick={() => setSel(a)} style={{ cursor: 'pointer' }}><td className="mono">{a.codigo}</td><td><b>{a.marca} {a.modelo}</b><div className="peq mut">{[a.capacidade, a.cor].filter(Boolean).join(' · ')}</div></td>
          <td className="mono">{a.imei}{a.serial && <div className="mut">{a.serial}</div>}</td>{!L.loja && <td>{a.lojaNome}</td>}<td>{brl(a.preco)}</td><td><SeloAparelho s={a.status} /></td><td className="peq">{dias(a.entradaEm)} dias</td></tr>)}
      </tbody></table>}
      {filtrados.length > 500 && <p className="peq mut">Mostrando 500 de {filtrados.length}. Refine a pesquisa.</p>}</div>
    {entrada && <EntradaAparelhos lojas={L.lojas} lojaInicial={L.loja} aoFechar={() => setEntrada(false)} />}
    {sel && <DetalheAparelho a={sel} aoFechar={() => setSel(null)} nomeLoja={L.nomeLoja} toast={toast} />}
  </div>;
}

function EntradaAparelhos({ lojas, lojaInicial, aoFechar }: { lojas: any[]; lojaInicial: string; aoFechar: () => void }) {
  const s = useSessao(), toast = useToast();
  const forn = useLista(s.pode('fornecedores.ver') ? query(T(s.tid!, 'fornecedores'), orderBy('nome')) : null, [s.tid]).itens || [];
  const [f, setF] = useState({ lojaId: lojaInicial || lojas[0]?.id || '', tipo: 'COMPRA', documento: '', fornecedorId: '', marca: '', modelo: '', cor: '', capacidade: '', custo: '', preco: '' });
  const [itens, setItens] = useState<{ imei: string; imei2: string; serial: string }[]>([]); const [leitura, setLeitura] = useState(''); const [res, setRes] = useState<any>(null);
  const adicionar = (txt: string) => {
    const novos = txt.split(/[\n,;]+/).map((x) => x.replace(/\D/g, '')).filter((x) => x.length);
    const ok = novos.filter((x) => imeiValido(x) && !itens.some((i) => i.imei === x || i.imei2 === x));
    const ruins = novos.filter((x) => !imeiValido(x));
    if (ruins.length) toast(`IMEI inválido: ${ruins.join(', ')}`, true);
    if (ok.length) setItens([...itens, ...[...new Set(ok)].map((imei) => ({ imei, imei2: '', serial: '' }))].slice(0, 50));
    setLeitura('');
  };
  const up = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });
  return <Modal larga titulo="Entrada de aparelhos" aoFechar={aoFechar} rodape={!res && <BotaoAcao desabilitado={!itens.length} acao={async () => { const r = await api('entradaAparelhos', { ...f, custo: Number(f.custo), preco: Number(f.preco), itens }); setRes(r); toast(`${r.criados.length} aparelho(s) cadastrados`); }}>Registrar entrada de {itens.length} aparelho(s)</BotaoAcao>}>
    {!res ? <div className="col">
      <div className="grade g3">
        <Campo rotulo="Loja"><select className="inp" value={f.lojaId} onChange={up('lojaId')}>{lojas.filter((l) => l.situacao === 'ATIVA').map((l) => <option key={l.id} value={l.id}>{l.codigo} · {l.nome}</option>)}</select></Campo>
        <Campo rotulo="Tipo de entrada"><select className="inp" value={f.tipo} onChange={up('tipo')}><option value="COMPRA">Compra (com nota fiscal)</option><option value="ENTRADA">Outra entrada</option></select></Campo>
        <Campo rotulo={f.tipo === 'COMPRA' ? 'Nº da nota fiscal' : 'Documento (opcional)'}><input className="inp" value={f.documento} onChange={up('documento')} /></Campo>
        <Campo rotulo="Fornecedor"><select className="inp" value={f.fornecedorId} onChange={up('fornecedorId')}><option value="">—</option>{forn.filter((x: any) => x.ativo !== false).map((x: any) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></Campo>
        <Campo rotulo="Marca"><input className="inp" value={f.marca} onChange={up('marca')} /></Campo>
        <Campo rotulo="Modelo"><input className="inp" value={f.modelo} onChange={up('modelo')} /></Campo>
        <Campo rotulo="Cor"><input className="inp" value={f.cor} onChange={up('cor')} /></Campo>
        <Campo rotulo="Capacidade"><input className="inp" value={f.capacidade} onChange={up('capacidade')} placeholder="128 GB" /></Campo>
        <Campo rotulo="Custo unitário (R$)"><input className="inp" type="number" step="0.01" value={f.custo} onChange={up('custo')} /></Campo>
        <Campo rotulo="Preço de venda (R$)"><input className="inp" type="number" step="0.01" value={f.preco} onChange={up('preco')} /></Campo>
      </div>
      <Campo rotulo={`IMEIs (${itens.length}/50)`} dica="Leia com o leitor (cada leitura entra sozinha) ou cole vários IMEIs, um por linha. O IMEI é conferido pelo dígito verificador.">
        <textarea className="inp mono" rows={2} value={leitura} onChange={(e) => setLeitura(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); adicionar(leitura); } }} onBlur={() => leitura && adicionar(leitura)} placeholder="Leia ou digite o IMEI e tecle Enter" />
      </Campo>
      {!!itens.length && <table className="tab"><thead><tr><th>#</th><th>IMEI</th><th>IMEI 2 (opcional)</th><th>Serial (opcional)</th><th></th></tr></thead><tbody>
        {itens.map((i, n) => <tr key={i.imei}><td>{n + 1}</td><td className="mono">{i.imei}</td>
          <td><input className="inp mono" style={{ height: 32 }} value={i.imei2} onChange={(e) => setItens(itens.map((x, k) => k === n ? { ...x, imei2: e.target.value.replace(/\D/g, '') } : x))} /></td>
          <td><input className="inp mono" style={{ height: 32 }} value={i.serial} onChange={(e) => setItens(itens.map((x, k) => k === n ? { ...x, serial: e.target.value.toUpperCase() } : x))} /></td>
          <td><button className="btn sec sm" onClick={() => setItens(itens.filter((_, k) => k !== n))}>Tirar</button></td></tr>)}
      </tbody></table>}
    </div> : <div className="col"><Aviso tipo="ok">Entrada registrada. Códigos gerados:</Aviso>
      <table className="tab"><tbody>{res.criados.map((c: any) => <tr key={c.id}><td className="mono">{c.codigo}</td><td className="mono">{c.imei}</td></tr>)}</tbody></table>
      {s.pode('etiquetas.cadastrar') && <BotaoAcao acao={() => imprimir(res.criados.map((c: any) => etiquetaAparelho({ ...f, codigo: c.codigo, imei: c.imei, preco: Number(f.preco) }, lojas.find((l) => l.id === f.lojaId)?.nome)), '50x30', f.lojaId)}>Imprimir etiquetas</BotaoAcao>}</div>}
  </Modal>;
}

function DetalheAparelho({ a, aoFechar, nomeLoja, toast }: { a: any; aoFechar: () => void; nomeLoja: (id: string) => string; toast: (t: string, e?: boolean) => void }) {
  const s = useSessao(); const [custo, setCusto] = useState<number | null>(null);
  const [acao, setAcao] = useState(''); const [motivo, setMotivo] = useState(''); const [edit, setEdit] = useState<any>(null);
  useEffect(() => { if (s.pode('custos.ver')) getDoc(doc(db, 'tenants', s.tid!, 'custos', a.id)).then((d) => setCusto(d.exists() ? d.get('custo') : null)).catch(() => {}); }, [a.id]);
  const movs = Object.entries(MOV_APARELHO).filter(([, m]) => m.de.includes(a.status) && s.pode(m.aprovar ? 'estoque.aprovar' : 'estoque.alterar'));
  return <Modal larga titulo={`${a.codigo} · ${a.marca} ${a.modelo}`} aoFechar={aoFechar} rodape={<>
    {s.pode('etiquetas.cadastrar') && <BotaoAcao classe="btn sec" acao={() => imprimir([etiquetaAparelho(a, nomeLoja(a.lojaId))], '50x30', a.lojaId)}>Etiqueta</BotaoAcao>}
    {s.pode('estoque.alterar') && !['VENDIDO', 'DEVOLVIDO_FORNECEDOR'].includes(a.status) && <button className="btn sec" onClick={() => setEdit({ marca: a.marca, modelo: a.modelo, cor: a.cor, capacidade: a.capacidade, preco: a.preco, imei: a.imei, imei2: a.imei2 || '', serial: a.serial || '', custo: custo ?? '', motivo: '' })}>Corrigir cadastro</button>}</>}>
    <div className="col">
      <div className="grade g4">
        <div><span className="peq mut">Situação</span><div><SeloAparelho s={a.status} /></div></div><div><span className="peq mut">Loja</span><div>{a.lojaNome || nomeLoja(a.lojaId)}</div></div>
        <div><span className="peq mut">IMEI</span><div className="mono">{a.imei}{a.imei2 && <><br />{a.imei2}</>}</div></div><div><span className="peq mut">Serial</span><div className="mono">{a.serial || '—'}</div></div>
        <div><span className="peq mut">Cor / capacidade</span><div>{[a.cor, a.capacidade].filter(Boolean).join(' · ') || '—'}</div></div><div><span className="peq mut">Preço</span><div>{brl(a.preco)}</div></div>
        {s.pode('custos.ver') && <div><span className="peq mut">Custo</span><div>{custo === null ? '—' : brl(custo)}</div></div>}
        <div><span className="peq mut">Fornecedor / documento</span><div>{a.fornecedorNome || '—'}<div className="peq mut">{a.documentoEntrada || ''}</div></div></div>
        <div><span className="peq mut">Entrada</span><div>{fmtData(a.entradaEm)}<div className="peq mut">{dias(a.entradaEm)} dias em estoque</div></div></div>
      </div>
      {!!movs.length && <div className="card col" style={{ boxShadow: 'none', background: 'var(--fundo)' }}>
        <div className="linha"><select className="inp" style={{ width: 'auto' }} value={acao} onChange={(e) => setAcao(e.target.value)}><option value="">Movimentar…</option>{movs.map(([k, m]) => <option key={k} value={k}>{m.rotulo}</option>)}</select>
          {acao && <input className="inp" style={{ flex: 1, minWidth: 200 }} placeholder="Justificativa (obrigatória)" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}
          {acao && <BotaoAcao desabilitado={motivo.length < 5} acao={async () => { await api('movimentarAparelho', { id: a.id, tipo: acao, motivo }); toast('Movimentação registrada'); aoFechar(); }}>Confirmar</BotaoAcao>}</div></div>}
      <Historico itemId={a.id} />
    </div>
    {edit && <Modal titulo="Corrigir cadastro" aoFechar={() => setEdit(null)} rodape={<BotaoAcao desabilitado={edit.motivo.length < 5} acao={async () => {
      const d: any = { id: a.id, motivo: edit.motivo }; for (const k of ['marca', 'modelo', 'cor', 'capacidade', 'imei', 'imei2', 'serial']) if ((edit[k] || '') !== (a[k] || '')) d[k] = edit[k];
      if (Number(edit.preco) !== a.preco) d.preco = Number(edit.preco); if (s.pode('custos.alterar') && edit.custo !== '' && Number(edit.custo) !== custo) d.custo = Number(edit.custo);
      await api('alterarAparelho', d); toast('Cadastro corrigido'); setEdit(null); aoFechar(); }}>Salvar</BotaoAcao>}>
      <div className="grade g2">{[['marca', 'Marca'], ['modelo', 'Modelo'], ['cor', 'Cor'], ['capacidade', 'Capacidade'], ['preco', 'Preço (R$)'], ...(s.pode('custos.alterar') ? [['custo', 'Custo (R$)']] : []), ...(s.pode('estoque.aprovar') ? [['imei', 'IMEI'], ['imei2', 'IMEI 2'], ['serial', 'Serial']] : [])].map(([k, t]) =>
        <Campo key={k} rotulo={t}><input className="inp" value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></Campo>)}</div>
      {!s.pode('estoque.aprovar') && <p className="peq mut">Troca de IMEI ou serial é um ajuste que só o administrador autoriza.</p>}
      <div style={{ marginTop: 10 }}><Campo rotulo="Motivo da correção"><textarea className="inp" value={edit.motivo} onChange={(e) => setEdit({ ...edit, motivo: e.target.value })} /></Campo></div>
    </Modal>}
  </Modal>;
}

// ======================= CAPAS, PELÍCULAS E OUTROS =======================
export const NOME_TIPO: Record<TipoAcessorio, string> = { CAPA: 'Capa', PELICULA: 'Película', OUTRO: 'Acessório' };
const TITULO_TIPO: Record<TipoAcessorio, string> = { CAPA: 'Estoque de capas', PELICULA: 'Estoque de películas', OUTRO: 'Outros acessórios' };

export function Acessorios({ tipo: tipoPag }: { tipo: TipoAcessorio | 'TODOS' }) {
  const todosTipos = tipoPag === 'TODOS', [filTipo, setFilTipo] = useState<string>(''), tipo = (todosTipos ? (filTipo || 'OUTRO') : tipoPag) as TipoAcessorio;
  const s = useSessao(), L = useLojaSel(), toast = useToast();
  const { itens: cat0, erro } = useLista(todosTipos ? query(T(s.tid!, 'acessorios')) : query(T(s.tid!, 'acessorios'), where('tipo', '==', tipoPag)), [s.tid, tipoPag]);
  const cat = cat0 ? cat0.filter((a: any) => !todosTipos || !filTipo || a.tipo === filTipo) : null;
  const qs = useMemo(() => (todosTipos ? (L.loja ? query(T(s.tid!, 'saldos'), where('lojaId', '==', L.loja)) : s.escopo === 'todas' ? query(T(s.tid!, 'saldos')) : null) : L.loja ? query(T(s.tid!, 'saldos'), where('lojaId', '==', L.loja), where('tipo', '==', tipoPag)) : s.escopo === 'todas' ? query(T(s.tid!, 'saldos'), where('tipo', '==', tipoPag)) : null), [s.tid, L.loja, tipoPag]);
  const { itens: saldos } = useLista(qs, [qs]);
  const saldo = useMemo(() => { const m: Record<string, number> = {}; for (const x of saldos || []) m[x.acessorioId] = (m[x.acessorioId] || 0) + x.qtd; return m; }, [saldos]);
  const [busca, setBusca] = useState(''); const [soBaixo, setSoBaixo] = useState(false); const [f, setF] = useState<any>(null); const [movi, setMovi] = useState<any>(null); const [det, setDet] = useState<any>(null);
  const b = busca.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const ramo = perfilRamo(s.empresa?.config?.ramo), generico = tipo === 'OUTRO' && !ramo.capasPeliculas;
  const titulo = todosTipos ? 'Acessórios' : generico ? ramo.produtos : TITULO_TIPO[tipo];
  const [grade, setGrade] = useState<any>(null);
  const lista = (cat || []).filter((a: any) => !a.interno && (!b || a.busca?.includes(b)) && (!soBaixo || (saldo[a.id] || 0) <= (a.estoqueMinimo || 0))).sort((x: any, y: any) => x.codigo.localeCompare(y.codigo));
  const relatorio = (modo: 'imprimir' | 'baixar') => {
    const lojaTxt = L.loja ? L.nomeLoja(L.loja) : 'Todas as lojas', un = lista.reduce((t: number, a: any) => t + (saldo[a.id] || 0), 0), val = lista.reduce((t: number, a: any) => t + (saldo[a.id] || 0) * (Number(a.preco) || 0), 0);
    const esg = lista.filter((a: any) => !(saldo[a.id] > 0)).length, baixo = lista.filter((a: any) => saldo[a.id] > 0 && saldo[a.id] <= (a.estoqueMinimo || 0)).length;
    entregarPdf(pdfRelatorio({ empresa: s.empresa!.nome, titulo, emitidoPor: s.membro?.nome, deitado: true, sub: `${lojaTxt}${soBaixo ? ' · só estoque baixo ou esgotado' : ''}${busca ? ` · pesquisa "${busca}"` : ''}`,
      colunas: [{ t: 'Código', w: 12 }, { t: 'Produto', w: 38 }, { t: 'Compatível com', w: 26 }, { t: 'Cód. de barras', w: 18 }, { t: 'Preço', w: 12, dir: true }, { t: 'Mínimo', w: 9, dir: true }, { t: 'Saldo', w: 9, dir: true }, { t: 'Situação', w: 11 }],
      linhas: lista.map((a: any) => { const q = saldo[a.id] || 0; return [a.codigo, a.descricao || [a.tipoProduto, a.marca].filter(Boolean).join(' ') || NOME_TIPO[tipo], a.modeloCompativel || '—', a.codigoBarras || '—', brl(a.preco), String(a.estoqueMinimo || 0), String(q), q === 0 ? 'Esgotado' : q <= (a.estoqueMinimo || 0) ? 'Baixo' : 'Normal']; }),
      resumo: [['Produtos', String(lista.length)], ['Unidades em estoque', String(un)], ['Valor em preço de venda', brl(val)], ['Estoque baixo', String(baixo)], ['Esgotados', String(esg)], ['Loja', lojaTxt]] }), `${TITULO_TIPO[tipo]}-${new Date().toISOString().slice(0, 10)}`, modo);
  };
  const vazio = { tipo, unidade: 'UN', semEstoque: ramo.restaurante, controlado: false, usaLote: false, principioAtivo: '', registroMs: '', setorCozinha: ramo.restaurante ? 'Cozinha' : '', tempoPreparoMin: '', marca: '', modeloCompativel: '', cor: '', tipoProduto: '', tamanho: '', categoria: '', descricao: '', preco: '', custo: '', codigoBarras: '', estoqueMinimo: '', fornecedorId: '', qtdInicial: '', lojaId: L.loja || L.lojas[0]?.id || '', documento: '' };
  return <div className="col">
    <Topo titulo={titulo} sub={ramo.restaurante && generico ? 'Itens do cardápio com preço e setor de preparo. Pratos não controlam estoque; bebidas e itens de revenda podem controlar.' : `Códigos ${tipo === 'CAPA' ? 'CAP' : tipo === 'PELICULA' ? 'PEL' : 'ACE'} gerados automaticamente. Quantidade por loja, com histórico de cada entrada e saída.`} acoes={<div className="linha">{!generico && <BotaoLeitor />}<BotoesRelatorio gerar={relatorio} desabilitado={!cat} />{s.pode('estoque.cadastrar') && generico && ramo.grade && <button className="btn sec" onClick={() => setGrade({ descricao: '', categoria: '', marca: '', tamanhos: [], cores: '', preco: '', custo: '', qtdCada: '', lojaId: L.loja || L.lojas[0]?.id || '', estoqueMinimo: '' })}>Nova grade (tamanhos e cores)</button>}{s.pode('estoque.cadastrar') && <button className="btn" onClick={() => setF({ ...vazio, tipo: todosTipos ? (filTipo || 'CAPA') : tipo })}>{ramo.restaurante && generico ? 'Novo item do cardápio' : todosTipos ? 'Novo acessório' : 'Novo produto'}</button>}</div>} />
    {todosTipos && <Abas valor={filTipo as any} aoMudar={(k: string) => setFilTipo(k)} opcoes={[{ k: '', t: 'Todos', n: (cat0 || []).filter((a: any) => !a.interno).length }, { k: 'CAPA', t: 'Capas', n: (cat0 || []).filter((a: any) => a.tipo === 'CAPA').length }, { k: 'PELICULA', t: 'Películas', n: (cat0 || []).filter((a: any) => a.tipo === 'PELICULA').length }, { k: 'OUTRO', t: 'Fones, caixas de som e outros', n: (cat0 || []).filter((a: any) => a.tipo === 'OUTRO' && !a.interno).length }] as any} />}
    <div className="linha">{L.seletor}<input className="inp" style={{ flex: 1, minWidth: 220 }} placeholder="Pesquisar por nome, marca, modelo compatível ou código" value={busca} onChange={(e) => setBusca(e.target.value)} />
      <label className="linha peq"><input type="checkbox" checked={soBaixo} onChange={(e) => setSoBaixo(e.target.checked)} /> Só estoque baixo ou esgotado</label></div>
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <div className="card rolagem">{!cat ? <Carregando /> : !lista.length ? <div className="vazio">Nenhum produto.</div> :
      <table className="tab"><thead><tr><th>Código</th><th>{ramo.restaurante && generico ? 'Item' : 'Produto'}</th>{todosTipos && <th>Tipo</th>}{!generico && <th>Compatível com</th>}<th>Preço</th><th>{L.loja ? 'Saldo na loja' : 'Saldo total'}</th><th></th></tr></thead><tbody>
        {lista.map((a: any) => { const q = saldo[a.id] || 0, baixo = q <= (a.estoqueMinimo || 0); return <tr key={a.id}><td className="mono">{a.codigo}</td>
          <td style={{ cursor: 'pointer' }} onClick={() => setDet(a)}><b>{a.descricao || [a.tipoProduto, a.marca].filter(Boolean).join(' ') || NOME_TIPO[tipo]}</b><div className="peq mut">{[a.categoria, a.marca, a.cor, a.tamanho, a.principioAtivo].filter(Boolean).join(' · ')}</div>{a.controlado && <span className="selo alerta">Controlado</span>} {a.usaLote && <span className="selo">Lote e validade</span>}</td>
          {todosTipos && <td><span className="selo">{NOME_TIPO[a.tipo as TipoAcessorio] || a.tipo}</span></td>}{!generico && <td>{a.modeloCompativel || '—'}</td>}<td>{brl(a.preco)}{a.unidade && a.unidade !== 'UN' && <span className="peq mut"> / {a.unidade}</span>}</td><td>{a.semEstoque ? <span className="mut peq">Sem estoque</span> : <><b>{q}</b> {q === 0 ? <span className="selo erro">Esgotado</span> : baixo ? <span className="selo alerta">Baixo</span> : null}</>}</td>
          <td><div className="linha fim">{s.pode('movimentacoes.cadastrar') && !a.semEstoque && <button className="btn sec sm" onClick={() => setMovi({ a, lojaId: L.loja || L.lojas[0]?.id, tipo: 'COMPRA', qtd: '', motivo: '', documento: '', lote: '', validade: '' })}>Movimentar</button>}
            {s.pode('estoque.alterar') && <button className="btn sec sm" onClick={() => setF({ ...a, custo: '', codigoBarras: a.codigoBarras || '', fornecedorId: a.fornecedorId || '' })}>Alterar</button>}</div></td></tr>; })}
      </tbody></table>}</div>
    {f && (generico ? <ProdutoAcessorio f={f} setF={setF} lojas={L.lojas} /> : <NovoAcessorioCelular f={f} setF={setF} lojas={L.lojas} />)}
    {grade && <NovaGrade g={grade} setG={setGrade} lojas={L.lojas} />}
    {movi && <Modal titulo={`Movimentar ${movi.a.codigo}`} aoFechar={() => setMovi(null)} rodape={<BotaoAcao acao={async () => { const r = await api('movimentarAcessorio', { acessorioId: movi.a.id, lojaId: movi.lojaId, tipo: movi.tipo, qtd: Number(String(movi.qtd).replace(',', '.')), motivo: movi.motivo, documento: movi.documento, lote: movi.lote, validade: movi.validade }); toast(`Registrado. Saldo da loja: ${r.saldo}`); setMovi(null); }}>Confirmar</BotaoAcao>}>
      <div className="grade g2">
        <Campo rotulo="Loja"><select className="inp" value={movi.lojaId} onChange={(e) => setMovi({ ...movi, lojaId: e.target.value })}>{L.lojas.filter((l) => l.situacao === 'ATIVA').map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo>
        <Campo rotulo="Movimentação"><select className="inp" value={movi.tipo} onChange={(e) => setMovi({ ...movi, tipo: e.target.value })}>{Object.entries(MOV_ACESSORIO).filter(([, m]) => !m.aprovar || s.pode('estoque.aprovar')).map(([k, m]) => <option key={k} value={k}>{m.rotulo}</option>)}</select></Campo>
        <Campo rotulo="Quantidade" dica={movi.tipo === 'AJUSTE' ? 'Use número negativo para diminuir.' : undefined}><input className="inp" type="number" step={fracionada(movi.a.unidade) ? '0.001' : '1'} value={movi.qtd} onChange={(e) => setMovi({ ...movi, qtd: e.target.value })} /></Campo>
        {movi.a.usaLote && (MOV_ACESSORIO[movi.tipo]?.sinal === 1 || (movi.tipo === 'AJUSTE' && Number(movi.qtd) > 0)) && <><Campo rotulo="Lote"><input className="inp mono" value={movi.lote} onChange={(e) => setMovi({ ...movi, lote: e.target.value.toUpperCase() })} /></Campo>
          <Campo rotulo="Validade"><input className="inp" type="date" value={movi.validade} onChange={(e) => setMovi({ ...movi, validade: e.target.value })} /></Campo></>}
        <Campo rotulo={MOV_ACESSORIO[movi.tipo]?.documento ? 'Nº da nota fiscal' : 'Documento (opcional)'}><input className="inp" value={movi.documento} onChange={(e) => setMovi({ ...movi, documento: e.target.value })} /></Campo>
      </div>
      <div style={{ marginTop: 10 }}><Campo rotulo={['COMPRA', 'ENTRADA'].includes(movi.tipo) ? 'Observação (opcional)' : 'Justificativa (obrigatória)'}><textarea className="inp" value={movi.motivo} onChange={(e) => setMovi({ ...movi, motivo: e.target.value })} /></Campo></div>
    </Modal>}
    {det && <Modal larga titulo={`${det.codigo} · ${det.descricao || NOME_TIPO[tipo]}`} aoFechar={() => setDet(null)} rodape={s.pode('etiquetas.cadastrar') && <BotaoAcao classe="btn sec" acao={() => imprimir([etiquetaAcessorio(det, L.loja ? L.nomeLoja(L.loja) : undefined)], '50x30', L.loja)}>Etiqueta</BotaoAcao>}>
      <div className="col"><div className="grade g3"><div><span className="peq mut">Compatível com</span><div>{det.modeloCompativel || '—'}</div></div><div><span className="peq mut">Fornecedor</span><div>{det.fornecedorNome || '—'}</div></div><div><span className="peq mut">Código de barras</span><div className="mono">{det.codigoBarras || '—'}</div></div><div><span className="peq mut">Estoque mínimo</span><div>{det.estoqueMinimo || 0}</div></div><div><span className="peq mut">Preço</span><div>{brl(det.preco)}</div></div></div>
        <Historico itemId={det.id} /></div>
    </Modal>}
  </div>;
}

const CATEGORIAS_ACESSORIO = ['Fone de ouvido', 'Caixa de som', 'Carregador', 'Cabo', 'Fonte', 'Suporte', 'Smartwatch', 'Power bank', 'Cartão de memória', 'Pen drive', 'Outro'];
/** Celulares: um só cadastro para capas, películas e acessórios (fone, caixa de som...), sem campos que ninguém usa. */
function NovoAcessorioCelular({ f, setF, lojas }: { f: any; setF: (x: any) => void; lojas: any[] }) {
  const s = useSessao(), toast = useToast(), up = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const tipo = f.tipo as TipoAcessorio, margem = Number(f.preco) > 0 && Number(f.custo) > 0 ? Math.round((1 - Number(f.custo) / Number(f.preco)) * 100) : null;
  const nome = tipo === 'OUTRO' ? [f.categoria, f.tipoProduto, f.marca].filter(Boolean).join(' ') : [NOME_TIPO[tipo], f.tipoProduto, f.modeloCompativel].filter(Boolean).join(' ');
  const pronto = Number(f.preco) > 0 && (tipo === 'OUTRO' ? f.categoria && f.tipoProduto : f.modeloCompativel);
  return <Modal larga titulo={f.id ? `Alterar ${f.codigo}` : 'Novo acessório'} sub={f.id ? nome : 'Capa, película, fone, caixa de som e outros acessórios'} icone={<Package />} aoFechar={() => setF(null)} rodape={<><button className="btn sec" onClick={() => setF(null)}>Cancelar</button><BotaoAcao desabilitado={!pronto} acao={async () => {
    const d: any = { ...f, descricao: tipo === 'OUTRO' ? [f.tipoProduto, f.marca].filter(Boolean).join(' ') : f.descricao || '', preco: Number(f.preco), estoqueMinimo: Number(f.estoqueMinimo) || 0, qtdInicial: Number(f.qtdInicial) || 0, fornecedorId: '', codigoBarras: f.id ? f.codigoBarras || '' : '', ncm: f.id ? f.ncm || '' : '' };
    if (f.custo === '') delete d.custo; else d.custo = Number(f.custo);
    const r = await api('salvarAcessorio', d); toast(`Acessório ${r.codigo} salvo`); setF(null); }}>{f.id ? 'Salvar alterações' : 'Cadastrar acessório'}</BotaoAcao></>}>
    <div className="col">
      {!f.id && <div className="motivos" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}>{([['CAPA', 'Capa', 'Capinhas e cases'], ['PELICULA', 'Película', 'Vidro, hidrogel, privacidade'], ['OUTRO', 'Acessório', 'Fone, caixa de som, carregador…']] as [TipoAcessorio, string, string][]).map(([k, t, d]) =>
        <button type="button" key={k} className={tipo === k ? 'on' : ''} style={tipo === k ? { borderColor: 'var(--pri)', background: '#EEF3FF' } : undefined} onClick={() => setF({ ...f, tipo: k })}><b>{t}</b><span>{d}</span></button>)}</div>}
      <div className="secao"><h2>Produto</h2></div>
      <div className="grade g3">
        {tipo === 'OUTRO' ? <><Campo rotulo="Categoria"><select className="inp" value={f.categoria} onChange={up('categoria')}><option value="">Escolha</option>{CATEGORIAS_ACESSORIO.map((c) => <option key={c}>{c}</option>)}</select></Campo>
          <Campo rotulo="Modelo ou nome"><input className="inp" value={f.tipoProduto} onChange={up('tipoProduto')} placeholder="Ex.: JBL Go 3, AirPods Pro" /></Campo>
          <Campo rotulo="Marca"><input className="inp" value={f.marca} onChange={up('marca')} /></Campo>
          <Campo rotulo="Cor (opcional)"><input className="inp" value={f.cor} onChange={up('cor')} /></Campo>
          <Campo rotulo="Compatível com (opcional)"><input className="inp" value={f.modeloCompativel} onChange={up('modeloCompativel')} placeholder="Ex.: iPhone, USB-C" /></Campo></>
        : <><Campo rotulo="Modelo compatível"><input className="inp" value={f.modeloCompativel} onChange={up('modeloCompativel')} placeholder="iPhone 15, Galaxy A15…" /></Campo>
          <Campo rotulo="Tipo"><input className="inp" value={f.tipoProduto} onChange={up('tipoProduto')} placeholder={tipo === 'CAPA' ? 'Silicone, carteira, anti-impacto…' : 'Vidro 3D, privacidade, hidrogel…'} /></Campo>
          <Campo rotulo="Marca (opcional)"><input className="inp" value={f.marca} onChange={up('marca')} /></Campo>
          {tipo === 'CAPA' && <Campo rotulo="Cor (opcional)"><input className="inp" value={f.cor} onChange={up('cor')} /></Campo>}</>}
      </div>
      <div className="secao"><h2>Preço e estoque</h2>{margem !== null && <span className={'selo ' + (margem >= 30 ? 'ok' : margem > 0 ? 'alerta' : 'erro')}>Margem {margem}%</span>}</div>
      <div className="grade g3">
        {(!f.id || s.pode('custos.alterar')) && <Campo rotulo={f.id ? 'Novo custo (vazio = manter)' : 'Custo (R$)'}><input className="inp" type="number" step="0.01" value={f.custo} onChange={up('custo')} /></Campo>}
        <Campo rotulo="Preço de venda (R$)"><input className="inp" type="number" step="0.01" value={f.preco} onChange={up('preco')} /></Campo>
        <Campo rotulo="Estoque mínimo (alerta)"><input className="inp" type="number" value={f.estoqueMinimo} onChange={up('estoqueMinimo')} /></Campo>
        {!f.id && s.pode('movimentacoes.cadastrar') && <><Campo rotulo="Quantidade inicial"><input className="inp" type="number" value={f.qtdInicial} onChange={up('qtdInicial')} /></Campo>
          <Campo rotulo="Na loja"><select className="inp" value={f.lojaId} onChange={up('lojaId')}>{lojas.filter((l) => l.situacao === 'ATIVA').map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo></>}
      </div>
      {nome && <div className="linha-item"><span className="ava" style={{ borderRadius: 10 }}><Package size={16} /></span><div><b>{nome}</b><div className="peq mut">Como aparece na venda e na etiqueta · código gerado sozinho</div></div></div>}
    </div>
  </Modal>;
}

function ProdutoAcessorio({ f, setF, lojas }: { f: any; setF: (x: any) => void; lojas: any[] }) {
  const s = useSessao(), toast = useToast(), tipo = f.tipo as TipoAcessorio;
  const forn = useLista(s.pode('fornecedores.ver') ? query(T(s.tid!, 'fornecedores'), orderBy('nome')) : null, [s.tid]).itens || [];
  const up = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const ck = (k: string) => (e: any) => setF({ ...f, [k]: e.target.checked });
  const ramo = perfilRamo(s.empresa?.config?.ramo), generico = tipo === 'OUTRO' && !ramo.capasPeliculas;
  const exCat = ramo.restaurante ? 'Lanches, pratos, bebidas, sobremesas…' : ramo.receita ? 'Medicamento, higiene, dermocosmético…' : ramo.grade && !ramo.lotes ? 'Camiseta, calça, tênis, bolsa…' : generico ? 'Alimentos, limpeza, utilidades…' : 'Carregador, fone, cabo…';
  return <Modal larga titulo={f.id ? `Alterar ${f.codigo}` : generico ? (ramo.restaurante ? 'Novo item do cardápio' : 'Novo produto') : `Novo produto: ${NOME_TIPO[tipo].toLowerCase()}`} aoFechar={() => setF(null)} rodape={<BotaoAcao acao={async () => {
    const d = { ...f, tempoPreparoMin: Number(f.tempoPreparoMin) || 0, preco: Number(f.preco), estoqueMinimo: Number(f.estoqueMinimo) || 0, qtdInicial: Number(f.qtdInicial) || 0 }; if (f.custo === '') delete d.custo; else d.custo = Number(f.custo);
    const r = await api('salvarAcessorio', d); toast(`Produto ${r.codigo} salvo`); setF(null); }}>Salvar</BotaoAcao>}>
    <div className="grade g3">
      {tipo === 'OUTRO' && <><Campo rotulo="Categoria"><input className="inp" value={f.categoria} onChange={up('categoria')} placeholder={exCat} /></Campo><Campo rotulo="Descrição"><input className="inp" value={f.descricao} onChange={up('descricao')} /></Campo></>}
      <Campo rotulo="Marca"><input className="inp" value={f.marca} onChange={up('marca')} /></Campo>
      {generico && <Campo rotulo="Unidade de venda"><select className="inp" value={f.unidade || 'UN'} onChange={up('unidade')}>{Object.entries(UNIDADES).map(([k, u]) => <option key={k} value={k}>{u.nome} ({k})</option>)}</select></Campo>}
      {generico && ramo.grade && <Campo rotulo="Tamanho (opcional)"><input className="inp" value={f.tamanho} onChange={up('tamanho')} /></Campo>}
      {ramo.receita && generico && <><Campo rotulo="Princípio ativo (opcional)"><input className="inp" value={f.principioAtivo || ''} onChange={up('principioAtivo')} /></Campo><Campo rotulo="Registro no Ministério da Saúde (opcional)"><input className="inp mono" value={f.registroMs || ''} onChange={up('registroMs')} /></Campo></>}
      {ramo.restaurante && generico && <><Campo rotulo="Setor de preparo"><select className="inp" value={f.setorCozinha || ''} onChange={up('setorCozinha')}>{['Cozinha', 'Bar', 'Copa', 'Pizzaria', 'Confeitaria'].map((x) => <option key={x}>{x}</option>)}</select></Campo><Campo rotulo="Tempo de preparo (min, opcional)"><input className="inp" type="number" value={f.tempoPreparoMin || ''} onChange={up('tempoPreparoMin')} /></Campo></>}
      {!generico && <Campo rotulo={tipo === 'OUTRO' ? 'Modelo compatível (opcional)' : 'Modelo compatível'}><input className="inp" value={f.modeloCompativel} onChange={up('modeloCompativel')} placeholder="iPhone 15, Galaxy A15…" /></Campo>}
      {tipo !== 'PELICULA' && <Campo rotulo="Cor"><input className="inp" value={f.cor} onChange={up('cor')} /></Campo>}
      {tipo !== 'OUTRO' && <Campo rotulo="Tipo"><input className="inp" value={f.tipoProduto} onChange={up('tipoProduto')} placeholder={tipo === 'CAPA' ? 'Silicone, carteira, anti-impacto…' : 'Vidro 3D, privacidade, hidrogel…'} /></Campo>}
      {tipo === 'PELICULA' && <Campo rotulo="Tamanho"><input className="inp" value={f.tamanho} onChange={up('tamanho')} placeholder='6,1"' /></Campo>}
      {tipo !== 'OUTRO' && <Campo rotulo="Descrição (opcional)"><input className="inp" value={f.descricao} onChange={up('descricao')} /></Campo>}
      <Campo rotulo="Fornecedor"><select className="inp" value={f.fornecedorId} onChange={up('fornecedorId')}><option value="">—</option>{forn.map((x: any) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></Campo>
      {(!f.id || s.pode('custos.alterar')) && <Campo rotulo={f.id ? 'Novo custo (vazio = manter)' : 'Custo (R$)'}><input className="inp" type="number" step="0.01" value={f.custo} onChange={up('custo')} /></Campo>}
      <Campo rotulo="Preço de venda (R$)"><input className="inp" type="number" step="0.01" value={f.preco} onChange={up('preco')} /></Campo>
      <Campo rotulo="Código de barras do fabricante (opcional)"><input className="inp mono" value={f.codigoBarras} onChange={up('codigoBarras')} /></Campo>
      <Campo rotulo="NCM (opcional)" dica="Vazio = NCM padrão do tipo na configuração fiscal"><input className="inp mono" value={f.ncm || ''} onChange={up('ncm')} /></Campo>
      <Campo rotulo="Estoque mínimo (alerta)"><input className="inp" type="number" value={f.estoqueMinimo} onChange={up('estoqueMinimo')} /></Campo>
      {!f.id && s.pode('movimentacoes.cadastrar') && !f.semEstoque && <><Campo rotulo="Quantidade inicial (opcional)"><input className="inp" type="number" value={f.qtdInicial} onChange={up('qtdInicial')} /></Campo>
        <Campo rotulo="Na loja"><select className="inp" value={f.lojaId} onChange={up('lojaId')}>{lojas.filter((l) => l.situacao === 'ATIVA').map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo>
        {(f.usaLote || f.controlado) && Number(f.qtdInicial) > 0 && <><Campo rotulo="Lote"><input className="inp mono" value={f.lote || ''} onChange={(e) => setF({ ...f, lote: e.target.value.toUpperCase() })} /></Campo><Campo rotulo="Validade"><input className="inp" type="date" value={f.validade || ''} onChange={up('validade')} /></Campo></>}</>}
    </div>
    {generico && <div className="col" style={{ marginTop: 12, gap: 6 }}>
      {(ramo.restaurante || ramo.fracionado) && !f.id && <label className="linha peq"><input type="checkbox" checked={!!f.semEstoque} onChange={ck('semEstoque')} /> Não controlar estoque (prato preparado na hora, serviço ou taxa)</label>}
      {ramo.lotes && !f.semEstoque && <label className="linha peq"><input type="checkbox" checked={!!f.usaLote || !!f.controlado} disabled={!!f.controlado} onChange={ck('usaLote')} /> Controlar lote e validade (a venda baixa primeiro o lote que vence antes)</label>}
      {ramo.receita && !f.semEstoque && <label className="linha peq"><input type="checkbox" checked={!!f.controlado} onChange={ck('controlado')} /> Medicamento controlado: na venda o sistema pede os dados da receita (paciente, prescritor, registro e data)</label>}
    </div>}
  </Modal>;
}

/** Grade de roupas e calçados: cria um produto por tamanho e cor, cada um com código e saldo próprios. */
function NovaGrade({ g, setG, lojas }: { g: any; setG: (x: any) => void; lojas: any[] }) {
  const s = useSessao(), toast = useToast();
  const up = (k: string) => (e: any) => setG({ ...g, [k]: e.target.value });
  const cores = String(g.cores || '').split(',').map((x) => x.trim()).filter(Boolean), total = g.tamanhos.length * Math.max(1, cores.length);
  const alterna = (t: string) => setG({ ...g, tamanhos: g.tamanhos.includes(t) ? g.tamanhos.filter((x: string) => x !== t) : [...g.tamanhos, t] });
  return <Modal larga titulo="Nova grade" aoFechar={() => setG(null)} rodape={<BotaoAcao acao={async () => {
    const r = await api('salvarGrade', { ...g, cores, preco: Number(g.preco), custo: g.custo === '' ? undefined : Number(g.custo), qtdCada: Number(g.qtdCada) || 0, estoqueMinimo: Number(g.estoqueMinimo) || 0 });
    toast(`${r.codigos.length} variações criadas`); setG(null); }}>{`Criar ${total || ''} variações`.replace('  ', ' ')}</BotaoAcao>}>
    <div className="grade g3">
      <Campo rotulo="Modelo (descrição)"><input className="inp" value={g.descricao} onChange={up('descricao')} placeholder="Camiseta básica algodão" /></Campo>
      <Campo rotulo="Categoria"><input className="inp" value={g.categoria} onChange={up('categoria')} placeholder="Camisetas" /></Campo>
      <Campo rotulo="Marca (opcional)"><input className="inp" value={g.marca} onChange={up('marca')} /></Campo>
      <Campo rotulo="Preço de venda (R$)"><input className="inp" type="number" step="0.01" value={g.preco} onChange={up('preco')} /></Campo>
      <Campo rotulo="Custo (R$, opcional)"><input className="inp" type="number" step="0.01" value={g.custo} onChange={up('custo')} /></Campo>
      <Campo rotulo="Estoque mínimo por variação"><input className="inp" type="number" value={g.estoqueMinimo} onChange={up('estoqueMinimo')} /></Campo>
    </div>
    <h3 style={{ marginTop: 14 }}>Tamanhos</h3>
    {Object.entries(GRADES_PADRAO).map(([nome, lista]) => <div key={nome} className="linha" style={{ flexWrap: 'wrap', gap: 6, marginBottom: 6 }}><span className="peq mut" style={{ minWidth: 130 }}>{nome}</span>
      {lista.map((t) => <button type="button" key={t} className={'btn sm ' + (g.tamanhos.includes(t) ? '' : 'sec')} onClick={() => alterna(t)}>{t}</button>)}</div>)}
    <div className="grade g3" style={{ marginTop: 8 }}>
      <Campo rotulo="Cores (separe por vírgula, opcional)"><input className="inp" value={g.cores} onChange={up('cores')} placeholder="Preto, Branco, Azul" /></Campo>
      {s.pode('movimentacoes.cadastrar') && <><Campo rotulo="Quantidade inicial de cada"><input className="inp" type="number" value={g.qtdCada} onChange={up('qtdCada')} /></Campo>
        <Campo rotulo="Na loja"><select className="inp" value={g.lojaId} onChange={up('lojaId')}>{lojas.filter((l) => l.situacao === 'ATIVA').map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></Campo></>}
    </div>
    <p className="peq mut">{total ? `Serão criados ${total} produtos (${g.tamanhos.length} tamanho(s) x ${Math.max(1, cores.length)} cor(es)), cada um com código e etiqueta próprios.` : 'Escolha ao menos um tamanho.'}</p>
  </Modal>;
}

/** Farmácia e perecíveis: lotes por loja, com o que vence primeiro no topo. */
export function LotesValidades() {
  const s = useSessao(), L = useLojaSel();
  const dias = Number(s.empresa?.config?.alertaValidadeDias) || 60;
  const q = useMemo(() => (L.loja ? query(T(s.tid!, 'lotes'), where('lojaId', '==', L.loja), orderBy('validade'), limit(500)) : null), [s.tid, L.loja]);
  const { itens, erro } = useLista(q, [q]);
  const hoje = new Date().toISOString().slice(0, 10), limiteData = new Date(Date.now() + dias * 864e5).toISOString().slice(0, 10);
  const [filtro, setFiltro] = useState('ALERTA');
  const l = (itens || []).filter((x: any) => x.qtd > 0 && (filtro === 'TODOS' || (filtro === 'VENCIDOS' ? x.validade < hoje : x.validade <= limiteData)));
  const vencidos = (itens || []).filter((x: any) => x.qtd > 0 && x.validade < hoje).length, proximos = (itens || []).filter((x: any) => x.qtd > 0 && x.validade >= hoje && x.validade <= limiteData).length;
  return <div className="col">
    <Topo titulo="Lotes e validades" sub={`A venda baixa primeiro o lote que vence antes. Alerta de vencimento: ${dias} dias (muda em Configurações).`} />
    <div className="linha">{L.seletor}<select className="inp" style={{ maxWidth: 240 }} value={filtro} onChange={(e) => setFiltro(e.target.value)}><option value="ALERTA">Vencidos e a vencer em {dias} dias</option><option value="VENCIDOS">Só vencidos</option><option value="TODOS">Todos os lotes com saldo</option></select></div>
    {!L.loja && <Aviso>Escolha a loja.</Aviso>}
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    {L.loja && itens && <div className="grade g3"><div className="card"><div className="peq mut">Lotes vencidos</div><b style={{ fontSize: 22 }}>{vencidos}</b></div><div className="card"><div className="peq mut">Vencem em {dias} dias</div><b style={{ fontSize: 22 }}>{proximos}</b></div><div className="card"><div className="peq mut">Lotes com saldo</div><b style={{ fontSize: 22 }}>{itens.filter((x: any) => x.qtd > 0).length}</b></div></div>}
    {L.loja && <div className="card rolagem">{!itens ? <Carregando /> : !l.length ? <div className="vazio">Nenhum lote nesta seleção.</div> :
      <table className="tab"><thead><tr><th>Produto</th><th>Lote</th><th>Validade</th><th>Saldo do lote</th><th>Situação</th></tr></thead><tbody>
        {l.map((x: any) => { const dd = Math.round((new Date(x.validade + 'T12:00:00').getTime() - Date.now()) / 864e5); return <tr key={x.id}><td><b>{x.descricao || x.codigo}</b><div className="peq mut mono">{x.codigo}</div></td><td className="mono">{x.lote}</td>
          <td>{x.validade.split('-').reverse().join('/')}</td><td>{x.qtd}</td><td>{dd < 0 ? <span className="selo erro">Vencido há {-dd} dia(s)</span> : dd <= dias ? <span className="selo alerta">Vence em {dd} dia(s)</span> : <span className="selo ok">No prazo</span>}</td></tr>; })}
      </tbody></table>}</div>}
  </div>;
}

// ======================= MOVIMENTAÇÕES =======================
export function Movimentacoes() {
  const s = useSessao(), L = useLojaSel(); const [tipo, setTipo] = useState(''); const [busca, setBusca] = useState('');
  const q = useMemo(() => (L.loja ? query(T(s.tid!, 'movimentacoes'), where('lojaId', '==', L.loja), orderBy('em', 'desc'), limit(500)) : s.escopo === 'todas' ? query(T(s.tid!, 'movimentacoes'), orderBy('em', 'desc'), limit(500)) : null), [s.tid, L.loja]);
  const { itens, erro } = useLista(q, [q]);
  const b = busca.trim().toUpperCase();
  const l = (itens || []).filter((m: any) => (!tipo || m.tipo === tipo) && (!b || m.codigo?.includes(b) || m.imei?.includes(b) || m.descricao?.toUpperCase().includes(b)));
  return <div className="col">
    <Topo titulo="Movimentações de estoque" sub="Compras, entradas, saídas, devoluções, danificados, perdidos, extraviados e ajustes. Toda movimentação fica registrada." />
    {itens && (() => { const hoje = new Date(); hoje.setHours(0, 0, 0, 0); const ent = l.filter((m: any) => m.qtd > 0).reduce((a: number, m: any) => a + m.qtd, 0), sai = l.filter((m: any) => m.qtd < 0).reduce((a: number, m: any) => a - m.qtd, 0), perdas = l.filter((m: any) => ['DANIFICADO', 'PERDIDO', 'EXTRAVIADO'].includes(m.tipo)).length;
      return <div className="kpis"><Kpi rotulo="Movimentações" valor={l.length} det={`${l.filter((m: any) => m.em >= hoje.getTime()).length} hoje`} icone={<Activity />} />
        <Kpi rotulo="Entradas" valor={`+${ent}`} det="unidades" icone={<ArrowDownToLine />} tom="ok" />
        <Kpi rotulo="Saídas" valor={`-${sai}`} det="unidades" icone={<ArrowUpFromLine />} />
        <Kpi rotulo="Perdas e danos" valor={perdas} det="registros" icone={<AlertTriangle />} tom={perdas ? 'alerta' : 'neutro'} /></div>; })()}
    <div className="linha">{L.seletor}<select className="inp" style={{ width: 'auto' }} value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(NOME_MOV).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      <input className="inp" style={{ flex: 1, minWidth: 200 }} placeholder="Código, IMEI ou produto" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <div className="card rolagem">{!itens ? <Carregando /> : !l.length ? <Vazio icone={<Activity />} titulo="Nenhuma movimentação">Ajuste o filtro ou a loja.</Vazio> :
      <table className="tab"><thead><tr><th>Data</th><th>Movimentação</th><th>Item</th>{!L.loja && <th>Loja</th>}<th>Quantidade</th><th>Responsável</th></tr></thead><tbody>
        {l.map((m: any) => <tr key={m.id}><td className="peq">{fmtData(m.em)}</td><td><b>{NOME_MOV[m.tipo] || m.tipo}</b>{m.motivo && <div className="peq mut">{m.motivo}</div>}{m.documento && <div className="peq mut">Doc. {m.documento}</div>}</td>
          <td><span className="mono">{m.codigo}</span><div className="peq mut">{m.descricao}{m.imei ? ` · ${m.imei}` : ''}</div></td>{!L.loja && <td>{L.nomeLoja(m.lojaId)}</td>}
          <td style={{ color: m.qtd > 0 ? 'var(--ok)' : m.qtd < 0 ? 'var(--erro)' : undefined, fontWeight: 600 }}>{m.qtd > 0 ? '+' : ''}{m.qtd}{m.saldoDepois !== undefined && <div className="peq mut" style={{ fontWeight: 400 }}>saldo {m.saldoDepois}</div>}</td><td className="peq">{m.nome}</td></tr>)}
      </tbody></table>}</div>
  </div>;
}

// ======================= ETIQUETAS =======================
export function Etiquetas() {
  const s = useSessao(), L = useLojaSel(), toast = useToast();
  const [lista, setLista] = useState<Etiqueta[]>([]); const [cod, setCod] = useState(''); const [formato, setFormato] = useState('50x30'); const [comPreco, setComPreco] = useState(true);
  const q = useMemo(() => (L.loja ? query(T(s.tid!, 'etiquetas'), where('lojaId', '==', L.loja), orderBy('em', 'desc'), limit(50)) : s.escopo === 'todas' ? query(T(s.tid!, 'etiquetas'), orderBy('em', 'desc'), limit(50)) : null), [s.tid, L.loja]);
  const hist = useLista(s.pode('etiquetas.ver') ? q : null, [q]).itens;
  async function adicionar(termo: string) {
    const r = await api<{ itens: any[] }>('localizarItem', { termo });
    if (!r.itens.length) throw new Error('Nenhum produto com este código, IMEI ou código de barras.');
    const i = r.itens[0], e = i.itemTipo === 'APARELHO' ? etiquetaAparelho(i, i.lojaNome) : etiquetaAcessorio(i, L.loja ? L.nomeLoja(L.loja) : undefined);
    setLista((x) => x.some((y) => y.codigo === e.codigo) ? x.map((y) => y.codigo === e.codigo ? { ...y, qtd: y.qtd + 1 } : y) : [...x, e]); setCod('');
  }
  return <div className="col">
    <Topo titulo="Etiquetas" sub="Leia o código ou o IMEI, monte o lote e gere o PDF no formato da sua impressora." />
    <div className="kpis"><Kpi rotulo="Produtos no lote" valor={lista.length} icone={<Tag />} /><Kpi rotulo="Etiquetas a imprimir" valor={lista.reduce((a, e) => a + e.qtd, 0)} icone={<Printer />} tom={lista.length ? 'ok' : 'neutro'} /><Kpi rotulo="Formato" valor={<span style={{ fontSize: 15 }}>{FORMATOS[formato]?.rotulo || formato}</span>} icone={<Package />} /></div>
    <div className="card col">
      <div className="linha">{L.seletor}<input className="inp" style={{ flex: 1, minWidth: 220 }} placeholder="Código (APA, CAP, PEL, ACE), IMEI ou código de barras: leia ou digite e tecle Enter" value={cod} onChange={(e) => setCod(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && cod.trim()) adicionar(cod.trim()).catch((er) => toast(er.message, true)); }} />
        <BotaoAcao classe="btn sec" desabilitado={!cod.trim()} acao={() => adicionar(cod.trim())}>Adicionar</BotaoAcao></div>
      {!lista.length ? <Vazio icone={<Tag />} titulo="Lote vazio">Leia o código de barras, o IMEI ou digite o código do produto.</Vazio> : <table className="tab"><thead><tr><th>Código</th><th>Produto</th><th>Quantidade</th><th></th></tr></thead><tbody>
        {lista.map((e, n) => <tr key={e.codigo}><td className="mono">{e.codigo}</td><td>{e.nome}<div className="peq mut">{e.modelo}</div></td><td><input className="inp" type="number" min={1} max={500} style={{ width: 90, height: 32 }} value={e.qtd} onChange={(ev) => setLista(lista.map((x, k) => k === n ? { ...x, qtd: Math.max(1, Number(ev.target.value) || 1) } : x))} /></td><td><button className="btn sec sm" onClick={() => setLista(lista.filter((_, k) => k !== n))}>Tirar</button></td></tr>)}
      </tbody></table>}
      <div className="linha entre"><div className="linha"><select className="inp" style={{ width: 'auto' }} value={formato} onChange={(e) => setFormato(e.target.value)}>{Object.entries(FORMATOS).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}</select>
        <label className="linha peq"><input type="checkbox" checked={comPreco} onChange={(e) => setComPreco(e.target.checked)} /> Mostrar preço</label></div>
        <BotaoAcao desabilitado={!lista.length} acao={async () => { await imprimir(lista.map((e) => ({ ...e, preco: comPreco ? e.preco : undefined })), formato, L.loja); setLista([]); }}>Gerar PDF ({lista.reduce((a, e) => a + e.qtd, 0)})</BotaoAcao></div>
    </div>
    {hist && <div className="card rolagem"><h2>Impressões anteriores</h2>{!hist.length ? <div className="vazio">Nenhuma.</div> : <table className="tab"><tbody>{hist.map((h: any) => <tr key={h.id}><td className="peq">{fmtData(h.em)}</td><td className="peq">{h.itens.map((i: any) => `${i.codigo} (${i.qtd})`).join(', ')}</td><td className="peq">{h.nome}</td>
      <td><BotaoAcao classe="btn sec sm" acao={async () => { const novos: Etiqueta[] = []; for (const i of h.itens) { const r = await api<{ itens: any[] }>('localizarItem', { termo: i.codigo }); const x = r.itens[0]; if (x) novos.push({ ...(x.itemTipo === 'APARELHO' ? etiquetaAparelho(x, x.lojaNome) : etiquetaAcessorio(x)), qtd: i.qtd }); } setLista(novos); setFormato(h.formato || '50x30'); }}>Reimprimir</BotaoAcao></td></tr>)}</tbody></table>}</div>}
  </div>;
}

// ======================= FORNECEDORES (base) =======================
export function Fornecedores() {
  const s = useSessao(), toast = useToast();
  const { itens } = useLista(query(T(s.tid!, 'fornecedores'), orderBy('nome')), [s.tid]);
  const [f, setF] = useState<any>(null);
  return <div className="col">
    <Topo titulo="Fornecedores" sub="Cadastro usado nas entradas de estoque. Pedidos de compra, condições e histórico entram na etapa de administração empresarial." acoes={s.pode('fornecedores.cadastrar') && <button className="btn" onClick={() => setF({ nome: '', razaoSocial: '', cnpj: '', contato: '', telefone: '', email: '', cidade: '', uf: 'PR', observacoes: '', ativo: true })}>Novo fornecedor</button>} />
    <div className="card rolagem">{!itens ? <Carregando /> : !itens.length ? <div className="vazio">Nenhum fornecedor.</div> : <table className="tab"><thead><tr><th>Fornecedor</th><th>CNPJ</th><th>Contato</th><th>Cidade</th><th>Situação</th><th></th></tr></thead><tbody>
      {itens.map((x: any) => <tr key={x.id}><td><b>{x.nome}</b><div className="peq mut">{x.razaoSocial}</div></td><td>{x.cnpj ? fmtCnpj(x.cnpj) : '—'}</td><td>{x.contato}<div className="peq mut">{fmtTel(x.telefone)} {x.email}</div></td><td>{x.cidade}{x.uf && '/' + x.uf}</td><td><SeloStatus s={x.ativo === false ? 'INATIVA' : 'ATIVA'} /></td>
        <td>{s.pode('fornecedores.alterar') && <button className="btn sec sm" onClick={() => setF({ ...x, cnpj: x.cnpj ? mascaraCnpj(x.cnpj) : '', telefone: mascaraTel(x.telefone || '') })}>Alterar</button>}</td></tr>)}
    </tbody></table>}</div>
    {f && <Modal larga titulo={f.id ? 'Alterar fornecedor' : 'Novo fornecedor'} aoFechar={() => setF(null)} rodape={<BotaoAcao acao={async () => { await api('salvarFornecedor', f); toast('Fornecedor salvo'); setF(null); }}>Salvar</BotaoAcao>}>
      <div className="grade g3">
        <Campo rotulo="Nome"><input className="inp" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
        <Campo rotulo="Razão social"><input className="inp" value={f.razaoSocial} onChange={(e) => setF({ ...f, razaoSocial: e.target.value })} /></Campo>
        <Campo rotulo="CNPJ"><input className="inp" value={f.cnpj} onChange={(e) => setF({ ...f, cnpj: mascaraCnpj(e.target.value) })} /></Campo>
        <Campo rotulo="Contato"><input className="inp" value={f.contato} onChange={(e) => setF({ ...f, contato: e.target.value })} /></Campo>
        <Campo rotulo="Telefone"><input className="inp" value={f.telefone} onChange={(e) => setF({ ...f, telefone: mascaraTel(e.target.value) })} /></Campo>
        <Campo rotulo="E-mail"><input className="inp" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Campo>
        <Campo rotulo="Cidade"><input className="inp" value={f.cidade} onChange={(e) => setF({ ...f, cidade: e.target.value })} /></Campo>
        <Campo rotulo="UF"><select className="inp" value={f.uf} onChange={(e) => setF({ ...f, uf: e.target.value })}>{UFS.map((u) => <option key={u}>{u}</option>)}</select></Campo>
        <Campo rotulo="Situação"><select className="inp" value={f.ativo === false ? '0' : '1'} onChange={(e) => setF({ ...f, ativo: e.target.value === '1' })}><option value="1">Ativo</option><option value="0">Inativo</option></select></Campo>
      </div>
      <div className="grade g3" style={{ marginTop: 10 }}>
        <Campo rotulo="Condições comerciais"><input className="inp" value={f.condicoes || ''} onChange={(e) => setF({ ...f, condicoes: e.target.value })} placeholder="Ex.: 28 dias, frete grátis acima de R$ 5 mil" /></Campo>
        <Campo rotulo="Prazo de entrega (dias)"><input className="inp" type="number" value={f.prazoEntregaDias || ''} onChange={(e) => setF({ ...f, prazoEntregaDias: e.target.value })} /></Campo>
        <Campo rotulo="Prazo de pagamento (dias)"><input className="inp" type="number" value={f.prazoPagamentoDias || ''} onChange={(e) => setF({ ...f, prazoPagamentoDias: e.target.value })} /></Campo></div>
      <div className="col" style={{ marginTop: 10 }}><b>Produtos e preços do fornecedor</b>
        {(f.produtos || []).map((x: any, n: number) => <div key={n} className="linha"><input className="inp" style={{ flex: 1 }} placeholder="Produto" value={x.descricao} onChange={(e) => setF({ ...f, produtos: f.produtos.map((y: any, k: number) => k === n ? { ...y, descricao: e.target.value } : y) })} /><input className="inp" style={{ width: 120 }} placeholder="Código" value={x.codigo} onChange={(e) => setF({ ...f, produtos: f.produtos.map((y: any, k: number) => k === n ? { ...y, codigo: e.target.value } : y) })} /><input className="inp" type="number" step="0.01" style={{ width: 120 }} placeholder="Preço" value={x.preco} onChange={(e) => setF({ ...f, produtos: f.produtos.map((y: any, k: number) => k === n ? { ...y, preco: e.target.value } : y) })} /><button className="btn sec sm" onClick={() => setF({ ...f, produtos: f.produtos.filter((_: any, k: number) => k !== n) })}>Tirar</button></div>)}
        <div><button className="btn sec sm" onClick={() => setF({ ...f, produtos: [...(f.produtos || []), { descricao: '', codigo: '', preco: '' }] })}>Adicionar produto</button></div></div>
      <div style={{ marginTop: 10 }}><Campo rotulo="Observações"><textarea className="inp" value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></Campo></div>
      {f.id && s.pode('compras.ver') && <HistoricoFornecedor id={f.id} />}
      {f.id && s.escopo === 'todas' && <Anexos tipo="FORNECEDOR" id={f.id} rotulo={f.nome} categoria="FORNECEDOR" />}
    </Modal>}
  </div>;
}

function HistoricoFornecedor({ id }: { id: string }) {
  const s = useSessao();
  const { itens } = useLista(s.escopo === 'todas' ? query(T(s.tid!, 'pedidosCompra'), where('fornecedorId', '==', id), orderBy('criadoEm', 'desc'), limit(50)) : null, [id]);
  if (!itens) return null;
  return <div className="col" style={{ marginTop: 10 }}><b>Histórico de pedidos</b>{!itens.length ? <span className="peq mut">Nenhum pedido.</span> : itens.map((p: any) => <div key={p.id} className="linha entre peq"><span className="mono">{p.codigo}</span><span>{fmtData(p.criadoEm)}</span><span>{brl(p.total)}</span><span>{p.status}</span></div>)}</div>;
}

export { imprimir, etiquetaAparelho, etiquetaAcessorio, Historico };
