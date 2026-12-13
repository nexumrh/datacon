/**
 * PORTAL SOLUTION: o CRM da equipe de suporte da plataforma (VITE_PORTAL=suporte).
 * Fila de chamados de todas as empresas, conversa com arquivos e notas internas, ficha da pessoa (matrícula, CPF,
 * telefone, e-mail), ações (bloquear vendas, suspender loja, usuário ou empresa), chamados para a equipe técnica,
 * equipe e presença. Entrada só com a senha + Google Authenticator; no primeiro acesso troca a senha provisória.
 */
import { ModalBloqueio } from './controle';
import { PORTAL } from '../portal';
import { FaixaManutencao } from './admin2';
import { Kpi as KpiT, Abas, Vazio } from '../ui';
import { useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { collection, query, orderBy, limit, doc } from 'firebase/firestore';
import { updatePassword } from 'firebase/auth';
import { Clock, Inbox, UserRound, Layers, Bot, CheckCircle2, Wrench, Building2, Users, KeyRound, ShieldCheck, LogOut, Paperclip, Send, StickyNote, ArrowRightLeft, Check, Search, Ban, Store, UserX, Power, ShoppingCart, X, Phone, Mail, MessageSquareText, History, BarChart3, BookOpen, Wallet, Activity, Sparkles, Tag, GraduationCap, AlertTriangle, Zap, FilePlus2, FileText } from 'lucide-react';
import { db, api, auth } from '../fb';
import { pdfConversa, entregarPdf } from '../documentos';
import { TOURS } from '../tours';
import { RefreshCw, Cpu, CircleCheck, CircleAlert, CircleX, Wand2, Mail as MailI, Link2, ImagePlus, LockKeyhole, AtSign } from 'lucide-react';
import { Settings2, FileDown, AlarmClock, HeartPulse, Smartphone, Lightbulb, MousePointerClick, CalendarClock, Megaphone as MegaphoneI, ShieldAlert } from 'lucide-react';
import { UserPlus, Undo2 } from 'lucide-react';
import { UserCog as IcUserCog, Unlock as IcUnlock, MonitorSmartphone as IcSessoes, PackageSearch as IcVenda, Receipt as IcNota, Headset as IcSolution, Wallet as IcCaixa, History as IcLinha, Mail as IcMail, Sparkles as IcIA } from 'lucide-react';
import { PessoaTecnico, ReenvioTecnico, ResetSolutionTecnico, CaixaTecnico, VendaTecnico, FiscalTecnico, LinhaTempoTecnico, CopilotoTecnico } from './tecnicoMais';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { Modal, Campo, Aviso, BotaoAcao, fmtData, fmtTel, fmtCnpj, useToast, Marca, brl } from '../ui';
import Seguranca from '../paginas/Seguranca';
import { Delegacoes } from './paginas';
import { lerArquivo, baixarArquivo, ChipArquivo, ACEITA, tam } from '../anexos';
import { ArtigoVisor } from '../artigoVisor';
import { CabSol, Desempenho, BaseConhecimento, Mensalidades, StatusSistemaEditor, NovaCobranca, BaixarCobranca, waCobranca } from './gestao';
import { collection as col2, where } from 'firebase/firestore';
export { lerArquivo, baixarArquivo, ChipArquivo } from '../anexos';

// ------------------------------------------------------------------------------------------------ utilidades
export const protFmt = (p: string) => (/^\d{10}$/.test(p || '') ? `${p.slice(0, 4)}.${p.slice(4)}` : p || '');
const iniciais = (n: string) => String(n || '?').replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '?';
const CORES = ['#1D4ED8', '#7C3AED', '#0E7490', '#B45309', '#15803D', '#BE185D', '#4338CA', '#0F766E'];
const cor = (n: string) => CORES[[...String(n || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % CORES.length];
export const Av = ({ nome, t = 38 }: { nome: string; t?: number }) => <span className="cs-av" style={{ background: cor(nome), width: t, height: t, fontSize: t * .38 }}>{iniciais(nome)}</span>;
const hora = (ms: number) => { if (!ms) return ''; const d = new Date(ms), h = new Date(); return d.toDateString() === h.toDateString() ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }); };
const espera = (t: number) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`; };
const PAPEL: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor', CAIXA: 'Caixa', FINANCEIRO: 'Financeiro', SUPORTE_INT: 'Suporte interno' };
const CAT: Record<string, string> = { LOGIN: 'Login e acesso', CADASTRO: 'Cadastro', FUNCIONALIDADE: 'Dúvida sobre o sistema', PROBLEMA: 'Problema técnico', CANCELAMENTO: 'Cancelamento', OUTRO: 'Outro assunto' };
const ST: Record<string, [string, string]> = { BOT: ['Com o assistente', '#7C3AED'], HUMANO: ['Em atendimento', '#D97706'], CONCLUIDO: ['Concluído', '#15803D'] };

// ------------------------------------------------------------------------------------------------ entrada
export default function CentralSuporte() {
  const s = useSessao();
  if (!s.doisFatores) return <div className="cs-solo"><div className="card col" style={{ maxWidth: 640, width: '100%' }}><Marca sub="SOLUTION" />
    <Aviso tipo="alerta">O SOLUTION só abre com o Google Authenticator. Baixe o app <b>Google Authenticator</b> no celular, toque em <b>+</b>, leia o QR Code abaixo e digite o código de 6 números.</Aviso>
    <Seguranca obrigatorio /><button className="btn sec" onClick={() => s.sair()}>Sair</button></div></div>;
  return <PrimeiroAcesso><Mesa /></PrimeiroAcesso>;
}

function PrimeiroAcesso({ children }: { children: ReactNode }) {
  const s = useSessao(), toast = useToast(), eu = useDoc(doc(db, 'plataforma', 'equipe', 'usuarios', s.user!.uid), [s.user?.uid]);
  const [a, setA] = useState(''), [b, setB] = useState(''), [pronto, setPronto] = useState(false);
  if (eu === undefined) return <div className="cs-solo"><p className="mut">Carregando…</p></div>;
  if (!eu?.trocarSenha || pronto) return <>{children}</>;
  const forte = a.length >= 8 && /[A-Z]/.test(a) && /[a-z]/.test(a) && /\d/.test(a);
  return <div className="cs-solo"><div className="card col" style={{ maxWidth: 460, width: '100%' }}><Marca sub="SOLUTION" />
    <h2>Crie a sua senha</h2><p className="mut" style={{ margin: 0 }}>Olá, {String(eu.nome || '').split(' ')[0]}! A senha provisória que você recebeu vale só para este primeiro acesso.</p>
    <Campo rotulo="Senha nova" dica="Pelo menos 8 caracteres, com letra maiúscula, minúscula e número."><input className="inp" type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} /></Campo>
    <Campo rotulo="Repita a senha"><input className="inp" type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></Campo>
    <BotaoAcao desabilitado={!forte || a !== b} acao={async () => {
      try { await updatePassword(auth.currentUser!, a); } catch (e: any) { if (e?.code === 'auth/requires-recent-login') { toast('Por segurança, saia e entre de novo com a senha provisória.', true); return; } throw e; }
      await api('senhaTrocadaSuporte'); setPronto(true); toast('Senha criada. Bom trabalho!');
    }}>Salvar a senha</BotaoAcao>
    {a && b && a !== b && <span className="peq" style={{ color: 'var(--erro)' }}>As senhas não são iguais.</span>}
  </div></div>;
}

// ------------------------------------------------------------------------------------------------ mesa (CRM)
type Vista = 'entrada' | 'meus' | 'abertos' | 'bot' | 'fim' | 'retornos' | 'saude' | 'tecnico' | 'empresas' | 'equipe' | 'delegacoes' | 'conta' | 'desempenho' | 'base' | 'mensalidades' | 'status' | 'treino';
export type CfgSup = { slaPrimeiraMin: number; motivos: string[]; encerrarSemRespostaMin?: number; exigirTreinamento?: boolean };
const ultimaDoUsuario = (msgs: any[]) => { const u = [...(msgs || [])].reverse().find((m) => m.de === 'user' || m.de === 'atendente'); return u?.de === 'user' ? Number(u.em) || 0 : 0; };

/** A central do suporte dentro do painel do Admin Master (sem o menu lateral do portal do suporte). */
export function MesaEmbutida() { return <Mesa embutido />; }
function Mesa({ embutido = false }: { embutido?: boolean }) {
  const s = useSessao(), toast = useToast(), uid = s.user!.uid;
  const eu = useDoc(doc(db, 'plataforma', 'equipe', 'usuarios', uid), [uid]);
  const cons = useMemo(() => query(collection(db, 'suporteChamados'), orderBy('atualizadoEm', 'desc'), limit(400)), []);
  const consT = useMemo(() => query(collection(db, 'chamadosTecnicos'), orderBy('atualizadoEm', 'desc'), limit(200)), []);
  const todos: any[] = useLista(cons, [cons]).itens || [], tecs: any[] = useLista(consT, [consT]).itens || [];
  const [vista, setVista] = useState<Vista>('entrada'), [sel, setSel] = useState<string | null>(null), [q, setQ] = useState(''), [selT, setSelT] = useState<string | null>(null), [soIds, setSoIds] = useState<string[] | null>(null);
  const [presenca, setPresenca] = useState<string>('disponivel');
  useEffect(() => { if (eu?.presenca) setPresenca(eu.presenca); }, [eu?.presenca]);
  const [cfg, setCfg] = useState<CfgSup>({ slaPrimeiraMin: 15, motivos: [] }), [agoraMs, setAgoraMs] = useState(Date.now());
  useEffect(() => { api('lerConfigSuporte').then((c: any) => setCfg(c)).catch(() => null); }, []);
  // presença a cada minuto: o servidor aproveita para distribuir a fila e conferir os prazos
  const presRef = useRef('disponivel'); presRef.current = presenca;
  useEffect(() => { const f = () => { api('presencaSuporte', { status: presRef.current }).catch(() => null); setAgoraMs(Date.now()); }; f(); const i = setInterval(f, 60000); return () => clearInterval(i); }, []);
  const mudarPresenca = async (st: string) => { setPresenca(st); try { await api('presencaSuporte', { status: st }); } catch (e: any) { toast(e.message, true); } };
  const sair = async () => { await api('presencaSuporte', { status: 'offline' }).catch(() => null); s.sair(); };

  const filtros: Record<string, (c: any) => boolean> = {
    entrada: (c) => c.status === 'HUMANO' && !c.atendente?.uid, meus: (c) => c.status === 'HUMANO' && (c.atendente?.uid === uid || (c.ajudantesUids || []).includes(uid)),
    abertos: (c) => c.status === 'HUMANO', bot: (c) => c.status === 'BOT', fim: (c) => c.status === 'CONCLUIDO',
    retornos: (c) => !!c.retorno && (c.retorno.pendente || c.retorno.venceuEm) && (c.retorno.uid === uid || s.plat === 'OWNER'),
  };
  const n = (k: string) => todos.filter(filtros[k]).length, novosMeus = todos.filter((c) => filtros.meus(c) && c.naoLidoEquipe).length;
  const tecNovos = tecs.filter((t) => t.naoLidoSuporte && t.criadoPor?.uid === uid).length;
  const lista = vista in filtros ? todos.filter(soIds ? (c) => soIds.includes(c.id) : filtros[vista]).filter((c) => !q || `${c.protocolo} ${c.empresaNome} ${c.empresaCodigo || ''} ${c.empresaId || ''} ${c.nome} ${c.assunto} ${c.lojaNome || ''}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (vista === 'entrada' ? (PESO[b.prioridade] || 1) - (PESO[a.prioridade] || 1) || (a.encaminhadoEm || a.atualizadoEm) - (b.encaminhadoEm || b.atualizadoEm) : b.atualizadoEm - a.atualizadoEm)) : [];
  const fora = useDoc(sel && !todos.some((c) => c.id === sel) ? doc(db, 'suporteChamados', sel) : null, [sel, todos.some((c) => c.id === sel)]);
  const atual = todos.find((c) => c.id === sel) || (fora ? { ...fora, id: sel } : null);
  const [modalL, setModalL] = useState<'' | 'procurar' | 'abrir'>('');
  const abrirAchado = (id: string) => { setModalL(''); setSel(id); if (!(vista in filtros)) setVista('abertos'); };
  // som e título quando entra chamado novo na fila
  const ant = useRef(-1), qtdEntrada = n('entrada');
  useEffect(() => { document.title = `${qtdEntrada ? `(${qtdEntrada}) ` : ''}SOLUTION`; if (ant.current >= 0 && qtdEntrada > ant.current && presenca === 'disponivel') { try { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.value = .05; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + .18); } catch { /* sem som */ } } ant.current = qtdEntrada; }, [qtdEntrada]);

  const Item = ({ k, ic, t, num, alerta }: { k: Vista; ic: ReactNode; t: string; num?: number; alerta?: boolean }) =>
    <button className={'cs-nav-i' + (vista === k ? ' on' : '')} onClick={() => { setVista(k); setSel(null); setSelT(null); setSoIds(null); }}>{ic}<span>{t}</span>{!!num && <em className={alerta ? 'r' : ''}>{num}</em>}</button>;
  const mat = eu?.matricula || (s.plat === 'OWNER' ? 'ADM' : '');
  return <div className={'cs' + (embutido ? ' embutido' : '')}>
    {!embutido && <nav className="cs-nav">
      <div className="cs-marca"><span className="cs-logo">D</span><div><b>DATACON</b><small>Suporte · Central de atendimento</small></div></div>
      <Item k="entrada" ic={<Inbox size={18} />} t="Caixa de entrada" num={n('entrada')} alerta={n('entrada') > 0} />
      <Item k="meus" ic={<UserRound size={18} />} t="Meus atendimentos" num={novosMeus || n('meus')} alerta={novosMeus > 0} />
      <Item k="abertos" ic={<Layers size={18} />} t="Todos em atendimento" num={n('abertos')} />
      <Item k="bot" ic={<Bot size={18} />} t="Com o assistente" num={n('bot')} />
      <Item k="fim" ic={<CheckCircle2 size={18} />} t="Concluídos" />
      <Item k="retornos" ic={<AlarmClock size={18} />} t="Retornos agendados" num={todos.filter((c) => filtros.retornos(c) && !c.retorno.pendente).length || todos.filter(filtros.retornos).length} alerta={todos.some((c) => filtros.retornos(c) && !c.retorno.pendente)} />
      <button className="cs-nav-i" onClick={() => setModalL('procurar')}><Search size={18} /><span>Procurar protocolo</span></button>
      <h6>Ferramentas</h6>
      <Item k="tecnico" ic={<Wrench size={18} />} t="Equipe técnica" num={tecNovos} alerta={tecNovos > 0} />
      <Item k="base" ic={<BookOpen size={18} />} t="Base de conhecimento" />
      <Item k="mensalidades" ic={<Wallet size={18} />} t="Mensalidades" />
      <Item k="status" ic={<Activity size={18} />} t="Status do sistema" />
      <Item k="empresas" ic={<Building2 size={18} />} t="Empresas e bloqueios" />
      <Item k="saude" ic={<HeartPulse size={18} />} t="Saúde das empresas" />
      <Item k="equipe" ic={<Users size={18} />} t="Equipe SOLUTION" />
      <Item k="conta" ic={<ShieldCheck size={18} />} t="Minha conta" />
      <div className="cs-eu"><Av nome={eu?.nome || s.user?.email || ''} t={34} /><div style={{ minWidth: 0, flex: 1 }}><b>{eu?.nome || '…'}</b><small>{mat ? `Matrícula ${mat}` : s.user?.email}</small>
        <select className={'cs-pres ' + presenca} value={presenca} onChange={(e) => mudarPresenca(e.target.value)}><option value="disponivel">● Disponível</option><option value="pausa">● Em pausa</option><option value="offline">● Offline</option></select></div>
        <button className="cs-sair" title="Sair" onClick={sair}><LogOut size={17} /></button></div>
    </nav>}
    {vista in filtros ? <>
      <section className="cs-lista">
        {!embutido && <FaixaManutencao />}{!embutido && <IncidentesFaixa verChamados={(ids) => { setVista('abertos'); setSoIds(ids); setSel(null); }} irStatus={() => setVista('status')} motivos={cfg.motivos} />}
        {soIds && <div className="cs-aviso" style={{ margin: '8px 12px 0' }}>Mostrando só os chamados do problema geral. <button className="btn sec sm" onClick={() => setSoIds(null)}>Ver todos</button></div>}
        {embutido && <div className="cs-abas-emb">{([['entrada', 'Fila', n('entrada')], ['meus', 'Meus', n('meus')], ['abertos', 'Em atendimento', n('abertos')], ['bot', 'Assistente', n('bot')], ['fim', 'Concluídos', 0]] as [Vista, string, number][]).map(([k, t, x]) => <button key={k} className={vista === k ? 'on' : ''} onClick={() => { setVista(k); setSel(null); setSoIds(null); }}>{t}{x ? <em>{x}</em> : null}</button>)}</div>}
        <header><h2>{{ entrada: 'Caixa de entrada', meus: 'Meus atendimentos', abertos: 'Todos em atendimento', bot: 'Com o assistente', fim: 'Concluídos', retornos: 'Retornos agendados' }[vista as 'entrada']}</h2>
          <span className="peq mut">{vista === 'entrada' ? 'Aguardando um atendente, do mais antigo para o mais novo' : `${lista.length} chamado(s)`}</span>
          <label className="cs-busca"><Search size={16} /><input placeholder="Filtrar: protocolo, empresa, código ou nome" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <div className="linha" style={{ gap: 6, margin: '8px 0 0' }}><button className="btn sec sm" style={{ flex: 1 }} onClick={() => setModalL('procurar')}><Search size={14} />Procurar chamado</button><button className="btn sm" style={{ flex: 1 }} onClick={() => setModalL('abrir')}><FilePlus2 size={14} />Abrir chamado</button></div>
          <div className="cs-kpis"><div><b>{n('entrada')}</b><span>Na fila</span></div><div><b>{n('meus')}</b><span>Meus</span></div><div><b>{todos.filter((c) => c.status === 'CONCLUIDO' && (c.concluidoEm || 0) >= new Date().setHours(0, 0, 0, 0)).length}</b><span>Concluídos hoje</span></div></div>
        </header>
        <div className="cs-itens">{!lista.length ? <div className="vazio">{vista === 'entrada' ? 'Ninguém esperando atendimento agora.' : 'Nenhum chamado.'}</div> : lista.map((c) => {
          const u = (c.msgs || []).slice(-1)[0];
          return <button key={c.id} className={'cs-it' + (sel === c.id ? ' on' : '') + (c.naoLidoEquipe ? ' novo' : '') + (c.status === 'HUMANO' && ultimaDoUsuario(c.msgs) && agoraMs - ultimaDoUsuario(c.msgs) > cfg.slaPrimeiraMin * 60000 ? ' sla' : '')} onClick={() => setSel(c.id)}>
            <Av nome={c.nome} t={40} />
            <div className="cs-it-c"><div className="linha entre" style={{ flexWrap: 'nowrap' }}><b>{c.nome}</b><small>{hora(c.atualizadoEm)}</small></div>
              <span className="cs-it-s">{PAPEL[c.papel] || c.papel} · {c.empresaNome}{c.lojaNome ? ` · ${c.lojaNome}` : ''}</span>
              <span className="cs-it-m">{u ? `${u.de === 'atendente' ? 'Suporte: ' : ''}${u.t}` : c.assunto}</span>
              <span className="linha" style={{ gap: 5, marginTop: 4 }}>{c.risco && <i className="cs-tag r" title={(c.risco.motivos || []).join(' · ')}>Cliente em risco</i>}{c.retorno && (c.retorno.pendente ? <i className="cs-tag" title={c.retorno.nota || ''}>Retorno {fmtData(c.retorno.em).slice(0, 16)}</i> : c.retorno.venceuEm ? <i className="cs-tag r">Retornar agora</i> : null)}{c.protocolo ? <i className="cs-tag">{protFmt(c.protocolo)}</i> : <i className="cs-tag" style={{ color: '#64748B' }}>sem protocolo</i>}{c.prioridade && c.prioridade !== 'NORMAL' && <i className="cs-tag" style={{ color: PRIO[c.prioridade]?.[1], fontWeight: 700 }}>{PRIO[c.prioridade]?.[0]}</i>}{c.ordemProtocolo && <i className="cs-tag">{c.ordemProtocolo}</i>}{c.abertoPeloSuporte && <i className="cs-tag">Aberto pelo suporte</i>}{c.categoria && <i className="cs-tag">{CAT[c.categoria] || c.categoria}</i>}
                {c.status === 'HUMANO' && (() => { const u0 = ultimaDoUsuario(c.msgs); if (!u0) return null; const pct = (agoraMs - u0) / (cfg.slaPrimeiraMin * 60000); return <i className={'cs-tag ' + (pct >= 1 ? 'r' : pct >= .7 ? 'w' : '')} title={`Prazo da resposta: ${cfg.slaPrimeiraMin} min`}>{pct >= 1 ? 'Prazo estourado · ' : ''}esperando {espera(u0)}</i>; })()}
                {(c.etiquetas || []).map((e: string) => <i key={e} className="cs-tag e">{e}</i>)}
                {c.atendente?.uid && c.status !== 'CONCLUIDO' && <i className="cs-tag a">{c.atendente.uid === uid ? 'Comigo' : (c.ajudantesUids || []).includes(uid) ? 'Ajudando' : c.atendente.nome.split(' ')[0]}</i>}
                {c.categoria === 'CANCELAMENTO' && <i className="cs-tag r">Cancelamento</i>}{c.tecnicoNumero && <i className="cs-tag">{c.tecnicoNumero}</i>}
                {c.avaliacao && <i className="cs-tag" style={{ color: '#B45309' }}>{'★'.repeat(c.avaliacao.nota)}</i>}</span></div>
            {c.naoLidoEquipe && <span className="cs-bol" />}</button>;
        })}</div>
      </section>
      {atual ? <Conversa c={atual} uid={uid} plat={s.plat!} cfg={cfg} eu={eu} /> : <div className="cs-vazio"><MessageSquareText size={46} /><b>Selecione um atendimento</b><span className="mut">Quando você assume um chamado, a sua saudação com o seu nome vai automaticamente para a pessoa.</span></div>}
    </> : <section className="cs-pagina">
      {vista === 'tecnico' && <ChamadosTecnicos itens={tecs} sel={selT} setSel={setSelT} />}
      {vista === 'empresas' && <EmpresasSuporte />}{vista === 'saude' && <SaudeEmpresas />}
      {vista === 'equipe' && <EquipeSuporte />}
      {vista === 'conta' && <Seguranca />}
      {vista === 'base' && <BaseConhecimento />}{vista === 'mensalidades' && <Mensalidades />}{vista === 'status' && <StatusSistemaEditor />}
    </section>}
    {modalL === 'procurar' && <ProcurarChamado aoFechar={() => setModalL('')} abrir={abrirAchado} abrirTec={(id) => { setModalL(''); setVista('tecnico'); setSelT(id); }} />}
    {modalL === 'abrir' && <AbrirChamado aoFechar={() => setModalL('')} abrir={abrirAchado} />}
  </div>;
}

// ------------------------------------------------------------------------------------------------ procurar e abrir chamado
const PESO: Record<string, number> = { BAIXA: 0, NORMAL: 1, ALTA: 2, URGENTE: 3 };
function ProcurarChamado({ aoFechar, abrir, abrirTec }: { aoFechar: () => void; abrir: (id: string) => void; abrirTec: (id: string) => void }) {
  const toast = useToast(), [q, setQ] = useState(''), [r, setR] = useState<any>(null), [oc, setOc] = useState(false), [st, setSt] = useState(''), [conv, setConv] = useState<string | null>(null);
  const buscar = async () => { if (q.trim().length < 2) return; setOc(true); try { setR(await api('procurarChamados', { q })); } catch (e: any) { toast(e.message, true); } finally { setOc(false); } };
  const l = (r?.itens || []).filter((c: any) => !st || c.status === st);
  if (conv) return <ConversaCompleta id={conv} aoVoltar={() => setConv(null)} abrir={() => abrir(conv)} />;
  return <Modal xl titulo="Procurar chamado" sub="Protocolo, ordem, chamado técnico, código da empresa, nome ou assunto" icone={<Search />} aoFechar={aoFechar}><div className="col">
    <div className="linha"><input className="inp" style={{ flex: 1 }} autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && buscar()} placeholder="Protocolo (2026.000123), ordem (VEN-000123), TEC-00001, código da empresa, nome ou assunto" />
      <select className="inp" style={{ width: 170 }} value={st} onChange={(e) => setSt(e.target.value)}><option value="">Todas as situações</option><option value="HUMANO">Em atendimento</option><option value="BOT">Com o assistente</option><option value="CONCLUIDO">Concluídos</option></select>
      <button className="btn" disabled={oc} onClick={buscar}><Search size={15} />{oc ? 'Buscando…' : 'Buscar'}</button></div>
    <span className="peq mut">Procura em todos os chamados (também os antigos e concluídos). Nome e assunto procuram nos 800 mais recentes.</span>
    {r && !l.length && !(r.tecnicos || []).length && <div className="vazio card">Nenhum chamado encontrado.</div>}
    {(r?.tecnicos || []).map((t: any) => <div key={t.id} className="cs-pronta"><div className="linha entre"><b>{t.numero} · {t.assunto}</b><button className="btn sm" onClick={() => abrirTec(t.id)}>Abrir</button></div><small className="mut">Chamado técnico{t.protocolo ? ` · atendimento ${protFmt(t.protocolo)}` : ''} · {STT[t.status]?.[0] || t.status}</small></div>)}
    {l.length > 0 && <div className="rolagem"><table className="tab"><thead><tr><th>Protocolo</th><th>Pessoa</th><th>Empresa</th><th>Assunto</th><th>Ordem</th><th>Situação</th><th>Atualizado</th><th /></tr></thead><tbody>
      {l.map((c: any) => <tr key={c.id}><td className="mono">{protFmt(c.protocolo)}</td><td><b>{c.nome}</b><div className="peq mut">{PAPEL[c.papel] || c.papel}</div></td><td>{c.empresaNome}<div className="peq mut">cód. {c.empresaCodigo}</div></td>
        <td className="peq">{c.assunto}{c.prioridade !== 'NORMAL' && <> · <b style={{ color: PRIO[c.prioridade]?.[1] }}>{PRIO[c.prioridade]?.[0]}</b></>}</td><td className="mono peq">{c.ordemProtocolo || '—'}</td>
        <td><span className="cs-st" style={{ color: ST[c.status]?.[1], background: (ST[c.status]?.[1] || '#64748B') + '18' }}>{ST[c.status]?.[0] || c.status}</span>{c.atendente && <div className="peq mut">{c.atendente}</div>}</td>
        <td className="peq">{fmtData(c.atualizadoEm).slice(0, 16)}</td><td><div className="linha" style={{ gap: 6, flexWrap: 'nowrap' }}><button className="btn sec sm" onClick={() => setConv(c.id)}><FileText size={14} />Conversa</button><button className="btn sm" onClick={() => abrir(c.id)}>Abrir</button></div></td></tr>)}
    </tbody></table></div>}
  </div></Modal>;
}

/** Copiloto: sugere respostas prontas e artigos pelo que a pessoa escreveu e mostra ações para o que foi citado (ordem, IMEI). */
function Copiloto({ c, eu, aoUsar, aoOrdem, aoImei }: { c: any; eu: any; aoUsar: (t: string) => void; aoOrdem: (p: string) => void; aoImei: (i: string) => void }) {
  const prontas = useProntas(), [fechado, setFechado] = useState(false);
  const kbq = useMemo(() => query(collection(db, 'baseConhecimento'), where('ativo', '==', true), limit(200)), []);
  const kb: any[] = useLista(kbq, [kbq]).itens || [];
  const doUser = (c.msgs || []).filter((m: any) => m.de === 'user').slice(-4).map((m: any) => m.t).join(' ');
  const nrm = (x: string) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const palavras = [...new Set(nrm(`${doUser} ${c.assunto || ''}`).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !['para', 'como', 'esta', 'esse', 'essa', 'mais', 'quero', 'preciso', 'sistema', 'datacon', 'favor', 'obrigado', 'bom', 'tarde', 'noite'].includes(w)))];
  const pontua = (txt: string) => palavras.reduce((a, w) => a + (nrm(txt).includes(w) ? (w.length > 6 ? 2 : 1) : 0), 0);
  const sugP = prontas.filter((r) => r.ativo !== false).map((r) => ({ r, n: pontua(`${r.titulo} ${r.atalho} ${r.texto} ${(r.etiquetas || []).join(' ')}`) * 2 + (r.usos || 0) / 100 })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 3);
  const sugA = kb.map((a) => ({ a, n: pontua(`${a.titulo} ${(a.palavras || []).join(' ')}`) })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 2);
  const ordens = [...new Set((doUser.toUpperCase().match(/\bVEN[\s-]?\d{1,6}\b/g) || []).map((x: string) => `VEN-${x.replace(/\D/g, '').padStart(6, '0')}`))].slice(0, 3) as string[];
  const imeis = [...new Set(doUser.match(/\b\d{15}\b/g) || [])].slice(0, 2) as string[];
  if (fechado || (!sugP.length && !sugA.length && !ordens.length && !imeis.length)) return null;
  return <div className="cs-copiloto"><span className="cs-cop-t"><Lightbulb size={14} />Copiloto</span>
    {ordens.map((o) => <button key={o} className="cs-cop-a" onClick={() => aoOrdem(o)}><FileText size={13} />Ver ordem {o}</button>)}
    {imeis.map((i) => <button key={i} className="cs-cop-a" onClick={() => aoImei(i)}><Smartphone size={13} />Consultar IMEI …{i.slice(-4)}</button>)}
    {sugP.map(({ r }) => <button key={r.id} title={r.texto} onClick={() => { aoUsar(vars(r.texto, c, eu)); api('usoRespostaPronta', { id: r.id }).catch(() => null); }}><MessageSquareText size={13} />{r.titulo}</button>)}
    {sugA.map(({ a }) => <button key={a.id} title={a.resumo || a.texto} onClick={() => aoUsar(`Preparei um passo a passo para você, {nome}: ${a.titulo}.\n${String(a.texto || '').slice(0, 700)}`.replace('{nome}', String(c.nome || '').split(' ')[0]))}><BookOpen size={13} />{a.titulo}</button>)}
    <button className="cs-cop-x" title="Esconder" onClick={() => setFechado(true)}><X size={13} /></button></div>;
}

/** Consulta de IMEI citado no chat. */
function ImeiPainel({ c, imei, aoFechar }: { c: any; imei: string; aoFechar: () => void }) {
  const [r, setR] = useState<any>(null), [erro, setErro] = useState('');
  useEffect(() => { api('consultarImeiSuporte', { id: c.id, imei }).then(setR).catch((e: any) => setErro(e.message)); }, [imei]);
  return <Modal titulo={`IMEI ${imei}`} sub={`${c.empresaNome} · consulta registrada na auditoria`} icone={<Smartphone />} aoFechar={aoFechar}>
    {erro ? <Aviso tipo="erro">{erro}</Aviso> : !r ? <p className="mut">Consultando…</p> : !r.achou ? <Aviso tipo="alerta">Este IMEI não está cadastrado na {c.empresaNome}.</Aviso> : <div className="col" style={{ gap: 4 }}>
      <Kv k="Aparelho" v={r.descricao || '—'} /><Kv k="Código" v={r.codigo} /><Kv k="Situação" v={r.status} /><Kv k="Loja" v={r.loja || '—'} />{r.preco != null && <Kv k="Preço" v={brl(r.preco)} />}
      {r.entradaEm && <Kv k="Entrada" v={fmtData(r.entradaEm).slice(0, 16)} />}{r.venda?.protocolo && <Kv k="Venda" v={r.venda.protocolo} />}{r.garantiaAte && <Kv k="Garantia até" v={new Date(r.garantiaAte).toLocaleDateString('pt-BR')} />}</div>}
  </Modal>;
}

/** Agendar retorno: na hora marcada o chamado volta para o topo de quem agendou. */
function AgendarRetorno({ c, aoFechar }: { c: any; aoFechar: () => void }) {
  const toast = useToast(), loc = (ms: number) => { const d = new Date(ms - new Date().getTimezoneOffset() * 60e3); return d.toISOString().slice(0, 16); };
  const [em, setEm] = useState(loc(c.retorno?.pendente ? c.retorno.em : Date.now() + 3600e3)), [nota, setNota] = useState(c.retorno?.nota || '');
  const atalho = (h: number, amanha = false) => { const d = new Date(); if (amanha) { d.setDate(d.getDate() + 1); d.setHours(h, 0, 0, 0); } else d.setTime(Date.now() + h * 3600e3); setEm(loc(d.getTime())); };
  return <Modal titulo="Agendar retorno" sub="Na hora marcada o chamado volta para o topo da sua fila, com o lembrete" icone={<AlarmClock />} aoFechar={aoFechar}
    rodape={<>{c.retorno?.pendente && <BotaoAcao classe="btn sec" acao={async () => { await api('agendarRetorno', { id: c.id, cancelar: true }); toast('Retorno cancelado'); aoFechar(); }}>Cancelar retorno</BotaoAcao>}<BotaoAcao acao={async () => { await api('agendarRetorno', { id: c.id, em: new Date(em).getTime(), nota }); toast('Retorno agendado'); aoFechar(); }}>Agendar</BotaoAcao></>}>
    <div className="col"><div className="linha" style={{ gap: 6 }}>{[['Em 1 hora', () => atalho(1)], ['Em 3 horas', () => atalho(3)], ['Amanhã 9h', () => atalho(9, true)], ['Amanhã 14h', () => atalho(14, true)]].map(([t, f]) => <button key={t as string} className="btn sec sm" onClick={f as any}>{t as string}</button>)}</div>
      <Campo rotulo="Data e hora"><input className="inp" type="datetime-local" value={em} onChange={(e) => setEm(e.target.value)} /></Campo>
      <Campo rotulo="Lembrete (opcional)"><input className="inp" value={nota} maxLength={300} placeholder="Ex.: confirmar se a nota fiscal saiu" onChange={(e) => setNota(e.target.value)} /></Campo></div></Modal>;
}

/** Envia um tutorial guiado: no sistema da pessoa aparece o botão "Começar o tutorial" com setas na tela. */
function EnviarTutorial({ c, aoFechar }: { c: any; aoFechar: () => void }) {
  const toast = useToast(), [k, setK] = useState('');
  return <Modal larga titulo="Tutorial guiado" sub={`Mostra a ${String(c.nome || '').split(' ')[0]}, na tela dele(a), onde tocar passo a passo`} icone={<MousePointerClick />} aoFechar={aoFechar}
    rodape={<BotaoAcao desabilitado={!k} acao={async () => { await api('enviarTutorial', { id: c.id, tour: k, titulo: TOURS[k].titulo }); toast('Tutorial enviado'); aoFechar(); }}>Enviar no chat</BotaoAcao>}>
    <div className="grade g2">{Object.entries(TOURS).map(([id, t]) => <button key={id} className={'cs-tour' + (k === id ? ' on' : '')} onClick={() => setK(id)}><MousePointerClick size={18} /><span><b>{t.titulo}</b><small>{t.passos.length} passo(s) · {t.para}</small></span></button>)}</div>
    <p className="peq mut" style={{ marginTop: 10 }}>Funciona nos portais do administrador, gerente e vendedor. No DATACON CAIXA a pessoa vê só a mensagem.</p></Modal>;
}

/** Conversa completa do atendimento: leitura, PDF com a marca DATACON (senha = matrícula de quem abriu) e envio por e-mail. */
function ConversaCompleta({ id, aoVoltar, abrir }: { id: string; aoVoltar: () => void; abrir: () => void }) {
  const toast = useToast(), [c, setC] = useState<any>(null), [erro, setErro] = useState(''), [email, setEmail] = useState(''), [comSenha, setComSenha] = useState(true);
  useEffect(() => { api('conversaChamado', { id }).then((x: any) => { setC(x); setEmail(x.email || ''); }).catch((e: any) => setErro(e.message)); }, [id]);
  const senha = comSenha && c?.matricula ? c.matricula : undefined;
  const gerar = () => pdfConversa(c, senha);
  const nome = c ? `atendimento-${String(c.protocolo || id)}` : 'atendimento';
  return <Modal xl titulo={c ? `Atendimento ${protFmt(c.protocolo)}` : 'Conversa do atendimento'} sub={c ? `${c.nome} · ${c.papel} · ${c.empresa}${c.loja ? ` · ${c.loja}` : ''}` : 'Carregando…'} icone={<FileText />} aoFechar={aoVoltar}
    rodape={c && <div className="linha entre" style={{ width: '100%' }}><button className="btn sec" onClick={aoVoltar}>Voltar à busca</button><div className="linha"><button className="btn sec" onClick={abrir}>Abrir o chamado</button><button className="btn sec" onClick={() => entregarPdf(gerar(), nome, 'baixar')}><FileDown size={15} />Baixar PDF</button></div></div>}>
    {erro ? <Aviso tipo="erro">{erro}</Aviso> : !c ? <p className="mut">Carregando a conversa…</p> : <div className="conv-grade">
      <div className="conv-msgs">{c.msgs.map((m: any, k: number) => <div key={k} className={'conv-m ' + m.de}><div className="conv-q"><b>{m.de === 'user' ? c.nome : m.de === 'bot' ? 'Assistente DATACON' : `Suporte DATACON${m.por ? ` · ${m.por}` : ''}`}</b><small>{fmtData(m.em).slice(0, 16)}</small></div><div style={{ whiteSpace: 'pre-wrap' }}>{m.t}</div>{m.arquivo && <small className="mut">Anexo: {m.arquivo}</small>}</div>)}</div>
      <div className="col conv-lado">
        <div className="card col" style={{ gap: 6 }}><b className="peq">Resumo</b><Kv k="Assunto" v={c.assunto} /><Kv k="Aberto em" v={fmtData(c.criadoEm).slice(0, 16)} /><Kv k="Situação" v={ST[c.status]?.[0] || c.status} />{c.atendente && <Kv k="Atendente" v={c.atendente} />}{c.ordem && <Kv k="Ordem" v={c.ordem} />}<Kv k="Mensagens" v={String(c.msgs.length)} /></div>
        <div className="card col" style={{ gap: 8 }}><b className="linha" style={{ gap: 6 }}><Mail size={16} />Enviar por e-mail</b>
          <span className="peq mut">O PDF vai com a marca DATACON. Com senha, o arquivo só abre com a matrícula de {c.nome.split(' ')[0]}{c.matricula ? ` (${c.matricula})` : ''}.</span>
          <input className="inp" type="email" placeholder="e-mail de quem vai receber" value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="linha peq"><input type="checkbox" checked={comSenha} disabled={!c.matricula} onChange={(e) => setComSenha(e.target.checked)} /> Proteger com a matrícula como senha</label>
          {!c.matricula && <Aviso tipo="alerta">Esta pessoa não tem matrícula: o PDF irá sem senha.</Aviso>}
          <BotaoAcao desabilitado={!/^\S+@\S+\.\S+$/.test(email)} acao={async () => { const b64 = gerar().output('datauristring').split(',')[1]; await api('enviarConversaEmail', { id, email, pdf: b64 }); toast(`PDF enviado para ${email}`); }}><Send size={15} />Enviar PDF</BotaoAcao></div>
      </div></div>}
  </Modal>;
}

function AbrirChamado({ aoFechar, abrir }: { aoFechar: () => void; abrir: (id: string) => void }) {
  const toast = useToast(), [cod, setCod] = useState(''), [emp, setEmp] = useState<any>(null), [pes, setPes] = useState<any[] | null>(null), [qp, setQp] = useState(''), [ordem, setOrdem] = useState<any>(null);
  const [f, setF] = useState({ uid: '', ordem: '', assunto: '', texto: '', prioridade: 'NORMAL', enviarEmail: true }), [feito, setFeito] = useState<any>(null);
  const buscarEmp = async () => { setEmp(null); setPes(null); setOrdem(null); const r: any = await api('buscarEmpresaSuporte', { q: cod }); const e = r.itens?.[0]; if (!e) { toast('Empresa não encontrada', true); return; } setEmp(e); const m: any = await api('membrosEmpresaSuporte', { tid: e.tid }); setPes(m.itens.filter((u: any) => !u.removido)); };
  const buscarOrdem = async () => { const r: any = await api('ordemSuporte', { codigo: emp.codigo, protocolo: f.ordem }); setOrdem(r.ordem); setF((x) => ({ ...x, ordem: r.ordem.protocolo, uid: x.uid || r.ordem.vendedorUid || '', assunto: x.assunto || `Ordem ${r.ordem.protocolo}` })); };
  const sel = (pes || []).find((u) => u.uid === f.uid), lista = (pes || []).filter((u) => !qp || `${u.nome} ${u.cpf} ${u.matricula} ${u.papelNome}`.toLowerCase().includes(qp.toLowerCase()));
  if (feito) return <Modal titulo="Chamado aberto" aoFechar={aoFechar} rodape={<><button className="btn sec" onClick={aoFechar}>Fechar</button><button className="btn" onClick={() => abrir(feito.id)}>Abrir o atendimento</button></>}><div className="col">
    <Aviso tipo="ok">Protocolo <b>{protFmt(feito.protocolo)}</b> aberto para {sel?.nome}. A pessoa recebeu o aviso no sistema e a conversa já aparece no chat dela.</Aviso>
    {feito.emailEnviado ? <span className="peq">E-mail com o protocolo enviado para <b>{feito.email}</b>.</span> : feito.emailErro && <Aviso tipo="alerta">{feito.emailErro}</Aviso>}
    <span className="peq mut">O atendimento espera a primeira resposta da pessoa por até 48 horas antes de encerrar sozinho.</span></div></Modal>;
  return <Modal larga titulo="Abrir chamado para uma pessoa" aoFechar={aoFechar} rodape={<BotaoAcao desabilitado={!emp || !f.uid || f.assunto.trim().length < 3 || f.texto.trim().length < 3} acao={async () => { const r: any = await api('abrirChamadoSuporte', { ...f, tid: emp.tid }); setFeito(r); toast(`Protocolo ${protFmt(r.protocolo)} aberto`); }}><Send size={15} />Abrir e enviar o protocolo</BotaoAcao>}>
    <div className="col">
      <Aviso>Use para retornar um contato, avisar sobre uma ordem ou um problema. O sistema gera o protocolo e envia para a pessoa (aviso no sistema e e-mail).</Aviso>
      <div className="linha"><input className="inp" style={{ maxWidth: 260 }} placeholder="Código da empresa (ex.: 1001), CNPJ ou nome" value={cod} onChange={(e) => setCod(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && buscarEmp()} /><BotaoAcao classe="btn sec" desabilitado={cod.trim().length < 2} acao={buscarEmp}><Search size={15} />Buscar empresa</BotaoAcao>{emp && <b>{emp.nome} · cód. {emp.codigo}</b>}</div>
      {emp && <>
        <Campo rotulo="Número da ordem (opcional)" dica="Com a ordem, o atendimento já fica ligado a ela e a pessoa sugerida é o vendedor da ordem.">
          <div className="linha"><input className="inp mono" style={{ maxWidth: 200 }} placeholder="VEN-000123" value={f.ordem} onChange={(e) => { setF({ ...f, ordem: e.target.value }); setOrdem(null); }} onKeyDown={(e) => e.key === 'Enter' && f.ordem && buscarOrdem()} /><BotaoAcao classe="btn sec sm" desabilitado={!f.ordem.trim()} acao={buscarOrdem}>Conferir a ordem</BotaoAcao>
            {ordem && <span className="peq">{ordem.statusNome}{ordem.total != null ? ` · ${brl(ordem.total)}` : ''} · {ordem.lojaNome} · vendedor {ordem.vendedorNome}</span>}</div></Campo>
        <Campo rotulo="Pessoa">{!pes ? <p className="mut">Carregando…</p> : <>
          <input className="inp" placeholder="Filtrar por nome, CPF, matrícula ou perfil" value={qp} onChange={(e) => setQp(e.target.value)} />
          <div className="cs-pessoas" style={{ maxHeight: 190, overflow: 'auto', border: '1px solid var(--linha)', borderRadius: 10, marginTop: 6 }}>{lista.map((u) => <label key={u.uid} className="cs-pessoa" style={{ cursor: 'pointer', background: f.uid === u.uid ? '#EFF6FF' : undefined }}><input type="radio" checked={f.uid === u.uid} onChange={() => setF({ ...f, uid: u.uid })} /><div style={{ flex: 1 }}><b>{u.nome}</b><small>{u.papelNome} · {u.matricula}{u.email ? ` · ${u.email}` : ' · sem e-mail'}</small></div></label>)}</div></>}</Campo>
          <div className="grade g2"><Campo rotulo="Assunto"><input className="inp" value={f.assunto} onChange={(e) => setF({ ...f, assunto: e.target.value })} /></Campo>
          <Campo rotulo="Prioridade"><select className="inp" value={f.prioridade} onChange={(e) => setF({ ...f, prioridade: e.target.value })}>{Object.entries(PRIO).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select></Campo></div>
        <Campo rotulo="Mensagem para a pessoa"><textarea className="inp" rows={4} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} placeholder="Ex.: Vimos que a ordem VEN-000123 ficou aguardando pagamento. Precisa de ajuda para concluir?" /></Campo>
        <label className="linha"><input type="checkbox" checked={f.enviarEmail} onChange={(e) => setF({ ...f, enviarEmail: e.target.checked })} /> Enviar o protocolo também por e-mail{sel && !sel.email ? ' (esta pessoa não tem e-mail cadastrado)' : ''}</label>
      </>}
    </div></Modal>;
}

// ------------------------------------------------------------------------------------------------ conversa
const vars = (t: string, c: any, eu: any) => t.replace(/\{nome\}/g, String(c.nome || '').split(' ')[0]).replace(/\{atendente\}/g, String(eu?.nome || '').split(' ')[0]).replace(/\{matricula\}/g, eu?.matricula || '')
  .replace(/\{protocolo\}/g, protFmt(c.protocolo)).replace(/\{empresa\}/g, c.empresaNome || '').replace(/\{codigoEmpresa\}/g, c.empresaCodigo || '').replace(/\{ordem\}/g, c.ordemProtocolo || 'a ordem')
  .replace(/\{loja\}/g, c.lojaNome || 'a sua loja').replace(/\{prazo\}/g, '72 horas').replace(/\{data\}/g, new Date().toLocaleDateString('pt-BR')).replace(/\{hora\}/g, new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))
  .replace(/\{perfil\}/g, PAPEL[c.papel] || '').replace(/\{assunto\}/g, c.assunto || '');

function Conversa({ c, uid, plat, cfg, eu }: { c: any; uid: string; plat: string; cfg: CfgSup; eu: any }) {
  const toast = useToast(), [t, setT] = useState(''), [modo, setModo] = useState<'resp' | 'nota'>('resp'), [anexo, setAnexo] = useState<File | null>(null), [oc, setOc] = useState(false);
  const [verArt, setVerArt] = useState<string | null>(null);
  const [modal, setModal] = useState<'' | 'transferir' | 'colega' | 'tecnico' | 'prontas' | 'concluir' | 'artigos' | 'resumo' | 'etiquetas' | 'retorno' | 'tutorial'>(''), [acaoOrdem, setAcaoOrdem] = useState<string | null>(null), [acaoImei, setAcaoImei] = useState<string | null>(null), [resumo, setResumo] = useState(''), [iaOc, setIaOc] = useState('');
  const ia = async (modo: 'resumo' | 'sugestao') => { setIaOc(modo); try { const r: any = await api('iaSuporte', { id: c.id, modo }); if (r.aviso) toast(r.aviso); if (modo === 'sugestao') { setModo('resp'); setT(r.texto); } else { setResumo(r.texto); setModal('resumo'); } } catch (e: any) { toast(e?.message || 'Erro na IA', true); } finally { setIaOc(''); } };
  const [antes, setAntes] = useState<string | null>(null);
  const revisar = async (estilo: string) => { if (!estilo || t.trim().length < 3) return; setIaOc('revisar'); try { const r: any = await api('iaSuporte', { id: c.id, modo: 'revisar', estilo, texto: t }); if (r.aviso) toast(r.aviso); if (r.texto && r.texto !== t) { setAntes(t); setT(r.texto); } } catch (e: any) { toast(e?.message || 'Erro na IA', true); } finally { setIaOc(''); } };
  const notas = useDoc(doc(db, 'suporteChamados', c.id, 'interno', 'notas'), [c.id]);
  const corpo = useRef<HTMLDivElement>(null), arq = useRef<HTMLInputElement>(null);
  const meu = c.atendente?.uid === uid, livre = !c.atendente?.uid, ajudo = !meu && (c.ajudantesUids || []).includes(uid), podeResponder = meu || livre || ajudo || plat === 'OWNER', podeConcluir = meu || livre || plat === 'OWNER';
  useEffect(() => { if (c.naoLidoEquipe && (meu || livre || ajudo)) api('marcarChamadoLidoPlataforma', { id: c.id }).catch(() => null); }, [c.id, c.naoLidoEquipe]);
  const linha = useMemo(() => [...(c.msgs || []).map((m: any) => ({ ...m, k: 'm' })), ...((notas?.itens || []) as any[]).map((m) => ({ ...m, k: 'n' }))].sort((a, b) => a.em - b.em), [c.msgs, notas]);
  useEffect(() => { if (corpo.current) corpo.current.scrollTop = corpo.current.scrollHeight; }, [linha.length, c.id]);
  const enviar = async (concluir = false) => {
    if (oc) return; setOc(true);
    try {
      if (modo === 'nota') { if (!t.trim()) return; await api('notaInternaChamado', { id: c.id, texto: t }); }
      else await api('responderChamadoPlataforma', { id: c.id, texto: t, concluir, ...(anexo ? { anexo: await lerArquivo(anexo) } : {}) });
      setT(''); setAntes(null); setAnexo(null); if (concluir) toast('Atendimento concluído');
    } catch (e: any) { toast(e?.message || 'Erro', true); } finally { setOc(false); }
  };
  const ult = [...(c.msgs || [])].reverse().find((m: any) => m.de === 'user');
  return <section className="cs-conv">
    <header className="cs-conv-h">
      <Av nome={c.nome} t={42} />
      <div style={{ flex: 1, minWidth: 0 }}><b>{c.nome}</b><span className="peq mut" style={{ display: 'block' }}>{PAPEL[c.papel] || c.papel} · {c.empresaNome} (cód. {c.empresaCodigo || '—'}{c.empresaId ? ` · ID ${c.empresaId}` : ''}){c.lojaNome ? ` · ${c.lojaNome}` : ''} · {c.protocolo ? `Protocolo ${protFmt(c.protocolo)}` : 'Sem protocolo: é gerado quando você assume ou responde'}{c.ordemProtocolo ? ` · Ordem ${c.ordemProtocolo}` : ''}{c.tecnicoNumero ? ` · ${c.tecnicoNumero}${c.tecnicoPrazoEm ? ` (equipe técnica até ${fmtData(c.tecnicoPrazoEm).slice(0, 16)})` : ''}` : ''}</span></div>
      <span className="cs-st" style={{ color: ST[c.status]?.[1], background: (ST[c.status]?.[1] || '#64748B') + '18' }}>{ST[c.status]?.[0] || c.status}</span>
      {c.status !== 'CONCLUIDO' && !meu && <BotaoAcao classe="btn sm" confirmar={!livre ? `Este chamado está com ${c.atendente.nome}. Assumir mesmo assim?` : undefined} acao={() => api('assumirChamado', { id: c.id, forcar: !livre })}>{livre ? 'Assumir' : 'Assumir mesmo assim'}</BotaoAcao>}
      <button className="btn sec sm" title="Transferir" onClick={() => setModal('transferir')}><ArrowRightLeft size={15} /></button>
      {c.status !== 'CONCLUIDO' && c.atendente?.uid && (meu || plat === 'OWNER') && <button className="btn sec sm" title="Chamar um colega para ajudar nesta conversa, sem transferir" onClick={() => setModal('colega')}><UserPlus size={15} /></button>}
      <button className="btn sec sm" title="Chamado para a equipe técnica" onClick={() => setModal('tecnico')}><Wrench size={15} /></button>
      <button className="btn sec sm" title="Etiquetas" onClick={() => setModal('etiquetas')}><Tag size={15} /></button>
      <button className={'btn sm ' + (c.retorno?.pendente ? '' : 'sec')} title={c.retorno?.pendente ? `Retorno agendado: ${fmtData(c.retorno.em).slice(0, 16)}` : 'Agendar retorno'} onClick={() => setModal('retorno')}><AlarmClock size={15} /></button>
      <select className="inp cs-prio" title="Prioridade" value={c.prioridade || 'NORMAL'} style={{ width: 108, padding: '5px 8px', color: PRIO[c.prioridade || 'NORMAL']?.[1], fontWeight: 600 }} onChange={(e) => api('prioridadeChamado', { id: c.id, prioridade: e.target.value }).catch((x) => toast(x.message, true))}>{Object.entries(PRIO).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select>
      <BotaoAcao classe="btn sec sm" confirmar={`Enviar a cópia desta conversa por e-mail para ${String(c.nome).split(' ')[0]}?`} acao={async () => { const r: any = await api('enviarTranscricao', { id: c.id }); toast(`Cópia enviada para ${r.email}`); }}><Mail size={15} /></BotaoAcao>
      {c.status !== 'CONCLUIDO' && podeConcluir && <button className="btn sm cs-ok" onClick={() => setModal('concluir')}><Check size={15} />Concluir</button>}
    </header>
    {(c.ajudantes || []).length > 0 && <div className="cs-dia" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}><UserPlus size={14} />Ajudando nesta conversa: {(c.ajudantes as any[]).map((x) => <span key={x.uid} className="cs-tag a">{x.nome} · {x.matricula}{(x.uid === uid || meu || plat === 'OWNER') && c.status !== 'CONCLUIDO' ? <BotaoAcao classe="btn sm sec" confirmar={x.uid === uid ? 'Sair desta conversa?' : `Tirar ${x.nome} da conversa?`} acao={() => api('sairAjudaChamado', { id: c.id, uid: x.uid })}>{x.uid === uid ? 'Sair' : 'Tirar'}</BotaoAcao> : null}</span>)}</div>}
    <div className="cs-conv-c">
      {c.risco && <div className="cs-risco"><ShieldAlert size={18} /><div><b>Cliente em risco</b><span>{(c.risco.motivos || []).join(' · ')}. Responda com prioridade, com calma e com uma solução clara.</span></div></div>}
      {c.retorno?.venceuEm && !c.retorno.pendente && <div className="cs-risco ret"><AlarmClock size={18} /><div><b>Hora de retornar</b><span>{c.retorno.nota || 'Retorno agendado neste atendimento.'}</span></div><BotaoAcao classe="btn sm sec" acao={() => api('agendarRetorno', { id: c.id, cancelar: true })}>Feito</BotaoAcao></div>}
      <div className="cs-msgs" ref={corpo}>
        <div className="cs-dia">Aberto em {fmtData(c.criadoEm)} · {c.assunto}</div>
        {linha.map((m: any, i: number) => {
          if (m.k === 'n') return <div key={'n' + i} className="cs-nota"><StickyNote size={14} /><div><b>{m.acao ? 'Ação registrada' : 'Nota interna'} · {m.por}</b><span>{m.t}</span><small>{fmtData(m.em)} · só a equipe vê</small></div></div>;
          const lado = m.de === 'atendente' ? 'eu' : m.de === 'user' ? 'ele' : m.de === 'interno' ? 'int' : 'bot';
          return <div key={i} className={'cs-msg ' + lado}>
            <small className="cs-por">{lado === 'eu' ? m.por || 'SOLUTION' : lado === 'bot' ? m.por || 'Assistente DATACON' : m.por || c.nome}{m.auto ? ' · automática' : ''}</small>
            {m.t && !(m.arquivo && m.t === `Arquivo: ${m.arquivo.nome}`) && <div className="cs-txt"><TextoMsg t={m.t} /></div>}
            {m.arquivo && <ChipArquivo a={m.arquivo} baixar={() => baixarArquivo({ id: c.id, arquivo: m.arquivo.id })} />}
            {m.artigo && <button className="kb-link" onClick={() => setVerArt(m.artigo)}><BookOpen size={14} />Passo a passo com imagens</button>}
            {m.formulario && <div className="cs-form">{m.formulario.campos.map((f: any) => <div key={f.k}><span>{f.rot}</span><b>{(m.formulario.valores?.[f.k] ?? f.v) || '—'}</b></div>)}<small>{m.formulario.respondido ? `Respondido em ${fmtData(m.formulario.respondidoEm).slice(0, 16)}` : 'Aguardando a pessoa responder'}</small></div>}
            {m.botoes?.length > 0 && <div className="cs-bts">{m.botoes.map((b: any) => <span key={b.id}>{b.t}</span>)}</div>}
            <small className="cs-h">{fmtData(m.em).slice(0, 16)}</small></div>;
        })}
        {c.avaliacao && <div className="cs-dia" style={{ color: '#B45309' }}>Avaliação: {'★'.repeat(c.avaliacao.nota)}{'☆'.repeat(5 - c.avaliacao.nota)}{c.avaliacao.comentario ? ` · “${c.avaliacao.comentario}”` : ''}</div>}
      </div>
      {!podeResponder && c.status !== 'CONCLUIDO' ? <div className="cs-aviso">Este atendimento está com <b>{c.atendente.nome}</b> (matrícula {c.atendente.matricula}). Você pode deixar uma nota interna ou pedir a transferência.</div> : null}
      <div className={'cs-comp' + (modo === 'nota' ? ' nota' : '')}>
        <div className="cs-comp-abas"><button className={modo === 'resp' ? 'on' : ''} disabled={!podeResponder} onClick={() => setModo('resp')}>Responder</button><button className={modo === 'nota' ? 'on' : ''} onClick={() => setModo('nota')}><StickyNote size={14} />Nota interna</button>
          {modo === 'resp' && <button onClick={() => setModal('prontas')}><MessageSquareText size={14} />Respostas prontas</button>}
          {modo === 'resp' && <button onClick={() => setModal('artigos')}><BookOpen size={14} />Artigos</button>}
          {modo === 'resp' && c.status !== 'CONCLUIDO' && <button title="Envia a bolha de perguntas: empresa, e-mail, matrícula, protocolo, motivo, data e ordem" onClick={async () => { try { await api('enviarFormularioChamado', { id: c.id }); toast('Formulário enviado'); } catch (e: any) { toast(e.message, true); } }}><FileText size={14} />Formulário</button>}
          {modo === 'resp' && c.status !== 'CONCLUIDO' && <button onClick={() => setModal('tutorial')}><MousePointerClick size={14} />Tutorial guiado</button>}
          <button disabled={!!iaOc} onClick={() => ia('sugestao')}><Sparkles size={14} />{iaOc === 'sugestao' ? 'Pensando…' : 'Sugerir resposta'}</button>
          <button disabled={!!iaOc} onClick={() => ia('resumo')}><Sparkles size={14} />{iaOc === 'resumo' ? 'Resumindo…' : 'Resumir'}</button>
          {modo === 'resp' && podeResponder && <select className="inp" title="A IA revisa o que você escreveu antes de enviar" disabled={!!iaOc || t.trim().length < 3} value="" style={{ width: 'auto', padding: '3px 8px', fontSize: 12 }} onChange={(e) => revisar(e.target.value)}><option value="">{iaOc === 'revisar' ? 'Revisando…' : 'Revisar com IA'}</option><option value="corrigir">Corrigir o português</option><option value="curta">Deixar mais curta</option><option value="acolhedora">Deixar mais acolhedora</option></select>}
          {modo === 'resp' && antes !== null && <button title="Volta ao texto que você escreveu" onClick={() => { setT(antes); setAntes(null); }}><Undo2 size={14} />Desfazer revisão</button>}
          {livre && c.status !== 'CONCLUIDO' && <span className="peq mut" style={{ marginLeft: 'auto' }}>Ao responder você assume o chamado e a sua saudação vai antes.</span>}</div>
        {modo === 'resp' && c.status !== 'CONCLUIDO' && podeResponder && <Copiloto c={c} eu={eu} aoUsar={(x) => { setModo('resp'); setT(x); }} aoOrdem={setAcaoOrdem} aoImei={setAcaoImei} />}
        {anexo && <div className="cs-anexo"><Paperclip size={14} />{anexo.name} · {tam(anexo.size)}<button onClick={() => setAnexo(null)}><X size={14} /></button></div>}
        {modo === 'resp' && /^\/[\w-]*$/.test(t) && <Atalhos q={t.slice(1)} c={c} eu={eu} aoUsar={(x) => setT(x)} />}
        {(() => { const ms = c.msgs || [], u = [...ms].reverse().find((m: any) => !m.aviso); if (c.status !== 'HUMANO' || u?.de !== 'atendente' || u.auto || !cfg.encerrarSemRespostaMin) return null; const lim = c.abertoPeloSuporte && !ms.some((m: any) => m.de === 'user') ? 2880 : cfg.encerrarSemRespostaMin, r0 = Math.ceil((Number(u.em) + lim * 60000 - Date.now()) / 60000), r = r0 > 120 ? Math.round(r0 / 60) * 60 : r0;
          return <div className="peq mut" style={{ padding: '0 6px 4px' }}>Se {String(c.nome).split(' ')[0]} não responder, o atendimento encerra sozinho {r > 120 ? `em ~${Math.round(r / 60)} h` : r > 0 ? `em ~${r} min` : 'no próximo minuto'} (com a pesquisa de satisfação).</div>; })()}
        <div className="cs-comp-l">
          <textarea value={t} onChange={(e) => { setT(e.target.value); if (antes !== null && !e.target.value) setAntes(null); }} disabled={modo === 'resp' && !podeResponder} rows={2}
            placeholder={modo === 'nota' ? 'Nota interna (a pessoa não vê)…' : `Escreva para ${String(c.nome).split(' ')[0]}… (Enter envia · Shift + Enter quebra a linha)`}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } }} />
          {modo === 'resp' && <><input ref={arq} type="file" hidden accept={ACEITA} onChange={(e) => { const f = e.target.files?.[0]; if (f && f.size > 5 * 1024 * 1024) toast('O arquivo precisa ter até 5 MB.', true); else if (f) setAnexo(f); e.target.value = ''; }} />
            <button className="cs-ic" title="Anexar arquivo" disabled={!podeResponder} onClick={() => arq.current?.click()}><Paperclip size={18} /></button></>}
          <button className="cs-env" disabled={oc || (!t.trim() && !anexo) || (modo === 'resp' && !podeResponder)} onClick={() => enviar()}>{oc ? '…' : <Send size={17} />}</button>
        </div>
      </div>
    </div>
    <Ficha c={c} />
    {modal === 'prontas' && <Prontas c={c} eu={eu} motivos={cfg.motivos} aoUsar={(x) => { setModo('resp'); setT(x); setModal(''); }} aoFechar={() => setModal('')} />}
    {modal === 'transferir' && <Transferir id={c.id} aoFechar={() => setModal('')} />}
    {modal === 'colega' && <ChamarColega c={c} uid={uid} aoFechar={() => setModal('')} />}
    {modal === 'retorno' && <AgendarRetorno c={c} aoFechar={() => setModal('')} />}
    {modal === 'tutorial' && <EnviarTutorial c={c} aoFechar={() => setModal('')} />}
    {acaoOrdem && <Modal titulo={`Ordem ${acaoOrdem}`} sub="Consulta registrada na auditoria da empresa" icone={<FileText />} aoFechar={() => setAcaoOrdem(null)}><OrdemPainel c={{ ...c, ordemProtocolo: acaoOrdem }} /></Modal>}
    {acaoImei && <ImeiPainel c={c} imei={acaoImei} aoFechar={() => setAcaoImei(null)} />}
    {modal === 'concluir' && <Concluir c={c} motivos={cfg.motivos} texto={t} aoFechar={(ok) => { setModal(''); if (ok) setT(''); }} />}
    {modal === 'artigos' && <Modal larga titulo="Base de conhecimento" aoFechar={() => setModal('')}><BaseConhecimento aoUsar={(x) => { setModo('resp'); setT(x); setModal(''); }}
      aoEnviar={async (a) => { try { await api('responderChamadoPlataforma', { id: c.id, texto: `Preparei um passo a passo para você: ${a.titulo}.${a.resumo ? ` ${a.resumo}` : ''} Toque em “Passo a passo com imagens” para ver.`, artigo: a.id }); toast('Artigo enviado'); setModal(''); } catch (e: any) { toast(e.message, true); } }} /></Modal>}
    {verArt && <ArtigoVisor id={verArt} avaliar={false} aoFechar={() => setVerArt(null)} />}
    {modal === 'resumo' && <Modal titulo="Resumo do atendimento (IA)" aoFechar={() => setModal('')} rodape={<><button className="btn sec" onClick={() => setModal('')}>Fechar</button><BotaoAcao acao={async () => { await api('notaInternaChamado', { id: c.id, texto: `Resumo (IA): ${resumo}` }); toast('Resumo salvo como nota interna'); setModal(''); }}>Salvar como nota interna</BotaoAcao></>}><div style={{ whiteSpace: 'pre-wrap' }}>{resumo}</div><p className="peq mut">Gerado por IA a partir da conversa: confira antes de agir.</p></Modal>}
    {modal === 'etiquetas' && <Etiquetas c={c} aoFechar={() => setModal('')} />}
    {modal === 'tecnico' && <NovoTecnico chamado={c} sugestao={ult?.t || ''} aoFechar={() => setModal('')} />}
  </section>;
}

function Concluir({ c, motivos, texto, aoFechar }: { c: any; motivos: string[]; texto: string; aoFechar: (ok?: boolean) => void }) {
  const toast = useToast(), [m, setM] = useState(''), [enviar, setEnviar] = useState(!!texto.trim()), [copia, setCopia] = useState(false);
  return <Modal titulo="Concluir atendimento" aoFechar={() => aoFechar()} rodape={<BotaoAcao classe="btn cs-ok" desabilitado={!m} acao={async () => { await api('responderChamadoPlataforma', { id: c.id, concluir: true, motivo: m, texto: enviar ? texto : '' }); if (copia) await api('enviarTranscricao', { id: c.id }).then((r: any) => toast(`Cópia enviada para ${r.email}`)).catch((e) => toast(e.message, true)); toast('Atendimento concluído'); aoFechar(true); }}><Check size={15} />Concluir</BotaoAcao>}>
    <div className="col"><span className="mut">Qual foi o motivo do atendimento? Isso entra no painel de desempenho e mostra o que mais gera chamado.</span>
      <div className="cs-motivos">{motivos.map((x) => <button key={x} className={m === x ? 'on' : ''} onClick={() => setM(x)}>{x}</button>)}</div>
      {texto.trim() && <label className="linha"><input type="checkbox" checked={enviar} onChange={(e) => setEnviar(e.target.checked)} /> Enviar também a mensagem que está escrita</label>}
      <label className="linha"><input type="checkbox" checked={copia} onChange={(e) => setCopia(e.target.checked)} /> Enviar a cópia da conversa por e-mail para a pessoa</label>
      <span className="peq mut">{String(c.nome).split(' ')[0]} recebe o pedido de avaliação.</span></div></Modal>;
}

const SUGEST = ['Urgente', 'Cliente irritado', 'Bug', 'Financeiro', 'Treinamento', 'Impressora', 'Fiscal', 'Retornar'];
function Etiquetas({ c, aoFechar }: { c: any; aoFechar: () => void }) {
  const toast = useToast(), [l, setL] = useState<string[]>(c.etiquetas || []), [n, setN] = useState('');
  const add = (x: string) => { const v = x.trim(); if (v && !l.includes(v) && l.length < 8) setL([...l, v]); setN(''); };
  return <Modal titulo="Etiquetas do chamado" aoFechar={aoFechar} rodape={<BotaoAcao acao={async () => { await api('etiquetarChamado', { id: c.id, etiquetas: l }); toast('Etiquetas salvas'); aoFechar(); }}>Salvar</BotaoAcao>}>
    <div className="col"><div className="linha">{l.map((x) => <span key={x} className="cs-tag e" style={{ fontSize: 13, padding: '3px 8px' }}>{x} <button style={{ border: 0, background: 'none', cursor: 'pointer' }} onClick={() => setL(l.filter((y) => y !== x))}>✕</button></span>)}{!l.length && <span className="mut peq">Sem etiquetas.</span>}</div>
      <div className="linha"><input className="inp" style={{ flex: 1 }} value={n} onChange={(e) => setN(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add(n)} placeholder="Nova etiqueta" /><button className="btn sec" onClick={() => add(n)}>Adicionar</button></div>
      <div className="linha">{SUGEST.filter((x) => !l.includes(x)).map((x) => <button key={x} className="btn sec sm" onClick={() => add(x)}>+ {x}</button>)}</div></div></Modal>;
}

function useProntas() {
  const q = useMemo(() => query(collection(db, 'respostasProntas'), orderBy('titulo'), limit(300)), []);
  return (useLista(q, [q]).itens || []) as any[];
}
function Atalhos({ q, c, eu, aoUsar }: { q: string; c: any; eu: any; aoUsar: (t: string) => void }) {
  const l = useProntas().filter((r) => r.ativo !== false && !r.concluir && (['ADMIN', 'GERENTE'].includes(c.papel) || !(r.etiquetas || []).includes('Financeiro')) && (!q || `${r.atalho} ${r.titulo}`.toLowerCase().includes(q.toLowerCase()))).slice(0, 6);
  if (!l.length) return null;
  return <div className="cs-atalhos">{l.map((r) => <button key={r.id} onClick={() => { aoUsar(vars(r.texto, c, eu)); api('usoRespostaPronta', { id: r.id }).catch(() => null); }}><b>/{r.atalho || '—'}</b><span>{r.titulo}</span></button>)}</div>;
}
function Prontas({ c, eu, motivos, aoUsar, aoFechar }: { c: any; eu: any; motivos: string[]; aoUsar: (t: string) => void; aoFechar: () => void }) {
  const toast = useToast(), l = useProntas(), [q, setQ] = useState(''), [f, setF] = useState<any>(null);
  const fin = (r: any) => (r.etiquetas || []).includes('Financeiro'), podeFin = ['ADMIN', 'GERENTE'].includes(c.papel);
  const b = q.toLowerCase(), v = l.filter((r) => r.ativo !== false && (podeFin || !fin(r)) && (!b || `${r.titulo} ${r.atalho} ${r.texto}`.toLowerCase().includes(b)));
  const usar = async (r: any) => {
    const txt = vars(r.texto, c, eu); api('usoRespostaPronta', { id: r.id }).catch(() => null);
    if (!r.concluir && !(r.etiquetas || []).length) return aoUsar(txt);
    if (!confirm(`Executar a macro "${r.titulo}"?\n\n• Enviar a mensagem${(r.etiquetas || []).length ? `\n• Etiquetas: ${r.etiquetas.join(', ')}` : ''}${r.concluir ? `\n• Concluir (motivo: ${r.motivo})` : ''}`)) return;
    try {
      if ((r.etiquetas || []).length) await api('etiquetarChamado', { id: c.id, etiquetas: [...new Set([...(c.etiquetas || []), ...r.etiquetas])] });
      await api('responderChamadoPlataforma', { id: c.id, texto: txt, ...(r.concluir ? { concluir: true, motivo: r.motivo } : {}) });
      toast(r.concluir ? 'Macro executada: atendimento concluído' : 'Macro executada'); aoFechar();
    } catch (e: any) { toast(e?.message || 'Erro', true); }
  };
  return <Modal larga titulo="Respostas prontas e macros" aoFechar={aoFechar}><div className="col">
    <div className="linha"><input className="inp" style={{ flex: 1 }} placeholder="Buscar (dica: no campo de mensagem, digite / e o atalho)" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn sec" onClick={() => setF({ titulo: '', atalho: '', texto: '', etiquetas: '', concluir: false, motivo: motivos[0] || '' })}>Nova</button>
      <BotaoAcao classe="btn sec" acao={async () => { const r: any = await api('carregarModelosRespostas'); toast(r.criadas ? `${r.criadas} modelo(s) novo(s) carregado(s)` : 'Todos os modelos já estão carregados'); }}>Carregar modelos</BotaoAcao></div>
    <span className="peq mut">{v.length} resposta(s){q ? ' encontrada(s)' : ''}. Variáveis preenchidas sozinhas: {'{nome} {protocolo} {empresa} {codigoEmpresa} {ordem} {loja} {perfil} {assunto} {prazo} {data} {hora} {atendente}'}.</span>
    {!podeFin && <span className="peq mut">As respostas de mensalidade ficam escondidas: esse assunto só é tratado com o administrador ou o gerente da empresa.</span>}
    {!l.length && <Aviso>Nenhuma resposta pronta ainda. <BotaoAcao classe="btn sm" acao={async () => { const r: any = await api('carregarModelosRespostas'); toast(`${r.criadas} modelos carregados`); }}>Carregar modelos</BotaoAcao></Aviso>}
    {v.map((r) => <div key={r.id} className="cs-pronta" style={{ cursor: 'default' }}><div className="linha entre"><b>{r.titulo}{r.atalho ? <span className="mono mut"> · /{r.atalho}</span> : null}</b>
      <span className="linha" style={{ gap: 4 }}>{(r.concluir || (r.etiquetas || []).length > 0) && <span className="selo azul"><Zap size={11} /> Macro</span>}<button className="btn sm" onClick={() => usar(r)}>{r.concluir || (r.etiquetas || []).length ? 'Executar' : 'Usar'}</button><button className="btn sec sm" onClick={() => setF({ ...r, etiquetas: (r.etiquetas || []).join(', ') })}>Editar</button></span></div>
      <span>{vars(r.texto, c, eu)}</span>{(r.concluir || (r.etiquetas || []).length > 0) && <small className="mut">{(r.etiquetas || []).length ? `Etiquetas: ${r.etiquetas.join(', ')}. ` : ''}{r.concluir ? `Conclui com o motivo “${r.motivo}”.` : ''}</small>}</div>)}
    {f && <Modal titulo={f.id ? 'Editar resposta' : 'Nova resposta pronta'} aoFechar={() => setF(null)} rodape={<>{f.id && <BotaoAcao classe="btn perigo" confirmar="Excluir esta resposta?" acao={async () => { await api('excluirRespostaPronta', { id: f.id }); setF(null); }}>Excluir</BotaoAcao>}<BotaoAcao acao={async () => { await api('salvarRespostaPronta', f); toast('Salvo'); setF(null); }}>Salvar</BotaoAcao></>}>
      <div className="col"><div className="grade g2"><Campo rotulo="Título"><input className="inp" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Campo><Campo rotulo="Atalho (sem /)"><input className="inp" value={f.atalho} onChange={(e) => setF({ ...f, atalho: e.target.value })} placeholder="senha" /></Campo></div>
        <Campo rotulo="Texto" dica="Variáveis: {nome} {atendente} {matricula} {protocolo} {empresa} {codigoEmpresa} {ordem} {loja} {perfil} {assunto} {prazo} {data} {hora}"><textarea className="inp" rows={5} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} /></Campo>
        <b className="peq">Macro (opcional): o que fazer junto ao enviar</b>
        <Campo rotulo="Colocar etiquetas (separadas por vírgula)"><input className="inp" value={f.etiquetas} onChange={(e) => setF({ ...f, etiquetas: e.target.value })} /></Campo>
        <label className="linha"><input type="checkbox" checked={f.concluir} onChange={(e) => setF({ ...f, concluir: e.target.checked })} /> Concluir o atendimento depois de enviar</label>
        {f.concluir && <Campo rotulo="Motivo da conclusão"><select className="inp" value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })}>{motivos.map((m) => <option key={m}>{m}</option>)}</select></Campo>}</div></Modal>}
  </div></Modal>;
}

/** Faixa de "possível problema geral" (portal do suporte e Admin Master). */
export function IncidentesFaixa({ verChamados, irStatus, motivos }: { verChamados?: (ids: string[]) => void; irStatus?: () => void; motivos: string[] }) {
  const toast = useToast(), q = useMemo(() => query(col2(db, 'incidentes'), where('status', '==', 'ABERTO')), []);
  const l = (useLista(q, [q]).itens || []) as any[], [resp, setResp] = useState<any>(null);
  if (!l.length) return null;
  return <div className="cs-inc">{l.map((i) => <div key={i.id} className="cs-inc-i"><AlertTriangle size={18} /><div style={{ flex: 1, minWidth: 0 }}><b>Possível problema geral: {i.rotulo}</b>
    <small>{i.qtd} chamado(s) em {i.janelaMin || 15} min · {(i.empresas || []).length} empresa(s){i.mensagem ? ' · já respondido em massa (os novos recebem o aviso)' : ''}</small>
    <div className="linha" style={{ gap: 5, marginTop: 6 }}>{verChamados && <button className="btn sm sec" onClick={() => verChamados(i.chamados || [])}>Ver chamados</button>}<button className="btn sm" onClick={() => setResp({ id: i.id, texto: i.mensagem || `Identificamos uma instabilidade em ${String(i.rotulo).toLowerCase()} e a nossa equipe já está trabalhando na correção. Avisamos por aqui assim que normalizar.`, concluir: false, motivo: motivos.includes('Erro do sistema') ? 'Erro do sistema' : motivos[0] })}>Responder todos</button>
      <BotaoAcao classe="btn sm sec" confirmar={`Publicar um comunicado de alerta no topo dos portais de todas as empresas sobre "${i.rotulo}" por 4 horas?`} acao={async () => { await api('salvarAvisoPlataforma', { titulo: `Instabilidade: ${i.rotulo}`, texto: 'Identificamos uma instabilidade e a nossa equipe já está trabalhando na correção. Avisamos assim que normalizar.', tipo: 'ALERTA', inicio: Date.now(), fim: Date.now() + 4 * 3600e3, portais: ['admin', 'gerente', 'vendedor', 'caixa'], ativo: true }); toast('Comunicado publicado em todos os portais'); }}><MegaphoneI size={14} />Publicar comunicado</BotaoAcao>
      {irStatus && <button className="btn sm sec" onClick={irStatus}>Atualizar o status</button>}<BotaoAcao classe="btn sm sec" acao={() => api('fecharIncidente', { id: i.id, status: 'RESOLVIDO' })}>Resolvido</BotaoAcao><BotaoAcao classe="btn sm sec" acao={() => api('fecharIncidente', { id: i.id, status: 'DESCARTADO' })}>Não é geral</BotaoAcao></div></div></div>)}
    {resp && <Modal titulo="Responder todos os chamados do problema" aoFechar={() => setResp(null)} rodape={<BotaoAcao acao={async () => { const r: any = await api('responderIncidente', resp); toast(`${r.respondidos} chamado(s) respondido(s)`); setResp(null); }}>Enviar para todos</BotaoAcao>}>
      <div className="col"><Campo rotulo="Mensagem"><textarea className="inp" rows={5} value={resp.texto} onChange={(e) => setResp({ ...resp, texto: e.target.value })} /></Campo>
        <label className="linha"><input type="checkbox" checked={resp.concluir} onChange={(e) => setResp({ ...resp, concluir: e.target.checked })} /> Concluir os chamados depois de responder</label>
        {resp.concluir && <Campo rotulo="Motivo"><select className="inp" value={resp.motivo} onChange={(e) => setResp({ ...resp, motivo: e.target.value })}>{motivos.map((m) => <option key={m}>{m}</option>)}</select></Campo>}
        <span className="peq mut">Os chamados novos sobre o mesmo assunto recebem esta mensagem automaticamente enquanto o problema estiver aberto.</span></div></Modal>}
  </div>;
}


function Transferir({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const toast = useToast(), [l, setL] = useState<any[] | null>(null), [motivo, setMotivo] = useState('');
  useEffect(() => { api('listarEquipeSuporte').then((r: any) => setL(r.itens)).catch((e) => { toast(e.message, true); setL([]); }); }, []);
  return <Modal titulo="Transferir atendimento" aoFechar={aoFechar}><div className="col">
    <Campo rotulo="Motivo (fica na auditoria)"><input className="inp" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: assunto financeiro, fim do meu turno" /></Campo>
    {!l ? <p className="mut">Carregando…</p> : l.map((u) => <div key={u.uid} className="cs-pessoa"><Av nome={u.nome} t={34} /><div style={{ flex: 1 }}><b>{u.nome}</b><small>{u.matricula ? `Matrícula ${u.matricula}` : u.papel === 'OWNER' ? 'Admin Master' : ''} · <span className={'cs-pd ' + u.presenca}>{u.presenca === 'disponivel' ? 'Disponível' : u.presenca === 'pausa' ? 'Em pausa' : 'Offline'}</span></small></div>
      <BotaoAcao classe="btn sm sec" acao={async () => { await api('transferirChamado', { id, uid: u.uid, motivo }); toast(`Transferido para ${u.nome}`); aoFechar(); }}>Transferir</BotaoAcao></div>)}
  </div></Modal>;
}

function ChamarColega({ c, uid, aoFechar }: { c: any; uid: string; aoFechar: () => void }) {
  const toast = useToast(), [l, setL] = useState<any[] | null>(null);
  useEffect(() => { api('listarEquipeSuporte').then((r: any) => setL(r.itens)).catch((e) => { toast(e.message, true); setL([]); }); }, []);
  const fora = new Set([uid, c.atendente?.uid, ...(c.ajudantesUids || [])]), lista = (l || []).filter((u) => !fora.has(u.uid));
  return <Modal titulo="Chamar um colega" sub="O colega entra na conversa para ajudar, e você continua com o chamado" icone={<UserPlus />} aoFechar={aoFechar}><div className="col">
    {!l ? <p className="mut">Carregando…</p> : !lista.length ? <p className="mut">Nenhum outro colega ativo para chamar.</p> : lista.map((u) => <div key={u.uid} className="cs-pessoa"><Av nome={u.nome} t={34} /><div style={{ flex: 1 }}><b>{u.nome}</b><small>{u.matricula ? `Matrícula ${u.matricula}` : u.papel === 'OWNER' ? 'Admin Master' : ''} · <span className={'cs-pd ' + u.presenca}>{u.presenca === 'disponivel' ? 'Disponível' : u.presenca === 'pausa' ? 'Em pausa' : 'Offline'}</span></small></div>
      <BotaoAcao classe="btn sm sec" acao={async () => { await api('chamarColegaChamado', { id: c.id, uid: u.uid }); toast(`${u.nome} entrou na conversa`); aoFechar(); }}>Chamar</BotaoAcao></div>)}
  </div></Modal>;
}

// ------------------------------------------------------------------------------------------------ ficha + ações
function Ficha({ c }: { c: any }) {
  const [f, setF] = useState<any>(null), [erro, setErro] = useState(''), [n, setN] = useState(0), [ver, setVer] = useState<'pessoa' | 'empresa' | 'ordem'>('pessoa');
  useEffect(() => { setF(null); setErro(''); api('fichaChamado', { id: c.id }).then(setF).catch((e) => setErro(e.message)); }, [c.id, n]);
  return <aside className="cs-ficha">
    <div className="cs-ficha-top"><Av nome={c.nome} t={64} /><b>{c.nome}</b><span className="peq mut">{PAPEL[c.papel] || c.papel} · {c.empresaNome}</span>
      {c.atendente?.uid && <span className="cs-tag a" style={{ marginTop: 6 }}>Atendente: {c.atendente.nome} · {c.atendente.matricula}</span>}
      {c.identificacao && <div className="cs-form" style={{ marginTop: 8, width: '100%' }}>{[['empresa', 'Empresa'], ['email', 'E-mail'], ['matricula', 'Matrícula'], ['motivo', 'Motivo'], ['ordem', 'Ordem']].map(([k, r]) => c.identificacao[k] ? <div key={k}><span>{r}</span><b>{c.identificacao[k]}</b></div> : null)}</div>}</div>
    <div className="cs-tabs"><button className={ver === 'pessoa' ? 'on' : ''} onClick={() => setVer('pessoa')}>Pessoa</button><button className={ver === 'empresa' ? 'on' : ''} onClick={() => setVer('empresa')}>Empresa e ações</button><button className={ver === 'ordem' ? 'on' : ''} onClick={() => setVer('ordem')}>Ordem{c.ordemProtocolo ? ' •' : ''}</button></div>
    {ver === 'ordem' ? <OrdemPainel c={c} /> : erro ? <div style={{ padding: 14 }}><Aviso tipo="erro">{erro}</Aviso></div> : !f ? <p className="mut" style={{ padding: 14 }}>Carregando a ficha…</p> : ver === 'pessoa' ? <>
      <div className="cs-sec"><h4>Dados do usuário</h4>
        <Kv k="Nome completo" v={f.usuario.nome} /><Kv k="Matrícula" v={f.usuario.matricula || '—'} /><Kv k="Perfil" v={f.usuario.papelNome} />
        <Kv k="CPF" v={f.usuario.cpf || '—'} /><Kv k="Telefone" v={f.usuario.telefone ? <a href={`https://wa.me/55${f.usuario.telefone.replace(/^55/, '')}`} target="_blank" rel="noopener"><Phone size={12} /> {fmtTel(f.usuario.telefone)}</a> : '—'} />
        <Kv k="E-mail" v={f.usuario.email ? <a href={`mailto:${f.usuario.email}`}><Mail size={12} /> {f.usuario.email}</a> : '—'} />
        <Kv k="Situação" v={f.usuario.removido ? 'Removido da empresa' : f.usuario.suspensoPlataforma ? <span className="selo erro">Suspenso pelo suporte</span> : f.usuario.status === 'ATIVO' ? <span className="selo ok">Ativo</span> : <span className="selo alerta">{f.usuario.status}</span>} />
        {f.usuario.ultimoAcesso && <Kv k="Último acesso" v={fmtData(f.usuario.ultimoAcesso)} />}
        {f.loja && <Kv k="Loja do chamado" v={`${f.loja.codigo} · ${f.loja.nome}`} />}
        <p className="peq mut" style={{ margin: '8px 0 0' }}>A consulta a estes dados fica registrada na auditoria (LGPD). Use só para o atendimento.</p>
        <div className="linha" style={{ gap: 6, flexWrap: 'wrap' }}><PedirQrAutenticador c={c} emailCadastro={f.usuario.email || ''} />{['GERENTE', 'VENDEDOR', 'CAIXA'].includes(c.papel) && !f.usuario.removido && <ResetarSistema c={c} nome={f.usuario.nome} />}</div></div>
      <div className="cs-sec"><FerramentasTecnicas c={c} emailCadastro={f.usuario.email || ''} /></div>
      <div className="cs-sec"><h4><History size={13} /> Outros chamados</h4>{!f.historico.length ? <span className="peq mut">Primeiro chamado desta pessoa.</span> : f.historico.map((h: any) => <div key={h.id} className="cs-hist"><span>{protFmt(h.protocolo)} · {h.assunto}</span><small>{fmtData(h.criadoEm).slice(0, 10)} · {ST[h.status]?.[0] || h.status}{h.nota ? ` · ${'★'.repeat(h.nota)}` : ''}</small></div>)}</div>
    </> : <EmpresaAcoes emp={f.empresa} usuario={f.usuario} chamado={c.id} lojaChamado={f.loja} aoMudar={() => setN(n + 1)} />}
  </aside>;
}
/** Robô de diagnóstico e ações técnicas sobre a pessoa do atendimento (SOLUTION; e-mails só para o Admin Master). */
export function FerramentasTecnicas({ c, emailCadastro = '', compacto = false, tecnicoId }: { c: any; emailCadastro?: string; compacto?: boolean; tecnicoId?: string }) {
  const s = useSessao(), toast = useToast(), owner = s.plat === 'OWNER' && !!tecnicoId;
  const [diag, setDiag] = useState<any>(c.diagnostico || null), [rodando, setRodando] = useState(''), [feitas, setFeitas] = useState<string[]>([]);
  useEffect(() => { if (c.diagnostico?.em && (!diag || c.diagnostico.em > diag.em)) setDiag(c.diagnostico); }, [c.diagnostico?.em]);
  const doChat = [...(c.msgs || [])].reverse().filter((m: any) => m.de === 'user').map((m: any) => (String(m.t || '').match(/[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i) || [])[0]).find(Boolean) || '';
  const [email, setEmail] = useState(''); useEffect(() => { if (!email) setEmail(doChat || (String(emailCadastro).endsWith('@cpf.datacon.app') ? '' : emailCadastro)); }, [doChat, emailCadastro]);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const rodar = async () => { setRodando('Conferindo conta, acesso, empresa, lojas, caixa e erros…'); setFeitas([]); try { setDiag(await api('diagnosticarUsuario', { chamadoId: c.id })); } catch (e: any) { toast(e.message, true); } finally { setRodando(''); } };
  const corrigir = async (acoes: string[]) => { setRodando('Corrigindo e conferindo de novo…'); try { const r: any = await api('corrigirDiagnostico', { chamadoId: c.id, acoes }); setDiag(r); setFeitas(r.feitas || []); toast(r.feitas?.length ? r.feitas.join(' · ') : 'Nada para corrigir'); } catch (e: any) { toast(e.message, true); } finally { setRodando(''); } };
  const resetar = async () => { setRodando('Resetando o sistema da pessoa e rodando o robô de novo…'); try { await api('resetarSistemaUsuario', { chamadoId: c.id, motivo: `Reset pelo robô de diagnóstico${diag?.resumo ? `: ${diag.resumo}` : ''}` }); setDiag(await api('diagnosticarUsuario', { chamadoId: c.id })); setFeitas(['Sistema resetado: aparelhos desconectados e dados guardados limpos']); toast('Sistema resetado'); } catch (e: any) { toast(e.message, true); } finally { setRodando(''); } };
  const acao = (tipo: string) => api('acaoTecnicaEmail', { chamadoId: c.id, tecnicoId, tipo, email: email.trim() }).then((r: any) => toast(`E-mail enviado para ${r.email}`));
  const itens: any[] = diag?.itens || [], corrigiveis = itens.filter((i) => i.status !== 'ok' && i.correcao), ruins = itens.filter((i) => i.status !== 'ok');
  const IC = { ok: <CircleCheck size={16} color="#15803D" />, alerta: <CircleAlert size={16} color="#B45309" />, erro: <CircleX size={16} color="#B91C1C" /> } as Record<string, ReactNode>;
  const podeReset = ['GERENTE', 'VENDEDOR', 'CAIXA'].includes(c.papel);
  return <div className="ft col">
    <div className="ft-cab"><span className="ft-ic"><Cpu size={18} /></span><div style={{ flex: 1 }}><b>Robô de diagnóstico</b><small>{diag ? `${diag.resumo} · ${fmtData(diag.em).slice(0, 16)}${diag.por ? ` · ${diag.por}` : ''}` : 'Confere conta, acesso, empresa, lojas, autenticador, caixa e erros das últimas 48 h.'}</small></div>
      <button className="btn sm" disabled={!!rodando} onClick={rodar}><Cpu size={14} />{diag ? 'Rodar de novo' : 'Rodar o robô'}</button></div>
    {rodando && <div className="ft-rod"><i /><span>{rodando}</span></div>}
    {feitas.length > 0 && <div className="ft-feitas"><Check size={14} />{feitas.join(' · ')}</div>}
    {diag && !rodando && <div className="ft-lista">{[...ruins, ...itens.filter((i) => i.status === 'ok')].slice(0, compacto ? 6 : 20).map((i) => <div key={i.id} className={'ft-it ' + i.status}>{IC[i.status]}<div style={{ flex: 1, minWidth: 0 }}><b>{i.titulo}</b><span>{i.detalhe}</span></div>{i.correcao && <button className="btn sec sm" onClick={() => corrigir([i.correcao])}><Wand2 size={13} />{i.rotuloCorrecao || 'Corrigir'}</button>}</div>)}</div>}
    {diag && !rodando && (corrigiveis.length > 1 || (podeReset && ruins.length > 0)) && <div className="linha" style={{ gap: 6 }}>{corrigiveis.length > 1 && <button className="btn sm" onClick={() => corrigir(corrigiveis.map((i) => i.correcao))}><Wand2 size={14} />Corrigir tudo ({corrigiveis.length})</button>}
      {podeReset && <BotaoAcao classe="btn sec sm" confirmar={`Resetar o sistema de ${c.nome}? Desconecta os aparelhos e limpa os dados guardados; depois o robô roda de novo.`} acao={resetar}><RefreshCw size={14} />Resetar e rodar de novo</BotaoAcao>}</div>}
    <div className="ft-cab" style={{ marginTop: 6 }}><span className="ft-ic az"><MailI size={18} /></span><div style={{ flex: 1 }}><b>Ações por e-mail</b><small>{owner ? 'Senha nova e QR Code vão só para o e-mail do cadastro. Links e pedido de prints vão para o e-mail que a pessoa informou.' : 'Pedir prints. Senha nova, QR Code e links de acesso só a equipe técnica envia: abra um chamado técnico.'}</small></div></div>
    <input className="inp" type="email" placeholder="e-mail que a pessoa informou" value={email} onChange={(e) => setEmail(e.target.value)} />
    {doChat && <span className="peq mut">E-mail escrito pela pessoa no chat.</span>}
    <div className="ft-acoes">
      {owner && <BotaoAcao classe="btn sec sm" desabilitado={!emailOk} confirmar={'Enviar o link para criar uma senha nova para o e-mail do cadastro da pessoa?'} acao={() => acao('senha')}><LockKeyhole size={14} />Senha nova</BotaoAcao>}
      {owner && <BotaoAcao classe="btn sec sm" desabilitado={!emailOk} confirmar={'Enviar o QR Code novo do Google Autenticador para o e-mail do cadastro da pessoa?'} acao={() => api('enviarNovoAutenticador', { tecnicoId, email: email.trim(), motivo: 'Equipe técnica, pelo chamado técnico; e-mail informado pela pessoa' }).then((r: any) => toast(`QR Code enviado para ${r.email}`))}><KeyRound size={14} />QR Code do autenticador</BotaoAcao>}
      {owner && <BotaoAcao classe="btn sec sm" desabilitado={!emailOk} acao={() => acao('links')}><Link2 size={14} />Links de acesso</BotaoAcao>}
      <BotaoAcao classe="btn sec sm" desabilitado={!emailOk} acao={() => acao('evidencias')}><ImagePlus size={14} />Pedir prints</BotaoAcao>
      <BotaoAcao classe="btn sec sm" confirmar={`Mandar para ${c.nome || 'a pessoa'}, no chat deste atendimento, o link para cadastrar um e-mail novo? Vale 24 horas e uma vez só.`} acao={async () => { const r: any = await api('linkTrocaEmail', { chamadoId: c.id }); await navigator.clipboard?.writeText(r.link).catch(() => null); toast('Link enviado no chat do atendimento e copiado'); }}><AtSign size={14} />Trocar e-mail</BotaoAcao>
    </div>
  </div>;
}
/** Engrenagem do chamado técnico: todas as ferramentas da equipe técnica, em grupos. */
function MenuFerramentas({ t, chPapel, abrir }: { t: any; chPapel: string; abrir: (k: string) => void }) {
  const toast = useToast(), [ab, setAb] = useState(false), ref = useRef<HTMLDivElement>(null), liga = !!t.chamadoId, [pos, setPos] = useState<{ top: number; left: number; maxH: number }>({ top: 0, left: 0, maxH: 500 });
  const abrirMenu = () => { const r = ref.current?.getBoundingClientRect(); if (r) { const w = Math.min(window.innerWidth >= 900 ? 620 : 340, window.innerWidth - 16); setPos({ top: r.bottom + 8, left: Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)), maxH: Math.max(260, window.innerHeight - r.bottom - 24) }); } setAb(!ab); };
  useEffect(() => { if (!ab) return; const f = () => setAb(false), g = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setAb(false); }; window.addEventListener('resize', f); window.addEventListener('scroll', g, true); return () => { window.removeEventListener('resize', f); window.removeEventListener('scroll', g, true); }; }, [ab]);
  useEffect(() => { if (!ab) return; const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAb(false); }; const k = (e: KeyboardEvent) => e.key === 'Escape' && setAb(false); document.addEventListener('mousedown', f); document.addEventListener('keydown', k); return () => { document.removeEventListener('mousedown', f); document.removeEventListener('keydown', k); }; }, [ab]);
  const erroRobo = t.diagnostico && (t.diagnostico.itens || []).some((i: any) => i.status === 'erro');
  const G: [string, [string, ReactNode, string, string, boolean, string?][]][] = [
    ['Diagnóstico', [['robo', <Cpu key="i" />, 'Robô de diagnóstico', erroRobo ? 'Encontrou problema: veja e corrija' : 'Confere e corrige conta, acesso, caixa e erros', liga, erroRobo ? 'r' : ''],
      ['reset', <RefreshCw key="i" />, 'Resetar o sistema da pessoa', 'Desconecta, limpa e destrava', liga && ['GERENTE', 'VENDEDOR', 'CAIXA'].includes(chPapel), 'v'],
      ['erros', <Activity key="i" />, 'Erros do sistema ao vivo', 'Última hora, desta pessoa, da empresa ou de todos', true],
      ['linha', <IcLinha key="i" />, 'Linha do tempo da pessoa', 'O que ela fez e o que fizeram no cadastro dela', liga]]],
    ['Pessoa e empresa', [['ordem', <FileText key="i" />, 'Ordem da venda', 'Consultar, cancelar e ver o histórico', liga], ['empresa', <Building2 key="i" />, 'Empresa', 'Bloqueios, lojas, mensalidade e acesso', liga],
      ['acesso', <IcUserCog key="i" />, 'Acesso da pessoa', 'O que o perfil vê e faz, travas e autenticador', liga], ['destravar', <IcUnlock key="i" />, 'Destravar login', 'Senha errada, autenticador e senha do caixa', liga, 'g'],
      ['sessoes', <IcSessoes key="i" />, 'Sessões', 'Último acesso e derrubar todas as sessões', liga], ['reenvio', <IcMail key="i" />, 'Reenviar link de cadastro', 'Vendedor, gerente, cadastro pendente e SOLUTION', true]]],
    ['Correções no sistema', [['caixa', <IcCaixa key="i" />, 'Fechar caixa aberto', 'Fecha com o valor esperado; a empresa confere', liga, 'v'], ['venda', <IcVenda key="i" />, 'Destravar ordem ou IMEI', 'Ordem parada ou aparelho preso em reserva', liga],
      ['fiscal', <IcNota key="i" />, 'Conferir a nota fiscal', 'Configuração e notas recusadas pela SEFAZ', liga], ['resetsol', <IcSolution key="i" />, 'Resetar o sistema do SOLUTION', 'Para o atendente que não consegue usar o portal', true, 'r']]],
    ['Enviar por e-mail', [['senha', <LockKeyhole key="i" />, 'Senha nova', 'Link para criar a senha', liga], ['qr', <KeyRound key="i" />, 'QR Code do autenticador', 'Link de 24 horas', liga], ['links', <Link2 key="i" />, 'Links de acesso', 'Portal, Gestor, caixa e matrícula', liga], ['evidencias', <ImagePlus key="i" />, 'Pedir prints do problema', 'Como tirar e anexar', liga]]],
    ['Resposta e conhecimento', [['copiloto', <IcIA key="i" />, 'Copiloto de mensagens', 'A IA escreve, você revisa e envia com imagens', true, 'x'], ['modelos', <MessageSquareText key="i" />, 'Modelos de resposta', 'Respostas prontas da equipe técnica', true, 'x'], ['artigo', <BookOpen key="i" />, 'Criar artigo com a solução', 'Vira passo a passo na base de conhecimento', (t.msgs || []).some((m: any) => m.de === 'tecnico'), 'x'],
      ['comunicado', <MegaphoneI key="i" />, 'Avisar todas as empresas', 'Comunicado nos portais quando o problema é do sistema', true, 'a'], ['retorno', <Mail key="i" />, 'Retorno por e-mail ao atendente', 'Manda a resposta para quem abriu', (t.msgs || []).some((m: any) => m.de === 'tecnico'), 'g'], ['copiar', <FileText key="i" />, 'Copiar resumo do caso', 'Número, protocolo, empresa, pessoa e robô', true]]],
  ];
  return <div className="mf" ref={ref}>
    <button className={'btn sm sec mf-bt' + (ab ? ' on' : '')} title="Ferramentas técnicas" aria-label="Ferramentas técnicas" aria-expanded={ab} onClick={abrirMenu}><Settings2 size={16} /><span>Ferramentas</span>{erroRobo && <i className="mf-dot" />}</button>
    {ab && <div className="mf-menu" role="menu" style={{ top: pos.top, left: pos.left, maxHeight: pos.maxH }}>{G.map(([g, its]) => <div key={g}><h6>{g}</h6>{its.map(([k, ic, tt, d, ok, cor]) => <button key={k} role="menuitem" disabled={!ok} className={'mf-op' + (cor ? ' mf-' + cor : '')} onClick={async () => { setAb(false); if (k === 'retorno') { try { const r: any = await api('emailRetornoTecnico', { id: t.id }); toast(`Retorno enviado para ${r.email}`); } catch (e: any) { toast(e.message, true); } } else abrir(k); }}><i>{ic}</i><span><b>{tt}</b><small>{ok ? d : !liga && k !== 'retorno' && k !== 'artigo' ? 'Precisa de um atendimento ligado' : k === 'reset' ? 'Só para gerente, vendedor e caixa' : 'Responda o chamado antes'}</small></span></button>)}</div>)}</div>}
  </div>;
}

/** Erros do servidor ao vivo (última hora): desta pessoa, da empresa ou de todos, agrupados e explicados. */
function ErrosAoVivo({ t, aoUsar, aoFechar }: { t: any; aoUsar: (x: string) => void; aoFechar: () => void }) {
  const q = useMemo(() => query(collection(db, 'plataforma', 'tecnico', 'erros'), orderBy('em', 'desc'), limit(300)), []);
  const er: any[] = useLista(q, [q]).itens || [], ch = useDoc(t.chamadoId ? doc(db, 'suporteChamados', t.chamadoId) : null, [t.chamadoId]);
  const [f, setF] = useState<'pessoa' | 'empresa' | 'todos'>(t.chamadoId ? 'pessoa' : 'todos'), [janela, setJanela] = useState(60);
  const l = er.filter((e) => !e.resolvido && e.em >= Date.now() - janela * 60e3 && (f === 'todos' || (f === 'pessoa' ? e.uid === ch?.uid : e.tid === ch?.tid)));
  const g = Object.values(l.reduce((m: any, e: any) => { const x = (m[e.funcao] ??= { funcao: e.funcao, n: 0, ult: 0, msg: e.mensagem, id: e.id }); x.n++; if (e.em > x.ult) { x.ult = e.em; x.msg = e.mensagem; x.id = e.id; } return m; }, {})).sort((a: any, b: any) => b.n - a.n) as any[];
  const explica = (m: string) => /contention|ABORTED|409/i.test(m) ? 'Duas operações gravaram a mesma informação ao mesmo tempo (passageiro; o servidor tenta de novo sozinho).' : /permission|PERMISSION/.test(m) ? 'Falta de permissão no banco de dados (regra do Firestore).' : /index/i.test(m) ? 'Falta um índice no banco de dados.' : /timeout|deadline|ETIMEDOUT/i.test(m) ? 'Demora na resposta de um serviço externo.' : /quota|RESOURCE_EXHAUSTED/i.test(m) ? 'Limite de uso do banco atingido.' : 'Erro inesperado no servidor.';
  return <Modal xl titulo="Erros do sistema ao vivo" sub="Atualiza sozinho · erros inesperados do servidor (os avisos normais, como senha errada, não entram)" icone={<Activity />} aoFechar={aoFechar}>
    <div className="col"><div className="linha entre"><Abas valor={f} aoMudar={setF} opcoes={[...(t.chamadoId ? [{ k: 'pessoa' as const, t: 'Desta pessoa' }, { k: 'empresa' as const, t: 'Desta empresa' }] : []), { k: 'todos', t: 'Todas as empresas', n: er.filter((e) => e.em >= Date.now() - janela * 60e3).length }]} />
      <select className="inp" style={{ width: 'auto' }} value={janela} onChange={(e) => setJanela(Number(e.target.value))}><option value={60}>Última hora</option><option value={360}>Últimas 6 horas</option><option value={1440}>Últimas 24 horas</option><option value={10080}>Últimos 7 dias</option></select></div>
      {!g.length ? <div className="card"><Vazio icone={<CircleCheck />} titulo="Nenhum erro neste período">O servidor não registrou erro inesperado.</Vazio></div> : g.map((x) => <div key={x.funcao} className="ft-it erro" style={{ alignItems: 'center' }}><CircleX size={16} color="#B91C1C" /><div style={{ flex: 1, minWidth: 0 }}><b>{x.funcao} · {x.n} vez(es)</b><span>{explica(x.msg)} Último às {fmtData(x.ult).slice(11, 16)} (código {x.id}).</span><span className="mono" style={{ fontSize: 11.5 }}>{String(x.msg).slice(0, 200)}</span></div>
        <button className="btn sec sm" onClick={() => aoUsar(`Encontramos um erro no servidor ao usar "${x.funcao}" (${x.n} vez(es), código ${x.id}). ${explica(x.msg)} A equipe técnica já está corrigindo.`)}>Usar na resposta</button></div>)}</div></Modal>;
}

/** Modelos de resposta da equipe técnica (com variáveis), mais os prontos de fábrica. */
const MODELOS_TEC: { titulo: string; texto: string }[] = [
  { titulo: 'Caixa aberto em outra loja', texto: 'Causa provável: o caixa está aberto em outra loja.\nO que fazer:\n1. Confira a loja do caixa no topo da tela.\n2. Feche e abra o caixa na mesma loja da venda.\n3. Busque pelo número da ordem e toque em Atualizar.\nPara o cliente: {nome}, a venda aparece assim que o caixa estiver na loja certa.' },
  { titulo: 'Venda cancelada por 1 hora sem pagamento', texto: 'Causa provável: a venda ficou mais de 1 hora sem pagamento e foi cancelada sozinha.\nO que fazer:\n1. Confira a situação da ordem em Ordens e protocolos.\n2. Faça a venda de novo e receba no caixa logo em seguida.\nPara o cliente: {nome}, por segurança o sistema cancela vendas sem pagamento depois de 1 hora; é só lançar de novo.' },
  { titulo: 'Acesso: reset resolveu', texto: 'Causa provável: dados antigos guardados no aparelho.\nO que fazer:\n1. Já fizemos o reset do sistema da pessoa.\n2. Ela entra de novo com o login e a senha.\nPara o cliente: {nome}, limpamos o seu acesso; entre de novo com o seu login e a sua senha.' },
  { titulo: 'Autenticador: QR Code enviado', texto: 'Causa provável: perda do acesso ao Google Autenticador.\nO que fazer:\n1. Enviamos o QR Code novo para o e-mail informado.\n2. A pessoa escaneia e entra com a senha e o código novo.\nPara o cliente: {nome}, mandamos o QR Code novo para o seu e-mail; o link vale 24 horas.' },
  { titulo: 'Problema do sistema em correção', texto: 'Causa provável: instabilidade no sistema, já identificada pela equipe técnica.\nO que fazer:\n1. Aguarde a correção; avisamos pelo comunicado no topo do sistema.\n2. Se for urgente, use o caminho alternativo combinado com o atendente.\nPara o cliente: {nome}, já estamos corrigindo e avisamos assim que normalizar.' },
  { titulo: 'Preciso de prints', texto: 'Para encontrar a causa, precisamos ver a tela do erro.\nO que fazer:\n1. Peça os prints pelo e-mail (Ferramentas > Pedir prints).\n2. Quando chegarem, a equipe técnica responde neste chamado.\nPara o cliente: {nome}, mandamos no seu e-mail como tirar e enviar os prints.' },
  { titulo: 'Login destravado', texto: 'Causa provável: a pessoa errou a senha várias vezes e o sistema travou a entrada por 15 minutos.\nO que fazer:\n1. Já destravamos o login.\n2. Ela entra de novo com a matrícula ou o CPF e a senha.\n3. Se não lembrar a senha, use Esqueci a senha na tela de entrada.\nPara o cliente: {nome}, liberamos o seu acesso; pode entrar de novo agora.' },
  { titulo: 'Sessões derrubadas', texto: 'Causa provável: o acesso ficou aberto em outro aparelho.\nO que fazer:\n1. Já desconectamos a pessoa de todos os aparelhos.\n2. Ela entra de novo só no aparelho que usa.\n3. Se suspeitar que alguém sabe a senha, troque a senha em Minha conta.\nPara o cliente: {nome}, desconectamos o seu acesso de todos os aparelhos; entre de novo com o seu login e a sua senha.' },
  { titulo: 'Link de cadastro reenviado', texto: 'Causa provável: o link de cadastro venceu ou não chegou.\nO que fazer:\n1. Enviamos um link novo para o e-mail do cadastro (confira também o spam).\n2. A pessoa abre o link, cria a senha e ativa o Google Autenticador.\n3. O link anterior não vale mais.\nPara o cliente: {nome}, mandamos um link novo para o seu e-mail cadastrado.' },
  { titulo: 'Caixa fechado pela equipe técnica', texto: 'Causa provável: o caixa ficou aberto porque o fechamento não concluiu.\nO que fazer:\n1. Fechamos o caixa com o valor que o sistema esperava.\n2. O administrador da empresa confere o dinheiro e registra a diferença, se houver.\n3. O operador já pode abrir um caixa novo.\nPara o cliente: {nome}, o caixa foi fechado; pode abrir um caixa novo normalmente.' },
  { titulo: 'Nota recusada: NCM', texto: 'Causa provável: a SEFAZ recusou a nota porque o produto está sem NCM ou com NCM errado.\nO que fazer:\n1. Em Configurações > Nota fiscal, preencha o NCM padrão (8 números) de aparelhos, capas, películas e outros.\n2. Ou corrija o NCM no cadastro do produto.\n3. No caixa, abra a ordem e toque em Emitir nota de novo.\nPara o cliente: {nome}, depois de ajustar o NCM, é só emitir a nota de novo pelo caixa.' },
  { titulo: 'Ordem destravada', texto: 'Causa provável: a ordem ficou parada em aguardando depois do prazo.\nO que fazer:\n1. Destravamos a ordem e os produtos voltaram ao estoque.\n2. Se o cliente ainda quer comprar, faça a venda de novo e receba no caixa logo em seguida.\nPara o cliente: {nome}, a ordem foi liberada; é só lançar a venda de novo.' },
  { titulo: 'Aparelho liberado da reserva', texto: 'Causa provável: o aparelho ficou preso numa reserva que não existe mais.\nO que fazer:\n1. Liberamos o aparelho: ele está disponível no estoque.\n2. Busque pelo IMEI e faça a venda normalmente.\nPara o cliente: {nome}, o aparelho já aparece disponível para venda.' },
  { titulo: 'Perfil sem permissão', texto: 'Causa provável: o perfil da pessoa não tem permissão para esta tela.\nO que fazer:\n1. O administrador da empresa abre Usuários e permissões.\n2. Libera a ação para o perfil, se fizer sentido para a loja.\n3. A pessoa sai e entra de novo.\nPara o cliente: {nome}, quem libera esta tela é o administrador da sua empresa.' },
  { titulo: 'Atendente SOLUTION resetado', texto: 'Causa provável: dados antigos guardados no navegador do atendente.\nO que fazer:\n1. Resetamos o sistema do SOLUTION do atendente.\n2. Ele entra de novo com a matrícula, a senha e o código do autenticador.\nPara o atendente: {atendente}, pode entrar de novo no portal do SOLUTION.' },
];
function ModelosTecnico({ t, c, aoUsar, aoFechar }: { t: any; c: any; aoUsar: (x: string) => void; aoFechar: () => void }) {
  const toast = useToast(), q = useMemo(() => query(collection(db, 'plataforma', 'tecnico', 'modelos'), orderBy('titulo'), limit(100)), []);
  const meus: any[] = useLista(q, [q]).itens || [], [ed, setEd] = useState<any>(null), [busca, setBusca] = useState('');
  const v = (x: string) => x.replace(/\{nome\}/g, String(c?.nome || '').split(' ')[0] || 'tudo bem').replace(/\{protocolo\}/g, protFmt(t.protocolo)).replace(/\{empresa\}/g, t.empresaNome || '').replace(/\{numero\}/g, t.numero || '').replace(/\{atendente\}/g, String(t.criadoPor?.nome || '').split(' ')[0]);
  const todos = [...meus.map((m) => ({ ...m, meu: true })), ...MODELOS_TEC.filter((p) => !meus.some((m) => m.titulo === p.titulo))].filter((m) => !busca || `${m.titulo} ${m.texto}`.toLowerCase().includes(busca.toLowerCase()));
  if (ed) return <Modal titulo={ed.id ? 'Editar modelo' : 'Novo modelo'} icone={<MessageSquareText />} aoFechar={() => setEd(null)} rodape={<BotaoAcao acao={async () => { await api('salvarModeloTecnico', ed); toast('Modelo salvo'); setEd(null); }}>Salvar</BotaoAcao>}>
    <div className="col"><Campo rotulo="Título"><input className="inp" value={ed.titulo || ''} onChange={(e) => setEd({ ...ed, titulo: e.target.value })} /></Campo>
      <Campo rotulo="Texto" dica="Variáveis: {nome} da pessoa, {atendente}, {protocolo}, {empresa}, {numero} do chamado técnico."><textarea className="inp" rows={9} value={ed.texto || ''} onChange={(e) => setEd({ ...ed, texto: e.target.value })} /></Campo></div></Modal>;
  return <Modal larga titulo="Modelos de resposta" sub="Respostas prontas da equipe técnica, já com os dados deste chamado" icone={<MessageSquareText />} aoFechar={aoFechar} rodape={<button className="btn sec" onClick={() => setEd({ titulo: '', texto: '' })}>Novo modelo</button>}>
    <div className="col"><input className="inp" placeholder="Procurar modelo" value={busca} onChange={(e) => setBusca(e.target.value)} />
      {todos.map((m, i) => <div key={m.id || i} className="cs-pronta"><div className="linha entre"><b>{m.titulo}</b><div className="linha" style={{ gap: 6 }}>{m.meu ? <><button className="btn sec sm" onClick={() => setEd(m)}>Editar</button><BotaoAcao classe="btn sec sm" confirmar="Excluir este modelo?" acao={() => api('salvarModeloTecnico', { id: m.id, excluir: true })}>Excluir</BotaoAcao></> : <button className="btn sec sm" onClick={() => setEd({ titulo: m.titulo, texto: m.texto })}>Personalizar</button>}<button className="btn sm" onClick={() => aoUsar(v(m.texto))}>Usar</button></div></div><span className="peq mut" style={{ whiteSpace: 'pre-wrap' }}>{v(m.texto).slice(0, 220)}{m.texto.length > 220 ? '…' : ''}</span></div>)}</div></Modal>;
}

/** Comunicado para todas as empresas a partir do chamado técnico (problema do sistema). */
function ComunicadoTecnico({ t, aoFechar }: { t: any; aoFechar: () => void }) {
  const toast = useToast(), [f, setF] = useState({ titulo: `Instabilidade: ${t.assunto}`.slice(0, 80), texto: 'Identificamos uma instabilidade e a nossa equipe técnica já está trabalhando na correção. Avisamos assim que normalizar.', horas: 4, portais: ['admin', 'gerente', 'vendedor', 'caixa'] as string[] });
  const P: [string, string][] = [['admin', 'Administradores'], ['gerente', 'Gerentes'], ['vendedor', 'Vendedores'], ['caixa', 'Caixa']];
  return <Modal titulo="Avisar todas as empresas" sub="Faixa de alerta no topo dos portais escolhidos" icone={<MegaphoneI />} aoFechar={aoFechar}
    rodape={<BotaoAcao desabilitado={f.titulo.trim().length < 3 || !f.portais.length} acao={async () => { await api('salvarAvisoPlataforma', { titulo: f.titulo, texto: f.texto, tipo: 'ALERTA', inicio: Date.now(), fim: Date.now() + f.horas * 3600e3, portais: f.portais, ativo: true }); toast('Comunicado publicado'); aoFechar(); }}><MegaphoneI size={15} />Publicar</BotaoAcao>}>
    <div className="col"><Campo rotulo="Título"><input className="inp" value={f.titulo} maxLength={80} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Campo>
      <Campo rotulo="Texto"><textarea className="inp" rows={3} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} /></Campo>
      <div className="linha" style={{ gap: 6 }}>{P.map(([k, n]) => <label key={k} className="linha peq" style={{ gap: 4 }}><input type="checkbox" checked={f.portais.includes(k)} onChange={(e) => setF({ ...f, portais: e.target.checked ? [...f.portais, k] : f.portais.filter((x) => x !== k) })} />{n}</label>)}</div>
      <Campo rotulo="Fica no ar por"><select className="inp" value={f.horas} onChange={(e) => setF({ ...f, horas: Number(e.target.value) })}><option value={1}>1 hora</option><option value={4}>4 horas</option><option value={12}>12 horas</option><option value={24}>24 horas</option></select></Campo></div></Modal>;
}

/** Ferramentas da empresa (bloqueios, lojas, mensalidade, acesso) a partir do chamado técnico. */
function EmpresaTecnico({ t, aoFechar }: { t: any; aoFechar: () => void }) {
  const [f, setF] = useState<any>(null), [erro, setErro] = useState(''), [n, setN] = useState(0);
  useEffect(() => { api('fichaChamado', { id: t.chamadoId }).then(setF).catch((e: any) => setErro(e.message)); }, [n]);
  return <Modal xl titulo={`Empresa · ${t.empresaNome}`} sub={`cód. ${t.empresaCodigo} · ações registradas na auditoria`} icone={<Building2 />} aoFechar={aoFechar}>
    {erro ? <Aviso tipo="erro">{erro}</Aviso> : !f ? <p className="mut">Carregando…</p> : <EmpresaAcoes emp={f.empresa} usuario={f.usuario} chamado={t.chamadoId} lojaChamado={f.loja} aoMudar={() => setN(n + 1)} />}</Modal>;
}

/** Ação por e-mail da equipe técnica (senha nova, QR Code, links, prints), para o e-mail que a pessoa informou. */
function ModalEmailTecnico({ t, tipo, aoFechar }: { t: any; tipo: string; aoFechar: () => void }) {
  const toast = useToast(), c = useDoc(doc(db, 'suporteChamados', t.chamadoId), [t.chamadoId]);
  const doChat = c ? [...(c.msgs || [])].reverse().filter((m: any) => m.de === 'user').map((m: any) => (String(m.t || '').match(/[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i) || [])[0]).find(Boolean) || '' : '';
  const [email, setEmail] = useState(''); useEffect(() => { if (!email) setEmail(t.pedidoQr?.email || doChat || ''); }, [doChat]);
  const [msg, setMsg] = useState('');
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const INFO: Record<string, [string, string, ReactNode]> = {
    senha: ['Senha nova', 'Link para a pessoa criar uma senha nova (uso único).', <LockKeyhole key="i" />],
    qr: ['QR Code novo do Google Autenticador', 'Link de 24 horas com o QR Code; o código antigo vale até o novo ser usado.', <KeyRound key="i" />],
    links: ['Links de acesso', 'Portal certo do perfil, DATACON Gestor e caixa (quando houver), com a matrícula em destaque.', <Link2 key="i" />],
    evidencias: ['Pedir prints do problema', 'Como tirar o print no computador e no celular e como anexar no chat do atendimento.', <ImagePlus key="i" />],
  };
  const [tit, desc, ic] = INFO[tipo];
  return <Modal titulo={tit} sub={c ? `${c.nome} · ${PAPEL[c.papel] || c.papel} · ${c.empresaNome}` : t.numero} icone={ic} aoFechar={aoFechar}
    rodape={<BotaoAcao desabilitado={!ok} acao={async () => {
      const r: any = tipo === 'qr' ? await api('enviarNovoAutenticador', { tecnicoId: t.id, email: email.trim(), motivo: `Equipe técnica (${t.numero}); e-mail informado pela pessoa no atendimento` }) : await api('acaoTecnicaEmail', { chamadoId: t.chamadoId, tecnicoId: t.id, tipo, email: email.trim(), mensagem: msg });
      toast(`Enviado para ${r.email}`); aoFechar(); }}><Send size={15} />Enviar e-mail</BotaoAcao>}>
    <div className="col"><span className="mut">{desc} A pessoa também é avisada no chat e fica tudo na auditoria.</span>
      <Campo rotulo="E-mail" dica={t.pedidoQr?.email ? 'E-mail que o SOLUTION mandou no pedido.' : doChat ? 'E-mail escrito pela pessoa no chat.' : 'Peça o e-mail à pessoa pelo SOLUTION.'}><input className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="e-mail informado pela pessoa" /></Campo>
      {tipo === 'evidencias' && <Campo rotulo="O que precisa aparecer nos prints (opcional)"><textarea className="inp" rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Ex.: a tela do caixa na hora em que a venda não aparece, com a mensagem de erro" /></Campo>}</div>
  </Modal>;
}

/** No chamado técnico (Admin Master): as ferramentas sobre a pessoa do atendimento ligado. */
function FerramentasDoTecnico({ t }: { t: any }) {
  const c = useDoc(doc(db, 'suporteChamados', t.chamadoId), [t.chamadoId]), ab = true;
  if (!c) return null;
  return <div className="card col" style={{ gap: 8, borderLeft: '4px solid #1D4ED8' }}>
    <div className="linha entre"><b className="linha" style={{ gap: 6 }}><Wrench size={16} />{c.nome} · {PAPEL[c.papel] || c.papel}</b><span className="peq mut">{c.empresaNome}{c.lojaNome ? ` · ${c.lojaNome}` : ''}</span></div>
    {ab && <FerramentasTecnicas c={{ ...c, id: t.chamadoId }} tecnicoId={t.id} emailCadastro={t.pedidoQr?.email || ""} />}
  </div>;
}

/** QR Code novo do Google Autenticador: o SOLUTION pergunta o e-mail no chat (mensagem pronta) e encaminha à equipe técnica com esse e-mail. */
function PedirQrAutenticador({ c, emailCadastro }: { c: any; emailCadastro: string }) {
  const s = useSessao(), toast = useToast(), [ab, setAb] = useState(false);
  const doChat = [...(c.msgs || [])].reverse().filter((m: any) => m.de === 'user').map((m: any) => (String(m.t || '').match(/[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i) || [])[0]).find(Boolean) || '';
  const [email, setEmail] = useState('');
  useEffect(() => { if (ab && !email) { const cad = String(emailCadastro).endsWith('@cpf.datacon.app') ? '' : emailCadastro; if (cad || doChat) setEmail(cad || doChat); } }, [doChat, ab, emailCadastro]); // fase 3: o QR Code vai para o e-mail do cadastro
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const tecAberto = c.tecnicoId && c.tecnicoNumero;
  return <>
    <button className="btn sec sm" style={{ marginTop: 10 }} onClick={() => { setEmail(doChat || ''); setAb(true); }}><KeyRound size={14} />Pedir QR Code novo (autenticador)</button>
    {ab && <Modal titulo="QR Code novo do Google Autenticador" sub={`${c.nome} · para quem perdeu o celular ou o aplicativo`} icone={<KeyRound />} aoFechar={() => setAb(false)}
      rodape={<div className="linha entre" style={{ width: '100%' }}>
        <BotaoAcao classe="btn sec" acao={async () => { await api('responderChamadoPlataforma', { id: c.id, texto: `Certo, ${String(c.nome || '').split(' ')[0]}! Vamos gerar um QR Code novo do Google Autenticador para você. Me informe o e-mail onde quer receber o link (de preferência o seu e-mail pessoal ou o da loja). O link vale por 24 horas.` }); toast('Pergunta enviada no chat'); setAb(false); }}><MessageSquareText size={15} />Perguntar o e-mail no chat</BotaoAcao>
        <div className="linha" style={{ gap: 6 }}>
          <BotaoAcao desabilitado={!ok} acao={async () => {
            const r: any = await api('abrirChamadoTecnico', { chamado: c.id, tipo: 'Autenticador', assunto: 'QR Code novo do Google Autenticador', prioridade: 'ALTA', pedido: 'QR_AUTENTICADOR', emailQr: email.trim(), avisarPessoa: false,
              texto: `${c.nome} (${PAPEL[c.papel] || c.papel}, ${c.empresaNome}) não consegue entrar: perdeu o acesso ao Google Autenticador. E-mail informado no atendimento para receber o QR Code: ${email.trim()}.` });
            await api('responderChamadoPlataforma', { id: c.id, texto: `Obrigado, ${String(c.nome || '').split(' ')[0]}! Já pedi o QR Code novo para a equipe técnica. Você vai receber no e-mail do seu cadastro um link: abra, escaneie o QR Code no Google Autenticador e entre com a sua senha e o código novo.` }).catch(() => null);
            toast(`Pedido ${r.numero || ''} enviado à equipe técnica`); setAb(false);
          }}><Send size={15} />Encaminhar à equipe técnica</BotaoAcao></div></div>}>
      <div className="col">
        <ol className="peq" style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}><li>Confirme que é a pessoa (nome completo, matrícula, loja).</li><li>Toque em <b>Perguntar o e-mail no chat</b>: vai a mensagem pronta pedindo o e-mail.</li><li>Quando ela responder, o e-mail aparece abaixo sozinho. Toque em <b>Encaminhar à equipe técnica</b>.</li></ol>
        <Campo rotulo="E-mail para receber o QR Code" dica={`O QR Code vai só para o e-mail do cadastro${emailCadastro ? ` (${emailCadastro})` : ''}. Se a pessoa informar outro e-mail, a empresa precisa atualizar o cadastro antes.`}><input className="inp" type="email" value={email} placeholder="e-mail que a pessoa informou" onChange={(e) => setEmail(e.target.value)} /></Campo>
        {tecAberto && <span className="peq mut">Este atendimento já tem o chamado técnico {c.tecnicoNumero}. Um novo pedido abre outro chamado técnico.</span>}</div></Modal>}
  </>;
}

/** Resetar o sistema de gerente, vendedor ou caixa (SOLUTION e Admin Master): desconecta os aparelhos, limpa o que ficou guardado e destrava tentativas. */
function ResetarSistema({ c, nome }: { c: any; nome: string }) {
  const toast = useToast(), [ab, setAb] = useState(false), [motivo, setMotivo] = useState('');
  return <>
    <button className="btn sec sm" style={{ marginTop: 10 }} onClick={() => { setMotivo(''); setAb(true); }}><RefreshCw size={14} />Resetar o sistema</button>
    {ab && <Modal titulo="Resetar o sistema" sub={`${nome} · ${PAPEL[c.papel] || ''}`} icone={<RefreshCw />} aoFechar={() => setAb(false)}
      rodape={<BotaoAcao classe="btn perigo" desabilitado={motivo.trim().length < 5} acao={async () => { await api('resetarSistemaUsuario', { chamadoId: c.id, motivo }); toast('Sistema resetado. A pessoa entra de novo com o login e a senha.'); setAb(false); }}>Resetar agora</BotaoAcao>}>
      <div className="col"><span>O que o reset faz:</span>
        <ul className="peq" style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}><li>Desconecta a pessoa de todos os aparelhos (portal, Gestor e caixa).</li><li>Limpa os dados guardados no navegador e no app dela (cache, telas antigas, versão velha do sistema).</li><li>Destrava as tentativas erradas de senha do caixa e do código do autenticador.</li><li>Não apaga vendas, caixa, cadastro nem senha: ela entra de novo com o mesmo login e senha.</li></ul>
        <Campo rotulo="Motivo"><input className="inp" value={motivo} maxLength={200} placeholder="Ex.: tela travada no carregando; caixa não abre" onChange={(e) => setMotivo(e.target.value)} /></Campo>
        <span className="peq mut">Fica registrado no atendimento e na auditoria da empresa, e o administrador é avisado.</span></div></Modal>}
  </>;
}

/** Admin Master: manda por e-mail um QR Code novo do Google Autenticador (perdeu o celular ou o aplicativo). */
export function NovoAutenticador({ chamadoId, uid, nome, temEmail = true }: { chamadoId?: string; uid?: string; nome: string; temEmail?: boolean }) {
  const s = useSessao(), toast = useToast(), [ab, setAb] = useState(false), [motivo, setMotivo] = useState('');
  if (s.plat !== 'OWNER') return null;
  return <>
    <button className="btn sec sm" style={{ marginTop: 10 }} disabled={!temEmail} title={temEmail ? '' : 'Sem e-mail cadastrado'} onClick={() => { setMotivo(''); setAb(true); }}><KeyRound size={14} />Enviar QR Code novo do autenticador</button>
    {ab && <Modal titulo="Novo QR Code do autenticador" sub={`${nome} · vai por e-mail, com link válido por 24 horas`} icone={<KeyRound />} aoFechar={() => setAb(false)}
      rodape={<BotaoAcao desabilitado={motivo.trim().length < 5} acao={async () => { const r: any = await api('enviarNovoAutenticador', { chamadoId, uid, motivo }); toast(`Enviado para ${r.email}`); setAb(false); }}>Enviar por e-mail</BotaoAcao>}>
      <div className="col"><Aviso tipo="alerta">Antes de enviar, confirme que é mesmo a pessoa (por exemplo: dados do cadastro, matrícula, ligação no telefone cadastrado). Quem tiver o e-mail e a senha dela entra na conta.</Aviso>
        <span className="peq mut">A pessoa abre o link, escaneia o QR Code novo no Google Autenticador e entra com a senha e o código novo. O código antigo continua valendo até o novo ser usado. Fica registrado na auditoria{chamadoId ? ' da empresa e no atendimento' : ''}.</span>
        <Campo rotulo="Como a identidade foi confirmada"><input className="inp" value={motivo} maxLength={200} placeholder="Ex.: confirmou matrícula e CPF por ligação ao telefone cadastrado" onChange={(e) => setMotivo(e.target.value)} /></Campo></div></Modal>}
  </>;
}

const Kv = ({ k, v }: { k: string; v: ReactNode }) => <div className="cs-kv"><span>{k}</span><b>{v}</b></div>;
const FORMA: Record<string, string> = { DINHEIRO: 'Dinheiro', PIX: 'PIX', CREDITO: 'Crédito', DEBITO: 'Débito', CREDITO_TROCA: 'Crédito de troca', CREDIARIO: 'Crediário', BOLETO: 'Boleto' };

/** Ordem (venda/orçamento) do atendimento: consulta pelo número, liga ao chamado e mostra os outros chamados da mesma ordem. */
function OrdemPainel({ c }: { c: any }) {
  const toast = useToast(), [p, setP] = useState(c.ordemProtocolo || ''), [r, setR] = useState<any>(null), [oc, setOc] = useState(false), [canc, setCanc] = useState(false);
  const ver = async (vincular = false, prot = p) => { if (!String(prot).trim()) return; setOc(true); try { const x: any = await api('ordemSuporte', { id: c.id, protocolo: prot, vincular }); setR(x); if (vincular) toast(`Ordem ${x.ordem.protocolo} ligada ao atendimento`); } catch (e: any) { setR(null); toast(e.message, true); } finally { setOc(false); } };
  useEffect(() => { setR(null); setP(c.ordemProtocolo || ''); if (c.ordemProtocolo) ver(false, c.ordemProtocolo); }, [c.id, c.ordemProtocolo]);
  const o = r?.ordem;
  return <div className="cs-sec"><h4><FileText size={13} /> Ordem do atendimento</h4>
    <div className="linha" style={{ gap: 6 }}><input className="inp mono" style={{ flex: 1, minWidth: 0 }} placeholder="VEN-000123" value={p} onChange={(e) => setP(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ver()} /><button className="btn sm sec" disabled={oc} onClick={() => ver()}>{oc ? '…' : 'Consultar'}</button></div>
    {!c.ordemProtocolo && !o && <p className="peq mut" style={{ margin: '6px 0 0' }}>Peça o número da ordem para a pessoa (resposta pronta /ordem). Quando ela escreve "VEN-…" no chat, a ordem é ligada sozinha.</p>}
    {o && <>
      <div style={{ marginTop: 8 }}><Kv k="Ordem" v={o.protocolo} /><Kv k="Tipo" v={o.tipo === 'ORCAMENTO' ? 'Orçamento' : 'Venda'} /><Kv k="Situação" v={<span className={'selo ' + (o.status === 'PAGA' ? 'ok' : o.status === 'CANCELADA' || o.status === 'PERDIDA' ? 'erro' : 'alerta')}>{o.statusNome}</span>} />
        <Kv k="Loja" v={o.lojaNome} /><Kv k="Vendedor" v={o.vendedorNome || '—'} />{o.cliente && <Kv k="Cliente" v={o.cliente} />}<Kv k="Criada em" v={fmtData(o.criadoEm).slice(0, 16)} />
        <Kv k="Total" v={brl(o.total)} /><Kv k="Pago" v={brl(o.valorPago)} />{o.descontoTotal > 0 && <Kv k="Desconto" v={brl(o.descontoTotal)} />}</div>
      <b className="peq" style={{ display: 'block', marginTop: 8 }}>Itens</b>{o.itens.map((i: any, k: number) => <div key={k} className="cs-hist"><span>{i.qtd > 1 ? `${i.qtd}× ` : ''}{i.descricao}</span><small>{i.imei ? `IMEI ${i.imei} · ` : ''}{brl(i.total)}</small></div>)}
      {o.pagamentos.length > 0 && <><b className="peq" style={{ display: 'block', marginTop: 8 }}>Pagamentos</b>{o.pagamentos.map((x: any, k: number) => <div key={k} className="cs-hist"><span>{FORMA[x.forma] || x.forma}{x.parcelas > 1 ? ` ${x.parcelas}x` : ''} · {brl(x.valor)}</span><small>{fmtData(x.em).slice(0, 16)}{x.por ? ` · ${x.por}` : ''}</small></div>)}</>}
      {o.historico.length > 0 && <><b className="peq" style={{ display: 'block', marginTop: 8 }}>Histórico</b>{o.historico.slice().reverse().map((h: any, k: number) => <div key={k} className="cs-hist"><span>{h.evento}{h.obs ? `: ${h.obs}` : ''}</span><small>{fmtData(h.em).slice(0, 16)} · {h.por}</small></div>)}</>}
      {c.ordemProtocolo !== o.protocolo && <BotaoAcao classe="btn sm" acao={() => ver(true, o.protocolo)}>Ligar esta ordem ao atendimento</BotaoAcao>}
      {['PAGA', 'ORCAMENTO', 'DESCONTO_PENDENTE', 'AGUARDANDO_PAGAMENTO', 'RESERVA_VENCIDA'].includes(o.status) && !['ADMIN', 'GERENTE'].includes(c.papel) && <p className="peq" style={{ marginTop: 8, color: '#B45309' }}>Atendimento aberto por {PAPEL[c.papel] || 'outro perfil'}: o cancelamento só pode ser pedido pelo gerente ou pelo administrador da loja.</p>}
      {['ORCAMENTO', 'DESCONTO_PENDENTE', 'AGUARDANDO_PAGAMENTO', 'RESERVA_VENCIDA'].includes(o.status) && ['ADMIN', 'GERENTE'].includes(c.papel) && <button className="btn sm perigo" style={{ marginTop: 8, width: '100%' }} onClick={() => setCanc(true)}><Ban size={15} />Cancelar ordem</button>}
      {o.status === 'PAGA' && <p className="peq mut" style={{ margin: '8px 0 0' }}>Venda paga: o cancelamento e o estorno são feitos pela própria loja, na devolução do caixa.</p>}
      {canc && <CancelarVendaPaga chamadoId={c.id} protocolo={o.protocolo} aoFechar={(ok) => { setCanc(false); if (ok) ver(false, o.protocolo); }} />}
      {r.chamados.length > 0 && <><b className="peq" style={{ display: 'block', marginTop: 8 }}>Outros chamados desta ordem</b>{r.chamados.map((h: any) => <div key={h.id} className="cs-hist"><span>{protFmt(h.protocolo)} · {h.assunto}</span><small>{h.nome} · {ST[h.status]?.[0] || h.status}</small></div>)}</>}
      <p className="peq mut" style={{ margin: '8px 0 0' }}>A consulta fica na auditoria da empresa. O cliente aparece só com o primeiro nome e o CPF mascarado.</p></>}
  </div>;
}

/** Cancelamento de venda paga por desistência: produtos voltam ao estoque e o estorno sai em dinheiro do caixa da loja. */
function CancelarVendaPaga({ chamadoId, protocolo, aoFechar }: { chamadoId: string; protocolo: string; aoFechar: (ok?: boolean) => void }) {
  const toast = useToast(), [v, setV] = useState<any>(null), [erro, setErro] = useState(''), [motivo, setMotivo] = useState('Desistência do cliente'), [ciente, setCiente] = useState(false);
  useEffect(() => { api('consultarVendaSolution', { chamadoId, protocolo }).then(setV).catch((e: any) => setErro(e.message)); }, []);
  return <Modal titulo={v?.aberta ? 'Cancelar ordem aberta' : 'Cancelar venda paga'} sub={`Ordem ${protocolo} · a pedido da loja, neste atendimento`} icone={<Ban />} tom="erro" aoFechar={() => aoFechar()}
    rodape={v && !v.motivoInelegivel && <BotaoAcao classe="btn perigo" desabilitado={!ciente || motivo.trim().length < 5} acao={async () => {
      const r: any = await api('cancelarVendaSolution', { chamadoId, protocolo, motivo });
      toast(r.valor ? (r.pago ? `Venda cancelada. ${brl(r.valor)} descontados do caixa ${r.caixa}.` : `Venda cancelada. Estorno de ${brl(r.valor)} pendente no caixa da loja.`) : 'Venda cancelada.'); aoFechar(true);
    }}>{v.aberta ? 'Cancelar a ordem' : 'Cancelar a venda e estornar'}</BotaoAcao>}>
    {erro ? <Aviso tipo="erro">{erro}</Aviso> : !v ? <p className="mut">Consultando a venda…</p> : <div className="col">
      <div className="grade g2"><div><span className="peq mut">Loja</span><div><b>{v.loja}</b></div></div><div><span className="peq mut">Vendedor</span><div><b>{v.vendedor || '—'}</b></div></div>
        <div><span className="peq mut">Cliente</span><div><b>{v.cliente || '—'}</b></div></div><div><span className="peq mut">Situação</span><div><b>{v.situacao}</b></div></div></div>
      <div className="card col" style={{ gap: 4 }}>{v.itens.map((i: any, k: number) => <div key={k} className="linha entre peq"><span>{i.qtd > 1 ? `${i.qtd}× ` : ''}{i.descricao} <span className="mut mono">{i.codigo}</span></span><b>{brl(i.total)}</b></div>)}
        <div className="linha entre" style={{ borderTop: '1px solid var(--linha)', paddingTop: 6, marginTop: 4 }}><span>Pago com</span><span className="peq">{v.pagamentos.map((x: any) => `${FORMA[x.forma] || x.forma} ${brl(x.valor)}`).join(' + ')}</span></div></div>
      {v.motivoInelegivel ? <Aviso tipo="alerta">{v.motivoInelegivel}</Aviso> : <>
        {v.aberta && !v.estornoDinheiro ? <Aviso>Ordem sem pagamento: a reserva dos produtos é liberada e a ordem some do caixa. Não há valor a devolver.</Aviso> : <Aviso tipo="alerta">{v.aberta ? 'A ordem tem pagamento parcial. ' : ''}O estorno ao cliente é sempre em <b>dinheiro</b>, mesmo que a venda tenha sido paga em PIX ou cartão: <b>{brl(v.estornoDinheiro)}</b> saem do caixa aberto da loja e o caixa desconta sozinho. Se a loja estiver sem caixa aberto, o estorno fica para o caixa descontar sozinho quando for aberto.{v.creditoDevolvido > 0 ? ` O crédito de troca usado (${brl(v.creditoDevolvido)}) volta para a venda de origem.` : ''}</Aviso>}
        <Campo rotulo="Motivo"><input className="inp" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
        <label className="linha peq"><input type="checkbox" checked={ciente} onChange={(e) => setCiente(e.target.checked)} /> A loja pediu o cancelamento neste atendimento e os produtos voltaram para a loja.</label></>}
    </div>}
  </Modal>;
}

const MOTIVOS: Record<string, string> = { FALTA_PAGAMENTO: 'Falta de pagamento', FRAUDE: 'Suspeita de fraude', USO_INDEVIDO: 'Uso indevido', PEDIDO_EMPRESA: 'Pedido da empresa', SEGURANCA: 'Segurança', OUTRO: 'Outro motivo' };
type Acao = { acao: 'VENDAS' | 'LOJA' | 'USUARIO' | 'EMPRESA'; ativar: boolean; tid: string; lojaId?: string; uid?: string; titulo: string; aviso: string };

export function EmpresaAcoes({ emp, usuario, chamado, lojaChamado, aoMudar }: { emp: any; usuario?: any; chamado?: string; lojaChamado?: any; aoMudar: () => void }) {
  const [ac, setAc] = useState<Acao | null>(null), [membros, setMembros] = useState(false);
  const suspensa = emp.situacao !== 'ATIVA', vendasBloq = !!emp.bloqueioVendas;
  return <>
    <div className="cs-sec"><h4>Empresa</h4>
      <Kv k="Nome" v={emp.nome} /><Kv k="ID da empresa" v={<span className="mono">{emp.idEmpresa || '—'}</span>} /><Kv k="Código" v={emp.codigo} />{emp.cnpj && <Kv k="CNPJ" v={fmtCnpj(emp.cnpj)} />}{emp.razaoSocial && <Kv k="Razão social" v={emp.razaoSocial} />}
      {emp.cidade && <Kv k="Cidade" v={emp.cidade} />}<Kv k="Plano" v={`${emp.plano || 'Sem plano'}${emp.assinatura ? ` · ${String(emp.assinatura).replace(/_/g, ' ').toLowerCase()}` : ''}`} />
      <Kv k="Situação" v={suspensa ? <span className="selo erro">Suspensa</span> : <span className="selo ok">Ativa</span>} />
      <Kv k="Vendas" v={vendasBloq ? <span className="selo erro">Bloqueadas</span> : <span className="selo ok">Liberadas</span>} />
      {vendasBloq && <p className="peq" style={{ margin: '4px 0', color: 'var(--erro)' }}>{emp.bloqueioVendas.motivo} · {emp.bloqueioVendas.por}</p>}
      {emp.responsavel?.nome && <Kv k="Responsável" v={<>{emp.responsavel.nome}{emp.responsavel.telefone && <> · <a href={`https://wa.me/55${emp.responsavel.telefone.replace(/^55/, '')}`} target="_blank" rel="noopener">{fmtTel(emp.responsavel.telefone)}</a></>}</>} />}
    </div>
    <Financeiro emp={emp} usuario={usuario} aoMudar={aoMudar} />
    <div className="cs-sec"><h4>Ações do suporte</h4><div className="cs-acoes">
      <button className={'cs-ac ' + (vendasBloq ? 'ok' : 'r')} onClick={() => setAc({ acao: 'VENDAS', ativar: vendasBloq, tid: emp.tid, titulo: vendasBloq ? 'Liberar as vendas' : 'Bloquear as vendas', aviso: vendasBloq ? 'A empresa volta a lançar vendas e orçamentos.' : 'A empresa fica sem lançar vendas e orçamentos novos. O resto do sistema continua funcionando.' })}><ShoppingCart size={16} />{vendasBloq ? 'Liberar vendas' : 'Bloquear vendas'}</button>
      {lojaChamado && <button className={'cs-ac ' + (lojaChamado.suspensaPlataforma ? 'ok' : 'r')} onClick={() => setAc({ acao: 'LOJA', ativar: !!lojaChamado.suspensaPlataforma, tid: emp.tid, lojaId: lojaChamado.id, titulo: `${lojaChamado.suspensaPlataforma ? 'Reativar' : 'Suspender'} a loja ${lojaChamado.nome}`, aviso: lojaChamado.suspensaPlataforma ? 'A loja volta a operar.' : 'A loja para de operar (vendas, caixa e estoque). A empresa não consegue reativar sozinha.' })}><Store size={16} />{lojaChamado.suspensaPlataforma ? 'Reativar loja' : 'Suspender loja'}</button>}
      {usuario && !usuario.removido && <button className={'cs-ac ' + (usuario.suspensoPlataforma ? 'ok' : 'r')} onClick={() => setAc({ acao: 'USUARIO', ativar: !!usuario.suspensoPlataforma, tid: emp.tid, uid: usuario.uid, titulo: `${usuario.suspensoPlataforma ? 'Reativar' : 'Suspender'} ${usuario.nome}`, aviso: usuario.suspensoPlataforma ? 'A pessoa volta a entrar no sistema.' : `${usuario.papelNome}: sai na hora de todos os aparelhos e não entra até o suporte reativar.` })}><UserX size={16} />{usuario.suspensoPlataforma ? 'Reativar usuário' : 'Suspender usuário'}</button>}
      <button className="cs-ac" onClick={() => setMembros(true)}><Users size={16} />Usuários da empresa</button>
      <button className={'cs-ac ' + (suspensa ? 'ok' : 'r')} onClick={() => setAc({ acao: 'EMPRESA', ativar: suspensa, tid: emp.tid, titulo: suspensa ? 'Reativar a empresa' : 'Suspender a empresa', aviso: suspensa ? 'Todos voltam a entrar no sistema.' : 'Ninguém da empresa entra no sistema até a reativação (administradores, gerentes, vendedores e caixa).' })}><Power size={16} />{suspensa ? 'Reativar empresa' : 'Suspender empresa'}</button>
    </div>
      <div className="peq mut" style={{ marginTop: 8 }}>Lojas: {emp.lojas.map((l: any) => <span key={l.id} className="cs-loja">{l.codigo} {l.nome} {l.suspensaPlataforma ? '(suspensa)' : l.situacao !== 'ATIVA' ? '(inativa)' : ''}
        <button title={l.suspensaPlataforma ? 'Reativar loja' : 'Suspender loja'} onClick={() => setAc({ acao: 'LOJA', ativar: !!l.suspensaPlataforma, tid: emp.tid, lojaId: l.id, titulo: `${l.suspensaPlataforma ? 'Reativar' : 'Suspender'} a loja ${l.nome}`, aviso: l.suspensaPlataforma ? 'A loja volta a operar.' : 'A loja para de operar. A empresa não consegue reativar sozinha.' })}>{l.suspensaPlataforma ? <Check size={12} /> : <Ban size={12} />}</button></span>)}</div>
    </div>
    {ac && <ModalAcao a={ac} chamado={chamado} aoFechar={() => setAc(null)} aoFeito={() => { setAc(null); aoMudar(); }} />}
    {membros && <MembrosEmpresa emp={emp} chamado={chamado} aoFechar={() => { setMembros(false); aoMudar(); }} />}
  </>;
}

function Financeiro({ emp, usuario, aoMudar }: { emp: any; usuario?: any; aoMudar: () => void }) {
  const [nova, setNova] = useState(false), [baixa, setBaixa] = useState<any>(null), [cobrar, setCobrar] = useState(false), f = emp.financeiro;
  if (!f) return null;
  if (usuario && !['ADMIN', 'GERENTE'].includes(usuario.papel)) return <div className="cs-sec"><h4><Wallet size={13} /> Mensalidades</h4><span className="peq mut">Assunto de mensalidade só é tratado com o administrador ou o gerente da empresa. {usuario.papelNome || 'Esta pessoa'} não recebe cobrança.</span></div>;
  return <div className="cs-sec"><h4><Wallet size={13} /> Mensalidades</h4>
    <Kv k="Mensalidade" v={emp.valorMensal ? `${brl(emp.valorMensal)}${emp.diaVencimento ? ` · dia ${emp.diaVencimento}` : ''}` : 'Sem valor definido'} />
    <Kv k="Em atraso" v={f.emAtraso ? <span style={{ color: 'var(--erro)' }}>{brl(f.emAtraso)} · {f.maiorAtraso} dia(s)</span> : <span className="selo ok">Nada em atraso</span>} />
    {f.ultimoPagamento && <Kv k="Último pagamento" v={`${brl(f.ultimoPagamento.valor)} em ${fmtData(f.ultimoPagamento.em).slice(0, 10)}`} />}
    {f.abertas.map((a: any) => <div key={a.id} className="cs-cob"><span><b>{a.descricao}</b><small>{brl(a.valor)} · venc. {fmtData(a.vencimento).slice(0, 10)}{a.diasAtraso ? ` · ${a.diasAtraso} dia(s) de atraso` : ''}</small></span><button className="btn sm sec" onClick={() => setBaixa(a)}>Baixar</button></div>)}
    <div className="linha" style={{ marginTop: 8, gap: 6 }}>
      {f.abertas.length > 0 && <button className="btn sm" onClick={() => setCobrar(true)}><Mail size={14} />Enviar cobrança</button>}
      <button className="btn sm sec" onClick={() => setNova(true)}>Lançar cobrança</button></div>
    {cobrar && <EnviarCobranca emp={emp} usuario={usuario} aoFechar={() => setCobrar(false)} />}
    {nova && <NovaCobranca tid={emp.tid} valor={emp.valorMensal} aoFechar={() => { setNova(false); aoMudar(); }} />}
    {baixa && <BaixarCobranca c={{ ...baixa, empresaNome: emp.nome }} aoFechar={() => { setBaixa(null); aoMudar(); }} />}
  </div>;
}

/** Cobrança da mensalidade: só para administradores e gerentes da empresa (e-mail + aviso no sistema + WhatsApp). */
function EnviarCobranca({ emp, usuario, aoFechar }: { emp: any; usuario?: any; aoFechar: () => void }) {
  const toast = useToast(), [l, setL] = useState<any[] | null>(null), [r, setR] = useState<any>(null);
  useEffect(() => { api('membrosEmpresaSuporte', { tid: emp.tid }).then((x: any) => setL(x.itens.filter((u: any) => ['ADMIN', 'GERENTE'].includes(u.papel) && !u.removido))).catch((e) => { toast(e.message, true); setL([]); }); }, []);
  const ordem = (l || []).sort((a, b) => (a.uid === usuario?.uid ? -1 : b.uid === usuario?.uid ? 1 : a.papel === 'ADMIN' ? -1 : 1));
  return <Modal titulo={`Enviar cobrança · ${emp.nome}`} aoFechar={aoFechar}><div className="col">
    <Aviso>A cobrança da mensalidade só vai para o <b>administrador</b> ou o <b>gerente</b> da empresa. Vendedores e caixa não recebem.</Aviso>
    {r ? <><Aviso tipo={r.emailEnviado ? 'ok' : 'alerta'}>{r.emailEnviado ? `Cobrança enviada por e-mail para ${r.email} e avisada no sistema.` : r.aviso}</Aviso>
      {r.telefone && <a className="btn" target="_blank" rel="noopener" href={`https://wa.me/55${String(r.telefone).replace(/^55/, '')}?text=${encodeURIComponent(r.texto)}`}><Phone size={15} />Mandar também no WhatsApp</a>}</>
      : !l ? <p className="mut">Carregando…</p> : !l.length ? <div className="vazio">A empresa não tem administrador nem gerente ativo.</div> : ordem.map((u) => <div key={u.uid} className="cs-pessoa"><Av nome={u.nome} t={34} /><div style={{ flex: 1 }}><b>{u.nome}</b><small>{u.papelNome} · {u.email || 'sem e-mail'}{u.telefone ? ` · ${fmtTel(u.telefone)}` : ''}</small></div>
        <BotaoAcao classe="btn sm" acao={async () => setR(await api('enviarCobrancaPessoa', { tid: emp.tid, uid: u.uid }))}>Enviar</BotaoAcao></div>)}
  </div></Modal>;
}

function ModalAcao({ a, chamado, aoFechar, aoFeito }: { a: Acao; chamado?: string; aoFechar: () => void; aoFeito: () => void }) {
  const nome = a.titulo.replace(/^(Suspender|Reativar|Bloquear|Liberar)\s+(as vendas|a loja|a empresa)?\s*/i, '');
  return <ModalBloqueio a={{ acao: a.acao as any, ativar: a.ativar, tid: a.tid, lojaId: (a as any).lojaId, uid: (a as any).uid, nome }} chamado={chamado} aoFechar={aoFechar} aoFeito={aoFeito} />;
}

function MembrosEmpresa({ emp, chamado, aoFechar }: { emp: any; chamado?: string; aoFechar: () => void }) {
  const toast = useToast(), [l, setL] = useState<any[] | null>(null), [ac, setAc] = useState<Acao | null>(null), [n, setN] = useState(0), [q, setQ] = useState('');
  useEffect(() => { api('membrosEmpresaSuporte', { tid: emp.tid }).then((r: any) => setL(r.itens)).catch((e) => { toast(e.message, true); setL([]); }); }, [n]);
  const f = (l || []).filter((u) => !q || `${u.nome} ${u.cpf} ${u.matricula} ${u.email}`.toLowerCase().includes(q.toLowerCase()));
  return <Modal larga titulo={`Usuários · ${emp.nome} (cód. ${emp.codigo})`} aoFechar={aoFechar}><div className="col">
    <input className="inp" placeholder="Nome, CPF, matrícula ou e-mail" value={q} onChange={(e) => setQ(e.target.value)} />
    {!l ? <p className="mut">Carregando…</p> : <div className="rolagem"><table className="tab"><thead><tr><th>Matrícula</th><th>Nome completo</th><th>Perfil</th><th>CPF</th><th>Telefone</th><th>E-mail</th><th>Situação</th><th /></tr></thead><tbody>
      {f.map((u) => <tr key={u.uid}><td className="mono">{u.matricula}</td><td><b>{u.nome}</b></td><td>{u.papelNome}</td><td className="mono">{u.cpf}</td><td>{u.telefone ? <a href={`https://wa.me/55${u.telefone.replace(/^55/, '')}`} target="_blank" rel="noopener">{fmtTel(u.telefone)}</a> : '—'}</td><td className="peq">{u.email || '—'}</td>
        <td>{u.suspensoPlataforma ? <span className="selo erro">Suspenso</span> : u.status === 'ATIVO' ? <span className="selo ok">Ativo</span> : <span className="selo alerta">{u.status}</span>}</td>
        <td><button className={'btn sm ' + (u.suspensoPlataforma ? 'sec' : 'perigo')} onClick={() => setAc({ acao: 'USUARIO', ativar: !!u.suspensoPlataforma, tid: emp.tid, uid: u.uid, titulo: `${u.suspensoPlataforma ? 'Reativar' : 'Suspender'} ${u.nome}`, aviso: u.suspensoPlataforma ? 'A pessoa volta a entrar no sistema.' : `${u.papelNome}: sai na hora de todos os aparelhos.` })}>{u.suspensoPlataforma ? 'Reativar' : 'Suspender'}</button></td></tr>)}
    </tbody></table></div>}
    <span className="peq mut">A consulta fica registrada na auditoria da empresa.</span>
    {ac && <ModalAcao a={ac} chamado={chamado} aoFechar={() => setAc(null)} aoFeito={() => { setAc(null); setN(n + 1); }} />}
  </div></Modal>;
}

function EmpresasSuporte() {
  const toast = useToast(), [l, setL] = useState<any[] | null>(null), [q, setQ] = useState(''), [filtro, setFiltro] = useState('todas'), [sel, setSel] = useState<any>(null), [n, setN] = useState(0);
  useEffect(() => { api('listarEmpresasSuporte').then((r: any) => setL(r.itens)).catch((e) => { toast(e.message, true); setL([]); }); }, [n]);
  const abrir = async (e: any) => { setSel({ carregando: true, nome: e.nome }); try { const r: any = await api('buscarEmpresaSuporte', { q: String(e.codigo) }); setSel(r.itens?.[0] || null); } catch (x: any) { toast(x.message, true); setSel(null); } };
  const FILTROS: [string, string, (e: any) => boolean][] = [['todas', 'Todas', () => true], ['ativas', 'Ativas', (e) => e.situacao === 'ATIVA' && !e.vendasBloqueadas], ['atraso', 'Mensalidade em atraso', (e) => e.emAtraso > 0],
    ['vendas', 'Vendas bloqueadas', (e) => e.vendasBloqueadas], ['suspensas', 'Suspensas', (e) => e.situacao !== 'ATIVA']];
  const k = q.trim().toLowerCase(), dig = k.replace(/\D/g, '');
  const vis = (l || []).filter(FILTROS.find((f) => f[0] === filtro)![2]).filter((e) => !k || `${e.codigo} ${e.nome} ${e.razaoSocial} ${e.cidade} ${e.responsavel}`.toLowerCase().includes(k) || (dig.length >= 4 && String(e.cnpj).includes(dig)));
  const conta = (f: (e: any) => boolean) => (l || []).filter(f).length;
  return <div className="col" style={{ maxWidth: 1200 }}>
    <div className="linha entre"><div><h1>Empresas e bloqueios</h1><p className="mut" style={{ margin: '4px 0 0' }}>Todas as empresas da plataforma. Filtre, abra a empresa e use as ações: bloquear vendas, suspender lojas, usuários ou a empresa (ex.: falta de pagamento).</p></div>
      <button className="btn sec" onClick={() => setN(n + 1)}>Atualizar</button></div>
    <div className="grade g4">{FILTROS.slice(1).map(([id, nome, f]) => <button key={id} className={'card' + (filtro === id ? ' on' : '')} style={{ textAlign: 'left', cursor: 'pointer', borderColor: filtro === id ? '#1D4ED8' : undefined }} onClick={() => setFiltro(filtro === id ? 'todas' : id)}>
      <span className="peq mut">{nome}</span><b style={{ fontSize: 24, display: 'block', color: id === 'ativas' ? '#15803D' : conta(f) ? '#B91C1C' : undefined }}>{l ? conta(f) : '…'}</b></button>)}</div>
    <div className="linha"><input className="inp" style={{ flex: 1, maxWidth: 480 }} placeholder="Filtrar por código, nome, CNPJ, cidade ou responsável" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="cs-tabs inline">{FILTROS.map(([id, nome]) => <button key={id} className={filtro === id ? 'on' : ''} onClick={() => setFiltro(id)}>{nome}</button>)}</div></div>
    <div className="card">{!l ? <p className="mut">Carregando…</p> : !vis.length ? <div className="vazio">Nenhuma empresa neste filtro.</div> : <div className="rolagem"><table className="tab"><thead><tr><th>Código</th><th>Empresa</th><th>Cidade</th><th>Plano</th><th>Mensalidade</th><th>Situação</th><th>Vendas</th><th /></tr></thead><tbody>
      {vis.map((e) => <tr key={e.tid} style={{ cursor: 'pointer' }} onClick={() => abrir(e)}><td className="mono"><b>{e.codigo}</b></td><td><b>{e.nome}</b><div className="peq mut">{e.cnpj ? fmtCnpj(e.cnpj) : e.razaoSocial}{e.responsavel ? ` · ${e.responsavel}` : ''}</div></td><td className="peq">{e.cidade || '—'}</td>
        <td className="peq">{e.plano || '—'}{e.valorMensal ? <div className="mut">{brl(e.valorMensal)}/mês</div> : null}</td>
        <td>{e.emAtraso ? <span style={{ color: 'var(--erro)', fontWeight: 600 }}>{brl(e.emAtraso)}<div className="peq">{e.diasAtraso} dia(s) de atraso</div></span> : <span className="selo ok">Em dia</span>}</td>
        <td>{e.situacao !== 'ATIVA' ? <span className="selo erro" title={e.situacaoMotivo}>Suspensa</span> : <span className="selo ok">Ativa</span>}</td>
        <td>{e.vendasBloqueadas ? <span className="selo erro" title={e.bloqueioMotivo}>Bloqueadas</span> : <span className="selo ok">Liberadas</span>}</td>
        <td><button className="btn sm sec" onClick={(x) => { x.stopPropagation(); abrir(e); }}>Abrir</button></td></tr>)}
    </tbody></table></div>}</div>
    {sel && <Modal larga titulo={sel.carregando ? `Carregando ${sel.nome}…` : `${sel.nome} · cód. ${sel.codigo}`} aoFechar={() => { setSel(null); setN(n + 1); }}>
      {sel.carregando ? <p className="mut">Carregando…</p> : <div className="cs-empcard"><EmpresaAcoes emp={sel} aoMudar={() => abrir(sel)} /></div>}</Modal>}
  </div>;
}

function EquipeSuporte() {
  const s = useSessao(), owner = s.plat === 'OWNER', [aba, setAba] = useState<'equipe' | 'chat' | 'escala' | 'desempenho'>('equipe');
  const [l, setL] = useState<any[] | null>(null);
  useEffect(() => { const f = () => api('listarEquipeSuporte').then((r: any) => setL(r.itens)).catch(() => setL([])); f(); const i = setInterval(f, 30000); return () => clearInterval(i); }, []);
  const disp = (l || []).filter((u) => u.presenca === 'disponivel').length;
  return <div className="col" style={{ maxWidth: 1100 }}>
    <CabSol icone={<Users />} titulo="Equipe SOLUTION" sub="Quem está disponível agora e a conversa interna da equipe. O cadastro de atendentes é feito pelo Admin Master." />
    <Abas valor={aba} aoMudar={setAba} opcoes={[{ k: 'equipe', t: 'Equipe', n: l?.length }, { k: 'chat', t: 'Chat da equipe' }, { k: 'escala', t: 'Escala e plantão' }, ...(owner ? [{ k: 'desempenho' as const, t: 'Desempenho' }] : [])]} />
    {aba === 'equipe' && <>
      <div className="kpis"><KpiT rotulo="Na equipe" valor={l?.length ?? '…'} icone={<Users />} /><KpiT rotulo="Disponíveis" valor={disp} icone={<CheckCircle2 />} tom="ok" /><KpiT rotulo="Em pausa" valor={(l || []).filter((u) => u.presenca === 'pausa').length} icone={<Clock />} tom="alerta" /><KpiT rotulo="Offline" valor={(l || []).filter((u) => !['disponivel', 'pausa'].includes(u.presenca)).length} icone={<Power />} tom="neutro" /></div>
      {!l ? <p className="mut">Carregando…</p> : <div className="grade g3">{l.map((u) => <div key={u.uid} className="card linha sol-membro" style={{ flexWrap: 'nowrap' }}><span className="sol-av-wrap"><Av nome={u.nome} t={46} /><i className={'sol-pt ' + (u.presenca || 'offline')} /></span><div className="col" style={{ gap: 2, minWidth: 0 }}><b>{u.nome}</b><span className="peq mut">{u.matricula ? `Matrícula ${u.matricula}` : u.papel === 'OWNER' ? 'Admin Master' : ''}</span><span className={'cs-pd ' + u.presenca}>{u.presenca === 'disponivel' ? 'Disponível' : u.presenca === 'pausa' ? 'Em pausa' : 'Offline'}</span></div></div>)}</div>}
    </>}
    {aba === 'chat' && <ChatEquipe />}
    {aba === 'escala' && <EscalaPlantao equipe={l || []} owner={owner} />}
    {aba === 'desempenho' && owner && <Desempenho />}
  </div>;
}

/** Escala e plantão: quem atende em cada dia e horário; o Admin Master monta a escala. */
const DIAS_SEM = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
function EscalaPlantao({ equipe, owner }: { equipe: any[]; owner: boolean }) {
  const toast = useToast(), esc = useDoc(doc(db, 'plataforma', 'suporteEscala'), []), [f, setF] = useState<Record<string, any[]> | null>(null);
  const dias: Record<string, any[]> = f || esc?.dias || {};
  const agora = new Date(), hm = agora.toTimeString().slice(0, 5), hoje = String(agora.getDay());
  const plantao = (dias[hoje] || []).filter((x) => x.ini <= hm && hm < x.fim);
  const editar = (d: string, i: number, campo: string, v: string) => { const n = { ...dias, [d]: [...(dias[d] || [])] }; n[d][i] = { ...n[d][i], [campo]: v, ...(campo === 'uid' ? { nome: equipe.find((u) => u.uid === v)?.nome || '' } : {}) }; setF(n); };
  return <div className="col">
    <div className="card linha" style={{ gap: 14, flexWrap: 'wrap', borderLeft: '4px solid #15803D' }}><CalendarClock size={22} color="#15803D" /><div style={{ flex: 1 }}><b>De plantão agora ({DIAS_SEM[agora.getDay()]}, {hm})</b><div className="linha" style={{ gap: 8, marginTop: 6 }}>{plantao.length ? plantao.map((x, i) => { const u = equipe.find((e) => e.uid === x.uid); return <span key={i} className="selo" style={{ color: u?.presenca === 'disponivel' ? '#15803D' : '#B45309' }}>{x.nome} · {x.ini} às {x.fim}{u ? ` · ${u.presenca === 'disponivel' ? 'disponível' : u.presenca === 'pausa' ? 'em pausa' : 'offline'}` : ''}</span>; }) : <span className="peq mut">Ninguém escalado neste horário.</span>}</div></div></div>
    <div className="grade g2">{DIAS_SEM.map((nome, k) => { const d = String(k); return <div key={d} className={'card col' + (d === hoje ? ' esc-hoje' : '')} style={{ gap: 8 }}><div className="linha entre"><b>{nome}</b>{d === hoje && <span className="selo ok">hoje</span>}</div>
      {!(dias[d] || []).length && <span className="peq mut">Sem escala.</span>}
      {(dias[d] || []).map((x, i) => owner && f ? <div key={i} className="linha" style={{ gap: 6, flexWrap: 'nowrap' }}><select className="inp" value={x.uid} onChange={(e) => editar(d, i, 'uid', e.target.value)}><option value="">Atendente…</option>{equipe.map((u) => <option key={u.uid} value={u.uid}>{u.nome}</option>)}</select><input className="inp" type="time" style={{ width: 110 }} value={x.ini} onChange={(e) => editar(d, i, 'ini', e.target.value)} /><input className="inp" type="time" style={{ width: 110 }} value={x.fim} onChange={(e) => editar(d, i, 'fim', e.target.value)} /><button className="btn sec sm" onClick={() => setF({ ...dias, [d]: dias[d].filter((_, j) => j !== i) })}><X size={14} /></button></div>
        : <div key={i} className="linha entre peq"><span className="linha" style={{ gap: 8 }}><Av nome={x.nome} t={26} />{x.nome}</span><b>{x.ini} às {x.fim}</b></div>)}
      {owner && f && <button className="btn sec sm" style={{ alignSelf: 'flex-start' }} onClick={() => setF({ ...dias, [d]: [...(dias[d] || []), { uid: '', nome: '', ini: '08:00', fim: '14:00' }] })}>Adicionar turno</button>}</div>; })}</div>
    {owner && <div className="linha fim">{f ? <><button className="btn sec" onClick={() => setF(null)}>Descartar</button><BotaoAcao acao={async () => { await api('salvarEscala', { dias: f }); toast('Escala salva'); setF(null); }}>Salvar escala</BotaoAcao></> : <button className="btn" onClick={() => setF(JSON.parse(JSON.stringify(esc?.dias || {})))}>Editar escala</button>}</div>}
    {!owner && <span className="peq mut">A escala é montada pelo Admin Master.</span>}
  </div>;
}

/** Chat interno da equipe SOLUTION. Aparece no SOLUTION e no Admin Master. */
export function ChatEquipe() {
  const s = useSessao(), uid = s.user?.uid, toast = useToast(), [t, setT] = useState(''), [env, setEnv] = useState(false), fim = useRef<HTMLDivElement>(null);
  const q = useMemo(() => query(collection(db, 'plataforma', 'equipe', 'chat'), orderBy('em', 'desc'), limit(150)), []);
  const msgs = ((useLista(q, [q]).itens || []) as any[]).slice().reverse();
  useEffect(() => { fim.current?.scrollIntoView({ block: 'nearest' }); }, [msgs.length]);
  const [turno, setTurno] = useState(false);
  const enviar = async () => { const x = t.trim(); if (!x || env) return; setEnv(true); try { await api('enviarChatEquipe', { texto: x, tipo: turno ? 'turno' : 'msg' }); setT(''); setTurno(false); } catch (e: any) { toast(e.message, true); } finally { setEnv(false); } };
  let dia = '';
  return <div className="card sol-chat">
    <div className="sol-chat-cab"><Users size={16} /><b>Chat da equipe</b><span className="peq mut">Só a equipe SOLUTION e o Admin Master veem estas mensagens.</span></div>
    <div className="sol-chat-l">{!msgs.length ? <Vazio icone={<Send />} titulo="Nenhuma mensagem ainda">Combine plantões, avise sobre um problema geral ou peça ajuda a um colega.</Vazio> : msgs.map((m) => {
      const d = new Date(m.em).toLocaleDateString('pt-BR'), novoDia = d !== dia; dia = d; const eu = m.uid === uid;
      return <div key={m.id}>{novoDia && <div className="sol-chat-dia"><span>{d}</span></div>}{m.tipo === 'turno' ? <div className="sol-turno"><CalendarClock size={16} /><div><b>Passagem de turno · {m.nome}</b><small>{hora(m.em)}</small><div style={{ whiteSpace: 'pre-wrap' }}>{m.t}</div></div></div> : <div className={'sol-msg' + (eu ? ' eu' : '')}>{!eu && <Av nome={m.nome} t={30} />}<div className="sol-msg-b"><div className="sol-msg-q"><b>{eu ? 'Você' : m.nome}</b>{m.papel === 'OWNER' && <i>Admin Master</i>}<small>{hora(m.em)}</small></div><div style={{ whiteSpace: 'pre-wrap' }}>{m.t}</div></div></div>}</div>;
    })}<div ref={fim} /></div>
    <div className="sol-chat-in"><button className={'btn sm ' + (turno ? '' : 'sec')} title="A mensagem vai destacada como passagem de turno" onClick={() => { setTurno(!turno); if (!turno && !t) setT('Fila: \nPendências: \nRetornos agendados: \nAtenção: '); }}><CalendarClock size={15} />Passar o turno</button><textarea className="inp" rows={turno ? 4 : 2} placeholder="Mensagem para a equipe (Enter envia · Shift + Enter quebra a linha)" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } }} /><button className="btn" disabled={!t.trim() || env} onClick={enviar}><Send size={15} />Enviar</button></div>
  </div>;
}

/** Saúde das empresas: nota de 0 a 100 juntando chamados, avaliações, risco, atraso na mensalidade, bloqueios e uso. */
function SaudeEmpresas() {
  const [r, setR] = useState<any>(null), [erro, setErro] = useState(''), [f, setF] = useState<'todas' | 'RISCO' | 'ATENCAO' | 'SAUDAVEL'>('todas'), [q, setQ] = useState('');
  const carregar = () => { setR(null); setErro(''); api('saudeEmpresas').then(setR).catch((e: any) => setErro(e.message)); };
  useEffect(carregar, []);
  const itens: any[] = r?.itens || [], cont = (k: string) => itens.filter((x) => x.faixa === k).length;
  const l = itens.filter((x) => (f === 'todas' || x.faixa === f) && (!q || `${x.nome} ${x.codigo} ${x.idEmpresa}`.toLowerCase().includes(q.toLowerCase())));
  const COR: Record<string, [string, string]> = { SAUDAVEL: ['Saudável', '#15803D'], ATENCAO: ['Atenção', '#B45309'], RISCO: ['Em risco', '#B91C1C'] };
  return <div className="col" style={{ maxWidth: 1200 }}>
    <CabSol icone={<HeartPulse />} tom="verde" titulo="Saúde das empresas" sub="Nota de 0 a 100 de cada cliente: chamados e problemas dos últimos 30 dias, avaliações, clientes em risco, mensalidade em atraso, bloqueios e se a loja continua vendendo." acoes={<button className="btn sec" onClick={carregar}>Atualizar</button>} />
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <div className="kpis"><KpiT rotulo="Empresas" valor={r ? itens.length : '…'} icone={<Building2 />} /><KpiT rotulo="Em risco" valor={cont('RISCO')} icone={<ShieldAlert />} tom={cont('RISCO') ? 'erro' : 'neutro'} /><KpiT rotulo="Atenção" valor={cont('ATENCAO')} icone={<AlertTriangle />} tom={cont('ATENCAO') ? 'alerta' : 'neutro'} /><KpiT rotulo="Saudáveis" valor={cont('SAUDAVEL')} icone={<HeartPulse />} tom="ok" /></div>
    <div className="linha entre"><Abas valor={f} aoMudar={setF} opcoes={[{ k: 'todas', t: 'Todas', n: itens.length }, { k: 'RISCO', t: 'Em risco', n: cont('RISCO') }, { k: 'ATENCAO', t: 'Atenção', n: cont('ATENCAO') }, { k: 'SAUDAVEL', t: 'Saudáveis', n: cont('SAUDAVEL') }]} />
      <label className="cs-busca" style={{ minWidth: 260 }}><Search size={16} /><input placeholder="Empresa, código ou ID" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
    {!r ? !erro && <p className="mut">Calculando a saúde de cada empresa…</p> : !l.length ? <div className="card"><Vazio icone={<HeartPulse />} titulo="Nenhuma empresa nesta lista" /></div> :
      <div className="col" style={{ gap: 10 }}>{l.map((x) => <div key={x.tid} className="card saude-it">
        <div className="saude-nota" style={{ ['--c' as any]: COR[x.faixa][1], ['--p' as any]: `${x.nota}%` }}><b>{x.nota}</b><small>{COR[x.faixa][0]}</small></div>
        <div style={{ flex: 1, minWidth: 0 }}><div className="linha entre"><div><b style={{ fontSize: 15.5 }}>{x.nome}</b><div className="peq mut">cód. {x.codigo || '—'}{x.idEmpresa ? ` · ID ${x.idEmpresa}` : ''}{x.responsavel ? ` · ${x.responsavel}` : ''}</div></div>
          <div className="saude-num"><span><b>{x.chamados}</b>chamados</span><span><b>{x.media === null ? '—' : String(x.media).replace('.', ',')}</b>nota</span><span><b>{x.diasSemVenda === null ? '—' : x.diasSemVenda === 0 ? 'hoje' : `${x.diasSemVenda}d`}</b>última venda</span><span><b style={{ color: x.atraso ? '#B91C1C' : undefined }}>{x.atraso ? brl(x.atraso.total) : 'em dia'}</b>mensalidade</span></div></div>
          {x.motivos.length > 0 ? <div className="linha" style={{ gap: 6, marginTop: 8 }}>{x.motivos.map((m: string) => <span key={m} className="selo" style={{ color: COR[x.faixa][1] }}>{m}</span>)}</div> : <div className="peq mut" style={{ marginTop: 6 }}>Nenhum sinal de alerta.</div>}</div></div>)}</div>}
  </div>;
}

// ------------------------------------------------------------------------------------------------ equipe técnica
const PRIO: Record<string, [string, string]> = { BAIXA: ['Baixa', '#64748B'], NORMAL: ['Normal', '#1D4ED8'], ALTA: ['Alta', '#D97706'], URGENTE: ['Urgente', '#B91C1C'] };
const STT: Record<string, [string, string]> = { ABERTO: ['Aguardando a equipe técnica', '#D97706'], RESPONDIDO: ['Respondido', '#1D4ED8'], CONCLUIDO: ['Concluído', '#15803D'] };
/** Prazo de 72 h da equipe técnica: quanto falta, estourado, ou respondido (no prazo ou não). */
function prazoTec(t: any): [string, string] | null {
  if (!t.prazoEm) return null;
  if (t.respondidoTecnicoEm) return t.noPrazo === false ? ['Respondido fora do prazo', '#B45309'] : ['Respondido no prazo', '#15803D'];
  if (t.status === 'CONCLUIDO') return null;
  const h = (t.prazoEm - Date.now()) / 3600e3;
  return h <= 0 ? [`Prazo de 72 h estourado há ${Math.ceil(-h)} h`, '#B91C1C'] : [`Faltam ${h >= 1 ? `${Math.floor(h)} h` : `${Math.ceil(h * 60)} min`} do prazo de 72 h`, h < 12 ? '#B91C1C' : h < 24 ? '#D97706' : '#475569'];
}

const ASSUNTOS_TEC = ['Erro do sistema', 'Dúvida sobre uma regra do sistema', 'Caixa e pagamento', 'Maquininha / TEF', 'Nota fiscal (NFC-e)', 'Estoque e IMEI', 'Venda, troca ou cancelamento', 'Acesso, senha ou autenticador', 'Minhas Metas e comissões', 'Impressora e etiquetas', 'Integração', 'Dados da empresa', 'Financeiro e mensalidade', 'Pedido de melhoria', 'Outro'];
function NovoTecnico({ chamado, sugestao, aoFechar }: { chamado?: any; sugestao?: string; aoFechar: () => void }) {
  const toast = useToast(), [f, setF] = useState({ tipo: '', assunto: chamado ? `Chamado ${chamado.protocolo ? protFmt(chamado.protocolo) : 'em atendimento'}` : '', texto: sugestao ? `O usuário perguntou: “${sugestao}”\n\nMinha dúvida: ` : '', prioridade: 'NORMAL', avisarPessoa: true }), [anexo, setAnexo] = useState<File | null>(null);
  return <Modal titulo="Chamado para a equipe técnica" aoFechar={aoFechar} rodape={<BotaoAcao desabilitado={!f.tipo || (f.tipo === 'Outro' && f.assunto.trim().length < 3) || !f.texto.trim()} acao={async () => { const r: any = await api('abrirChamadoTecnico', { ...f, chamado: chamado?.id, ...(anexo ? { anexo: await lerArquivo(anexo) } : {}) }); toast(`Chamado técnico ${r.numero} aberto`); aoFechar(); }}>Enviar para a equipe técnica</BotaoAcao>}>
    <div className="col"><Aviso>Use quando você não souber responder. A equipe técnica (Admin Master) responde em <b>até 72 horas</b> em <b>Equipe técnica</b>; depois você encaminha a resposta para a pessoa por e-mail.</Aviso>
      <Campo rotulo="Assunto"><select className="inp" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}><option value="">Escolha o assunto…</option>{ASSUNTOS_TEC.map((x) => <option key={x}>{x}</option>)}</select></Campo>
      <div className="grade g2"><Campo rotulo={f.tipo === 'Outro' ? 'Qual assunto?' : 'Complemento (opcional)'}><input className="inp" value={f.assunto} onChange={(e) => setF({ ...f, assunto: e.target.value })} /></Campo>
        <Campo rotulo="Prioridade"><select className="inp" value={f.prioridade} onChange={(e) => setF({ ...f, prioridade: e.target.value })}>{Object.entries(PRIO).map(([k, [n]]) => <option key={k} value={k}>{n}</option>)}</select></Campo></div>
      <Campo rotulo="Descreva a dúvida"><textarea className="inp" rows={6} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} /></Campo>
      <label className="btn sec sm" style={{ alignSelf: 'flex-start' }}><Paperclip size={14} />{anexo ? anexo.name : 'Anexar arquivo (até 5 MB)'}<input type="file" hidden accept={ACEITA} onChange={(e) => setAnexo(e.target.files?.[0] || null)} /></label>
      {chamado && <><label className="linha"><input type="checkbox" checked={f.avisarPessoa} onChange={(e) => setF({ ...f, avisarPessoa: e.target.checked })} /> Avisar {String(chamado.nome).split(' ')[0]} no chat: prazo de até 72 horas e resposta por e-mail</label>
        <span className="peq mut">Vinculado ao protocolo {protFmt(chamado.protocolo)} · {chamado.empresaNome}. Fica uma nota interna no atendimento.</span></>}</div>
  </Modal>;
}

/** Lista e conversa dos chamados técnicos. No Admin Master (OWNER) é a visão da equipe técnica. */
export function ChamadosTecnicos({ itens, sel, setSel, compacto = false }: { itens: any[]; sel: string | null; setSel: (x: string | null) => void; compacto?: boolean }) {
  const s = useSessao(), tecnico = s.plat === 'OWNER' && PORTAL !== 'suporte', [st, setSt] = useState('abertos'), [novo, setNovo] = useState(false), [cons, setCons] = useState(false);
  const agoraMs = Date.now(), semResp = (t: any) => t.status !== 'CONCLUIDO' && !t.respondidoTecnicoEm && t.prazoEm;
  const vencidos = itens.filter((t) => semResp(t) && t.prazoEm <= agoraMs), vencendo = itens.filter((t) => semResp(t) && t.prazoEm > agoraMs && t.prazoEm - agoraMs <= 12 * 3600e3);
  const l = itens.filter((t) => (st === 'vencidos' ? vencidos.includes(t) : st === 'abertos' ? t.status !== 'CONCLUIDO' : st === 'fim' ? t.status === 'CONCLUIDO' : true) && (tecnico || st !== 'meus' || t.criadoPor?.uid === s.user?.uid));
  const atual = itens.find((t) => t.id === sel);
  // na janela do Admin Master já abre o primeiro chamado em aberto
  useEffect(() => { if (compacto && !sel && l.length) setSel(l[0].id); }, [compacto, l.length]);
  const nAb = itens.filter((t) => t.status !== 'CONCLUIDO').length, nNovo = itens.filter((t) => (tecnico ? t.naoLidoTecnico : t.naoLidoSuporte)).length, nFim = itens.filter((t) => t.status === 'CONCLUIDO').length;
  return <div className={'cs-tec' + (compacto ? ' compacto' : '')}>
    <div className="col" style={{ minWidth: 0 }}>
      {compacto ? <div className="cs-tec-res"><span className={nAb ? 'al' : ''}><Wrench size={14} /><b>{nAb}</b> em aberto</span><span className={nNovo ? 'er' : ''}><Mail size={14} /><b>{nNovo}</b> sem leitura</span>{vencidos.length > 0 && <span className="er"><AlarmClock size={14} /><b>{vencidos.length}</b> com prazo vencido</span>}<span className="okk"><Check size={14} /><b>{nFim}</b> concluídos</span></div> : <>
      <CabSol icone={<Wrench />} tom="ambar" titulo={tecnico ? 'Chamados técnicos' : 'Equipe técnica'} sub={tecnico ? 'Dúvidas que a equipe SOLUTION encaminhou para você. Prazo de resposta: 72 horas.' : 'Dúvidas que o SOLUTION não resolveu e foram para a equipe técnica (Admin Master). Prazo: 72 horas, com resposta também por e-mail.'} />
      <div className="linha" style={{ gap: 8, justifyContent: 'flex-end' }}><button className="btn sec" onClick={() => setCons(true)}><Search size={15} />Consultar chamados técnicos</button>{!tecnico && <button className="btn" onClick={() => setNovo(true)}><Wrench size={15} />Novo chamado técnico</button>}</div>
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }}><KpiT rotulo="Em aberto" valor={itens.filter((t) => t.status !== 'CONCLUIDO').length} icone={<Wrench />} tom={itens.some((t) => t.status !== 'CONCLUIDO') ? 'alerta' : 'neutro'} />
        <KpiT rotulo="Sem leitura" valor={itens.filter((t) => (tecnico ? t.naoLidoTecnico : t.naoLidoSuporte)).length} icone={<Mail />} tom={itens.some((t) => (tecnico ? t.naoLidoTecnico : t.naoLidoSuporte)) ? 'erro' : 'neutro'} />
        <KpiT rotulo="Concluídos" valor={itens.filter((t) => t.status === 'CONCLUIDO').length} icone={<Check />} tom="ok" /></div></>}
      {!compacto && (vencidos.length > 0 || vencendo.length > 0) && <Aviso tipo={vencidos.length ? 'erro' : 'alerta'}>{vencidos.length > 0 && <><b>{vencidos.length} {vencidos.length > 1 ? 'chamados técnicos passaram' : 'chamado técnico passou'} do prazo de 72 h</b> sem resposta da equipe técnica. </>}{vencendo.length > 0 && <>{vencendo.length} {vencendo.length > 1 ? 'vencem' : 'vence'} em menos de 12 h. </>}O Admin Master também recebe um aviso por e-mail, uma vez por chamado.</Aviso>}
      <Abas valor={st} aoMudar={setSt} opcoes={[{ k: 'abertos', t: 'Em aberto', n: itens.filter((t) => t.status !== 'CONCLUIDO').length }, ...(vencidos.length || st === 'vencidos' ? [{ k: 'vencidos', t: 'Prazo vencido', n: vencidos.length }] : []), ...(tecnico ? [] : [{ k: 'meus', t: 'Meus' }]), { k: 'fim', t: 'Concluídos' }, { k: 'todos', t: 'Todos', n: itens.length }]} />
      {!l.length ? <div className="card"><Vazio icone={<Wrench />} titulo="Nenhum chamado técnico nesta lista">Quando a equipe SOLUTION não souber responder, a dúvida chega aqui.</Vazio></div> : <div className="cs-tec-l">{l.map((t) => { const novo = tecnico ? t.naoLidoTecnico : t.naoLidoSuporte && t.criadoPor?.uid === s.user?.uid;
        return <button key={t.id} className={'cs-tec-i' + (sel === t.id ? ' on' : '') + (novo ? ' novo' : '')} style={{ borderLeft: `4px solid ${PRIO[t.prioridade]?.[1] || '#CBD5E1'}` }} onClick={() => setSel(t.id)}>
          <div className="linha entre" style={{ flexWrap: 'nowrap' }}><b>{t.numero} · {t.assunto}</b><small>{hora(t.atualizadoEm)}</small></div>
          <span className="peq mut">{t.criadoPor?.nome} ({t.criadoPor?.matricula}){t.protocolo ? ` · protocolo ${protFmt(t.protocolo)} · ${t.empresaNome}` : ''}</span>
          <span className="linha" style={{ gap: 5 }}><i className="cs-tag" style={{ color: PRIO[t.prioridade]?.[1] }}>{PRIO[t.prioridade]?.[0]}</i><i className="cs-tag" style={{ color: STT[t.status]?.[1] }}>{STT[t.status]?.[0]}</i>{(() => { const pz = prazoTec(t); return pz && <i className="cs-tag" style={{ color: pz[1] }}>{pz[0]}</i>; })()}{t.encaminhado && <i className="cs-tag" style={{ color: '#15803D' }}>Encaminhado à pessoa</i>}{t.repeteDe && <i className="cs-tag" style={{ color: '#B45309' }}>Repete {t.repeteDe.numero}</i>}{t.repetidos?.length > 0 && <i className="cs-tag" style={{ color: '#B45309' }}>Repetido {t.repetidos.length}x</i>}</span></button>; })}</div>}
    </div>
    {atual ? <ConversaTecnica t={atual} tecnico={tecnico} itens={itens} /> : <div className="cs-vazio card"><Wrench size={40} /><b>Selecione um chamado técnico</b></div>}
    {novo && <NovoTecnico aoFechar={() => setNovo(false)} />}
    {cons && <ConsultaTecnicos itens={itens} abrir={(id) => { setCons(false); setSt('todos'); setSel(id); }} aoFechar={() => setCons(false)} />}
  </div>;
}

/** Consulta dos chamados técnicos: filtros, números do período e exportação. */
function ConsultaTecnicos({ itens, abrir, aoFechar }: { itens: any[]; abrir: (id: string) => void; aoFechar: () => void }) {
  const [q, setQ] = useState(''), [st, setSt] = useState(''), [pr, setPr] = useState(''), [at, setAt] = useState(''), [dias, setDias] = useState(30), [ver, setVer] = useState<any>(null);
  const nrm = (x: string) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const atendentes = [...new Map(itens.map((t) => [t.criadoPor?.uid, t.criadoPor?.nome])).entries()].filter(([u]) => u).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  const l = itens.filter((t) => (!dias || t.criadoEm >= Date.now() - dias * 864e5) && (!st || t.status === st) && (!pr || t.prioridade === pr) && (!at || t.criadoPor?.uid === at)
    && (!q.trim() || nrm(`${t.numero} ${t.assunto} ${t.protocolo} ${protFmt(t.protocolo)} ${t.empresaNome} ${t.empresaCodigo} ${t.criadoPor?.nome} ${t.criadoPor?.matricula} ${(t.msgs || []).map((m: any) => m.t).join(' ')}`).includes(nrm(q.trim()))))
    .sort((a, b) => b.criadoEm - a.criadoEm);
  const resp = l.filter((t) => t.respondidoTecnicoEm), noPrazo = resp.filter((t) => t.noPrazo !== false).length;
  const causas = Object.entries(l.reduce((m: Record<string, number>, t) => { if (t.causa?.tipo) m[t.causa.tipo] = (m[t.causa.tipo] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]), nRep = l.filter((t) => t.repeteDe).length;
  const medH = resp.length ? resp.reduce((a, t) => a + (t.respondidoTecnicoEm - t.criadoEm), 0) / resp.length / 3600e3 : 0;
  const conc = l.filter((t) => t.status === 'CONCLUIDO' && t.concluidoEm && t.concluidoEm >= t.criadoEm), solH = conc.length ? conc.reduce((a, t) => a + (t.concluidoEm - t.criadoEm), 0) / conc.length / 3600e3 : 0;
  const horas = (h: number) => h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toFixed(1).replace('.', ',')} h` : `${(h / 24).toFixed(1).replace('.', ',')} dias`;
  const csv = () => { const c = (x: any) => `"${String(x ?? '').replace(/"/g, '""')}"`; const linhas = [['Número', 'Assunto', 'Prioridade', 'Situação', 'Aberto em', 'Respondido em', 'Concluído em', 'Atendente', 'Matrícula', 'Protocolo', 'Empresa', 'Causa', 'Repete o chamado'].map(c).join(';'),
    ...l.map((t) => [t.numero, t.assunto, PRIO[t.prioridade]?.[0], STT[t.status]?.[0], fmtData(t.criadoEm).slice(0, 17), t.respondidoTecnicoEm ? fmtData(t.respondidoTecnicoEm).slice(0, 17) : '', t.concluidoEm ? fmtData(t.concluidoEm).slice(0, 17) : '', t.criadoPor?.nome, t.criadoPor?.matricula, protFmt(t.protocolo), t.empresaNome, t.causa ? `${t.causa.tipo}${t.causa.texto ? `: ${t.causa.texto}` : ''}` : '', t.repeteDe?.numero || ''].map(c).join(';'))];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + linhas.join('\n')], { type: 'text/csv;charset=utf-8' })); a.download = `chamados-tecnicos-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); };
  if (ver) return <Modal xl titulo={`${ver.numero} · ${ver.assunto}`} sub={`${ver.criadoPor?.nome} (${ver.criadoPor?.matricula}) · ${fmtData(ver.criadoEm).slice(0, 17)}${ver.protocolo ? ` · protocolo ${protFmt(ver.protocolo)} · ${ver.empresaNome}` : ''}`} icone={<Wrench />} aoFechar={() => setVer(null)}
    rodape={<div className="linha entre" style={{ width: '100%' }}><button className="btn sec" onClick={() => setVer(null)}>Voltar à consulta</button><button className="btn" onClick={() => abrir(ver.id)}>Abrir o chamado</button></div>}>
    <div className="conv-msgs">{(ver.msgs || []).map((m: any, k: number) => m.de === 'sistema' ? <div key={k} className="cs-dia" style={{ whiteSpace: 'pre-wrap' }}>{m.t}</div> : <div key={k} className={'conv-m ' + (m.de === 'tecnico' ? 'atendente' : 'user')}><div className="conv-q"><b>{m.por}</b><small>{fmtData(m.em).slice(0, 17)}</small></div><div style={{ whiteSpace: 'pre-wrap' }}><TextoMsg t={m.t} /></div></div>)}</div></Modal>;
  return <Modal xl titulo="Consultar chamados técnicos" sub="Todos os chamados enviados à equipe técnica, com a conversa completa" icone={<Search />} aoFechar={aoFechar} rodape={<button className="btn sec" disabled={!l.length} onClick={csv}><FileDown size={15} />Exportar planilha (CSV)</button>}>
    <div className="col">
      <div className="linha" style={{ gap: 8 }}><input className="inp" style={{ flex: '1 1 260px' }} autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Número TEC, assunto, protocolo, empresa, atendente ou texto da conversa" />
        <select className="inp" style={{ width: 'auto' }} value={dias} onChange={(e) => setDias(Number(e.target.value))}><option value={7}>Últimos 7 dias</option><option value={30}>Últimos 30 dias</option><option value={90}>Últimos 90 dias</option><option value={0}>Todo o período</option></select>
        <select className="inp" style={{ width: 'auto' }} value={st} onChange={(e) => setSt(e.target.value)}><option value="">Todas as situações</option>{Object.entries(STT).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
        <select className="inp" style={{ width: 'auto' }} value={pr} onChange={(e) => setPr(e.target.value)}><option value="">Todas as prioridades</option>{Object.entries(PRIO).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
        <select className="inp" style={{ width: 'auto' }} value={at} onChange={(e) => setAt(e.target.value)}><option value="">Todos os atendentes</option>{atendentes.map(([u, n]) => <option key={u} value={u}>{n}</option>)}</select></div>
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}><KpiT rotulo="Chamados" valor={l.length} icone={<Wrench />} /><KpiT rotulo="Em aberto" valor={l.filter((t) => t.status !== 'CONCLUIDO').length} icone={<Clock />} tom={l.some((t) => t.status !== 'CONCLUIDO') ? 'alerta' : 'neutro'} />
        <KpiT rotulo="Respondidos no prazo" valor={resp.length ? `${Math.round((noPrazo / resp.length) * 100)}%` : '—'} icone={<Check />} tom="ok" /><KpiT rotulo="Tempo médio de resposta" valor={resp.length ? (medH < 1 ? `${Math.round(medH * 60)} min` : `${medH.toFixed(1).replace('.', ',')} h`) : '—'} icone={<AlarmClock />} /><KpiT rotulo="Tempo médio de solução" valor={conc.length ? horas(solH) : '—'} icone={<CheckCircle2 />} /></div>
      {(causas.length > 0 || nRep > 0) && <div className="card peq" style={{ padding: 10 }}><b>Causas mais comuns no período:</b> {causas.length ? causas.slice(0, 5).map(([k, n]) => `${k} (${n})`).join(' · ') : 'nenhuma informada ainda'}{nRep > 0 && <> · <b>{nRep}</b> {nRep > 1 ? 'chamados repetiram' : 'chamado repetiu'} um problema anterior</>}</div>}
      {!l.length ? <div className="card"><Vazio icone={<Search />} titulo="Nenhum chamado técnico encontrado">Mude os filtros ou o período.</Vazio></div> : <div className="rolagem"><table className="tab"><thead><tr><th>Chamado</th><th>Atendente</th><th>Empresa</th><th>Prioridade</th><th>Situação</th><th>Aberto</th><th>Resposta</th><th /></tr></thead><tbody>
        {l.map((t) => <tr key={t.id}><td><b className="mono">{t.numero}</b><div className="peq">{t.assunto}</div></td><td className="peq">{t.criadoPor?.nome}<div className="mut">{t.criadoPor?.matricula}</div></td><td className="peq">{t.empresaNome || '—'}{t.protocolo && <div className="mut mono">{protFmt(t.protocolo)}</div>}</td>
          <td><b className="peq" style={{ color: PRIO[t.prioridade]?.[1] }}>{PRIO[t.prioridade]?.[0]}</b></td><td><span className="cs-st" style={{ color: STT[t.status]?.[1], background: (STT[t.status]?.[1] || '#64748B') + '18' }}>{STT[t.status]?.[0]}</span></td>
          <td className="peq">{fmtData(t.criadoEm).slice(0, 17)}</td><td className="peq">{t.respondidoTecnicoEm ? <>{fmtData(t.respondidoTecnicoEm).slice(0, 17)}{t.noPrazo === false && <div style={{ color: '#B91C1C' }}>fora do prazo</div>}</> : <span className="mut">aguardando</span>}</td>
          <td><div className="linha" style={{ gap: 6, flexWrap: 'nowrap' }}><button className="btn sec sm" onClick={() => setVer(t)}>Ver conversa</button><button className="btn sm" onClick={() => abrir(t.id)}>Abrir</button></div></td></tr>)}
      </tbody></table></div>}
      <span className="peq mut">Mostra os 200 chamados técnicos mais recentes. Para um mais antigo, procure pelo número TEC em Procurar chamado.</span></div></Modal>;
}

const CAUSAS_TEC = ['Erro do sistema', 'Configuração da empresa', 'Uso ou treinamento', 'Integração externa', 'Dúvida de regra do sistema', 'Pedido de melhoria', 'Não identificada', 'Outro'];
const COMUNS_TEC = ['chamado', 'tecnico', 'sistema', 'pessoa', 'cliente', 'empresa', 'minha', 'duvida', 'quando', 'esta', 'para', 'como', 'porque', 'mais', 'usuario', 'perguntou'];
const palavrasTec = (x: string) => new Set(String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !COMUNS_TEC.includes(w)));
/** Chamados técnicos anteriores parecidos com este: mesmas palavras no assunto e na dúvida, mesmo tipo de assunto, mesma empresa. */
function parecidosTec(t: any, itens: any[]) {
  const txt = (x: any) => `${x.assunto} ${(x.msgs || []).find((m: any) => m.de === 'suporte')?.t || ''}`, base = palavrasTec(txt(t)), tipo = String(t.assunto || '').split(' · ')[0];
  return itens.filter((o) => o.id !== t.id && (o.criadoEm || 0) <= (t.criadoEm || 0)).map((o) => {
    const p = palavrasTec(txt(o)); let n = 0; base.forEach((w) => { if (p.has(w)) n++; });
    if (String(o.assunto || '').split(' · ')[0] === tipo) n++; if (t.empresaCodigo && o.empresaCodigo === t.empresaCodigo) n += 2;
    return { o, n };
  }).filter((x) => x.n >= 3).sort((a, b) => b.n - a.n).slice(0, 5).map((x) => x.o);
}
/** Concluir o chamado técnico: pede a causa raiz e se é repetição de um chamado anterior. */
function ConcluirTecnico({ t, itens, tecnico, aoFechar, aoConcluido }: { t: any; itens: any[]; tecnico: boolean; aoFechar: () => void; aoConcluido: (artigo: boolean) => void }) {
  const toast = useToast(), [tipo, setTipo] = useState(''), [det, setDet] = useState(''), [rep, setRep] = useState(''), [num, setNum] = useState('');
  const parecidos = useMemo(() => parecidosTec(t, itens), [t.id, itens.length]);
  const alvo = num.trim().toUpperCase().replace(/^(?:TEC-?)?(\d+)$/, (_x: string, d: string) => `TEC-${d.padStart(5, '0')}`);
  const porNumero = num.trim() ? itens.find((o) => o.id !== t.id && String(o.numero).toUpperCase() === alvo) : null;
  const repeteDe = rep === 'outro' ? porNumero?.id || '' : rep, respTec = [...(t.msgs || [])].reverse().find((m: any) => m.de === 'tecnico');
  return <Modal titulo="Concluir o chamado técnico" sub={`${t.numero} · ${t.assunto}`} icone={<Check />} tom="ok" aoFechar={aoFechar} rodape={<BotaoAcao classe="btn cs-ok" desabilitado={!tipo || (rep === 'outro' && !porNumero)} acao={async () => {
      const r: any = await api('responderChamadoTecnico', { id: t.id, concluir: true, comoSuporte: !tecnico, causa: { tipo, texto: det.trim() }, ...(repeteDe ? { repeteDe } : {}) });
      const au = r?.auto || {}; const env = [au.pessoa && `pessoa (${au.pessoa})`, au.atendente && `atendente (${au.atendente})`].filter(Boolean);
      toast(env.length ? `Concluído. E-mail enviado para: ${env.join(' e ')}` : 'Chamado técnico concluído'); if (au.avisos?.length) toast(au.avisos.join(' · '), true);
      aoConcluido(tecnico && !!respTec && !t.artigoId); }}><Check size={15} />Concluir</BotaoAcao>}>
    <div className="col">
      <Aviso>A solução vai sozinha por e-mail para a pessoa (se ainda não foi encaminhada) e o retorno vai para o atendente. Depois de concluído, ninguém manda mais mensagens nele.</Aviso>
      <Campo rotulo="Causa raiz"><select className="inp" value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Escolha o que causou o problema…</option>{CAUSAS_TEC.map((x) => <option key={x}>{x}</option>)}</select></Campo>
      <Campo rotulo="Detalhe da causa (opcional)" dica="Ex.: produto cadastrado sem NCM; impressora sem o driver certo."><input className="inp" maxLength={300} value={det} onChange={(e) => setDet(e.target.value)} /></Campo>
      <Campo rotulo="É repetição de um chamado técnico anterior?"><div className="col" style={{ gap: 6 }}>
        <label className="linha"><input type="radio" checked={!rep} onChange={() => setRep('')} /> Não é repetição</label>
        {parecidos.map((o: any) => <label key={o.id} className="linha"><input type="radio" checked={rep === o.id} onChange={() => setRep(o.id)} /> <span><b className="mono">{o.numero}</b> · {o.assunto} <span className="peq mut">({fmtData(o.criadoEm).slice(0, 10)}{o.empresaNome ? ` · ${o.empresaNome}` : ''}{o.causa ? ` · causa: ${o.causa.tipo}` : ''})</span></span></label>)}
        <label className="linha"><input type="radio" checked={rep === 'outro'} onChange={() => setRep('outro')} /> Outro chamado: <input className="inp" style={{ width: 150 }} placeholder="TEC-00012" value={num} onChange={(e) => { setNum(e.target.value); setRep('outro'); }} /></label>
        {rep === 'outro' && num.trim() && !porNumero && <span className="peq" style={{ color: '#B91C1C' }}>Não achei esse número entre os chamados técnicos recentes.</span>}
        {!parecidos.length && <span className="peq mut">Nenhum chamado parecido entre os recentes.</span>}
      </div></Campo>
    </div></Modal>;
}

function ConversaTecnica({ t, tecnico, itens = [] }: { t: any; tecnico: boolean; itens?: any[] }) {
  const toast = useToast(), [txt, setTxt] = useState(''), [anexo, setAnexo] = useState<File | null>(null), [oc, setOc] = useState(false), corpo = useRef<HTMLDivElement>(null), [enc, setEnc] = useState<string | null>(null), [novoT, setNovoT] = useState(false);
  const s = useSessao(), podeEncaminhar = !!t.chamadoId && (s.plat === 'OWNER' || t.criadoPor?.uid === s.user?.uid), respTec = [...(t.msgs || [])].reverse().find((m: any) => m.de === 'tecnico'), pz = prazoTec(t);
  useEffect(() => { if ((tecnico && t.naoLidoTecnico) || (!tecnico && t.naoLidoSuporte)) api('lerChamadoTecnico', { id: t.id }).catch(() => null); }, [t.id, t.naoLidoTecnico, t.naoLidoSuporte]);
  useEffect(() => { if (corpo.current) corpo.current.scrollTop = corpo.current.scrollHeight; }, [t.msgs?.length, t.id]);
  const enviar = async (extra: any = {}) => { setOc(true); try { await api('responderChamadoTecnico', { id: t.id, texto: txt, comoSuporte: !tecnico, ...extra, ...(anexo ? { anexo: await lerArquivo(anexo) } : {}) }); setTxt(''); setAnexo(null); } catch (e: any) { toast(e.message, true); } finally { setOc(false); } };
  const [ferr, setFerr] = useState(''), chDoc = useDoc(t.chamadoId ? doc(db, 'suporteChamados', t.chamadoId) : null, [t.chamadoId]), chPapel = chDoc?.papel || '';
  useEffect(() => { if (ferr !== 'copiar') return; navigator.clipboard?.writeText(`${t.numero} · ${t.assunto}\nProtocolo ${protFmt(t.protocolo)} · ${t.empresaNome} (cód. ${t.empresaCodigo})\nAtendente: ${t.criadoPor?.nome} (${t.criadoPor?.matricula})${chDoc ? `\nPessoa: ${chDoc.nome} (${PAPEL[chDoc.papel] || chDoc.papel})` : ''}${t.diagnostico ? `\nRobô: ${t.diagnostico.resumo}` : ''}`); toast('Resumo do caso copiado'); setFerr(''); }, [ferr]);
  return <div className="card cs-tec-c tec2">
    <div className="tec2-cab"><div className="tec2-acoes">{podeEncaminhar && respTec && <button className={'btn sm ' + (t.encaminhado ? 'sec' : '')} onClick={() => setEnc(t.encaminhado?.texto || respTec.t)}><Send size={14} />{t.encaminhado ? 'Encaminhar de novo' : 'Encaminhar'}</button>}
        {tecnico && <MenuFerramentas t={t} chPapel={chPapel} abrir={setFerr} />}
        {t.status !== 'CONCLUIDO' ? <button className="btn sm cs-ok" onClick={() => setFerr('concluir')}><Check size={14} />Concluir</button> : <span className="selo ok">Concluído{t.concluidoPor ? ` por ${t.concluidoPor}` : ''}</span>}</div><div className="tec2-tit"><b>{t.numero} · {t.assunto}</b><div className="peq mut">{t.criadoPor?.nome} · matrícula {t.criadoPor?.matricula} · {fmtData(t.criadoEm)}{t.protocolo ? ` · protocolo ${protFmt(t.protocolo)} (${t.empresaNome}, cód. ${t.empresaCodigo})` : ''}</div><div className="tec2-chips">{pz && <span style={{ color: pz[1] }}><Clock size={13} />{pz[0]}{t.prazoEm ? ` · até ${fmtData(t.prazoEm).slice(0, 16)}` : ''}</span>}
      {t.encaminhado ? <span style={{ color: '#15803D' }}><Check size={13} />Encaminhada à pessoa por {t.encaminhado.por}{t.encaminhado.email ? ` (${t.encaminhado.email})` : ''}</span> : podeEncaminhar && respTec ? <span style={{ color: '#B45309' }}><Send size={13} />Resposta pronta: falta encaminhar à pessoa</span> : null}
      {t.causa && <span style={{ color: '#475569' }}><Tag size={13} />Causa: {t.causa.tipo}{t.causa.texto ? ` · ${t.causa.texto}` : ''}</span>}
      {t.repeteDe && <span style={{ color: '#B45309' }}><History size={13} />Repete o {t.repeteDe.numero}</span>}
      {t.repetidos?.length > 0 && <span style={{ color: '#B45309' }}><History size={13} />Voltou a acontecer {t.repetidos.length} {t.repetidos.length > 1 ? 'vezes' : 'vez'}: {t.repetidos.map((x: any) => x.numero).join(', ')}</span>}
      {t.diagnostico && <span style={{ color: (t.diagnostico.itens || []).some((i: any) => i.status === 'erro') ? '#B91C1C' : '#15803D' }}><Cpu size={13} />Robô: {t.diagnostico.resumo}</span>}</div></div>
      </div>
    {ferr === 'concluir' && <ConcluirTecnico t={t} itens={itens} tecnico={tecnico} aoFechar={() => setFerr('')} aoConcluido={(artigo) => setFerr(artigo ? 'artigo' : '')} />}
    {ferr === 'robo' && <Modal larga titulo="Robô de diagnóstico" sub={`${t.numero} · pessoa do atendimento ${protFmt(t.protocolo)}`} icone={<Cpu />} aoFechar={() => setFerr('')}><FerramentasDoTecnico t={t} /></Modal>}
    {['senha', 'qr', 'links', 'evidencias'].includes(ferr) && <ModalEmailTecnico t={t} tipo={ferr} aoFechar={() => setFerr('')} />}
    {ferr === 'reset' && <Modal titulo="Resetar o sistema da pessoa" sub={chDoc ? `${chDoc.nome} · ${PAPEL[chDoc.papel] || chDoc.papel}` : t.numero} icone={<RefreshCw />} tom="erro" aoFechar={() => setFerr('')} rodape={<BotaoAcao classe="btn perigo" acao={async () => { await api('resetarSistemaUsuario', { chamadoId: t.chamadoId, motivo: `Reset pela equipe técnica (${t.numero})` }); toast('Sistema resetado'); setFerr(''); }}>Resetar agora</BotaoAcao>}>
      <span>Desconecta a pessoa de todos os aparelhos, limpa os dados guardados no navegador e no app e destrava as tentativas erradas. Não apaga vendas, caixa, cadastro nem senha.</span></Modal>}
    {ferr === 'erros' && <ErrosAoVivo t={t} aoUsar={(x) => { setTxt((v) => (v ? v + '\n\n' : '') + x); setFerr(''); }} aoFechar={() => setFerr('')} />}
    {ferr === 'modelos' && <ModelosTecnico t={t} c={chDoc} aoUsar={(x) => { setTxt(x); setFerr(''); }} aoFechar={() => setFerr('')} />}
    {ferr === 'artigo' && <Modal titulo="Criar artigo com a solução" sub="Base de conhecimento do SOLUTION" icone={<BookOpen />} aoFechar={() => setFerr('')} rodape={<BotaoAcao acao={async () => { const r: any = await api('artigoDaSolucao', { id: t.id }); toast(`Artigo criado: ${r.titulo}`); setFerr(''); }}><Sparkles size={15} />Criar artigo</BotaoAcao>}>
      <div className="col"><span>A IA transforma a resposta da equipe técnica em um passo a passo curto, sem nomes nem dados de clientes, e publica na base de conhecimento.</span><span className="peq mut">O assistente do chat passa a usar o artigo nas próximas dúvidas iguais. Dá para editar ou colocar prints depois, em Base de conhecimento.</span>{t.artigoId && <Aviso>Este chamado já gerou um artigo. Criar de novo faz outro.</Aviso>}</div></Modal>}
    {ferr === 'comunicado' && <ComunicadoTecnico t={t} aoFechar={() => setFerr('')} />}
    {ferr === 'ordem' && chDoc && <Modal xl titulo="Ordem da venda" sub={`${chDoc.empresaNome} · consulta registrada na auditoria da empresa`} icone={<FileText />} aoFechar={() => setFerr('')}><OrdemPainel c={{ ...chDoc, id: t.chamadoId }} /></Modal>}
    {ferr === 'empresa' && <EmpresaTecnico t={t} aoFechar={() => setFerr('')} />}
    {['acesso', 'destravar', 'sessoes'].includes(ferr) && <PessoaTecnico t={t} aba={ferr as 'acesso'} aoFechar={() => setFerr('')} />}
    {ferr === 'reenvio' && <ReenvioTecnico t={t} aoFechar={() => setFerr('')} />}
    {ferr === 'resetsol' && <ResetSolutionTecnico t={t} aoFechar={() => setFerr('')} />}
    {ferr === 'caixa' && <CaixaTecnico t={t} aoFechar={() => setFerr('')} />}
    {ferr === 'venda' && <VendaTecnico t={t} aoFechar={() => setFerr('')} />}
    {ferr === 'fiscal' && <FiscalTecnico t={t} aoUsar={(x) => { setTxt((v) => (v ? v + '\n\n' : '') + x); setFerr(''); }} aoFechar={() => setFerr('')} />}
    {ferr === 'linha' && <LinhaTempoTecnico t={t} aoFechar={() => setFerr('')} />}
    {ferr === 'copiloto' && <CopilotoTecnico t={t} inicial={txt} aoEnviado={() => setTxt('')} aoFechar={() => setFerr('')} />}
    {t.pedidoQr && <div className="cs-risco ret" style={{ margin: 0 }}><KeyRound size={18} /><div><b>Pedido de QR Code novo do Google Autenticador</b><span>Enviar para <b>{t.pedidoQr.email}</b> (e-mail que a pessoa informou ao SOLUTION{t.pedidoQr.pedidoPor ? `, pedido por ${t.pedidoQr.pedidoPor}` : ''}).{t.pedidoQr.enviadoEm ? ` Enviado em ${fmtData(t.pedidoQr.enviadoEm).slice(0, 16)}.` : ''}</span></div>
      {tecnico && <BotaoAcao classe="btn sm" confirmar={`Enviar o QR Code novo do autenticador para ${t.pedidoQr.email}? O link vale 24 horas e o código antigo continua até o novo ser usado.`} acao={async () => { const r: any = await api('enviarNovoAutenticador', { tecnicoId: t.id, motivo: `Pedido do SOLUTION no ${t.numero}; e-mail informado pela pessoa no atendimento ${protFmt(t.protocolo)}` }); toast(`QR Code enviado para ${r.email}`); }}><Send size={14} />{t.pedidoQr.enviadoEm ? 'Enviar de novo' : 'Enviar QR Code'}</BotaoAcao>}</div>}
    {enc !== null && <Modal titulo="Encaminhar a resposta para a pessoa" aoFechar={() => setEnc(null)} rodape={<BotaoAcao desabilitado={enc.trim().length < 3} acao={async () => { const r: any = await api('encaminharRespostaTecnico', { id: t.id, texto: enc }); toast(r.emailEnviado ? `Resposta enviada para ${r.email}` : 'Resposta enviada pelo sistema'); if (r.emailErro) toast(r.emailErro, true); setEnc(null); }}><Send size={15} />Enviar para a pessoa</BotaoAcao>}>
      <div className="col"><span className="mut">Revise o texto (escreva de um jeito simples para a pessoa). Ela recebe por e-mail (Brevo), recebe o aviso no sistema e, se o chat ainda estiver aberto, a mensagem aparece lá também.</span>
        <textarea className="inp" rows={8} value={enc} onChange={(e) => setEnc(e.target.value)} /></div></Modal>}
    <div className="cs-msgs tec2-msgs" ref={corpo}>{(t.msgs || []).map((m: any, i: number) => { if (m.de === 'sistema') return <div key={i} className="cs-dia" style={{ whiteSpace: 'pre-wrap' }}>{m.t}</div>; const meu = tecnico ? m.de === 'tecnico' : m.de === 'suporte';
      return <div key={i} className={'cs-msg ' + (meu ? 'eu' : 'ele')}><small className="cs-por">{m.por}</small>{m.t && !(m.arquivo && m.t === `Arquivo: ${m.arquivo.nome}`) && <div className="cs-txt"><TextoMsg t={m.t} /></div>}
        {m.arquivo && <ChipArquivo a={m.arquivo} baixar={() => baixarArquivo({ tecnico: t.id, arquivo: m.arquivo.id })} />}<small className="cs-h">{fmtData(m.em).slice(0, 16)}</small></div>; })}</div>
    {t.status === 'CONCLUIDO' ? <div className="cs-aviso" style={{ margin: 0 }}>Chamado técnico concluído{t.concluidoEm ? ` em ${fmtData(t.concluidoEm).slice(0, 16)}` : ''}: não recebe mais mensagens. Para outra dúvida, abra um novo chamado técnico.{!tecnico && <button className="btn sm" style={{ marginLeft: 8 }} onClick={() => setNovoT(true)}><Wrench size={14} />Novo chamado técnico</button>}</div> : <>
    {anexo && <div className="cs-anexo"><Paperclip size={14} />{anexo.name}<button onClick={() => setAnexo(null)}><X size={14} /></button></div>}
    <div className="cs-comp-l" style={{ border: '1px solid var(--linha)', borderRadius: 12, padding: 6, flexWrap: 'wrap' }}>
      {tecnico && <div className="tec2-comp-bt"><BotaoAcao classe="tb ia" acao={async () => { const r: any = await api('iaTecnico', { id: t.id }); if (r.aviso) toast(r.aviso, !r.texto); if (r.texto) setTxt(r.texto); }}><Sparkles size={14} />Sugerir com IA</BotaoAcao><button className="tb ia" onClick={() => setFerr('copiloto')}><IcIA size={14} />Copiloto</button><button className="tb" onClick={() => setFerr('modelos')}><MessageSquareText size={14} />Modelos</button></div>}
      <textarea rows={2} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={tecnico ? 'Resposta da equipe técnica para o atendente…' : 'Complemente a dúvida…'} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (txt.trim() || anexo) enviar(); } }} />
      <label className="cs-ic" title="Anexar arquivo"><Paperclip size={18} /><input type="file" hidden accept={ACEITA} onChange={(e) => { setAnexo(e.target.files?.[0] || null); e.target.value = ''; }} /></label>
      <button className="cs-env" disabled={oc || (!txt.trim() && !anexo)} onClick={() => enviar()}>{oc ? '…' : <Send size={17} />}</button></div></>}
    {novoT && <NovoTecnico aoFechar={() => setNovoT(false)} />}
  </div>;
}

/** Texto das mensagens sem marcas de formatação cruas: **negrito** vira negrito; tabelas, títulos e separadores viram texto limpo. */
function TextoMsg({ t }: { t: string }) {
  const limpo = String(t || '').replace(/^\s*\|?\s*-{3,}.*$/gm, '').replace(/^\s*\|(.+)\|\s*$/gm, (_x, l) => l.split('|').map((y: string) => y.trim()).filter(Boolean).join(' · ')).replace(/^#{1,6}\s*/gm, '').replace(/^>\s?/gm, '').replace(/^\s*[-*_]{3,}\s*$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  return <>{limpo.split(/\*\*(.+?)\*\*/g).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x))}</>;
}
