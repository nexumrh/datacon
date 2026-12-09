/**
 * Tutoriais guiados: o SOLUTION manda o tutorial no chat e o sistema da pessoa mostra, passo a passo,
 * onde tocar, com um destaque no ponto certo da tela. Cada passo pode abrir uma tela (rota) e apontar
 * para um item do menu, um botão (pelo texto) ou um elemento (seletor).
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

type Passo = { rota?: string; menu?: string; botao?: string; seletor?: string; titulo: string; texto: string };
export const TOURS: Record<string, { titulo: string; para: string; passos: Passo[] }> = {
  venda: { titulo: 'Como fazer uma venda', para: 'Vendedores e gerentes', passos: [
    { menu: '/app/vendas', titulo: 'Abra Vendas', texto: 'Toque em Vendas no menu da esquerda.' },
    { rota: '/app/vendas', seletor: 'main input, .conteudo input', titulo: 'Leia o produto', texto: 'Leia o código ou o IMEI do aparelho e dos acessórios (ou digite). Eles entram na venda.' },
    { rota: '/app/vendas', titulo: 'Cliente e pagamento', texto: 'Escolha o cliente e as formas de pagamento. Ao finalizar, aparece o comprovante para imprimir ou mandar ao cliente.' },
    { titulo: 'Pagamento no caixa', texto: 'A venda fica aguardando pagamento até o caixa receber. Sem pagamento em 1 hora, ela é cancelada sozinha e os produtos voltam ao estoque.' },
  ] },
  estoque: { titulo: 'Entrada de aparelhos', para: 'Gerentes e administradores', passos: [
    { menu: '/app/aparelhos', titulo: 'Estoque de aparelhos', texto: 'Toque em Estoque de aparelhos no menu.' },
    { rota: '/app/aparelhos', botao: 'Entrada', titulo: 'Entrada de aparelhos', texto: 'Toque em "Entrada de aparelhos" e leia o IMEI de cada aparelho. Cada um ganha código e etiqueta com QR Code.' },
  ] },
  acessorio: { titulo: 'Cadastrar capa, película ou acessório', para: 'Gerentes e administradores', passos: [
    { menu: '/app/acessorios', titulo: 'Acessórios', texto: 'Toque em Acessórios no menu.' },
    { rota: '/app/acessorios', botao: 'Novo', titulo: 'Novo acessório', texto: 'Toque em "Novo acessório", escolha o tipo (capa, película ou acessório), a categoria, o modelo, o custo e o preço.' },
  ] },
  usuario: { titulo: 'Cadastrar gerente ou vendedor', para: 'Administradores', passos: [
    { menu: '/app/usuarios', titulo: 'Gerentes e vendedores', texto: 'Toque em Gerentes e vendedores no menu.' },
    { rota: '/app/usuarios', botao: 'Cadastrar usuário', titulo: 'Cadastrar usuário', texto: 'Preencha nome, CPF, e-mail, telefone, perfil e lojas. A pessoa recebe a matrícula e o link para criar a senha por e-mail.' },
  ] },
  transferencia: { titulo: 'Transferir produtos entre lojas', para: 'Gerentes e administradores', passos: [
    { menu: '/app/transferencias', titulo: 'Transferências', texto: 'Toque em Transferências no menu.' },
    { rota: '/app/transferencias', botao: 'Nova', titulo: 'Nova transferência', texto: 'Escolha a loja de origem, a de destino e os itens. Imprima o romaneio (PDF) e mande junto com os produtos.' },
    { titulo: 'Conferência', texto: 'A loja que recebe confere item por item no sistema. Falta ou sobra fica registrada.' },
  ] },
  garantia: { titulo: 'Guia de garantia', para: 'Todos', passos: [
    { menu: '/app/garantias', titulo: 'Garantias e assistência', texto: 'Toque em Garantias e assistência no menu.' },
    { rota: '/app/garantias', botao: 'Guia de garantia', titulo: 'Guia de garantia', texto: 'Informe o número da venda e gere a guia em PDF com a logo da loja. Ela também sai pelo comprovante da venda.' },
  ] },
  sininho: { titulo: 'Notificações', para: 'Todos', passos: [
    { seletor: '.sino-bt', titulo: 'O sininho', texto: 'As notificações ficam aqui. O número vermelho mostra as novas; ao abrir, elas são marcadas como lidas.' },
  ] },
  solution: { titulo: 'Falar com o SOLUTION', para: 'Todos', passos: [
    { seletor: '.dc-chat-b', titulo: 'Atendimento', texto: 'O botão redondo no canto abre o chat do SOLUTION. Lá você consulta uma ordem, pede cancelamento e fala com um atendente.' },
  ] },
  clientes: { titulo: 'Cadastro de cliente', para: 'Gerentes e administradores', passos: [
    { menu: '/app/clientes', titulo: 'Clientes', texto: 'Toque em Clientes no menu.' },
    { rota: '/app/clientes', botao: 'Novo cliente', titulo: 'Novo cliente', texto: 'Informe nome, CPF e telefone. Por segurança, não mande dados de clientes no chat.' },
  ] },
  inventario: { titulo: 'Inventário (contagem)', para: 'Gerentes e administradores', passos: [
    { menu: '/app/inventario', titulo: 'Inventário', texto: 'Toque em Inventário no menu.' },
    { rota: '/app/inventario', titulo: 'Contagem', texto: 'Abra a contagem da loja e leia todos os aparelhos pelo bipe. Ao finalizar aparecem as diferenças.' },
  ] },
};
export const iniciarTour = (k: string) => window.dispatchEvent(new CustomEvent('dc-tour', { detail: k }));

function achar(p: Passo): HTMLElement | null {
  if (p.menu) return document.querySelector(`a.item[href$="${p.menu}"]`) as HTMLElement | null;
  if (p.seletor) { for (const s of p.seletor.split(',')) { const e = document.querySelector(s.trim()) as HTMLElement | null; if (e && e.offsetParent !== null) return e; } return null; }
  if (p.botao) return ([...document.querySelectorAll('button, a.btn')] as HTMLElement[]).find((b) => b.offsetParent !== null && (b.textContent || '').trim().toLowerCase().startsWith(p.botao!.toLowerCase())) || null;
  return null;
}

/** Fica montado na casca do sistema da empresa e roda o tutorial pedido. */
export function TourGuiado() {
  const nav = useNavigate(), [k, setK] = useState<string | null>(null), [i, setI] = useState(0), [ret, setRet] = useState<DOMRect | null>(null);
  useEffect(() => { const f = (e: any) => { if (TOURS[e.detail]) { setK(e.detail); setI(0); } }; window.addEventListener('dc-tour', f); return () => window.removeEventListener('dc-tour', f); }, []);
  const t = k ? TOURS[k] : null, p = t?.passos[i];
  useEffect(() => {
    if (!p) return;
    if (p.rota && !location.pathname.endsWith(p.rota)) nav(p.rota);
    let n = 0; const tick = () => { const el = achar(p); if (el) { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); setTimeout(() => setRet(el.getBoundingClientRect()), 250); } else if (n++ < 12) setTimeout(tick, 250); else setRet(null); };
    setRet(null); tick();
    const re = () => { const el = achar(p); setRet(el ? el.getBoundingClientRect() : null); };
    window.addEventListener('resize', re); return () => window.removeEventListener('resize', re);
  }, [k, i]);
  if (!t || !p) return null;
  const fim = () => { setK(null); setRet(null); };
  const ultimo = i === t.passos.length - 1, pad = 6;
  const cardTop = ret ? Math.min(window.innerHeight - 200, ret.bottom + 14) : window.innerHeight / 2 - 90;
  const cardLeft = ret ? Math.max(12, Math.min(window.innerWidth - 352, ret.left)) : window.innerWidth / 2 - 170;
  return <div className="tour" role="dialog" aria-label={`Tutorial: ${t.titulo}`}>
    {ret ? <div className="tour-foco" style={{ top: ret.top - pad, left: ret.left - pad, width: ret.width + pad * 2, height: ret.height + pad * 2 }} /> : <div className="tour-fundo" />}
    <div className="tour-card" style={{ top: cardTop, left: cardLeft }}>
      <div className="tour-top"><span>Tutorial · {t.titulo}</span><b>{i + 1}/{t.passos.length}</b></div>
      <h3>{p.titulo}</h3><p>{p.texto}</p>
      <div className="tour-pts">{t.passos.map((_, n) => <i key={n} className={n === i ? 'on' : ''} />)}</div>
      <div className="tour-bts"><button className="btn sec sm" onClick={fim}>Sair</button>{i > 0 && <button className="btn sec sm" onClick={() => setI(i - 1)}>Voltar</button>}<button className="btn sm" onClick={() => (ultimo ? fim() : setI(i + 1))}>{ultimo ? 'Concluir' : 'Próximo'}</button></div>
    </div></div>;
}
