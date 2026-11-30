import { useEffect, useState } from 'react';
import { collection, doc, query, orderBy, limit, where } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { LINKS, EnviarMensagem, Destino } from './links';
import { Topo, Aviso, Modal, Campo, BotaoAcao, SeloStatus, fmtData, fmtCnpj, fmtCpf, fmtTel, brl, useToast, mascaraTel, codigoEmpresa } from '../ui';

const R = (c: string) => collection(db, 'plataforma', 'registro', c);
const Carregando = () => <p className="mut">Carregando…</p>;

/** Link de cadastro com a mensagem pronta (WhatsApp e e-mail). */
function LinkCadastro() {
  const toast = useToast(), link = LINKS().cadastro; const [env, setEnv] = useState(false);
  return <div className="card col">
    <b>Link de cadastro para empresas</b>
    <p className="mut" style={{ margin: 0 }}>Envie para a empresa. Ela preenche os dados, o pedido aparece aqui embaixo e você aprova. Todos os links estão em Links e mensagens.</p>
    <div className="linha" style={{ flexWrap: 'wrap', gap: 8 }}>
      <input className="inp" readOnly value={link} onFocus={(e) => e.target.select()} style={{ flex: '1 1 260px' }} aria-label="Link de cadastro" />
      <button className="btn sec" onClick={() => navigator.clipboard.writeText(link).then(() => toast('Link copiado'))}>Copiar link</button>
      <button className="btn" onClick={() => setEnv(true)}>Enviar por WhatsApp ou e-mail</button>
    </div>
    {env && <EnviarMensagem modelo="cadastro" aoFechar={() => setEnv(false)} />}
  </div>;
}

export function Solicitacoes() {
  const [filtro, setFiltro] = useState('PENDENTE');
  const { itens, erro } = useLista(query(R('solicitacoes'), where('status', '==', filtro), orderBy('criadoEm', 'desc'), limit(100)), [filtro]);
  const [sel, setSel] = useState<any>(null); const [motivo, setMotivo] = useState(''); const toast = useToast(); const [boas, setBoas] = useState<Destino | null>(null);
  return <div className="col">
    <Topo titulo="Solicitações de empresas" sub="Análise dos dados de identificação. Dados comerciais e financeiros não fazem parte da análise." />
    <LinkCadastro />
    <div className="abas" style={{ maxWidth: 420 }}>{[['PENDENTE', 'Pendentes'], ['APROVADA', 'Aprovadas'], ['REPROVADA', 'Reprovadas']].map(([k, t]) => <button key={k} className={filtro === k ? 'on' : ''} onClick={() => setFiltro(k)}>{t}</button>)}</div>
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <div className="card rolagem">{!itens ? <Carregando /> : !itens.length ? <div className="vazio">Nenhuma solicitação.</div> :
      <table className="tab"><thead><tr><th>Empresa</th><th>CNPJ</th><th>Cidade</th><th>Responsável</th><th>Enviada</th><th></th></tr></thead><tbody>
        {itens.map((s: any) => <tr key={s.id}><td><b>{s.nomeFantasia || s.razaoSocial}</b><div className="peq mut">{s.razaoSocial}</div></td><td>{fmtCnpj(s.cnpj)}</td><td>{s.cidade}/{s.uf}</td><td>{s.responsavel?.nome}</td><td>{fmtData(s.criadoEm)}</td>
          <td style={{ textAlign: 'right' }}>{s.status === 'PENDENTE' ? <button className="btn sm" onClick={() => { setSel(s); setMotivo(''); }}>Analisar</button> : s.tenantId ? <span className="mono">{codigoEmpresa(s.tenantId)}</span> : <span className="peq mut">{s.motivo}</span>}</td></tr>)}
      </tbody></table>}</div>
    {boas && <EnviarMensagem modelo="aprovada" destino={boas} aoFechar={() => setBoas(null)} />}
    {sel && <Modal titulo="Analisar solicitação" aoFechar={() => setSel(null)} rodape={<>
      <BotaoAcao classe="btn perigo" acao={async () => { await api('reprovarEmpresa', { solicitacaoId: sel.id, motivo }); toast('Solicitação reprovada'); setSel(null); }} desabilitado={motivo.trim().length < 5}>Reprovar</BotaoAcao>
      <BotaoAcao acao={async () => { const r = await api('aprovarEmpresa', { solicitacaoId: sel.id }); toast(`Aprovada. Empresa código ${codigoEmpresa(r.tid)} criada.${r.emailEnviado ? ' E-mail de boas-vindas enviado.' : ''}`); setBoas({ nome: sel.responsavel?.nome, empresa: sel.nomeFantasia || sel.razaoSocial, telefone: sel.responsavel?.telefone, email: sel.responsavel?.email }); setSel(null); }} confirmar="Aprovar e criar o ambiente independente desta empresa?">Aprovar e criar ambiente</BotaoAcao></>}>
      <div className="grade g2">
        <div><span className="peq mut">Razão social</span><div><b>{sel.razaoSocial}</b></div></div><div><span className="peq mut">Nome fantasia</span><div>{sel.nomeFantasia || '—'}</div></div>
        <div><span className="peq mut">CNPJ</span><div>{fmtCnpj(sel.cnpj)}</div></div><div><span className="peq mut">Cidade</span><div>{sel.cidade}/{sel.uf}</div></div>
        <div><span className="peq mut">Lojas informadas</span><div>{sel.qtdLojas}</div></div><div><span className="peq mut">Plano desejado</span><div>{sel.planoDesejado || '—'}</div></div>
        <div><span className="peq mut">Responsável</span><div>{sel.responsavel?.nome}</div><div className="peq">{fmtCpf(sel.responsavel?.cpf)}</div></div>
        <div><span className="peq mut">Contato</span><div>{sel.responsavel?.email}</div><div className="peq">{fmtTel(sel.responsavel?.telefone)}</div></div>
      </div>
      <div style={{ marginTop: 14 }}><Campo rotulo="Motivo (obrigatório para reprovar)"><textarea className="inp" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo></div>
    </Modal>}
  </div>;
}

export function Empresas() {
  const { itens, erro } = useLista(query(R('empresas'), orderBy('criadoEm', 'desc'), limit(500)));
  const planos = useLista(query(R('planos'), orderBy('nome'))).itens || [];
  const [sit, setSit] = useState<any>(null); const [ass, setAss] = useState<any>(null); const [motivo, setMotivo] = useState(''); const toast = useToast(); const [env, setEnv] = useState<Destino | null>(null);
  return <div className="col">
    <Topo titulo="Empresas e assinaturas" sub="Somente identificação, situação de acesso e assinatura. A plataforma não vê vendas, estoque, clientes nem valores das empresas." />
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <div className="card rolagem">{!itens ? <Carregando /> : !itens.length ? <div className="vazio">Nenhuma empresa aprovada ainda.</div> :
      <table className="tab"><thead><tr><th>Código</th><th>Empresa</th><th>Situação</th><th>Plano e assinatura</th><th>Uso</th><th></th></tr></thead><tbody>
        {itens.map((e: any) => <tr key={e.id}><td className="mono">{codigoEmpresa(e.tenantId, e.codigo)}</td><td><b>{e.nomeFantasia || e.razaoSocial}</b><div className="peq mut">{fmtCnpj(e.cnpj)} · {e.cidade}/{e.uf}</div></td>
          <td><SeloStatus s={e.situacao} /></td><td>{e.plano || '—'}<div><SeloStatus s={e.assinatura?.situacao || 'SEM_PLANO'} /> {e.assinatura?.valor ? <span className="peq">{brl(e.assinatura.valor)}/mês</span> : null}</div></td>
          <td className="peq">{e.qtdLojas || 0}{e.limiteLojas ? '/' + e.limiteLojas : ''} lojas<br />{e.qtdUsuarios || 0}{e.limiteUsuarios ? '/' + e.limiteUsuarios : ''} usuários</td>
          <td style={{ textAlign: 'right' }}><div className="linha fim"><button className="btn sec sm" onClick={() => setEnv({ nome: e.responsavelNome, empresa: e.nomeFantasia || e.razaoSocial, email: e.responsavelEmail, telefone: e.responsavelTelefone })}>Enviar acesso</button><button className="btn sec sm" onClick={() => setAss({ ...e, planoId: e.assinatura?.planoId || '', sit: e.assinatura?.situacao === 'SEM_PLANO' ? 'EM_DIA' : e.assinatura?.situacao, valor: e.assinatura?.valor || '', dia: e.assinatura?.diaVencimento || 10 })}>Assinatura</button>
            <button className={'btn sm ' + (e.situacao === 'ATIVA' ? 'perigo' : '')} onClick={() => { setSit(e); setMotivo(''); }}>{e.situacao === 'ATIVA' ? 'Suspender' : 'Reativar'}</button></div></td></tr>)}
      </tbody></table>}</div>
    {env && <EnviarMensagem modelo="aprovada" destino={env} aoFechar={() => setEnv(null)} />}
    {sit && <Modal titulo={(sit.situacao === 'ATIVA' ? 'Suspender ' : 'Reativar ') + (sit.nomeFantasia || sit.razaoSocial)} aoFechar={() => setSit(null)} rodape={
      <BotaoAcao classe={sit.situacao === 'ATIVA' ? 'btn perigo' : 'btn'} desabilitado={motivo.trim().length < 5} acao={async () => { await api('alterarSituacaoEmpresa', { tenantId: sit.tenantId, situacao: sit.situacao === 'ATIVA' ? 'SUSPENSA' : 'ATIVA', motivo }); toast('Situação alterada'); setSit(null); }}>Confirmar</BotaoAcao>}>
      {sit.situacao === 'ATIVA' && <Aviso tipo="alerta">Com o ambiente suspenso, nenhum usuário da empresa consegue acessar o DATACON até a reativação. A empresa é notificada.</Aviso>}
      <div style={{ marginTop: 12 }}><Campo rotulo="Motivo (conforme o contrato)"><textarea className="inp" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo></div>
    </Modal>}
    {ass && <Modal titulo="Assinatura" aoFechar={() => setAss(null)} rodape={
      <BotaoAcao acao={async () => { await api('definirAssinatura', { tenantId: ass.tenantId, planoId: ass.planoId || null, situacao: ass.sit, valor: Number(ass.valor) || 0, diaVencimento: Number(ass.dia) }); toast('Assinatura salva'); setAss(null); }}>Salvar</BotaoAcao>}>
      <div className="grade g2">
        <Campo rotulo="Plano"><select className="inp" value={ass.planoId} onChange={(e) => setAss({ ...ass, planoId: e.target.value, valor: planos.find((p: any) => p.id === e.target.value)?.valorMensal ?? ass.valor })}><option value="">Sem plano</option>{planos.map((p: any) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Campo>
        <Campo rotulo="Situação"><select className="inp" value={ass.sit} onChange={(e) => setAss({ ...ass, sit: e.target.value })}>{[['EM_DIA', 'Em dia'], ['PENDENTE', 'Pendente'], ['ATRASADA', 'Atrasada'], ['CORTESIA', 'Cortesia'], ['CANCELADA', 'Cancelada']].map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
        <Campo rotulo="Valor mensal (R$)"><input className="inp" type="number" step="0.01" value={ass.valor} onChange={(e) => setAss({ ...ass, valor: e.target.value })} /></Campo>
        <Campo rotulo="Dia do vencimento"><input className="inp" type="number" min={1} max={28} value={ass.dia} onChange={(e) => setAss({ ...ass, dia: e.target.value })} /></Campo>
      </div>
      <p className="peq mut">A cobrança automática depende de integração com um provedor de pagamentos (pendente). Por enquanto a situação é atualizada aqui.</p>
    </Modal>}
  </div>;
}

export function AprovacoesUsuarios() {
  const { itens, erro } = useLista(query(collection(db, 'plataforma', 'config', 'aprovacoesUsuarios'), where('status', '==', 'PENDENTE'), limit(200)));
  const cfg = useDoc(doc(db, 'plataforma', 'config'));
  const [mot, setMot] = useState<Record<string, string>>({}); const toast = useToast();
  return <div className="col">
    <Topo titulo="Liberação de usuários" sub="Etapa da plataforma no fluxo de gerentes e vendedores: mostra só o nome, o perfil e a empresa." />
    {cfg && !cfg.aprovarUsuariosEmpresas && <Aviso>Esta etapa está desligada: os usuários são liberados só pela própria empresa. Ligue em Configurações.</Aviso>}
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <div className="card rolagem">{!itens ? <Carregando /> : !itens.length ? <div className="vazio">Nenhum usuário aguardando liberação.</div> :
      <table className="tab"><thead><tr><th>Nome</th><th>Perfil</th><th>Empresa</th><th>Pedido</th><th></th></tr></thead><tbody>
        {itens.map((a: any) => <tr key={a.id}><td>{a.nome}</td><td>{a.papel}</td><td>{a.empresaNome} <span className="mono mut">{codigoEmpresa(a.tenantId)}</span></td><td>{fmtData(a.em)}</td>
          <td><div className="linha fim"><input className="inp" style={{ height: 31, width: 180 }} placeholder="Motivo (se reprovar)" value={mot[a.id] || ''} onChange={(e) => setMot({ ...mot, [a.id]: e.target.value })} />
            <BotaoAcao classe="btn perigo sm" desabilitado={(mot[a.id] || '').length < 3} acao={async () => { await api('aprovarUsuarioPlataforma', { id: a.id, aprovar: false, motivo: mot[a.id] }); toast('Reprovado'); }}>Reprovar</BotaoAcao>
            <BotaoAcao classe="btn sm" acao={async () => { await api('aprovarUsuarioPlataforma', { id: a.id, aprovar: true }); toast('Liberado. A empresa gera o link de ativação.'); }}>Liberar</BotaoAcao></div></td></tr>)}
      </tbody></table>}</div>
  </div>;
}

export function Planos() {
  const { itens } = useLista(query(R('planos'), orderBy('nome')));
  const [f, setF] = useState<any>(null); const toast = useToast();
  return <div className="col">
    <Topo titulo="Planos" sub="Planos de assinatura do DATACON e os limites de lojas e usuários de cada um." acoes={<button className="btn" onClick={() => setF({ nome: '', valorMensal: '', limiteLojas: '', limiteUsuarios: '', descricao: '', ativo: true })}>Novo plano</button>} />
    <div className="card rolagem">{!itens ? <Carregando /> : !itens.length ? <div className="vazio">Nenhum plano cadastrado.</div> :
      <table className="tab"><thead><tr><th>Plano</th><th>Valor mensal</th><th>Lojas</th><th>Usuários</th><th>Situação</th><th></th></tr></thead><tbody>
        {itens.map((p: any) => <tr key={p.id}><td><b>{p.nome}</b><div className="peq mut">{p.descricao}</div></td><td>{brl(p.valorMensal)}</td><td>{p.limiteLojas || 'Sem limite'}</td><td>{p.limiteUsuarios || 'Sem limite'}</td><td><SeloStatus s={p.ativo ? 'ATIVO' : 'INATIVA'} /></td><td style={{ textAlign: 'right' }}><button className="btn sec sm" onClick={() => setF({ ...p })}>Alterar</button></td></tr>)}
      </tbody></table>}</div>
    {f && <Modal titulo={f.id ? 'Alterar plano' : 'Novo plano'} aoFechar={() => setF(null)} rodape={<BotaoAcao acao={async () => { await api('salvarPlano', f); toast('Plano salvo'); setF(null); }}>Salvar</BotaoAcao>}>
      <div className="grade g2">
        <Campo rotulo="Nome"><input className="inp" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
        <Campo rotulo="Valor mensal (R$)"><input className="inp" type="number" step="0.01" value={f.valorMensal} onChange={(e) => setF({ ...f, valorMensal: e.target.value })} /></Campo>
        <Campo rotulo="Limite de lojas" dica="Vazio = sem limite"><input className="inp" type="number" value={f.limiteLojas || ''} onChange={(e) => setF({ ...f, limiteLojas: e.target.value })} /></Campo>
        <Campo rotulo="Limite de usuários" dica="Vazio = sem limite"><input className="inp" type="number" value={f.limiteUsuarios || ''} onChange={(e) => setF({ ...f, limiteUsuarios: e.target.value })} /></Campo>
      </div>
      <div style={{ marginTop: 12 }} className="col"><Campo rotulo="Descrição"><input className="inp" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Campo>
        <label className="linha"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Plano ativo (aparece no cadastro de empresas)</label></div>
    </Modal>}
  </div>;
}

export function Equipe() {
  const { itens } = useLista(query(collection(db, 'plataforma', 'equipe', 'usuarios')));
  const [f, setF] = useState<any>(null); const [link, setLink] = useState(''); const toast = useToast(); const s = useSessao();
  return <div className="col">
    <Topo titulo="Equipe de suporte" sub="Pessoas que atendem pelo suporte DATACON. Elas só veem dados de uma empresa quando a própria empresa autoriza, por prazo." acoes={<button className="btn" onClick={() => { setF({ nome: '', email: '' }); setLink(''); }}>Novo membro</button>} />
    <div className="card rolagem">{!itens ? <Carregando /> : <table className="tab"><thead><tr><th>Nome</th><th>E-mail</th><th>Função</th><th>Situação</th><th></th></tr></thead><tbody>
      {itens.map((u: any) => <tr key={u.id}><td>{u.nome}</td><td>{u.email}</td><td>{u.papel === 'OWNER' ? 'Proprietário' : 'Suporte'}</td><td><SeloStatus s={u.ativo ? 'ATIVO' : 'BLOQUEADO'} /></td>
        <td style={{ textAlign: 'right' }}>{u.papel !== 'OWNER' && u.id !== s.user?.uid && <BotaoAcao classe={'btn sm ' + (u.ativo ? 'perigo' : 'sec')} acao={() => api('salvarMembroPlataforma', { uid: u.id, ativo: !u.ativo })}>{u.ativo ? 'Desativar' : 'Reativar'}</BotaoAcao>}</td></tr>)}
    </tbody></table>}</div>
    {f && <Modal titulo="Novo membro do suporte" aoFechar={() => setF(null)} rodape={!link && <BotaoAcao acao={async () => { const r = await api('salvarMembroPlataforma', f); setLink(r.link); toast('Membro cadastrado'); }}>Cadastrar</BotaoAcao>}>
      {!link ? <div className="grade g2"><Campo rotulo="Nome"><input className="inp" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo><Campo rotulo="E-mail"><input className="inp" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Campo></div>
        : <div className="col"><Aviso tipo="ok">Cadastrado. Envie este link para a pessoa criar a senha. Depois ela precisa ativar a verificação em duas etapas.</Aviso><textarea className="inp mono" readOnly value={link} /><button className="btn sec" onClick={() => navigator.clipboard.writeText(link).then(() => toast('Link copiado'))}>Copiar link</button></div>}
    </Modal>}
  </div>;
}

export function Bloqueios() {
  const [login, setLogin] = useState(''); const [motivo, setMotivo] = useState(''); const toast = useToast();
  const exec = (bloquear: boolean) => async () => { const r = await api('bloquearAcessoPlataforma', { login, motivo, bloquear }); toast(`${bloquear ? 'Bloqueado' : 'Desbloqueado'}: ${r.nome || login}`); setMotivo(''); };
  return <div className="col">
    <Topo titulo="Bloqueio de acesso à plataforma" sub="Bloqueia ou libera uma conta em todo o DATACON (todas as empresas). Use em caso de abuso, fraude ou ordem contratual." />
    <div className="card col" style={{ maxWidth: 560 }}>
      <Campo rotulo="CPF ou e-mail da conta"><input className="inp" value={login} onChange={(e) => setLogin(e.target.value)} /></Campo>
      <Campo rotulo="Motivo"><textarea className="inp" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
      <div className="linha fim"><BotaoAcao classe="btn sec" desabilitado={!login || motivo.length < 5} acao={exec(false)}>Desbloquear</BotaoAcao><BotaoAcao classe="btn perigo" desabilitado={!login || motivo.length < 5} confirmar="Bloquear o acesso desta conta em toda a plataforma?" acao={exec(true)}>Bloquear</BotaoAcao></div>
    </div>
  </div>;
}

export function Delegacoes() {
  const s = useSessao();
  const { itens } = useLista(s.user ? query(collection(db, 'plataforma', 'equipe', 'usuarios', s.user.uid, 'delegacoes'), orderBy('expiraEm', 'desc'), limit(50)) : null, [s.user?.uid]);
  const [res, setRes] = useState<any>(null);
  const ativo = (d: any) => d.status === 'ATIVO' && d.expiraEm > Date.now();
  return <div className="col">
    <Topo titulo="Acessos autorizados pelas empresas" sub="Assistência excepcional: só os módulos e o prazo que a empresa autorizou. Cada consulta fica registrada na auditoria da empresa e da plataforma." />
    <div className="card rolagem">{!itens ? <Carregando /> : !itens.length ? <div className="vazio">Nenhuma empresa autorizou acesso para você.</div> :
      <table className="tab"><thead><tr><th>Empresa</th><th>Motivo</th><th>Vence</th><th>Situação</th><th>Consultar</th></tr></thead><tbody>
        {itens.map((d: any) => <tr key={d.id}><td>{d.empresaNome}<div className="mono mut">{codigoEmpresa(d.tenantId)}</div></td><td>{d.motivo}{d.chamado ? <div className="peq mut">Chamado {d.chamado}</div> : null}</td><td>{fmtData(d.expiraEm)}</td>
          <td><SeloStatus s={ativo(d) ? 'ATIVO' : d.status === 'ATIVO' ? 'EXPIRADO' : d.status} /></td>
          <td><div className="linha">{ativo(d) && d.modulos.map((m: string) => <BotaoAcao key={m} classe="btn sec sm" acao={async () => setRes(await api('consultaDelegada', { tenantId: d.tenantId, delegacaoId: d.delegacaoId, modulo: m }))}>{m}</BotaoAcao>)}</div></td></tr>)}
      </tbody></table>}</div>
    {res && <Modal larga titulo={`Consulta autorizada: ${res.modulo}`} aoFechar={() => setRes(null)}>
      {!res.itens.length ? <div className="vazio">Sem registros.</div> : <div className="rolagem"><table className="tab"><thead><tr>{Object.keys(res.itens[0]).map((k) => <th key={k}>{k}</th>)}</tr></thead><tbody>
        {res.itens.map((r: any) => <tr key={r.id}>{Object.keys(res.itens[0]).map((k) => <td key={k} className="peq">{typeof r[k] === 'object' && r[k] !== null ? JSON.stringify(r[k]) : k === 'em' ? fmtData(r[k]) : String(r[k] ?? '—')}</td>)}</tr>)}
      </tbody></table></div>}
    </Modal>}
  </div>;
}

export function AuditoriaSaaS() {
  const { itens } = useLista(query(collection(db, 'plataforma', 'auditoria', 'registros'), orderBy('seq', 'desc'), limit(300)));
  const [v, setV] = useState<any>(null);
  return <div className="col">
    <Topo titulo="Auditoria da plataforma" sub="Cadastros, aprovações, suspensões, assinaturas, acessos autorizados e eventos da plataforma. Registros imutáveis e encadeados." acoes={<BotaoAcao classe="btn sec" acao={async () => setV(await api('verificarAuditoriaPlataforma'))}>Verificar integridade</BotaoAcao>} />
    {v && <Aviso tipo={v.ok ? 'ok' : 'erro'}>{v.ok ? `Íntegra: ${v.total} registros conferidos, nenhuma alteração ou exclusão.` : `ALTERAÇÃO DETECTADA no registro ${v.quebraEm}: ${v.motivo}.`}</Aviso>}
    <TabelaAuditoria itens={itens} />
  </div>;
}

export function TabelaAuditoria({ itens }: { itens: any[] | null }) {
  const [sel, setSel] = useState<any>(null);
  return <><div className="card rolagem">{!itens ? <Carregando /> : !itens.length ? <div className="vazio">Sem registros.</div> :
    <table className="tab"><thead><tr><th>Nº</th><th>Data</th><th>Operação</th><th>Quem</th><th>Motivo</th><th></th></tr></thead><tbody>
      {itens.map((r: any) => <tr key={r.id}><td className="mono">{r.seq}</td><td>{fmtData(r.em)}</td><td>{r.operacao}</td><td>{r.nome}<div className="peq mut">{r.papel}</div></td><td className="peq">{r.motivo || '—'}</td><td><button className="btn sec sm" onClick={() => setSel(r)}>Detalhes</button></td></tr>)}
    </tbody></table>}</div>
    {sel && <Modal larga titulo={`Registro ${sel.seq}`} aoFechar={() => setSel(null)}><pre className="mono" style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{JSON.stringify(sel, null, 2)}</pre></Modal>}</>;
}

export function Tecnico() {
  const er = useLista(query(collection(db, 'plataforma', 'tecnico', 'erros'), orderBy('em', 'desc'), limit(100))).itens;
  const ac = useLista(query(collection(db, 'plataforma', 'tecnico', 'acessos'), orderBy('em', 'desc'), limit(100))).itens;
  return <div className="col">
    <Topo titulo="Logs técnicos e de segurança" sub="Erros do servidor (sem os dados enviados) e registro de logins (conta, data, IP e navegador)." />
    <IntegridadeBackups />
    <div className="card rolagem"><h2>Erros</h2>{!er ? <Carregando /> : !er.length ? <div className="vazio">Nenhum erro registrado.</div> : <table className="tab"><tbody>{er.map((e: any) => <tr key={e.id}><td className="mono">{e.id}</td><td>{fmtData(e.em)}</td><td>{e.funcao}</td><td className="peq">{e.mensagem}</td></tr>)}</tbody></table>}</div>
    <div className="card rolagem"><h2>Logins</h2>{!ac ? <Carregando /> : !ac.length ? <div className="vazio">Nenhum login registrado.</div> : <table className="tab"><tbody>{ac.map((e: any) => <tr key={e.id}><td>{fmtData(e.em)}</td><td className="mono">{e.uid}</td><td>{e.ip}</td><td className="peq">{e.navegador}</td><td>{e.recusado ? <SeloStatus s="BLOQUEADO" /> : null}</td></tr>)}</tbody></table>}</div>
  </div>;
}

export function ConfigPlataforma() {
  const cfg = useDoc(doc(db, 'plataforma', 'config')); const toast = useToast();
  return <div className="col">
    <Topo titulo="Configurações da plataforma" />
    <div className="card col" style={{ maxWidth: 640 }}>
      <label className="linha" style={{ alignItems: 'flex-start' }}><input type="checkbox" checked={Boolean(cfg?.aprovarUsuariosEmpresas)} onChange={async (e) => { try { await api('salvarConfigPlataforma', { aprovarUsuariosEmpresas: e.target.checked }); toast('Configuração salva'); } catch (er: any) { toast(er.message, true); } }} style={{ marginTop: 4 }} />
        <span><b>Liberação de gerentes e vendedores pela plataforma</b><br /><span className="mut peq">Depois da aprovação da empresa, o novo usuário também precisa ser liberado aqui (a plataforma vê só nome, perfil e empresa).</span></span></label>
    </div>
    <MetasPlataforma />
  </div>;
}

/** Minhas Metas: ligado uma vez aqui, vale para todas as empresas. O segredo também vai no servidor da NexumCell (DATACON_SEGREDO). */
function MetasPlataforma() {
  const toast = useToast(), [st, setSt] = useState<any>(null), [f, setF] = useState<any>(null), [n, setN] = useState(0), [gerado, setGerado] = useState('');
  useEffect(() => { api('statusMetasPlataforma').then((x) => { setSt(x); setF({ ativo: x.ativo, url: x.url, segredo: '' }); }).catch(() => setSt(false)); }, [n]);
  if (!st || !f) return null;
  return <div className="card col" style={{ maxWidth: 640 }}>
    <b>Minhas Metas (NexumCell)</b>
    <span className="mut peq">De hora em hora, as vendas pagas de cada vendedor e gerente de todas as empresas vão para o app Minhas Metas. Cada loja vira uma loja no app; o gerente define as metas entrando com o CPF.</span>
    {st.porVariavel ? <Aviso tipo="ok">Ligado pela variável MINHAS_METAS_SEGREDO do servidor.</Aviso> : <>
      <label className="linha"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Ligado</label>
      <Campo rotulo="Endereço do servidor da NexumCell"><input className="inp" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Campo>
      <span className="peq mut">{st.temSegredo ? 'Segredo compartilhado já configurado.' : 'Falta o segredo compartilhado: toque em "Gerar segredo".'}</span>
      {gerado && <Aviso tipo="alerta"><b>Copie agora (aparece uma vez só):</b><div className="mono" style={{ wordBreak: 'break-all', margin: '6px 0', fontSize: 13 }}>{gerado}</div>Cole no Cloudflare, no servidor da NexumCell: Settings → Variables and Secrets → Add → tipo Secret, nome <b>DATACON_SEGREDO</b>.</Aviso>}
      <div className="linha"><BotaoAcao acao={async () => { await api('salvarMetasPlataforma', f); toast('Salvo'); setN(n + 1); }}>Salvar</BotaoAcao>
        <BotaoAcao classe="btn sec" confirmar={st.temSegredo ? 'Gerar um segredo novo? O antigo deixa de valer e você terá de colar o novo na NexumCell.' : undefined} acao={async () => { const r = await api('salvarMetasPlataforma', { ...f, ativo: true, gerar: true }); setGerado(r.segredoGerado); setN(n + 1); }}>Gerar segredo</BotaoAcao>
        {st.ativo && <BotaoAcao classe="btn sec" acao={async () => setSt({ ...(await api('statusMetasPlataforma', { testar: true })) })}>Testar conexão</BotaoAcao>}</div></>}
    {st.teste && <Aviso tipo={st.teste.ok ? 'ok' : 'erro'}>{st.teste.mensagem}</Aviso>}
  </div>;
}

/** Cancelamento administrativo (item 6): só o protocolo e a situação; sem cliente, produtos ou valores. */
export function CancelamentoAdm() {
  const { itens: empresas } = useLista(query(R('empresas'), orderBy('nomeFantasia'), limit(500)));
  const [f, setF] = useState({ tenantId: '', protocolo: '', motivo: '', referencia: '', acao: 'CANCELAR' }); const [o, setO] = useState<any>(null); const toast = useToast();
  return <div className="col">
    <Topo titulo="Cancelamento administrativo de ordens" sub="Função específica para ordens abertas, a pedido da empresa. Mostra só o mínimo necessário e fica registrada na auditoria da plataforma e da empresa, que é notificada." />
    <div className="card col" style={{ maxWidth: 720 }}>
      <div className="grade g2">
        <Campo rotulo="Empresa"><select className="inp" value={f.tenantId} onChange={(e) => { setF({ ...f, tenantId: e.target.value }); setO(null); }}><option value="">Escolha</option>{(empresas || []).map((e: any) => <option key={e.id} value={e.tenantId}>{e.nomeFantasia || e.razaoSocial} ({e.tenantId})</option>)}</select></Campo>
        <Campo rotulo="Protocolo"><input className="inp mono" placeholder="VEN-000123" value={f.protocolo} onChange={(e) => { setF({ ...f, protocolo: e.target.value.toUpperCase() }); setO(null); }} /></Campo>
      </div>
      <div><BotaoAcao classe="btn sec" desabilitado={!f.tenantId || !f.protocolo} acao={async () => setO(await api('consultarOrdemAdministrativa', { tenantId: f.tenantId, protocolo: f.protocolo }))}>Verificar a ordem</BotaoAcao></div>
      {o && <>
        <div className="grade g3"><div><span className="peq mut">Protocolo</span><div className="mono">{o.protocolo}</div></div><div><span className="peq mut">Tipo</span><div>{o.tipo}</div></div><div><span className="peq mut">Situação</span><div>{o.situacao}</div></div><div><span className="peq mut">Criada em</span><div>{fmtData(o.criadaEm)}</div></div><div><span className="peq mut">Loja</span><div>{o.loja}</div></div><div><span className="peq mut">Pedido da empresa no sistema</span><div>{o.cancelamentoSolicitadoPelaEmpresa ? 'Sim' : 'Não'}</div></div></div>
        {o.motivoInelegivel ? <Aviso tipo="alerta">Não pode ser cancelada administrativamente: {o.motivoInelegivel}</Aviso> : <>
          <Campo rotulo="Referência da solicitação (chamado ou documento)"><input className="inp" value={f.referencia} onChange={(e) => setF({ ...f, referencia: e.target.value })} /></Campo>
          <Campo rotulo="Motivo"><textarea className="inp" value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></Campo>
          <Campo rotulo="Ação"><select className="inp" value={f.acao} onChange={(e) => setF({ ...f, acao: e.target.value })}><option value="CANCELAR">Cancelar a ordem</option><option value="EXCLUIR">Excluir a ordem aberta (fica oculta nas listas; histórico preservado)</option></select></Campo>
          <div><BotaoAcao classe="btn perigo" desabilitado={f.motivo.length < 10 || !f.referencia} confirmar="Executar e notificar a empresa?" acao={async () => { const r = await api('cancelamentoAdministrativo', f); setO({ ...r, motivoInelegivel: 'Executado.' }); toast('Feito. A empresa foi notificada.'); }}>Executar</BotaoAcao></div></>}
      </>}
    </div>
  </div>;
}

/** Monitoramento de integridade e backups (item 44): só resultado técnico, nenhum dado de empresa. */
function IntegridadeBackups() {
  const toast = useToast();
  const ig = useLista(query(collection(db, 'plataforma', 'tecnico', 'integridade'), orderBy('em', 'desc'), limit(14))).itens;
  const bk = useLista(query(collection(db, 'plataforma', 'tecnico', 'backups'), orderBy('em', 'desc'), limit(8))).itens;
  const tr = useLista(query(collection(db, 'plataforma', 'tecnico', 'testesRestauracao'), orderBy('em', 'desc'), limit(6))).itens;
  return <div className="grade g3">
    <div className="card col"><div className="linha entre"><h2>Integridade</h2><BotaoAcao classe="btn sec sm" acao={async () => { const r = await api('verificarIntegridadeAgora'); toast(r.ok ? `Tudo íntegro (${r.escopos} cadeias)` : `${r.falhas.length} problema(s)`, !r.ok); }}>Verificar agora</BotaoAcao></div>
      <span className="peq mut">Todo dia às 4h30: cadeia da auditoria da plataforma e de cada empresa e amostra dos documentos guardados.</span>
      {!ig ? <Carregando /> : !ig.length ? <div className="vazio">Ainda não rodou.</div> : ig.map((x: any) => <div key={x.id} className="linha entre peq"><span>{fmtData(x.em)}</span><span className={'selo ' + (x.ok ? 'ok' : '')} style={x.ok ? {} : { color: 'var(--erro)' }}>{x.ok ? `${x.escopos} íntegras` : `${x.falhas.length} falha(s)`}</span></div>)}
      {(ig?.[0]?.falhas?.length || 0) > 0 && <Aviso tipo="erro">{ig![0].falhas.map((f: any) => `${f.escopo}: ${f.motivo}`).join(' · ')}</Aviso>}</div>
    <div className="card col"><div className="linha entre"><h2>Backups</h2><BotaoAcao classe="btn sec sm" acao={async () => { const r = await api('exportarAgora'); toast(r.destino ? `Exportação iniciada em ${r.destino}` : 'BACKUP_BUCKET não configurado', !r.destino); }}>Exportar agora</BotaoAcao></div>
      <span className="peq mut">Backup gerenciado diário (14 dias) e recuperação pontual de 7 dias no próprio Firestore; exportação completa todo domingo às 3h para o bucket de backup.</span>
      {!bk ? <Carregando /> : !bk.length ? <div className="vazio">Nenhuma exportação ainda.</div> : bk.map((x: any) => <div key={x.id} className="peq"><span className={'selo ' + (x.ok ? 'ok' : '')}>{x.ok ? 'Iniciada' : 'Falhou'}</span> {fmtData(x.em)}<div className="mut">{x.destino || ''} {x.ok ? '' : x.mensagem}</div></div>)}</div>
    <div className="card col"><h2>Testes de restauração</h2><span className="peq mut">Mensal, na homologação (tests/restauracao.sh): exporta, restaura num banco separado e confere empresa por empresa.</span>
      {!tr ? <Carregando /> : !tr.length ? <div className="vazio">Nenhum teste registrado.</div> : tr.map((x: any) => <div key={x.id} className="linha entre peq"><span>{fmtData(x.em)}</span><span className={'selo ' + (x.resultado && !x.resultado.falhas.length ? 'ok' : '')}>{!x.resultado ? 'incompleto' : x.resultado.falhas.length ? 'falhou' : 'aprovado'}</span></div>)}</div>
  </div>;
}
