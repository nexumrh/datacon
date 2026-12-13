import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../fb';
import { Aviso, Campo, Marca } from '../ui';

/** Troca de e-mail pelo link que o SOLUTION mandou no chat do atendimento (vale 24 horas, uma vez só). */
export default function TrocarEmail() {
  const [p] = useSearchParams(), token = p.get('t') || '';
  const [info, setInfo] = useState<any>(null), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false);
  const [email, setEmail] = useState(''), [email2, setEmail2] = useState(''), [codigo, setCodigo] = useState('');
  const [enviado, setEnviado] = useState(''), [pronto, setPronto] = useState<any>(null);
  useEffect(() => { api('verTrocaEmail', { token }).then(setInfo).catch((e) => setErro(e.message)); }, [token]);
  const ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());

  async function pedirCodigo() {
    setErro('');
    if (!ok) return setErro('Digite um e-mail válido.');
    if (email.trim().toLowerCase() !== email2.trim().toLowerCase()) return setErro('Os dois e-mails não são iguais.');
    setOcupado(true);
    try { const r = await api<any>('codigoTrocaEmail', { token, email: email.trim() }); setEnviado(r.email || email.trim()); }
    catch (e: any) { setErro(e.message); } finally { setOcupado(false); }
  }
  async function confirmar(e: React.FormEvent) {
    e.preventDefault(); setErro('');
    if (info.pedeCodigo && !enviado) return pedirCodigo();
    if (!info.pedeCodigo && email.trim().toLowerCase() !== email2.trim().toLowerCase()) return setErro('Os dois e-mails não são iguais.');
    setOcupado(true);
    try { setPronto(await api('confirmarTrocaEmail', { token, email: email.trim(), codigo })); }
    catch (er: any) { setErro(er.message); } finally { setOcupado(false); }
  }

  return <div className="acesso"><div className="card col">
    <Marca sub="Trocar o e-mail" />
    {!info && !erro && <p className="mut">Conferindo o link…</p>}
    {!info && erro && <><Aviso tipo="erro">{erro}</Aviso><Link to="/entrar" className="btn sec">Ir para o login</Link></>}
    {pronto && <><Aviso tipo="ok">Pronto. O seu e-mail agora é {pronto.email}.{pronto.loginTrocado ? ' Use o e-mail novo para entrar.' : ' O seu login continua o mesmo (CPF ou matrícula).'}</Aviso><Link to="/entrar" className="btn">Ir para o login</Link></>}
    {info && !pronto && <form className="col" onSubmit={confirmar}>
      <p style={{ margin: 0 }}>Olá, <b>{info.primeiroNome}</b>. {info.emailAtual ? <>O seu e-mail hoje é <b>{info.emailAtual}</b>.</> : 'Você ainda não tem e-mail no cadastro.'}</p>
      <Campo rotulo="E-mail novo"><input className="inp" type="email" autoComplete="email" value={email} disabled={!!enviado} onChange={(e) => setEmail(e.target.value)} required /></Campo>
      <Campo rotulo="Repita o e-mail novo"><input className="inp" type="email" autoComplete="off" value={email2} disabled={!!enviado} onChange={(e) => setEmail2(e.target.value)} required /></Campo>
      {info.pedeCodigo && enviado && <Campo rotulo="Código" dica={`Enviamos 6 números para ${enviado}. Vale por 15 minutos.`}><input className="inp" inputMode="numeric" autoComplete="one-time-code" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} required /></Campo>}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <button className="btn" disabled={ocupado}>{ocupado ? 'Aguarde…' : info.pedeCodigo && !enviado ? 'Enviar o código para o e-mail novo' : 'Confirmar o e-mail novo'}</button>
      {info.pedeCodigo && enviado && <button type="button" className="btn sec" disabled={ocupado} onClick={() => { setEnviado(''); setCodigo(''); }}>Corrigir o e-mail</button>}
    </form>}
  </div></div>;
}
