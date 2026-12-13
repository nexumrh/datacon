/**
 * ADMIN MASTER > Treinamentos (13/12): links com senha para os cursos do SOLUTION, do suporte técnico e do Admin Master,
 * a exigência do treinamento nos portais das empresas e a liberação de emergência (tudo com motivo e auditoria).
 */
import { useCallback, useEffect, useState } from 'react';
import { collection, query, orderBy, limit } from 'firebase/firestore';
import { GraduationCap, Link2, Copy, Ban, ShieldAlert, ShieldCheck, Building2, KeyRound } from 'lucide-react';
import { db, api } from '../fb';
import { useLista } from '../dados';
import { Topo, Aviso, Campo, Modal, BotaoAcao, Carregando, useToast, fmtData } from '../ui';
import { URL_TREINAMENTO } from '../treinamento/Treinamento';

interface Plat {
  obrigatorio: boolean; motivo: string | null; alteradoEm: number | null;
  cursos: { k: string; nome: string; modulos: string[] }[];
  empresasLiberadas: { tid: string; nome: string; ate: number; motivo: string }[];
  links: { codigo: string; nome: string; curso: string; cursoNome: string; criadoEm: number; expiraEm: number; revogado: boolean; ultimoAcesso: number | null; concluidos: number; total: number; concluidoEm: number | null }[];
}

const copiar = async (t: string, toast: (m: string, e?: boolean) => void) => { try { await navigator.clipboard.writeText(t); toast('Copiado'); } catch { toast('Não deu para copiar: selecione e copie à mão.', true); } };

export function Treinamentos() {
  const toast = useToast();
  const [d, setD] = useState<Plat | null>(null), [erro, setErro] = useState('');
  const carregar = useCallback(async () => { try { setD(await api<Plat>('treinamentoPlataforma')); setErro(''); } catch (e: any) { setErro(e.message); } }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  const [novo, setNovo] = useState({ nome: '', curso: 'SOLUTION', dias: '7' });
  const [criado, setCriado] = useState<{ codigo: string; senha: string; expiraEm: number; nome: string; cursoNome: string } | null>(null);
  const [desligar, setDesligar] = useState(false), [motivo, setMotivo] = useState('');
  const [lib, setLib] = useState({ tid: '', dias: '3', motivo: '' });
  const empresas = useLista(query(collection(db, 'plataforma', 'registro', 'empresas'), orderBy('criadoEm', 'desc'), limit(500))).itens || [];

  if (erro) return <div className="col"><Topo titulo="Treinamentos" /><Aviso tipo="erro">{erro}</Aviso></div>;
  if (!d) return <Carregando />;
  const msg = (c: { codigo: string; senha: string; nome: string; cursoNome: string; expiraEm: number }) =>
    `Olá, ${c.nome}! Seu treinamento do DATACON (${c.cursoNome}) está liberado.\nLink: ${URL_TREINAMENTO}\nCódigo: ${c.codigo}\nSenha: ${c.senha}\nVale até ${fmtData(c.expiraEm)}.`;

  return <div className="col" style={{ maxWidth: 1000 }}>
    <Topo titulo="Treinamentos" sub="Cursos com voz, imagens do sistema e prova. Nas empresas o treinamento é obrigatório para vender; SOLUTION, suporte técnico e Admin Master fazem pelo link com senha." />

    <div className="card col">
      <b><Link2 size={16} style={{ verticalAlign: -3 }} /> Liberar treinamento por link com senha</b>
      <div className="grade g3">
        <Campo rotulo="Nome de quem vai fazer"><input className="inp" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} placeholder="Ex.: Maria do SOLUTION" /></Campo>
        <Campo rotulo="Treinamento"><select className="inp" value={novo.curso} onChange={(e) => setNovo({ ...novo, curso: e.target.value })}>{d.cursos.map((c) => <option key={c.k} value={c.k}>{c.nome}</option>)}</select></Campo>
        <Campo rotulo="Vale por (dias)"><input className="inp" type="number" min={1} max={90} value={novo.dias} onChange={(e) => setNovo({ ...novo, dias: e.target.value })} /></Campo>
      </div>
      <span className="mut" style={{ fontSize: 13 }}>Módulos: {d.cursos.find((c) => c.k === novo.curso)?.modulos.join(', ')}</span>
      <div><BotaoAcao acao={async () => {
        const r = await api<{ codigo: string; senha: string; expiraEm: number }>('treinamentoLinkCriar', { nome: novo.nome, curso: novo.curso, dias: Number(novo.dias) });
        setCriado({ ...r, nome: novo.nome.trim(), cursoNome: d.cursos.find((c) => c.k === novo.curso)?.nome || novo.curso });
        setNovo({ ...novo, nome: '' }); await carregar();
      }}><KeyRound size={16} /> Gerar link e senha</BotaoAcao></div>
    </div>

    <div className="card col">
      <b>Links liberados</b>
      {!d.links.length ? <span className="mut">Nenhum link criado ainda.</span> : <div style={{ overflowX: 'auto' }}><table className="tab"><thead><tr><th>Pessoa</th><th>Treinamento</th><th>Código</th><th>Andamento</th><th>Vale até</th><th></th></tr></thead><tbody>
        {d.links.map((l) => {
          const vencido = l.expiraEm < Date.now();
          return <tr key={l.codigo}>
            <td>{l.nome}<div className="mut" style={{ fontSize: 12 }}>{l.ultimoAcesso ? 'Último acesso ' + fmtData(l.ultimoAcesso) : 'Ainda não entrou'}</div></td>
            <td>{l.cursoNome}</td><td><code>{l.codigo}</code></td>
            <td>{l.concluidoEm ? <span style={{ color: '#15803D' }}>Concluído em {fmtData(l.concluidoEm)}</span> : `${l.concluidos} de ${l.total} módulos`}</td>
            <td>{l.revogado ? <span style={{ color: '#B91C1C' }}>Cancelado</span> : vencido ? <span style={{ color: '#B45309' }}>Vencido</span> : fmtData(l.expiraEm)}</td>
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
      <span className="mut" style={{ fontSize: 13 }}>Use em emergência: a equipe da empresa vende sem o treinamento até a data. Fica registrado na auditoria.</span>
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
        <span>Link: <b>{URL_TREINAMENTO}</b></span>
        <span>Código: <b><code>{criado.codigo}</code></b></span>
        <span>Senha: <b><code>{criado.senha}</code></b></span>
        <span>Vale até: {fmtData(criado.expiraEm)}</span>
      </div>
    </Modal>}

    {desligar && <Modal titulo="Desligar o treinamento obrigatório?" tom="alerta" aoFechar={() => setDesligar(false)} rodape={<><button className="btn sec" onClick={() => setDesligar(false)}>Voltar</button><BotaoAcao acao={async () => { await api('treinamentoDefinirObrigatorio', { ativo: false, motivo }); toast('Treinamento obrigatório desligado'); setDesligar(false); await carregar(); }}>Desligar</BotaoAcao></>}>
      <p>Todas as empresas voltam a vender sem precisar do treinamento. Fica registrado na auditoria com o seu nome.</p>
      <Campo rotulo="Motivo"><input className="inp" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: instabilidade no treinamento" /></Campo>
    </Modal>}
  </div>;
}
