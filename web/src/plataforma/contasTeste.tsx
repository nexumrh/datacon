import { useEffect, useMemo, useState } from 'react';
import { Trash2, RefreshCw, ShieldCheck, Building2, UserX, Users } from 'lucide-react';
import { api } from '../fb';
import { Topo, Aviso, BotaoAcao, Kpi, fmtData, fmtCnpj, useToast } from '../ui';

type ContaEmp = { uid: string; nome: string; email: string; papel: string; papelNome: string; matricula: string; status: string; ultimoAcesso: number | null; criadoEm: number | null; minhasMetas: string; semLogin: boolean; protegida: boolean };
type Empresa = { tid: string; codigo: string; nome: string; cnpj: string; situacao: string; demo: boolean; pagante: boolean; assinatura: string; criadoEm: number | null; contas: ContaEmp[] };
type Avulsa = { uid: string; nome: string; email: string; minhasMetasSo: boolean; ultimoAcesso: number | null; criadoEm: number | null };
type Lista = { empresas: Empresa[]; avulsas: Avulsa[]; protegidas: number; total: number };
type Resultado = { lote: string; apagadas: number; cadastrosRemovidos: number; empresas: number; falhas: string[] };

/** Marcação inicial: tudo, menos as contas protegidas e as das empresas com assinatura paga (parecem clientes de verdade). */
export function marcacaoInicial(l: Lista): string[] {
  const s = new Set<string>();
  for (const e of l.empresas) if (!e.pagante) for (const c of e.contas) if (!c.protegida) s.add(c.uid);
  for (const a of l.avulsas) s.add(a.uid);
  return [...s];
}
/** Quantas contas diferentes vão sair (a mesma pessoa pode estar em mais de uma empresa; a do Minhas Metas vai junto). */
export const contarUnicas = (sel: string[]) => new Set(sel.map((u) => (u.startsWith('mm_') ? u.slice(3) : u))).size;

/**
 * Apagar contas de teste: o Admin Master revisa a lista de todos os logins e apaga os marcados depois de digitar a confirmação.
 * A conta dele e as da equipe SOLUTION nunca podem ser marcadas. Os dados das empresas ficam; sai só o login e o cadastro da pessoa.
 */
export function ContasTeste() {
  const toast = useToast();
  const [dados, setDados] = useState<Lista | null>(null), [erro, setErro] = useState(''), [sel, setSel] = useState<string[]>([]);
  const [texto, setTexto] = useState(''), [res, setRes] = useState<Resultado | null>(null);
  const carregar = async () => { setErro(''); setTexto(''); try { const l = await api<Lista>('contasTesteListar'); setDados(l); setSel(marcacaoInicial(l)); } catch (e: any) { setErro(e?.message || 'Não foi possível carregar.'); } };
  useEffect(() => { carregar(); }, []);
  const n = useMemo(() => contarUnicas(sel), [sel]);
  const esperado = `APAGAR ${n}`;
  const pagantes = (dados?.empresas || []).filter((e) => e.pagante);
  const marcar = (uids: string[], sim: boolean) => setSel((s) => (sim ? [...new Set([...s, ...uids])] : s.filter((x) => !uids.includes(x))));
  const apagar = async () => {
    const r = await api<Resultado>('contasTesteApagar', { uids: sel, confirmacao: texto });
    setRes(r); toast(`${r.apagadas} conta(s) apagada(s)`);
    await carregar();
  };
  return <div className="col">
    <Topo titulo="Apagar contas de teste" sub="Aqui aparecem todos os logins do DATACON e do Minhas Metas, empresa por empresa. A sua conta de Admin Master e as da equipe SOLUTION não aparecem para marcar e nunca são apagadas. Sai só o login e o cadastro da pessoa: lojas, vendas, clientes e estoque das empresas ficam como estão. Antes de apagar, o sistema guarda uma cópia de cada conta e registra na auditoria."
      acoes={<button className="btn sec" onClick={carregar}><RefreshCw size={15} />Atualizar</button>} />
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    {res && <Aviso tipo={res.falhas.length ? 'alerta' : 'ok'}>{res.apagadas} conta(s) apagada(s), {res.cadastrosRemovidos} cadastro(s) removido(s) de {res.empresas} empresa(s). Cópia guardada no lote {res.lote}.{res.falhas.length ? ` ${res.falhas.length} login(s) não saíram; atualize e tente de novo.` : ''}</Aviso>}
    {pagantes.length > 0 && <Aviso tipo="alerta"><b>{pagantes.length} empresa(s) com assinatura paga:</b> {pagantes.map((e) => e.nome).join(', ')}. Elas parecem clientes de verdade, então as contas delas começam desmarcadas. Marque só se tiver certeza de que também são teste.</Aviso>}
    {!dados ? <p className="mut">Carregando…</p> : <>
      <div className="grade g3">
        <Kpi rotulo="Logins no total" valor={dados.total} icone={<Users size={18} />} />
        <Kpi rotulo="Protegidos" valor={dados.protegidas} det="Admin Master e SOLUTION" icone={<ShieldCheck size={18} />} tom="ok" />
        <Kpi rotulo="Marcados para apagar" valor={n} icone={<UserX size={18} />} tom={n ? 'alerta' : 'neutro'} />
      </div>
      {dados.empresas.map((e) => {
        const livres = e.contas.filter((c) => !c.protegida).map((c) => c.uid);
        return <div key={e.tid} className="card col">
          <div className="linha entre" style={{ flexWrap: 'wrap', gap: 8 }}>
            <label className="linha" style={{ gap: 8 }}>
              <input type="checkbox" disabled={!livres.length} checked={livres.length > 0 && livres.every((u) => sel.includes(u))} onChange={(x) => marcar(livres, x.target.checked)} />
              <Building2 size={16} /><b>{e.nome}</b><span className="mono peq mut">{e.codigo}</span>
            </label>
            <div className="linha" style={{ gap: 6, flexWrap: 'wrap' }}>
              {e.demo && <span className="selo">Empresa de teste</span>}
              {e.pagante && <span className="selo erro">Assinatura paga, confira</span>}
              {!e.demo && !e.pagante && e.assinatura && <span className="selo">{e.assinatura}</span>}
              {e.cnpj && <span className="peq mut">CNPJ {fmtCnpj(e.cnpj)}</span>}
              <span className="peq mut">{e.contas.length} conta(s)</span>
            </div>
          </div>
          <div className="rolagem"><table className="tab"><thead><tr><th></th><th>Pessoa</th><th>Perfil</th><th>Matrícula</th><th>E-mail</th><th>Último acesso</th></tr></thead>
            <tbody>{e.contas.map((c) => <tr key={c.uid}>
              <td><input type="checkbox" disabled={c.protegida} checked={!c.protegida && sel.includes(c.uid)} onChange={(x) => marcar([c.uid], x.target.checked)} /></td>
              <td><b>{c.nome || '—'}</b>{c.protegida && <div className="peq mut">Conta da plataforma, protegida</div>}{c.semLogin && <div className="peq mut">cadastro sem login</div>}{c.minhasMetas && <div className="peq mut">também entra no Minhas Metas</div>}</td>
              <td>{c.papelNome || '—'}</td><td className="mono">{c.matricula || '—'}</td><td>{c.email || '—'}</td><td>{fmtData(c.ultimoAcesso)}</td>
            </tr>)}</tbody></table></div>
        </div>;
      })}
      {dados.avulsas.length > 0 && <div className="card col">
        <label className="linha" style={{ gap: 8 }}>
          <input type="checkbox" checked={dados.avulsas.every((a) => sel.includes(a.uid))} onChange={(x) => marcar(dados.avulsas.map((a) => a.uid), x.target.checked)} />
          <b>Logins sem empresa</b><span className="peq mut">contas que sobraram de cadastros incompletos ou de testes</span>
        </label>
        <div className="rolagem"><table className="tab"><thead><tr><th></th><th>Nome</th><th>E-mail ou código</th><th>Criada em</th><th>Último acesso</th></tr></thead>
          <tbody>{dados.avulsas.map((a) => <tr key={a.uid}>
            <td><input type="checkbox" checked={sel.includes(a.uid)} onChange={(x) => marcar([a.uid], x.target.checked)} /></td>
            <td>{a.nome || '—'}{a.minhasMetasSo && <div className="peq mut">só Minhas Metas</div>}</td><td className="mono">{a.email || a.uid}</td><td>{fmtData(a.criadoEm)}</td><td>{fmtData(a.ultimoAcesso)}</td>
          </tr>)}</tbody></table></div>
      </div>}
      {!dados.empresas.length && !dados.avulsas.length && <div className="vazio"><ShieldCheck size={28} /><br />Não há contas para apagar. Só as da plataforma, que ficam protegidas.</div>}
      {n > 0 && <div className="card col" style={{ gap: 10 }}>
        <b>Apagar {n} conta(s)</b>
        <div className="peq">Isto não tem volta: as pessoas marcadas perdem o acesso ao DATACON e ao Minhas Metas e precisam ser cadastradas de novo. Para confirmar, digite <b className="mono">{esperado}</b>.</div>
        <div className="linha" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input className="inp mono" style={{ minWidth: 200 }} value={texto} onChange={(x) => setTexto(x.target.value)} placeholder={esperado} />
          <BotaoAcao classe="btn perigo" desabilitado={texto.trim().toUpperCase() !== esperado} acao={apagar}><Trash2 size={15} />Apagar {n} conta(s)</BotaoAcao>
        </div>
      </div>}
    </>}
  </div>;
}
