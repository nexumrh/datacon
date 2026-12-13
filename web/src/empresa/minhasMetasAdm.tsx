import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Target, Clock, CheckCircle2, XCircle, Send, Search, RefreshCw, ExternalLink, Users, Medal, Trophy } from 'lucide-react';
import { api } from '../fb';
import { Topo, Aviso, BotaoAcao, Kpi, Abas, fmtData, useToast } from '../ui';
import { IntegracaoMinhasMetas, URL_MINHAS_METAS } from './metas';

const PAPEL: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor' };
const SIT: Record<string, [string, string]> = {
  NAO_ENVIADO: ['Não enviado', ''], PENDENTE: ['Aguardando o Admin Master', 'alerta'], APROVADO: ['Liberado', 'ok'],
  RECUSADO: ['Recusado', 'erro'], BLOQUEADO: ['Bloqueado', 'erro'],
};
type Pessoa = { uid: string; nome: string; papel: string; matricula: string; email: string; lojas: string[]; situacao: string; pedidoEm: number | null; pedidoPor: string | null; aprovadoEm: number | null; motivoRecusa: string | null; senhaCriada: boolean; ultimoAcesso: number | null };
type Dados = { equipe: Pessoa[]; auto: boolean; envioLigado: boolean };
const podeEnviar = (p: Pessoa) => !!p.email && (p.situacao === 'NAO_ENVIADO' || p.situacao === 'RECUSADO' || p.situacao === 'PENDENTE');

/**
 * Minhas Metas no painel do administrador da empresa: a equipe com a situação de cada um, o envio do cadastro
 * para o Admin Master aceitar, e as metas, campanhas e bônus (que só o administrador define, no app Minhas Metas).
 */
export function MinhasMetasAdm() {
  const toast = useToast();
  const [aba, setAba] = useState<'equipe' | 'metas'>('equipe');
  const [d, setD] = useState<Dados | null>(null), [erro, setErro] = useState(''), [falhas, setFalhas] = useState<string[]>([]);
  const [filtro, setFiltro] = useState('TODOS'), [busca, setBusca] = useState(''), [sel, setSel] = useState<string[]>([]);
  const carregar = async () => { setErro(''); try { setD(await api<Dados>('mmEquipe')); } catch (e: any) { setErro(e?.message || 'Não foi possível carregar a equipe.'); } };
  useEffect(() => { carregar(); }, []);
  const equipe = d?.equipe || [];
  const n = (s: string) => equipe.filter((p) => p.situacao === s).length;
  const lista = useMemo(() => { const b = busca.trim().toLowerCase(); return equipe.filter((p) => (filtro === 'TODOS' || p.situacao === filtro) && (!b || [p.nome, p.email, p.matricula, ...p.lojas].some((x) => String(x || '').toLowerCase().includes(b)))); }, [d, filtro, busca]);
  useEffect(() => setSel([]), [filtro, busca]);
  const enviar = async (uids: string[]) => {
    const r = await api<{ enviados: number; liberados: number; auto: boolean; falhas: string[] }>('mmPedirAcesso', { uids });
    if (r.enviados) toast(r.auto ? `${r.liberados} pessoa(s) liberada(s): o link de criar a senha foi por e-mail` : `${r.enviados} cadastro(s) enviado(s) ao Admin Master para aprovar`);
    setFalhas(r.falhas); setSel([]); await carregar();
  };
  const selecionaveis = lista.filter(podeEnviar);
  return <div className="col">
    <Topo titulo="Minhas Metas" sub="Selecione, entre os gerentes e vendedores já cadastrados no DATACON, quem entra no Minhas Metas. Não precisa cadastrar de novo: o envio vai para o Admin Master aprovar; na aprovação, a pessoa recebe por e-mail o link para criar a senha e entra com a matrícula ou o CPF."
      acoes={<><a className="btn sec" href={URL_MINHAS_METAS} target="_blank" rel="noopener"><ExternalLink size={15} />Abrir o Minhas Metas</a><button className="btn sec" onClick={carregar}><RefreshCw size={15} />Atualizar</button></>} />
    <Abas valor={aba} aoMudar={setAba} opcoes={[{ k: 'equipe', t: 'Equipe e aprovação', n: (n('NAO_ENVIADO') + n('RECUSADO')) || undefined }, { k: 'metas', t: 'Metas, campanhas e bônus' }]} />
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    {aba === 'equipe' && <>
      {d && !d.envioLigado && <Aviso tipo="alerta">As vendas da empresa ainda não vão para o Minhas Metas. Na aba <b>Metas, campanhas e bônus</b>, marque a autorização de envio para os números aparecerem lá.</Aviso>}
      {d?.auto && <Aviso tipo="info">O Admin Master ligou a aprovação automática: quem você enviar é liberado na hora.</Aviso>}
      {falhas.length > 0 && <Aviso tipo="alerta"><b>Não foi possível enviar:</b><br />{falhas.map((f, i) => <span key={i}>{f}<br /></span>)}</Aviso>}
      <div className="grade g4">
        <Kpi rotulo="Não enviados" valor={n('NAO_ENVIADO')} icone={<Users size={18} />} tom={n('NAO_ENVIADO') ? 'alerta' : 'neutro'} />
        <Kpi rotulo="Aguardando o Admin Master" valor={n('PENDENTE')} icone={<Clock size={18} />} />
        <Kpi rotulo="Liberados" valor={n('APROVADO')} det={`${equipe.filter((p) => p.situacao === 'APROVADO' && !p.senhaCriada).length} ainda sem criar a senha`} icone={<CheckCircle2 size={18} />} tom="ok" />
        <Kpi rotulo="Recusados" valor={n('RECUSADO')} icone={<XCircle size={18} />} tom={n('RECUSADO') ? 'erro' : 'neutro'} />
      </div>
      <div className="card col">
        <div className="linha entre" style={{ flexWrap: 'wrap', gap: 10 }}>
          <select className="inp" value={filtro} onChange={(e) => setFiltro(e.target.value)} style={{ maxWidth: 260 }}>
            <option value="TODOS">Todos ({equipe.length})</option>
            {Object.entries(SIT).map(([k, [t]]) => <option key={k} value={k}>{t} ({n(k)})</option>)}
          </select>
          <label className="linha" style={{ gap: 6 }}><Search size={15} /><input className="inp" style={{ minWidth: 220 }} placeholder="Nome, e-mail, matrícula ou loja" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
        </div>
        {sel.length > 0 && <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="peq"><b>{sel.length}</b> selecionado(s)</span>
          <BotaoAcao acao={() => enviar(sel)}><Send size={15} />{d?.auto ? 'Enviar e liberar' : 'Enviar para o Admin Master aprovar'}</BotaoAcao>
        </div>}
        <div className="rolagem">{!d ? <p className="mut">Carregando…</p> : !lista.length ? <div className="vazio"><Target size={28} /><br />{equipe.length ? 'Ninguém com esse filtro.' : <>Nenhum gerente ou vendedor ativo. Cadastre a equipe em <Link to="/app/usuarios">Gerentes e vendedores</Link>.</>}</div>
          : <table className="tab"><thead><tr>
            <th><input type="checkbox" disabled={!selecionaveis.length} checked={selecionaveis.length > 0 && selecionaveis.every((p) => sel.includes(p.uid))} onChange={(e) => setSel(e.target.checked ? selecionaveis.map((p) => p.uid) : [])} /></th>
            <th>Pessoa</th><th>Perfil</th><th>Matrícula</th><th>Loja</th><th>E-mail</th><th>Situação</th><th></th></tr></thead>
            <tbody>{lista.map((p) => <tr key={p.uid}>
              <td><input type="checkbox" disabled={!podeEnviar(p)} checked={sel.includes(p.uid)} onChange={(e) => setSel(e.target.checked ? [...sel, p.uid] : sel.filter((x) => x !== p.uid))} /></td>
              <td><b>{p.nome || '—'}</b></td>
              <td>{PAPEL[p.papel] || p.papel}</td>
              <td className="mono">{p.matricula || <span className="mut">sai no envio</span>}</td>
              <td>{p.lojas.join(', ') || <span className="mut">{p.papel === 'ADMIN' ? 'todas' : 'sem loja'}</span>}</td>
              <td>{p.email || <span className="peq" style={{ color: '#B91C1C' }}>sem e-mail: <Link to="/app/usuarios">cadastre</Link></span>}</td>
              <td><span className={'selo ' + (SIT[p.situacao]?.[1] || '')}>{SIT[p.situacao]?.[0] || p.situacao}</span>
                {p.situacao === 'PENDENTE' && p.pedidoEm && <div className="peq mut">enviado em {fmtData(p.pedidoEm)}{p.pedidoPor ? ` por ${p.pedidoPor}` : ''}</div>}
                {p.situacao === 'APROVADO' && <div className="peq mut">{p.senhaCriada ? `último acesso ${fmtData(p.ultimoAcesso)}` : 'ainda não criou a senha'}</div>}
                {p.situacao === 'RECUSADO' && p.motivoRecusa && <div className="peq" style={{ color: '#B91C1C' }}>Motivo: {p.motivoRecusa}</div>}
                {p.situacao === 'BLOQUEADO' && <div className="peq mut">fale com o suporte DATACON</div>}</td>
              <td style={{ textAlign: 'right' }}>
                {podeEnviar(p) && <BotaoAcao classe="btn sm" acao={() => enviar([p.uid])}><Send size={14} />{p.situacao === 'PENDENTE' ? 'Enviar de novo' : p.situacao === 'RECUSADO' ? 'Corrigir e reenviar' : 'Enviar'}</BotaoAcao>}
              </td></tr>)}</tbody></table>}</div>
        <span className="peq mut">O e-mail do cadastro é para onde vai o link de criar a senha. Para corrigir um e-mail, edite a pessoa em Gerentes e vendedores e envie de novo.</span>
      </div>
    </>}
    {aba === 'metas' && <>
      <div className="grade g2" style={{ alignItems: 'start' }}>
        <div className="card col">
          <b className="linha" style={{ gap: 8 }}><Target size={18} />Metas e bônus</b>
          <span>Só você, administrador, define as metas de cada loja, as categorias (aparelhos, seguros, capas, películas e acessórios, em R$ ou unidades) e o bônus de cada faixa. Gerentes e vendedores só acompanham. A meta do gerente é a soma das metas dos vendedores da loja dele.</span>
          <span className="peq mut">Contam só as vendas do DATACON, quando o caixa dá a baixa de recebido. Devolução e cancelamento descontam.</span>
          <div><a className="btn" href={URL_MINHAS_METAS} target="_blank" rel="noopener"><ExternalLink size={15} />Definir metas no Minhas Metas</a></div>
        </div>
        <div className="card col">
          <b className="linha" style={{ gap: 8 }}><Medal size={18} />Campanhas</b>
          <span>As campanhas de cada loja (período, produto, meta mínima e prêmios) também são criadas por você no Minhas Metas, na aba Campanhas.</span>
          <b className="linha" style={{ gap: 8, marginTop: 6 }}><Trophy size={18} />Para entrar</b>
          <span>Você entra no Minhas Metas com a sua matrícula ou o seu CPF, depois que o seu acesso aparecer como Liberado na aba Equipe e aprovação.</span>
        </div>
      </div>
      <IntegracaoMinhasMetas />
    </>}
  </div>;
}
