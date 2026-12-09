import { useLocation } from 'react-router-dom';
/** Admin Master: bloqueio de acesso, equipe de suporte, chamados, cancelamento administrativo e provedor de IA. */
import { useEffect, useMemo, useState } from 'react';
import { collection, query, orderBy, limit, doc } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { Topo, Aviso, Modal, Campo, BotaoAcao, fmtData, fmtTel, useToast, codigoEmpresa, mascaraTel, mascaraCpf, Abas } from '../ui';
import { ListaEmpresasControle, PedidosDesbloqueio } from './controle';
import { Users, UserCheck, UserX, UserPlus, Headphones, KeyRound, Wrench, Search, Check, Ban, CalendarDays, ShieldCheck } from 'lucide-react';
import { Kpi as KpiN } from '../ui';
import { ChamadosTecnicos, ChipArquivo, baixarArquivo } from './central';
import { PORTAIS } from '../portal';
import { ChatEquipe, NovoAutenticador } from './central';

const Carregando = () => <p className="mut">Carregando…</p>;
const iniciais = (n: string) => String(n || '?').replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
const Avatar = ({ nome, cor = '#1D4ED8' }: { nome: string; cor?: string }) => <span className="am-avatar" style={{ background: cor }}>{iniciais(nome)}</span>;
const Kpi = ({ r, v, cor }: { r: string; v: any; cor?: string }) => <div className="card col am-kpi"><span className="peq mut">{r}</span><b style={{ color: cor }}>{v}</b></div>;
const Passo = ({ n, t, on, ok }: { n: number; t: string; on: boolean; ok: boolean }) => <div className={'am-passo' + (on ? ' on' : '') + (ok ? ' ok' : '')}><i>{ok ? <Check size={12} /> : n}</i><span>{t}</span></div>;

// ====================================================================================================== Bloqueio de acesso
/** Bloqueio de acesso: todas as empresas (ficha com empresa, vendas, lojas e pessoas), pedidos de desbloqueio e contas bloqueadas em todo o DATACON. */
export function Bloqueios() {
  const [aba, setAba] = useState<'empresas' | 'pedidos' | 'contas'>('empresas'), [pend, setPend] = useState<number | undefined>(undefined);
  return <div className="col">
    <Topo titulo="Bloqueio de acesso" sub="Bloqueie ou libere a empresa, as vendas, uma loja ou uma pessoa, com motivo e código. Quem é bloqueado vê o código na tela; só o administrador da empresa pede o desbloqueio." />
    <Abas valor={aba} aoMudar={setAba} opcoes={[{ k: 'empresas', t: 'Empresas' }, { k: 'pedidos', t: 'Pedidos de desbloqueio', n: pend }, { k: 'contas', t: 'Contas bloqueadas em todo o DATACON' }]} />
    {aba === 'empresas' && <ListaEmpresasControle />}
    {aba === 'pedidos' && <PedidosDesbloqueio aoContar={setPend} />}
    {aba === 'contas' && <ContasBloqueadas />}
  </div>;
}

const CAT_BLOQ: Record<string, string> = { FRAUDE: 'Suspeita de fraude', ABUSO: 'Uso indevido', CONTRATO: 'Ordem contratual ou judicial', PEDIDO_EMPRESA: 'Pedido da empresa', SEGURANCA: 'Segurança da conta', OUTRO: 'Outro motivo' };

function ContasBloqueadas() {
  const toast = useToast(), [login, setLogin] = useState(''), [conta, setConta] = useState<any>(null), [f, setF] = useState({ categoria: 'FRAUDE', motivo: '' });
  const [lista, setLista] = useState<any>(null), [n, setN] = useState(0), [busca, setBusca] = useState(''), [lib, setLib] = useState<any>(null);
  useEffect(() => { api('listarBloqueiosPlataforma').then(setLista).catch(() => setLista({ itens: [] })); }, [n]);
  const executar = (bloquear: boolean, alvo = login, motivo = f.motivo, categoria = f.categoria) => async () => {
    const r = await api('bloquearAcessoPlataforma', { login: alvo, motivo, categoria, bloquear });
    toast(`${bloquear ? 'Acesso bloqueado' : 'Acesso liberado'}: ${r.nome || alvo}`); setF({ ...f, motivo: '' }); setConta(null); setLogin(''); setN(n + 1);
  };
  const b = busca.trim().toLowerCase(), itens = (lista?.itens || []).filter((x: any) => !b || `${x.nome} ${x.login} ${x.motivo}`.toLowerCase().includes(b));
  return <div className="col">
    <div className="grade g3"><Kpi r="Contas bloqueadas" v={lista ? lista.itens.length : '…'} cor={lista?.itens.length ? 'var(--erro)' : undefined} /><Kpi r="Bloqueadas nos últimos 30 dias" v={lista ? lista.itens.filter((x: any) => Date.now() - x.em < 30 * 864e5).length : '…'} /><Kpi r="Por suspeita de fraude" v={lista ? lista.itens.filter((x: any) => x.categoria === 'FRAUDE').length : '…'} /></div>
    <div className="grade g2" style={{ alignItems: 'start' }}>
      <div className="card col">
        <b>1. Localizar a conta</b>
        <div className="linha" style={{ flexWrap: 'nowrap' }}><input className="inp" placeholder="CPF, e-mail ou matrícula da conta" value={login} onChange={(e) => { setLogin(e.target.value); setConta(null); }} onKeyDown={(e) => { if (e.key === 'Enter' && login.trim().length >= 5) api('consultarContaPlataforma', { login }).then(setConta).catch((x) => toast(x.message, true)); }} />
          <BotaoAcao classe="btn sec" desabilitado={login.trim().length < 5} acao={async () => setConta(await api('consultarContaPlataforma', { login }))}>Localizar</BotaoAcao></div>
        {conta && <div className={'am-conta' + (conta.bloqueado ? ' bloq' : '')}>
          <Avatar nome={conta.nome} cor={conta.bloqueado ? '#DC2626' : '#1D4ED8'} />
          <div className="col" style={{ gap: 2, flex: 1 }}><b>{conta.nome || 'Sem nome'}</b><span className="peq mut">{conta.login} · {conta.tipo}</span>{conta.empresa && <span className="peq">{conta.empresa}</span>}
            <span className="peq mut">Criada em {conta.criadoEm ? fmtData(conta.criadoEm).slice(0, 10) : '—'} · último acesso {conta.ultimoAcesso ? fmtData(conta.ultimoAcesso) : 'nunca'}</span></div>
          <span className={'selo ' + (conta.bloqueado ? 'erro' : 'ok')}>{conta.bloqueado ? 'Bloqueada' : 'Liberada'}</span>
        </div>}
        {conta?.bloqueio && <Aviso tipo="alerta">Bloqueada em {fmtData(conta.bloqueio.em)}{conta.bloqueio.por ? ` por ${conta.bloqueio.por}` : ''}: {CAT_BLOQ[conta.bloqueio.categoria] || ''}{conta.bloqueio.categoria ? ' · ' : ''}{conta.bloqueio.motivo}</Aviso>}
        {conta?.protegida && <Aviso tipo="info">A conta do proprietário da plataforma não pode ser bloqueada.</Aviso>}
        {conta && !conta.protegida && <>
          <b style={{ marginTop: 6 }}>2. {conta.bloqueado ? 'Liberar o acesso' : 'Motivo do bloqueio'}</b>
          {!conta.bloqueado && <div className="am-chips">{Object.entries(CAT_BLOQ).map(([k, t]) => <button key={k} className={f.categoria === k ? 'on' : ''} onClick={() => setF({ ...f, categoria: k })}>{t}</button>)}</div>}
          <Campo rotulo={conta.bloqueado ? 'Por que o acesso está sendo liberado' : 'Descreva o que aconteceu (fica na auditoria)'}><textarea className="inp" rows={3} value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></Campo>
          <div className="linha fim">{conta.bloqueado
            ? <BotaoAcao classe="btn" desabilitado={f.motivo.trim().length < 5} confirmar={`Liberar o acesso de ${conta.nome}?`} acao={executar(false)}>Liberar o acesso</BotaoAcao>
            : <BotaoAcao classe="btn perigo" desabilitado={f.motivo.trim().length < 5} confirmar={`Bloquear ${conta.nome} em toda a plataforma? A pessoa sai na hora de todos os aparelhos.`} acao={executar(true)}>Bloquear o acesso</BotaoAcao>}</div>
        </>}
      </div>
      <div className="card col peq" style={{ gap: 6 }}><b>Como funciona</b>
        <span>• O bloqueio vale para todas as empresas em que a pessoa trabalha e para todos os portais.</span>
        <span>• A pessoa é desconectada na hora e não consegue entrar de novo até ser liberada.</span>
        <span>• Para tirar alguém só de uma empresa, quem resolve é o administrador da empresa, em Gerentes e vendedores.</span>
        <span>• Bloqueios e liberações ficam na auditoria da plataforma, com o motivo.</span></div>
    </div>
    <div className="card col">
      <div className="linha entre"><b>Contas bloqueadas</b><input className="inp" style={{ maxWidth: 280 }} placeholder="Nome, login ou motivo" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
      <div className="rolagem">{!lista ? <Carregando /> : !itens.length ? <div className="vazio">Nenhuma conta bloqueada.</div> : <table className="tab"><thead><tr><th>Conta</th><th>Motivo</th><th>Bloqueada em</th><th></th></tr></thead><tbody>
        {itens.map((x: any) => <tr key={x.uid}><td><div className="linha" style={{ gap: 10 }}><Avatar nome={x.nome} cor="#DC2626" /><div><b>{x.nome || '—'}</b><div className="peq mut">{x.login}</div></div></div></td>
          <td><span className="selo erro">{CAT_BLOQ[x.categoria] || 'Bloqueio'}</span><div className="peq">{x.motivo}</div></td><td className="peq">{fmtData(x.em)}{x.por ? <div className="mut">por {x.por}</div> : null}</td>
          <td style={{ textAlign: 'right' }}><button className="btn sec sm" onClick={() => setLib({ ...x, motivoBloq: x.motivo, motivo: '' })}>Liberar</button></td></tr>)}
      </tbody></table>}</div>
    </div>
    {lib && <Modal titulo={`Liberar o acesso de ${lib.nome || lib.login}`} aoFechar={() => setLib(null)} rodape={<BotaoAcao desabilitado={lib.motivo.trim().length < 5} acao={async () => { await api('bloquearAcessoPlataforma', { uid: lib.uid, motivo: lib.motivo, bloquear: false }); toast('Acesso liberado'); setLib(null); setN(n + 1); }}>Liberar o acesso</BotaoAcao>}>
      <div className="col"><Aviso tipo="alerta">Bloqueada em {fmtData(lib.em)}: {CAT_BLOQ[lib.categoria] || ''} · {lib.motivoBloq}</Aviso>
        <Campo rotulo="Por que o acesso está sendo liberado"><textarea className="inp" rows={3} value={lib.motivo} onChange={(e) => setLib({ ...lib, motivo: e.target.value })} /></Campo></div></Modal>}
  </div>;
}

// ====================================================================================================== Equipe de suporte
export function Equipe() {
  const { itens } = useLista(query(collection(db, 'plataforma', 'equipe', 'usuarios')));
  const [f, setF] = useState<any>(null), [acesso, setAcesso] = useState<any>(null), toast = useToast(), s = useSessao(), [busca, setBusca] = useState(''), [ficha, setFicha] = useState<any>(null);
  const ativo = (u: any) => u.papel === 'OWNER' || u.ativo === true;
  const todos = itens || [], b = busca.trim().toLowerCase(), lista = todos.filter((u: any) => !b || `${u.nome} ${u.email} ${u.matricula || ''}`.toLowerCase().includes(b)).sort((a: any, c: any) => (a.papel === 'OWNER' ? -1 : c.papel === 'OWNER' ? 1 : Number(ativo(c)) - Number(ativo(a)) || String(a.nome).localeCompare(c.nome)));
  const pres = (u: any) => (u.presenca === 'disponivel' ? ['Disponível', '#16A34A'] : u.presenca === 'pausa' ? ['Em pausa', '#D97706'] : ['Offline', '#94A3B8']);
  return <div className="col">
    <Topo titulo="Equipe SOLUTION" sub="Atendentes do SOLUTION, o suporte do DATACON. Você cadastra; o sistema gera a matrícula e a senha provisória e manda o acesso por e-mail e WhatsApp. No primeiro acesso o atendente troca a senha e ativa o Google Authenticator." acoes={<><a className="btn sec" href={PORTAIS.suporte.url} target="_blank" rel="noopener">Abrir o portal do suporte</a><button className="btn" onClick={() => setF({ nome: '', email: '', telefone: '', cpf: '' })}>Novo atendente</button></>} />
    <div className="kpis"><KpiN rotulo="Na equipe" valor={todos.length} icone={<Users />} tom="neutro" /><KpiN rotulo="Ativos" valor={todos.filter(ativo).length} icone={<UserCheck />} tom="ok" /><KpiN rotulo="Disponíveis agora" valor={todos.filter((u: any) => ativo(u) && u.presenca === 'disponivel').length} icone={<Headphones />} /><KpiN rotulo="Desativados" valor={todos.filter((u: any) => !ativo(u)).length} icone={<UserX />} tom={todos.some((u: any) => !ativo(u)) ? 'alerta' : 'neutro'} /></div>
    <div className="card col">
      <div className="linha entre"><div><h2 style={{ margin: 0 }}>Atendentes</h2><span className="peq mut">Matrícula, presença e acesso de cada pessoa.</span></div><label className="m2-busca"><Search size={16} /><input placeholder="Nome, e-mail ou matrícula" value={busca} onChange={(e) => setBusca(e.target.value)} /></label></div>
      {!itens ? <Carregando /> : <div className="am-equipe">{lista.map((u: any) => <div key={u.id} className={'am-membro' + (ativo(u) ? '' : ' off')}>
        <div className="linha" style={{ gap: 12, alignItems: 'flex-start', flexWrap: 'nowrap' }}><Avatar nome={u.nome} cor={u.papel === 'OWNER' ? '#7C3AED' : ativo(u) ? '#1D4ED8' : '#94A3B8'} />
        <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}><b>{u.nome}{u.id === s.user?.uid ? ' (você)' : ''}</b><span className="peq mut" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.email}</span>
          {u.telefone && <span className="peq mut">WhatsApp {fmtTel(u.telefone)}</span>}
          <div className="linha" style={{ gap: 6, marginTop: 4 }}><span className={'selo ' + (u.papel === 'OWNER' ? 'azul' : '')}>{u.papel === 'OWNER' ? 'Admin Master' : `Matrícula ${u.matricula || '—'}`}</span><span className={'selo ' + (ativo(u) ? 'ok' : 'erro')}>{ativo(u) ? 'Ativo' : 'Desativado'}</span>
            {ativo(u) && <span className="selo" style={{ color: pres(u)[1] }}>● {pres(u)[0]}</span>}{u.trocarSenha && ativo(u) && <span className="selo alerta">Aguardando o primeiro acesso</span>}</div>
          {u.criadoEm && <span className="peq mut">Na equipe desde {fmtData(u.criadoEm).slice(0, 10)}</span>}</div></div>
        {u.papel !== 'OWNER' && u.id !== s.user?.uid && <div className="am-acoes">
          <BotaoAcao classe={'btn sm ' + (ativo(u) ? 'perigo' : 'sec')} confirmar={ativo(u) ? `Desativar ${u.nome}? A pessoa sai na hora.` : undefined} acao={() => api('ativarAtendente', { uid: u.id, ativo: !ativo(u) })}>{ativo(u) ? 'Desativar' : 'Reativar'}</BotaoAcao>
          <button className="btn sec sm" onClick={() => setFicha(u)}>Ficha</button>{ativo(u) && <BotaoAcao classe="btn sec sm" confirmar={`Gerar uma senha provisória nova para ${u.nome} e enviar por e-mail? A senha atual deixa de valer.`} acao={async () => setAcesso(await api('cadastrarAtendente', { uid: u.id }))}>Reenviar acesso</BotaoAcao>}</div>}
      </div>)}</div>}
    </div>
    <div className="card col peq" style={{ gap: 4 }}><b>O que o atendente do SOLUTION pode fazer</b><span className="mut">Atender os chamados de todas as empresas (com saudação automática com o nome e a matrícula), enviar e receber arquivos, ver a ficha de quem abriu o chamado (nome, matrícula, CPF, telefone e e-mail — cada consulta fica na auditoria), bloquear vendas, suspender lojas, usuários ou empresas (com motivo) e abrir chamados para a equipe técnica (você responde em Chamados técnicos).</span></div>
    <ChatEquipe />
    {f && <Modal larga titulo="Novo atendente do SOLUTION" sub="A matrícula e a senha provisória são geradas na hora" icone={<UserPlus />} aoFechar={() => setF(null)} rodape={<BotaoAcao desabilitado={f.nome.trim().split(/\s+/).length < 2 || !/^\S+@\S+\.\S+$/.test(f.email) || f.telefone.replace(/\D/g, '').length < 10} acao={async () => { const r = await api('cadastrarAtendente', f); setF(null); setAcesso(r); toast('Atendente cadastrado'); }}>Cadastrar e gerar acesso</BotaoAcao>}>
      <div className="col"><div className="grade g2"><Campo rotulo="Nome completo"><input className="inp" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo><Campo rotulo="CPF (opcional)"><input className="inp" value={f.cpf} onChange={(e) => setF({ ...f, cpf: mascaraCpf(e.target.value) })} /></Campo>
        <Campo rotulo="E-mail (é o login)"><input className="inp" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Campo><Campo rotulo="WhatsApp com DDD"><input className="inp" value={f.telefone} onChange={(e) => setF({ ...f, telefone: mascaraTel(e.target.value) })} placeholder="(45) 99999-9999" /></Campo></div>
        <span className="peq mut">Use um e-mail que não seja de usuário de empresa. O sistema cria a matrícula (SUP-0001…) e uma senha provisória. Você vê o acesso uma vez e manda por e-mail (automático) e WhatsApp.</span></div>
    </Modal>}
    {ficha && <Modal larga titulo={ficha.nome} sub={ficha.papel === 'OWNER' ? 'Admin Master' : `Atendente do SOLUTION · matrícula ${ficha.matricula || '—'}`} icone={<Headphones />} aoFechar={() => setFicha(null)} rodape={ficha.papel !== 'OWNER' && <BotaoAcao confirmar={`Gerar uma senha provisória nova para ${ficha.nome} e enviar por e-mail?`} acao={async () => { setAcesso(await api('cadastrarAtendente', { uid: ficha.id })); setFicha(null); }}>Reenviar acesso por e-mail</BotaoAcao>}>
      <div className="col"><div className="m2-ficha-top"><Avatar nome={ficha.nome} cor="#1D4ED8" /><div className="col" style={{ gap: 2 }}><b style={{ fontSize: 17 }}>{ficha.nome}</b><span className="peq mut">{ficha.papel === 'OWNER' ? 'Admin Master' : 'Atendente do SOLUTION'}</span></div></div>
        <div className="m2-sec">{[['Matrícula', ficha.matricula || '—'], ['Entrada no portal', ficha.matricula ? `matrícula (só os números: ${String(ficha.matricula).replace(/^M/, '')}) ou e-mail` : 'e-mail'], ['E-mail', ficha.email], ['WhatsApp', ficha.telefone ? fmtTel(ficha.telefone) : '—'], ['CPF', ficha.cpf ? mascaraCpf(ficha.cpf) : '—'], ['Situação', ficha.ativo || ficha.papel === 'OWNER' ? 'Ativo' : 'Desativado'], ['Primeiro acesso', ficha.trocarSenha ? 'Ainda não fez (senha provisória)' : 'Feito'], ['Acesso enviado em', ficha.acessoEnviadoEm ? fmtData(ficha.acessoEnviadoEm) : '—'], ['Na equipe desde', ficha.criadoEm ? fmtData(ficha.criadoEm).slice(0, 10) : '—']].map(([k, v]) => <div key={k} className="m2-kv"><span>{k}</span><b>{v}</b></div>)}</div>
        <div><NovoAutenticador uid={ficha.uid || ficha.id} nome={ficha.nome} temEmail={!!ficha.email} /></div>
        <span className="peq mut">A senha não aparece. “Reenviar acesso” gera uma senha provisória nova e manda por e-mail (e o texto para o WhatsApp); no primeiro acesso a pessoa troca a senha e ativa o Google Authenticator.</span></div></Modal>}
    {acesso && <Modal larga titulo="Acesso do atendente" sub="Mostrado uma única vez" icone={<KeyRound />} tom="ok" aoFechar={() => setAcesso(null)}>
      <div className="col">
        {acesso.emailEnviado ? <Aviso tipo="ok">Enviamos o acesso para <b>{acesso.login}</b>. Mande também pelo WhatsApp.</Aviso> : <Aviso tipo="alerta">O e-mail automático não foi enviado ({acesso.emailErro || 'sem detalhes'}). Mande pelo WhatsApp ou copie a mensagem.</Aviso>}
        <div className="am-ficha" style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: '6px 12px' }}>
          <span className="mut">Matrícula</span><b className="mono">{acesso.matricula}</b><span className="mut">Portal</span><a href={acesso.url} target="_blank" rel="noopener">{acesso.url}</a>
          <span className="mut">Login</span><b>{acesso.login}</b><span className="mut">Senha provisória</span><b className="mono" style={{ fontSize: 16 }}>{acesso.senha}</b></div>
        <span className="peq mut">A senha provisória vale só para o primeiro acesso: o atendente cria a senha dele e ativa o Google Authenticator. Esta tela não mostra a senha de novo.</span>
        <div className="linha">
          {acesso.telefone && <a className="btn" target="_blank" rel="noopener" href={`https://wa.me/${acesso.telefone.length <= 11 ? '55' : ''}${acesso.telefone}?text=${encodeURIComponent(acesso.mensagem)}`}>Enviar pelo WhatsApp</a>}
          <button className="btn sec" onClick={() => navigator.clipboard.writeText(acesso.mensagem).then(() => toast('Mensagem copiada'))}>Copiar a mensagem</button>
          {!acesso.emailEnviado && <a className="btn sec" href={`mailto:${acesso.login}?subject=${encodeURIComponent('Seu acesso ao SOLUTION')}&body=${encodeURIComponent(acesso.mensagem)}`}>Abrir no e-mail</a>}</div>
      </div></Modal>}
  </div>;
}

/** Chamados técnicos: dúvidas que a equipe do suporte manda para o Admin Master (página e modal flutuante). */
export function TecnicosPlataforma({ compacto = false }: { compacto?: boolean } = {}) {
  const cons = useMemo(() => query(collection(db, 'chamadosTecnicos'), orderBy('atualizadoEm', 'desc'), limit(200)), []);
  const itens = useLista(cons, [cons]).itens || [], [sel, setSel] = useState<string | null>(null);
  return <ChamadosTecnicos itens={itens} sel={sel} setSel={setSel} compacto={compacto} />;
}
export function BotaoTecnicos() {
  const cons = useMemo(() => query(collection(db, 'chamadosTecnicos'), orderBy('atualizadoEm', 'desc'), limit(200)), []);
  const itens = useLista(cons, [cons]).itens || [], [aberto, setAberto] = useState(false), novos = itens.filter((t: any) => t.naoLidoTecnico).length, abertos = itens.filter((t: any) => t.status === 'ABERTO').length;
  const loc = useLocation();
  if (/\/plataforma\/tecnicos/.test(loc.pathname)) return null; // na própria página não cobre a caixa de resposta
  return <>
    <button className="am-tec-flu" onClick={() => setAberto(true)} title="Chamados técnicos do SOLUTION"><Wrench size={15} /> Chamados técnicos{(novos || abertos) ? <em className={novos ? 'r' : ''}>{novos || abertos}</em> : null}</button>
    {aberto && <Modal xl titulo="Chamados técnicos" sub="Dúvidas que a equipe SOLUTION manda para o Admin Master" icone={<Wrench />} aoFechar={() => setAberto(false)}><div className="am-tec-modal"><TecnicosPlataforma compacto /></div></Modal>}
  </>;
}

// ====================================================================================================== Chamados do suporte
const CAT: Record<string, string> = { LOGIN: 'Login e acesso', CADASTRO: 'Cadastro', FUNCIONALIDADE: 'Dúvida sobre o sistema', PROBLEMA: 'Problema técnico', CANCELAMENTO: 'Solicitação de cancelamento', OUTRO: 'Outro assunto' };
const ST: Record<string, [string, string]> = { BOT: ['Com o assistente', '#7C3AED'], HUMANO: ['Aguardando a equipe', '#D97706'], CONCLUIDO: ['Concluído', '#16A34A'] };
const PAPEL: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor', CAIXA: 'Caixa', FINANCEIRO: 'Financeiro', SUPORTE_INT: 'Suporte interno' };
const protFmt = (p: string) => (/^\d{10}$/.test(p || '') ? `${p.slice(0, 4)}.${p.slice(4)}` : p);
const espera = (t: number) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`; };
const PRONTAS = ['Olá! Sou do SOLUTION e já estou com o seu chamado. Pode me contar um pouco mais?', 'Pode mandar um print da tela com a mensagem que apareceu? (Sem dados de clientes.)', 'Tente sair e entrar de novo no sistema e me diga se o problema continua.', 'Resolvido por aqui. Se precisar, é só responder neste mesmo protocolo.'];

export function SuportePlataforma() {
  const s = useSessao(), [st, setSt] = useState('HUMANO'), [sel, setSel] = useState<string | null>(null), [q, setQ] = useState('');
  const cons = useMemo(() => query(collection(db, 'suporteChamados'), orderBy('atualizadoEm', 'desc'), limit(400)), []);
  const { itens } = useLista(cons, [cons]);
  const todos = itens || [], cont = (k: string) => todos.filter((c: any) => c.status === k).length;
  const notas = todos.filter((c: any) => c.avaliacao).map((c: any) => c.avaliacao.nota);
  const l = todos.filter((c: any) => (!st || c.status === st) && (!q || `${c.protocolo} ${c.empresaNome} ${c.nome} ${c.assunto}`.toLowerCase().includes(q.toLowerCase())));
  return <div className="col">
    <Topo titulo="Chamados do SOLUTION" sub="Visão geral dos atendimentos de todas as empresas. A equipe atende pelo portal SOLUTION, com ficha, arquivos e ações." acoes={s.plat === 'OWNER' && <a className="btn" href={PORTAIS.suporte.url} target="_blank" rel="noopener">Abrir o portal do suporte</a>} />
    <div className="grade g4"><Kpi r="Aguardando a equipe" v={cont('HUMANO')} cor={cont('HUMANO') ? '#D97706' : undefined} /><Kpi r="Com o assistente" v={cont('BOT')} /><Kpi r="Concluídos" v={cont('CONCLUIDO')} cor="#16A34A" /><Kpi r="Avaliação média" v={notas.length ? `${(notas.reduce((a: number, x: number) => a + x, 0) / notas.length).toFixed(1).replace('.', ',')} / 5` : '—'} /></div>
    <div className="card col">
      <div className="linha entre" style={{ flexWrap: 'wrap' }}><div className="abas am-abas">{[['HUMANO', `Aguardando (${cont('HUMANO')})`], ['BOT', 'Com o assistente'], ['CONCLUIDO', 'Concluídos'], ['', 'Todos']].map(([k, t]) => <button key={k} className={st === k ? 'on' : ''} onClick={() => setSt(k)}>{t}</button>)}</div>
        <input className="inp" style={{ maxWidth: 280 }} placeholder="Protocolo, empresa ou nome" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {!itens ? <Carregando /> : !l.length ? <div className="vazio">{st === 'HUMANO' ? 'Ninguém esperando atendimento agora.' : 'Nenhum chamado.'}</div> : <div className="am-fila">{l.map((c: any) => <button key={c.id} className={'am-cham' + (c.naoLidoEquipe ? ' novo' : '')} onClick={() => setSel(c.id)}>
        <i style={{ background: ST[c.status][1] }} />
        <div className="col" style={{ gap: 2, flex: 1, minWidth: 0, textAlign: 'left' }}><div className="linha entre"><b>{c.assunto}</b><span className="peq mut">{c.status === 'HUMANO' ? `esperando há ${espera(c.encaminhadoEm || c.atualizadoEm)}` : fmtData(c.atualizadoEm)}</span></div>
          <span className="peq mut">{protFmt(c.protocolo)} · {c.empresaNome}{c.lojaNome ? ` · ${c.lojaNome}` : ''} · {c.nome} ({PAPEL[c.papel] || c.papel})</span>
          <span className="peq" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{(c.msgs || []).filter((m: any) => m.de === 'user').slice(-1)[0]?.t || ''}</span></div>
        <div className="col" style={{ gap: 4, alignItems: 'flex-end' }}><span className="am-st" style={{ color: ST[c.status][1], background: ST[c.status][1] + '18' }}>{ST[c.status][0]}</span>{c.categoria === 'CANCELAMENTO' && <span className="selo erro">Cancelamento</span>}{c.atendente?.nome && <span className="peq mut">{c.atendente.nome}</span>}{c.avaliacao && <span className="peq" style={{ color: '#F59E0B' }}>{'★'.repeat(c.avaliacao.nota)}</span>}</div>
      </button>)}</div>}
    </div>
    {sel && <ChatPlataforma id={sel} aoFechar={() => setSel(null)} />}
  </div>;
}

function ChatPlataforma({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const toast = useToast(), c = useDoc(doc(db, 'suporteChamados', id), [id]), [t, setT] = useState('');
  useEffect(() => { api('marcarChamadoLidoPlataforma', { id }).catch(() => null); }, [id]);
  if (!c) return null;
  const responder = (concluir = false) => async () => { await api('responderChamadoPlataforma', { id, texto: t, concluir }); setT(''); if (concluir) toast('Chamado concluído'); };
  return <Modal larga titulo={`Protocolo ${protFmt(c.protocolo)} · ${c.assunto}`} aoFechar={aoFechar}>
    <div className="col">
      <div className="am-ficha"><Avatar nome={c.nome} /><div className="col" style={{ gap: 2, flex: 1 }}><b>{c.nome} <span className="peq mut">· {PAPEL[c.papel] || c.papel}</span></b><span className="peq">{c.empresaNome}{c.empresaCodigo ? ` (código ${c.empresaCodigo})` : c.tid ? ` (código ${codigoEmpresa(c.tid)})` : ''}{c.lojaNome ? ` · ${c.lojaNome}` : ''}</span><span className="peq mut">{CAT[c.categoria]}{c.referencia ? ` · ref. ${c.referencia}` : ''} · aberto em {fmtData(c.criadoEm)}</span></div>
        <span className="am-st" style={{ color: ST[c.status][1], background: ST[c.status][1] + '18' }}>{ST[c.status][0]}</span></div>
      <div className="am-conversa">{(c.msgs || []).map((m: any, n: number) => { const lado = m.de === 'atendente' ? 'eu' : m.de === 'user' ? 'ele' : 'bot';
        return <div key={n} className={'am-msg ' + lado}><div className="peq" style={{ fontWeight: 700 }}>{lado === 'eu' ? m.por || 'SOLUTION' : lado === 'bot' ? 'Assistente DATACON' : m.por || c.nome}</div><div style={{ whiteSpace: 'pre-wrap' }}>{m.t}</div>{m.arquivo && <ChipArquivo a={m.arquivo} baixar={() => baixarArquivo({ id, arquivo: m.arquivo.id })} />}<div className="peq" style={{ opacity: .7, textAlign: 'right' }}>{fmtData(m.em)}</div></div>; })}</div>
      {c.avaliacao && <Aviso tipo="ok">Avaliação: {'★'.repeat(c.avaliacao.nota)}{'☆'.repeat(5 - c.avaliacao.nota)}{c.avaliacao.comentario ? ` · "${c.avaliacao.comentario}"` : ''}</Aviso>}
      {c.status !== 'CONCLUIDO' && <>
        <div className="am-chips">{PRONTAS.map((x) => <button key={x} title={x} onClick={() => setT(x)}>{x.length > 48 ? x.slice(0, 46) + '…' : x}</button>)}</div>
        <textarea className="inp" rows={3} value={t} onChange={(e) => setT(e.target.value)} placeholder="Escreva a resposta para o usuário (ele recebe no chat, com aviso)" />
        <div className="linha fim"><BotaoAcao classe="btn sec" confirmar="Concluir o chamado?" acao={responder(true)}>{t.trim() ? 'Responder e concluir' : 'Concluir'}</BotaoAcao><BotaoAcao desabilitado={!t.trim()} acao={responder(false)}>Responder</BotaoAcao></div>
      </>}
    </div></Modal>;
}

// ====================================================================================================== Cancelamento administrativo
const R = (c: string) => collection(db, 'plataforma', 'registro', c);

export function CancelamentoAdm() {
  const { itens: empresas } = useLista(query(R('empresas'), orderBy('nomeFantasia'), limit(500)));
  const { itens: aud } = useLista(query(collection(db, 'plataforma', 'auditoria', 'registros'), orderBy('seq', 'desc'), limit(500)));
  const [conf, setConf] = useState(''), [f, setF] = useState({ tenantId: '', protocolo: '', motivo: '', referencia: '', acao: 'CANCELAR' }), [o, setO] = useState<any>(null), [feito, setFeito] = useState<any>(null), [buscaEmp, setBuscaEmp] = useState(''), toast = useToast();
  const hist = (aud || []).filter((r: any) => /administrativ/i.test(r.operacao || ''));
  const passo = feito ? 4 : o && !o.motivoInelegivel ? 3 : f.tenantId ? 2 : 1;
  const emp = (empresas || []).find((e: any) => e.tenantId === f.tenantId);
  const emps = (empresas || []).filter((e: any) => !buscaEmp || `${e.nomeFantasia} ${e.razaoSocial} ${codigoEmpresa(e.tenantId, e.codigo)}`.toLowerCase().includes(buscaEmp.toLowerCase()));
  const recomecar = () => { setConf(''); setF({ tenantId: '', protocolo: '', motivo: '', referencia: '', acao: 'CANCELAR' }); setO(null); setFeito(null); };
  return <div className="col">
    <Topo titulo="Cancelamento administrativo" sub="Cancela ou exclui uma ordem aberta que a empresa não consegue cancelar sozinha, sempre a pedido dela. Em 4 passos, com registro na auditoria." />
    <div className="kpis"><KpiN rotulo="Últimos 30 dias" valor={hist.filter((r: any) => Date.now() - r.em < 30 * 864e5).length} icone={<Ban />} tom="neutro" det="cancelamentos administrativos" />
      <KpiN rotulo="Este mês" valor={hist.filter((r: any) => new Date(r.em).getMonth() === new Date().getMonth() && new Date(r.em).getFullYear() === new Date().getFullYear()).length} icone={<CalendarDays />} tom="neutro" />
      <KpiN rotulo="Pode cancelar" valor="Só ordem aberta" det="sem pagamento e sem nota fiscal" icone={<ShieldCheck />} tom="ok" /></div>
    <div className="am-passos"><Passo n={1} t="Empresa" on={passo === 1} ok={passo > 1} /><Passo n={2} t="Ordem" on={passo === 2} ok={passo > 2} /><Passo n={3} t="Motivo e confirmação" on={passo === 3} ok={passo > 3} /><Passo n={4} t="Concluído" on={passo === 4} ok={false} /></div>
    <div className="grade g2" style={{ alignItems: 'start' }}>
      <div className="card col">
        {feito ? <div className="col" style={{ alignItems: 'center', textAlign: 'center', padding: 10 }}>
          <span className="am-ok"><Check size={26} /></span><b style={{ fontSize: 18 }}>{f.acao === 'EXCLUIR' ? 'Ordem excluída' : 'Ordem cancelada'}</b>
          <span className="mut">Protocolo {feito.protocolo} · {emp?.nomeFantasia || emp?.razaoSocial}. A empresa foi notificada e o registro está na auditoria.</span>
          <button className="btn" onClick={recomecar}>Novo cancelamento</button></div> : <>
          <b>1. Empresa</b>
          {!f.tenantId ? <><input className="inp" placeholder="Nome ou código da empresa" value={buscaEmp} onChange={(e) => setBuscaEmp(e.target.value)} />
            <div className="am-lista">{!empresas ? <Carregando /> : !emps.length ? <span className="peq mut">Nenhuma empresa.</span> : emps.slice(0, 30).map((e: any) => <button key={e.id} onClick={() => { setF({ ...f, tenantId: e.tenantId }); setO(null); }}>
              <Avatar nome={e.nomeFantasia || e.razaoSocial} cor="#0F766E" /><span style={{ flex: 1, textAlign: 'left' }}><b>{e.nomeFantasia || e.razaoSocial}</b><span className="peq mut" style={{ display: 'block' }}>{e.razaoSocial}</span></span><span className="mono peq">código {codigoEmpresa(e.tenantId, e.codigo)}</span></button>)}</div></>
            : <div className="am-conta"><Avatar nome={emp?.nomeFantasia || ''} cor="#0F766E" /><div className="col" style={{ gap: 2, flex: 1 }}><b>{emp?.nomeFantasia || emp?.razaoSocial}</b><span className="peq mut">código {codigoEmpresa(f.tenantId, emp?.codigo)}</span></div><button className="btn sec sm" onClick={recomecar}>Trocar</button></div>}
          {f.tenantId && <>
            <b style={{ marginTop: 6 }}>2. Ordem</b>
            <div className="linha" style={{ flexWrap: 'nowrap' }}><input className="inp mono" placeholder="Protocolo, ex.: VEN-000123" value={f.protocolo} onChange={(e) => { setF({ ...f, protocolo: e.target.value.toUpperCase() }); setO(null); }} />
              <BotaoAcao classe="btn sec" desabilitado={!f.protocolo} acao={async () => setO(await api('consultarOrdemAdministrativa', { tenantId: f.tenantId, protocolo: f.protocolo }))}>Verificar</BotaoAcao></div>
            {o && <div className="am-ordem">
              {[['Protocolo', o.protocolo], ['Tipo', o.tipo], ['Situação', o.situacao], ['Criada em', fmtData(o.criadaEm)], ['Loja', o.loja], ['A empresa pediu no sistema?', o.cancelamentoSolicitadoPelaEmpresa ? 'Sim' : 'Não']].map(([r, v]) => <div key={r}><span className="peq mut">{r}</span><b>{v}</b></div>)}</div>}
            {o?.motivoInelegivel && <Aviso tipo="alerta">Esta ordem não pode ser cancelada pela plataforma: {o.motivoInelegivel} Oriente a empresa a seguir as regras de estorno dela.</Aviso>}
          </>}
          {o && !o.motivoInelegivel && <>
            <b style={{ marginTop: 6 }}>3. Motivo e confirmação</b>
            <div className="am-chips">{[['CANCELAR', 'Cancelar a ordem'], ['EXCLUIR', 'Excluir a ordem aberta']].map(([k, t]) => <button key={k} className={f.acao === k ? 'on' : ''} onClick={() => setF({ ...f, acao: k })}>{t}</button>)}</div>
            <span className="peq mut">{f.acao === 'EXCLUIR' ? 'A ordem some das listas da empresa, mas o histórico fica guardado.' : 'A ordem fica como cancelada e a reserva do estoque é liberada.'}</span>
            <Campo rotulo="Referência do pedido da empresa (protocolo do chamado ou documento)"><input className="inp" value={f.referencia} onChange={(e) => setF({ ...f, referencia: e.target.value })} /></Campo>
            <Campo rotulo="Motivo (mínimo 10 letras)"><textarea className="inp" rows={3} value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></Campo>
            <Campo rotulo={`Para confirmar, digite o número da ordem (${o.protocolo})`}><input className="inp mono" value={conf} onChange={(e) => setConf(e.target.value.toUpperCase())} placeholder={o.protocolo} /></Campo>
            <Aviso>Ao confirmar: a empresa é notificada, o <b>DATACON CAIXA da loja recebe um aviso na tela</b> para não receber esta ordem e o registro entra na auditoria das duas partes.</Aviso>
            <div className="linha fim"><BotaoAcao classe="btn perigo" desabilitado={f.motivo.trim().length < 10 || !f.referencia.trim() || conf.replace(/\s/g, '') !== String(o.protocolo).toUpperCase()} confirmar={`${f.acao === 'EXCLUIR' ? 'Excluir' : 'Cancelar'} a ordem ${o.protocolo} e avisar a empresa?`} acao={async () => { const r = await api('cancelamentoAdministrativo', f); setFeito(r); toast('Feito. A empresa foi notificada.'); }}>{f.acao === 'EXCLUIR' ? 'Excluir a ordem' : 'Cancelar a ordem'}</BotaoAcao></div>
          </>}
        </>}
      </div>
      <div className="col">
        <div className="card col" style={{ gap: 10 }}><b>Como funciona</b>
          {[['Escolha a empresa', 'Pelo nome ou pelo código (ex.: 1001).'], ['Informe o protocolo da ordem', 'O sistema confere se ela ainda pode ser cancelada.'], ['Motivo e referência', 'O protocolo do chamado ou o documento em que a empresa pediu.'], ['Confirme digitando o número', 'A empresa e o caixa da loja são avisados na hora.']].map(([t, d], i) =>
            <div key={t} className="linha" style={{ gap: 10, alignItems: 'flex-start', flexWrap: 'nowrap' }}><span style={{ width: 26, height: 26, borderRadius: 8, background: '#EEF3FF', color: 'var(--pri)', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: 13, flex: 'none' }}>{i + 1}</span><div><b className="peq">{t}</b><div className="peq mut">{d}</div></div></div>)}</div>
        <div className="grade g2"><div className="card col" style={{ gap: 4, borderColor: '#BBF7D0' }}><b className="peq" style={{ color: 'var(--ok)' }}>Pode</b><span className="peq">Ordem aberta, venda aguardando pagamento ou orçamento.</span></div>
          <div className="card col" style={{ gap: 4, borderColor: '#F3C4C4' }}><b className="peq" style={{ color: 'var(--erro)' }}>Não pode</b><span className="peq">Pagamento confirmado ou nota fiscal emitida: a empresa faz o estorno pelas regras dela.</span></div></div>
        <Aviso>Você vê só o protocolo, a situação e a loja: nada de cliente, produtos ou valores.</Aviso>
      </div>
    </div>
    <div className="card col"><b>Últimos cancelamentos administrativos</b>
      <div className="rolagem">{!aud ? <Carregando /> : !hist.length ? <div className="vazio">Nenhum cancelamento administrativo ainda.</div> : <table className="tab"><thead><tr><th>Data</th><th>Operação</th><th>Ordem</th><th>Motivo</th><th>Quem</th></tr></thead><tbody>
        {hist.slice(0, 50).map((r: any) => <tr key={r.id}><td className="peq">{fmtData(r.em)}</td><td>{r.operacao}</td><td className="mono peq">{String(r.alvo || '').replace(/^(TENANT-\d+)\//, (_: string, t: string) => `${codigoEmpresa(t)} · `)}</td><td className="peq">{r.motivo || '—'}{r.autorizacao ? <div className="mut">ref. {r.autorizacao}</div> : null}</td><td className="peq">{r.nome}</td></tr>)}
      </tbody></table>}</div></div>
  </div>;
}

// ====================================================================================================== Provedor de IA
const PRESETS: { nome: string; url: string; modelos: string[]; site: string }[] = [
  { nome: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', modelos: ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant', 'meta-llama/llama-4-scout-17b-16e-instruct', 'qwen/qwen3-32b'], site: 'console.groq.com' },
  { nome: 'OpenAI', url: 'https://api.openai.com/v1/chat/completions', modelos: ['gpt-4o-mini', 'gpt-4o'], site: 'platform.openai.com' },
  { nome: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', modelos: ['meta-llama/llama-3.3-70b-instruct'], site: 'openrouter.ai' },
  { nome: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', modelos: ['gemini-2.0-flash'], site: 'aistudio.google.com' },
];

export function ProvedorIA() {
  const toast = useToast(), [f, setF] = useState<any>(null), [n, setN] = useState(0), [teste, setTeste] = useState<any>(null), [mods, setMods] = useState<string[]>([]);
  useEffect(() => { api('statusProvedorIA').then((x) => { setF({ ...x, chave: '' }); setTeste(x.ultimoTeste || null); }); }, [n]);
  if (!f) return <Carregando />;
  const preset = PRESETS.find((p) => p.url === f.url);
  return <div className="col">
    <Topo titulo="Provedor de IA" sub="Modelo de linguagem opcional do DATACON Intelligence. Ele só entende a pergunta e escreve a resposta com os números que o DATACON já calculou: nunca acessa o banco, não recebe dados de clientes e só é usado nas empresas que autorizarem." />
    <div className="grade g4">
      <Kpi r="Situação" v={f.ativo ? 'Oferecido às empresas' : 'Desligado'} cor={f.ativo ? '#16A34A' : '#64748B'} />
      <Kpi r="Provedor" v={f.nomeProvedor || preset?.nome || '—'} />
      <Kpi r="Empresas que autorizaram" v={f.empresasAutorizadas ?? '—'} />
      <Kpi r="Último teste" v={teste ? (teste.ok ? `OK · ${(teste.ms / 1000).toFixed(1).replace('.', ',')} s` : 'Falhou') : 'Nunca'} cor={teste ? (teste.ok ? '#16A34A' : 'var(--erro)') : undefined} />
    </div>
    <div className="grade g2" style={{ alignItems: 'start' }}>
      <div className="card col">
        <b>Escolha o provedor</b>
        <div className="am-presets">{PRESETS.map((p) => <button key={p.nome} className={preset?.nome === p.nome ? 'on' : ''} onClick={() => setF({ ...f, nomeProvedor: p.nome, url: p.url, modelo: p.modelos[0] })}><b>{p.nome}</b><span className="peq mut">{p.site}</span></button>)}
          <button className={!preset ? 'on' : ''} onClick={() => setF({ ...f, nomeProvedor: '', url: '', modelo: '' })}><b>Outro</b><span className="peq mut">compatível com chat/completions</span></button></div>
        <div className="grade g2">
          <Campo rotulo="Nome do provedor"><input className="inp" value={f.nomeProvedor} onChange={(e) => setF({ ...f, nomeProvedor: e.target.value })} placeholder="Groq" /></Campo>
          <Campo rotulo="Modelo">{preset || mods.length ? <select className="inp" value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value })}>{[...new Set([f.modelo, ...mods, ...(preset?.modelos || [])].filter(Boolean))].map((m) => <option key={m}>{m}</option>)}</select> : <input className="inp" value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value })} />}</Campo>
        </div>
        <Campo rotulo="Endereço (chat/completions)"><input className="inp mono" style={{ fontSize: 13 }} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Campo>
        <Campo rotulo={f.temChave ? 'Chave de API (já salva — deixe vazio para manter)' : 'Chave de API'}><input className="inp" type="password" autoComplete="new-password" placeholder={f.temChave ? '••••••••••••••••' : ''} value={f.chave} onChange={(e) => setF({ ...f, chave: e.target.value })} /></Campo>
        <label className="am-liga"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /><span><b>Oferecer às empresas</b><br /><span className="peq mut">Cada empresa ainda precisa autorizar no DATACON Intelligence antes de usar.</span></span></label>
        {teste && <Aviso tipo={teste.ok ? 'ok' : 'erro'}>{teste.ok ? `Conexão funcionando: respondeu em ${(teste.ms / 1000).toFixed(1).replace('.', ',')} s.` : `O teste falhou: ${teste.erro}`} <span className="peq mut">({fmtData(teste.em)})</span></Aviso>}
        <div className="linha fim"><BotaoAcao classe="btn sec" desabilitado={!f.url || (!f.chave && !f.temChave)} acao={async () => { const r: any = await api('listarModelosIA', { url: f.url, chave: f.chave }); setMods(r.itens.map((x: any) => x.id)); toast(`${r.itens.length} modelo(s) ativos no provedor`); if (r.itens.length && !r.itens.some((x: any) => x.id === f.modelo)) { setF({ ...f, modelo: r.itens.find((x: any) => /gpt-oss-120b|llama-3.3-70b/.test(x.id))?.id || r.itens[0].id }); toast('O modelo escolhido não está mais ativo: escolhemos outro. Salve.', true); } }}>Buscar modelos ativos</BotaoAcao><BotaoAcao classe="btn sec" desabilitado={!f.url || !f.modelo || (!f.chave && !f.temChave)} acao={async () => setTeste(await api('testarProvedorIA', { url: f.url, modelo: f.modelo, chave: f.chave }))}>Testar conexão</BotaoAcao>
          <BotaoAcao acao={async () => { await api('salvarProvedorIA', f); toast('Provedor salvo'); setN(n + 1); }}>Salvar</BotaoAcao></div>
        {f.atualizadoEm && <span className="peq mut">Última alteração em {fmtData(f.atualizadoEm)}{f.atualizadoPor ? ` por ${f.atualizadoPor}` : ''}.</span>}
      </div>
      <div className="card col peq" style={{ gap: 6 }}><b>Privacidade</b>
        <span>• O provedor recebe só a pergunta e os números já calculados (totais, quantidades, nomes de lojas e vendedores).</span>
        <span>• CPF, telefone, endereço e dados de clientes nunca saem do DATACON.</span>
        <span>• Você não tem acesso às perguntas nem às respostas das empresas.</span>
        <span>• Sem provedor, o DATACON Intelligence continua funcionando com as respostas prontas do próprio sistema.</span>
        <b style={{ marginTop: 8 }}>Como conseguir a chave</b>
        <span>Crie uma conta no site do provedor ({preset?.site || 'do provedor'}), gere uma chave de API e cole aqui. Depois toque em “Testar conexão”.</span></div>
    </div>
  </div>;
}

// ------------------------------------------------------------------------------------------------ manutenção geral
/** Botão Manutenção (topo do Admin Master): coloca todos os sistemas das empresas em manutenção e tira depois. */
export function BotaoManutencao() {
  const s = useSessao(), toast = useToast(), ref = useMemo(() => doc(db, 'statusSistema', 'manutencao'), []), m: any = useDoc(ref, [ref]);
  const [ab, setAb] = useState(false), [msg, setMsg] = useState(''), [prev, setPrev] = useState('');
  if (s.plat !== 'OWNER') return null;
  const ativo = !!m?.ativo;
  const hora = (min: number) => new Date(Date.now() + min * 60e3).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return <>
    {ativo
      ? <BotaoAcao classe="btn sm manut-on" confirmar="Tirar todos os sistemas da manutenção? As empresas voltam a usar na hora." acao={async () => { await api('definirManutencao', { ativo: false }); toast('Manutenção desativada: sistemas liberados'); }}><Wrench size={15} />Em manutenção · Desativar</BotaoAcao>
      : <button className="btn sec sm manut-bt" onClick={() => { setMsg('Estamos fazendo uma melhoria no sistema. Volte em instantes.'); setPrev(''); setAb(true); }}><Wrench size={15} />Manutenção</button>}
    {ab && <Modal titulo="Colocar os sistemas em manutenção" sub="Portais do administrador, gerente e vendedor, DATACON Gestor e DATACON CAIXA" icone={<Wrench />} tom="erro" aoFechar={() => setAb(false)}
      rodape={<BotaoAcao classe="btn perigo" acao={async () => { await api('definirManutencao', { ativo: true, mensagem: msg, previsao: prev }); toast('Sistemas em manutenção'); setAb(false); }}><Wrench size={15} />Ativar manutenção</BotaoAcao>}>
      <div className="col"><Aviso tipo="alerta">Na hora, todas as empresas veem a tela de manutenção e não conseguem usar o sistema (nem o caixa). O Admin Master e o SOLUTION continuam funcionando. Quando terminar, toque em <b>Em manutenção · Desativar</b> no topo.</Aviso>
        <Campo rotulo="Mensagem para as empresas"><textarea className="inp" rows={3} maxLength={400} value={msg} onChange={(e) => setMsg(e.target.value)} /></Campo>
        <Campo rotulo="Previsão de volta (opcional)"><div className="col" style={{ gap: 6 }}><div className="linha" style={{ gap: 6 }}>{[[15, '15 min'], [30, '30 min'], [60, '1 hora'], [120, '2 horas']].map(([n, t]) => <button key={n} type="button" className="btn sec sm" onClick={() => setPrev(`às ${hora(Number(n))}`)}>{t}</button>)}</div>
          <input className="inp" maxLength={40} value={prev} placeholder="Ex.: às 23h30" onChange={(e) => setPrev(e.target.value)} /></div></Campo></div></Modal>}
  </>;
}
/** Faixa no Admin Master e no SOLUTION enquanto os sistemas estão em manutenção. */
export function FaixaManutencao() {
  const s = useSessao(), toast = useToast(), ref = useMemo(() => doc(db, 'statusSistema', 'manutencao'), []), m: any = useDoc(ref, [ref]);
  if (!m?.ativo) return null;
  return <div className="manut-faixa"><Wrench size={18} /><div style={{ flex: 1 }}><b>Sistemas das empresas em manutenção</b><span>Desde {fmtData(m.inicio || m.em).slice(11, 16)} por {m.por || 'Admin Master'}{m.previsao ? ` · previsão de volta ${m.previsao}` : ''}. As empresas veem a tela de manutenção.</span></div>
    {s.plat === 'OWNER' && <BotaoAcao classe="btn sm" confirmar="Tirar todos os sistemas da manutenção?" acao={async () => { await api('definirManutencao', { ativo: false }); toast('Manutenção desativada'); }}>Desativar manutenção</BotaoAcao>}</div>;
}
