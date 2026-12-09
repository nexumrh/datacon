/**
 * Controle de acesso das empresas (Admin Master e SOLUTION): bloquear ou liberar a empresa, as vendas, cada loja e
 * cada pessoa, com motivo padronizado e código (BLQ-…) que aparece na tela de quem foi bloqueado.
 */
import { useEffect, useState } from 'react';
import { ShieldAlert, ShieldCheck, Store, Users, ShoppingCart, Building2, Search, Lock, Unlock, Inbox, Mail, Phone, CheckCircle2 } from 'lucide-react';
import { api } from '../fb';
import { Modal, Campo, BotaoAcao, Aviso, Kpi, Abas, Vazio, fmtCnpj, fmtTel, fmtData, brl, useToast, iniciais } from '../ui';

export const MOTIVOS: Record<string, { nome: string; n: number; texto: string }> = {
  FALTA_PAGAMENTO: { nome: 'Inadimplência', n: 101, texto: 'Mensalidade em aberto' },
  FRAUDE: { nome: 'Suspeita de fraude', n: 102, texto: 'Bloqueio preventivo' },
  DESLIGADO: { nome: 'Desligado da empresa', n: 103, texto: 'Vínculo encerrado' },
  USO_INDEVIDO: { nome: 'Uso indevido', n: 104, texto: 'Fora das regras do contrato' },
  PEDIDO_EMPRESA: { nome: 'Pedido da empresa', n: 105, texto: 'A empresa pediu' },
  SEGURANCA: { nome: 'Segurança', n: 106, texto: 'Proteção da conta' },
  OUTRO: { nome: 'Outro motivo', n: 109, texto: 'Descreva abaixo' },
};
const ALVO: Record<string, string> = { EMPRESA: 'E', LOJA: 'L', USUARIO: 'U', VENDAS: 'V' };
const EFEITO: Record<string, string> = {
  EMPRESA: 'Ninguém da empresa usa o sistema. O administrador vê a tela de bloqueio com o código e pode pedir o desbloqueio.',
  VENDAS: 'A empresa continua entrando, mas não lança vendas nem orçamentos novos.',
  LOJA: 'Gerentes, vendedores e caixa desta loja ficam bloqueados. Só o administrador continua entrando e pode chamar o suporte.',
  USUARIO: 'A pessoa sai na hora de todos os aparelhos e vê a tela de bloqueio com o código.',
};
export interface AlvoBloqueio { acao: 'EMPRESA' | 'VENDAS' | 'LOJA' | 'USUARIO'; ativar: boolean; tid: string; lojaId?: string; uid?: string; nome: string; papel?: string }

/** Bloquear ou liberar, com motivo e código. */
export function ModalBloqueio({ a, chamado, aoFechar, aoFeito }: { a: AlvoBloqueio; chamado?: string; aoFechar: () => void; aoFeito: () => void }) {
  const toast = useToast(), [cat, setCat] = useState(a.acao === 'USUARIO' ? 'DESLIGADO' : 'FALTA_PAGAMENTO'), [m, setM] = useState('');
  const objeto = a.acao === 'EMPRESA' ? 'a empresa' : a.acao === 'VENDAS' ? 'as vendas de' : a.acao === 'LOJA' ? 'a loja' : '';
  const titulo = `${a.ativar ? 'Liberar' : 'Bloquear'} ${objeto} ${a.nome}`.replace(/\s+/g, ' ');
  return <Modal titulo={titulo} sub={a.ativar ? 'A liberação vale na hora' : 'O bloqueio vale na hora e fica na auditoria'} icone={a.ativar ? <Unlock /> : <Lock />} tom={a.ativar ? 'ok' : 'erro'} aoFechar={aoFechar}
    rodape={<><button className="btn sec" onClick={aoFechar}>Cancelar</button>
      <BotaoAcao classe={a.ativar ? 'btn' : 'btn perigo'} desabilitado={!a.ativar && cat === 'OUTRO' && m.trim().length < 3} acao={async () => { const r: any = await api('acaoSuporte', { acao: a.acao, ativar: a.ativar, tid: a.tid, lojaId: a.lojaId, uid: a.uid, categoria: cat, motivo: m, chamado }); toast(r.resumo || 'Feito'); aoFeito(); }}>{a.ativar ? 'Confirmar liberação' : 'Confirmar bloqueio'}</BotaoAcao></>}>
    <div className="col">
      <Aviso tipo={a.ativar ? 'info' : 'alerta'}>{a.ativar ? 'O acesso volta ao normal. O administrador da empresa é avisado.' : EFEITO[a.acao]}</Aviso>
      {!a.ativar && <><div className="secao"><h2>Motivo</h2><span className="peq mut">Código que a pessoa vai ver: <b className="mono">BLQ-{ALVO[a.acao]}{MOTIVOS[cat].n}</b></span></div>
        <div className="motivos">{Object.entries(MOTIVOS).filter(([k]) => a.acao === 'USUARIO' || k !== 'DESLIGADO').map(([k, v]) => <button key={k} type="button" className={cat === k ? 'on' : ''} onClick={() => setCat(k)}><b>{v.nome}</b><span>{v.texto} · BLQ-{ALVO[a.acao]}{v.n}</span></button>)}</div></>}
      <Campo rotulo={a.ativar ? 'Observação (opcional)' : 'Detalhes internos (não aparecem para a pessoa)'}><textarea className="inp" rows={3} value={m} onChange={(e) => setM(e.target.value)} placeholder={a.ativar ? 'Ex.: pagamento confirmado' : 'Ex.: mensalidade de novembro em aberto'} /></Campo>
    </div>
  </Modal>;
}

/** Painel de controle de uma empresa: situação, vendas, lojas e pessoas. */
export function ControleEmpresa({ tid, chamado, aoMudar }: { tid: string; chamado?: string; aoMudar?: () => void }) {
  const toast = useToast(), [e, setE] = useState<any>(null), [pessoas, setPessoas] = useState<any[] | null>(null), [n, setN] = useState(0), [ac, setAc] = useState<AlvoBloqueio | null>(null), [pap, setPap] = useState(''), [q, setQ] = useState('');
  useEffect(() => {
    api('buscarEmpresaSuporte', { tid }).then((r: any) => setE(r.itens?.[0] || false)).catch((x) => { toast(x.message, true); setE(false); });
    api('membrosEmpresaSuporte', { tid }).then((r: any) => setPessoas(r.itens)).catch(() => setPessoas([]));
  }, [tid, n]);
  if (e === null) return <p className="mut">Carregando…</p>;
  if (e === false) return <Vazio icone={<Building2 />} titulo="Empresa não encontrada" />;
  const feito = () => { setAc(null); setN(n + 1); aoMudar?.(); };
  const suspensa = e.situacao !== 'ATIVA', vendas = !!e.bloqueioVendas;
  const lista = (pessoas || []).filter((u) => !u.removido && (!pap || u.papel === pap) && (!q || `${u.nome} ${u.matricula} ${u.cpf} ${u.email}`.toLowerCase().includes(q.toLowerCase())));
  return <div className="col">
    <div className="kpis">
      <Kpi rotulo="Empresa" valor={suspensa ? 'Suspensa' : 'Ativa'} det={suspensa ? e.bloqueioCodigo || e.situacaoMotivo : 'acesso normal'} tom={suspensa ? 'erro' : 'ok'} icone={<Building2 />} />
      <Kpi rotulo="Vendas" valor={vendas ? 'Bloqueadas' : 'Liberadas'} det={vendas ? e.bloqueioVendas.codigo || e.bloqueioVendas.motivo : 'lançamentos normais'} tom={vendas ? 'erro' : 'ok'} icone={<ShoppingCart />} />
      <Kpi rotulo="Lojas bloqueadas" valor={`${e.lojas.filter((l: any) => l.suspensaPlataforma).length} de ${e.lojas.length}`} tom={e.lojas.some((l: any) => l.suspensaPlataforma) ? 'alerta' : 'neutro'} icone={<Store />} />
      <Kpi rotulo="Pessoas bloqueadas" valor={pessoas ? `${pessoas.filter((u) => u.suspensoPlataforma).length} de ${pessoas.filter((u) => !u.removido).length}` : '…'} tom={pessoas?.some((u) => u.suspensoPlataforma) ? 'alerta' : 'neutro'} icone={<Users />} />
    </div>
    <div className="grade g2">
      <div className="linha-item"><span className="ava" style={{ borderRadius: 10 }}><Building2 size={16} /></span><div style={{ flex: 1 }}><b>Acesso da empresa</b><div className="peq mut">{suspensa ? `Suspensa · ${e.situacaoMotivo || ''}` : 'Todos entram normalmente'}</div></div>
        <button className={'btn sm ' + (suspensa ? '' : 'perigo')} onClick={() => setAc({ acao: 'EMPRESA', ativar: suspensa, tid, nome: e.nome })}>{suspensa ? <><Unlock size={14} />Liberar</> : <><Lock size={14} />Bloquear</>}</button></div>
      <div className="linha-item"><span className="ava" style={{ borderRadius: 10 }}><ShoppingCart size={16} /></span><div style={{ flex: 1 }}><b>Vendas</b><div className="peq mut">{vendas ? e.bloqueioVendas.motivo : 'Vendas e orçamentos liberados'}</div></div>
        <button className={'btn sm ' + (vendas ? '' : 'perigo')} onClick={() => setAc({ acao: 'VENDAS', ativar: vendas, tid, nome: e.nome })}>{vendas ? <><Unlock size={14} />Liberar</> : <><Lock size={14} />Bloquear</>}</button></div>
    </div>
    <div className="secao"><h2>Lojas</h2><span className="peq mut">Loja bloqueada: gerentes, vendedores e caixa dela ficam sem acesso; o administrador continua.</span></div>
    {!e.lojas.length ? <Vazio icone={<Store />} titulo="Nenhuma loja cadastrada" /> : <div>{e.lojas.map((l: any) => <div key={l.id} className="linha-item">
      <span className="ava" style={{ borderRadius: 10 }}><Store size={16} /></span><div style={{ flex: 1, minWidth: 0 }}><b>{l.codigo} · {l.nome}</b><div className="peq mut">{l.suspensaPlataforma ? <>{l.suspensaoMotivo} {l.bloqueioCodigo && <span className="mono">({l.bloqueioCodigo})</span>}</> : l.situacao === 'ATIVA' ? 'Funcionando' : 'Inativa pela empresa'}</div></div>
      {l.suspensaPlataforma ? <span className="selo erro">Bloqueada</span> : <span className="selo ok">Ativa</span>}
      <button className={'btn sm ' + (l.suspensaPlataforma ? '' : 'perigo')} onClick={() => setAc({ acao: 'LOJA', ativar: !!l.suspensaPlataforma, tid, lojaId: l.id, nome: l.nome })}>{l.suspensaPlataforma ? 'Liberar' : 'Bloquear'}</button></div>)}</div>}
    <div className="secao"><h2>Pessoas</h2><div className="linha"><div className="am-chips">{[['', 'Todos'], ['ADMIN', 'Administradores'], ['GERENTE', 'Gerentes'], ['VENDEDOR', 'Vendedores'], ['CAIXA', 'Caixa']].map(([k, t]) => <button key={k} className={pap === k ? 'on' : ''} onClick={() => setPap(k)}>{t}</button>)}</div>
      <input className="inp" style={{ width: 220 }} placeholder="Nome, matrícula ou CPF" value={q} onChange={(x) => setQ(x.target.value)} /></div></div>
    {!pessoas ? <p className="mut">Carregando…</p> : !lista.length ? <Vazio icone={<Users />} titulo="Ninguém nesta seleção" /> : <div>{lista.map((u) => <div key={u.uid} className="linha-item">
      <span className="ava">{iniciais(u.nome)}</span><div style={{ flex: 1, minWidth: 0 }}><b>{u.nome}</b> <span className="mono peq mut">{u.matricula}</span><div className="peq mut">{u.papelNome}{u.email ? ` · ${u.email}` : ''}{u.telefone ? ` · ${fmtTel(u.telefone)}` : ''}</div>
        {u.suspensoPlataforma && <div className="peq" style={{ color: 'var(--erro)' }}>{u.suspensaoMotivo} {u.bloqueioCodigo && <span className="mono">({u.bloqueioCodigo})</span>}</div>}</div>
      {u.suspensoPlataforma ? <span className="selo erro">Bloqueado</span> : u.status === 'ATIVO' ? <span className="selo ok">Ativo</span> : <span className="selo alerta">{u.status}</span>}
      <button className={'btn sm ' + (u.suspensoPlataforma ? '' : 'perigo')} onClick={() => setAc({ acao: 'USUARIO', ativar: !!u.suspensoPlataforma, tid, uid: u.uid, nome: u.nome, papel: u.papelNome })}>{u.suspensoPlataforma ? 'Liberar' : 'Bloquear'}</button></div>)}</div>}
    <span className="peq mut">Cada consulta e cada bloqueio ficam na auditoria da plataforma e da empresa.</span>
    {ac && <ModalBloqueio a={ac} chamado={chamado} aoFechar={() => setAc(null)} aoFeito={feito} />}
  </div>;
}

/** Ficha de controle (modal) a partir da lista de empresas. */
export function FichaControle({ emp, aoFechar, aoMudar }: { emp: any; aoFechar: () => void; aoMudar?: () => void }) {
  return <Modal xl titulo={emp.nome} sub={<>ID {emp.idEmpresa || '—'} · código {emp.codigo}{emp.cnpj ? ` · ${fmtCnpj(emp.cnpj)}` : ''}{emp.cidade ? ` · ${emp.cidade}` : ''}</>} icone={<ShieldAlert />} aoFechar={aoFechar}>
    <ControleEmpresa tid={emp.tid} aoMudar={aoMudar} />
  </Modal>;
}

/** Pedidos de desbloqueio enviados pelos administradores das empresas. */
export function PedidosDesbloqueio({ aoContar }: { aoContar?: (n: number) => void }) {
  const toast = useToast(), [l, setL] = useState<any[] | null>(null), [n, setN] = useState(0), [ver, setVer] = useState<any>(null), [resp, setResp] = useState('');
  useEffect(() => { api('listarPedidosDesbloqueio', {}).then((r: any) => { setL(r.itens); aoContar?.(r.itens.filter((x: any) => x.situacao === 'ABERTO').length); }).catch((e) => { toast(e.message, true); setL([]); }); }, [n]);
  if (!l) return <p className="mut">Carregando…</p>;
  if (!l.length) return <Vazio icone={<Inbox />} titulo="Nenhum pedido de desbloqueio">Os administradores bloqueados pedem o desbloqueio pela tela de bloqueio.</Vazio>;
  return <div>{l.map((p) => <div key={p.id} className="linha-item">
    <span className="ava">{iniciais(p.nome)}</span><div style={{ flex: 1, minWidth: 0 }}><b>{p.empresa}</b> <span className="peq mut">· {p.nome} · protocolo {p.protocolo}</span><div className="peq mut" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.mensagem}</div></div>
    {p.codigoBloqueio && <span className="selo erro mono">{p.codigoBloqueio}</span>}{p.situacao === 'ABERTO' ? <span className="selo alerta">Aberto</span> : <span className="selo ok">Concluído</span>}
    <span className="peq mut">{fmtData(p.em).slice(0, 16)}</span><button className="btn sm sec" onClick={() => { setVer(p); setResp(''); }}>Abrir</button></div>)}
    {ver && <Modal larga titulo={`Pedido de desbloqueio · ${ver.empresa}`} sub={`Protocolo ${ver.protocolo} · ${fmtData(ver.em)}`} icone={<Inbox />} aoFechar={() => setVer(null)}
      rodape={ver.situacao === 'ABERTO' ? <BotaoAcao acao={async () => { await api('concluirPedidoDesbloqueio', { id: ver.id, resposta: resp }); toast('Pedido concluído'); setVer(null); setN(n + 1); }}><CheckCircle2 size={15} />Concluir pedido</BotaoAcao> : undefined}>
      <div className="col">
        <dl className="lista-ficha"><dt>Administrador</dt><dd>{ver.nome}</dd><dt>Código do bloqueio</dt><dd className="mono">{ver.codigoBloqueio || '—'}</dd><dt>Contato</dt><dd>{ver.email && <a href={`mailto:${ver.email}`}><Mail size={12} /> {ver.email}</a>} {ver.telefone && <a target="_blank" rel="noopener" href={`https://wa.me/55${ver.telefone}`}><Phone size={12} /> {fmtTel(ver.telefone)}</a>}</dd><dt>Mensagem</dt><dd style={{ fontWeight: 400 }}>{ver.mensagem}</dd>{ver.resposta && <><dt>Resposta</dt><dd style={{ fontWeight: 400 }}>{ver.resposta}</dd></>}</dl>
        {ver.situacao === 'ABERTO' && <><div className="secao"><h2>Liberar o acesso</h2></div><ControleEmpresa tid={ver.tid} />
          <Campo rotulo="Anotação ao concluir (opcional)"><input className="inp" value={resp} onChange={(e) => setResp(e.target.value)} placeholder="Ex.: pagamento confirmado, empresa liberada" /></Campo></>}
      </div>
    </Modal>}
  </div>;
}

/** Lista de todas as empresas, com situação de bloqueio, para abrir a ficha de controle. */
export function ListaEmpresasControle() {
  const toast = useToast(), [l, setL] = useState<any[] | null>(null), [q, setQ] = useState(''), [f, setF] = useState<'todas' | 'ativas' | 'bloq' | 'atraso'>('todas'), [sel, setSel] = useState<any>(null), [n, setN] = useState(0);
  useEffect(() => { api('listarEmpresasSuporte', {}).then((r: any) => setL(r.itens.filter((x: any) => !x.demo))).catch((e) => { toast(e.message, true); setL([]); }); }, [n]);
  const todos = l || [], bloq = (e: any) => e.situacao !== 'ATIVA' || e.vendasBloqueadas;
  const vis = todos.filter((e) => (f === 'todas' || (f === 'ativas' && !bloq(e)) || (f === 'bloq' && bloq(e)) || (f === 'atraso' && e.emAtraso > 0)) && (!q || `${e.nome} ${e.razaoSocial} ${e.codigo} ${e.idEmpresa} ${e.cnpj} ${e.responsavel}`.toLowerCase().includes(q.toLowerCase())));
  return <div className="col">
    <div className="linha entre"><Abas valor={f} aoMudar={setF} opcoes={[{ k: 'todas', t: 'Todas', n: todos.length }, { k: 'ativas', t: 'Sem bloqueio', n: todos.filter((e) => !bloq(e)).length }, { k: 'bloq', t: 'Com bloqueio', n: todos.filter(bloq).length }, { k: 'atraso', t: 'Inadimplentes', n: todos.filter((e) => e.emAtraso > 0).length }]} />
      <label className="m2-busca"><Search size={16} /><input placeholder="ID, código, empresa, CNPJ ou responsável" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
    <div className="card" style={{ padding: 0 }}>{!l ? <p className="mut" style={{ padding: 16 }}>Carregando…</p> : !vis.length ? <Vazio icone={<Building2 />} titulo="Nenhuma empresa" /> :
      <div className="rolagem"><table className="tab"><thead><tr><th>Código / ID</th><th>Empresa</th><th>Responsável</th><th>Mensalidade</th><th>Situação</th><th></th></tr></thead><tbody>
        {vis.map((e) => <tr key={e.tid} className="clic" onClick={() => setSel(e)}><td className="mono"><b>{e.codigo}</b><div className="peq mut">{e.idEmpresa}</div></td>
          <td><b>{e.nome}</b><div className="peq mut">{fmtCnpj(e.cnpj)}{e.cidade ? ` · ${e.cidade}` : ''}</div></td><td className="peq">{e.responsavel || '—'}<div className="mut">{e.telefone ? fmtTel(e.telefone) : e.email}</div></td>
          <td className="peq">{e.valorMensal ? brl(e.valorMensal) : '—'}{e.emAtraso > 0 ? <div style={{ color: 'var(--erro)' }}>{brl(e.emAtraso)} em atraso · {e.diasAtraso} dia(s)</div> : <div className="mut">em dia</div>}</td>
          <td>{e.situacao !== 'ATIVA' ? <span className="selo erro">Suspensa{e.bloqueioCodigo ? ` · ${e.bloqueioCodigo}` : ''}</span> : e.vendasBloqueadas ? <span className="selo alerta">Vendas bloqueadas</span> : <span className="selo ok">Ativa</span>}</td>
          <td><button className="btn sm" onClick={(x) => { x.stopPropagation(); setSel(e); }}><ShieldCheck size={14} />Ficha</button></td></tr>)}
      </tbody></table></div>}</div>
    {sel && <FichaControle emp={sel} aoFechar={() => setSel(null)} aoMudar={() => setN(n + 1)} />}
  </div>;
}
