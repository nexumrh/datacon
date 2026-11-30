import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, ScanLine, Boxes, ClipboardList, Target, BadgeDollarSign, Bell, LifeBuoy, BarChart3, History } from 'lucide-react';
import { api } from '../fb';
import { useSessao } from '../sessao';
import { Topo, Aviso, BotaoAcao, fmtData, useToast } from '../ui';
import { useFila, useOnline, sincronizar, remover } from '../contingencia';

/** Atalhos do DATACON Mobile (item 39): os mesmos módulos da web, filtrados pela mesma permissão. */
export function Atalhos() {
  const s = useSessao(), p = s.pode;
  const l = [
    p('vendas.cadastrar') && ['/app/vendas', 'Vender', <ShoppingCart key="i" />], p('estoque.ver') && ['/app/leitor', 'Ler QR Code', <ScanLine key="i" />],
    p('estoque.ver') && ['/app/aparelhos', 'Estoque', <Boxes key="i" />], p('protocolos.ver') && ['/app/protocolos', 'Protocolos', <ClipboardList key="i" />],
    p('metas.ver') && ['/app/metas', 'Minhas Metas', <Target key="i" />], p('comissoes.ver') && ['/app/comissoes', 'Comissões', <BadgeDollarSign key="i" />],
    ['/app/notificacoes', 'Notificações', <Bell key="i" />], p('suporte.ver') && ['/app/suporte', 'Chamados', <LifeBuoy key="i" />],
    p('relatorios.ver') && p('estoque.ver') && ['/app/relatorios-estoque', 'Relatórios', <BarChart3 key="i" />], ['/app/atividades', 'Minhas atividades', <History key="i" />],
  ].filter(Boolean) as [string, string, JSX.Element][];
  return <div className="atalhos">{l.map(([para, rot, ic]) => <Link key={para} to={para} className="atalho">{ic}<span>{rot}</span></Link>)}</div>;
}

export function MinhasAtividades() {
  const toast = useToast(), [l, setL] = useState<any[] | null>(null);
  useEffect(() => { api('minhasAtividades').then((r) => setL(r.itens)).catch((e) => toast(e.message, true)); }, []);
  return <div className="col"><Topo titulo="Minhas atividades" sub="O que você fez no sistema nesta empresa, direto da auditoria (registros que não podem ser alterados)." />
    <div className="card">{!l ? <p className="mut">Carregando…</p> : !l.length ? <div className="vazio">Nenhuma atividade registrada.</div> : l.map((a, i) => <div key={i} style={{ padding: '8px 0', borderBottom: '1px solid var(--linha2)' }}>
      <div>{a.operacao}{a.alvo ? <span className="mono"> · {a.alvo}</span> : null}</div><div className="peq mut">{fmtData(a.em)}{a.motivo ? ` · ${a.motivo}` : ''}</div></div>)}</div></div>;
}

const ST: Record<string, [string, string]> = { PENDENTE: ['Aguardando internet', 'alerta'], ENVIANDO: ['Enviando', 'azul'], ENVIADO: ['Enviado', 'ok'], CONFLITO: ['Recusado', ''] };
export function Contingencia() {
  const s = useSessao(), toast = useToast(), on = useOnline(), fila = useFila(s.tid);
  return <div className="col"><Topo titulo="Operações feitas sem internet" sub="Ficam guardadas neste aparelho e são enviadas em ordem quando a conexão volta. O servidor reconhece reenvios: nada é registrado em dobro." acoes={<BotaoAcao desabilitado={!on} acao={async () => { const r = await sincronizar(); toast(`${r.enviados} enviada(s)${r.conflitos ? `, ${r.conflitos} recusada(s)` : ''}`, r.conflitos > 0); }}>Enviar agora</BotaoAcao>} />
    {!on && <Aviso tipo="alerta">Sem internet agora. Pagamentos, cancelamentos e aprovações precisam de conexão.</Aviso>}
    <div className="card">{!fila.length ? <div className="vazio">Nenhuma operação na fila.</div> : <table className="tab"><thead><tr><th>Operação</th><th>Registrada</th><th>Situação</th><th></th></tr></thead><tbody>
      {[...fila].reverse().map((i) => <tr key={i.id}><td>{i.rotulo}{i.resultado?.protocolo && <div className="peq mono">{i.resultado.protocolo}</div>}{i.erro && <div className="peq" style={{ color: 'var(--erro)' }}>{i.erro}</div>}</td><td className="peq">{fmtData(i.criadoEm)}</td>
        <td><span className={'selo ' + ST[i.status][1]}>{ST[i.status][0]}</span></td><td>{i.status === 'CONFLITO' && <button className="btn sec sm" onClick={() => { if (confirm('Descartar esta operação? Ela não será registrada.')) remover(i.id); }}>Descartar</button>}</td></tr>)}
    </tbody></table>}</div>
    <span className="peq mut">Recusa acontece quando algo mudou enquanto você estava sem internet (por exemplo, o aparelho foi vendido em outra loja). Refaça a operação com os dados atuais.</span></div>;
}
