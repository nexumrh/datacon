/** Link do e-mail "Novo QR Code do autenticador": mostra o QR Code novo (enviado pelo Admin Master) para escanear no Google Autenticador. */
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ShieldCheck, Smartphone, KeyRound, LogIn, Copy } from 'lucide-react';
import { api } from '../fb';
import { Marca } from '../ui';

export default function Autenticador() {
  const t = new URLSearchParams(location.search).get('t') || '', [r, setR] = useState<any>(null), [erro, setErro] = useState(''), [qr, setQr] = useState(''), [copiado, setCopiado] = useState(false);
  useEffect(() => {
    if (!t) { setErro('Link incompleto. Abra o link do e-mail de novo.'); return; }
    api('lerNovoAutenticador', { t }).then(async (x: any) => { setR(x); setQr(await QRCode.toDataURL(x.url, { margin: 1, width: 260 })); }).catch((e: any) => setErro(e?.message || 'Não foi possível abrir o link.'));
  }, []);
  const chave = r ? String(r.segredo).replace(/(.{4})/g, '$1 ').trim() : '';
  return <div className="acesso"><div className="card col" style={{ maxWidth: 520, gap: 14 }}>
    <Marca sub="Autenticador" />
    {erro ? <><h2 style={{ margin: 0 }}>Link indisponível</h2><p className="mut" style={{ margin: 0 }}>{erro}</p></>
      : !r ? <p className="mut">Gerando o QR Code…</p> : <>
        <div className="linha" style={{ gap: 10 }}><ShieldCheck size={22} color="#15803D" /><h2 style={{ margin: 0 }}>Seu QR Code novo</h2></div>
        <p className="mut" style={{ margin: 0 }}>Conta <b>{r.conta}</b>. Válido até {new Date(r.expira).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.</p>
        {qr && <img src={qr} alt="QR Code do autenticador" width={240} height={240} style={{ alignSelf: 'center', borderRadius: 12, border: '1px solid var(--linha)', padding: 6, background: '#fff' }} />}
        <ol className="col" style={{ gap: 8, margin: 0, paddingLeft: 20 }}>
          <li><Smartphone size={14} style={{ verticalAlign: -2 }} /> No celular, abra o <b>Google Autenticador</b>, toque em <b>+</b> e em <b>Ler QR Code</b>. Aponte para este código.</li>
          <li><LogIn size={14} style={{ verticalAlign: -2 }} /> Entre no DATACON com a sua senha e digite o <b>código de 6 números da conta nova</b>.</li>
          <li>Pronto: o código antigo deixa de valer. Pode apagar a conta antiga do DATACON no aplicativo.</li>
        </ol>
        <div className="card col" style={{ gap: 6, background: 'var(--fundo, #F8FAFC)' }}><span className="peq mut"><KeyRound size={13} style={{ verticalAlign: -2 }} /> Se não conseguir ler o QR Code, escolha "Inserir chave de configuração" e digite:</span>
          <div className="linha entre"><b className="mono" style={{ fontSize: 15, letterSpacing: '.04em' }}>{chave}</b><button className="btn sec sm" onClick={() => { navigator.clipboard?.writeText(r.segredo); setCopiado(true); }}><Copy size={14} />{copiado ? 'Copiada' : 'Copiar'}</button></div></div>
        <a className="btn" href={`${import.meta.env.BASE_URL}entrar`}><LogIn size={16} />Ir para o login</a>
        <span className="peq mut">Não compartilhe este QR Code nem esta chave. Se você não pediu um autenticador novo, feche esta página e avise o suporte.</span></>}
  </div></div>;
}
