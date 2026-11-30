import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { api, auth, msgAuth } from '../fb';
import { emailDoCpf, cpfValido } from '@nucleo/valida';
import { useSessao } from '../sessao';
import { Aviso, Campo, Marca, mascaraCpf } from '../ui';

/** Ativação da conta pelo link recebido (item 5, passos 10 e 11). */
export default function Ativar() {
  const [p] = useSearchParams(), token = p.get('t') || '', nav = useNavigate(), s = useSessao();
  const [info, setInfo] = useState<any>(null); const [erro, setErro] = useState(''); const [ocupado, setOcupado] = useState(false);
  const [cpf, setCpf] = useState(''); const [email, setEmail] = useState(''); const [senha, setSenha] = useState(''); const [senha2, setSenha2] = useState('');
  useEffect(() => { api('verAtivacao', { token }).then(setInfo).catch((e) => setErro(e.message)); }, [token]);

  async function ativar(e: React.FormEvent) {
    e.preventDefault(); setErro('');
    if (!info.jaTemConta) {
      if (!info.loginPorEmail && (!cpfValido(cpf) || cpf.replace(/\D/g, '').slice(-2) !== info.cpfFinal)) return setErro('Confira o seu CPF: ele precisa ser o mesmo do cadastro.');
      if (!/^\d{6}$/.test(senha)) return setErro('A senha precisa ter 6 números.');
      if (senha !== senha2) return setErro('As senhas não conferem.');
    }
    setOcupado(true);
    try {
      const r = await api<{ login: string | null }>('ativarConta', { token, senha });
      if (!info.jaTemConta) await signInWithEmailAndPassword(auth, info.loginPorEmail ? r.login! : emailDoCpf(cpf), senha);
      nav('/empresas', { replace: true });
    } catch (er: any) { setErro(er?.code ? msgAuth(er) : er.message); } finally { setOcupado(false); }
  }
  async function entrarAntes(e: React.FormEvent) {
    e.preventDefault(); setErro(''); setOcupado(true);
    try { await signInWithEmailAndPassword(auth, info.loginPorEmail ? email.trim() : emailDoCpf(cpf), senha); }
    catch (er) { setErro(msgAuth(er)); } finally { setOcupado(false); }
  }

  return <div className="acesso"><div className="card col">
    <Marca sub="Ativação de acesso" />
    {!info && !erro && <p className="mut">Conferindo o link…</p>}
    {!info && erro && <><Aviso tipo="erro">{erro}</Aviso><Link to="/entrar" className="btn sec">Ir para o login</Link></>}
    {info && <>
      <p style={{ margin: 0 }}>Olá, <b>{info.primeiroNome}</b>. Você foi cadastrado(a) como <b>{info.papel}</b> na empresa <b>{info.empresa}</b>.</p>
      {info.jaTemConta && !s.user && <form className="col" onSubmit={entrarAntes}>
        <Aviso>Você já tem acesso ao DATACON por outra empresa. Entre com o seu login e senha de sempre para incluir esta empresa.</Aviso>
        {info.loginPorEmail ? <Campo rotulo="E-mail"><input className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Campo>
          : <Campo rotulo="CPF"><input className="inp" inputMode="numeric" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} required /></Campo>}
        <Campo rotulo="Senha"><input className="inp" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} required /></Campo>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <button className="btn" disabled={ocupado}>Entrar</button>
      </form>}
      {(!info.jaTemConta || s.user) && <form className="col" onSubmit={ativar}>
        {!info.jaTemConta && <>
          {!info.loginPorEmail && <Campo rotulo="Confirme o seu CPF" dica="Você vai entrar no DATACON com este CPF e a senha que criar agora."><input className="inp" inputMode="numeric" value={cpf} onChange={(e) => setCpf(mascaraCpf(e.target.value))} required /></Campo>}
          <Campo rotulo="Crie a sua senha" dica="6 números. Não compartilhe com ninguém."><input className="inp" type="password" inputMode="numeric" maxLength={6} autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value.replace(/\D/g, '').slice(0, 6))} required /></Campo>
          <Campo rotulo="Repita a senha"><input className="inp" type="password" inputMode="numeric" maxLength={6} autoComplete="new-password" value={senha2} onChange={(e) => setSenha2(e.target.value.replace(/\D/g, '').slice(0, 6))} required /></Campo>
        </>}
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <button className="btn" disabled={ocupado}>{ocupado ? 'Ativando…' : info.jaTemConta ? 'Incluir esta empresa no meu acesso' : 'Ativar meu acesso'}</button>
      </form>}
    </>}
  </div></div>;
}
