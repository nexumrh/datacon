/**
 * Relacionamento com o cliente (fase 10): agenda de contatos, recuperação de clientes, reclamações do consumidor e
 * relatório. Tudo pelo servidor (functions/src/relacionamento.ts); cada consulta de telefone fica registrada (LGPD).
 */
import { useEffect, useState } from 'react';
import { Handshake, CalendarClock, AlertTriangle, Phone, Megaphone } from 'lucide-react';
import { api } from '../fb';
import { useSessao } from '../sessao';
import { Topo, Aviso, BotaoAcao, Modal, Campo, Kpi, Abas, Carregando, Vazio, fmtData, fmtTel, brl, mascaraCpf, useToast } from '../ui';

const MOTIVOS: [string, string][] = [['POS_VENDA', 'Pós-venda'], ['RECUPERACAO', 'Recuperação de cliente'], ['ORCAMENTO', 'Orçamento perdido'], ['RECLAMACAO', 'Retorno de reclamação'], ['ANIVERSARIO', 'Aniversário'], ['OUTRO', 'Outro']];
const RESULTADOS: [string, string][] = [['FALOU_INTERESSE', 'Falou, tem interesse'], ['FALOU_SEM_INTERESSE', 'Falou, sem interesse'], ['SEM_RESPOSTA', 'Não atendeu'], ['NUMERO_ERRADO', 'Número errado'], ['COMPROU', 'Comprou'], ['RESOLVIDO', 'Resolvido'], ['NAO_QUER_CONTATO', 'Pediu para não ser contatado'], ['CANCELADO', 'Cancelar este contato']];
const CANAIS: [string, string, number, boolean][] = [['LOJA', 'Na loja', 5, false], ['TELEFONE', 'Telefone', 5, false], ['WHATSAPP', 'WhatsApp', 5, false], ['EMAIL', 'E-mail', 5, false], ['PROCON', 'Procon', 10, true], ['CONSUMIDOR_GOV', 'consumidor.gov.br', 10, true], ['RECLAME_AQUI', 'Reclame Aqui', 3, false], ['OUTRO', 'Outro', 5, false]];
const ST_RC: Record<string, string> = { ABERTA: 'Aberta', EM_ANALISE: 'Em análise', RESPONDIDA: 'Respondida', RESOLVIDA: 'Encerrada: resolvida', NAO_RESOLVIDA: 'Encerrada: não resolvida' };
const hojeIso = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const somaDias = (iso: string, n: number) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
const dataBr = (iso?: string) => (iso ? iso.split('-').reverse().join('/') : '—');

export function seloPrazo(r: any) {
  if (r.vencida) return <span className="selo erro">Prazo vencido em {dataBr(r.prazoEm)}</span>;
  if (r.diasParaPrazo !== null && r.diasParaPrazo !== undefined) return <span className={'selo ' + (r.diasParaPrazo <= 2 ? 'alerta' : '')}>{r.diasParaPrazo === 0 ? 'Vence hoje' : r.diasParaPrazo <= 2 ? `Vence em ${r.diasParaPrazo} dia(s)` : `Prazo ${dataBr(r.prazoEm)}`}</span>;
  if (r.respondidaEm) return <span className={'selo ' + (r.noPrazo === false ? 'alerta' : 'ok')}>{r.noPrazo === false ? 'Respondida fora do prazo' : 'Respondida no prazo'}</span>;
  return null;
}

/** Telefone completo só quando a pessoa pede (verCliente registra quem viu e para quê). */
function VerTelefone({ clienteId }: { clienteId: string }) {
  const [t, setT] = useState<string | null>(null);
  if (t !== null) return <span className="mono">{t || 'Sem telefone'}</span>;
  return <BotaoAcao classe="btn sec sm" acao={async () => { const d = await api('verCliente', { id: clienteId, finalidade: 'ATENDIMENTO' }); setT(fmtTel(d.celular || d.telefone || '')); }}><Phone size={14} />Ver telefone</BotaoAcao>;
}

function NovoContato({ inicial, aoFechar }: { inicial: any; aoFechar: (ok?: boolean) => void }) {
  const toast = useToast();
  const [f, setF] = useState<any>({ cpf: '', motivo: 'POS_VENDA', quando: hojeIso(), obs: '', ...inicial });
  const [cli, setCli] = useState<any>(inicial?.clienteId ? { id: inicial.clienteId, nome: inicial.clienteNome } : null);
  return <Modal titulo="Agendar contato" aoFechar={() => aoFechar()} rodape={<BotaoAcao desabilitado={!cli} acao={async () => { await api('agendarContato', { clienteId: cli.id, motivo: f.motivo, quando: f.quando, obs: f.obs, origem: inicial?.origem }); toast('Contato agendado'); aoFechar(true); }}>Agendar</BotaoAcao>}>
    <div className="col">
      {cli ? <div><span className="peq mut">Cliente</span><div><b>{cli.nome}</b>{!inicial?.clienteId && <button className="btn sec sm" style={{ marginLeft: 8 }} onClick={() => setCli(null)}>Trocar</button>}</div></div>
        : <Campo rotulo="CPF do cliente" dica="O cliente precisa estar cadastrado em Clientes."><div className="linha"><input className="inp" style={{ flex: 1 }} value={f.cpf} onChange={(e) => setF({ ...f, cpf: mascaraCpf(e.target.value) })} />
          <BotaoAcao classe="btn sec" acao={async () => { const r = await api('buscarClientePorCpf', { cpf: f.cpf }); if (!r.cliente) throw new Error('Nenhum cliente com este CPF.'); setCli(r.cliente); }}>Buscar</BotaoAcao></div></Campo>}
      <Campo rotulo="Motivo"><select className="inp" value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })}>{MOTIVOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
      <Campo rotulo="Dia do contato"><input type="date" className="inp" min={hojeIso()} value={f.quando} onChange={(e) => setF({ ...f, quando: e.target.value })} /></Campo>
      <Campo rotulo="Observação"><textarea className="inp" rows={3} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></Campo>
    </div>
  </Modal>;
}

function RegistrarContato({ c, aoFechar }: { c: any; aoFechar: (ok?: boolean) => void }) {
  const toast = useToast();
  const [f, setF] = useState<any>({ resultado: '', obs: '', reagendarPara: '' });
  const semReagendar = ['NAO_QUER_CONTATO', 'CANCELADO', 'NUMERO_ERRADO'].includes(f.resultado);
  return <Modal titulo={`Contato com ${c.clienteNome}`} sub={`${c.motivoNome} · ${dataBr(c.quando)}`} aoFechar={() => aoFechar()} rodape={<BotaoAcao desabilitado={!f.resultado} acao={async () => { await api('registrarContato', { id: c.id, resultado: f.resultado, obs: f.obs, reagendarPara: semReagendar ? '' : f.reagendarPara }); toast('Contato registrado'); aoFechar(true); }}>Registrar</BotaoAcao>}>
    <div className="col">
      {c.obs && <p className="peq">{c.obs}</p>}
      <div><span className="peq mut">Telefone</span><div><VerTelefone clienteId={c.clienteId} /></div></div>
      <Campo rotulo="Como foi"><select className="inp" value={f.resultado} onChange={(e) => setF({ ...f, resultado: e.target.value })}><option value="">Escolha</option>{RESULTADOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
      {f.resultado === 'NAO_QUER_CONTATO' && <Aviso tipo="alerta">O cliente sai das listas de contato e perde a autorização de ofertas. Isto fica registrado na auditoria.</Aviso>}
      <Campo rotulo={['CANCELADO', 'NAO_QUER_CONTATO'].includes(f.resultado) ? 'Motivo' : 'O que foi conversado'}><textarea className="inp" rows={3} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></Campo>
      {!semReagendar && <Campo rotulo="Agendar outro contato (opcional)"><input type="date" className="inp" min={hojeIso()} value={f.reagendarPara} onChange={(e) => setF({ ...f, reagendarPara: e.target.value })} /></Campo>}
    </div>
  </Modal>;
}

function Agenda() {
  const s = useSessao(), toast = useToast();
  const [st, setSt] = useState<string>('PENDENTE'); const [r, setR] = useState<any>(null); const [novo, setNovo] = useState<any>(null); const [reg, setReg] = useState<any>(null); const [cfg, setCfg] = useState<any>(null);
  const carregar = () => { setR(null); api('agendaContatos', { status: st }).then(setR).catch((e) => toast(e.message, true)); };
  useEffect(carregar, [st]);
  const rc = s.empresa?.config?.relacionamento || {};
  return <div className="col">
    <div className="linha" style={{ justifyContent: 'space-between' }}>
      <Abas valor={st} aoMudar={setSt} opcoes={[{ k: 'PENDENTE', t: 'A fazer' }, { k: 'FEITOS', t: 'Feitos (30 dias)' }]} />
      {s.pode('clientes.cadastrar') && <button className="btn" onClick={() => setNovo({})}><CalendarClock size={15} />Agendar contato</button>}
    </div>
    {s.pode('configuracoes.alterar') && <div className="card linha" style={{ justifyContent: 'space-between' }}><span className="peq">Pós-venda automático: <b>{rc.posVendaAtivo ? `ligado, ${rc.posVendaDias || 7} dias depois da compra` : 'desligado'}</b>. Quando ligado, cada venda paga com cliente cadastrado vira um contato na agenda do vendedor.</span>
      <button className="btn sec" onClick={() => setCfg({ posVendaAtivo: !!rc.posVendaAtivo, posVendaDias: rc.posVendaDias || 7 })}>Alterar</button></div>}
    <div className="card rolagem">{!r ? <Carregando /> : !r.itens.length ? <Vazio icone={<CalendarClock />} titulo={st === 'PENDENTE' ? 'Nenhum contato a fazer' : 'Nenhum contato feito nos últimos 30 dias'} /> : <table className="tab"><thead><tr><th>Dia</th><th>Cliente</th><th>Motivo</th><th>Responsável</th><th>{st === 'PENDENTE' ? '' : 'Resultado'}</th></tr></thead><tbody>
      {r.itens.map((c: any) => <tr key={c.id}><td className="peq">{dataBr(c.quando)}{c.atrasado && <div><span className="selo erro">Atrasado</span></div>}{c.hoje && <div><span className="selo alerta">Hoje</span></div>}</td>
        <td><b>{c.clienteNome}</b><div className="peq mut">{c.telefoneFinal ? `Telefone final ${c.telefoneFinal}` : ''}{c.lojaNome ? ` · ${c.lojaNome}` : ''}</div></td>
        <td className="peq">{c.motivoNome}{c.obs && <div className="mut">{c.obs}</div>}</td><td className="peq">{c.responsavelNome}</td>
        <td>{st === 'PENDENTE' ? <button className="btn sec sm" onClick={() => setReg(c)}>Registrar contato</button> : <span className="peq">{c.resultadoNome}<div className="mut">{fmtData(c.feitoEm)} · {c.feitoPor}</div></span>}</td></tr>)}
    </tbody></table>}</div>
    {novo && <NovoContato inicial={novo} aoFechar={(ok) => { setNovo(null); if (ok) carregar(); }} />}
    {reg && <RegistrarContato c={reg} aoFechar={(ok) => { setReg(null); if (ok) carregar(); }} />}
    {cfg && <Modal titulo="Pós-venda automático" aoFechar={() => setCfg(null)} rodape={<BotaoAcao acao={async () => { await api('salvarConfigRelacionamento', cfg); await s.recarregar(); toast('Pós-venda salvo'); setCfg(null); }}>Salvar</BotaoAcao>}>
      <div className="col"><label className="linha"><input type="checkbox" checked={cfg.posVendaAtivo} onChange={(e) => setCfg({ ...cfg, posVendaAtivo: e.target.checked })} />Criar contato de pós-venda para cada venda paga</label>
        <Campo rotulo="Quantos dias depois da compra" dica="Entre 2 e 60 dias."><input type="number" className="inp" min={2} max={60} value={cfg.posVendaDias} onChange={(e) => setCfg({ ...cfg, posVendaDias: Number(e.target.value) })} /></Campo>
        <p className="peq mut">Clientes que pediram para não ser contatados ficam de fora.</p></div>
    </Modal>}
  </div>;
}

function Recuperacao() {
  const toast = useToast();
  const [dias, setDias] = useState(120); const [r, setR] = useState<any>(null); const [novo, setNovo] = useState<any>(null);
  const carregar = () => { setR(null); api('clientesRecuperar', { dias }).then(setR).catch((e) => toast(e.message, true)); };
  useEffect(carregar, [dias]);
  return <div className="col">
    <div className="linha"><span className="peq">Clientes sem comprar há mais de</span><select className="inp" style={{ width: 'auto' }} value={dias} onChange={(e) => setDias(Number(e.target.value))}>{[60, 90, 120, 180, 365].map((d) => <option key={d} value={d}>{d} dias</option>)}</select></div>
    {!r ? <Carregando /> : <>
      <Aviso>Só aparecem clientes que autorizaram receber ofertas (LGPD).{r.semAutorizacao > 0 ? ` Outros ${r.semAutorizacao} cliente(s) estão sem comprar no período, mas não autorizaram.` : ''}</Aviso>
      <b>Sem comprar ({r.inativos.length})</b>
      <div className="card rolagem">{!r.inativos.length ? <Vazio icone={<Megaphone />} titulo="Nenhum cliente para recuperar" /> : <table className="tab"><thead><tr><th>Cliente</th><th>Compras</th><th>Última compra</th><th></th></tr></thead><tbody>
        {r.inativos.map((c: any) => <tr key={c.id}><td><b>{c.nome}</b><div className="peq mono mut">{c.cpfMasc}</div></td><td>{c.compras}</td><td className="peq">{fmtData(c.ultimaCompraEm).slice(0, 10)}<div className="mut">{c.diasSemComprar} dias</div></td>
          <td>{c.contatoAgendado ? <span className="selo azul">Contato agendado</span> : <button className="btn sec sm" onClick={() => setNovo({ clienteId: c.id, clienteNome: c.nome, motivo: 'RECUPERACAO', origem: { tipo: 'RECUPERACAO', id: c.id } })}>Agendar contato</button>}</td></tr>)}
      </tbody></table>}</div>
      <b>Orçamentos e vendas perdidos nos últimos 30 dias ({r.orcamentos.length})</b>
      <div className="card rolagem">{!r.orcamentos.length ? <Vazio icone={<Megaphone />} titulo="Nenhuma venda perdida com cliente cadastrado" /> : <table className="tab"><thead><tr><th>Cliente</th><th>Venda</th><th>Motivo</th><th></th></tr></thead><tbody>
        {r.orcamentos.map((o: any) => <tr key={o.vendaId}><td><b>{o.clienteNome}</b><div className="peq mut">{o.lojaNome}{o.vendedorNome ? ` · ${o.vendedorNome}` : ''}</div></td><td className="peq"><span className="mono">{o.protocolo}</span><div>{brl(o.total)} · {fmtData(o.perdidaEm).slice(0, 10)}</div></td><td className="peq">{o.motivo}</td>
          <td>{o.contatoAgendado ? <span className="selo azul">Contato agendado</span> : <button className="btn sec sm" onClick={() => setNovo({ clienteId: o.clienteId, clienteNome: o.clienteNome, motivo: 'ORCAMENTO', obs: `Venda ${o.protocolo}: ${o.motivo}`, origem: { tipo: 'VENDA', id: o.vendaId } })}>Agendar contato</button>}</td></tr>)}
      </tbody></table>}</div>
    </>}
    {novo && <NovoContato inicial={novo} aoFechar={(ok) => { setNovo(null); if (ok) carregar(); }} />}
  </div>;
}

function NovaReclamacao({ aoFechar }: { aoFechar: (ok?: boolean) => void }) {
  const toast = useToast(), hoje = hojeIso();
  const [f, setF] = useState<any>({ canal: 'LOJA', protocoloExterno: '', cpf: '', nome: '', contato: '', vendaProtocolo: '', assunto: '', relato: '', recebidaEm: hoje, prazoEm: somaDias(hoje, 5) });
  const [cli, setCli] = useState<any>(null);
  const canal = CANAIS.find((x) => x[0] === f.canal)!;
  const mudarCanal = (k: string) => { const c = CANAIS.find((x) => x[0] === k)!; setF({ ...f, canal: k, prazoEm: somaDias(f.recebidaEm, c[2]) }); };
  return <Modal larga titulo="Registrar reclamação" aoFechar={() => aoFechar()} rodape={<BotaoAcao acao={async () => { const r = await api('salvarReclamacaoConsumidor', { ...f, clienteId: cli?.id }); toast(`Reclamação ${r.codigo} registrada`); aoFechar(true); }}>Registrar</BotaoAcao>}>
    <div className="col">
      <div className="grade g2">
        <Campo rotulo="Por onde chegou"><select className="inp" value={f.canal} onChange={(e) => mudarCanal(e.target.value)}>{CANAIS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Campo>
        <Campo rotulo={canal[3] ? `Protocolo do ${canal[1]}` : 'Protocolo externo (se houver)'}><input className="inp" value={f.protocoloExterno} onChange={(e) => setF({ ...f, protocoloExterno: e.target.value })} /></Campo>
        <Campo rotulo="Recebida em"><input type="date" className="inp" max={hoje} value={f.recebidaEm} onChange={(e) => setF({ ...f, recebidaEm: e.target.value, prazoEm: somaDias(e.target.value, canal[2]) })} /></Campo>
        <Campo rotulo="Prazo para responder" dica="Confira e ajuste para o prazo escrito na notificação."><input type="date" className="inp" min={f.recebidaEm} value={f.prazoEm} onChange={(e) => setF({ ...f, prazoEm: e.target.value })} /></Campo>
      </div>
      {cli ? <div><span className="peq mut">Cliente cadastrado</span><div><b>{cli.nome}</b><button className="btn sec sm" style={{ marginLeft: 8 }} onClick={() => setCli(null)}>Trocar</button></div></div>
        : <div className="grade g2"><Campo rotulo="CPF (se for cliente cadastrado)"><div className="linha"><input className="inp" style={{ flex: 1 }} value={f.cpf} onChange={(e) => setF({ ...f, cpf: mascaraCpf(e.target.value) })} /><BotaoAcao classe="btn sec" acao={async () => { const r = await api('buscarClientePorCpf', { cpf: f.cpf }); if (!r.cliente) throw new Error('Nenhum cliente com este CPF.'); setCli(r.cliente); }}>Buscar</BotaoAcao></div></Campo>
          <Campo rotulo="Nome de quem reclamou"><input className="inp" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo></div>}
      <div className="grade g2"><Campo rotulo="Contato para retorno"><input className="inp" value={f.contato} onChange={(e) => setF({ ...f, contato: e.target.value })} /></Campo>
        <Campo rotulo="Protocolo da venda (se houver)"><input className="inp" value={f.vendaProtocolo} onChange={(e) => setF({ ...f, vendaProtocolo: e.target.value })} /></Campo></div>
      <Campo rotulo="Assunto"><input className="inp" value={f.assunto} onChange={(e) => setF({ ...f, assunto: e.target.value })} /></Campo>
      <Campo rotulo="O que o cliente relatou"><textarea className="inp" rows={4} value={f.relato} onChange={(e) => setF({ ...f, relato: e.target.value })} /></Campo>
    </div>
  </Modal>;
}

function DetalheReclamacao({ r, aoFechar }: { r: any; aoFechar: (ok?: boolean) => void }) {
  const s = useSessao(), toast = useToast();
  const [acao, setAcao] = useState<string>(''); const [f, setF] = useState<any>({ texto: '', prazoEm: r.prazoEm, resultado: 'RESOLVIDA' });
  const enviar = async () => { const x = await api('atualizarReclamacaoConsumidor', { id: r.id, acao, ...f }); toast(acao === 'responder' ? (x.noPrazo ? 'Resposta registrada no prazo' : 'Resposta registrada fora do prazo') : 'Reclamação atualizada'); aoFechar(true); };
  const alt = s.pode('clientes.alterar');
  return <Modal larga titulo={`Reclamação ${r.codigo}`} sub={`${r.canalNome}${r.protocoloExterno ? ` · protocolo ${r.protocoloExterno}` : ''}`} aoFechar={() => aoFechar()} rodape={acao ? <><button className="btn sec" onClick={() => setAcao('')}>Voltar</button><BotaoAcao acao={enviar}>Confirmar</BotaoAcao></> : <>
    {r.aberta && <button className="btn sec" onClick={() => setAcao('anotar')}>Registrar andamento</button>}
    {r.aberta && alt && <BotaoAcao classe="btn sec" acao={async () => { await api('atualizarReclamacaoConsumidor', { id: r.id, acao: 'assumir' }); toast('Reclamação assumida'); aoFechar(true); }}>Assumir</BotaoAcao>}
    {r.aberta && alt && <button className="btn sec" onClick={() => setAcao('prazo')}>Mudar prazo</button>}
    {r.aberta && alt && !r.respondidaEm && <button className="btn" onClick={() => setAcao('responder')}>Registrar resposta</button>}
    {r.aberta && alt && <button className="btn sec" onClick={() => setAcao('encerrar')}>Encerrar</button>}
    {!r.aberta && ['ADMIN', 'GERENTE'].includes(s.membro?.papel || '') && <button className="btn sec" onClick={() => setAcao('reabrir')}>Reabrir</button>}</>}>
    <div className="col">
      <div className="linha"><span className="selo">{ST_RC[r.status] || r.status}</span>{seloPrazo(r)}</div>
      <div className="grade g3"><div><span className="peq mut">Cliente</span><div>{r.nome}</div><div className="peq mut">{r.contato}</div></div><div><span className="peq mut">Recebida</span><div>{dataBr(r.recebidaEm)}</div></div><div><span className="peq mut">Responsável</span><div>{r.responsavelNome || '—'}</div></div></div>
      <div><span className="peq mut">Assunto</span><div><b>{r.assunto}</b>{r.vendaProtocolo && <span className="peq mono"> · venda {r.vendaProtocolo}</span>}</div></div>
      <div><span className="peq mut">Relato</span><div className="peq" style={{ whiteSpace: 'pre-wrap' }}>{r.relato}</div></div>
      {r.resposta && <div><span className="peq mut">Resposta dada</span><div className="peq" style={{ whiteSpace: 'pre-wrap' }}>{r.resposta}</div></div>}
      {acao === 'prazo' && <Campo rotulo="Novo prazo"><input type="date" className="inp" value={f.prazoEm} onChange={(e) => setF({ ...f, prazoEm: e.target.value })} /></Campo>}
      {acao === 'encerrar' && <Campo rotulo="Resultado"><select className="inp" value={f.resultado} onChange={(e) => setF({ ...f, resultado: e.target.value })}><option value="RESOLVIDA">Resolvida</option><option value="NAO_RESOLVIDA">Não resolvida</option></select></Campo>}
      {acao && <Campo rotulo={({ anotar: 'Andamento', prazo: 'Motivo da mudança de prazo', responder: 'Resposta dada ao cliente', encerrar: 'Observação (opcional)', reabrir: 'Por que está reabrindo' } as any)[acao]}><textarea className="inp" rows={4} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} /></Campo>}
      {acao === 'responder' && <p className="peq mut">A resposta é dada no canal da reclamação (Procon, consumidor.gov.br, Reclame Aqui ou direto ao cliente). Aqui fica o registro e a data.</p>}
      <b>Histórico</b><table className="tab"><tbody>{(r.historico || []).slice().reverse().map((h: any, i: number) => <tr key={i}><td className="peq">{fmtData(h.em)}</td><td className="peq">{h.por}</td><td className="peq">{h.evento}{h.obs && <div className="mut">{h.obs}</div>}</td></tr>)}</tbody></table>
    </div>
  </Modal>;
}

function Reclamacoes() {
  const s = useSessao(), toast = useToast();
  const [st, setSt] = useState<string>('ABERTAS'); const [r, setR] = useState<any>(null); const [nova, setNova] = useState(false); const [det, setDet] = useState<any>(null);
  const carregar = () => { setR(null); api('reclamacoesConsumidor', { status: st }).then(setR).catch((e) => toast(e.message, true)); };
  useEffect(carregar, [st]);
  const vencidas = (r?.itens || []).filter((x: any) => x.vencida).length;
  return <div className="col">
    <div className="linha" style={{ justifyContent: 'space-between' }}>
      <Abas valor={st} aoMudar={setSt} opcoes={[{ k: 'ABERTAS', t: 'Em aberto' }, { k: 'TODAS', t: 'Últimos 12 meses' }]} />
      {s.pode('clientes.cadastrar') && <button className="btn" onClick={() => setNova(true)}><AlertTriangle size={15} />Registrar reclamação</button>}
    </div>
    {vencidas > 0 && <Aviso tipo="erro">{vencidas} reclamação(ões) com prazo vencido.</Aviso>}
    <div className="card rolagem">{!r ? <Carregando /> : !r.itens.length ? <Vazio icone={<AlertTriangle />} titulo="Nenhuma reclamação" /> : <table className="tab"><thead><tr><th>Código</th><th>Cliente e assunto</th><th>Canal</th><th>Situação</th></tr></thead><tbody>
      {r.itens.map((x: any) => <tr key={x.id} style={{ cursor: 'pointer' }} onClick={() => setDet(x)}><td className="mono">{x.codigo}<div className="peq mut">{dataBr(x.recebidaEm)}</div></td><td><b>{x.nome}</b><div className="peq">{x.assunto}</div></td><td className="peq">{x.canalNome}{x.lojaNome && <div className="mut">{x.lojaNome}</div>}</td><td className="peq">{ST_RC[x.status] || x.status}<div>{seloPrazo(x)}</div></td></tr>)}
    </tbody></table>}</div>
    {nova && <NovaReclamacao aoFechar={(ok) => { setNova(false); if (ok) carregar(); }} />}
    {det && <DetalheReclamacao r={det} aoFechar={(ok) => { setDet(null); if (ok) carregar(); }} />}
  </div>;
}

const pctTxt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}%`);
function Relatorio() {
  const toast = useToast();
  const [dias, setDias] = useState(30); const [r, setR] = useState<any>(null);
  useEffect(() => { setR(null); api('relatorioRelacionamento', { dias }).then(setR).catch((e) => toast(e.message, true)); }, [dias]);
  return <div className="col">
    <div className="linha"><span className="peq">Período</span><select className="inp" style={{ width: 'auto' }} value={dias} onChange={(e) => setDias(Number(e.target.value))}>{[7, 30, 90, 180, 365].map((d) => <option key={d} value={d}>Últimos {d} dias</option>)}</select></div>
    {!r ? <Carregando /> : <>
      <div className="kpis">
        <Kpi rotulo="Contatos feitos" valor={r.contatos.feitos} det={`${r.contatos.pendentes} a fazer, ${r.contatos.atrasados} atrasado(s)`} icone={<Phone />} tom={r.contatos.atrasados ? 'alerta' : 'neutro'} />
        <Kpi rotulo="Contatos que viraram compra" valor={pctTxt(r.contatos.conversao)} det={`${r.contatos.comprou} compra(s) registradas no contato`} icone={<Handshake />} />
        <Kpi rotulo="Clientes recuperados" valor={r.contatos.recuperados} det={`de ${r.contatos.tentativasRecuperacao} contatado(s) por recuperação ou orçamento`} icone={<Megaphone />} />
        <Kpi rotulo="Reclamações respondidas no prazo" valor={pctTxt(r.reclamacoes.pctNoPrazo)} det={`${r.reclamacoes.recebidas} recebida(s), ${r.reclamacoes.vencidasAgora} vencida(s) agora`} icone={<AlertTriangle />} tom={r.reclamacoes.vencidasAgora ? 'erro' : 'neutro'} />
      </div>
      <p className="peq mut">Cliente recuperado: contato de recuperação ou de orçamento seguido de uma compra do mesmo cliente. Tempo médio até a resposta das reclamações: {r.reclamacoes.tempoMedioRespostaHoras === null ? '—' : `${String(r.reclamacoes.tempoMedioRespostaHoras).replace('.', ',')} h`}.</p>
      <div className="grade g2">
        <div className="card"><b>Por motivo</b>{!r.contatos.porMotivo.length ? <p className="peq mut">Sem contatos no período.</p> : <table className="tab"><thead><tr><th>Motivo</th><th>Feitos</th><th>Compra</th></tr></thead><tbody>{r.contatos.porMotivo.map((x: any) => <tr key={x.motivo}><td>{x.motivo}</td><td>{x.feitos}</td><td>{pctTxt(x.conversao)}</td></tr>)}</tbody></table>}</div>
        <div className="card"><b>Por resultado</b>{!r.contatos.porResultado.length ? <p className="peq mut">Sem contatos no período.</p> : <table className="tab"><tbody>{r.contatos.porResultado.map((x: any) => <tr key={x.resultado}><td>{x.resultado}</td><td>{x.quantidade}</td></tr>)}</tbody></table>}</div>
        <div className="card"><b>Por pessoa</b>{!r.contatos.porPessoa.length ? <p className="peq mut">Sem contatos no período.</p> : <table className="tab"><thead><tr><th>Quem</th><th>Feitos</th><th>Compras</th></tr></thead><tbody>{r.contatos.porPessoa.map((x: any, i: number) => <tr key={i}><td>{x.nome}</td><td>{x.feitos}</td><td>{x.comprou}</td></tr>)}</tbody></table>}</div>
        <div className="card"><b>Reclamações por canal</b>{!r.reclamacoes.porCanal.length ? <p className="peq mut">Nenhuma reclamação no período.</p> : <table className="tab"><tbody>{r.reclamacoes.porCanal.map((x: any) => <tr key={x.canal}><td>{x.canal}</td><td>{x.quantidade}</td></tr>)}</tbody></table>}
          <p className="peq mut">Resolvidas: {r.reclamacoes.resolvidas} · não resolvidas: {r.reclamacoes.naoResolvidas}</p></div>
      </div>
    </>}
  </div>;
}

export function Relacionamento() {
  const s = useSessao();
  const abas = [{ k: 'agenda', t: 'Agenda de contatos' }, ...(s.pode('clientes.alterar') ? [{ k: 'recuperacao', t: 'Recuperação de clientes' }] : []), { k: 'reclamacoes', t: 'Reclamações' }, ...(s.pode('relatorios.ver') ? [{ k: 'relatorio', t: 'Relatório' }] : [])];
  const [aba, setAba] = useState('agenda');
  return <div className="col">
    <Topo titulo="Relacionamento" sub="Pós-venda, retorno a clientes, recuperação de quem parou de comprar e reclamações com prazo. Os dados ficam só na sua empresa." />
    <Abas valor={aba} aoMudar={setAba} opcoes={abas} />
    {aba === 'agenda' && <Agenda />}{aba === 'recuperacao' && <Recuperacao />}{aba === 'reclamacoes' && <Reclamacoes />}{aba === 'relatorio' && <Relatorio />}
  </div>;
}
