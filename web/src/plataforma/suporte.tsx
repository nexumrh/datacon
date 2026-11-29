import { useEffect, useMemo, useState } from 'react';
import { collection, query, orderBy, limit, where, doc } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { Topo, Aviso, Modal, Campo, BotaoAcao, fmtData, useToast } from '../ui';

const CAT: Record<string, string> = { LOGIN: 'Login e acesso', CADASTRO: 'Cadastro', FUNCIONALIDADE: 'Dúvida sobre o sistema', PROBLEMA: 'Problema técnico', CANCELAMENTO: 'Solicitação de cancelamento', OUTRO: 'Outro assunto' };
const ST: Record<string, [string, string]> = { BOT: ['Com a assistente', ''], HUMANO: ['Aguardando a equipe', 'alerta'], CONCLUIDO: ['Concluído', 'ok'] };
const PAPEL: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor', CAIXA: 'Caixa', FINANCEIRO: 'Financeiro', SUPORTE_INT: 'Suporte interno' };

/** Chamados do Suporte DATACON de todas as empresas: só o que o usuário escreveu, sem acesso aos dados da empresa. */
export function SuportePlataforma() {
  const s = useSessao(), [st, setSt] = useState('HUMANO'), [sel, setSel] = useState<string | null>(null), [q, setQ] = useState('');
  const cons = useMemo(() => (st ? query(collection(db, 'suporteChamados'), where('status', '==', st), orderBy('atualizadoEm', 'desc'), limit(300)) : query(collection(db, 'suporteChamados'), orderBy('atualizadoEm', 'desc'), limit(300))), [st]);
  const { itens } = useLista(cons, [cons]);
  const l = (itens || []).filter((c: any) => !q || `${c.protocolo} ${c.empresaNome} ${c.nome} ${c.assunto}`.toLowerCase().includes(q.toLowerCase()));
  return <div className="col">
    <Topo titulo="Chamados do Suporte DATACON" sub="Chamados abertos pelas empresas. Você vê apenas o que a pessoa escreveu, o nome, o papel, a empresa e a loja. Com a integração ligada, a equipe responde pelo CRM da NexumCell e as respostas voltam sozinhas." />
    <div className="linha"><div className="abas" style={{ maxWidth: 480 }}>{[['HUMANO', 'Aguardando a equipe'], ['BOT', 'Com a assistente'], ['CONCLUIDO', 'Concluídos'], ['', 'Todos']].map(([k, t]) => <button key={k} className={st === k ? 'on' : ''} onClick={() => setSt(k)}>{t}</button>)}</div>
      <input className="inp" style={{ maxWidth: 260 }} placeholder="Protocolo, empresa ou nome" value={q} onChange={(e) => setQ(e.target.value)} /></div>
    <div className="card rolagem">{!itens ? <p className="mut">Carregando…</p> : !l.length ? <div className="vazio">Nenhum chamado.</div> : <table className="tab"><thead><tr><th>Protocolo</th><th>Empresa</th><th>Quem abriu</th><th>Assunto</th><th>Atualizado</th><th>Situação</th></tr></thead><tbody>
      {l.map((c: any) => <tr key={c.id} style={{ cursor: 'pointer', fontWeight: c.naoLidoEquipe ? 600 : 400 }} onClick={() => setSel(c.id)}><td className="mono">{c.protocolo}</td><td>{c.empresaNome}<div className="peq mut">{c.lojaNome || ''}</div></td><td className="peq">{c.nome}<div className="mut">{PAPEL[c.papel] || c.papel}</div></td><td>{c.assunto}<div className="peq mut">{CAT[c.categoria]}</div></td><td className="peq">{fmtData(c.atualizadoEm)}</td>
        <td><span className={'selo ' + ST[c.status][1]}>{ST[c.status][0]}</span>{c.crm?.ativo ? <div className="peq mut">no CRM</div> : c.crm?.erro ? <div className="peq" style={{ color: 'var(--erro)' }}>CRM: {c.crm.erro}</div> : null}</td></tr>)}
    </tbody></table>}</div>
    {s.plat === 'OWNER' && <IntegracaoCrm />}
    {sel && <ChatPlataforma id={sel} aoFechar={() => setSel(null)} />}
  </div>;
}

function ChatPlataforma({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const toast = useToast(), c = useDoc(doc(db, 'suporteChamados', id), [id]), [t, setT] = useState('');
  useEffect(() => { api('marcarChamadoLidoPlataforma', { id }).catch(() => null); }, [id]);
  if (!c) return null;
  const cor: Record<string, string> = { user: 'var(--pri)', interno: '#6b7280', bot: '#475569', atendente: '#0f766e' };
  return <Modal larga titulo={`${c.protocolo} · ${c.assunto}`} aoFechar={aoFechar} rodape={c.status !== 'CONCLUIDO' && <BotaoAcao classe="btn sec" confirmar="Concluir o chamado?" acao={async () => { await api('responderChamadoPlataforma', { id, texto: t, concluir: true }); setT(''); toast('Chamado concluído'); }}>{t.trim() ? 'Responder e concluir' : 'Concluir'}</BotaoAcao>}>
    <div className="col">
      <div className="peq mut">{c.empresaNome}{c.lojaNome ? ` · ${c.lojaNome}` : ''} · {c.nome} ({PAPEL[c.papel] || c.papel}) · {CAT[c.categoria]}{c.referencia ? ` · ref. ${c.referencia}` : ''}</div>
      {c.crm?.ativo && <Aviso>Este chamado está no CRM da NexumCell. Pode responder por lá; a resposta dada aqui também vai para o CRM.</Aviso>}
      <div className="col" style={{ maxHeight: 380, overflow: 'auto', gap: 8 }}>{c.msgs.map((m: any, n: number) => <div key={n} style={{ alignSelf: m.de === 'atendente' ? 'flex-end' : 'flex-start', maxWidth: '82%', border: '1px solid var(--linha2)', borderLeft: `3px solid ${cor[m.de]}`, borderRadius: 8, padding: '8px 10px', background: '#fff' }}>
        <div className="peq" style={{ fontWeight: 600, color: cor[m.de] }}>{m.por}</div><div style={{ whiteSpace: 'pre-wrap' }}>{m.t}</div><div className="peq mut" style={{ textAlign: 'right' }}>{fmtData(m.em)}</div></div>)}</div>
      {c.avaliacao && <span className="peq">Avaliação: {c.avaliacao.nota} de 5{c.avaliacao.comentario ? ` · "${c.avaliacao.comentario}"` : ''}</span>}
      {c.status !== 'CONCLUIDO' && <div className="linha"><textarea className="inp" rows={3} style={{ flex: 1 }} value={t} onChange={(e) => setT(e.target.value)} placeholder="Resposta para o usuário" /><BotaoAcao desabilitado={!t.trim()} acao={async () => { await api('responderChamadoPlataforma', { id, texto: t }); setT(''); }}>Responder</BotaoAcao></div>}
    </div></Modal>;
}

function IntegracaoCrm() {
  const toast = useToast(), [st, setSt] = useState<any>(null), [f, setF] = useState<any>(null), [n, setN] = useState(0);
  useEffect(() => { api('statusIntegracaoCrm').then((x) => { setSt(x); setF({ ativo: x.ativo, url: x.url, segredo: '' }); }); }, [n]);
  if (!st || !f) return null;
  return <div className="card col"><b>Integração com o CRM de suporte da NexumCell</b>
    <span className="peq mut">Os chamados que passam para a equipe entram no CRM como "Chat dos portais" (perfil DATACON). As respostas da equipe voltam ao DATACON a cada 2 minutos e na hora em que o usuário abre o chamado. Notas internas do CRM nunca saem de lá.</span>
    <div className="grade g3"><label className="linha"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ligada</label>
      <Campo rotulo="Endereço"><input className="inp" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://SEU-SERVIDOR/api/datacon-suporte" /></Campo>
      <Campo rotulo={st.temSegredo ? 'Segredo (deixe vazio para manter)' : 'Segredo compartilhado (32+ caracteres)'}><input className="inp" type="password" autoComplete="new-password" value={f.segredo} onChange={(e) => setF({ ...f, segredo: e.target.value })} /></Campo></div>
    {st.teste && <Aviso tipo={st.teste.ok ? 'ok' : 'erro'}>{st.teste.mensagem}</Aviso>}
    <div className="linha"><BotaoAcao acao={async () => { await api('salvarIntegracaoCrm', f); toast('Integração salva'); setN(n + 1); }}>Salvar</BotaoAcao>
      {st.ativo && <BotaoAcao classe="btn sec" acao={async () => setSt(await api('statusIntegracaoCrm', { testar: true }))}>Testar conexão</BotaoAcao>}</div></div>;
}

/** Provedor do modelo de linguagem (opcional). Cada empresa ainda precisa autorizar o uso no DATACON Intelligence. */
export function ProvedorIA() {
  const toast = useToast(), [f, setF] = useState<any>(null), [n, setN] = useState(0);
  useEffect(() => { api('statusProvedorIA').then((x) => setF({ ...x, chave: '' })); }, [n]);
  if (!f) return <p className="mut">Carregando…</p>;
  return <div className="col"><Topo titulo="Provedor de IA" sub="Modelo de linguagem opcional para o DATACON Intelligence. Ele só classifica a pergunta e redige a resposta a partir dos números que o DATACON já calculou — nunca acessa o banco, e só é usado nas empresas que autorizarem. Você não tem acesso às perguntas nem às respostas das empresas." />
    <div className="card col"><div className="grade g2">
      <label className="linha"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Oferecer às empresas</label>
      <Campo rotulo="Nome do provedor"><input className="inp" value={f.nomeProvedor} onChange={(e) => setF({ ...f, nomeProvedor: e.target.value })} placeholder="Groq" /></Campo>
      <Campo rotulo="Endereço (compatível com chat/completions)"><input className="inp" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Campo>
      <Campo rotulo="Modelo"><input className="inp" value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value })} /></Campo>
      <Campo rotulo={f.temChave ? 'Chave de API (deixe vazio para manter)' : 'Chave de API'}><input className="inp" type="password" autoComplete="new-password" value={f.chave} onChange={(e) => setF({ ...f, chave: e.target.value })} /></Campo></div>
      <div><BotaoAcao acao={async () => { await api('salvarProvedorIA', f); toast('Provedor salvo'); setN(n + 1); }}>Salvar</BotaoAcao></div></div></div>;
}
