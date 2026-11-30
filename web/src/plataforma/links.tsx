import { useState } from 'react';
import { Link2, MessageCircle, Mail, Copy } from 'lucide-react';
import { Topo, Modal, Campo, useToast, mascaraTel } from '../ui';

/** Endereços públicos do DATACON (o portal do caixa pode ter outro endereço: VITE_URL_CAIXA). */
export const LINKS = () => {
  const base = `${location.origin}${import.meta.env.BASE_URL}`;
  return {
    cadastro: `${base}cadastro`,
    sistema: base,
    caixa: String(import.meta.env.VITE_URL_CAIXA || `${location.origin}/datacon-caixa/`),
  };
};
export type Modelo = 'cadastro' | 'aprovada' | 'sistema' | 'caixa';
export type Destino = { nome?: string; empresa?: string; telefone?: string; email?: string };

/** Mensagens prontas (WhatsApp e e-mail). */
export function mensagem(m: Modelo, d: Destino = {}) {
  const L = LINKS(), ola = `Olá${d.nome ? ', ' + d.nome.split(' ')[0] : ''}!`;
  if (m === 'cadastro') return { assunto: 'Cadastro da sua empresa no DATACON', texto:
`${ola}

Segue o link para cadastrar a sua empresa no DATACON, o sistema de gestão da revenda (vendas, estoque, caixa, comissões e metas):
${L.cadastro}

Como fazer:
1. Abra o link e preencha os dados da empresa e do responsável (ele será o administrador do sistema).
2. Confirme o e-mail pelo link que chega na sua caixa de entrada.
3. Assim que aprovarmos o cadastro, você recebe a confirmação e já pode entrar.

Qualquer dúvida, é só responder esta mensagem.
Equipe DATACON` };
  if (m === 'aprovada') return { assunto: `Cadastro aprovado${d.empresa ? ' - ' + d.empresa : ''}: acesso ao DATACON`, texto:
`${ola}

O cadastro${d.empresa ? ' da ' + d.empresa : ' da sua empresa'} no DATACON foi aprovado. Seja bem-vindo(a)!

Sistema (administrador, gerentes e vendedores):
${L.sistema}
Entre com o seu e-mail${d.email ? ' (' + d.email + ')' : ''} e a senha que você criou no cadastro.

Portal do caixa:
${L.caixa}

Primeiros passos:
1. Cadastre as suas lojas (menu Lojas).
2. Em "Gerentes e vendedores", cadastre a equipe: o sistema gera o link de acesso de cada pessoa para enviar pelo WhatsApp.
3. Gerentes, vendedores e caixas entram com CPF e a senha criada pelo link.

Dica: no celular, abra o link e toque em "Adicionar à tela inicial" para usar como aplicativo.

Equipe DATACON` };
  if (m === 'caixa') return { assunto: 'Acesso ao portal do caixa DATACON', texto:
`${ola}

Este é o endereço do portal do caixa DATACON:
${L.caixa}

Entre com o seu CPF e a senha. No primeiro acesso, escolha a loja deste caixa: ela fica guardada no aparelho.

Equipe DATACON` };
  return { assunto: 'Acesso ao DATACON', texto:
`${ola}

Este é o endereço do DATACON:
${L.sistema}

Administrador entra com o e-mail; gerente e vendedor, com o CPF. Use a senha criada pelo link de acesso.
No celular, toque em "Adicionar à tela inicial" para usar como aplicativo.

Equipe DATACON` };
}
const soDig = (t?: string) => String(t || '').replace(/\D/g, '');
export const linkWhats = (tel: string, texto: string) => { const n = soDig(tel); return `https://wa.me/${n ? (n.length <= 11 ? '55' + n : n) : ''}?text=${encodeURIComponent(texto)}`; };
export const linkEmail = (email: string, assunto: string, texto: string) => `mailto:${encodeURIComponent(email || '')}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto)}`;

/** Janela de envio: mensagem pronta (dá para editar), WhatsApp e e-mail. */
export function EnviarMensagem({ modelo, destino = {}, aoFechar }: { modelo: Modelo; destino?: Destino; aoFechar: () => void }) {
  const toast = useToast(), m0 = mensagem(modelo, destino);
  const [tel, setTel] = useState(destino.telefone ? mascaraTel(destino.telefone) : ''), [email, setEmail] = useState(destino.email || '');
  const [assunto, setAssunto] = useState(m0.assunto), [texto, setTexto] = useState(m0.texto);
  return <Modal larga titulo="Enviar mensagem" aoFechar={aoFechar} rodape={<>
    <button className="btn sec" onClick={() => navigator.clipboard.writeText(texto).then(() => toast('Mensagem copiada'))}><Copy size={16} /> Copiar</button>
    <a className="btn sec" href={linkEmail(email, assunto, texto)} onClick={() => setTimeout(aoFechar, 300)}><Mail size={16} /> Enviar por e-mail</a>
    <a className="btn" href={linkWhats(tel, texto)} target="_blank" rel="noreferrer" onClick={() => setTimeout(aoFechar, 300)}><MessageCircle size={16} /> Enviar pelo WhatsApp</a>
  </>}>
    <div className="grade g2">
      <Campo rotulo="WhatsApp (com DDD)"><input className="inp" inputMode="tel" value={tel} onChange={(e) => setTel(mascaraTel(e.target.value))} placeholder="(45) 99999-9999" /></Campo>
      <Campo rotulo="E-mail"><input className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="empresa@email.com" /></Campo>
    </div>
    <div style={{ marginTop: 10 }}><Campo rotulo="Assunto do e-mail"><input className="inp" value={assunto} onChange={(e) => setAssunto(e.target.value)} /></Campo></div>
    <div style={{ marginTop: 10 }}><Campo rotulo="Mensagem (pode editar antes de enviar)"><textarea className="inp" rows={14} value={texto} onChange={(e) => setTexto(e.target.value)} /></Campo></div>
    <p className="peq mut">O WhatsApp abre com a mensagem pronta (sem número, você escolhe o contato). O e-mail abre no seu programa de e-mail (Gmail, Outlook) já preenchido.</p>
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
