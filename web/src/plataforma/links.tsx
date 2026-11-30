import { useState } from 'react';
import { Link2, MessageCircle, Mail, Copy } from 'lucide-react';
import { useEffect } from 'react';
import { Topo, Modal, Campo, useToast, mascaraTel, Aviso, BotaoAcao } from '../ui';
import { api } from '../fb';
import { mensagem as mensagemBase, Modelo, Destino } from '@nucleo/mensagens';

/** Endereços públicos do DATACON (o portal do caixa pode ter outro endereço: VITE_URL_CAIXA). */
export const LINKS = () => {
  const base = `${location.origin}${import.meta.env.BASE_URL}`;
  return {
    cadastro: `${base}cadastro`,
    sistema: base,
    caixa: String(import.meta.env.VITE_URL_CAIXA || `${location.origin}/datacon-caixa/`),
  };
};
export type { Modelo, Destino } from '@nucleo/mensagens';
/** Mensagem pronta com os endereços deste site. */
export const mensagem = (m: Modelo, d: Destino = {}) => mensagemBase(m, LINKS(), d);
const soDig = (t?: string) => String(t || '').replace(/\D/g, '');
export const linkWhats = (tel: string, texto: string) => { const n = soDig(tel); return `https://wa.me/${n ? (n.length <= 11 ? '55' + n : n) : ''}?text=${encodeURIComponent(texto)}`; };
export const linkEmail = (email: string, assunto: string, texto: string) => `mailto:${encodeURIComponent(email || '')}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto)}`;

/** O servidor manda e-mail sozinho (Brevo configurado)? */
let _ligado: boolean | null = null;
export function useEmailLigado() {
  const [l, setL] = useState<boolean>(!!_ligado);
  useEffect(() => { if (_ligado === null) api<{ ligado: boolean }>('statusEmail').then((r) => { _ligado = r.ligado; setL(r.ligado); }).catch(() => null); }, []);
  return l;
}

/** Janela de envio: mensagem pronta (dá para editar), WhatsApp e e-mail. */
export function EnviarMensagem({ modelo, destino = {}, aoFechar }: { modelo: Modelo; destino?: Destino; aoFechar: () => void }) {
  const toast = useToast(), m0 = mensagem(modelo, destino);
  const [tel, setTel] = useState(destino.telefone ? mascaraTel(destino.telefone) : ''), [email, setEmail] = useState(destino.email || '');
  const [assunto, setAssunto] = useState(m0.assunto), [texto, setTexto] = useState(m0.texto);
  const ligado = useEmailLigado();
  return <Modal larga titulo="Enviar mensagem" aoFechar={aoFechar} rodape={<>
    <button className="btn sec" onClick={() => navigator.clipboard.writeText(texto).then(() => toast('Mensagem copiada'))}><Copy size={16} /> Copiar</button>
    {ligado ? <BotaoAcao classe="btn sec" desabilitado={!email.includes('@')} acao={async () => { await api('enviarEmailCliente', { para: email, assunto, texto }); toast('E-mail enviado'); }}><Mail size={16} /> Enviar e-mail agora</BotaoAcao>
      : <a className="btn sec" href={linkEmail(email, assunto, texto)} onClick={() => setTimeout(aoFechar, 300)}><Mail size={16} /> Enviar por e-mail</a>}
    <a className="btn" href={linkWhats(tel, texto)} target="_blank" rel="noreferrer" onClick={() => setTimeout(aoFechar, 300)}><MessageCircle size={16} /> Enviar pelo WhatsApp</a>
  </>}>
    <div className="grade g2">
      <Campo rotulo="WhatsApp (com DDD)"><input className="inp" inputMode="tel" value={tel} onChange={(e) => setTel(mascaraTel(e.target.value))} placeholder="(45) 99999-9999" /></Campo>
      <Campo rotulo="E-mail"><input className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="empresa@email.com" /></Campo>
    </div>
    <div style={{ marginTop: 10 }}><Campo rotulo="Assunto do e-mail"><input className="inp" value={assunto} onChange={(e) => setAssunto(e.target.value)} /></Campo></div>
    <div style={{ marginTop: 10 }}><Campo rotulo="Mensagem (pode editar antes de enviar)"><textarea className="inp" rows={14} value={texto} onChange={(e) => setTexto(e.target.value)} /></Campo></div>
    <p className="peq mut">O WhatsApp abre com a mensagem pronta (sem número, você escolhe o contato). {ligado ? 'O e-mail sai na hora pelo servidor (Brevo), sem abrir nada.' : 'O e-mail abre no seu programa de e-mail (Gmail, Outlook) já preenchido. Para o e-mail sair sozinho, configure o Brevo no servidor.'}</p>
  </Modal>;
}

/** Página do proprietário: todos os links do DATACON com mensagens prontas. */
export function LinksDatacon() {
  const toast = useToast(), L = LINKS(); const [env, setEnv] = useState<Modelo | null>(null);
  const itens: [Modelo, string, string, string][] = [
    ['cadastro', 'Cadastro de empresas', L.cadastro, 'Para a empresa nova se cadastrar. O pedido aparece em Solicitações de empresas.'],
    ['sistema', 'Sistema DATACON', L.sistema, 'Entrada do administrador (e-mail) e de gerentes e vendedores (CPF).'],
    ['caixa', 'Portal do caixa', L.caixa, 'Entrada dos operadores de caixa (CPF), com a loja guardada no aparelho.'],
    ['aprovada', 'Boas-vindas (empresa aprovada)', L.sistema, 'Mensagem completa com o sistema, o portal do caixa e os primeiros passos.'],
  ];
  return <div className="col">
    <Topo titulo="Links e mensagens" sub="Todos os endereços do DATACON com mensagens prontas para mandar aos clientes pelo WhatsApp ou e-mail." />
    <StatusEmail />
    {itens.map(([m, t, url, d]) => <div key={m} className="card col">
      <div className="linha entre" style={{ flexWrap: 'wrap', gap: 8 }}><b><Link2 size={16} /> {t}</b>
        <div className="linha" style={{ gap: 8 }}>
          <button className="btn sec sm" onClick={() => navigator.clipboard.writeText(url).then(() => toast('Link copiado'))}><Copy size={14} /> Copiar link</button>
          <button className="btn sm" onClick={() => setEnv(m)}><MessageCircle size={14} /> Enviar mensagem</button>
        </div></div>
      <span className="mono peq" style={{ wordBreak: 'break-all' }}>{url}</span>
      <span className="peq mut">{d}</span>
    </div>)}
    {env && <EnviarMensagem modelo={env} aoFechar={() => setEnv(null)} />}
  </div>;
}

/** Situação do e-mail automático e os últimos envios. */
function StatusEmail() {
  const [st, setSt] = useState<any>(null);
  useEffect(() => { api('statusEmail').then(setSt).catch(() => null); }, []);
  if (!st) return null;
  if (!st.ligado) return <Aviso tipo="alerta">E-mail automático desligado. Para o DATACON mandar sozinho a confirmação de cadastro, a aprovação e a reprovação, configure o Brevo no servidor (BREVO_API_KEY e BREVO_REMETENTE).</Aviso>;
  return <div className="card col">
    <b>E-mail automático ligado</b>
    <span className="peq mut">Remetente: {st.remetente}. Saem sozinhos: confirmação de cadastro recebido (para a empresa), aviso de nova empresa (para você), boas-vindas ao aprovar e aviso ao reprovar.</span>
    {st.ultimos?.length ? <table className="tab"><thead><tr><th>Quando</th><th>Para</th><th>Assunto</th><th>Situação</th></tr></thead><tbody>
      {st.ultimos.map((e: any, i: number) => <tr key={i}><td className="peq">{new Date(e.em).toLocaleString('pt-BR')}</td><td className="peq">{e.para}</td><td className="peq">{e.assunto}</td><td className="peq">{e.ok ? 'Enviado' : 'Falhou: ' + (e.erro || '')}</td></tr>)}
    </tbody></table> : <span className="peq mut">Nenhum e-mail enviado ainda.</span>}
  </div>;
}
