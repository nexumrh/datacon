/**
 * ADMIN MASTER > Minhas Metas e treinamento por empresa (14/12, pedido dela: "muitas empresas podem não ser a favor do
 * Minhas Metas"). Escolhe a empresa, liga ou desliga cada um sem prazo (com motivo e auditoria) e envia para a equipe
 * da empresa o link do Minhas Metas e/ou o do treinamento, por e-mail (Brevo) ou com a mensagem para copiar.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, query, orderBy, limit } from 'firebase/firestore';
import { Target, GraduationCap, Power, PowerOff, Send, Mail, Copy, Users, Building2, CheckCircle2, ToggleRight } from 'lucide-react';
import { db, api } from '../fb';
import { useLista } from '../dados';
import { Topo, Aviso, Campo, Modal, BotaoAcao, Carregando, useToast, fmtData } from '../ui';
import { URL_TREINAMENTO } from '../treinamento/Treinamento';

type Recurso = 'MINHAS_METAS' | 'TREINAMENTO';
interface Desl { motivo: string; por: string; em: number }
interface Pessoa { id: string; nome: string; papel: string; email: string | null; metas: boolean; metasSituacao: string; metasCodigo: string; senhaCriada: boolean; matricula: string | null; curso: string | null; treinoConcluido: boolean }
interface Estado {
  tid: string; nome: string; situacao: string; teste: boolean;
  minhasMetas: { ligado: boolean; desligado: Desl | null };
  treinamento: { ligado: boolean; desligado: Desl | null; obrigatorioGeral: boolean; liberadoAte: number | null };
  pessoas: Pessoa[];
}
interface Linha { pessoa: string; tipo: string; email: string | null; emailOk?: boolean; emailErro?: string | null; mensagem?: string; erro?: string }
const NOME_PAPEL: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor', CAIXA: 'Caixa', FINANCEIRO: 'Financeiro', SUPORTE_INT: 'Suporte interno' };
const NOME: Record<Recurso, string> = { MINHAS_METAS: 'Minhas Metas', TREINAMENTO: 'Treinamento' };
const VERDE = '#15803D', AMBAR = '#B45309', VERMELHO = '#B91C1C';

const copiar = async (t: string, toast: (m: string, e?: boolean) => void) => { try { await navigator.clipboard.writeText(t); toast('Copiado'); } catch { toast('Não deu para copiar: selecione e copie à mão.', true); } };
const msgTreino = (e: { nome: string; cursoNome: string; link?: string; codigo: string; senha: string; expiraEm: number }) =>
  `Olá, ${e.nome}! Seu treinamento do DATACON (${e.cursoNome}) está liberado.\nLink: ${e.link || URL_TREINAMENTO}\nCódigo: ${e.codigo}\nSenha: ${e.senha}\nVale até ${fmtData(e.expiraEm)}.`;

export function RecursosEmpresas() {
  const toast = useToast();
  const empresas = (useLista(query(collection(db, 'plataforma', 'registro', 'empresas'), orderBy('criadoEm', 'desc'), limit(500))).itens || []).filter((e: any) => e.tenantId);
  const [tid, setTid] = useState(''), [busca, setBusca] = useState('');
  const [d, setD] = useState<Estado | null>(null), [carregando, setCarregando] = useState(false), [erro, setErro] = useState('');
  const [lista, setLista] = useState<{ tid: string; nome: string; minhasMetas: Desl | null; treinamento: Desl | null }[] | null>(null);
  const [mudar, setMudar] = useState<{ recurso: Recurso; ligado: boolean } | null>(null), [motivo, setMotivo] = useState('');
  const [enviarMetas, setEnviarMetas] = useState(true), [enviarTreino, setEnviarTreino] = useState(true), [dias, setDias] = useState('7');
  const [marcados, setMarcados] = useState<Record<string, boolean>>({}), [linhas, setLinhas] = useState<Linha[] | null>(null);

  const carregarLista = useCallback(async () => { try { setLista((await api<{ empresas: any[] }>('recursosLista')).empresas); } catch (e: any) { setErro(e.message); } }, []);
  const carregar = useCallback(async (alvo: string) => {
    setD(null); setMarcados({}); if (!alvo) return;
    setCarregando(true); setErro('');
    try { setD(await api<Estado>('recursosEmpresa', { tid: alvo })); } catch (e: any) { setErro(e.message); } finally { setCarregando(false); }
  }, []);
  useEffect(() => { void carregarLista(); }, [carregarLista]);
  useEffect(() => { void carregar(tid); }, [tid, carregar]);

  const filtradas = useMemo(() => { const b = busca.trim().toLowerCase(); return empresas.filter((e: any) => !b || [e.nomeFantasia, e.razaoSocial, e.tenantId, e.cnpj].some((x) => String(x || '').toLowerCase().includes(b))); }, [empresas, busca]);
  const mmOn = !!d?.minhasMetas.ligado, trOn = !!d?.treinamento.ligado;
  const recebe = (p: Pessoa) => (enviarMetas && mmOn && p.metas) || (enviarTreino && trOn && !!p.curso);
  const escolhidos = (d?.pessoas || []).filter((p) => marcados[p.id] && recebe(p));

  async function enviar(porEmail: boolean) {
    if (!d) return;
    const out: Linha[] = [], nomeDe = (id: string) => d.pessoas.find((p) => p.id === id)?.nome || id;
    const idsMetas = enviarMetas && mmOn ? escolhidos.filter((p) => p.metas).map((p) => p.id) : [];
    const idsTreino = enviarTreino && trOn ? escolhidos.filter((p) => p.curso).map((p) => p.id) : [];
    if (idsMetas.length) {
      const r = await api<{ resultado: { id: string; nome: string; email: string | null; emailOk?: boolean; emailErro?: string | null; mensagem?: string; erro?: string }[] }>('mmLinkEnviar', { tid: d.tid, ids: idsMetas, enviarEmail: porEmail });
      r.resultado.forEach((x) => out.push({ pessoa: x.nome || nomeDe(x.id), tipo: 'Minhas Metas', email: x.email, emailOk: x.emailOk, emailErro: x.emailErro, mensagem: x.mensagem, erro: x.erro }));
    }
    if (idsTreino.length) {
      const r = await api<{ resultado: { id: string; nome: string; email: string | null; cursoNome: string; codigo?: string; senha?: string; link?: string; expiraEm?: number; emailOk?: boolean; emailErro?: string | null; erro?: string }[] }>('treinamentoLinkEnviar', { tid: d.tid, ids: idsTreino, dias: Number(dias), enviarEmail: porEmail });
      r.resultado.forEach((x) => out.push({ pessoa: x.nome || nomeDe(x.id), tipo: `Treinamento${x.cursoNome ? ' · ' + x.cursoNome : ''}`, email: x.email, emailOk: x.emailOk, emailErro: porEmail ? x.emailErro : null, erro: x.erro,
        mensagem: x.codigo ? msgTreino({ nome: x.nome, cursoNome: x.cursoNome, link: x.link, codigo: x.codigo, senha: x.senha!, expiraEm: x.expiraEm! }) : undefined }));
    }
    setLinhas(out); setMarcados({}); await carregar(d.tid);
  }

  const Cartao = ({ recurso }: { recurso: Recurso }) => {
    if (!d) return null;
    const mm = recurso === 'MINHAS_METAS', st = mm ? d.minhasMetas : d.treinamento, ligado = st.ligado;
    return <div className="card col" style={{ gap: 8 }}>
      <div className="linha entre"><b>{mm ? <Target size={16} style={{ verticalAlign: -3 }} /> : <GraduationCap size={16} style={{ verticalAlign: -3 }} />} {NOME[recurso]}</b>
        <span style={{ fontWeight: 600, color: ligado ? VERDE : VERMELHO }}>{ligado ? <><Power size={14} style={{ verticalAlign: -2 }} /> Ligado</> : <><PowerOff size={14} style={{ verticalAlign: -2 }} /> Desligado</>}</span></div>
      <span className="peq mut">{mm
        ? (ligado ? 'A empresa vê o Minhas Metas no menu do administrador, a equipe liberada entra no app e as vendas pagas contam nas metas.' : 'O menu some do DATACON da empresa, ninguém entra no app e nada é calculado ou enviado. As metas e os logins ficam guardados.')
        : (ligado ? (d.treinamento.obrigatorioGeral ? 'Vendedor, caixa, gerente e administrador só vendem e abrem o caixa depois de concluir o treinamento do seu portal.' : 'O treinamento aparece no menu, mas a exigência está desligada para todas as empresas em Treinamentos.') : 'Sem trava de venda e de caixa, e o menu Treinamento some do portal da empresa. O andamento de cada pessoa fica guardado.')}</span>
      {mm ? null : ligado && d.treinamento.liberadoAte ? <span className="peq" style={{ color: AMBAR }}>Vendas liberadas sem treinamento até {fmtData(d.treinamento.liberadoAte)} (liberação de emergência em Treinamentos).</span> : null}
      {!ligado && st.desligado && <span className="peq">Desligado em {fmtData(st.desligado.em)} por {st.desligado.por}. Motivo: {st.desligado.motivo}</span>}
      <div><button className={ligado ? 'btn sec' : 'btn'} onClick={() => { setMotivo(''); setMudar({ recurso, ligado: !ligado }); }}>{ligado ? <><PowerOff size={15} /> Desligar para esta empresa</> : <><Power size={15} /> Ligar de novo</>}</button></div>
    </div>;
  };

  return <div className="col" style={{ maxWidth: 1000 }}>
    <Topo titulo="Minhas Metas e treinamento por empresa" sub="Escolha a empresa para ligar ou desligar o Minhas Metas e o treinamento, sem prazo, e para mandar o link de cada um para a equipe. Tudo fica na auditoria, com o motivo." />
    {erro && <Aviso tipo="erro">{/não encontrada|not.?found|desconhecida/i.test(erro) && !d ? 'O servidor do DATACON ainda é o antigo. Cole o servidor novo no Cloudflare (worker datacon) para usar esta tela.' : erro}</Aviso>}

    <div className="card col">
      <b><Building2 size={16} style={{ verticalAlign: -3 }} /> Empresa</b>
      <div className="grade g2">
        <Campo rotulo="Procurar"><input className="inp" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome, CNPJ ou código" /></Campo>
        <Campo rotulo="Empresa"><select className="inp" value={tid} onChange={(e) => setTid(e.target.value)}>
          <option value="">Escolha…</option>
          {filtradas.map((e: any) => <option key={e.tenantId} value={e.tenantId}>{e.nomeFantasia || e.razaoSocial || e.tenantId}</option>)}
        </select></Campo>
      </div>
    </div>

    {carregando && <Carregando />}
    {d && <>
      {d.situacao !== 'ATIVA' && <Aviso tipo="alerta">Esta empresa não está ativa no DATACON.</Aviso>}
      <div className="grade g2" style={{ alignItems: 'start' }}><Cartao recurso="MINHAS_METAS" /><Cartao recurso="TREINAMENTO" /></div>

      <div className="card col">
        <b><Send size={16} style={{ verticalAlign: -3 }} /> Enviar o link para a empresa</b>
        <span className="peq mut">Marque o que mandar e para quem. Minhas Metas: quem ainda não estava liberado é liberado agora e recebe o link de criar a senha; quem já criou a senha recebe o endereço e o login. Treinamento: cada pessoa recebe um link com código e senha, e o que concluir libera as vendas dela.</span>
        <div className="linha" style={{ flexWrap: 'wrap', gap: 16 }}>
          <label className="linha"><input type="checkbox" disabled={!mmOn} checked={enviarMetas && mmOn} onChange={(e) => setEnviarMetas(e.target.checked)} /> Link do Minhas Metas{!mmOn && <span className="peq mut"> (desligado)</span>}</label>
          <label className="linha"><input type="checkbox" disabled={!trOn} checked={enviarTreino && trOn} onChange={(e) => setEnviarTreino(e.target.checked)} /> Link do treinamento{!trOn && <span className="peq mut"> (desligado)</span>}</label>
          {enviarTreino && trOn && <Campo rotulo="Treinamento vale por (dias)"><input className="inp" style={{ width: 90 }} type="number" min={1} max={90} value={dias} onChange={(e) => setDias(e.target.value)} /></Campo>}
        </div>
        {!d.pessoas.length ? <span className="mut">Ninguém ativo nesta empresa.</span> : <>
          <div className="linha" style={{ flexWrap: 'wrap' }}>
            <button className="btn sec" onClick={() => setMarcados(Object.fromEntries(d.pessoas.filter((p) => p.papel === 'ADMIN' && recebe(p)).map((p) => [p.id, true])))}><Building2 size={15} /> Marcar administradores</button>
            <button className="btn sec" onClick={() => setMarcados(Object.fromEntries(d.pessoas.filter(recebe).map((p) => [p.id, true])))}><Users size={15} /> Marcar todos</button>
            <button className="btn sec" onClick={() => setMarcados({})}>Desmarcar</button>
          </div>
          <div style={{ overflowX: 'auto' }}><table className="tab"><thead><tr><th></th><th>Pessoa</th><th>Papel</th><th>E-mail</th><th>Minhas Metas</th><th>Treinamento</th></tr></thead><tbody>
            {d.pessoas.map((p) => <tr key={p.id} style={{ opacity: recebe(p) ? 1 : 0.55 }}>
              <td><input type="checkbox" disabled={!recebe(p)} checked={!!marcados[p.id]} onChange={(e) => setMarcados({ ...marcados, [p.id]: e.target.checked })} aria-label={'Marcar ' + p.nome} /></td>
              <td>{p.nome}{p.matricula && <div className="peq mut">Matrícula {p.matricula}</div>}</td><td>{NOME_PAPEL[p.papel] || p.papel}</td>
              <td>{p.email || <span style={{ color: AMBAR }}>Sem e-mail</span>}</td>
              <td className="peq">{!p.metas ? <span className="mut">Não usa</span> : <span style={{ color: p.metasCodigo === 'APROVADO' ? VERDE : p.metasCodigo === 'RECUSADO' || p.metasCodigo === 'BLOQUEADO' ? VERMELHO : undefined }}>{p.metasSituacao}{p.metasCodigo === 'APROVADO' && !p.senhaCriada ? ' (sem senha criada)' : ''}</span>}</td>
              <td className="peq">{!p.curso ? <span className="mut">Sem treinamento de venda</span> : p.treinoConcluido ? <span style={{ color: VERDE }}><CheckCircle2 size={13} style={{ verticalAlign: -2 }} /> Concluído</span> : 'Não concluído'}</td>
            </tr>)}
          </tbody></table></div>
          <div className="linha" style={{ flexWrap: 'wrap' }}>
            <BotaoAcao desabilitado={!escolhidos.length || (!(enviarMetas && mmOn) && !(enviarTreino && trOn))} acao={() => enviar(true)}><Mail size={16} /> Enviar por e-mail ({escolhidos.length})</BotaoAcao>
            <BotaoAcao classe="btn sec" desabilitado={!escolhidos.length || (!(enviarMetas && mmOn) && !(enviarTreino && trOn))} acao={() => enviar(false)}><Copy size={16} /> Gerar mensagem para copiar</BotaoAcao>
          </div>
        </>}
      </div>
    </>}

    <div className="card col">
      <b><ToggleRight size={16} style={{ verticalAlign: -3 }} /> Empresas com algo desligado</b>
      {!lista ? <Carregando /> : !lista.length ? <span className="mut">Nenhuma: todas as empresas estão com o Minhas Metas e o treinamento ligados.</span>
        : <div style={{ overflowX: 'auto' }}><table className="tab"><thead><tr><th>Empresa</th><th>Minhas Metas</th><th>Treinamento</th><th></th></tr></thead><tbody>
          {lista.map((e) => <tr key={e.tid}><td>{e.nome}</td>
            {[e.minhasMetas, e.treinamento].map((x, i) => <td key={i} className="peq">{x ? <span style={{ color: VERMELHO }}>Desligado desde {fmtData(x.em)}<div className="mut">{x.motivo}</div></span> : <span style={{ color: VERDE }}>Ligado</span>}</td>)}
            <td><button className="btn sec" onClick={() => setTid(e.tid)}>Abrir</button></td></tr>)}
        </tbody></table></div>}
    </div>

    {mudar && d && <Modal titulo={`${mudar.ligado ? 'Ligar' : 'Desligar'} ${NOME[mudar.recurso]} para ${d.nome}?`} tom={mudar.ligado ? 'ok' : 'alerta'} aoFechar={() => setMudar(null)}
      rodape={<><button className="btn sec" onClick={() => setMudar(null)}>Voltar</button><BotaoAcao desabilitado={motivo.trim().length < 3} acao={async () => {
        await api('recursoDefinir', { tid: d.tid, recurso: mudar.recurso, ligado: mudar.ligado, motivo });
        toast(`${NOME[mudar.recurso]} ${mudar.ligado ? 'ligado' : 'desligado'} para a empresa`); setMudar(null); await Promise.all([carregar(d.tid), carregarLista()]);
      }}>{mudar.ligado ? <><Power size={15} /> Ligar</> : <><PowerOff size={15} /> Desligar</>}</BotaoAcao></>}>
      <p>{mudar.recurso === 'MINHAS_METAS'
        ? (mudar.ligado ? 'O menu volta para o administrador da empresa, quem estava liberado entra de novo no app e as vendas voltam a contar.' : 'A empresa e a equipe deixam de ver e de acessar o Minhas Metas. Nada é apagado: ao ligar de novo, tudo volta como estava.')
        : (mudar.ligado ? 'O treinamento volta ao portal da empresa e, se a exigência geral estiver ligada, a equipe só vende depois de concluir.' : 'A equipe vende e abre o caixa sem o treinamento, e o menu Treinamento some do portal. O andamento fica guardado.')}</p>
      <Campo rotulo="Motivo (fica na auditoria)"><input className="inp" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={mudar.ligado ? 'Ex.: a empresa pediu para usar' : 'Ex.: a empresa não quer usar o Minhas Metas'} /></Campo>
    </Modal>}

    {linhas && <Modal titulo="Links da empresa" icone={<Send />} tom="ok" larga aoFechar={() => setLinhas(null)} rodape={<>{linhas.filter((l) => l.mensagem).length > 1 && <button className="btn sec" onClick={() => void copiar(linhas.filter((l) => l.mensagem).map((l) => l.mensagem).join('\n\n'), toast)}><Copy size={15} /> Copiar todas</button>}<button className="btn" onClick={() => setLinhas(null)}>Fechar</button></>}>
      <Aviso tipo="alerta">As senhas do treinamento e os links de criar a senha do Minhas Metas só aparecem agora. Quem não recebeu o e-mail precisa da mensagem copiada daqui.</Aviso>
      <div style={{ overflowX: 'auto' }}><table className="tab"><thead><tr><th>Pessoa</th><th>O quê</th><th>E-mail</th><th></th></tr></thead><tbody>
        {linhas.map((l, i) => <tr key={i}><td>{l.pessoa}</td><td className="peq">{l.tipo}</td>
          <td className="peq">{l.erro ? <span style={{ color: VERMELHO }}>{l.erro}</span> : l.emailOk ? <span style={{ color: VERDE }}>Enviado para {l.email}</span> : l.emailErro ? <span style={{ color: AMBAR }}>{l.emailErro}</span> : <span className="mut">Para copiar</span>}</td>
          <td>{l.mensagem && <button className="btn sec" onClick={() => void copiar(l.mensagem!, toast)}><Copy size={14} /> Copiar mensagem</button>}</td></tr>)}
      </tbody></table></div>
    </Modal>}
  </div>;
}
