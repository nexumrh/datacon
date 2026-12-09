/** Tela de bloqueio (empresa, loja ou usuário) com o código para informar ao suporte. Só o administrador pede o desbloqueio. */
import { ReactNode, useEffect, useState } from 'react';
import { ShieldAlert, Lock, Store, Phone, Mail, Send, Copy } from 'lucide-react';
import { api } from './fb';
import { useSessao } from './sessao';
import { Marca, Aviso, Campo, BotaoAcao, mascaraTel, useToast } from './ui';

const TITULO: Record<string, string> = { EMPRESA: 'Acesso da empresa suspenso', USUARIO: 'Seu acesso está bloqueado', LOJA: 'Sua loja está bloqueada' };

export function GuardaBloqueio({ children }: { children: ReactNode }) {
  const s = useSessao(), [b, setB] = useState<any>(undefined), [n, setN] = useState(0);
  useEffect(() => {
    if (!s.tid) { setB(null); return; }
    api('meuBloqueio', {}).then(setB).catch(() => setB(null));
    const t = setInterval(() => setN((x) => x + 1), 5 * 60e3); return () => clearInterval(t);
  }, [s.tid, s.membro?.status, s.empresa?.situacao, n]);
  if (b === undefined) return <>{children}</>;
  if (b?.tipo) return <TelaBloqueio b={b} />;
  return <>{b?.aviso && <FaixaBloqueioAdmin a={b.aviso} pedido={b.pedidoAberto} />}{children}</>;
}

function TelaBloqueio({ b }: { b: any }) {
  const s = useSessao(), toast = useToast();
  const icone = b.tipo === 'LOJA' ? <Store size={26} /> : b.tipo === 'EMPRESA' ? <ShieldAlert size={26} /> : <Lock size={26} />;
  const quemResolve = b.admin && !b.pelaEmpresa;
  return <div className="bloqueado-tela"><div className="card col" style={{ gap: 14 }}>
    <Marca sub={b.empresa} />
    <div className="linha" style={{ gap: 12, alignItems: 'flex-start' }}><span style={{ width: 48, height: 48, borderRadius: 14, background: 'var(--errof)', color: 'var(--erro)', display: 'grid', placeItems: 'center', flex: 'none' }}>{icone}</span>
      <div><h1 style={{ fontSize: 20 }}>{TITULO[b.tipo]}</h1><p className="mut" style={{ margin: '4px 0 0' }}>{b.tipo === 'LOJA' ? `A loja ${b.loja} foi bloqueada. ` : ''}{b.texto}</p></div></div>
    <dl className="lista-ficha" style={{ gridTemplateColumns: '130px 1fr' }}>
      <dt>Motivo</dt><dd>{b.motivo}</dd>
      <dt>Código</dt><dd><span className="cod">{b.codigo}</span> <button className="btn sec sm" onClick={() => { navigator.clipboard?.writeText(b.codigo); toast('Código copiado'); }}><Copy size={13} />Copiar</button></dd>
      <dt>Pessoa</dt><dd>{b.nome}</dd>
    </dl>
    {b.contato?.mensagem && <Aviso>{b.contato.mensagem}</Aviso>}
    {quemResolve ? <PedirDesbloqueio b={b} /> : <Aviso tipo="alerta">{b.pelaEmpresa ? 'O bloqueio foi feito pela sua empresa. Fale com o administrador da empresa.' : 'Fale com o administrador da sua empresa: só ele pode pedir o desbloqueio ao suporte, informando o código acima.'}</Aviso>}
    <div className="linha entre"><span className="peq mut">Informe sempre o código ao falar com o suporte.</span><button className="btn sec" onClick={() => s.sair()}>Sair</button></div>
  </div></div>;
}

function PedirDesbloqueio({ b }: { b: any }) {
  const [msg, setMsg] = useState(''), [tel, setTel] = useState(''), [ok, setOk] = useState<string | null>(b.pedidoAberto?.protocolo || null);
  const wa = b.contato?.whatsapp ? `https://wa.me/${b.contato.whatsapp.startsWith('55') ? b.contato.whatsapp : '55' + b.contato.whatsapp}?text=${encodeURIComponent(`Olá, sou ${b.nome}, administrador da empresa ${b.empresa}. Código do bloqueio: ${b.codigo}.`)}` : '';
  return <div className="col" style={{ gap: 10 }}>
    {ok ? <Aviso tipo="ok">Pedido enviado (protocolo {ok}). O suporte responde por e-mail ou WhatsApp.</Aviso> : <>
      <Campo rotulo="Pedir o desbloqueio ao suporte"><textarea className="inp" rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Ex.: a mensalidade foi paga hoje pelo PIX." /></Campo>
      <Campo rotulo="WhatsApp para retorno (opcional)"><input className="inp" inputMode="tel" value={tel} onChange={(e) => setTel(mascaraTel(e.target.value))} /></Campo>
      <BotaoAcao acao={async () => { const r: any = await api('pedirDesbloqueio', { mensagem: msg, telefone: tel, codigo: b.codigo }); setOk(r.protocolo); }}><Send size={15} />Enviar pedido ao suporte</BotaoAcao></>}
    <div className="linha">{wa && <a className="btn sec" href={wa} target="_blank" rel="noopener"><Phone size={15} />WhatsApp do suporte</a>}{b.contato?.email && <a className="btn sec" href={`mailto:${b.contato.email}?subject=${encodeURIComponent('Desbloqueio ' + b.codigo)}`}><Mail size={15} />{b.contato.email}</a>}</div>
  </div>;
}

/** Administrador com loja ou vendas bloqueadas: faixa no topo, com o código e o pedido de desbloqueio. */
function FaixaBloqueioAdmin({ a, pedido }: { a: any; pedido: any }) {
  const [abrir, setAbrir] = useState(false);
  const itens = [...(a.vendas ? [`Vendas bloqueadas (${a.vendas.motivo}, ${a.vendas.codigo})`] : []), ...a.lojas.map((l: any) => `Loja ${l.nome} bloqueada (${l.motivo}, ${l.codigo})`)];
  return <div className="faixa-amb" style={{ background: '#B91C1C' }} role="alert">{itens.join(' · ')}. {pedido ? `Pedido de desbloqueio enviado (protocolo ${pedido.protocolo}).` : <button onClick={() => setAbrir(!abrir)} style={{ background: 'none', border: 0, color: '#fff', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}>Pedir desbloqueio ao suporte</button>}
    {abrir && !pedido && <div style={{ background: '#fff', color: 'var(--texto)', borderRadius: 12, padding: 14, maxWidth: 520, margin: '10px auto 0', textAlign: 'left' }}><PedirDesbloqueio b={{ contato: {}, codigo: a.vendas?.codigo || a.lojas[0]?.codigo }} /></div>}
  </div>;
}
