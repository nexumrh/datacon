/**
 * Configurações → Integrações → Financiamento NexumCell (fase 13). Só o administrador da empresa liga ou desliga.
 * A NexumCell gera um código para a empresa; com ele ligado, o DATACON CAIXA mostra a aba "Financiar com NexumCell".
 */
import { useEffect, useState } from 'react';
import { api } from '../fb';
import { useSessao } from '../sessao';
import { Aviso, BotaoAcao, Campo, useToast, fmtData } from '../ui';

const SIT: Record<string, [string, string]> = {
  ENVIANDO: ['Enviando', 'alerta'], NAO_ENVIADA: ['Não enviada', 'erro'], EM_ANALISE: ['Em análise', 'alerta'], APROVADA: ['Aprovada', 'ok'],
  NEGADA: ['Não aprovada', 'erro'], CONTRATO_INICIADO: ['Contrato iniciado', 'ok'], CANCELADA: ['Cancelada', ''],
};
const brl = (n: number) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function FinanciamentoNexumCell() {
  const s = useSessao(), toast = useToast(), [st, setSt] = useState<any>(null), [cod, setCod] = useState(''), [ok, setOk] = useState(false), [lista, setLista] = useState<any[] | null>(null);
  const carregar = () => api('nexumCreditoStatus').then((x: any) => { setSt(x); if (x.ativo) api('nexumPropostas').then((r: any) => setLista(r.propostas)).catch(() => setLista([])); }).catch((e) => toast(e.message, true));
  useEffect(() => { carregar(); }, []);
  if (s.membro?.papel !== 'ADMIN' || !st) return null;
  return <div className="card col">
    <div className="linha entre"><h2 style={{ margin: 0 }}>Financiamento NexumCell</h2>
      <span className={'selo ' + (st.ativo ? 'ok' : '')}>{st.ativo ? 'Ligado' : 'Desligado'}</span></div>
    <span className="mut peq">Com a ponte ligada, o caixa envia a proposta do cliente à NexumCell e acompanha a resposta no DATACON CAIXA. Cada proposta só sai com a autorização do cliente, marcada pelo caixa. A plataforma DATACON não vê as propostas da sua empresa.</span>
    {!st.plataformaPronta && <Aviso tipo="alerta">A ligação com a NexumCell ainda não foi configurada na plataforma DATACON. Fale com o suporte DATACON antes de usar o código.</Aviso>}
    {st.ativo ? <div className="col">
      <span className="peq">Ligado em {fmtData(st.vinculadoEm)}{st.vinculadoPor ? ` por ${st.vinculadoPor}` : ''}.</span>
      {lista && <div className="col" style={{ gap: 6 }}><b className="peq">Últimas propostas</b>
        {!lista.length && <span className="peq mut">Nenhuma proposta enviada ainda.</span>}
        {lista.slice(0, 10).map((p) => <div key={p.id} className="linha entre" style={{ border: '1px solid var(--linha)', borderRadius: 9, padding: '6px 10px' }}>
          <span className="peq">{p.clienteNome} · {p.cpfMasc} · {p.aparelho} {brl(p.preco)} · {p.lojaNome}</span>
          <span className={'selo ' + (SIT[p.situacao]?.[1] || '')}>{SIT[p.situacao]?.[0] || p.situacao}</span></div>)}</div>}
      <div><BotaoAcao classe="btn sec" confirmar="Desligar o financiamento NexumCell? O caixa deixa de enviar propostas." acao={async () => { const r: any = await api('nexumCreditoDesligar'); toast(r.aviso || 'Financiamento NexumCell desligado'); setLista(null); carregar(); }}>Desligar</BotaoAcao></div>
    </div> : <div className="col">
      <Campo rotulo="Código que a NexumCell enviou (NXC-XXXX-XXXX)"><input className="inp mono" value={cod} maxLength={13} onChange={(e) => setCod(e.target.value.toUpperCase())} placeholder="NXC-XXXX-XXXX" /></Campo>
      <label className="linha" style={{ gap: 6 }}><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />A empresa quer enviar propostas de financiamento de clientes à NexumCell, sempre com a autorização de cada cliente.</label>
      <div><BotaoAcao desabilitado={!ok || cod.replace(/[^A-Z0-9]/g, '').length < 11} acao={async () => { await api('nexumCreditoVincular', { codigo: cod, concordo: true }); toast('Financiamento NexumCell ligado'); setCod(''); setOk(false); carregar(); }}>Ligar</BotaoAcao></div>
    </div>}
  </div>;
}
