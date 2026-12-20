/**
 * Atendimento do DATACON: a "bolinha" de chat no canto da tela, igual à da NexumCell e do NEXUM RH.
 * O assistente responde primeiro (assuntos do menu e base de ajuda); o atendente humano entra só em último caso.
 * Protocolo no formato AAAA + número (ex.: 2026000123). Os chamados são os mesmos do SOLUTION.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, query, where, orderBy, limit } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { useToast } from '../ui';
import { lerArquivo, baixarArquivo, ChipArquivo, ACEITA } from '../anexos';
import { ArtigoVisor } from '../artigoVisor';
import { TOURS, iniciarTour } from '../tours';

export const visivelNaEmpresa = (c: any) => c.status !== 'CONCLUIDO' || (!c.avaliacao && Date.now() - Number(c.concluidoEm || c.atualizadoEm || 0) < 30 * 60e3);
const ST: Record<string, string> = { BOT: 'Com a VIVI', HUMANO: 'Com o atendente', CONCLUIDO: 'Concluído' };
const hora = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dia = (t: number) => new Date(t).toLocaleDateString('pt-BR');
const negrito = (t: string) => t.split(/\*\*(.+?)\*\*/g).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));

export default function ChatSuporte({ embutido = false }: { embutido?: boolean } = {}) {
  const s = useSessao(), toast = useToast();
  const [aberto0, setAberto] = useState(false), aberto = embutido || aberto0, [tela, setTela] = useState<'inicio' | 'lista' | 'chat'>('inicio'), [id, setId] = useState<string | null>(null);
  const [verArt, setVerArt] = useState<string | null>(null), [busca, setBusca] = useState(''), [ordem, setOrdem] = useState(''), [form, setForm] = useState<Record<string, string>>({});
  const [notaBaixa, setNotaBaixa] = useState(0), [motivoNota, setMotivoNota] = useState(''), [comentNota, setComentNota] = useState('');
  const [t, setT] = useState(''), [ocupado, setOcupado] = useState(false), [anexo, setAnexo] = useState<File | null>(null), arq = useRef<HTMLInputElement>(null);
  const q = useMemo(() => query(collection(db, 'suporteChamados'), where('tid', '==', s.tid), where('uid', '==', s.user!.uid), orderBy('atualizadoEm', 'desc'), limit(30)), [s.tid, s.user?.uid]);
  // chamado concluído não fica guardado no chat da empresa: o registro fica no SOLUTION e no Admin Master (só dá tempo de avaliar)
  // conta de teste do Admin Master: é a mesma pessoa em todos os perfis, então cada portal (admin, gerente, vendedor, caixa) vê só os chats daquele perfil
  const teste = (s.membro as any)?.origem === 'ADMIN_MASTER_TESTE', papelAtual = (s.membro as any)?.papel;
  const lista = (useLista(q, [q]).itens || []).filter(visivelNaEmpresa).filter((c: any) => !teste || !c.papel || c.papel === papelAtual);
  const ch = useDoc(id ? doc(db, 'suporteChamados', id) : null, [id]);
  const hor = useDoc(doc(db, 'statusSistema', 'horario'), []);
  const [, setTique] = useState(0); useEffect(() => { const i = setInterval(() => setTique((x) => x + 1), 20000); return () => clearInterval(i); }, []);
  const novo = lista.some((c: any) => c.naoLidoUsuario);
  const corpo = useRef<HTMLDivElement>(null);
  useEffect(() => { if (corpo.current) corpo.current.scrollTop = corpo.current.scrollHeight; }, [ch?.msgs?.length, ocupado, tela]);
  // respostas do atendente chegam ao vivo pelo Firestore; aqui só marca como lidas
  useEffect(() => { if (aberto && id && ch?.naoLidoUsuario) api('atualizarChamado', { id }).catch(() => null); }, [aberto, id, ch?.naoLidoUsuario]);
  // "Reportar o erro" nos avisos de erro: abre o chamado com a mensagem, a tela e um print da tela, direto para um atendente
  useEffect(() => {
    if (!s.pode('suporte.cadastrar')) return;
    (window as any).__dcReportar = async (msg: string) => {
      setAberto(true); setOcupado(true);
      try {
        let anexo: { nome: string; base64: string } | null = null;
        try { const h2c = (await import('html2canvas')).default; const cv = await h2c(document.body, { scale: Math.min(1, 1600 / innerWidth), logging: false, ignoreElements: (el) => el.classList?.contains('dc-chat') || el.classList?.contains('toasts') });
          anexo = { nome: `erro-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.jpg`, base64: cv.toDataURL('image/jpeg', .72).replace(/^data:[^,]*,/, '') }; } catch { anexo = null; }
        const tela = location.pathname.replace(/^.*\/app/, '/app');
        const r = await api<{ id: string }>('abrirChamado', { categoria: 'PROBLEMA', atendente: true, assunto: `Erro no sistema: ${msg}`.slice(0, 120), mensagem: `Apareceu este erro: "${msg}"\nTela: ${document.title} (${tela})\nHorário: ${new Date().toLocaleString('pt-BR')}\nNavegador: ${navigator.userAgent.slice(0, 140)}` });
        if (anexo && anexo.base64.length < 6.5e6) await api('mensagemChamado', { id: r.id, texto: 'Print da tela no momento do erro', anexo }).catch(() => null);
        setId(r.id); setTela('chat'); toast('Erro enviado ao SOLUTION. Um atendente responde por aqui.');
      } catch (e: any) { toast(e?.message || 'Não foi possível reportar', true); } finally { setOcupado(false); }
    };
    return () => { delete (window as any).__dcReportar; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.pode('suporte.cadastrar')]);
  // a página do SOLUTION abre o chat pelo botão "Conversar agora"
  useEffect(() => { const f = () => setAberto(true); window.addEventListener('dc-abrir-chat', f); return () => window.removeEventListener('dc-abrir-chat', f); }, []);
  // ao abrir o painel, retoma o atendimento em andamento
  useEffect(() => { if (aberto && !id) { const a: any = lista.find((c: any) => c.status !== 'CONCLUIDO' && c.origemChat) || lista.find((c: any) => c.naoLidoUsuario); if (a) { setId(a.id); setTela('chat'); } } }, [aberto]);

  const fazer = async (fn: () => Promise<unknown>) => { if (ocupado) return; setOcupado(true); try { await fn(); } catch (e: any) { toast(e.message || 'Não foi possível', true); } finally { setOcupado(false); } };
  const iniciar = () => fazer(async () => { const r = await api<{ id: string }>('abrirChamado', { inicio: true, referencia: ordem.trim() }); setOrdem(''); setId(r.id); setTela('chat'); });
  const enviar = () => { const x = t.trim(), f = anexo; if ((!x && !f) || !id) return; setT(''); setAnexo(null); fazer(async () => api('mensagemChamado', { id, texto: x, ...(f ? { anexo: await lerArquivo(f) } : {}) })); };
  const botao = (b: string) => {
    if (!id) return;
    if (b.startsWith('nota:')) { const n = Number(b.slice(5)); if (n <= 3) { setNotaBaixa(n); return; } return fazer(async () => { await api('avaliarChamado', { id, nota: n }); toast('Obrigado pela avaliação!'); }); }
    if (b === 'resolvido') return fazer(() => api('concluirChamado', { id }));
    return fazer(() => api('opcaoChamado', { id, opcao: b }));
  };

  if (!s.pode('suporte.cadastrar')) return null;
  const msgs: any[] = ch?.msgs || [], ultimo = msgs[msgs.length - 1];
  let d0 = '';
  return <>
    {aberto && <div className={'dc-chat' + (embutido ? ' embutido' : '')} role="dialog" aria-label="Atendimento DATACON">
      <div className="h">
        <b>Atendimento DATACON<small>{tela === 'lista' ? 'Meus atendimentos' : tela === 'chat' && ch ? `${ch.protocolo ? `Protocolo ${ch.protocolo}` : 'Atendimento'}${ch.ordemProtocolo ? ` · Ordem ${ch.ordemProtocolo}` : ''} · ${ST[ch.status]}` : 'VIVI, sua assistente virtual'}</small></b>
        <button title="Meus atendimentos" aria-label="Meus atendimentos" onClick={() => setTela('lista')}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg></button>
        {!embutido && <button className="sair" title="Sair do atendimento" aria-label="Sair do atendimento" onClick={() => setAberto(false)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>Sair</button>}
      </div>
      <div className="c" ref={corpo}>
        {tela === 'lista' ? <div className="lst">
          {lista.length > 3 && <input className="busca" style={{ margin: '0 0 8px', padding: '8px 10px', border: '1px solid #CBD5E1', borderRadius: 10, width: '100%', boxSizing: 'border-box' }} placeholder="Procurar protocolo ou assunto" value={busca} onChange={(e) => setBusca(e.target.value)} />}
          {lista.length ? lista.filter((a: any) => { const b = busca.replace(/\D/g, ''), k = busca.trim().toLowerCase(); return !k || (b.length >= 3 && String(a.protocolo || '').includes(b)) || String(a.assunto || '').toLowerCase().includes(k); }).map((a: any) => <button key={a.id} onClick={() => { setId(a.id); setTela('chat'); }}><span style={{ flex: 1 }}><b>{a.protocolo ? `Protocolo ${a.protocolo}` : 'Atendimento sem protocolo'}</b><span>{dia(a.criadoEm)} · {a.assunto}</span></span><span className={'st ' + a.status}>{ST[a.status]}</span></button>)
            : <p className="vz">Você ainda não abriu nenhum atendimento.</p>}
          <button className="ini" onClick={iniciar} disabled={ocupado}>Iniciar novo chat</button>
        </div> : tela === 'inicio' || !ch ? <>
          <div className="m bot"><div className="bb">Olá, {(s.membro?.nome || '').split(' ')[0]}! Sou a VIVI, assistente virtual do DATACON. Resolvo na hora dúvidas sobre <b>vendas</b>, <b>caixa</b>, <b>estoque</b>, <b>acesso</b> e <b>Minhas Metas</b>. Se precisar, chamo um atendente.{hor?.ativo && <><br /><br /><span style={{ fontSize: 12.5, opacity: .8 }}>Atendimento humano: {hor.resumo}.</span></>}</div></div>
          {hor?.pedirOrdem !== false && <label className="ord">Se for sobre uma venda, informe o número da ordem (opcional)<input value={ordem} onChange={(e) => setOrdem(e.target.value.toUpperCase())} placeholder="VEN-000123" maxLength={12} /></label>}
          <button className="ini" onClick={iniciar} disabled={ocupado}>Iniciar chat</button>
          {lista.length > 0 && <button className="ini sec" onClick={() => setTela('lista')}>Meus atendimentos</button>}
        </> : <>
          {msgs.map((m, i) => { const dd = dia(m.em), mostraDia = dd !== d0; d0 = dd; const lado = m.de === 'user' ? 'user' : m.de === 'atendente' || m.de === 'interno' ? 'atendente' : 'bot';
            return <div key={i}>{mostraDia && <div className="dia">{dd}</div>}
              <div className={'m ' + lado}><div className="bb">{lado === 'bot' && <b className="quem">VIVI</b>}{lado === 'atendente' && <b className="quem">{m.por || 'SOLUTION'}</b>}{!(m.arquivo && m.t === `Arquivo: ${m.arquivo.nome}`) && negrito(m.t)}{m.arquivo && <ChipArquivo a={m.arquivo} baixar={() => baixarArquivo({ id: ch.id, arquivo: m.arquivo.id })} />}{m.artigo && <button className="kb-link" onClick={() => setVerArt(m.artigo)}>Passo a passo com imagens</button>}{m.link?.url && /^https:\/\//.test(m.link.url) && <a className="kb-link" href={m.link.url} target="_blank" rel="noopener noreferrer">{m.link.texto || 'Abrir o link'}</a>}{m.tour && TOURS[m.tour] && <button className="kb-link" onClick={() => { setAberto(false); iniciarTour(m.tour); }}>Começar o tutorial: {TOURS[m.tour].titulo}</button>}
                {m.formulario && (m.formulario.respondido ? <div className="frm ok">{m.formulario.campos.map((f: any) => <div key={f.k}><span>{f.rot}</span><b>{m.formulario.valores?.[f.k] || '—'}</b></div>)}<small>✓ Enviado</small></div>
                  : <div className="frm">{m.formulario.campos.map((f: any) => <label key={f.k}><span>{f.rot}{f.obrig ? ' *' : ''}</span><input value={form[f.k] ?? f.v ?? ''} readOnly={!!f.fixo} placeholder={f.dica || ''} onChange={(e) => setForm({ ...form, [f.k]: e.target.value })} /></label>)}
                    <button disabled={ocupado || ch.status === 'CONCLUIDO'} onClick={() => fazer(async () => { await api('responderFormularioChamado', { id: ch.id, valores: Object.fromEntries(m.formulario.campos.map((f: any) => [f.k, form[f.k] ?? f.v ?? ''])) }); setForm({}); toast('Dados enviados'); })}>Enviar</button></div>)}</div></div>
              <div className={'hr ' + lado}>{hora(m.em)}</div>
              {m === ultimo && m.botoes && ch.status === 'BOT' && !ocupado && <div className="ops">{m.botoes.filter((b: any) => b.id !== 'atendente').map((b: any) => <button key={b.id} onClick={() => botao(b.id)}>{b.t}</button>)}</div>}</div>; })}
          {ocupado && <div className="m bot"><div className="bb dig"><i /><i /><i /></div></div>}
          {ch.status === 'CONCLUIDO' && <>
            <div className="dia">Atendimento concluído.</div>
            {hor?.pesquisaSatisfacao === false ? null : ch.avaliacao ? <div className="dia">Sua avaliação: {'★'.repeat(ch.avaliacao.nota)}{'☆'.repeat(5 - ch.avaliacao.nota)} · obrigado!</div>
              : <><div className="m bot"><div className="bb"><b>Pesquisa de satisfação</b>{'\n'}Como você avalia este atendimento?</div></div>
                {notaBaixa ? <div className="m bot"><div className="bb"><b>O que não foi bom?</b>{'\n'}Escolha o motivo para a gente melhorar ({'★'.repeat(notaBaixa)}).
                  <div className="ops" style={{ marginTop: 8 }}>{['Demorou para responder', 'Não resolveu o problema', 'Atendente não entendeu', 'Problema no sistema', 'Outro'].map((mt) => <button key={mt} className={motivoNota === mt ? 'on' : ''} onClick={() => setMotivoNota(mt)}>{mt}</button>)}</div>
                  <textarea className="inp" rows={2} style={{ marginTop: 8, width: '100%' }} placeholder="Conte em poucas palavras (opcional)" value={comentNota} onChange={(e) => setComentNota(e.target.value)} />
                  <div className="ops" style={{ marginTop: 6 }}><button disabled={!motivoNota || ocupado} onClick={() => fazer(async () => { await api('avaliarChamado', { id, nota: notaBaixa, motivo: motivoNota, comentario: comentNota }); setNotaBaixa(0); toast('Obrigado! A equipe vai analisar.'); })}>Enviar avaliação</button><button onClick={() => setNotaBaixa(0)}>Voltar</button></div></div></div>
                : <div className="ops" style={{ justifyContent: 'center' }}>{[1, 2, 3, 4, 5].map((n) => <button key={n} title={`${n} de 5`} onClick={() => botao('nota:' + n)}>{'★'.repeat(n)}</button>)}</div>}</>}
            <button className="ini" onClick={iniciar} disabled={ocupado}>Iniciar novo chat</button>
          </>}
        </>}
      </div>
      <div className={'in' + (tela !== 'chat' || !ch || ch.status === 'CONCLUIDO' || ocupado ? ' off' : '')}>
        <input ref={arq} type="file" hidden accept={ACEITA} onChange={(e) => { const f = e.target.files?.[0]; if (f && f.size > 5 * 1024 * 1024) toast('O arquivo precisa ter até 5 MB.', true); else if (f) setAnexo(f); e.target.value = ''; }} />
        <button className="clip" aria-label="Anexar arquivo" title="Anexar arquivo (até 5 MB)" onClick={() => arq.current?.click()}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5" /></svg></button>
        <textarea rows={1} placeholder={anexo ? `Arquivo: ${anexo.name} (escreva uma mensagem, se quiser)` : 'Escreva uma mensagem...'} aria-label="Mensagem" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } }} />
        <button aria-label="Enviar" onClick={enviar}><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M3 20.5 21 12 3 3.5 3 10l12 2-12 2z" /></svg></button>
      </div>
      {(() => { if (tela !== 'chat' || !ch || ch.status !== 'HUMANO') return null; const u = [...msgs].reverse().find((m: any) => !m.aviso), pz = Number(ch.prazoRespostaMin) || 0; if (!pz || u?.de !== 'atendente' || u.auto) return null;
        const r = Math.ceil((Number(u.em) + pz * 60000 - Date.now()) / 60000); return <div className="anx" style={{ color: '#9A3412', background: '#FFF7ED' }}>Responda {r > 120 ? `em até ${Math.round(r / 60)} h` : r > 0 ? `em até ${r} min` : 'agora'} para manter o atendimento aberto.</div>; })()}
      {anexo && <div className="anx">Anexo: {anexo.name} <button onClick={() => setAnexo(null)} aria-label="Tirar o arquivo">✕</button></div>}
      <div className="pw">Não escreva CPF nem telefone de clientes no chat.</div>
    </div>}
    {verArt && <ArtigoVisor id={verArt} aoFechar={() => setVerArt(null)} />}
    {!embutido && <button className={'dc-chat-b' + (novo && !aberto ? ' novo' : '')} aria-label="Abrir o atendimento" title="Atendimento" onClick={() => setAberto(!aberto)}>
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" /><path d="M17 9h3a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-1v3l-4-3h-4a2 2 0 0 1-2-2v-1" /></svg><i />
    </button>}
  </>;
}
