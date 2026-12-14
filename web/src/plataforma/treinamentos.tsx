/**
 * ADMIN MASTER > Treinamentos (13/12): links com senha para a equipe SOLUTION, o suporte técnico, o Admin Master e a equipe
 * das empresas (gerente, vendedor, caixa e administrador), enviados pelo e-mail cadastrado ou copiados,
 * a exigência do treinamento nos portais das empresas e a liberação de emergência (tudo com motivo e auditoria).
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, query, orderBy, limit } from 'firebase/firestore';
import { GraduationCap, Link2, Copy, Ban, ShieldAlert, ShieldCheck, Building2, KeyRound, Send, Users, Mail, CheckCircle2 } from 'lucide-react';
import { db, api } from '../fb';
import { useLista } from '../dados';
import { Topo, Aviso, Campo, Modal, BotaoAcao, Carregando, useToast, fmtData } from '../ui';
import { URL_TREINAMENTO } from '../treinamento/Treinamento';

interface Plat {
  obrigatorio: boolean; motivo: string | null; alteradoEm: number | null;
  cursos: { k: string; nome: string; modulos: string[]; equipe?: boolean }[];
  url?: string; emailLigado?: boolean;
  empresasLiberadas: { tid: string; nome: string; ate: number; motivo: string }[];
  links: { codigo: string; nome: string; curso: string; cursoNome: string; criadoEm: number; expiraEm: number; revogado: boolean; ultimoAcesso: number | null; concluidos: number; total: number; concluidoEm: number | null; link?: string; email?: string | null; empresaNome?: string | null; emailEm?: number | null; emailErro?: string | null }[];
}
interface Pessoa { id: string; nome: string; email: string | null; papel: string; curso: string | null; concluido?: boolean }
interface Enviado { id: string; nome: string; email: string | null; cursoNome: string; codigo?: string; senha?: string; link?: string; expiraEm?: number; emailOk?: boolean; emailErro?: string | null; erro?: string }
const NOME_PAPEL: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor', CAIXA: 'Caixa', FINANCEIRO: 'Financeiro', SUPORTE_INT: 'Suporte interno', OWNER: 'Admin Master', SUPORTE: 'SOLUTION' };

const copiar = async (t: string, toast: (m: string, e?: boolean) => void) => { try { await navigator.clipboard.writeText(t); toast('Copiado'); } catch { toast('Não deu para copiar: selecione e copie à mão.', true); } };

/** Endereço da página do treinamento (o mesmo para todos; cada pessoa entra com o próprio código e senha). */
function LinkFixo() {
  const toast = useToast();
  return <div className="card col" style={{ gap: 8 }}>
    <b><Link2 size={16} style={{ verticalAlign: -3 }} /> Link do treinamento</b>
    <span className="peq mut">É a página onde gerente, vendedor, SOLUTION, suporte técnico e Admin Master fazem o curso. Cada pessoa entra com o código e a senha que você gera aqui embaixo.</span>
    <span className="mono" style={{ wordBreak: 'break-all', color: 'var(--pri)' }}>{URL_TREINAMENTO}</span>
    <div className="linha" style={{ gap: 6 }}><button className="btn sec sm" onClick={() => navigator.clipboard.writeText(URL_TREINAMENTO).then(() => toast('Link copiado'))}><Copy size={14} />Copiar link</button>
      <a className="btn sec sm" href={URL_TREINAMENTO} target="_blank" rel="noopener"><GraduationCap size={14} />Abrir</a></div>
  </div>;
}

export function Treinamentos() {
  const toast = useToast(), nav = useNavigate();
  const [d, setD] = useState<Plat | null>(null), [erro, setErro] = useState('');
  const carregar = useCallback(async () => { try { setD(await api<Plat>('treinamentoPlataforma')); setErro(''); } catch (e: any) { setErro(e.message); } }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  const [novo, setNovo] = useState({ nome: '', curso: 'SOLUTION', dias: '7' });
  const [criado, setCriado] = useState<{ codigo: string; senha: string; expiraEm: number; nome: string; cursoNome: string; link?: string } | null>(null);
  const [desligar, setDesligar] = useState(false), [motivo, setMotivo] = useState('');
  const [lib, setLib] = useState({ tid: '', dias: '3', motivo: '' });
  const [para, setPara] = useState(''), [cursoEq, setCursoEq] = useState('SOLUTION'), [diasEnv, setDiasEnv] = useState('7');
  const [pessoas, setPessoas] = useState<Pessoa[] | null>(null), [marcados, setMarcados] = useState<Record<string, boolean>>({}), [carregandoP, setCarregandoP] = useState(false);
  const [enviados, setEnviados] = useState<Enviado[] | null>(null);
  const buscarPessoas = useCallback(async (alvo: string) => {
    setPessoas(null); setMarcados({}); if (!alvo) return;
    setCarregandoP(true);
    try { const r = await api<{ pessoas: Pessoa[] }>('treinamentoPessoas', alvo === 'EQUIPE' ? {} : { tid: alvo }); setPessoas(r.pessoas); }
    catch (e: any) { toast(e.message, true); } finally { setCarregandoP(false); }
  }, [toast]);
  const empresas = useLista(query(collection(db, 'plataforma', 'registro', 'empresas'), orderBy('criadoEm', 'desc'), limit(500))).itens || [];

  if (erro) return <div className="col"><Topo titulo="Treinamentos" />
    <Aviso tipo="erro">{/não encontrada/i.test(erro) ? 'O servidor do DATACON ainda é o antigo. Cole o servidor novo no Cloudflare (worker datacon) para gerar e enviar os links com senha.' : erro}</Aviso>
    <LinkFixo /></div>;
  if (!d) return <Carregando />;
  const msg = (c: { codigo: string; senha: string; nome: string; cursoNome: string; expiraEm: number; link?: string }) =>
    `Olá, ${c.nome}! Seu treinamento do DATACON (${c.cursoNome}) está liberado.\nLink: ${c.link || URL_TREINAMENTO}\nCódigo: ${c.codigo}\nSenha: ${c.senha}\nVale até ${fmtData(c.expiraEm)}.`;
  const escolhidos = (pessoas || []).filter((x) => marcados[x.id]);
  const podeMarcar = (x: Pessoa) => para === 'EQUIPE' || !!x.curso;
  const okEnv = (enviados || []).filter((e) => e.codigo);

  return <div className="col" style={{ maxWidth: 1000 }}>
    <Topo titulo="Treinamentos" sub="Cursos com voz, imagens do sistema e prova. Nas empresas o treinamento é obrigatório para vender; Gerente, vendedor, SOLUTION, suporte técnico e Admin Master também podem receber por link com senha." />
    <LinkFixo />


    <div className="card col">
      <b><Send size={16} style={{ verticalAlign: -3 }} /> Enviar o treinamento para a equipe</b>
      <span className="mut" style={{ fontSize: 13 }}>Escolha a equipe SOLUTION ou uma empresa, marque as pessoas e gere os links. Cada pessoa recebe um link com código e senha no e-mail cadastrado. Gerente, vendedor, caixa e administrador fazem o treinamento do próprio portal, e o que concluírem pelo link também libera as vendas deles.</span>
      {d.emailLigado === false && <Aviso tipo="alerta">O e-mail automático (Brevo) está desligado no servidor: os links são gerados, mas não vão por e-mail. Copie a mensagem de cada pessoa e mande pelo WhatsApp.</Aviso>}
      <div className="grade g3">
        <Campo rotulo="Para quem"><select className="inp" value={para} onChange={(e) => { setPara(e.target.value); void buscarPessoas(e.target.value); }}>
          <option value="">Escolha…</option>
          <option value="EQUIPE">Equipe SOLUTION e Admin Master</option>
          {empresas.filter((e: any) => e.tenantId).map((e: any) => <option key={e.tenantId} value={e.tenantId}>Empresa: {e.nomeFantasia || e.razaoSocial || e.tenantId}</option>)}
        </select></Campo>
        {para === 'EQUIPE' && <Campo rotulo="Treinamento"><select className="inp" value={cursoEq} onChange={(e) => setCursoEq(e.target.value)}>{d.cursos.filter((c) => c.equipe !== false && ['SOLUTION', 'TECNICO', 'MASTER'].includes(c.k)).map((c) => <option key={c.k} value={c.k}>{c.nome}</option>)}</select></Campo>}
        <Campo rotulo="Vale por (dias)"><input className="inp" type="number" min={1} max={90} value={diasEnv} onChange={(e) => setDiasEnv(e.target.value)} /></Campo>
      </div>
      {carregandoP && <Carregando />}
      {pessoas && (!pessoas.length ? <span className="mut">Ninguém ativo nessa equipe.</span> : <>
        <div className="linha" style={{ flexWrap: "wrap" }}>
          <button className="btn sec" onClick={() => setMarcados(Object.fromEntries(pessoas.filter(podeMarcar).map((x) => [x.id, true])))}><Users size={15} /> Marcar todos</button>
          <button className="btn sec" onClick={() => setMarcados(Object.fromEntries(pessoas.filter((x) => podeMarcar(x) && !x.concluido).map((x) => [x.id, true])))}>Marcar quem não concluiu</button>
          <button className="btn sec" onClick={() => setMarcados({})}>Desmarcar</button>
        </div>
        <div style={{ overflowX: 'auto' }}><table className="tab"><thead><tr><th></th><th>Pessoa</th><th>Papel</th><th>E-mail</th><th>Treinamento</th></tr></thead><tbody>
          {pessoas.map((x) => <tr key={x.id} style={{ opacity: podeMarcar(x) ? 1 : 0.55 }}>
            <td><input type="checkbox" disabled={!podeMarcar(x)} checked={!!marcados[x.id]} onChange={(e) => setMarcados({ ...marcados, [x.id]: e.target.checked })} aria-label={'Marcar ' + x.nome} /></td>
            <td>{x.nome}</td><td>{NOME_PAPEL[x.papel] || x.papel}</td>
            <td>{x.email || <span style={{ color: '#B45309' }}>Sem e-mail</span>}</td>
            <td>{para === 'EQUIPE' ? d.cursos.find((c) => c.k === cursoEq)?.nome : !x.curso ? <span className="mut">Sem treinamento de venda</span> : x.concluido ? <span style={{ color: '#15803D' }}><CheckCircle2 size={14} style={{ verticalAlign: -2 }} /> Concluído</span> : d.cursos.find((c) => c.k === x.curso)?.nome || x.curso}</td>
          </tr>)}
        </tbody></table></div>
        <div><BotaoAcao desabilitado={!escolhidos.length} acao={async () => {
          const r = await api<{ resultado: Enviado[] }>('treinamentoLinkEnviar', { ...(para === 'EQUIPE' ? { curso: cursoEq } : { tid: para }), ids: escolhidos.map((x) => x.id), dias: Number(diasEnv), enviarEmail: true });
          setEnviados(r.resultado); setMarcados({}); await carregar();
        }}><Mail size={16} /> Gerar links e enviar por e-mail ({escolhidos.length})</BotaoAcao></div>
      </>)}
    </div>

    <div className="card col">
      <b><Link2 size={16} style={{ verticalAlign: -3 }} /> Link avulso (pessoa sem cadastro)</b>
      <div className="grade g3">
        <Campo rotulo="Nome de quem vai fazer"><input className="inp" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} placeholder="Ex.: Maria do SOLUTION" /></Campo>
        <Campo rotulo="Treinamento"><select className="inp" value={novo.curso} onChange={(e) => setNovo({ ...novo, curso: e.target.value })}>{d.cursos.map((c) => <option key={c.k} value={c.k}>{c.nome}</option>)}</select></Campo>
        <Campo rotulo="Vale por (dias)"><input className="inp" type="number" min={1} max={90} value={novo.dias} onChange={(e) => setNovo({ ...novo, dias: e.target.value })} /></Campo>
      </div>
      <span className="mut" style={{ fontSize: 13 }}>Módulos: {d.cursos.find((c) => c.k === novo.curso)?.modulos.join(', ')}</span>
      <div><BotaoAcao acao={async () => {
        const r = await api<{ codigo: string; senha: string; expiraEm: number; link?: string }>('treinamentoLinkCriar', { nome: novo.nome, curso: novo.curso, dias: Number(novo.dias) });
        setCriado({ ...r, nome: novo.nome.trim(), cursoNome: d.cursos.find((c) => c.k === novo.curso)?.nome || novo.curso });
        setNovo({ ...novo, nome: '' }); await carregar();
      }}><KeyRound size={16} /> Gerar link e senha</BotaoAcao></div>
    </div>

    <div className="card col">
      <b>Links liberados</b>
      {!d.links.length ? <span className="mut">Nenhum link criado ainda.</span> : <div style={{ overflowX: 'auto' }}><table className="tab"><thead><tr><th>Pessoa</th><th>Treinamento</th><th>Código</th><th>Andamento</th><th>Vale até</th><th>E-mail</th><th></th></tr></thead><tbody>
        {d.links.map((l) => {
          const vencido = l.expiraEm < Date.now();
          return <tr key={l.codigo}>
            <td>{l.nome}{l.empresaNome && <div className="mut" style={{ fontSize: 12 }}>{l.empresaNome}</div>}<div className="mut" style={{ fontSize: 12 }}>{l.ultimoAcesso ? 'Último acesso ' + fmtData(l.ultimoAcesso) : 'Ainda não entrou'}</div></td>
            <td>{l.cursoNome}</td><td><code>{l.codigo}</code>{l.link && <div><button className="btn sec" style={{ padding: '2px 8px', fontSize: 12 }} onClick={() => void copiar(l.link!, toast)}><Copy size={12} /> Copiar link</button></div>}</td>
            <td>{l.concluidoEm ? <span style={{ color: '#15803D' }}>Concluído em {fmtData(l.concluidoEm)}</span> : `${l.concluidos} de ${l.total} módulos`}</td>
            <td>{l.revogado ? <span style={{ color: '#B91C1C' }}>Cancelado</span> : vencido ? <span style={{ color: '#B45309' }}>Vencido</span> : fmtData(l.expiraEm)}</td>
            <td style={{ fontSize: 12 }}>{l.emailEm ? <span style={{ color: '#15803D' }}>Enviado {fmtData(l.emailEm)}</span> : l.emailErro ? <span style={{ color: '#B45309' }}>{l.emailErro}</span> : l.email ? <span className="mut">Não enviado</span> : <span className="mut">Sem e-mail</span>}</td>
            <td>{!l.revogado && !vencido && <BotaoAcao classe="btn sec" confirmar={`Cancelar o link de ${l.nome}? A pessoa não consegue mais entrar com ele.`} acao={async () => { await api('treinamentoLinkRevogar', { codigo: l.codigo }); toast('Link cancelado'); await carregar(); }}><Ban size={14} /> Cancelar</BotaoAcao>}</td>
          </tr>;
        })}
      </tbody></table></div>}
    </div>

    <div className="card col">
      <b><ShieldAlert size={16} style={{ verticalAlign: -3 }} /> Exigência nas empresas e emergência</b>
      {d.obrigatorio
        ? <Aviso tipo="ok"><ShieldCheck size={15} style={{ verticalAlign: -3 }} /> Ligado: vendedor, caixa, gerente e administrador só vendem depois de concluir o treinamento do seu portal. Empresas de teste ficam de fora.</Aviso>
        : <Aviso tipo="alerta">Desligado desde {fmtData(d.alteradoEm)}. Motivo: {d.motivo || 'sem motivo'}. Ninguém precisa do treinamento para vender.</Aviso>}
      <div>{d.obrigatorio
        ? <button className="btn sec" onClick={() => { setMotivo(''); setDesligar(true); }}>Desligar para todas as empresas</button>
        : <BotaoAcao acao={async () => { await api('treinamentoDefinirObrigatorio', { ativo: true }); toast('Treinamento obrigatório ligado'); await carregar(); }}>Ligar de novo</BotaoAcao>}</div>
      <hr style={{ border: 0, borderTop: '1px solid var(--linha)', width: '100%' }} />
      <b><Building2 size={16} style={{ verticalAlign: -3 }} /> Liberar uma empresa por alguns dias</b>
      <span className="mut" style={{ fontSize: 13 }}>Use em emergência: a equipe da empresa vende sem o treinamento até a data. Fica registrado na auditoria. Para desligar o treinamento de uma empresa sem prazo, use <a href="#" onClick={(e) => { e.preventDefault(); nav('/plataforma/recursos'); }}>Minhas Metas e treinamento por empresa</a>.</span>
      <div className="grade g3">
        <Campo rotulo="Empresa"><select className="inp" value={lib.tid} onChange={(e) => setLib({ ...lib, tid: e.target.value })}><option value="">Escolha…</option>{empresas.filter((e: any) => e.tenantId).map((e: any) => <option key={e.tenantId} value={e.tenantId}>{e.nomeFantasia || e.razaoSocial || e.tenantId}</option>)}</select></Campo>
        <Campo rotulo="Dias (até 30)"><input className="inp" type="number" min={1} max={30} value={lib.dias} onChange={(e) => setLib({ ...lib, dias: e.target.value })} /></Campo>
        <Campo rotulo="Motivo"><input className="inp" value={lib.motivo} onChange={(e) => setLib({ ...lib, motivo: e.target.value })} placeholder="Ex.: loja abrindo hoje" /></Campo>
      </div>
      <div><BotaoAcao desabilitado={!lib.tid} acao={async () => { await api('treinamentoLiberarEmpresa', { tid: lib.tid, dias: Number(lib.dias), motivo: lib.motivo }); toast('Vendas liberadas para a empresa'); setLib({ tid: '', dias: '3', motivo: '' }); await carregar(); }}>Liberar vendas</BotaoAcao></div>
      {d.empresasLiberadas.length > 0 && <table className="tab"><thead><tr><th>Empresa</th><th>Até</th><th>Motivo</th><th></th></tr></thead><tbody>
        {d.empresasLiberadas.map((e) => <tr key={e.tid}><td>{e.nome}</td><td>{fmtData(e.ate)}</td><td>{e.motivo}</td><td><BotaoAcao classe="btn sec" acao={async () => { await api('treinamentoLiberarEmpresa', { tid: e.tid, dias: 0 }); toast('Liberação retirada'); await carregar(); }}>Tirar liberação</BotaoAcao></td></tr>)}
      </tbody></table>}
    </div>

    {criado && <Modal titulo="Link de treinamento criado" icone={<GraduationCap />} tom="ok" aoFechar={() => setCriado(null)} rodape={<><button className="btn sec" onClick={() => void copiar(msg(criado), toast)}><Copy size={15} /> Copiar mensagem</button><button className="btn" onClick={() => setCriado(null)}>Fechar</button></>}>
      <Aviso tipo="alerta">Anote ou copie agora: a senha não aparece de novo. Se perder, cancele o link e gere outro.</Aviso>
      <div className="col" style={{ gap: 6 }}>
        <span>Pessoa: <b>{criado.nome}</b> ({criado.cursoNome})</span>
        <span>Link: <b>{criado.link || URL_TREINAMENTO}</b></span>
        <span>Código: <b><code>{criado.codigo}</code></b></span>
        <span>Senha: <b><code>{criado.senha}</code></b></span>
        <span>Vale até: {fmtData(criado.expiraEm)}</span>
      </div>
    </Modal>}


    {enviados && <Modal titulo="Links de treinamento gerados" icone={<GraduationCap />} tom="ok" larga aoFechar={() => setEnviados(null)} rodape={<>{okEnv.length > 1 && <button className="btn sec" onClick={() => void copiar(okEnv.map((e) => msg({ codigo: e.codigo!, senha: e.senha!, nome: e.nome, cursoNome: e.cursoNome, expiraEm: e.expiraEm!, link: e.link })).join('\n\n'), toast)}><Copy size={15} /> Copiar todas</button>}<button className="btn" onClick={() => setEnviados(null)}>Fechar</button></>}>
      <Aviso tipo="alerta">As senhas só aparecem agora. Quem não recebeu o e-mail precisa da mensagem copiada daqui. Se perder, gere de novo: o link anterior da pessoa é cancelado sozinho.</Aviso>
      <div style={{ overflowX: 'auto' }}><table className="tab"><thead><tr><th>Pessoa</th><th>Código e senha</th><th>E-mail</th><th></th></tr></thead><tbody>
        {enviados.map((e) => <tr key={e.id}>
          <td>{e.nome}<div className="mut" style={{ fontSize: 12 }}>{e.cursoNome}</div></td>
          <td>{e.codigo ? <><code>{e.codigo}</code><div><code>{e.senha}</code></div></> : <span style={{ color: '#B91C1C' }}>{e.erro}</span>}</td>
          <td style={{ fontSize: 12 }}>{!e.codigo ? null : e.emailOk ? <span style={{ color: '#15803D' }}>Enviado para {e.email}</span> : <span style={{ color: '#B45309' }}>{e.emailErro || 'Não enviado'}</span>}</td>
          <td>{e.codigo && <button className="btn sec" onClick={() => void copiar(msg({ codigo: e.codigo!, senha: e.senha!, nome: e.nome, cursoNome: e.cursoNome, expiraEm: e.expiraEm!, link: e.link }), toast)}><Copy size={14} /> Copiar mensagem</button>}</td>
        </tr>)}
      </tbody></table></div>
    </Modal>}

    {desligar && <Modal titulo="Desligar o treinamento obrigatório?" tom="alerta" aoFechar={() => setDesligar(false)} rodape={<><button className="btn sec" onClick={() => setDesligar(false)}>Voltar</button><BotaoAcao acao={async () => { await api('treinamentoDefinirObrigatorio', { ativo: false, motivo }); toast('Treinamento obrigatório desligado'); setDesligar(false); await carregar(); }}>Desligar</BotaoAcao></>}>
      <p>Todas as empresas voltam a vender sem precisar do treinamento. Fica registrado na auditoria com o seu nome.</p>
      <Campo rotulo="Motivo"><input className="inp" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: instabilidade no treinamento" /></Campo>
    </Modal>}
  </div>;
}
