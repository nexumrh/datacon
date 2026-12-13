/**
 * Mais ferramentas da equipe técnica (Admin Master), abertas pelo menu Ferramentas do chamado técnico:
 * acesso da pessoa, destravar login, sessões, reenviar link de cadastro, resetar o sistema do SOLUTION, fechar caixa
 * aberto, destravar ordem ou IMEI, conferir a nota fiscal, linha do tempo e o copiloto de mensagens com imagens.
 * Toda ação que muda algo pede o motivo, que fica na auditoria da empresa e da plataforma e numa linha do chamado.
 * Regra do SaaS: nada aqui mostra clientes, valores, vendas ou estoque da empresa.
 */
import { useEffect, useState, ReactNode } from 'react';
import { api } from '../fb';
import { Modal, Campo, Aviso, BotaoAcao, useToast, fmtData, Abas, Vazio } from '../ui';
import { lerArquivo } from '../anexos';
import { UserCog, Unlock, MonitorSmartphone, LogOut, Send, RotateCcw, Wallet, PackageSearch, Receipt, History, Sparkles, ImagePlus, X, CircleCheck, CircleAlert, Headset, Mail, Clock } from 'lucide-react';

const protFmt = (p: string) => (/^\d{10}$/.test(p || '') ? `${p.slice(0, 4)}.${p.slice(4)}` : p || '');
const hora = (ms?: number | null) => (ms ? fmtData(ms).slice(0, 16) : 'nunca');

function useCarregar<T = any>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [d, setD] = useState<T | null>(null), [erro, setErro] = useState(''), [n, setN] = useState(0);
  useEffect(() => { let vivo = true; setErro(''); fn().then((x) => vivo && setD(x)).catch((e: any) => vivo && setErro(e.message || 'Não foi possível carregar.')); return () => { vivo = false; }; }, [n, ...deps]);
  return { d, erro, recarregar: () => setN((x) => x + 1) };
}
function Motivo({ valor, aoMudar, dica }: { valor: string; aoMudar: (x: string) => void; dica?: string }) {
  return <Campo rotulo="Motivo" dica={dica || 'Fica na auditoria da empresa e da plataforma e numa linha deste chamado técnico.'}>
    <input className="inp" maxLength={200} value={valor} onChange={(e) => aoMudar(e.target.value)} placeholder="Ex.: pessoa errou a senha e ficou travada; pedido no atendimento" /></Campo>;
}
const motivoOk = (m: string) => m.trim().length >= 5;
const Linha = ({ ok, titulo, children }: { ok: boolean | 'alerta'; titulo: string; children: ReactNode }) =>
  <div className={'ft-it ' + (ok === true ? 'ok' : ok === 'alerta' ? 'alerta' : 'erro')}>{ok === true ? <CircleCheck size={16} color="#15803D" /> : <CircleAlert size={16} color={ok === 'alerta' ? '#B45309' : '#B91C1C'} />}<div style={{ flex: 1, minWidth: 0 }}><b>{titulo}</b><span>{children}</span></div></div>;

// ------------------------------------------------------------------------------------------------ pessoa: acesso, destravar, sessões
export function PessoaTecnico({ t, aba: inicial, aoFechar }: { t: any; aba: 'acesso' | 'destravar' | 'sessoes'; aoFechar: () => void }) {
  const toast = useToast(), [aba, setAba] = useState(inicial), [motivo, setMotivo] = useState('');
  const { d, erro, recarregar } = useCarregar(() => api('ferramentaTecnico', { tecnicoId: t.id, parte: 'pessoa' }), [t.id]);
  const p = d?.pessoa, travada = d && (d.trava.bloqueadoAte || d.autenticador.bloqueadoAte || d.trava.falhas || d.autenticador.falhas);
  return <Modal larga titulo={p ? p.nome : 'Pessoa do atendimento'} sub={p ? `${p.papel}${p.matricula ? ` · matrícula ${p.matricula}` : ''} · ${p.situacao}` : t.numero} icone={<UserCog />} aoFechar={aoFechar}
    rodape={aba === 'destravar' ? <BotaoAcao desabilitado={!motivoOk(motivo)} acao={async () => { const r: any = await api('acaoFerramentaTecnico', { tecnicoId: t.id, acao: 'destravarLogin', motivo }); toast(r.travas ? 'Login destravado' : 'Travas zeradas (não havia trava ativa)'); setMotivo(''); recarregar(); }}><Unlock size={15} />Destravar login</BotaoAcao>
      : aba === 'sessoes' ? <BotaoAcao classe="btn perigo" desabilitado={!motivoOk(motivo)} confirmar="Desconectar a pessoa de todos os aparelhos? Ela entra de novo com o login e a senha." acao={async () => { await api('acaoFerramentaTecnico', { tecnicoId: t.id, acao: 'derrubarSessoes', motivo }); toast('Sessões derrubadas'); setMotivo(''); recarregar(); }}><LogOut size={15} />Derrubar todas as sessões</BotaoAcao> : undefined}>
    <div className="col">
      <Abas valor={aba} aoMudar={(x) => { setAba(x); setMotivo(''); }} opcoes={[{ k: 'acesso', t: 'Acesso da pessoa' }, { k: 'destravar', t: 'Destravar login' }, { k: 'sessoes', t: 'Sessões' }]} />
      {erro ? <Aviso tipo="erro">{erro}</Aviso> : !d ? <p className="mut">Carregando…</p> : aba === 'acesso' ? <>
        <span className="peq mut">O que este perfil vê e faz no sistema, com as permissões da empresa. Não mostra clientes, vendas nem valores.</span>
        <div className="ft-grid">
          <Linha ok titulo="Lojas">{p.escopo}{p.lojas.length ? `: ${p.lojas.join(', ')}` : ''}</Linha>
          <Linha ok={!d.conta.desativada} titulo="Conta">{d.conta.desativada ? 'Desativada: não entra.' : `Ativa. Entra por ${d.conta.loginPor}.`}</Linha>
          <Linha ok={d.autenticador.ativo ? true : 'alerta'} titulo="Google Autenticador">{d.autenticador.ativo ? 'Ativo.' : 'Não ativado.'}{d.autenticador.falhas ? ` ${d.autenticador.falhas} código(s) errado(s).` : ''}</Linha>
          <Linha ok={!travada} titulo="Trava de senha">{d.trava.bloqueadoAte ? `Travado até ${hora(d.trava.bloqueadoAte).slice(11)}.` : d.trava.falhas ? `${d.trava.falhas} senha(s) errada(s).` : 'Sem trava.'}</Linha>
        </div>
        <b className="peq">O que pode fazer</b>
        {!d.acesso.length ? <Vazio titulo="Nenhuma permissão liberada" /> : <div className="col" style={{ gap: 4 }}>{d.acesso.map((m: any) => <div key={m.nome} className="linha entre peq" style={{ borderBottom: '1px solid var(--linha)', padding: '4px 0' }}><b>{m.nome}</b><span className="mut" style={{ textAlign: 'right' }}>{m.acoes.join(', ')}</span></div>)}</div>}
      </> : aba === 'destravar' ? <>
        <span className="mut">Tira a trava de 15 minutos por senha errada (matrícula, CPF{p.papel === 'Administrador' ? ', CNPJ' : ''}), zera os códigos errados do autenticador e as tentativas da senha do caixa. Não troca a senha. A pessoa recebe no chat que já pode entrar.</span>
        <Linha ok={!d.trava.bloqueadoAte && !d.trava.falhas} titulo="Entrada">{d.trava.bloqueadoAte ? `Travada até ${hora(d.trava.bloqueadoAte).slice(11)}.` : d.trava.falhas ? `${d.trava.falhas} senha(s) errada(s), ainda sem trava.` : 'Sem trava.'}</Linha>
        <Linha ok={!d.autenticador.bloqueadoAte && !d.autenticador.falhas} titulo="Autenticador">{d.autenticador.bloqueadoAte ? `Travado até ${hora(d.autenticador.bloqueadoAte).slice(11)}.` : d.autenticador.falhas ? `${d.autenticador.falhas} código(s) errado(s).` : 'Sem trava.'}</Linha>
        <Aviso>Se a pessoa perdeu o celular do autenticador, use Ferramentas &gt; QR Code do autenticador: o QR Code novo vai para o e-mail.</Aviso>
        <Motivo valor={motivo} aoMudar={setMotivo} />
      </> : <>
        <span className="mut">O sistema não guarda a lista de aparelhos. Aqui aparecem o último login e a última atividade; derrubar desconecta todos os aparelhos de uma vez.</span>
        <Linha ok titulo="Último login">{hora(d.conta.ultimoLogin)}</Linha>
        {d.conta.ultimaAtividade && <Linha ok titulo="Última atividade">{hora(d.conta.ultimaAtividade)}</Linha>}
        {d.conta.sessoesValidasDesde && <Linha ok titulo="Sessões valem desde">{hora(d.conta.sessoesValidasDesde)} (antes disso, todas foram derrubadas)</Linha>}
        <Motivo valor={motivo} aoMudar={setMotivo} />
      </>}
    </div></Modal>;
}

// ------------------------------------------------------------------------------------------------ reenviar link de cadastro
export function ReenvioTecnico({ t, aoFechar }: { t: any; aoFechar: () => void }) {
  const toast = useToast(), [aba, setAba] = useState<'empresa' | 'pendentes' | 'solution'>('empresa'), [conv, setConv] = useState<any>(null), [motivo, setMotivo] = useState('');
  const emp = useCarregar(() => (t.chamadoId ? api('ferramentaTecnico', { tecnicoId: t.id, parte: 'reenvio' }) : Promise.resolve({ membros: [], convites: [] })), [t.id]);
  const sol = useCarregar(() => api('ferramentaTecnico', { tecnicoId: t.id, parte: 'solution' }), [t.id]);
  const res = (r: any, nome: string) => r.emailEnviado ? toast(`Link de ${nome} enviado para ${r.email || 'o e-mail do cadastro'}`) : toast(r.emailErro || 'O e-mail não saiu.', true);
  if (conv) return <Modal titulo="Reenviar link de cadastro" sub={`${conv.nome} · ${conv.papel}`} icone={<Mail />} aoFechar={() => setConv(null)}
    rodape={<BotaoAcao desabilitado={!motivoOk(motivo)} acao={async () => { const r: any = await api('acaoFerramentaTecnico', { tecnicoId: t.id, acao: 'reenviarConvite', conviteId: conv.id, motivo }); res(r, conv.nome); setConv(null); setMotivo(''); emp.recarregar(); }}><Send size={15} />Gerar link novo e enviar</BotaoAcao>}>
    <div className="col"><span className="mut">Gera um link de ativação novo e manda só para o e-mail do cadastro. O link anterior para de valer. A equipe técnica não vê o link.</span><Motivo valor={motivo} aoMudar={setMotivo} /></div></Modal>;
  const e = emp.d;
  return <Modal larga titulo="Reenviar link de cadastro" sub="Vai só para o e-mail cadastrado; fica na auditoria" icone={<Mail />} aoFechar={aoFechar}>
    <div className="col">
      <Abas valor={aba} aoMudar={setAba} opcoes={[{ k: 'empresa', t: 'Equipe da empresa', n: e?.membros?.length }, { k: 'pendentes', t: 'Aguardando ativação', n: e?.convites?.length }, { k: 'solution', t: 'SOLUTION', n: sol.d?.equipe?.length }]} />
      {aba !== 'solution' && !t.chamadoId ? <Aviso>Este chamado técnico não está ligado a um atendimento: não dá para saber a empresa.</Aviso>
        : aba === 'empresa' ? (emp.erro ? <Aviso tipo="erro">{emp.erro}</Aviso> : !e ? <p className="mut">Carregando…</p> : !e.membros.length ? <Vazio titulo="Ninguém cadastrado" /> :
          e.membros.map((m: any) => <div key={m.uid} className="linha entre" style={{ borderBottom: '1px solid var(--linha)', padding: '6px 0', gap: 8 }}><span><b>{m.nome}</b>{m.doAtendimento && <span className="selo" style={{ marginLeft: 6 }}>do atendimento</span>}<br /><span className="peq mut">{m.papel}{m.matricula ? ` · ${m.matricula}` : ''}{!m.ativo ? ' · bloqueado' : ''}{!m.temEmail ? ' · sem e-mail' : ''}</span></span>
            <BotaoAcao classe="btn sec sm" desabilitado={!m.ativo || !m.temEmail} confirmar={`Enviar para o e-mail cadastrado de ${m.nome} o link para criar a senha nova (vale 1 hora)?`} acao={async () => res(await api('reenviarAcessoMembro', { tid: e.tid, uid: m.uid }), m.nome)}><Send size={13} />Reenviar</BotaoAcao></div>))
        : aba === 'pendentes' ? (emp.erro ? <Aviso tipo="erro">{emp.erro}</Aviso> : !e ? <p className="mut">Carregando…</p> : !e.convites.length ? <Vazio titulo="Nenhum cadastro aguardando ativação" /> :
          e.convites.map((c: any) => <div key={c.id} className="linha entre" style={{ borderBottom: '1px solid var(--linha)', padding: '6px 0', gap: 8 }}><span><b>{c.nome}</b><br /><span className="peq mut">{c.papel}{c.expira ? ` · link ${c.expira < Date.now() ? 'vencido' : `vale até ${hora(c.expira)}`}` : ''}{!c.temEmail ? ' · sem e-mail' : ''}</span></span>
            <button className="btn sec sm" disabled={!c.temEmail} onClick={() => setConv(c)}><Send size={13} />Link novo</button></div>))
        : sol.erro ? <Aviso tipo="erro">{sol.erro}</Aviso> : !sol.d ? <p className="mut">Carregando…</p> : !sol.d.equipe.length ? <Vazio titulo="Nenhum atendente do SOLUTION" /> :
          sol.d.equipe.map((u: any) => <div key={u.uid} className="linha entre" style={{ borderBottom: '1px solid var(--linha)', padding: '6px 0', gap: 8 }}><span><b>{u.nome}</b><br /><span className="peq mut">{u.matricula || 'sem matrícula'}{!u.ativo ? ' · desativado' : ''}</span></span>
            <BotaoAcao classe="btn sec sm" desabilitado={!u.ativo} confirmar={`Gerar uma senha provisória nova para ${u.nome} e enviar por e-mail? A senha atual deixa de valer.`} acao={async () => res(await api('cadastrarAtendente', { uid: u.uid }), u.nome)}><Send size={13} />Reenviar acesso</BotaoAcao></div>)}
    </div></Modal>;
}

// ------------------------------------------------------------------------------------------------ resetar o sistema do SOLUTION
export function ResetSolutionTecnico({ t, aoFechar }: { t: any; aoFechar: () => void }) {
  const toast = useToast(), { d, erro } = useCarregar(() => api('ferramentaTecnico', { tecnicoId: t.id, parte: 'solution' }), [t.id]);
  const [uid, setUid] = useState(''), [motivo, setMotivo] = useState(''), u = d?.equipe?.find((x: any) => x.uid === uid);
  useEffect(() => { if (!uid && t.criadoPor?.uid && d?.equipe?.some((x: any) => x.uid === t.criadoPor.uid)) setUid(t.criadoPor.uid); }, [d]);
  return <Modal titulo="Resetar o sistema do SOLUTION" sub="Para o atendente que não consegue usar o portal" icone={<Headset />} tom="erro" aoFechar={aoFechar}
    rodape={<BotaoAcao classe="btn perigo" desabilitado={!u || !motivoOk(motivo)} confirmar={u ? `Resetar o sistema de ${u.nome}? Ele é desconectado de todos os aparelhos.` : ''} acao={async () => { await api('acaoFerramentaTecnico', { tecnicoId: t.id, acao: 'resetSolution', uid, motivo }); toast(`Sistema de ${u.nome} resetado`); aoFechar(); }}><RotateCcw size={15} />Resetar agora</BotaoAcao>}>
    <div className="col"><span className="mut">Desconecta o atendente de todos os aparelhos, zera as senhas e códigos errados do autenticador e marca como offline. Não apaga chamados, não troca a senha nem o autenticador.</span>
      {erro ? <Aviso tipo="erro">{erro}</Aviso> : !d ? <p className="mut">Carregando…</p> :
        <Campo rotulo="Atendente"><select className="inp" value={uid} onChange={(e) => setUid(e.target.value)}><option value="">Escolha o atendente…</option>{d.equipe.map((x: any) => <option key={x.uid} value={x.uid}>{x.nome} · {x.matricula || 'sem matrícula'}{!x.ativo ? ' (desativado)' : ''}</option>)}</select></Campo>}
      {u?.resetEm && <span className="peq mut">Último reset: {hora(u.resetEm)}.</span>}
      <Motivo valor={motivo} aoMudar={setMotivo} /></div></Modal>;
}

// ------------------------------------------------------------------------------------------------ fechar caixa aberto
export function CaixaTecnico({ t, aoFechar }: { t: any; aoFechar: () => void }) {
  const toast = useToast(), { d, erro, recarregar } = useCarregar(() => api('ferramentaTecnico', { tecnicoId: t.id, parte: 'caixas' }), [t.id]);
  const [sel, setSel] = useState(''), [motivo, setMotivo] = useState(''), cx = d?.caixas?.find((x: any) => x.id === sel);
  return <Modal larga titulo="Fechar caixa aberto" sub="Para o caixa que não fecha por problema no fechamento" icone={<Wallet />} tom="alerta" aoFechar={aoFechar}
    rodape={<BotaoAcao desabilitado={!cx || !motivoOk(motivo)} confirmar={cx ? `Fechar o caixa ${cx.codigo} (${cx.loja}, ${cx.operador}) com o valor esperado pelo sistema? O administrador da empresa recebe o aviso para conferir o dinheiro.` : ''} acao={async () => { const r: any = await api('acaoFerramentaTecnico', { tecnicoId: t.id, acao: 'fecharCaixa', caixaId: sel, motivo }); toast(`Caixa ${r.codigo} fechado; a empresa foi avisada`); setSel(''); setMotivo(''); recarregar(); }}><Wallet size={15} />Fechar este caixa</BotaoAcao>}>
    <div className="col"><Aviso>A equipe técnica não vê nem digita valores. O caixa fecha com o valor que o sistema espera em cada forma de pagamento, fica marcado como fechado pela equipe técnica e o administrador da empresa recebe o aviso para conferir o dinheiro e registrar a diferença, se houver. O operador é avisado que já pode abrir outro caixa.</Aviso>
      {!t.chamadoId ? <Aviso tipo="erro">Este chamado técnico não está ligado a um atendimento: não dá para saber a empresa.</Aviso> : erro ? <Aviso tipo="erro">{erro}</Aviso> : !d ? <p className="mut">Carregando…</p> : !d.caixas.length ? <Vazio icone={<CircleCheck />} titulo="Nenhum caixa aberto nesta empresa" /> :
        d.caixas.map((x: any) => <label key={x.id} className="linha" style={{ gap: 8, borderBottom: '1px solid var(--linha)', padding: '6px 0', cursor: 'pointer' }}><input type="radio" checked={sel === x.id} onChange={() => setSel(x.id)} /><span><b className="mono">{x.codigo}</b> · {x.loja}<br /><span className="peq mut">{x.operador} · aberto em {hora(x.abertoEm)}{x.abertoEm && Date.now() - x.abertoEm > 14 * 3600e3 ? ' · aberto há mais de 14 horas' : ''}</span></span></label>)}
      {cx && <Motivo valor={motivo} aoMudar={setMotivo} />}</div></Modal>;
}

// ------------------------------------------------------------------------------------------------ destravar ordem ou IMEI
export function VendaTecnico({ t, aoFechar }: { t: any; aoFechar: () => void }) {
  const toast = useToast(), [busca, setBusca] = useState(''), [r, setR] = useState<any>(null), [motivo, setMotivo] = useState(''), [erro, setErro] = useState('');
  const dig = busca.replace(/\D/g, ''), porImei = dig.length >= 14, chave = porImei ? { imei: dig } : { protocolo: dig };
  const conferir = async () => { setErro(''); setR(null); try { setR(await api('acaoFerramentaTecnico', { tecnicoId: t.id, acao: 'destravarVenda', ...chave })); } catch (e: any) { setErro(e.message); } };
  return <Modal larga titulo="Destravar ordem ou aparelho" sub="Ordem parada em aguardando, ou IMEI preso em reserva" icone={<PackageSearch />} aoFechar={aoFechar}
    rodape={r?.travada ? <BotaoAcao desabilitado={!motivoOk(motivo)} acao={async () => { const x: any = await api('acaoFerramentaTecnico', { tecnicoId: t.id, acao: 'destravarVenda', ...chave, executar: true, motivo }); toast(x.explicacao || 'Destravado'); setR(x); setMotivo(''); }}><Unlock size={15} />Destravar</BotaoAcao> : undefined}>
    <div className="col"><span className="mut">Faz só o que a rotina ou o pagamento já fariam: vence a ordem que passou do prazo, libera o aparelho preso por ordem que não está mais pendente ou baixa o aparelho de uma venda paga. Não mostra cliente nem valores.</span>
      {!t.chamadoId && <Aviso tipo="erro">Este chamado técnico não está ligado a um atendimento: não dá para saber a empresa.</Aviso>}
      <div className="linha" style={{ gap: 8 }}><input className="inp" inputMode="numeric" value={busca} onChange={(e) => { setBusca(e.target.value); setR(null); }} placeholder={`Número da ordem${t.protocolo ? ` (ex.: ${protFmt(t.protocolo)})` : ''} ou IMEI`} onKeyDown={(e) => e.key === 'Enter' && dig.length >= 6 && conferir()} />
        <button className="btn" disabled={dig.length < 6 || !t.chamadoId} onClick={conferir}><PackageSearch size={15} />Conferir</button></div>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {r && <div className="card col" style={{ gap: 4 }}>
        {r.protocolo && <span><b>Ordem {protFmt(r.protocolo)}</b> · {r.situacao}{r.loja ? ` · ${r.loja}` : ''}</span>}
        {r.imei && <span><b>{r.aparelho || 'Aparelho'}</b> {r.codigo ? `· ${r.codigo}` : ''} · IMEI final {String(r.imei).slice(-4)} · {r.situacao}{r.ordem ? ` · ordem ${protFmt(r.ordem)} (${r.situacaoOrdem || '—'})` : ''}</span>}
        <Linha ok={r.feito ? true : r.travada ? 'alerta' : true} titulo={r.feito ? 'Feito' : r.travada ? 'Está travado' : 'Nada a destravar'}>{r.explicacao}</Linha></div>}
      {r?.travada && <Motivo valor={motivo} aoMudar={setMotivo} />}</div></Modal>;
}

// ------------------------------------------------------------------------------------------------ conferir a nota fiscal
export function FiscalTecnico({ t, aoUsar, aoFechar }: { t: any; aoUsar: (x: string) => void; aoFechar: () => void }) {
  const { d, erro } = useCarregar(() => api('ferramentaTecnico', { tecnicoId: t.id, parte: 'fiscal' }), [t.id]);
  return <Modal xl titulo="Conferir a nota fiscal (NFC-e)" sub="Configuração e notas recusadas pela SEFAZ · só leitura" icone={<Receipt />} aoFechar={aoFechar}>
    <div className="col"><Aviso>A equipe técnica confere e explica, mas não emite nem reemite: a nota é emitida em nome da empresa. Depois de corrigir, a própria loja reemite pelo botão do caixa.</Aviso>
      {!t.chamadoId ? <Aviso tipo="erro">Este chamado técnico não está ligado a um atendimento: não dá para saber a empresa.</Aviso> : erro ? <Aviso tipo="erro">{erro}</Aviso> : !d ? <p className="mut">Carregando…</p> : <>
        {d.itens.map((i: any) => <Linha key={i.titulo} ok={i.ok} titulo={i.titulo}>{i.detalhe}</Linha>)}
        <b className="peq" style={{ marginTop: 6 }}>Notas recusadas pela SEFAZ</b>
        {!d.rejeitadas.length ? <Vazio icone={<CircleCheck />} titulo="Nenhuma nota recusada" /> : d.rejeitadas.map((r: any) => <div key={r.protocolo} className="ft-it erro" style={{ alignItems: 'center' }}><CircleAlert size={16} color="#B91C1C" /><div style={{ flex: 1, minWidth: 0 }}><b>Ordem {protFmt(r.protocolo)}{r.loja ? ` · ${r.loja}` : ''}{r.em ? ` · ${hora(r.em)}` : ''}</b><span>{r.explicacao}</span><span className="mono" style={{ fontSize: 11.5 }}>SEFAZ: {r.mensagem.slice(0, 220)}</span></div>
          <button className="btn sec sm" onClick={() => aoUsar(`A nota da ordem ${protFmt(r.protocolo)} foi recusada pela SEFAZ. ${r.explicacao}\nO que fazer:\n1. Corrigir o que está acima.\n2. No caixa, abrir a ordem e tocar em Emitir nota de novo.`)}>Usar na resposta</button></div>)}
      </>}</div></Modal>;
}

// ------------------------------------------------------------------------------------------------ linha do tempo
export function LinhaTempoTecnico({ t, aoFechar }: { t: any; aoFechar: () => void }) {
  const { d, erro } = useCarregar(() => api('ferramentaTecnico', { tecnicoId: t.id, parte: 'linha' }), [t.id]);
  return <Modal larga titulo="Linha do tempo da pessoa" sub="O que ela fez e o que fizeram no cadastro dela, pela auditoria da empresa" icone={<History />} aoFechar={aoFechar}>
    <div className="col">{erro ? <Aviso tipo="erro">{erro}</Aviso> : !d ? <p className="mut">Carregando…</p> : !d.itens.length ? <Vazio titulo="Nada registrado recentemente" >Olhamos os {d.olhados} registros mais recentes da empresa.</Vazio> : <>
      <span className="peq mut">Só a operação, quem fez e a hora. Os {d.olhados} registros mais recentes da empresa foram olhados.</span>
      {d.itens.map((x: any, i: number) => <div key={i} className="linha" style={{ gap: 10, borderBottom: '1px solid var(--linha)', padding: '6px 0', alignItems: 'flex-start' }}><Clock size={14} style={{ marginTop: 3, flex: 'none' }} color="#64748B" /><span className="peq mono" style={{ flex: 'none', width: 108 }}>{hora(x.em)}</span><span style={{ minWidth: 0 }}>{x.operacao}<br /><span className="peq mut">{x.quem}</span></span></div>)}</>}</div></Modal>;
}

// ------------------------------------------------------------------------------------------------ copiloto de mensagens
const PEDIDOS: [string, string][] = [['sugerir', 'Escrever a solução'], ['curto', 'Mais curto'], ['simples', 'Mais simples'], ['passos', 'Em passos'], ['cliente', 'Só para o cliente'], ['formal', 'Mais formal'], ['imagens', 'Citar as imagens']];
export function CopilotoTecnico({ t, inicial, aoEnviado, aoFechar }: { t: any; inicial: string; aoEnviado?: () => void; aoFechar: () => void }) {
  const toast = useToast(), [txt, setTxt] = useState(inicial), [instr, setInstr] = useState(''), [imgs, setImgs] = useState<File[]>([]), [prev, setPrev] = useState<string[]>([]), [paraPessoa, setParaPessoa] = useState(false);
  useEffect(() => { const u = imgs.map((f) => URL.createObjectURL(f)); setPrev(u); return () => u.forEach((x) => URL.revokeObjectURL(x)); }, [imgs]);
  const pedir = async (pedido: string, livre = '') => { const r: any = await api('copilotoTecnico', { id: t.id, pedido, instrucao: livre, rascunho: txt, imagens: imgs.length }); if (r.aviso) toast(r.aviso, !r.texto); if (r.texto) setTxt(r.texto); };
  const add = (fs: FileList | null) => { const n = [...imgs, ...Array.from(fs || []).filter((f) => /^image\//.test(f.type))]; if (n.some((f) => f.size > 5 * 1024 * 1024)) toast('Cada imagem pode ter até 5 MB.', true); setImgs(n.filter((f) => f.size <= 5 * 1024 * 1024).slice(0, 4)); };
  return <Modal xl titulo="Copiloto de mensagens" sub={`${t.numero} · a IA escreve, você revisa e envia`} icone={<Sparkles />} aoFechar={aoFechar}
    rodape={<BotaoAcao desabilitado={!txt.trim() && !imgs.length} acao={async () => {
      if (txt.trim()) await api('responderChamadoTecnico', { id: t.id, texto: txt.trim() });
      for (let i = 0; i < imgs.length; i++) await api('responderChamadoTecnico', { id: t.id, texto: `Imagem ${i + 1} da solução`, anexo: await lerArquivo(imgs[i]) });
      if (paraPessoa && t.chamadoId) {
        if (txt.trim()) await api('responderChamadoPlataforma', { id: t.chamadoId, texto: txt.trim() });
        for (let i = 0; i < imgs.length; i++) await api('responderChamadoPlataforma', { id: t.chamadoId, texto: `Imagem ${i + 1}`, anexo: await lerArquivo(imgs[i]) });
      }
      toast(paraPessoa ? 'Enviado ao atendente e ao chat da pessoa' : 'Enviado ao atendente'); aoEnviado?.(); aoFechar(); }}><Send size={15} />Enviar</BotaoAcao>}>
    <div className="col">
      <div className="linha" style={{ gap: 6, flexWrap: 'wrap' }}>{PEDIDOS.map(([k, n]) => <BotaoAcao key={k} classe={'btn sm ' + (k === 'sugerir' ? '' : 'sec')} desabilitado={k !== 'sugerir' && k !== 'cliente' && !txt.trim()} acao={() => pedir(k)}>{k === 'sugerir' && <Sparkles size={14} />}{n}</BotaoAcao>)}</div>
      <div className="linha" style={{ gap: 6 }}><input className="inp" maxLength={300} value={instr} onChange={(e) => setInstr(e.target.value)} placeholder="Ou peça do seu jeito: ex.: explique como reemitir a nota no caixa" /><BotaoAcao classe="btn sec" desabilitado={instr.trim().length < 4} acao={async () => { await pedir('livre', instr); setInstr(''); }}><Sparkles size={14} />Pedir</BotaoAcao></div>
      <Campo rotulo="Mensagem" dica="Nada sai sem você tocar em Enviar. A IA não pede senha nem código do autenticador."><textarea className="inp" rows={10} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Toque em Escrever a solução ou escreva aqui." /></Campo>
      <div className="linha" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {prev.map((u, i) => <div key={u} style={{ position: 'relative' }}><img src={u} alt={`Imagem ${i + 1}`} style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--linha)' }} /><button className="x" style={{ position: 'absolute', top: 2, right: 2, background: '#fff', borderRadius: 99 }} aria-label="Tirar imagem" onClick={() => setImgs(imgs.filter((_, j) => j !== i))}><X size={13} /></button><span className="peq mut" style={{ display: 'block', textAlign: 'center' }}>Imagem {i + 1}</span></div>)}
        {imgs.length < 4 && <label className="btn sec sm" style={{ cursor: 'pointer' }}><ImagePlus size={14} />Imagens da solução<input type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { add(e.target.files); e.target.value = ''; }} /></label>}
        <span className="peq mut">Até 4 imagens (prints de onde tocar), 5 MB cada.</span></div>
      {t.chamadoId && <label className="linha peq" style={{ gap: 6 }}><input type="checkbox" checked={paraPessoa} onChange={(e) => setParaPessoa(e.target.checked)} />Também mandar no chat da pessoa do atendimento {protFmt(t.protocolo)} (texto e imagens)</label>}
    </div></Modal>;
}
