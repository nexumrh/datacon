import { Receipt, Users, Smartphone, Package, FileSpreadsheet, Download, Sparkles, Check } from 'lucide-react';
/**
 * Recursos de apoio nos portais das empresas: avisos gerais da plataforma, status do sistema, guia rápido na
 * primeira visita de cada tela, pesquisa de satisfação mensal (NPS) e exportação dos dados (administrador).
 */
import { ImagemBase } from '../artigoVisor';
import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { collection, query, where, doc } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { Modal, Aviso, BotaoAcao, Campo, fmtData, useToast, Topo } from '../ui';
import { PORTAL } from '../portal';

const lerLS = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const gravarLS = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };
const COR_AV: Record<string, [string, string, string]> = { INFO: ['#EFF6FF', '#1E3A8A', ''], NOVIDADE: ['#F5F3FF', '#5B21B6', ''], ALERTA: ['#FFFBEB', '#78350F', ''], MANUTENCAO: ['#FEF2F2', '#7F1D1D', ''] };

// ------------------------------------------------------------------------------------------------ avisos
export function AvisosFaixa() {
  const s = useSessao(), q = useMemo(() => query(collection(db, 'avisosPlataforma'), where('ativo', '==', true)), []);
  const itens: any[] = useLista(q, [q]).itens || [], [fechados, setFechados] = useState<string[]>(() => (lerLS('dc.avisosFechados') || '').split(',').filter(Boolean));
  const meu = PORTAL && PORTAL !== 'master' && PORTAL !== 'suporte' ? PORTAL : ({ ADMIN: 'admin', FINANCEIRO: 'admin', SUPORTE_INT: 'admin', GERENTE: 'gerente', VENDEDOR: 'vendedor', CAIXA: 'caixa' } as Record<string, string>)[s.membro?.papel || ''] || 'admin';
  const agora = Date.now(), l = itens.filter((a) => a.inicio <= agora && a.fim >= agora && (a.portais || []).includes(meu) && (!a.tid || a.tid === s.tid) && !fechados.includes(a.id + (a.atualizadoEm || '')));
  const pop = l.find((a) => a.popup && a.imagem?.id && !fechados.includes('pop' + a.id + (a.atualizadoEm || '')));
  const nov = !pop ? l.find((a) => a.tipo === 'NOVIDADE' && (a.itens?.length || a.popup) && !fechados.includes('nov' + a.id + (a.atualizadoEm || ''))) : null;
  const fecharNov = () => { if (!nov) return; const n = [...fechados, 'nov' + nov.id + (nov.atualizadoEm || ''), nov.id + (nov.atualizadoEm || '')].slice(-50); setFechados(n); gravarLS('dc.avisosFechados', n.join(',')); };
  const fecharPop = () => { if (!pop) return; const n = [...fechados, 'pop' + pop.id + (pop.atualizadoEm || '')].slice(-50); setFechados(n); gravarLS('dc.avisosFechados', n.join(',')); };
  if (!l.length) return null;
  return <div className="col" style={{ gap: 8, marginBottom: 14 }}>{nov && <div className="kb-fundo" onMouseDown={(e) => e.target === e.currentTarget && fecharNov()}><div className="dc-nov" role="dialog" aria-label="Novidades do DATACON">
      <div className="dc-nov-top"><span className="dc-nov-ic"><Sparkles size={22} /></span><div><small>Novidades do DATACON</small><b>{nov.titulo}</b></div></div>
      {nov.imagem?.id && <ImagemBase id={nov.imagem.id} alt={nov.titulo} style={{ width: '100%', maxHeight: 260, objectFit: 'cover', border: 0, borderRadius: 0 }} />}
      <div className="dc-nov-c">{nov.texto && <p>{nov.texto}</p>}{nov.itens?.length > 0 && <ul>{nov.itens.map((x: string, i: number) => <li key={i}><Check size={15} />{x}</li>)}</ul>}
        <div className="linha fim">{nov.link && <a className="btn sec" href={nov.link} target="_blank" rel="noopener">Saiba mais</a>}<button className="btn" onClick={fecharNov}>Entendi</button></div></div></div></div>}
    {pop && <div className="kb-fundo" onMouseDown={(e) => e.target === e.currentTarget && fecharPop()}><div className="dc-pop"><ImagemBase id={pop.imagem.id} alt={pop.titulo} style={{ width: '100%', maxHeight: '76vh', objectFit: 'contain', border: 0, borderRadius: 14 }} />{(pop.titulo || pop.texto) && <div className="peq" style={{ padding: '8px 4px 0' }}><b>{pop.titulo}</b>{pop.texto ? ` · ${pop.texto}` : ''}</div>}<div className="linha" style={{ justifyContent: 'flex-end', gap: 8, paddingTop: 10 }}>{pop.link && <a className="btn sec" href={pop.link} target="_blank" rel="noopener">Saiba mais</a>}<button className="btn" onClick={fecharPop}>Entendi</button></div></div></div>}
    {l.filter((a) => !(a.popup && a.imagem?.id) && a !== nov && !(a.tipo === 'NOVIDADE' && a.itens?.length)).map((a) => { const [bg, cor, ic] = COR_AV[a.tipo] || COR_AV.INFO;
    return <div key={a.id} className="dc-aviso" style={{ background: bg, color: cor, borderColor: cor + '33' }}><span style={{ fontSize: 18 }}>{ic}</span><div style={{ flex: 1 }}><b>{a.titulo}</b>{a.texto && <div className="peq">{a.texto}</div>}{a.link && <a href={a.link} target="_blank" rel="noopener" className="peq">Saiba mais</a>}</div>
      {a.tipo !== 'MANUTENCAO' && <button aria-label="Fechar o aviso" onClick={() => { const n = [...fechados, a.id + (a.atualizadoEm || '')].slice(-50); setFechados(n); gravarLS('dc.avisosFechados', n.join(',')); }}>✕</button>}</div>; })}</div>;
}

// ------------------------------------------------------------------------------------------------ status do sistema
const COMP: Record<string, string> = { servidor: 'Servidor e banco de dados', caixa: 'DATACON CAIXA', fiscal: 'Emissão de nota fiscal', metas: 'Minhas Metas', email: 'E-mails automáticos' };
const ST: Record<string, [string, string]> = { OK: ['Funcionando', '#15803D'], INSTAVEL: ['Instável', '#B45309'], FORA: ['Fora do ar', '#B91C1C'], MANUTENCAO: ['Em manutenção', '#1D4ED8'] };
export function StatusSistema() {
  const st = useDoc(doc(db, 'statusSistema', 'atual'), []), [ping, setPing] = useState<{ ms: number; ok: boolean } | null>(null);
  const testar = async () => { setPing(null); const t0 = performance.now(); try { await api('pingSistema'); setPing({ ok: true, ms: Math.round(performance.now() - t0) }); } catch { setPing({ ok: false, ms: 0 }); } };
  useEffect(() => { testar(); }, []);
  const comp = st?.componentes || {}, problemas = Object.values(comp).filter((x) => x !== 'OK').length;
  return <div className="card col">
    <div className="linha entre"><b>Status do sistema</b><span className={'selo ' + (problemas ? 'alerta' : 'ok')}>{problemas ? `${problemas} serviço(s) com problema` : 'Tudo funcionando'}</span></div>
    {st?.mensagem && <Aviso tipo={problemas ? 'alerta' : 'info'}>{st.mensagem}</Aviso>}
    {!st?.mensagem && st?.mensagemAuto && <Aviso tipo="alerta">{st.mensagemAuto}</Aviso>}
    <div className="grade g3">{Object.entries(COMP).map(([k, n]) => { const v = comp[k] || 'OK'; return <div key={k} className="linha" style={{ gap: 8 }}><i style={{ width: 10, height: 10, borderRadius: 9, background: ST[v][1], display: 'inline-block' }} /><span className="peq"><b>{n}</b><br /><span style={{ color: ST[v][1] }}>{ST[v][0]}</span></span></div>; })}</div>
    <div className="linha entre peq mut"><span>Sua conexão com o servidor agora: {ping === null ? 'testando…' : ping.ok ? `${ping.ms} ms ${ping.ms < 800 ? '(boa)' : ping.ms < 2500 ? '(lenta)' : '(muito lenta)'}` : 'sem resposta — confira a internet da loja'}</span><button className="btn sec sm" onClick={testar}>Testar de novo</button></div>
    {(st?.verificadoEm || st?.atualizadoEm) && <span className="peq mut">Verificado automaticamente em {fmtData(Math.max(st.verificadoEm || 0, st.atualizadoEm || 0))}.</span>}
  </div>;
}

// ------------------------------------------------------------------------------------------------ guia da tela
const GUIAS: Record<string, { t: string; passos: string[] }> = {
  vendas: { t: 'Como fazer uma venda', passos: ['Escolha a loja e o cliente (ou cadastre na hora).', 'Bipe o IMEI do aparelho ou procure o acessório pelo nome ou código de barras.', 'Confira os valores e o desconto (desconto acima do seu limite pede autorização).', 'Escolha as formas de pagamento previstas e finalize: a venda vai para o caixa receber.'] },
  caixa: { t: 'Caixa', passos: ['Abra o caixa contando o troco da gaveta.', 'As vendas aparecem em "Receber vendas": confira e dê baixa.', 'Sangria e suprimento ficam registrados com o seu nome.', 'No fim do turno, feche o caixa contando o dinheiro: diferenças avisam o administrador.'] },
  aparelhos: { t: 'Estoque de aparelhos', passos: ['Cada aparelho tem um código (APA-…) e o IMEI.', 'Use "Entrada" para cadastrar com nota ou pedido de compra.', 'Filtre por loja e situação; o botão de imprimir gera o relatório em PDF.', 'Movimentações (transferência, ajuste) ficam no histórico do aparelho.'] },
  clientes: { t: 'Clientes', passos: ['Busque pelo nome ou CPF antes de cadastrar.', 'O cadastro pede CPF válido e telefone com DDD.', 'Os dados pessoais ficam protegidos (LGPD): só aparecem para quem pode ver.', 'No cliente você vê o histórico de compras e garantias.'] },
  recebimentos: { t: 'Recebimentos', passos: ['Mostra tudo o que entrou nos caixas, por forma de pagamento.', 'Financeiras aparecem com o nome de cada uma.', 'Escolha o período e a loja; imprima ou salve em PDF.'] },
  inventario: { t: 'Inventário', passos: ['Crie a contagem para a loja.', 'Bipe os IMEIs e conte os acessórios.', 'Ao concluir, o sistema mostra as divergências para o administrador aprovar.'] },
  transferencias: { t: 'Transferências', passos: ['A loja de origem cria a transferência com os itens.', 'A loja de destino confirma o recebimento bipando os itens.', 'Enquanto não for recebida, o item fica "em trânsito".'] },
  suporte: { t: 'SOLUTION', passos: ['A VIVI, assistente virtual, responde na hora pela base de ajuda.', 'Se a VIVI não entender, ela mesma chama um atendente.', 'Você pode mandar prints e arquivos pelo clipe do chat.', 'Quando aparecer um erro, toque em "Reportar o erro": o print vai junto.'] },
};
export function GuiaTela() {
  const loc = useLocation(), chave = loc.pathname.replace(/\/+$/, '').split('/').pop() || '', g = GUIAS[chave];
  const [visto, setVisto] = useState(() => (lerLS('dc.guias') || '').split(','));
  if (!g || visto.includes(chave) || lerLS('dc.guiasDesligados') === '1') return null;
  const fechar = (todos = false) => { const n = [...visto, chave]; setVisto(n); gravarLS('dc.guias', n.join(',')); if (todos) gravarLS('dc.guiasDesligados', '1'); };
  return <div className="dc-guia"><div className="linha entre"><b>{g.t}</b><button className="x" onClick={() => fechar()} aria-label="Fechar">✕</button></div>
    <ol>{g.passos.map((p) => <li key={p}>{p}</li>)}</ol>
    <div className="linha"><button className="btn sm" onClick={() => fechar()}>Entendi</button><button className="btn sm sec" onClick={() => fechar(true)}>Não mostrar mais guias</button></div></div>;
}

// ------------------------------------------------------------------------------------------------ pesquisa de satisfação
export function PesquisaNps() {
  const s = useSessao(), toast = useToast(), mes = new Date().toISOString().slice(0, 7);
  const pode = ['ADMIN', 'FINANCEIRO', 'GERENTE'].includes(s.membro?.papel || '') && new Date().getDate() >= 5;
  const r = useDoc(pode ? doc(db, 'nps', `${s.tid}_${mes}_${s.user!.uid}`) : null, [pode, s.tid]);
  const [nota, setNota] = useState<number | null>(null), [com, setCom] = useState(''), [fechado, setFechado] = useState(false);
  if (!pode || r === undefined || fechado || (r && (typeof r.nota === 'number' || Date.now() - (r.adiadoEm || 0) < 3 * 864e5))) return null;
  return <Modal titulo="Sua opinião sobre o DATACON" aoFechar={() => { setFechado(true); api('responderNps', { adiar: true }).catch(() => null); }}
    rodape={<><button className="btn sec" onClick={() => { setFechado(true); api('responderNps', { adiar: true }).catch(() => null); }}>Responder depois</button><BotaoAcao desabilitado={nota === null} acao={async () => { await api('responderNps', { nota, comentario: com }); toast('Obrigado pela resposta!'); setFechado(true); }}>Enviar</BotaoAcao></>}>
    <div className="col"><b>De 0 a 10, quanto você recomendaria o DATACON para outra loja?</b>
      <div className="dc-nps">{Array.from({ length: 11 }, (_, i) => <button key={i} className={nota === i ? 'on' : ''} style={{ borderColor: i >= 9 ? '#86EFAC' : i >= 7 ? '#FDE68A' : '#FECACA' }} onClick={() => setNota(i)}>{i}</button>)}</div>
      <div className="linha entre peq mut"><span>0 = não recomendaria</span><span>10 = recomendaria com certeza</span></div>
      <Campo rotulo={nota !== null && nota <= 6 ? 'O que podemos melhorar?' : 'Quer comentar algo? (opcional)'}><textarea className="inp" rows={3} value={com} onChange={(e) => setCom(e.target.value)} /></Campo>
      <span className="peq mut">Uma pergunta por mês. A resposta vai só para a equipe do DATACON.</span></div></Modal>;
}

// ------------------------------------------------------------------------------------------------ exportar dados
const TIPOS: [string, string, string, boolean][] = [['vendas', 'Vendas e orçamentos', 'Protocolo, data, loja, vendedor, cliente, itens, total e formas de pagamento.', true], ['clientes', 'Clientes', 'Nome, CPF, telefones, e-mail, nascimento e cidade (dados pessoais: guarde com cuidado).', false], ['aparelhos', 'Estoque de aparelhos', 'Código, marca, modelo, IMEI, situação, loja e preço.', false], ['acessorios', 'Capas, películas e acessórios', 'Código, tipo, descrição, preço e quantidade em estoque.', false]];
const csv = (colunas: string[], linhas: any[][]) => '﻿' + [colunas, ...linhas].map((l) => l.map((v) => { const x = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? ''); return /[;"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; }).join(';')).join('\r\n');
export function ExportarDados() {
  const toast = useToast(), [de, setDe] = useState(new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10)), [ate, setAte] = useState(new Date().toISOString().slice(0, 10));
  const baixar = async (tipo: string) => {
    const r: any = await api('exportarDados', { tipo, de: new Date(de + 'T00:00:00').getTime(), ate: new Date(ate + 'T23:59:59').getTime() });
    const url = URL.createObjectURL(new Blob([csv(r.colunas, r.linhas)], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a');
    a.href = url; a.download = `datacon-${tipo}-${new Date().toISOString().slice(0, 10)}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast(`${r.linhas.length} linha(s) exportada(s)`);
  };
  const ICONE: Record<string, any> = { vendas: <Receipt size={20} />, clientes: <Users size={20} />, aparelhos: <Smartphone size={20} />, acessorios: <Package size={20} /> };
  return <div className="col" style={{ maxWidth: 960 }}>
    <Topo titulo="Exportar dados" sub="Planilhas que abrem no Excel e no Google Planilhas. Cada exportação fica registrada na auditoria." />
    <div className="card linha"><Campo rotulo="Vendas de"><input className="inp" type="date" value={de} onChange={(e) => setDe(e.target.value)} /></Campo><Campo rotulo="até"><input className="inp" type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></Campo><span className="peq mut" style={{ alignSelf: 'flex-end', paddingBottom: 10 }}>O período vale só para as vendas.</span></div>
    <div className="grade g2">{TIPOS.map(([k, n, d]) => <div key={k} className="card linha loja-card" style={{ gap: 14, alignItems: 'flex-start' }}><span className="kpi-ic">{ICONE[k] || <FileSpreadsheet size={20} />}</span><div className="col" style={{ gap: 6, flex: 1 }}><b>{n}</b><span className="peq mut">{d}</span><div><BotaoAcao classe="btn sec sm" acao={() => baixar(k)}><Download size={15} />Baixar planilha</BotaoAcao></div></div></div>)}</div>
    <Aviso>A planilha com clientes tem dados pessoais (LGPD): não envie por WhatsApp nem deixe em computador compartilhado.</Aviso>
  </div>;
}
