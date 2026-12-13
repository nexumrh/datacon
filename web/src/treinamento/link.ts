/**
 * Página do treinamento por link com senha (SOLUTION, suporte técnico e Admin Master), sem login no sistema.
 * O Admin Master gera o código e a senha em Treinamentos; a pessoa abre esta página, digita os dois e faz os módulos.
 */
import { abrirPlayer, escolherVoz, vozEhFeminina, ModuloPub } from './player';

declare const __SERVIDOR__: string;
const SERVIDOR = (typeof __SERVIDOR__ !== 'undefined' ? __SERVIDOR__ : 'https://datacon.nexumrh1.workers.dev').replace(/\/$/, '');
const BASE = new URL('./', location.href).href;

async function chamar<T>(nome: string, data: Record<string, unknown>): Promise<T> {
  let r: Response;
  try { r = await fetch(`${SERVIDOR}/${nome}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) }); }
  catch { throw new Error('Sem conexão com o servidor. Verifique a internet e tente de novo.'); }
  const j = await r.json().catch(() => ({}));
  if (j?.error) throw new Error(j.error.message || 'Não foi possível concluir.');
  return j.result as T;
}
interface Sessao { codigo: string; token: string; nome: string; cursoNome: string; modulos: ModuloPub[]; progresso: { vistos?: Record<string, Record<string, number>>; modulos?: Record<string, { aprovado?: boolean; nota?: number }> } }
const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const raiz = () => document.getElementById('app')!;
let S: Sessao | null = null;

function telaEntrar(msg = '') {
  const q = new URLSearchParams(location.search), cod = q.get('codigo') || '';
  raiz().innerHTML = `<div class="cx"><div class="marca">DATACON <span>Treinamento</span></div>
    <h1>Entrar no treinamento</h1><p class="mut">Digite o código e a senha que você recebeu por e-mail ou mensagem.</p>
    <form id="f" class="col"><label>Código<input id="cod" autocomplete="off" placeholder="TR-XXXXXXXX" value="${esc(cod)}" required></label>
    <label>Senha<input id="sen" type="password" autocomplete="off" required></label>
    ${msg ? `<div class="erro">${esc(msg)}</div>` : ''}<button class="btn" id="ok">Entrar</button></form></div>`;
  if (cod) (document.getElementById('sen') as HTMLInputElement).focus();
  (document.getElementById('f') as HTMLFormElement).onsubmit = async (e) => {
    e.preventDefault();
    const b = document.getElementById('ok') as HTMLButtonElement; b.disabled = true; b.textContent = 'Entrando…';
    const codigo = (document.getElementById('cod') as HTMLInputElement).value.trim().toUpperCase(), senha = (document.getElementById('sen') as HTMLInputElement).value.trim();
    try {
      const r = await chamar<Omit<Sessao, 'codigo'>>('treinamentoLinkAbrir', { codigo, senha });
      S = { codigo, ...r };
      telaCurso();
    } catch (er: any) { telaEntrar(er.message); }
  };
}

function telaCurso(aviso = '') {
  if (!S) return telaEntrar();
  const s = S, feitos = s.modulos.filter((m) => s.progresso.modulos?.[m.id]?.aprovado).length;
  raiz().innerHTML = `<div class="cx larga"><div class="marca">DATACON <span>Treinamento</span></div>
    <h1>Olá, ${esc(s.nome)}</h1><p class="mut">${esc(s.cursoNome)}: ${feitos} de ${s.modulos.length} módulos concluídos. Cada tela do sistema é explicada com imagem, seta e voz, e cada módulo termina com uma prova curta.</p>
    ${aviso ? `<div class="ok">${esc(aviso)}</div>` : ''}<div id="voz"></div>
    ${s.modulos.map((m, k) => {
      const r = s.progresso.modulos?.[m.id], vistos = Object.keys(s.progresso.vistos?.[m.id] || {}).length;
      return `<div class="mod"><div><b>${k + 1}. ${esc(m.titulo)}</b><br><span class="mut">${r?.aprovado ? `Aprovado com nota ${esc(r.nota)}` : vistos ? `${Math.min(vistos, m.passos.length)} de ${m.passos.length} telas vistas` : `${m.passos.length} telas, com prova no final`}</span></div>
        <button class="btn ${r?.aprovado ? 'sec' : ''}" data-m="${esc(m.id)}">${r?.aprovado ? 'Rever' : vistos ? 'Continuar' : 'Começar'}</button></div>`;
    }).join('')}
    <p class="mut peq">As telas do treinamento são do DATACON com dados de exemplo.</p>
    <button class="btn sec" id="sair">Sair</button></div>`;
  void escolherVoz().then((v) => { const el = document.getElementById('voz'); if (el && (!v || !vozEhFeminina(v))) el.innerHTML = `<div class="aviso">${!v ? 'Este aparelho não tem voz em português: o texto aparece escrito. Para ouvir, abra no Edge ou no Chrome.' : 'Este aparelho não tem voz feminina em português. No Edge ou no Chrome a explicação sai com voz de mulher.'}</div>`; });
  document.getElementById('sair')!.onclick = () => { S = null; telaEntrar(); };
  document.querySelectorAll<HTMLButtonElement>('[data-m]').forEach((b) => (b.onclick = () => abrir(b.dataset.m!)));
}

function abrir(id: string) {
  const s = S!, m = s.modulos.find((x) => x.id === id)!, k = s.modulos.indexOf(m), prox = s.modulos.slice(k + 1).find((x) => !s.progresso.modulos?.[x.id]?.aprovado);
  abrirPlayer({
    modulo: m, baseVitrine: BASE, vistos: s.progresso.vistos?.[id] || {}, rotuloFim: prox ? `Começar: ${prox.titulo}` : 'Concluir',
    marcarPasso: async (passo) => { await chamar('treinamentoLinkPasso', { codigo: s.codigo, token: s.token, modulo: id, passo }); ((s.progresso.vistos ||= {})[id] ||= {})[passo] = Date.now(); },
    concluir: async (respostas) => {
      const r = await chamar<{ nota: number; aprovado: boolean; erradas: number[]; faltam: string[] }>('treinamentoLinkConcluir', { codigo: s.codigo, token: s.token, modulo: id, respostas });
      if (r.aprovado) (s.progresso.modulos ||= {})[id] = { aprovado: true, nota: r.nota };
      return { ...r, faltam: r.faltam.map((x) => s.modulos.find((y) => y.id === x)?.titulo || x) };
    },
    aoFechar: (res) => {
      const tudo = s.modulos.every((x) => s.progresso.modulos?.[x.id]?.aprovado);
      telaCurso(tudo ? 'Parabéns! Você concluiu todo o treinamento.' : '');
      if (res?.aprovado && prox) setTimeout(() => abrir(prox.id), 300);
    },
  });
}

telaEntrar();
