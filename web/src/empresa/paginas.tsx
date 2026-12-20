import { RAMOS, ramoDe } from '@nucleo/ramos';
import { IntegracaoMinhasMetas } from './metas';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CampanhasDaLoja } from './metas';
import { Bell, ScrollText, Users, AlertTriangle, UserPlus, Store, MapPin, Phone, User } from 'lucide-react';
import { collection, doc, query, orderBy, limit, where, onSnapshot, updateDoc } from 'firebase/firestore';
import { db, api } from '../fb';
import { useSessao } from '../sessao';
import { useLista, useDoc } from '../dados';
import { Atalhos } from './movel';
import { Topo, Aviso, Modal, Campo, BotaoAcao, SeloStatus, fmtData, fmtCpf, fmtTel, fmtCnpj, mascaraCpf, mascaraTel, mascaraCnpj, useToast, codigoEmpresa, Kpi, Abas, Vazio } from '../ui';
import { TabelaAuditoria } from '../plataforma/paginas';
import { NOME_PAPEL, PAPEIS_EMPRESA, MODULOS, ACOES, PADRAO, NUNCA, NINGUEM, PapelEmpresa, Chave, podeCadastrarPapel } from '@nucleo/perms';
import { UFS, cpfValido } from '@nucleo/valida';
import { MaquininhaIntegrada } from './maquininha';
import { buscarCep, mascaraCep } from '../cep';
import { FinanciamentoNexumCell } from './creditoNexum';

const Carregando = () => <p className="mut">Carregando…</p>;
const T = (tid: string, c: string) => collection(db, 'tenants', tid, c);

/** Notificações da pessoa e, para administradores, as da administração (duas consultas: as regras conferem cada uma). */
export function useNotificacoes(max = 100) {
  const s = useSessao(), adm = s.membro?.papel === 'ADMIN', todas = s.escopo === 'todas', lojas = s.membro?.lojas || [];
  const a = useLista(query(T(s.tid!, 'notificacoes'), where('para', '==', s.user!.uid), orderBy('em', 'desc'), limit(max)), [s.tid]).itens;
  const b = useLista(adm ? query(T(s.tid!, 'notificacoes'), where('para', '==', 'ADMIN'), orderBy('em', 'desc'), limit(max)) : null, [s.tid, adm]).itens;
  const c = useLista(todas ? query(T(s.tid!, 'notificacoes'), where('para', '==', 'LOJA'), orderBy('em', 'desc'), limit(max)) : null, [s.tid, todas]).itens;
  // equipe de loja: uma consulta por loja autorizada (as regras conferem cada loja)
  const [porLoja, setPorLoja] = useState<Record<string, any[]>>({});
  useEffect(() => {
    if (todas || !s.tid) return;
    const subs = lojas.slice(0, 10).map((l) => onSnapshot(query(T(s.tid!, 'notificacoes'), where('para', '==', 'LOJA'), where('lojaId', '==', l), orderBy('em', 'desc'), limit(max)), (q) => setPorLoja((x) => ({ ...x, [l]: q.docs.map((d) => ({ id: d.id, ...d.data() })) })), () => {}));
    return () => subs.forEach((u) => u());
  }, [s.tid, todas, lojas.join(',')]);
  const lojaItens = todas ? c : Object.values(porLoja).flat();
  const pref = useDoc(doc(db, 'tenants', s.tid!, 'preferencias', s.user!.uid), [s.tid]) as any, mudos: string[] = pref?.mudos || [];
  return a && b && lojaItens ? [...a, ...b, ...lojaItens].filter((n: any) => !mudos.includes(n.tipo)).sort((x: any, y: any) => y.em - x.em).slice(0, max) : null;
}

/** Lojas visíveis: a empresa toda (administrador/financeiro) ou só as autorizadas do usuário. */
export function useLojas() {
  const s = useSessao(); const [l, setL] = useState<any[] | null>(null);
  const ids = (s.membro?.lojas || []).join(',');
  useEffect(() => {
    if (!s.tid) return;
    if (s.escopo === 'todas') return onSnapshot(query(T(s.tid, 'lojas'), orderBy('codigo')), (q) => setL(q.docs.map((d) => ({ id: d.id, ...d.data() }))), () => setL([]));
    const lojas = s.membro?.lojas || [], mapa: Record<string, any> = {};
    if (!lojas.length) { setL([]); return; }
    const subs = lojas.map((id) => onSnapshot(doc(db, 'tenants', s.tid!, 'lojas', id), (d) => { if (d.exists()) mapa[id] = { id, ...d.data() }; setL(Object.values(mapa).sort((a, b) => a.codigo.localeCompare(b.codigo))); }, () => {}));
    return () => subs.forEach((u) => u());
  }, [s.tid, s.escopo, ids]);
  // a loja escolhida na entrada (credencial) vem primeiro: vira a loja padrão dos formulários
  let pref = ''; try { pref = s.tid ? localStorage.getItem(`datacon.loja.${s.tid}`) || '' : ''; } catch { /* sem armazenamento */ }
  return l && pref ? [...l.filter((x) => x.id === pref), ...l.filter((x) => x.id !== pref)] : l;
}

export function Inicio() {
  const s = useSessao(), lojas = useLojas();
  const pend = useLista(s.pode('usuarios.aprovar') ? query(T(s.tid!, 'convites'), where('status', '==', 'PENDENTE_ADMIN'), limit(50)) : null, [s.tid]).itens;
  return <div className="col">
    <Topo titulo={`Olá, ${s.membro!.nome.split(' ')[0]}`} sub={`${NOME_PAPEL[s.membro!.papel]} · ${s.empresa!.nome}`} />
    <Atalhos />
    <CampanhasDaLoja />
    <div className="kpis">
      {s.pode('lojas.ver') && <Kpi rotulo={s.escopo === 'todas' ? 'Lojas da empresa' : 'Suas lojas'} valor={lojas?.length ?? '…'} icone={<Store />} />}
      {pend && <Kpi rotulo="Cadastros aguardando aprovação" valor={pend.length} icone={<UserPlus />} tom={pend.length ? 'alerta' : 'neutro'} />}
    </div>
    {['ADMIN', 'GERENTE'].includes(s.membro!.papel) && <GestorNoCelular />}
    {s.membro!.papel === 'ADMIN' && lojas && !lojas.length && <Aviso>Próximo passo: cadastre as lojas da empresa em <b>Lojas</b>. Depois cadastre os gerentes em <b>Gerentes e vendedores</b>.</Aviso>}
  </div>;
}

export function Lojas() {
  const s = useSessao(), lojas = useLojas(), toast = useToast();
  const [f, setF] = useState<any>(null); const [sit, setSit] = useState<any>(null); const [motivo, setMotivo] = useState('');
  const vazio = { nome: '', cnpj: '', logradouro: '', numero: '', bairro: '', cidade: '', uf: 'PR', cep: '', telefone: '', responsavel: '' };
  const [cepMsg, setCepMsg] = useState('');
  const editar = (l: any) => setF({ id: l.id, nome: l.nome, cnpj: l.cnpj ? mascaraCnpj(l.cnpj) : '', ...l.endereco, cep: mascaraCep(l.endereco?.cep || ''), telefone: mascaraTel(l.telefone || ''), responsavel: l.responsavel });
  // CEP completo: busca rua, bairro, cidade e UF sozinho (dá para corrigir à mão)
  async function mudarCep(v: string) {
    const cep = mascaraCep(v); setF((x: any) => ({ ...x, cep })); setCepMsg('');
    if (cep.replace(/\D/g, '').length !== 8) return;
    setCepMsg('Buscando o endereço…');
    const r = await buscarCep(cep);
    if (!r) { setCepMsg('Não achamos este CEP. Preencha o endereço à mão.'); return; }
    setF((x: any) => ({ ...x, logradouro: r.logradouro || x.logradouro, bairro: r.bairro || x.bairro, cidade: r.cidade || x.cidade, uf: r.uf || x.uf })); setCepMsg('Endereço preenchido pelo CEP. Confira e coloque o número.');
  }
  // nome igual ao de uma loja que já existe: completa a loja existente em vez de criar outra igual
  const igual = f && !f.id && (lojas || []).find((l) => l.nome.trim().toLowerCase() === String(f.nome || '').trim().toLowerCase());
  return <div className="col">
    <Topo titulo="Lojas" sub="Lojas e filiais da empresa. Cada loja tem os próprios registros operacionais." acoes={s.pode('lojas.cadastrar') && <button className="btn" onClick={() => { setCepMsg(''); setF(vazio); }}>Nova loja</button>} />
    {lojas && <div className="kpis"><Kpi rotulo="Lojas" valor={lojas.length} icone={<Store />} /><Kpi rotulo="Ativas" valor={lojas.filter((l) => l.situacao === 'ATIVA').length} icone={<Store />} tom="ok" /><Kpi rotulo="Desativadas" valor={lojas.filter((l) => l.situacao !== 'ATIVA').length} icone={<Store />} tom="neutro" /></div>}
    {!lojas ? <Carregando /> : !lojas.length ? <div className="card"><Vazio icone={<Store />} titulo="Nenhuma loja">Cadastre a primeira loja em “Nova loja”.</Vazio></div> :
      <div className="grade g3">
        {lojas.map((l) => <div key={l.id} className="card col loja-card" style={{ gap: 10, opacity: l.situacao === 'ATIVA' ? 1 : .7 }}>
          <div className="linha entre" style={{ alignItems: 'flex-start' }}><div className="linha" style={{ gap: 10 }}><span className="kpi-ic"><Store size={18} /></span><div className="col" style={{ gap: 0 }}><b>{l.nome}</b><span className="peq mut mono">{l.codigo}{l.cnpj ? ` · ${fmtCnpj(l.cnpj)}` : ''}</span></div></div><SeloStatus s={l.situacao} /></div>
          <div className="peq linha" style={{ gap: 6, alignItems: 'flex-start' }}><MapPin size={14} style={{ flexShrink: 0, marginTop: 2 }} /><span>{l.endereco?.logradouro}, {l.endereco?.numero} · {l.endereco?.bairro} · {l.endereco?.cidade}/{l.endereco?.uf}</span></div>
          <div className="peq linha" style={{ gap: 14 }}><span className="linha" style={{ gap: 6 }}><User size={14} />{l.responsavel || 'Sem responsável'}</span>{l.telefone && <span className="linha" style={{ gap: 6 }}><Phone size={14} />{fmtTel(l.telefone)}</span>}</div>
          <div>{s.pode('lojas.alterar') && <div className="linha fim"><button className="btn sec sm" onClick={() => { setCepMsg(''); editar(l); }}>Alterar</button>
            <button className={'btn sm ' + (l.situacao === 'ATIVA' ? 'perigo' : 'sec')} onClick={() => { setSit(l); setMotivo(''); }}>{l.situacao === 'ATIVA' ? 'Desativar' : 'Reativar'}</button></div>}</div></div>)}
      </div>}
    {f && <Modal larga titulo={f.id ? 'Alterar loja' : 'Nova loja'} aoFechar={() => setF(null)} rodape={<BotaoAcao desabilitado={!!igual} acao={async () => { await api('salvarLoja', f); toast('Loja salva'); setF(null); }}>Salvar</BotaoAcao>}>
      {!f.id && !!lojas?.length && <Campo rotulo="Completar uma loja que já existe" dica="As lojas que o administrador já criou aparecem aqui: escolha e preencha o endereço, sem criar outra igual.">
        <select className="inp" value="" onChange={(e) => { const l = (lojas || []).find((x) => x.id === e.target.value); if (l) { setCepMsg(''); editar(l); } }}>
          <option value="">Escolha a loja (ou cadastre uma nova abaixo)</option>
          {(lojas || []).map((l) => <option key={l.id} value={l.id}>{l.nome} · {l.codigo}</option>)}
        </select></Campo>}
      {igual && <Aviso tipo="alerta">Já existe a loja <b>{igual.nome}</b> ({igual.codigo}). <button type="button" className="btn sec sm" onClick={() => editar(igual)}>Abrir para completar</button></Aviso>}
      <div className="grade g3">
        <Campo rotulo="Nome da loja"><input className="inp" list="lojas-existentes" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
          <datalist id="lojas-existentes">{(lojas || []).map((l) => <option key={l.id} value={l.nome} />)}</datalist></Campo>
        <Campo rotulo="CEP" dica={cepMsg || 'Digite o CEP: rua, bairro e cidade vêm sozinhos.'}><input className="inp" inputMode="numeric" value={f.cep} onChange={(e) => mudarCep(e.target.value)} /></Campo>
        <Campo rotulo="CNPJ da loja" dica="Usado na nota fiscal (NFC-e). Matriz: o CNPJ da empresa. Filial: o CNPJ da filial."><input className="inp" value={f.cnpj} onChange={(e) => setF({ ...f, cnpj: mascaraCnpj(e.target.value) })} /></Campo>
        <Campo rotulo="Telefone"><input className="inp" value={f.telefone} onChange={(e) => setF({ ...f, telefone: mascaraTel(e.target.value) })} /></Campo>
        <Campo rotulo="Rua"><input className="inp" value={f.logradouro} onChange={(e) => setF({ ...f, logradouro: e.target.value })} /></Campo>
        <Campo rotulo="Número"><input className="inp" value={f.numero} onChange={(e) => setF({ ...f, numero: e.target.value })} /></Campo>
        <Campo rotulo="Bairro"><input className="inp" value={f.bairro} onChange={(e) => setF({ ...f, bairro: e.target.value })} /></Campo>
        <Campo rotulo="Cidade"><input className="inp" value={f.cidade} onChange={(e) => setF({ ...f, cidade: e.target.value })} /></Campo>
        <Campo rotulo="UF"><select className="inp" value={f.uf} onChange={(e) => setF({ ...f, uf: e.target.value })}>{UFS.map((u) => <option key={u}>{u}</option>)}</select></Campo>
        <Campo rotulo="Responsável"><input className="inp" value={f.responsavel} onChange={(e) => setF({ ...f, responsavel: e.target.value })} /></Campo>
      </div>
    </Modal>}
    {sit && <Modal titulo={(sit.situacao === 'ATIVA' ? 'Desativar ' : 'Reativar ') + sit.nome} aoFechar={() => setSit(null)} rodape={<BotaoAcao classe={sit.situacao === 'ATIVA' ? 'btn perigo' : 'btn'} desabilitado={motivo.length < 3} acao={async () => { await api('alterarSituacaoLoja', { id: sit.id, situacao: sit.situacao === 'ATIVA' ? 'INATIVA' : 'ATIVA', motivo }); toast('Situação alterada'); setSit(null); }}>Confirmar</BotaoAcao>}>
      <Campo rotulo="Motivo"><textarea className="inp" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo>
    </Modal>}
  </div>;
}

function NovoUsuario({ aoFechar, lojas }: { aoFechar: () => void; lojas: any[] }) {
  const s = useSessao(), toast = useToast();
  const papeis = PAPEIS_EMPRESA.filter((p) => podeCadastrarPapel(s.membro!.papel, p, s.empresa?.permissoes));
  const [f, setF] = useState({ nome: '', cpf: '', email: '', telefone: '', papel: papeis.includes('GERENTE') ? 'GERENTE' : papeis[0], lojas: [] as string[] });
  const [res, setRes] = useState<any>(null);
  const precisaLoja = !['ADMIN', 'FINANCEIRO', 'SUPORTE_INT'].includes(f.papel);
  const completo = f.nome.trim().split(/\s+/).length >= 2 && cpfValido(f.cpf) && /^\S+@\S+\.\S+$/.test(f.email) && f.telefone.replace(/\D/g, '').length >= 10 && (!precisaLoja || f.lojas.length > 0);
  return <Modal larga titulo="Cadastrar usuário" sub="Todos os campos são obrigatórios. A matrícula e o acesso vão por e-mail." icone={<UserPlus />} aoFechar={aoFechar} rodape={!res && <BotaoAcao desabilitado={!completo} acao={async () => { setRes(await api('cadastrarUsuario', f)); toast('Usuário cadastrado'); }}>Cadastrar</BotaoAcao>}>
    {!res ? <div className="col">
      <div className="grade g2">
        <Campo rotulo="Nome completo"><input className="inp" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Campo>
        <Campo rotulo="CPF" dica={f.papel === 'ADMIN' ? undefined : 'É com o CPF e a senha que a pessoa vai entrar.'}><input className="inp" inputMode="numeric" value={f.cpf} onChange={(e) => setF({ ...f, cpf: mascaraCpf(e.target.value) })} /></Campo>
        <Campo rotulo="Perfil"><select className="inp" value={f.papel} onChange={(e) => setF({ ...f, papel: e.target.value as PapelEmpresa })}>{papeis.map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}</select></Campo>
        <Campo rotulo="Telefone (WhatsApp)"><input className="inp" value={f.telefone} onChange={(e) => setF({ ...f, telefone: mascaraTel(e.target.value) })} /></Campo>
        <Campo rotulo={f.papel === 'ADMIN' ? 'E-mail (login do administrador)' : 'E-mail'} dica="Recebe a matrícula e o link para criar a senha."><input className="inp" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Campo>
      </div>
      {precisaLoja && <div><div className="peq" style={{ fontWeight: 600, marginBottom: 6 }}>Lojas autorizadas</div><div className="grade g2">{lojas.filter((l) => l.situacao === 'ATIVA').map((l) => <label key={l.id} className="linha"><input type="checkbox" checked={f.lojas.includes(l.id)} onChange={(e) => setF({ ...f, lojas: e.target.checked ? [...f.lojas, l.id] : f.lojas.filter((x) => x !== l.id) })} />{l.codigo} · {l.nome}</label>)}</div></div>}
    </div> : <div className="col">
      {res.status === 'PENDENTE_ADMIN' && <Aviso>Cadastro enviado para a aprovação do administrador da empresa. Quando for aprovado, o link de ativação fica disponível aqui em Gerentes e vendedores.</Aviso>}
      {res.status === 'PENDENTE_PLATAFORMA' && <Aviso>Cadastro aguardando a liberação da plataforma DATACON.</Aviso>}
      {res.link && <><AvisoEmail r={res} email={f.email} /><Aviso tipo="ok">Link para a pessoa (vale por 72 horas). Ela confirma o CPF e cria a senha.</Aviso><textarea className="inp mono" readOnly value={res.link} />
        <div className="linha"><button className="btn sec" onClick={() => navigator.clipboard.writeText(res.link).then(() => toast('Link copiado'))}>Copiar link</button>
          {f.telefone && <a className="btn sec" target="_blank" rel="noreferrer" href={`https://wa.me/55${f.telefone.replace(/\D/g, '')}?text=${encodeURIComponent(`Olá, ${f.nome.split(' ')[0]}! Este é o seu link de acesso ao DATACON da ${s.empresa!.nome}: ${res.link}`)}`}>Enviar pelo WhatsApp</a>}</div></>}
    </div>}
  </Modal>;
}

/** Resultado do envio automático do acesso por e-mail (Brevo), devolvido pelo servidor. */
function AvisoEmail({ r, email }: { r: any; email?: string | null }) {
  if (!r || (r.emailEnviado === undefined && r.emailErro === undefined)) return null;
  if (r.emailEnviado) return <Aviso tipo="ok">E-mail enviado{email ? <> para <b>{email}</b></> : ''} pelo Brevo, com o link para criar a senha. Peça para a pessoa olhar também o spam.</Aviso>;
  return <Aviso tipo="alerta">O e-mail não foi enviado{r.emailErro ? `: ${r.emailErro}` : ''}. Envie o link abaixo pelo WhatsApp.</Aviso>;
}

export function Usuarios() {
  const s = useSessao(), lojas = useLojas() || [], toast = useToast(), todas = s.escopo === 'todas';
  const [aba, setAba] = useState<'ativos' | 'cadastros'>('ativos');
  const membrosAdm = useLista(todas && s.pode('usuarios.ver') ? query(T(s.tid!, 'membros'), orderBy('nome')) : null, [s.tid, todas]).itens;
  const [membrosGer, setMembrosGer] = useState<any[] | null>(null);
  useEffect(() => { if (!todas && s.pode('usuarios.ver')) api<{ itens: any[] }>('listarEquipeLoja').then((r) => setMembrosGer(r.itens)).catch((e) => { toast(e.message, true); setMembrosGer([]); }); }, [todas]);
  const membros = todas ? membrosAdm : membrosGer;
  const convites = useLista(s.membro!.papel === 'ADMIN' ? query(T(s.tid!, 'convites'), orderBy('criadoEm', 'desc'), limit(200)) : query(T(s.tid!, 'convites'), where('criadoPor', '==', s.user!.uid), orderBy('criadoEm', 'desc'), limit(200)), [s.tid]).itens;
  const nomeLoja = useMemo(() => Object.fromEntries(lojas.map((l) => [l.id, l.nome])), [lojas]);
  const [novo, setNovo] = useState(false); const [link, setLink] = useState<{ nome: string; link: string; tel?: string; r?: any; email?: string } | null>(null);
  const [alt, setAlt] = useState<any>(null); const [bloq, setBloq] = useState<any>(null); const [motivo, setMotivo] = useState(''); const [aprov, setAprov] = useState<any>(null);
  const abertos = (convites || []).filter((c: any) => c.status !== 'ATIVADO');
  return <div className="col">
    <Topo titulo="Gerentes e vendedores" sub={todas ? 'Usuários da empresa, perfis, lojas e acessos.' : 'Equipe das suas lojas.'} acoes={s.pode('usuarios.cadastrar') && <button className="btn" onClick={() => setNovo(true)}>Cadastrar usuário</button>} />
    <div className="abas" style={{ maxWidth: 420 }}><button className={aba === 'ativos' ? 'on' : ''} onClick={() => setAba('ativos')}>Usuários</button><button className={aba === 'cadastros' ? 'on' : ''} onClick={() => setAba('cadastros')}>Cadastros em andamento ({abertos.length})</button></div>
    {aba === 'ativos' && <div className="card rolagem">{!membros ? <Carregando /> : !membros.length ? <div className="vazio">Nenhum usuário.</div> :
      <table className="tab"><thead><tr><th>Nome</th><th>Perfil</th><th>Lojas</th><th>Situação</th><th></th></tr></thead><tbody>
        {membros.map((m: any) => <tr key={m.id}><td><b>{m.nome}</b>{(m.cpf || m.matricula) && <div className="peq mut">{m.cpf ? fmtCpf(m.cpf) : ''}{m.cpf && m.matricula ? ' · ' : ''}{m.matricula ? <>matrícula <span className="mono">{m.matricula}</span></> : ''}</div>}</td><td>{NOME_PAPEL[m.papel as PapelEmpresa]}</td><td className="peq">{m.lojas?.length ? m.lojas.map((l: string) => nomeLoja[l] || l).join(', ') : 'Todas'}</td><td><SeloStatus s={m.status} /></td>
          <td>{m.id !== s.user!.uid && <div className="linha fim">
            {s.pode('usuarios.alterar') && <button className="btn sec sm" onClick={() => setAlt({ uid: m.id, nome: m.nome, papel: m.papel, lojas: m.lojas || [] })}>Perfil e lojas</button>}
            {m.status === 'ATIVO' && s.pode('usuarios.cadastrar') && m.papel !== 'ADMIN' && <BotaoAcao classe="btn sec sm" acao={async () => { const r = await api('linkNovaSenha', { uid: m.id }); setLink({ nome: m.nome, link: r.link, tel: m.telefone }); }}>Link de nova senha</BotaoAcao>}
            {s.pode('usuarios.aprovar') && <button className={'btn sm ' + (m.status === 'ATIVO' ? 'perigo' : 'sec')} onClick={() => { setBloq(m); setMotivo(''); }}>{m.status === 'ATIVO' ? 'Bloquear' : 'Desbloquear'}</button>}
          </div>}</td></tr>)}
      </tbody></table>}</div>}
    {aba === 'cadastros' && <div className="card rolagem">{!convites ? <Carregando /> : !abertos.length ? <div className="vazio">Nenhum cadastro em andamento.</div> :
      <table className="tab"><thead><tr><th>Nome</th><th>Perfil</th><th>Cadastrado por</th><th>Situação</th><th></th></tr></thead><tbody>
        {abertos.map((c: any) => <tr key={c.id}><td><b>{c.nome}</b><div className="peq mut">{fmtCpf(c.cpf)}</div></td><td>{NOME_PAPEL[c.papel as PapelEmpresa]}</td><td>{c.criadoPorNome}<div className="peq mut">{fmtData(c.criadoEm)}</div></td>
          <td><SeloStatus s={c.status} />{c.status === 'AGUARDANDO_ATIVACAO' && c.ativacaoExpira < Date.now() && <div className="peq" style={{ color: 'var(--erro)' }}>Link vencido</div>}{c.motivo && <div className="peq mut">{c.motivo}</div>}</td>
          <td><div className="linha fim">
            {c.status === 'PENDENTE_ADMIN' && s.pode('usuarios.aprovar') && <button className="btn sm" onClick={() => { setAprov(c); setMotivo(''); }}>Analisar</button>}
            {c.status === 'AGUARDANDO_ATIVACAO' && <BotaoAcao classe="btn sec sm" acao={async () => { const r = await api('novoLinkAtivacao', { conviteId: c.id }); setLink({ nome: c.nome, link: r.link, tel: c.telefone, r, email: c.email }); }}>{c.linkPendente || c.ativacaoExpira < Date.now() ? 'Gerar link' : 'Novo link'}</BotaoAcao>}
          </div></td></tr>)}
      </tbody></table>}</div>}
    {novo && <NovoUsuario lojas={lojas} aoFechar={() => setNovo(false)} />}
    {link && <Modal titulo={`Link para ${link.nome.split(' ')[0]}`} aoFechar={() => setLink(null)}><div className="col"><AvisoEmail r={link.r} email={link.email} /><Aviso tipo="ok">Entregue este link somente à própria pessoa.</Aviso><textarea className="inp mono" readOnly value={link.link} />
      <div className="linha"><button className="btn sec" onClick={() => navigator.clipboard.writeText(link.link).then(() => toast('Link copiado'))}>Copiar</button>{link.tel && <a className="btn sec" target="_blank" rel="noreferrer" href={`https://wa.me/55${String(link.tel).replace(/\D/g, '')}?text=${encodeURIComponent(`Seu link do DATACON: ${link.link}`)}`}>Enviar pelo WhatsApp</a>}</div></div></Modal>}
    {aprov && <Modal titulo={`Cadastro de ${aprov.nome}`} aoFechar={() => setAprov(null)} rodape={<>
      <BotaoAcao classe="btn perigo" desabilitado={motivo.length < 3} acao={async () => { await api('aprovarConvite', { conviteId: aprov.id, aprovar: false, motivo }); toast('Reprovado'); setAprov(null); }}>Reprovar</BotaoAcao>
      <BotaoAcao acao={async () => { const r = await api('aprovarConvite', { conviteId: aprov.id, aprovar: true }); setAprov(null); if (r.link) setLink({ nome: aprov.nome, link: r.link, tel: aprov.telefone, r, email: aprov.email }); else toast('Aprovado. Aguardando a liberação da plataforma.'); }}>Aprovar</BotaoAcao></>}>
      <div className="grade g2"><div><span className="peq mut">Perfil</span><div>{NOME_PAPEL[aprov.papel as PapelEmpresa]}</div></div><div><span className="peq mut">CPF</span><div>{fmtCpf(aprov.cpf)}</div></div><div><span className="peq mut">Lojas</span><div>{aprov.lojas.map((l: string) => nomeLoja[l] || l).join(', ')}</div></div><div><span className="peq mut">Cadastrado por</span><div>{aprov.criadoPorNome}</div></div></div>
      <div style={{ marginTop: 12 }}><Campo rotulo="Motivo (obrigatório para reprovar)"><textarea className="inp" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo></div>
    </Modal>}
    {alt && <Modal titulo={`Perfil e lojas de ${alt.nome}`} aoFechar={() => setAlt(null)} rodape={<BotaoAcao acao={async () => { await api('alterarUsuario', alt); toast('Alterado'); setAlt(null); }}>Salvar</BotaoAcao>}>
      <div className="col"><Campo rotulo="Perfil"><select className="inp" value={alt.papel} onChange={(e) => setAlt({ ...alt, papel: e.target.value })}>{PAPEIS_EMPRESA.filter((p) => podeCadastrarPapel(s.membro!.papel, p, s.empresa?.permissoes)).map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}</select></Campo>
        {!['ADMIN', 'FINANCEIRO', 'SUPORTE_INT'].includes(alt.papel) && <div className="grade g2">{lojas.map((l) => <label key={l.id} className="linha"><input type="checkbox" checked={alt.lojas.includes(l.id)} onChange={(e) => setAlt({ ...alt, lojas: e.target.checked ? [...alt.lojas, l.id] : alt.lojas.filter((x: string) => x !== l.id) })} />{l.codigo} · {l.nome}</label>)}</div>}</div>
    </Modal>}
    {bloq && <Modal titulo={(bloq.status === 'ATIVO' ? 'Bloquear ' : 'Desbloquear ') + bloq.nome} aoFechar={() => setBloq(null)} rodape={<BotaoAcao classe={bloq.status === 'ATIVO' ? 'btn perigo' : 'btn'} desabilitado={motivo.length < 3} acao={async () => { await api('bloquearUsuario', { uid: bloq.id, bloquear: bloq.status === 'ATIVO', motivo }); toast('Feito'); setBloq(null); }}>Confirmar</BotaoAcao>}>
      {bloq.status === 'ATIVO' && <Aviso tipo="alerta">O acesso é cortado na hora, em todos os aparelhos.</Aviso>}
      <div style={{ marginTop: 12 }}><Campo rotulo="Motivo"><textarea className="inp" value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo></div>
    </Modal>}
  </div>;
}

export function Auditoria() {
  const s = useSessao(), toast = useToast(), podeTudo = s.pode('auditoria.ver');
  const [dias, setDias] = useState(7), [de, setDe] = useState(''), [ate, setAte] = useState(''), [quem, setQuem] = useState<'empresa' | 'minhas'>(podeTudo ? 'empresa' : 'minhas');
  const ini = dias > 0 ? Date.now() - dias * 864e5 : de ? new Date(de + 'T00:00:00').getTime() : 0, fim = dias === 0 && ate ? new Date(ate + 'T23:59:59').getTime() : 0;
  const q = useMemo(() => (podeTudo ? query(T(s.tid!, 'auditoria'), ...(ini ? [where('em', '>=', ini)] : []), ...(fim ? [where('em', '<=', fim)] : []), orderBy('em', 'desc'), limit(1000)) : null), [s.tid, ini, fim, podeTudo]);
  const { itens } = useLista(q, [q]);
  const [minhas, setMinhas] = useState<any[] | null>(null);
  useEffect(() => { if (quem === 'minhas' && !podeTudo) api('minhasAtividades').then((r: any) => setMinhas(r.itens)).catch((e) => { toast(e.message, true); setMinhas([]); }); }, [quem]);
  const lista = quem === 'minhas' ? (podeTudo ? (itens || []).filter((r: any) => r.uid === s.user?.uid) : (minhas || []).filter((r: any) => (!ini || r.em >= ini) && (!fim || r.em <= fim))) : itens;
  const [v, setV] = useState<any>(null);
  return <div className="col">
    <Topo titulo={podeTudo ? 'Auditoria e atividades' : 'Minhas atividades'} sub="Quem fez, quando, o quê e o motivo. Os registros não podem ser alterados nem apagados." acoes={podeTudo && <BotaoAcao classe="btn sec" acao={async () => setV(await api('verificarAuditoria'))}>Verificar integridade</BotaoAcao>} />
    {v && <Aviso tipo={v.ok ? 'ok' : 'erro'}>{v.ok ? `Íntegra: ${v.total} registros conferidos, nenhuma alteração ou exclusão.` : `ALTERAÇÃO DETECTADA no registro ${v.quebraEm}: ${v.motivo}.`}</Aviso>}
    <div className="linha entre">
      <div className="linha">{podeTudo && <Abas valor={quem} aoMudar={setQuem} opcoes={[{ k: 'empresa', t: 'Da empresa' }, { k: 'minhas', t: 'Minhas atividades' }]} />}
        <Abas valor={String(dias) as any} aoMudar={(k: string) => setDias(Number(k))} opcoes={[{ k: '1', t: 'Hoje' }, { k: '7', t: '7 dias' }, { k: '30', t: '30 dias' }, { k: '90', t: '90 dias' }, { k: '0', t: 'Período' }] as any} /></div>
      {dias === 0 && <div className="linha"><input className="inp" type="date" style={{ width: 160 }} value={de} onChange={(e) => setDe(e.target.value)} /><span className="mut">até</span><input className="inp" type="date" style={{ width: 160 }} value={ate} onChange={(e) => setAte(e.target.value)} /></div>}</div>
    <div className="kpis"><Kpi rotulo="Registros no período" valor={lista ? lista.length : '…'} icone={<ScrollText />} tom="neutro" /><Kpi rotulo="Pessoas" valor={lista ? new Set(lista.map((r: any) => r.uid)).size : '…'} icone={<Users />} tom="neutro" />
      <Kpi rotulo="Ações sensíveis" valor={lista ? lista.filter((r: any) => /cancel|exclu|bloque|desconto|estorno|ajuste/i.test(r.operacao || '')).length : '…'} det="cancelamentos, descontos, ajustes" icone={<AlertTriangle />} tom="alerta" /></div>
    <TabelaAuditoria itens={lista} />
  </div>;
}

const MODS_SUPORTE: Record<string, string> = { lojas: 'Lojas', usuarios: 'Usuários (nome, perfil, lojas e situação)', auditoria: 'Auditoria (últimos 100 registros)' };
export function AcessoSuporte() {
  const s = useSessao(), toast = useToast();
  const { itens } = useLista(query(T(s.tid!, 'acessosDelegados'), orderBy('inicio', 'desc'), limit(100)), [s.tid]);
  const [f, setF] = useState<any>(null);
  return <div className="col">
    <Topo titulo="Acesso do suporte DATACON" sub="A plataforma não vê os dados da sua empresa. Se precisar de ajuda que dependa deles, autorize aqui: só os módulos escolhidos, só pelo prazo definido. Cada consulta fica na sua auditoria." acoes={<button className="btn" onClick={() => setF({ emailSuporte: '', modulos: [], horas: 4, motivo: '', chamado: '' })}>Autorizar acesso</button>} />
    <div className="card rolagem">{!itens ? <Carregando /> : !itens.length ? <div className="vazio">Nenhuma autorização.</div> :
      <table className="tab"><thead><tr><th>Suporte</th><th>Módulos</th><th>Motivo</th><th>Vence</th><th>Situação</th><th></th></tr></thead><tbody>
        {itens.map((g: any) => { const ativo = g.status === 'ATIVO' && g.expiraEm > Date.now(); return <tr key={g.id}><td>{g.suporteNome}<div className="peq mut">{g.suporteEmail}</div></td><td className="peq">{g.modulos.map((m: string) => MODS_SUPORTE[m] || m).join(', ')}</td><td className="peq">{g.motivo}</td><td>{fmtData(g.expiraEm)}</td>
          <td><SeloStatus s={ativo ? 'ATIVO' : g.status === 'ATIVO' ? 'EXPIRADO' : g.status} /></td><td>{ativo && <BotaoAcao classe="btn perigo sm" acao={() => api('revogarAcessoSuporte', { id: g.id })}>Revogar agora</BotaoAcao>}</td></tr>; })}
      </tbody></table>}</div>
    {f && <Modal titulo="Autorizar acesso temporário" aoFechar={() => setF(null)} rodape={<BotaoAcao desabilitado={!f.modulos.length || f.motivo.length < 5} acao={async () => { await api('concederAcessoSuporte', f); toast('Acesso autorizado'); setF(null); }}>Autorizar</BotaoAcao>}>
      <div className="col">
        <Campo rotulo="E-mail do atendente do suporte DATACON"><input className="inp" type="email" value={f.emailSuporte} onChange={(e) => setF({ ...f, emailSuporte: e.target.value })} /></Campo>
        <div><div className="peq" style={{ fontWeight: 600, marginBottom: 6 }}>O que pode ser consultado (somente leitura)</div>{Object.entries(MODS_SUPORTE).map(([k, t]) => <label key={k} className="linha"><input type="checkbox" checked={f.modulos.includes(k)} onChange={(e) => setF({ ...f, modulos: e.target.checked ? [...f.modulos, k] : f.modulos.filter((x: string) => x !== k) })} />{t}</label>)}</div>
        <div className="grade g2"><Campo rotulo="Prazo (horas)" dica="De 1 a 72. Depois disso o acesso termina sozinho."><input className="inp" type="number" min={1} max={72} value={f.horas} onChange={(e) => setF({ ...f, horas: Number(e.target.value) })} /></Campo><Campo rotulo="Nº do chamado (opcional)"><input className="inp" value={f.chamado} onChange={(e) => setF({ ...f, chamado: e.target.value })} /></Campo></div>
        <Campo rotulo="Motivo"><textarea className="inp" value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></Campo>
      </div>
    </Modal>}
  </div>;
}

export function Configuracoes() {
  const s = useSessao(), toast = useToast(), podeAlterar = s.pode('configuracoes.alterar');
  const [c, setC] = useState<any>(() => ({ vendedorExigeAprovacaoAdmin: true, descontoMaxVendedorPct: 0, descontoMaxGerentePct: 0, parcelasMax: 12, validadeOrcamentoDias: 7, reservaMinutos: 60, ...(s.empresa?.config || {}) }));
  const [perm, setPerm] = useState<Record<string, Record<string, boolean>>>(() => JSON.parse(JSON.stringify(s.empresa?.permissoes || {})));
  const papeis = PAPEIS_EMPRESA.filter((p) => p !== 'ADMIN');
  const efetivo = (p: PapelEmpresa, k: Chave) => perm[p]?.[k] ?? (PADRAO[p]?.includes(k) ?? false);
  const travado = (p: PapelEmpresa, k: Chave) => Boolean(NUNCA[p]?.includes(k) || NINGUEM.includes(k));
  const marcar = (p: PapelEmpresa, k: Chave, v: boolean) => { const n = { ...perm, [p]: { ...(perm[p] || {}) } }; if (v === (PADRAO[p]?.includes(k) ?? false)) delete n[p][k]; else n[p][k] = v; setPerm(n); };
  const [sec, setSec] = useState<'empresa' | 'vendas' | 'integracoes' | 'financeiro' | 'permissoes'>('empresa');
  return <div className="col">
    <Topo titulo="Configurações da empresa" sub="Dados da empresa, regras de venda, integrações, financeiro e permissões de cada perfil." acoes={podeAlterar && <BotaoAcao acao={async () => { await api('salvarConfiguracoes', { ...c, permissoes: perm }); toast('Configurações salvas'); }}>Salvar</BotaoAcao>} />
    <Abas valor={sec} aoMudar={setSec} opcoes={[{ k: 'empresa', t: 'Empresa e ramo' }, { k: 'vendas', t: 'Vendas e cadastro' }, { k: 'integracoes', t: 'Integrações' }, ...(s.pode('financeiro.aprovar') || s.membro?.papel === 'ADMIN' ? [{ k: 'financeiro' as const, t: 'Financeiro e fiscal' }] : []), { k: 'permissoes', t: 'Permissões' }]} />
    {sec === 'empresa' && <>
    <div className="card linha entre" style={{ flexWrap: 'wrap' }}>
      <div className="col" style={{ gap: 2 }}><span className="peq mut">Empresa</span><b style={{ fontSize: 18 }}>{s.empresa?.nome}</b></div>
      <div className="col" style={{ gap: 2, textAlign: 'right' }}><span className="peq mut">Código da empresa</span><b className="mono" style={{ fontSize: 26, letterSpacing: 2 }}>{codigoEmpresa(s.tid, s.empresa?.codigo)}</b>{(s.empresa as any)?.idEmpresa && <span className="peq mut">ID da empresa <b className="mono" style={{ color: 'var(--texto)' }}>{(s.empresa as any).idEmpresa}</b></span>}<span className="peq mut">Informe este código ao SOLUTION.</span></div>
    </div>
    <div className="card col">
      <h2>Ramo do negócio</h2>
      <p className="mut peq" style={{ margin: 0 }}>O ramo define as telas do menu, os nomes, o cadastro de produtos e as regras de venda. Trocar o ramo não apaga nada do que já foi cadastrado.</p>
      <div className="grade g3" role="radiogroup" aria-label="Ramo do negócio">
        {(Object.keys(RAMOS) as (keyof typeof RAMOS)[]).map((k) => <button type="button" key={k} disabled={!podeAlterar} role="radio" aria-checked={ramoDe(c.ramo) === k} className={'btn ' + (ramoDe(c.ramo) === k ? '' : 'sec')} style={{ justifyContent: 'flex-start' }} onClick={() => setC({ ...c, ramo: k })}>{RAMOS[k].nome}</button>)}
      </div>
      <div className="grade g3">
        {RAMOS[ramoDe(c.ramo)].restaurante && <><Campo rotulo="Taxa de serviço nas mesas (%)" dica="De 0 a 20. O cliente pode recusar no fechamento."><input className="inp" type="number" disabled={!podeAlterar} value={c.taxaServicoPct ?? 10} onChange={(e) => setC({ ...c, taxaServicoPct: e.target.value })} /></Campo>
          <Campo rotulo="Taxa de entrega (R$)"><input className="inp" type="number" step="0.01" disabled={!podeAlterar} value={c.taxaEntrega ?? 0} onChange={(e) => setC({ ...c, taxaEntrega: e.target.value })} /></Campo></>}
        {RAMOS[ramoDe(c.ramo)].lotes && <Campo rotulo="Alerta de validade (dias antes)"><input className="inp" type="number" disabled={!podeAlterar} value={c.alertaValidadeDias ?? 60} onChange={(e) => setC({ ...c, alertaValidadeDias: e.target.value })} /></Campo>}
      </div>
    </div>
    {s.membro?.papel === 'ADMIN' && <div className="card col" style={{ borderColor: '#FECACA' }}>
      <h2 className="linha" style={{ gap: 8, color: '#B91C1C' }}><AlertTriangle size={18} /> Cancelar contrato</h2>
      <p className="mut peq" style={{ margin: 0 }}>O cancelamento do contrato do DATACON é feito no NEXUM PAY: lá aparece se há multa das mensalidades que faltam da fidelidade e você confirma. O termo de encerramento e o boleto, quando houver, chegam no e-mail da empresa. Depois do cancelamento ninguém da empresa consegue entrar, então baixe antes o que precisar.</p>
      <div><a className="btn sec" style={{ color: '#B91C1C', borderColor: '#FECACA' }} href="https://pay.nexumdp.com.br/#cancelar" target="_blank" rel="noopener noreferrer">Cancelar contrato no NEXUM PAY</a></div>
    </div>}
    </>}
    {sec === 'integracoes' && <>{RAMOS[ramoDe(c.ramo)].imei && !s.empresa?.mmDesligado && <IntegracaoMinhasMetas />}
    {RAMOS[ramoDe(c.ramo)].imei && <FinanciamentoNexumCell />}
    <MaquininhaIntegrada /></>}
    {sec === 'vendas' && <div className="card col">
      <h2>Fluxo de cadastro</h2>
      <label className="linha"><input type="checkbox" disabled={!podeAlterar} checked={c.vendedorExigeAprovacaoAdmin} onChange={(e) => setC({ ...c, vendedorExigeAprovacaoAdmin: e.target.checked })} /> Vendedores cadastrados por gerentes precisam da aprovação do administrador</label>
      <h2 style={{ marginTop: 8 }}>Regras de venda</h2>
      <div className="grade g4">
        <Campo rotulo="Desconto máx. do vendedor (%)"><input className="inp" type="number" disabled={!podeAlterar} value={c.descontoMaxVendedorPct} onChange={(e) => setC({ ...c, descontoMaxVendedorPct: e.target.value })} /></Campo>
        <Campo rotulo="Desconto máx. do gerente (%)"><input className="inp" type="number" disabled={!podeAlterar} value={c.descontoMaxGerentePct} onChange={(e) => setC({ ...c, descontoMaxGerentePct: e.target.value })} /></Campo>
        <Campo rotulo="Parcelamento máximo"><select className="inp" disabled={!podeAlterar} value={c.parcelasMax} onChange={(e) => setC({ ...c, parcelasMax: Number(e.target.value) })}><option value={10}>10x</option><option value={12}>12x</option></select></Campo>
        <Campo rotulo="Validade do orçamento (dias)"><input className="inp" type="number" disabled={!podeAlterar} value={c.validadeOrcamentoDias} onChange={(e) => setC({ ...c, validadeOrcamentoDias: e.target.value })} /></Campo>
        <Campo rotulo={RAMOS[ramoDe(c.ramo)].imei ? 'Garantia dos aparelhos (dias)' : 'Garantia dos produtos (dias)'} dica="Mínimo legal de 90 dias (CDC)"><input className="inp" type="number" disabled={!podeAlterar} value={c.garantiaDias ?? 90} onChange={(e) => setC({ ...c, garantiaDias: e.target.value })} /></Campo>
        <Campo rotulo="Reserva de produto (minutos)"><input className="inp" type="number" disabled={!podeAlterar} value={c.reservaMinutos} onChange={(e) => setC({ ...c, reservaMinutos: e.target.value })} /></Campo>
      </div>
      <h2 style={{ marginTop: 8 }}>Cashback da loja</h2>
      <p className="mut peq" style={{ margin: 0 }}>O cliente cadastrado ganha uma parte do que paga e usa o saldo como forma de pagamento no caixa. Conta só o que entrou em dinheiro, PIX, cartão ou financeira (crédito de troca e o próprio cashback não geram cashback). Sem compra no prazo, o saldo vence. Desligar não apaga o saldo de quem já tem: ele continua podendo usar até vencer.</p>
      <label className="linha"><input type="checkbox" disabled={!podeAlterar} checked={c.fidelidadeAtivo === true} onChange={(e) => setC({ ...c, fidelidadeAtivo: e.target.checked })} /> Dar cashback nas vendas pagas</label>
      {c.fidelidadeAtivo === true && <div className="grade g4">
        <Campo rotulo="Cashback (% do valor pago)" dica="De 0 a 10%"><input className="inp" type="number" step="0.5" min={0} max={10} disabled={!podeAlterar} value={c.fidelidadePct ?? 2} onChange={(e) => setC({ ...c, fidelidadePct: e.target.value })} /></Campo>
        <Campo rotulo="Saldo vence sem compra em (dias)" dica="De 30 a 730 dias"><input className="inp" type="number" min={30} max={730} disabled={!podeAlterar} value={c.fidelidadeValidadeDias ?? 180} onChange={(e) => setC({ ...c, fidelidadeValidadeDias: e.target.value })} /></Campo>
      </div>}
    </div>}
    {sec === 'financeiro' && <>{s.pode('financeiro.aprovar') && <TaxasCartao />}
    {s.membro?.papel === 'ADMIN' && <ConfigFiscal />}</>}
    {sec === 'permissoes' && <div className="card col">
      <h2>Matriz de permissões</h2>
      <p className="mut peq" style={{ margin: 0 }}>Marque o que cada perfil pode fazer. As caixas cinzas são travas fixas do DATACON (por exemplo: vendedor nunca cancela ordem nem exclui protocolo; ninguém altera a auditoria). A matriz vale no servidor e no banco de dados, não só na tela.</p>
      <div className="rolagem"><table className="tab matriz"><thead><tr><th>Módulo / ação</th>{papeis.map((p) => <th key={p}>{NOME_PAPEL[p]}</th>)}</tr></thead><tbody>
        {Object.entries(MODULOS).flatMap(([m, nome]) => ACOES.map((a, i) => { const k = `${m}.${a}` as Chave; return <tr key={k}><td>{i === 0 ? <b>{nome}</b> : null}<span className="peq mut" style={{ marginLeft: i === 0 ? 8 : 0 }}>{a}</span></td>
          {papeis.map((p) => <td key={p}><input type="checkbox" disabled={!podeAlterar || travado(p, k)} checked={!travado(p, k) && efetivo(p, k)} onChange={(e) => marcar(p, k, e.target.checked)} /></td>)}</tr>; }))}
      </tbody></table></div>
    </div>}
  </div>;
}

export function Notificacoes() {
  const s = useSessao();
  const itens = useNotificacoes(100);
  return <div className="col">
    <Topo titulo="Notificações" />
    <div className="card">{!itens ? <Carregando /> : !itens.length ? <div className="vazio">Nenhuma notificação.</div> : itens.map((n: any) => <div key={n.id} className="linha entre" style={{ padding: '10px 0', borderBottom: '1px solid var(--linha2)' }}>
      <div><div style={{ fontWeight: n.lida ? 400 : 600 }}>{n.texto}</div><div className="peq mut">{fmtData(n.em)}</div></div>
      {!n.lida && <button className="btn sec sm" onClick={() => updateDoc(doc(db, 'tenants', s.tid!, 'notificacoes', n.id), { lida: true })}>Marcar como lida</button>}</div>)}</div>
  </div>;
}

function TaxasCartao() {
  const s = useSessao(), toast = useToast(), t = s.empresa?.config?.taxas || {};
  const [f, setF] = useState<any>({ debito: t.debito ?? '', creditoVista: t.creditoVista ?? '', financiamento: t.financiamento ?? '', prazoDebitoDias: t.prazoDebitoDias ?? 1, prazoCreditoDias: t.prazoCreditoDias ?? 30, prazoFinanciamentoDias: t.prazoFinanciamentoDias ?? 30, creditoParcelado: { ...(t.creditoParcelado || {}) } });
  return <div className="card col"><div className="linha entre"><h2>Taxas de cartão e prazos de recebimento</h2><BotaoAcao acao={async () => { await api('salvarTaxas', f); toast('Taxas salvas'); }}>Salvar taxas</BotaoAcao></div>
    <p className="peq mut" style={{ margin: 0 }}>Usadas para gerar as contas a receber de cada venda no cartão ou financiamento. A conciliação com o arquivo da adquirente mostra a taxa real.</p>
    <div className="grade g4">{[['debito', 'Débito (%)'], ['creditoVista', 'Crédito à vista (%)'], ['financiamento', 'Financiamento (%)'], ['prazoDebitoDias', 'Prazo débito (dias)'], ['prazoCreditoDias', 'Prazo crédito por parcela (dias)'], ['prazoFinanciamentoDias', 'Prazo financiamento (dias)']].map(([k, r]) => <Campo key={k} rotulo={r}><input className="inp" type="number" step="0.01" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Campo>)}</div>
    <div className="grade g4">{Array.from({ length: 11 }, (_, i) => i + 2).map((n) => <Campo key={n} rotulo={`Crédito ${n}x (%)`}><input className="inp" type="number" step="0.01" value={f.creditoParcelado[n] ?? ''} onChange={(e) => setF({ ...f, creditoParcelado: { ...f.creditoParcelado, [n]: e.target.value } })} /></Campo>)}</div>
  </div>;
}

function ConfigFiscal() {
  const s = useSessao(), toast = useToast(), fx = s.empresa?.config?.fiscal || {}, cfg = fx.cfg || {};
  const [f, setF] = useState<any>({ habilitado: Boolean(fx.habilitado), ambiente: fx.ambiente || 'homologacao', token: '', regime: cfg.regime || 'SIMPLES', cfopPadrao: cfg.cfopPadrao || '5102', csosnPadrao: cfg.csosnPadrao || '102', cstIcmsPadrao: cfg.cstIcmsPadrao || '00', aliquotaIcms: cfg.aliquotaIcms || '', origem: cfg.origem || '0', ncm: { APARELHO: '85171300', CAPA: '', PELICULA: '', OUTRO: '', ...(cfg.ncm || {}) } });
  return <div className="card col"><div className="linha entre"><h2>Nota fiscal (NFC-e)</h2><BotaoAcao acao={async () => { await api('salvarConfigFiscal', f); toast('Configuração fiscal salva'); setF({ ...f, token: '' }); }}>Salvar</BotaoAcao></div>
    <Aviso>A emissão usa o provedor fiscal Focus NFe. A empresa contrata a própria conta, cadastra lá o certificado digital A1, o CSC e a inscrição estadual de cada loja, e informa aqui o token. O CNPJ de cada loja fica no menu Lojas (Alterar); com uma loja só, a nota usa o CNPJ da empresa. Confirme NCM, CFOP e situação tributária com o seu contador.</Aviso>
    <div className="grade g4">
      <label className="linha"><input type="checkbox" checked={f.habilitado} onChange={(e) => setF({ ...f, habilitado: e.target.checked })} /> Emitir NFC-e</label>
      <Campo rotulo="Ambiente"><select className="inp" value={f.ambiente} onChange={(e) => setF({ ...f, ambiente: e.target.value })}><option value="homologacao">Homologação (testes, sem valor fiscal)</option><option value="producao">Produção</option></select></Campo>
      <Campo rotulo={fx.habilitado ? 'Novo token (vazio = manter)' : 'Token do provedor'}><input className="inp mono" type="password" value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} /></Campo>
      <Campo rotulo="Regime"><select className="inp" value={f.regime} onChange={(e) => setF({ ...f, regime: e.target.value })}><option value="SIMPLES">Simples Nacional</option><option value="NORMAL">Regime normal</option></select></Campo>
      <Campo rotulo="CFOP padrão"><input className="inp" value={f.cfopPadrao} onChange={(e) => setF({ ...f, cfopPadrao: e.target.value })} /></Campo>
      {f.regime === 'SIMPLES' ? <Campo rotulo="CSOSN"><input className="inp" value={f.csosnPadrao} onChange={(e) => setF({ ...f, csosnPadrao: e.target.value })} /></Campo> : <><Campo rotulo="CST ICMS"><input className="inp" value={f.cstIcmsPadrao} onChange={(e) => setF({ ...f, cstIcmsPadrao: e.target.value })} /></Campo><Campo rotulo="Alíquota ICMS (%)"><input className="inp" type="number" value={f.aliquotaIcms} onChange={(e) => setF({ ...f, aliquotaIcms: e.target.value })} /></Campo></>}
      <Campo rotulo="Origem da mercadoria"><input className="inp" value={f.origem} onChange={(e) => setF({ ...f, origem: e.target.value })} /></Campo>
      {[['APARELHO', 'NCM aparelhos'], ['CAPA', 'NCM capas'], ['PELICULA', 'NCM películas'], ['OUTRO', 'NCM outros acessórios']].map(([k, r]) => <Campo key={k} rotulo={r}><input className="inp mono" value={f.ncm[k]} onChange={(e) => setF({ ...f, ncm: { ...f.ncm, [k]: e.target.value } })} /></Campo>)}
    </div></div>;
}

/** Sininho de notificações: abre a lista e marca como lidas na hora (o menu Notificações saiu). */
export function SinoNotificacoes() {
  const s = useSessao(), itens = useNotificacoes(40), [aberto, setAberto] = useState(false), nav = useNavigate();
  const novas = (itens || []).filter((n: any) => !n.lida);
  const abrir = () => {
    const ab = !aberto; setAberto(ab);
    if (ab) for (const n of novas) updateDoc(doc(db, 'tenants', s.tid!, 'notificacoes', n.id), { lida: true }).catch(() => null);
  };
  useEffect(() => { if (!aberto) return; const f = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.sino')) setAberto(false); }; addEventListener('mousedown', f); return () => removeEventListener('mousedown', f); }, [aberto]);
  return <div className="sino"><button className="sino-bt" aria-label={`Notificações${novas.length ? `: ${novas.length} nova(s)` : ''}`} onClick={abrir}><Bell size={18} />{novas.length > 0 && <i>{novas.length > 9 ? '9+' : novas.length}</i>}</button>
    {aberto && <div className="sino-lista"><div className="sino-cab"><b>Notificações</b><span className="peq mut">{novas.length ? `${novas.length} nova(s)` : 'tudo lido'}</span></div>
      {!itens ? <p className="mut peq" style={{ padding: 14 }}>Carregando…</p> : !itens.length ? <div className="vazio2"><Bell /><b>Nenhuma notificação</b></div> :
        <div className="sino-itens">{itens.slice(0, 30).map((n: any) => <button key={n.id} className={'sino-it' + (novas.some((x: any) => x.id === n.id) ? ' nova' : '')} onClick={() => { setAberto(false); if (n.tipo === 'APROVACAO_USUARIO') nav('/app/usuarios'); else if (n.tipo === 'COZINHA') nav('/app/cozinha'); }}>
          <span>{n.texto}</span><small>{fmtData(n.em)}</small></button>)}</div>}</div>}</div>;
}

/** Cartão do Início: instalar o DATACON Gestor (app do celular do administrador e do gerente). */
function GestorNoCelular() {
  const url = `${location.origin}${import.meta.env.BASE_URL}gestor`, [qr, setQr] = useState(''), [fechado, setFechado] = useState(() => { try { return localStorage.getItem('dc.gestorCard') === '1'; } catch { return false; } });
  useEffect(() => { if (!fechado) import('qrcode').then((Q) => Q.default.toDataURL(url, { margin: 1, width: 220 })).then(setQr).catch(() => null); }, [fechado]);
  if (fechado) return null;
  return <div className="card linha" style={{ gap: 18, alignItems: 'center', flexWrap: 'wrap', borderLeft: '4px solid #1D4ED8' }}>
    {qr && <img src={qr} alt="QR Code do DATACON Gestor" width={120} height={120} style={{ borderRadius: 10, border: '1px solid var(--linha)' }} />}
    <div className="col" style={{ gap: 6, flex: 1, minWidth: 240 }}><b style={{ fontSize: 16 }}>DATACON Gestor no seu celular</b>
      <span className="peq mut">Vendas do dia, abrir e fechar o caixa da loja e chat com o SOLUTION, sem abrir o sistema todo. Aponte a câmera para o QR Code e, no navegador do celular, toque em <b>Adicionar à tela inicial</b> (ou Instalar app).</span>
      <div className="linha" style={{ gap: 8 }}><a className="btn sm" href={url} target="_blank" rel="noopener">Abrir o Gestor</a><button className="btn sec sm" onClick={() => { navigator.clipboard?.writeText(url); }}>Copiar o link</button><button className="btn sec sm" onClick={() => { setFechado(true); try { localStorage.setItem('dc.gestorCard', '1'); } catch { /* sem armazenamento */ } }}>Esconder</button></div></div></div>;
}
