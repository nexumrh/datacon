import { useEffect, useMemo, useState } from 'react';
import { Download, ShieldCheck, ScrollText, Users, AlertTriangle, Clock } from 'lucide-react';
import { collection, doc, query, orderBy, limit, where } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { LINKS, EnviarMensagem, Destino } from './links';
import { Topo, Aviso, Modal, Campo, BotaoAcao, SeloStatus, fmtData, fmtCnpj, fmtCpf, fmtTel, brl, useToast, codigoEmpresa, Kpi, Abas } from '../ui';

const R = (c: string) => collection(db, 'plataforma', 'registro', c);
const Carregando = () => <p className="mut">Carregando…</p>;

export { Solicitacoes, Empresas, AprovacoesUsuarios, Planos } from './master2';
import { TabelaAuditoria as TabelaAud2, Tecnico as Tecnico2 } from './master2';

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
  const [dias, setDias] = useState<number>(7), [de, setDe] = useState(''), [ate, setAte] = useState('');
  const ini = dias > 0 ? Date.now() - dias * 864e5 : de ? new Date(de + 'T00:00:00').getTime() : 0, fim = dias === 0 && ate ? new Date(ate + 'T23:59:59').getTime() : 0;
  const q = useMemo(() => query(collection(db, 'plataforma', 'auditoria', 'registros'), ...(ini ? [where('em', '>=', ini)] : []), ...(fim ? [where('em', '<=', fim)] : []), orderBy('em', 'desc'), limit(1000)), [ini, fim]);
  const { itens } = useLista(q, [q]);
  const [v, setV] = useState<any>(null);
  const l = itens || [], sens = l.filter((r: any) => /bloque|suspen|cancel|exclu|reprov|desativ/i.test(r.operacao || ''));
  const csv = () => { const linhas = [['Nº', 'Data', 'Operação', 'Quem', 'Perfil', 'Sobre', 'Motivo'], ...l.map((r: any) => [r.seq, fmtData(r.em), r.operacao, r.nome, r.papel, r.alvo || '', r.motivo || ''])];
    const b = new Blob(['\ufeff' + linhas.map((x) => x.map((c: any) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\n')], { type: 'text/csv' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `auditoria-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); };
  return <div className="col">
    <Topo titulo="Auditoria da plataforma" sub="Cadastros, aprovações, bloqueios, assinaturas, acessos e eventos da plataforma. Registros imutáveis e encadeados." acoes={<><button className="btn sec" onClick={csv} disabled={!l.length}><Download size={15} />Exportar (Excel)</button><BotaoAcao classe="btn sec" acao={async () => setV(await api('verificarAuditoriaPlataforma'))}><ShieldCheck size={15} />Verificar integridade</BotaoAcao></>} />
    {v && <Aviso tipo={v.ok ? 'ok' : 'erro'}>{v.ok ? `Íntegra: ${v.total} registros conferidos, nenhuma alteração ou exclusão.` : `ALTERAÇÃO DETECTADA no registro ${v.quebraEm}: ${v.motivo}.`}</Aviso>}
    <div className="linha entre"><Abas valor={String(dias) as any} aoMudar={(k: string) => setDias(Number(k))} opcoes={[{ k: '1', t: 'Hoje' }, { k: '7', t: '7 dias' }, { k: '30', t: '30 dias' }, { k: '90', t: '90 dias' }, { k: '0', t: 'Escolher período' }] as any} />
      {dias === 0 && <div className="linha"><input className="inp" type="date" style={{ width: 160 }} value={de} onChange={(e) => setDe(e.target.value)} /><span className="mut">até</span><input className="inp" type="date" style={{ width: 160 }} value={ate} onChange={(e) => setAte(e.target.value)} /></div>}</div>
    <div className="kpis"><Kpi rotulo="Registros no período" valor={itens ? l.length : '…'} icone={<ScrollText />} tom="neutro" det={l.length >= 1000 ? 'mostrando os 1.000 mais recentes' : undefined} />
      <Kpi rotulo="Pessoas" valor={new Set(l.map((r: any) => r.uid)).size} icone={<Users />} tom="neutro" />
      <Kpi rotulo="Ações sensíveis" valor={sens.length} det="bloqueios, suspensões, cancelamentos" icone={<AlertTriangle />} tom={sens.length ? 'alerta' : 'neutro'} />
      <Kpi rotulo="Último registro" valor={<span style={{ fontSize: 15 }}>{l[0] ? fmtData(l[0].em).slice(0, 16) : '—'}</span>} icone={<Clock />} tom="neutro" /></div>
    <TabelaAuditoria itens={itens} />
  </div>;
}

export const TabelaAuditoria = TabelaAud2;
export function Tecnico() { return <Tecnico2 extra={<IntegridadeBackups />} />; }

export function ConfigPlataforma() {
  const cfg = useDoc(doc(db, 'plataforma', 'config')); const toast = useToast();
  return <div className="col">
    <Topo titulo="Configurações da plataforma" sub="Aprovações automáticas, matrículas e integração com o Minhas Metas." />
    <div className="card col" style={{ maxWidth: 720 }}><b>Aprovações</b>
      <label className="linha" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}><input type="checkbox" checked={cfg?.aprovarEmpresasAuto !== false} onChange={async (e) => { try { await api('salvarConfigPlataforma', { aprovarUsuariosEmpresas: Boolean(cfg?.aprovarUsuariosEmpresas), aprovarEmpresasAuto: e.target.checked }); toast('Configuração salva'); } catch (er: any) { toast(er.message, true); } }} style={{ marginTop: 4 }} />
        <span><b>Aprovar empresas automaticamente</b><br /><span className="mut peq">A empresa que se cadastra (com e-mail confirmado e CNPJ válido) recebe o ambiente na hora: o sistema cria a matrícula do administrador e manda as boas-vindas por e-mail. Desligado, o pedido espera em Solicitações de empresas.</span></span></label>
      <label className="linha" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}><input type="checkbox" checked={!cfg?.aprovarUsuariosEmpresas} onChange={async (e) => { try { await api('salvarConfigPlataforma', { aprovarUsuariosEmpresas: !e.target.checked, aprovarEmpresasAuto: cfg?.aprovarEmpresasAuto !== false }); toast('Configuração salva'); } catch (er: any) { toast(er.message, true); } }} style={{ marginTop: 4 }} />
        <span><b>Liberar gerentes, vendedores e caixa automaticamente</b><br /><span className="mut peq">Depois da aprovação da empresa, o novo usuário recebe na hora a matrícula e o link de acesso por e-mail. Desligado, cada um precisa ser liberado em Liberação de usuários.</span></span></label>
    </div>
    <div className="card col" style={{ maxWidth: 640 }}><b>Matrículas</b><span className="mut peq">Cada pessoa (empresas e equipe do suporte) tem uma matrícula M + 7 números, gerada pelo sistema, para entrar digitando só os números. Gere de uma vez para quem ainda está no formato antigo.</span>
      <BotaoAcao classe="btn sec" acao={async () => { const r = await api('gerarMatriculasTodas'); toast(`${r.geradas} matrícula(s) gerada(s)`); }}>Gerar as matrículas de todos</BotaoAcao></div>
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
    {st.integracao && <div className="col" style={{ gap: 6 }}>
      <b className="peq">Envios com falha</b>
      <span className="peq mut">{st.integracao.falhas24h} falha(s) nas últimas 24 h. Cada envio que falha é tentado de novo em 5 min, 30 min, 2 h, 6 h e 24 h; depois de 6 tentativas aparece como Falhou. Aqui só aparecem a empresa, o mês e o erro técnico.</span>
      {!st.integracao.fila.length ? <div className="vazio">Nenhum envio esperando nova tentativa.</div> : st.integracao.fila.map((x: any) => <div key={x.id} className="linha entre peq">
        <span>{x.empresa} · {x.mes}<div className="mut">{x.erro}</div></span>
        <span className="linha"><span className="selo" style={x.situacao === 'FALHOU' ? { color: 'var(--erro)' } : {}}>{x.situacao === 'FALHOU' ? 'Falhou' : `Tentativa ${x.tentativas}`}</span>
          <BotaoAcao classe="btn sec sm" acao={async () => { setSt({ ...(await api('statusMetasPlataforma', { reenviar: x.id })) }); toast('Vai ser reenviado em até 5 minutos'); }}>Reenviar</BotaoAcao></span></div>)}
    </div>}
  </div>;
}

/** Cancelamento administrativo (item 6): só o protocolo e a situação; sem cliente, produtos ou valores. */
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
