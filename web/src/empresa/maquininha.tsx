/**
 * Configurações → Maquininha integrada (administrador): Mercado Pago Point (pronto) ou pinpad/TEF (pré-encaminhado,
 * depende do Agente DATACON TEF no computador do caixa).
 */
import { useEffect, useState } from 'react';
import { api } from '../fb';
import { useSessao } from '../sessao';
import { Aviso, BotaoAcao, Campo, useToast, fmtData } from '../ui';
import { useLojas } from './paginas';

export function MaquininhaIntegrada() {
  const s = useSessao(), toast = useToast(), lojas = useLojas() || [], [f, setF] = useState<any>(null), [term, setTerm] = useState<any[] | null>(null), [agente, setAgente] = useState('');
  const carregar = () => api('statusPagamentoIntegrado').then((x: any) => setF({ ...x, mpToken: '' })).catch((e) => toast(e.message, true));
  useEffect(() => { carregar(); }, []);
  if (s.membro?.papel !== 'ADMIN' || !f) return null;
  const testarAgente = async () => { setAgente('Testando…'); try { const r = await fetch(`${f.tef.agenteUrl}/status`, { signal: AbortSignal.timeout(4000) }); const j = await r.json(); setAgente(j.ok ? `Agente encontrado: ${j.versao || ''} · pinpad ${j.pinpad ? 'conectado' : 'NÃO encontrado'}` : 'O agente respondeu com erro.'); } catch { setAgente('Agente não encontrado neste computador (ele ainda precisa ser instalado).'); } };
  return <div className="card col">
    <div className="linha entre"><h2 style={{ margin: 0 }}>Maquininha integrada ao caixa</h2>{f.atualizadoEm && <span className="peq mut">Alterado em {fmtData(f.atualizadoEm)} por {f.atualizadoPor}</span>}</div>
    <span className="mut peq">Com a integração, o caixa manda o valor direto para a maquininha, o cliente paga e o resultado volta sozinho (sem digitar o valor duas vezes).</span>
    <div className="linha">{[['NENHUM', 'Sem integração'], ['MERCADO_PAGO', 'Mercado Pago Point (internet)'], ['TEF', 'Pinpad no cabo USB (TEF)']].map(([k, n]) => <label key={k} className="linha" style={{ gap: 6 }}><input type="radio" name="prov" checked={f.provedor === k} onChange={() => setF({ ...f, provedor: k })} />{n}</label>)}</div>
    {f.provedor === 'MERCADO_PAGO' && <div className="col">
      <Aviso>Use a conta Mercado Pago da empresa: em <b>mercadopago.com.br/developers → Suas integrações</b>, crie uma aplicação (pagamentos presenciais / Point) e copie o <b>Access Token de produção</b> (começa com APP_USR-). Ele fica guardado criptografado.</Aviso>
      <Campo rotulo={f.temToken ? 'Access Token (já cadastrado — preencha só para trocar)' : 'Access Token'}><input className="inp mono" type="password" value={f.mpToken} onChange={(e) => setF({ ...f, mpToken: e.target.value.trim() })} placeholder="APP_USR-…" /></Campo>
      <div className="linha"><BotaoAcao classe="btn sec" desabilitado={!f.temToken} acao={async () => { const r: any = await api('listarTerminaisPagamento'); setTerm(r.itens); if (!r.itens.length) toast('Nenhuma maquininha Point encontrada nesta conta.', true); }}>Buscar maquininhas da conta</BotaoAcao>
        {!f.temToken && <span className="peq mut">Salve o token primeiro.</span>}</div>
      {term && <div className="col" style={{ gap: 6 }}>{term.map((t) => <div key={t.id} className="linha entre" style={{ border: '1px solid var(--linha)', borderRadius: 9, padding: '6px 10px' }}><span className="mono peq">{t.id}</span><span className="linha" style={{ gap: 6 }}><span className={'selo ' + (t.modo === 'PDV' ? 'ok' : 'alerta')}>{t.modo === 'PDV' ? 'Modo PDV' : `Modo ${t.modo || '?'}`}</span>{t.modo !== 'PDV' && <BotaoAcao classe="btn sm" acao={async () => { await api('ativarTerminalPdv', { id: t.id }); toast('Modo PDV ativado. Reinicie a maquininha.'); setTerm(term.map((x) => (x.id === t.id ? { ...x, modo: 'PDV' } : x))); }}>Ativar modo PDV</BotaoAcao>}</span></div>)}</div>}
      <b className="peq">Maquininha de cada loja</b>
      {lojas.map((l: any) => <div key={l.id} className="linha"><span style={{ width: 220 }}>{l.codigo} · {l.nome}</span>
        <select className="inp" style={{ flex: 1 }} value={f.terminais[l.id] || ''} onChange={(e) => setF({ ...f, terminais: { ...f.terminais, [l.id]: e.target.value } })}>
          <option value="">Sem maquininha integrada</option>{[...new Set([...(term || []).map((t) => t.id), ...Object.values(f.terminais || {})])].filter(Boolean).map((id: any) => <option key={id} value={id}>{id}</option>)}</select></div>)}
      <span className="peq mut">A maquininha precisa estar no <b>modo PDV</b> (depois de ativar, reinicie). No caixa, crédito, débito e PIX passam a ir direto para ela.</span>
    </div>}
    {f.provedor === 'TEF' && <div className="col">
      <Aviso tipo="alerta"><b>Pré-integração.</b> O pinpad no cabo USB precisa de uma empresa de TEF (PayGo, SiTef, Auttar ou Cappta) e do <b>Agente DATACON TEF</b> instalado no computador do caixa — o programa que conversa com o pinpad. O caixa já está pronto para usar o agente; falta instalar o agente depois da homologação com a empresa de TEF.</Aviso>
      <div className="grade g3"><Campo rotulo="Empresa de TEF"><select className="inp" value={f.tef.empresa} onChange={(e) => setF({ ...f, tef: { ...f.tef, empresa: e.target.value } })}>{['PayGo', 'SiTef', 'Auttar', 'Cappta', 'Outra'].map((x) => <option key={x}>{x}</option>)}</select></Campo>
        <Campo rotulo="Código do estabelecimento no TEF"><input className="inp" value={f.tef.codigoLoja} onChange={(e) => setF({ ...f, tef: { ...f.tef, codigoLoja: e.target.value } })} /></Campo>
        <Campo rotulo="Endereço do agente"><input className="inp mono" value={f.tef.agenteUrl} onChange={(e) => setF({ ...f, tef: { ...f.tef, agenteUrl: e.target.value.trim() } })} /></Campo></div>
      <div className="linha"><button className="btn sec" onClick={testarAgente}>Testar o agente neste computador</button>{agente && <span className="peq">{agente}</span>}</div>
    </div>}
    <div><BotaoAcao acao={async () => { await api('salvarPagamentoIntegrado', f); toast('Maquininha integrada salva'); carregar(); }}>Salvar</BotaoAcao></div>
  </div>;
}
