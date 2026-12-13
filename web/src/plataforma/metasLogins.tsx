import { useEffect, useMemo, useState } from 'react';
import { Target, Clock, CheckCircle2, Ban, Mail, KeyRound, Search, RefreshCw, XCircle } from 'lucide-react';
import { api } from '../fb';
import { Topo, Aviso, BotaoAcao, Kpi, Abas, Modal, fmtData, useToast } from '../ui';

const PAPEL: Record<string, string> = { ADMIN: 'Dono', GERENTE: 'Gerente', VENDEDOR: 'Vendedor' };
const SIT: Record<string, [string, string]> = { PENDENTE: ['Aguardando', 'alerta'], APROVADO: ['Liberado', 'ok'], BLOQUEADO: ['Bloqueado', 'erro'], RECUSADO: ['Recusado', 'erro'] };
type Login = { matricula: string; nome: string; email: string; papel: string; empresaNome: string; tid: string; origem: string; situacao: string; senhaPadrao: boolean; aprovadoEm: number | null; aprovadoPor: string | null; automatico: boolean; emailEm: number | null; emailErro: string | null; ultimoAcesso: number | null; pedidoPor: string | null; pedidoEm: number | null; motivoRecusa: string | null; recusadoEm: number | null };

/**
 * Logins do Minhas Metas: o Admin Master libera quem entra. O login é a matrícula do DATACON. A liberação manda por e-mail
 * um link de uso único (7 dias) para a pessoa criar a senha dela; não existe senha padrão.
 */
export function MetasLogins() {
  const toast = useToast();
  const [dados, setDados] = useState<{ logins: Login[]; auto: boolean } | null>(null), [erro, setErro] = useState('');
  const [aba, setAba] = useState<'PENDENTE' | 'APROVADO' | 'RECUSADO' | 'BLOQUEADO'>('PENDENTE'), [recusar, setRecusar] = useState<string[] | null>(null), [motivo, setMotivo] = useState(''), [busca, setBusca] = useState(''), [sel, setSel] = useState<string[]>([]);
  const carregar = async () => { setErro(''); try { setDados(await api('metasLoginsLista')); } catch (e: any) { setErro(e?.message || 'Não foi possível carregar.'); } };
  useEffect(() => { carregar(); }, []);
  const todos = dados?.logins || [];
  const n = (s: string) => todos.filter((l) => l.situacao === s).length;
  const lista = useMemo(() => { const b = busca.trim().toLowerCase(); return todos.filter((l) => l.situacao === aba && (!b || [l.nome, l.email, l.matricula, l.empresaNome].some((x) => String(x || '').toLowerCase().includes(b)))).sort((a, c) => (a.empresaNome || '').localeCompare(c.empresaNome || '') || a.nome.localeCompare(c.nome)); }, [dados, aba, busca]);
  useEffect(() => setSel([]), [aba, busca]);
  const acao = async (a: 'APROVAR' | 'REENVIAR' | 'SENHA_PADRAO' | 'BLOQUEAR' | 'RECUSAR', mats: string[], mot = '') => {
    const r = await api<{ ok: number; falhas: string[] }>('metasLoginsAcao', { acao: a, matriculas: mats, motivo: mot });
    toast(`${r.ok} login(s) ${({ RECUSAR: 'recusado(s); a empresa foi avisada', APROVAR: 'liberado(s), e-mail enviado', REENVIAR: 'com o e-mail reenviado', SENHA_PADRAO: 'com a senha apagada e um link novo no e-mail', BLOQUEAR: 'bloqueado(s)' } as Record<string, string>)[a]}`);
    if (r.falhas.length) setErro(r.falhas.join(' · '));
    setSel([]); await carregar();
  };
  return <div className="col">
    <Topo titulo="Logins do Minhas Metas" sub="Só entra no Minhas Metas quem você libera aqui. O login é a mesma matrícula do DATACON (a pessoa também pode digitar o CPF ou o e-mail). Na liberação vai por e-mail um link, que vale 7 dias e funciona uma vez, para a pessoa criar a senha dela."
      acoes={<button className="btn sec" onClick={carregar}><RefreshCw size={15} />Atualizar</button>} />
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <div className="card linha entre" style={{ gap: 12, flexWrap: 'wrap' }}>
      <div style={{ flex: 1, minWidth: 260 }}><b>Aprovar e enviar automaticamente</b><div className="peq mut">Ligado, quem chega do DATACON ativo, com matrícula e e-mail, é liberado sozinho e recebe o e-mail com o login. Quem não tem e-mail fica aguardando aqui.</div></div>
      {dados && <BotaoAcao classe={dados.auto ? 'btn perigo sec' : 'btn'} acao={async () => { const r = await api<{ auto: boolean }>('metasLoginsConfig', { auto: !dados.auto }); setDados({ ...dados, auto: r.auto }); toast(r.auto ? 'Aprovação automática ligada' : 'Aprovação automática desligada'); }}>{dados.auto ? 'Desligar' : 'Ligar'}</BotaoAcao>}
    </div>
    <div className="grade g4">
      <Kpi rotulo="Aguardando" valor={n('PENDENTE')} icone={<Clock size={18} />} tom={n('PENDENTE') ? 'alerta' : 'ok'} />
      <Kpi rotulo="Liberados" valor={n('APROVADO')} det={`${todos.filter((l) => l.situacao === 'APROVADO' && l.senhaPadrao).length} ainda sem criar a senha`} icone={<CheckCircle2 size={18} />} tom="ok" />
      <Kpi rotulo="Recusados" valor={n('RECUSADO')} icone={<XCircle size={18} />} />
      <Kpi rotulo="Bloqueados" valor={n('BLOQUEADO')} icone={<Ban size={18} />} />
    </div>
    <div className="card col">
      <div className="linha entre" style={{ flexWrap: 'wrap', gap: 10 }}>
        <Abas valor={aba} aoMudar={setAba} opcoes={[{ k: 'PENDENTE', t: 'Aguardando', n: n('PENDENTE') }, { k: 'APROVADO', t: 'Liberados', n: n('APROVADO') }, { k: 'RECUSADO', t: 'Recusados', n: n('RECUSADO') }, { k: 'BLOQUEADO', t: 'Bloqueados', n: n('BLOQUEADO') }]} />
        <label className="linha" style={{ gap: 6 }}><Search size={15} /><input className="inp" style={{ minWidth: 220 }} placeholder="Nome, e-mail, matrícula ou empresa" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
      </div>
      {sel.length > 0 && <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span className="peq"><b>{sel.length}</b> selecionado(s)</span>
        {aba !== 'APROVADO' && <BotaoAcao acao={() => acao('APROVAR', sel)}><Mail size={15} />Liberar e enviar e-mail</BotaoAcao>}
        {aba === 'PENDENTE' && <button className="btn perigo sec" onClick={() => { setMotivo(''); setRecusar(sel); }}><XCircle size={15} />Recusar</button>}
        {aba === 'APROVADO' && <BotaoAcao classe="btn sec" acao={() => acao('REENVIAR', sel)}><Mail size={15} />Reenviar e-mail</BotaoAcao>}
        {aba !== 'BLOQUEADO' && <BotaoAcao classe="btn perigo sec" confirmar={`Bloquear ${sel.length} login(s) no Minhas Metas?`} acao={() => acao('BLOQUEAR', sel)}><Ban size={15} />Bloquear</BotaoAcao>}
      </div>}
      <div className="rolagem">{!dados ? <p className="mut">Carregando…</p> : !lista.length ? <div className="vazio"><Target size={28} /><br />{aba === 'PENDENTE' ? 'Ninguém aguardando. As pessoas aparecem aqui quando o administrador da empresa envia o cadastro (Minhas Metas > Equipe e aprovação) ou quando o DATACON envia a equipe ao Minhas Metas.' : 'Nenhum login aqui.'}</div>
        : <table className="tab"><thead><tr>
          <th><input type="checkbox" checked={lista.length > 0 && lista.every((l) => sel.includes(l.matricula))} onChange={(e) => setSel(e.target.checked ? lista.map((l) => l.matricula) : [])} /></th>
          <th>Pessoa</th><th>Matrícula</th><th>Empresa</th><th>Perfil</th><th>E-mail</th><th>Situação</th><th></th></tr></thead>
          <tbody>{lista.map((l) => <tr key={l.matricula}>
            <td><input type="checkbox" checked={sel.includes(l.matricula)} onChange={(e) => setSel(e.target.checked ? [...sel, l.matricula] : sel.filter((x) => x !== l.matricula))} /></td>
            <td><b>{l.nome || '—'}</b>{l.origem === 'ADMIN_MASTER_TESTE' && <div className="peq mut">Admin Master (Empresa de teste)</div>}
              {l.situacao === 'PENDENTE' && <div className="peq mut">{l.pedidoPor ? `pedido por ${l.pedidoPor} em ${fmtData(l.pedidoEm)}` : 'veio no envio automático da equipe'}</div>}
              {l.situacao === 'RECUSADO' && <div className="peq" style={{ color: '#B91C1C' }}>Motivo: {l.motivoRecusa || '—'} ({fmtData(l.recusadoEm)})</div>}</td>
            <td className="mono">{l.matricula}</td>
            <td>{l.empresaNome || '—'}</td>
            <td>{PAPEL[l.papel] || l.papel}</td>
            <td>{l.email || <span className="mut">sem e-mail</span>}{l.emailErro && <div className="peq" style={{ color: '#B91C1C' }}>{l.emailErro}</div>}{!l.emailErro && l.emailEm && <div className="peq mut">enviado em {fmtData(l.emailEm)}</div>}</td>
            <td><span className={'selo ' + (SIT[l.situacao]?.[1] || '')}>{SIT[l.situacao]?.[0] || l.situacao}</span>
              {l.situacao === 'APROVADO' && <div className="peq mut">{l.senhaPadrao ? 'ainda não criou a senha' : `último acesso ${fmtData(l.ultimoAcesso)}`}{l.automatico ? ' · automático' : ''}</div>}</td>
            <td className="linha" style={{ gap: 6, justifyContent: 'flex-end' }}>
              {l.situacao !== 'APROVADO' && <BotaoAcao classe="btn sm" acao={() => acao('APROVAR', [l.matricula])}>Liberar</BotaoAcao>}
              {l.situacao === 'PENDENTE' && <button className="btn perigo sec sm" onClick={() => { setMotivo(''); setRecusar([l.matricula]); }}>Recusar</button>}
              {l.situacao === 'APROVADO' && <BotaoAcao classe="btn sec sm" acao={() => acao('REENVIAR', [l.matricula])}>Reenviar e-mail</BotaoAcao>}
              {l.situacao === 'APROVADO' && <BotaoAcao classe="btn sec sm" confirmar={`A senha de ${l.nome} deixa de valer e ${l.nome.split(' ')[0]} recebe por e-mail um link para criar outra. Continuar?`} acao={() => acao('SENHA_PADRAO', [l.matricula])}><KeyRound size={14} />Novo link de senha</BotaoAcao>}
              {l.situacao !== 'BLOQUEADO' && <BotaoAcao classe="btn perigo sec sm" confirmar={`Bloquear ${l.nome} no Minhas Metas?`} acao={() => acao('BLOQUEAR', [l.matricula])}>Bloquear</BotaoAcao>}
            </td></tr>)}</tbody></table>}</div>
    </div>
    {recusar && <Modal titulo={`Recusar ${recusar.length} pedido(s)`} sub="O administrador da empresa recebe o motivo no sino e pode corrigir e enviar de novo." aoFechar={() => setRecusar(null)}
      rodape={<BotaoAcao classe="btn perigo" desabilitado={motivo.trim().length < 3} acao={async () => { await acao('RECUSAR', recusar, motivo.trim()); setRecusar(null); }}>Recusar</BotaoAcao>}>
      <label className="col" style={{ gap: 6 }}><span>Motivo</span><textarea className="inp" rows={3} maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: e-mail errado no cadastro, pessoa não é da equipe de vendas" /></label>
    </Modal>}
  </div>;
}
