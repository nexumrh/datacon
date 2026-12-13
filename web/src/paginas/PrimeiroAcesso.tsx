import { useState } from 'react';
import { updatePassword } from 'firebase/auth';
import { Building2, KeyRound, MapPin, Store, Users, UserPlus, Trash2, CheckCircle2 } from 'lucide-react';
import { auth, api } from '../fb';
import { useSessao } from '../sessao';
import { cpfValido, UFS } from '@nucleo/valida';
import { NOME_PAPEL } from '@nucleo/perms';
import { Aviso, Campo, Marca, mascaraCpf, mascaraTel } from '../ui';
import { buscarCep, mascaraCep } from '../cep';

/** Enquanto a tela de primeiro acesso está aberta (inclusive no resumo final), ela continua na frente do sistema. */
const CHAVE = 'dc.primeiroAcesso';
export const primeiroAcessoAberto = () => { try { return sessionStorage.getItem(CHAVE) === '1'; } catch { return false; } };

type Func = { nome: string; cpf: string; telefone: string; email: string; papel: 'GERENTE' | 'VENDEDOR' | 'CAIXA'; loja: number };
const funcVazio = (): Func => ({ nome: '', cpf: '', telefone: '', email: '', papel: 'VENDEDOR', loja: 0 });
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

/**
 * Primeiro acesso do dono (administrador) que contratou pelo site: senha nova, nome, endereço,
 * quantas lojas e quantos funcionários. A equipe pode ser cadastrada aqui ou depois em "Gerentes e vendedores".
 */
export default function PrimeiroAcesso() {
  const s = useSessao(), m: any = s.membro || {};
  const trocar = m.trocarSenha === true;
  const [senha, setSenha] = useState(''), [senha2, setSenha2] = useState('');
  const [f, setF] = useState({ nome: m.nome && m.nome !== 'Administrador' ? m.nome : '', cpf: '', telefone: mascaraTel(m.telefone || ''), cep: '', logradouro: '', numero: '', bairro: '', cidade: '', uf: 'PR', qtdLojas: '1', qtdFuncionarios: '0' });
  const [nomesLojas, setNomesLojas] = useState<string[]>(['Loja 1']);
  const [agora, setAgora] = useState(false), [func, setFunc] = useState<Func[]>([funcVazio()]);
  const [cepMsg, setCepMsg] = useState(''), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false);
  const [fim, setFim] = useState<null | { lojas: { id: string; nome: string }[]; faltamLojas: number; equipe: { nome: string; ok: boolean; msg: string }[] }>(null);

  const up = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  function mudarQtdLojas(v: string) {
    const n = Math.max(0, Math.min(999, Math.floor(Number(v.replace(/\D/g, '')) || 0)));
    setF({ ...f, qtdLojas: v.replace(/\D/g, '').slice(0, 3) });
    setNomesLojas((a) => Array.from({ length: Math.min(n, 20) }, (_, i) => a[i] || `Loja ${i + 1}`));
  }
  async function mudarCep(v: string) {
    const cep = mascaraCep(v); setF((x) => ({ ...x, cep })); setCepMsg('');
    if (cep.replace(/\D/g, '').length !== 8) return;
    setCepMsg('Buscando o endereço…');
    const r = await buscarCep(cep);
    if (!r) { setCepMsg('Não achamos este CEP. Preencha o endereço à mão.'); return; }
    setF((x) => ({ ...x, logradouro: r.logradouro || x.logradouro, bairro: r.bairro || x.bairro, cidade: r.cidade || x.cidade, uf: r.uf || x.uf }));
    setCepMsg('Endereço preenchido pelo CEP. Confira e coloque o número.');
  }
  const setFu = (i: number, k: keyof Func, v: any) => setFunc((a) => a.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  function conferir(): string {
    if (trocar) {
      if (senha.length < 6) return 'A senha nova precisa ter pelo menos 6 caracteres.';
      if (senha !== senha2) return 'As duas senhas não são iguais.';
    }
    if (f.nome.trim().split(/\s+/).length < 2) return 'Informe o seu nome completo.';
    if (f.cpf && !cpfValido(f.cpf)) return 'CPF inválido.';
    if (!f.logradouro.trim() || !f.cidade.trim()) return 'Informe o endereço da empresa (rua e cidade). Digitar o CEP preenche sozinho.';
    if (!(Number(f.qtdLojas) >= 1)) return 'Informe quantas lojas a empresa tem.';
    if (f.qtdFuncionarios === '' || Number(f.qtdFuncionarios) < 0) return 'Informe quantos funcionários a empresa tem (pode ser 0).';
    if (agora) for (const [i, x] of func.entries()) {
      if (!x.nome && !x.cpf && !x.email && !x.telefone) continue; // linha em branco: ignora
      const q = `Funcionário ${i + 1}: `;
      if (x.nome.trim().split(/\s+/).length < 2) return q + 'informe o nome completo.';
      if (!cpfValido(x.cpf)) return q + 'CPF inválido.';
      if (x.telefone.replace(/\D/g, '').length < 10) return q + 'informe o telefone com DDD.';
      if (!emailOk(x.email)) return q + 'informe um e-mail válido (é por ele que a pessoa recebe o acesso).';
    }
    return '';
  }

  async function concluir(e: React.FormEvent) {
    e.preventDefault(); setErro('');
    const p = conferir(); if (p) { setErro(p); return; }
    setOcupado(true);
    try { sessionStorage.setItem(CHAVE, '1'); } catch { /* sem armazenamento */ }
    try {
      if (trocar) {
        try { await updatePassword(auth.currentUser!, senha); }
        catch (er: any) { throw new Error(er?.code === 'auth/requires-recent-login' ? 'Por segurança, saia e entre de novo com a senha provisória do e-mail, e faça este passo logo em seguida.' : er?.code === 'auth/weak-password' ? 'Senha fraca: use pelo menos 6 caracteres.' : 'Não foi possível trocar a senha agora. Tente de novo.'); }
      }
      const r = await api<{ lojas: { id: string; nome: string }[]; faltamLojas?: number }>('concluirPrimeiroAcesso', {
        nome: f.nome, cpf: f.cpf, telefone: f.telefone,
        endereco: { cep: f.cep, logradouro: f.logradouro, numero: f.numero, bairro: f.bairro, cidade: f.cidade, uf: f.uf },
        qtdLojas: Number(f.qtdLojas), qtdFuncionarios: Number(f.qtdFuncionarios), lojas: nomesLojas,
      });
      const equipe: { nome: string; ok: boolean; msg: string }[] = [];
      if (agora) for (const x of func) {
        if (!x.nome && !x.cpf && !x.email && !x.telefone) continue;
        const loja = r.lojas[x.loja] || r.lojas[0];
        try {
          const u: any = await api('cadastrarUsuario', { nome: x.nome, cpf: x.cpf, telefone: x.telefone, email: x.email.trim(), papel: x.papel, lojas: loja ? [loja.id] : [] });
          equipe.push({ nome: x.nome, ok: true, msg: u?.emailEnviado ? 'acesso enviado por e-mail' : u?.status === 'AGUARDANDO_ATIVACAO' ? 'cadastrado; o e-mail automático está desligado, envie o link em Gerentes e vendedores' : 'cadastrado, aguardando liberação' });
        } catch (er: any) { equipe.push({ nome: x.nome, ok: false, msg: er?.message || 'não foi possível cadastrar' }); }
      }
      setFim({ lojas: r.lojas, faltamLojas: Number(r.faltamLojas) || 0, equipe });
    } catch (er: any) {
      try { sessionStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ }
      setErro(er?.message || 'Não foi possível concluir. Tente de novo.');
    } finally { setOcupado(false); }
  }
  function entrar() { try { sessionStorage.removeItem(CHAVE); } catch { /* sem armazenamento */ } location.assign(`${import.meta.env.BASE_URL}app`); }

  if (fim) return <div className="acesso"><div className="card col" style={{ maxWidth: 560 }}>
    <Marca sub="Primeiro acesso concluído" />
    <Aviso tipo="ok"><CheckCircle2 size={16} style={{ verticalAlign: '-3px' }} /> Tudo pronto, {f.nome.split(' ')[0]}. {fim.lojas.length} loja(s) criada(s): {fim.lojas.map((l) => l.nome).join(', ')}.</Aviso>
    {fim.faltamLojas > 0 && <Aviso tipo="alerta">Criamos as primeiras {fim.lojas.length} lojas. As outras {fim.faltamLojas} você cadastra em Lojas.</Aviso>}
    <span className="peq mut">O endereço das lojas começa igual ao da empresa. Para mudar, abra Lojas e toque em Alterar.</span>
    {fim.equipe.length > 0 && <div className="col" style={{ gap: 6 }}><b>Equipe</b>
      {fim.equipe.map((x, i) => <div key={i} className="peq" style={{ color: x.ok ? undefined : 'var(--erro)' }}><b>{x.nome}</b>: {x.msg}</div>)}
      {fim.equipe.some((x) => !x.ok) && <span className="peq mut">Quem não entrou pode ser cadastrado de novo em Gerentes e vendedores.</span>}</div>}
    <button className="btn larg" onClick={entrar}>Entrar no sistema</button>
  </div></div>;

  return <div className="acesso"><form className="card col" style={{ maxWidth: 760 }} onSubmit={concluir}>
    <Marca sub="Primeiro acesso" />
    <p className="mut" style={{ margin: 0 }}>Bem-vindo(a) ao DATACON{s.empresa?.nome ? `, ${s.empresa.nome}` : ''}. Complete os dados abaixo uma vez só para começar a usar.</p>

    {trocar && <><h2 className="linha" style={{ gap: 8 }}><KeyRound size={18} />Crie a sua senha</h2>
      <p className="peq mut" style={{ margin: 0 }}>A senha provisória do e-mail vale só para este primeiro acesso.</p>
      <div className="grade g2">
        <Campo rotulo="Senha nova" dica="Pelo menos 6 caracteres."><input className="inp" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} /></Campo>
        <Campo rotulo="Repita a senha"><input className="inp" type="password" autoComplete="new-password" value={senha2} onChange={(e) => setSenha2(e.target.value)} /></Campo>
      </div></>}

    <h2 className="linha" style={{ gap: 8 }}><Building2 size={18} />Seus dados</h2>
    <div className="grade g3">
      <Campo rotulo="Nome completo"><input className="inp" value={f.nome} onChange={up('nome')} required /></Campo>
      <Campo rotulo="CPF (opcional)"><input className="inp" inputMode="numeric" value={f.cpf} onChange={(e) => setF({ ...f, cpf: mascaraCpf(e.target.value) })} /></Campo>
      <Campo rotulo="Telefone (WhatsApp)"><input className="inp" inputMode="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: mascaraTel(e.target.value) })} /></Campo>
    </div>

    <h2 className="linha" style={{ gap: 8 }}><MapPin size={18} />Endereço da empresa</h2>
    <div className="grade g3">
      <Campo rotulo="CEP" dica={cepMsg || 'Digite o CEP: rua, bairro e cidade vêm sozinhos.'}><input className="inp" inputMode="numeric" value={f.cep} onChange={(e) => mudarCep(e.target.value)} /></Campo>
      <Campo rotulo="Rua"><input className="inp" value={f.logradouro} onChange={up('logradouro')} /></Campo>
      <Campo rotulo="Número"><input className="inp" value={f.numero} onChange={up('numero')} /></Campo>
      <Campo rotulo="Bairro"><input className="inp" value={f.bairro} onChange={up('bairro')} /></Campo>
      <Campo rotulo="Cidade"><input className="inp" value={f.cidade} onChange={up('cidade')} /></Campo>
      <Campo rotulo="UF"><select className="inp" value={f.uf} onChange={up('uf')}>{UFS.map((u) => <option key={u}>{u}</option>)}</select></Campo>
    </div>

    <h2 className="linha" style={{ gap: 8 }}><Store size={18} />Lojas e equipe</h2>
    <div className="grade g2">
      <Campo rotulo="Quantas lojas a empresa tem?"><input className="inp" inputMode="numeric" value={f.qtdLojas} onChange={(e) => mudarQtdLojas(e.target.value)} /></Campo>
      <Campo rotulo="Quantos funcionários?"><input className="inp" inputMode="numeric" value={f.qtdFuncionarios} onChange={(e) => setF({ ...f, qtdFuncionarios: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></Campo>
    </div>
    {nomesLojas.length > 0 && <><span className="peq mut">Nome de cada loja (dá para mudar depois){Number(f.qtdLojas) > 20 ? '. Agora criamos as 20 primeiras; as outras você cadastra em Lojas.' : '.'}</span>
      <div className="grade g3">{nomesLojas.map((n, i) => <Campo key={i} rotulo={`Loja ${i + 1}`}><input className="inp" value={n} onChange={(e) => setNomesLojas((a) => a.map((x, j) => (j === i ? e.target.value : x)))} /></Campo>)}</div></>}

    <h2 className="linha" style={{ gap: 8 }}><Users size={18} />Funcionários</h2>
    <div className="abas" style={{ maxWidth: 420 }}>
      <button type="button" className={!agora ? 'on' : ''} onClick={() => setAgora(false)}>Cadastrar depois</button>
      <button type="button" className={agora ? 'on' : ''} onClick={() => setAgora(true)}>Cadastrar agora</button>
    </div>
    {!agora && <span className="peq mut">Você cadastra a equipe quando quiser, em Gerentes e vendedores.</span>}
    {agora && <div className="col" style={{ gap: 10 }}>
      <span className="peq mut">Cada pessoa recebe no e-mail a matrícula e o link para criar a própria senha.</span>
      {func.map((x, i) => <div key={i} className="card col" style={{ boxShadow: 'none', padding: 12, gap: 8 }}>
        <div className="linha entre"><b className="peq">Funcionário {i + 1}</b>{func.length > 1 && <button type="button" className="btn sec sm" onClick={() => setFunc((a) => a.filter((_, j) => j !== i))} aria-label="Tirar"><Trash2 size={14} />Tirar</button>}</div>
        <div className="grade g3">
          <Campo rotulo="Nome completo"><input className="inp" value={x.nome} onChange={(e) => setFu(i, 'nome', e.target.value)} /></Campo>
          <Campo rotulo="CPF"><input className="inp" inputMode="numeric" value={x.cpf} onChange={(e) => setFu(i, 'cpf', mascaraCpf(e.target.value))} /></Campo>
          <Campo rotulo="Telefone (WhatsApp)"><input className="inp" inputMode="tel" value={x.telefone} onChange={(e) => setFu(i, 'telefone', mascaraTel(e.target.value))} /></Campo>
          <Campo rotulo="E-mail"><input className="inp" type="email" value={x.email} onChange={(e) => setFu(i, 'email', e.target.value)} /></Campo>
          <Campo rotulo="Função"><select className="inp" value={x.papel} onChange={(e) => setFu(i, 'papel', e.target.value)}>{(['GERENTE', 'VENDEDOR', 'CAIXA'] as const).map((p) => <option key={p} value={p}>{NOME_PAPEL[p]}</option>)}</select></Campo>
          <Campo rotulo="Loja"><select className="inp" value={x.loja} onChange={(e) => setFu(i, 'loja', Number(e.target.value))}>{(nomesLojas.length ? nomesLojas : ['Loja 1']).map((n, j) => <option key={j} value={j}>{n || `Loja ${j + 1}`}</option>)}</select></Campo>
        </div></div>)}
      <button type="button" className="btn sec" style={{ alignSelf: 'flex-start' }} onClick={() => setFunc((a) => [...a, funcVazio()])}><UserPlus size={15} />Adicionar funcionário</button>
    </div>}

    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <div className="linha fim"><button type="button" className="btn sec" onClick={s.sair}>Sair</button><button className="btn" disabled={ocupado}>{ocupado ? 'Salvando…' : 'Concluir e começar'}</button></div>
  </form></div>;
}
