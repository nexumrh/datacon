/**
 * Atendimento do DATACON: a "bolinha" de chat no canto da tela, igual à da NexumCell e do NEXUM RH.
 * O assistente responde primeiro (assuntos do menu e base de ajuda); o atendente humano entra só em último caso.
 * Protocolo no formato AAAA + número (ex.: 2026000123). Os chamados são os mesmos do Suporte DATACON.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, query, where, orderBy, limit } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { useToast } from '../ui';

const ST: Record<string, string> = { BOT: 'Com o assistente', HUMANO: 'Com o atendente', CONCLUIDO: 'Concluído' };
const hora = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dia = (t: number) => new Date(t).toLocaleDateString('pt-BR');
const negrito = (t: string) => t.split(/\*\*(.+?)\*\*/g).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));

export default function ChatSuporte() {
  const s = useSessao(), toast = useToast();
  const [aberto, setAberto] = useState(false), [tela, setTela] = useState<'inicio' | 'lista' | 'chat'>('inicio'), [id, setId] = useState<string | null>(null);
  const [t, setT] = useState(''), [ocupado, setOcupado] = useState(false);
  const q = useMemo(() => query(collection(db, 'suporteChamados'), where('tid', '==', s.tid), where('uid', '==', s.user!.uid), orderBy('atualizadoEm', 'desc'), limit(30)), [s.tid, s.user?.uid]);
  const lista = useLista(q, [q]).itens || [];
  const ch = useDoc(id ? doc(db, 'suporteChamados', id) : null, [id]);
  const novo = lista.some((c: any) => c.naoLidoUsuario);
  const corpo = useRef<HTMLDivElement>(null);
  useEffect(() => { if (corpo.current) corpo.current.scrollTop = corpo.current.scrollHeight; }, [ch?.msgs?.length, ocupado, tela]);
  // respostas do atendente chegam pelo Firestore; o canal externo (CRM) é conferido a cada 20 s com o chat aberto
  useEffect(() => { if (!aberto || !id) return; const f = () => api('atualizarChamado', { id }).catch(() => null); f(); const i = setInterval(f, 20000); return () => clearInterval(i); }, [aberto, id]);
  // com o chat fechado, a cada 1 min enquanto houver chamado com atendente (para a bolinha de "nova resposta" acender)
  const comAtendente = lista.filter((c: any) => c.status === 'HUMANO').map((c: any) => c.id).slice(0, 3).join(',');
  useEffect(() => { if (aberto || !comAtendente) return; const i = setInterval(() => comAtendente.split(',').forEach((x) => api('atualizarChamado', { id: x }).catch(() => null)), 60000); return () => clearInterval(i); }, [aberto, comAtendente]);
  // a página do Suporte DATACON abre o chat pelo botão "Conversar agora"
  useEffect(() => { const f = () => setAberto(true); window.addEventListener('dc-abrir-chat', f); return () => window.removeEventListener('dc-abrir-chat', f); }, []);
  // ao abrir o painel, retoma o atendimento em andamento
  useEffect(() => { if (aberto && !id) { const a: any = lista.find((c: any) => c.status !== 'CONCLUIDO' && c.origemChat) || lista.find((c: any) => c.naoLidoUsuario); if (a) { setId(a.id); setTela('chat'); } } }, [aberto]);

  const fazer = async (fn: () => Promise<unknown>) => { if (ocupado) return; setOcupado(true); try { await fn(); } catch (e: any) { toast(e.message || 'Não foi possível', true); } finally { setOcupado(false); } };
  const iniciar = () => fazer(async () => { const r = await api<{ id: string }>('abrirChamado', { inicio: true }); setId(r.id); setTela('chat'); });
  const enviar = () => { const x = t.trim(); if (!x || !id) return; setT(''); fazer(() => api('mensagemChamado', { id, texto: x })); };
  const botao = (b: string) => {
    if (!id) return;
    if (b.startsWith('nota:')) return fazer(async () => { await api('avaliarChamado', { id, nota: Number(b.slice(5)) }); toast('Obrigado pela avaliação!'); });
    if (b === 'resolvido') return fazer(() => api('concluirChamado', { id }));
    return fazer(() => api('opcaoChamado', { id, opcao: b }));
  };

  if (!s.pode('suporte.cadastrar')) return null;
  const msgs: any[] = ch?.msgs || [], ultimo = msgs[msgs.length - 1];
  let d0 = '';
  return <>
    {aberto && <div className="dc-chat" role="dialog" aria-label="Atendimento DATACON">
      <div className="h">
        <b>Atendimento DATACON<small>{tela === 'lista' ? 'Meus atendimentos' : tela === 'chat' && ch ? `Protocolo ${ch.protocolo} · ${ST[ch.status]}` : 'Tire suas dúvidas a qualquer hora'}</small></b>
        <button title="Meus atendimentos" aria-label="Meus atendimentos" onClick={() => setTela('lista')}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg></button>
        <button title="Fechar" aria-label="Fechar" onClick={() => setAberto(false)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      </div>
      <div className="c" ref={corpo}>
        {tela === 'lista' ? <div className="lst">
          {lista.length ? lista.map((a: any) => <button key={a.id} onClick={() => { setId(a.id); setTela('chat'); }}><span style={{ flex: 1 }}><b>Protocolo {a.protocolo}</b><span>{dia(a.criadoEm)} · {a.assunto}</span></span><span className={'st ' + a.status}>{ST[a.status]}</span></button>)
            : <p className="vz">Você ainda não abriu nenhum atendimento.</p>}
          <button className="ini" onClick={iniciar} disabled={ocupado}>Iniciar novo chat</button>
        </div> : tela === 'inicio' || !ch ? <>
          <div className="m bot"><div className="bb">Olá, {(s.membro?.nome || '').split(' ')[0]}! Sou o assistente do DATACON. Resolvo na hora dúvidas sobre <b>vendas</b>, <b>caixa</b>, <b>estoque</b>, <b>acesso</b> e <b>Minhas Metas</b>. Se precisar, chamo um atendente.</div></div>
          <button className="ini" onClick={iniciar} disabled={ocupado}>Iniciar chat</button>
          {lista.length > 0 && <button className="ini sec" onClick={() => setTela('lista')}>Meus atendimentos</button>}
        </> : <>
          {msgs.map((m, i) => { const dd = dia(m.em), mostraDia = dd !== d0; d0 = dd; const lado = m.de === 'user' ? 'user' : m.de === 'atendente' || m.de === 'interno' ? 'atendente' : 'bot';
            return <div key={i}>{mostraDia && <div className="dia">{dd}</div>}
              <div className={'m ' + lado}><div className="bb">{lado === 'atendente' && <b className="quem">Atendente{m.por ? ` · ${m.por}` : ''}</b>}{negrito(m.t)}</div></div>
              <div className={'hr ' + lado}>{hora(m.em)}</div>
              {m === ultimo && m.botoes && ch.status === 'BOT' && !ocupado && <div className="ops">{m.botoes.map((b: any) => <button key={b.id} onClick={() => botao(b.id)}>{b.t}</button>)}</div>}</div>; })}
          {ocupado && <div className="m bot"><div className="bb dig"><i /><i /><i /></div></div>}
          {ch.status === 'CONCLUIDO' && <>
            <div className="dia">Atendimento concluído.</div>
            {ch.avaliacao ? <div className="dia">Sua avaliação: {'★'.repeat(ch.avaliacao.nota)}{'☆'.repeat(5 - ch.avaliacao.nota)} · obrigado!</div>
              : <><div className="m bot"><div className="bb"><b>Pesquisa de satisfação</b>{'\n'}Como você avalia este atendimento?</div></div>
                <div className="ops" style={{ justifyContent: 'center' }}>{[1, 2, 3, 4, 5].map((n) => <button key={n} title={`${n} de 5`} onClick={() => botao('nota:' + n)}>{'★'.repeat(n)}</button>)}</div></>}
            <button className="ini" onClick={iniciar} disabled={ocupado}>Iniciar novo chat</button>
          </>}
        </>}
      </div>
      <div className={'in' + (tela !== 'chat' || !ch || ch.status === 'CONCLUIDO' || ocupado ? ' off' : '')}>
        <textarea rows={1} placeholder="Escreva uma mensagem..." aria-label="Mensagem" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } }} />
        <button aria-label="Enviar" onClick={enviar}><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M3 20.5 21 12 3 3.5 3 10l12 2-12 2z" /></svg></button>
      </div>
      <div className="pw">Não escreva CPF nem telefone de clientes no chat.</div>
    </div>}
    <button className={'dc-chat-b' + (novo && !aberto ? ' novo' : '')} aria-label="Abrir o atendimento" title="Atendimento" onClick={() => setAberto(!aberto)}>
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" /><path d="M17 9h3a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-1v3l-4-3h-4a2 2 0 0 1-2-2v-1" /></svg><i />
    </button>
  </>;
}
