import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Mail } from 'lucide-react';
import { api } from '../fb';
import { cnpjValido } from '@nucleo/valida';
import { RAMOS, ramoDe } from '@nucleo/ramos';
import { Aviso, Campo, Marca, mascaraCnpj, mascaraTel } from '../ui';

/**
 * Contratação pelo site de vendas: o cliente informa só CNPJ, nome da empresa, telefone e e-mail.
 * Não cria conta nem senha aqui (não depende de quem está conectado neste navegador).
 * Depois da aprovação, chegam no e-mail o endereço do sistema, a matrícula e a senha provisória;
 * no primeiro acesso ele cria a senha e informa o endereço, as lojas e a equipe.
 */
/** Contrato aceito: o servidor do NEXUM gera o PDF com data, hora, IP e versão, manda por e-mail e guarda no CRM. */
const CONTRATO_URL = 'https://nexumrh.github.io/nexum-hub/datacon/contrato.html';
const CONTRATO_SRV = 'https://nexumrh.wevellenerrera21.workers.dev';
function contratoAssinado(contratante: { nome: string; doc: string; email: string; whatsapp: string }, plano: string) {
  if (!/^https:/.test(location.protocol)) return;
  fetch(CONTRATO_SRV + '/api/contrato/aceite', {
    method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sistema: 'datacon', canal: 'site', plano: plano || '', versao: '1.0 (15/12/2026)', contratante }),
  }).catch(() => { /* o pedido já foi feito; o contrato pode ser reenviado pelo CRM */ });
}

export default function Cadastro() {
  const q = new URLSearchParams(location.search);
  const plano = (q.get('plano') || '').slice(0, 40);
  const [f, setF] = useState({ cnpj: '', empresa: '', telefone: '', email: '', ramo: q.get('ramo') ? ramoDe(q.get('ramo')) : '', aceiteTermos: false });
  const [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false);
  const [feito, setFeito] = useState<null | { aprovada: boolean; emailEnviado?: boolean; acesso?: string | null }>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault(); setErro('');
    if (!cnpjValido(f.cnpj)) return setErro('CNPJ inválido. Confira os 14 números.');
    if (f.empresa.trim().length < 2) return setErro('Informe o nome da empresa.');
    if (f.telefone.replace(/\D/g, '').length < 10) return setErro('Informe o telefone (WhatsApp) com DDD.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) return setErro('Informe um e-mail válido: é por ele que chega o acesso.');
    if (!f.ramo) return setErro('Escolha o ramo da empresa.');
    setOcupado(true);
    try {
      setFeito(await api('solicitarContratacao', { ...f, email: f.email.trim(), plano }));
      contratoAssinado({ nome: f.empresa.trim(), doc: f.cnpj, email: f.email.trim(), whatsapp: f.telefone }, plano);
    }
    catch (er: any) { setErro(er.message); } finally { setOcupado(false); }
  }

  if (feito) return <div className="acesso"><div className="card col" style={{ maxWidth: 480 }}>
    <Marca sub="Contratação do DATACON" />
    {feito.aprovada && feito.emailEnviado
      ? <Aviso tipo="ok"><CheckCircle2 size={16} style={{ verticalAlign: '-3px' }} /> Pedido aprovado. Enviamos para <b>{f.email.trim()}</b> {feito.acesso === 'LINK_SENHA' ? 'um link para você criar a sua senha' : feito.acesso === 'SENHA_ATUAL' ? 'o acesso: use a senha que você já tem no DATACON' : 'o endereço do sistema, a sua matrícula e uma senha provisória'}.</Aviso>
      : feito.aprovada
        ? <Aviso tipo="alerta">Pedido aprovado. O e-mail com o acesso ainda não saiu: a equipe DATACON vai reenviar. Se preferir, fale com o suporte.</Aviso>
        : <Aviso tipo="ok"><Mail size={16} style={{ verticalAlign: '-3px' }} /> Pedido recebido. A equipe DATACON confere os dados e, assim que aprovar, você recebe em <b>{f.email.trim()}</b> o endereço do sistema, a sua matrícula e uma senha provisória.</Aviso>}
    <span className="peq mut">Não achou o e-mail? Olhe também a caixa de spam. No primeiro acesso você cria a sua senha e informa o endereço, quantas lojas e quantos funcionários a empresa tem.</span>
    <Link className="btn" to="/entrar">Ir para a tela de entrada</Link>
  </div></div>;

  return <div className="acesso"><form className="card col" style={{ maxWidth: 560 }} onSubmit={enviar}>
    <Marca sub="Contratar o DATACON" />
    <p className="mut" style={{ margin: 0 }}>Preencha os dados da empresa. Depois da aprovação, o acesso chega no seu e-mail.{plano ? <> Plano escolhido: <b>{plano}</b>.</> : ''}</p>
    <div className="grade g2">
      <Campo rotulo="CNPJ"><input className="inp" inputMode="numeric" value={f.cnpj} onChange={(e) => setF({ ...f, cnpj: mascaraCnpj(e.target.value) })} required /></Campo>
      <Campo rotulo="Nome da empresa"><input className="inp" value={f.empresa} onChange={(e) => setF({ ...f, empresa: e.target.value })} maxLength={150} required /></Campo>
      <Campo rotulo="Telefone (WhatsApp)"><input className="inp" inputMode="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: mascaraTel(e.target.value) })} required /></Campo>
      <Campo rotulo="E-mail" dica="O acesso ao sistema chega neste e-mail."><input className="inp" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} maxLength={150} required /></Campo>
    </div>
    <Campo rotulo="Ramo do negócio" dica="O sistema se ajusta ao ramo. Dá para trocar depois."><select className="inp" value={f.ramo} onChange={(e) => setF({ ...f, ramo: e.target.value as any })} required>
      <option value="">Escolha o ramo</option>
      {(Object.keys(RAMOS) as (keyof typeof RAMOS)[]).map((k) => <option key={k} value={k}>{RAMOS[k].nome}</option>)}
    </select></Campo>
    <label className="linha peq" style={{ alignItems: 'flex-start' }}><input type="checkbox" checked={f.aceiteTermos} onChange={(e) => setF({ ...f, aceiteTermos: e.target.checked })} style={{ marginTop: 3 }} /><span>Li e aceito o <a href={CONTRATO_URL} target="_blank" rel="noopener">Contrato de Licença de Uso do DATACON</a>, os termos de uso e a política de privacidade. A cópia do contrato em PDF chega no e-mail informado. A plataforma vê somente os dados de identificação da empresa, a situação cadastral e a assinatura; os dados comerciais e financeiros são exclusivos da empresa.</span></label>
    {erro && <Aviso tipo="erro">{erro}</Aviso>}
    <button className="btn larg" disabled={ocupado || !f.aceiteTermos}>{ocupado ? 'Enviando…' : 'Enviar pedido'}</button>
    <Link to="/entrar" className="peq">Já tenho acesso</Link>
  </form></div>;
}
