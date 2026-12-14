/**
 * Player do treinamento do DATACON (sem React: serve ao portal, ao DATACON CAIXA e à página do link).
 * Mostra a tela de verdade do sistema numa cópia de demonstração (vitrine) com dados de exemplo,
 * aponta com seta e moldura o que está sendo explicado e lê a explicação com voz feminina em português.
 * No fim de cada módulo vem a prova, corrigida no servidor.
 */

export interface PassoPub { id: string; titulo: string; texto: string; tela?: string; cliques?: string[]; alvo?: string }
export interface ModuloPub { id: string; titulo: string; descricao: string; vitrine: string; versao: number; passos: PassoPub[]; quiz: { p: string; o: string[] }[] }
export interface ResultadoProva { nota: number; aprovado: boolean; erradas: number[]; faltam?: string[]; vendasLiberadas?: boolean }

export interface OpcoesPlayer {
  modulo: ModuloPub;
  /** Endereço base das vitrines, terminado em barra (ex.: https://nexumrh.github.io/TREINAMENTO-DATACON/). */
  baseVitrine: string;
  vistos?: Record<string, number>;
  marcarPasso: (passo: string) => Promise<unknown>;
  concluir: (respostas: number[]) => Promise<ResultadoProva>;
  /** Fechou o player; resultado só quando passou na prova. */
  aoFechar: (r?: ResultadoProva) => void;
  /** Texto do botão depois de aprovado (ex.: "Próximo módulo"). */
  rotuloFim?: string;
}

const NEUTRA: Record<string, string> = { master: '/plataforma/seguranca', suporte: '/plataforma' };
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const W = 1280, H = 800;

/* ------------------------------------------------------------ voz */

let vozEscolhida: SpeechSynthesisVoice | null | undefined;
const MASCULINAS = /daniel|antonio|antônio|felipe|ricardo|fabio|fábio|humberto|julio|júlio|donato|valerio|nicolau|male|masculin/i;
function vozes(): Promise<SpeechSynthesisVoice[]> {
  const ss = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
  if (!ss) return Promise.resolve([]);
  const v = ss.getVoices(); if (v.length) return Promise.resolve(v);
  return new Promise((r) => { const t = setTimeout(() => r(ss.getVoices()), 1500); ss.onvoiceschanged = () => { clearTimeout(t); r(ss.getVoices()); }; });
}
/** Voz feminina natural em português do Brasil: Francisca e Thalita (Edge), Google (Chrome), Luciana (Apple). */
export async function escolherVoz(): Promise<SpeechSynthesisVoice | null> {
  if (vozEscolhida !== undefined) return vozEscolhida;
  const v = await vozes(), pt = v.filter((x) => /^pt[-_]BR/i.test(x.lang) || /portugu[eê]s.*brasil/i.test(x.name));
  const pref = [/francisca.*(natural|online)/i, /thalita.*(natural|online)/i, /google portugu[eê]s do brasil/i, /luciana/i, /francisca/i, /thalita/i, /maria/i, /vit[oó]ria|fernanda|camila|leticia|letícia|raquel|joana/i];
  for (const re of pref) { const x = pt.find((y) => re.test(y.name)); if (x) return (vozEscolhida = x); }
  vozEscolhida = pt.find((x) => !MASCULINAS.test(x.name)) || pt[0] || v.find((x) => /^pt/i.test(x.lang)) || null;
  return vozEscolhida;
}
export const vozEhFeminina = (v: SpeechSynthesisVoice | null) => !!v && !MASCULINAS.test(v.name);

/* ------------------------------------------------------------ voz gravada
 * A mesma voz humana do treinamento da NexumCell: voz neural feminina (Thalita) gravada em mp3 pelo site do treinamento
 * (audio/<modulo>-<passo>.mp3 e audio/versao.json, gerados no GitHub sem custo). A voz do aparelho não é usada: sem o áudio, a tela mostra o texto e um aviso. */
type ListaAudios = Record<string, { h: string; texto: string }>;
const _audios: Record<string, Promise<ListaAudios>> = {};
/** Lista dos áudios gravados. Só guarda quando veio certa: se falhou (sem internet, site ainda publicando), tenta de novo na próxima tela. */
export function carregarAudios(base: string): Promise<ListaAudios> {
  const p = (_audios[base] ||= fetch(base + 'versao.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('sem lista'))))
    .then((j) => (j && typeof j === 'object' && Object.keys(j).length ? (j as ListaAudios) : Promise.reject(new Error('lista vazia')))));
  return p.catch(() => { if (_audios[base] === p) delete _audios[base]; return {} as ListaAudios; });
}

/* Um só tocador para todo o treinamento. iPhone e alguns navegadores só tocam som que começou num toque da pessoa:
 * no primeiro toque em qualquer lugar ele toca um silêncio curto e fica liberado para as telas seguintes. */
let somUnico: HTMLAudioElement | null = null, somLiberado = false, urlSilencio = '';
function silencio(): string {
  if (urlSilencio) return urlSilencio;
  const n = 1600, b = new Uint8Array(44 + n), v = new DataView(b.buffer), txt = (o: number, t: string) => { for (let k = 0; k < t.length; k++) b[o + k] = t.charCodeAt(k); };
  txt(0, 'RIFF'); v.setUint32(4, 36 + n, true); txt(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); txt(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
  return (urlSilencio = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })));
}
function tocador(): HTMLAudioElement { return (somUnico ||= new Audio()); }
/** Chamada num toque da pessoa: deixa o tocador liberado para tocar sozinho depois. */
export function liberarSom() {
  if (somLiberado || typeof Audio === 'undefined') return;
  const a = tocador(); if (a.src && !a.paused) { somLiberado = true; return; }
  try {
    a.src = silencio(); somLiberado = true;
    const r = a.play(); r?.then(() => { if (a.src === urlSilencio) a.pause(); }).catch((e) => { if (e?.name === 'NotAllowedError') somLiberado = false; });
  } catch { somLiberado = false; }
}
if (typeof document !== 'undefined') for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) document.addEventListener(ev, liberarSom, { capture: true, passive: true });

/** Texto lido em cada passo (o mesmo que gera o áudio gravado). */
export const textoFalado = (ps: { titulo: string; texto: string }) => ps.titulo + '. ' + ps.texto;
export const FRASE_PROVA = 'Hora da prova. Leia cada pergunta e escolha a resposta certa.';
export const FRASE_APROVADO = 'Parabéns! Você foi aprovado. Você concluiu o treinamento. A venda está liberada para você.';
export const FRASE_MODULO = 'Parabéns! Você foi aprovado. Módulo concluído.';

/* ------------------------------------------------------------ estilo */

const CSS = `
.trn{position:fixed;inset:0;z-index:2147483000;background:#0B1F3A;display:flex;flex-direction:column;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0F172A}
.trn *{box-sizing:border-box}
.trn-topo{display:flex;align-items:center;gap:12px;padding:10px 16px;color:#fff}
.trn-topo b{font-size:15px}.trn-topo span{font-size:13px;opacity:.75}
.trn-barra{flex:1;height:6px;background:rgba(255,255,255,.15);border-radius:6px;overflow:hidden;min-width:60px}
.trn-barra i{display:block;height:100%;background:#22C55E;transition:width .3s}
.trn-x{background:rgba(255,255,255,.12);color:#fff;border:0;border-radius:8px;padding:8px 12px;font-size:13px;cursor:pointer}
.trn-palco{flex:1;position:relative;overflow:hidden;min-height:0}
.trn-tela{position:absolute;left:50%;top:50%;width:${W}px;height:${H}px;transform-origin:center center;background:#fff;border-radius:10px;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.4)}
.trn-tela iframe{width:100%;height:100%;border:0;pointer-events:none;background:#fff}
.trn-camada{position:absolute;inset:0;pointer-events:none}
.trn-caixa{position:absolute;border:4px solid #F59E0B;border-radius:10px;box-shadow:0 0 0 9999px rgba(15,23,42,.38),0 0 22px 4px rgba(245,158,11,.75);transition:all .35s;animation:trnPulso 1.4s ease-in-out infinite}
@keyframes trnPulso{50%{box-shadow:0 0 0 9999px rgba(15,23,42,.38),0 0 34px 10px rgba(245,158,11,.95)}}
.trn-seta{position:absolute;width:120px;height:60px;transition:all .35s;filter:drop-shadow(0 3px 6px rgba(0,0,0,.45))}
.trn-carregando{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.85);font-size:22px;color:#334155}
.trn-cartao{background:#fff;margin:0 12px 12px;border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:8px;max-height:42vh;overflow:auto}
.trn-cartao h3{margin:0;font-size:18px;color:#0B1F3A}
.trn-cartao p{margin:0;font-size:15px;line-height:1.5;color:#1E293B}
.trn-botoes{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;align-items:center}
.trn-b{border:0;border-radius:8px;padding:10px 16px;font-size:14px;font-weight:600;cursor:pointer;background:#E2E8F0;color:#0F172A}
.trn-b.pri{background:#1D4ED8;color:#fff}.trn-b.ok{background:#15803D;color:#fff}
.trn-b:disabled{opacity:.45;cursor:default}
.trn-aviso{font-size:12px;color:#64748B;margin-right:auto}
.trn-prova{flex:1;overflow:auto;padding:16px;display:flex;justify-content:center}
.trn-prova>div{background:#fff;border-radius:12px;padding:20px;max-width:760px;width:100%;display:flex;flex-direction:column;gap:14px;height:max-content}
.trn-q{border:1px solid #E2E8F0;border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:6px}
.trn-q.errada{border-color:#DC2626;background:#FEF2F2}
.trn-q b{font-size:15px}.trn-q label{display:flex;gap:8px;align-items:flex-start;font-size:14px;cursor:pointer;padding:4px 0}
.trn-res{font-size:20px;font-weight:700}.trn-erro{color:#B91C1C;font-size:14px}
@media (max-width:700px){.trn-cartao p{font-size:14px}.trn-b{padding:9px 12px}}
`;
function estilo() {
  if (document.getElementById('trn-estilo')) return;
  const s = document.createElement('style'); s.id = 'trn-estilo'; s.textContent = CSS; document.head.appendChild(s);
}
const el = (tag: string, cls = '', html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

/* ------------------------------------------------------------ achar elementos na vitrine */

function visivel(e: Element) { const r = (e as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; }
const texto = (e: Element) => (e.textContent || '').replace(/\s+/g, ' ').trim();
export function achar(doc: Document, sel: string): HTMLElement | null {
  const [tipo, ...resto] = sel.split(':'), v = resto.join(':');
  if (tipo === 'css') return ([...doc.querySelectorAll(v)].find(visivel) as HTMLElement) || null;
  if (tipo === 'menu') return ([...doc.querySelectorAll('aside a, nav a')].find((a) => texto(a) === v && visivel(a)) as HTMLElement) || null;
  if (tipo === 'texto') {
    const cand = [...doc.querySelectorAll('button, a, [role="tab"], h1, h2, h3, h4, th, td, label, summary, b, strong, span, div, li')]
      .filter((e) => visivel(e) && texto(e).startsWith(v));
    if (!cand.length) return null;
    const pri = (e: Element) => (/^(BUTTON|A)$/.test(e.tagName) ? 0 : /^(TD|H\d|TH|LABEL)$/.test(e.tagName) ? 1 : 2);
    // o mais específico: prioridade do tipo, texto mais próximo do procurado e sem filho que também combine
    cand.sort((a, b) => pri(a) - pri(b) || texto(a).length - texto(b).length || (a.contains(b) ? 1 : b.contains(a) ? -1 : 0));
    return cand[0] as HTMLElement;
  }
  return null;
}
async function esperarAchar(doc: () => Document | null, sel: string, ms = 2500) {
  const fim = Date.now() + ms;
  for (;;) { const d = doc(); const e = d && achar(d, sel); if (e || Date.now() > fim) return e || null; await espera(120); }
}
function digitar(d: Document, sel: string) {
  const i = sel.indexOf('='), alvo = d.querySelector(sel.slice(0, i)) as HTMLInputElement | null; if (!alvo) return false;
  const w = d.defaultView as any, proto = alvo.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(alvo, sel.slice(i + 1));
  alvo.dispatchEvent(new w.Event('input', { bubbles: true })); alvo.dispatchEvent(new w.Event('change', { bubbles: true }));
  return true;
}

/* ------------------------------------------------------------ player */

export function abrirPlayer(o: OpcoesPlayer) {
  estilo();
  const m = o.modulo, vistos = { ...(o.vistos || {}) };
  let i = Math.max(0, m.passos.findIndex((p) => !vistos[p.id])); if (i < 0) i = 0;
  let falando = false, pausado = false, mudo = false, encerrado = false, liberaEm = 0, ticket = 0;
  // avança sozinho quando a voz termina (dá para desligar); com Pausar, não avança
  let automatico = true, fala = 0, audio: HTMLAudioElement | null = null, tAuto: ReturnType<typeof setTimeout> | undefined, tVigia: ReturnType<typeof setTimeout> | undefined;
  let aoTerminar: (() => void) | null = null, avancarAtual: (() => void) | null = null;
  const AUDIO = o.baseVitrine + 'audio/'; void carregarAudios(AUDIO);

  const raiz = el('div', 'trn'); raiz.setAttribute('role', 'dialog'); raiz.setAttribute('aria-label', 'Treinamento ' + m.titulo);
  const topo = el('div', 'trn-topo');
  const titulo = el('div', '', `<b>${esc(m.titulo)}</b><br><span></span>`);
  const barra = el('div', 'trn-barra', '<i></i>');
  const bMudo = el('button', 'trn-x', 'Som ligado') as HTMLButtonElement;
  const bAuto = el('button', 'trn-x', 'Passar sozinho: ligado') as HTMLButtonElement;
  const bSair = el('button', 'trn-x', 'Sair do treinamento') as HTMLButtonElement;
  topo.append(titulo, barra, bAuto, bMudo, bSair);
  const palco = el('div', 'trn-palco'), tela = el('div', 'trn-tela'), frame = document.createElement('iframe');
  frame.title = 'Tela do sistema (demonstração)'; frame.setAttribute('tabindex', '-1'); frame.setAttribute('aria-hidden', 'true');
  const camada = el('div', 'trn-camada'), caixa = el('div', 'trn-caixa'), seta = el('div', 'trn-seta');
  seta.innerHTML = '<svg viewBox="0 0 120 60" width="120" height="60"><path d="M4 30 H86" stroke="#F59E0B" stroke-width="12" stroke-linecap="round"/><path d="M76 8 L116 30 L76 52 Z" fill="#F59E0B"/></svg>';
  const carregando = el('div', 'trn-carregando', 'Abrindo a tela do sistema…');
  camada.append(caixa, seta); tela.append(frame, camada, carregando); palco.append(tela);
  const cartao = el('div', 'trn-cartao');
  const h = el('h3'), p = el('p');
  const botoes = el('div', 'trn-botoes'), aviso = el('span', 'trn-aviso');
  const bVoltar = el('button', 'trn-b', 'Voltar') as HTMLButtonElement, bOuvir = el('button', 'trn-b', 'Ouvir de novo') as HTMLButtonElement;
  const bPausa = el('button', 'trn-b', 'Pausar') as HTMLButtonElement, bProx = el('button', 'trn-b pri', 'Próximo') as HTMLButtonElement;
  botoes.append(aviso, bVoltar, bOuvir, bPausa, bProx); cartao.append(h, p, botoes);
  raiz.append(topo, palco, cartao); document.body.appendChild(raiz);
  const antesOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';

  const ajustar = () => { const r = palco.getBoundingClientRect(); const k = Math.min((r.width - 16) / W, (r.height - 16) / H, 1); tela.style.transform = `translate(-50%,-50%) scale(${Math.max(k, 0.1)})`; };
  ajustar(); const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(ajustar) : null; ro?.observe(palco); addEventListener('resize', ajustar);

  liberarSom();

  /* ---- vitrine ---- */
  const caixaVit = m.vitrine === 'caixa', base = o.baseVitrine + 'vitrine/' + m.vitrine + '/';
  let pronta: Promise<void> | null = null;
  const doc = () => { try { return frame.contentDocument; } catch { return null; } };
  const win = () => frame.contentWindow as (Window & typeof globalThis) | null;
  function carregar() {
    pronta = new Promise<void>((ok) => {
      frame.onload = async () => { const fim = Date.now() + 15000; while (Date.now() < fim) { const d = doc(); if (d && d.querySelector(caixaVit ? '.lateral' : 'aside, main, .cs-nav')) break; await espera(150); } ok(); };
      frame.src = base;
    });
    return pronta;
  }
  const quebrou = () => { const d = doc(); return !d || !d.querySelector(caixaVit ? '.lateral' : 'aside, main, .cs-nav'); };
  const caminho = (rota: string) => new URL(base).pathname.replace(/\/$/, '') + rota;
  async function irPara(rota: string, reiniciar: boolean) {
    const w = win(); if (!w) return;
    if (reiniciar || w.location.pathname !== caminho(rota)) {
      if (reiniciar) { w.history.pushState({}, '', caminho(NEUTRA[m.vitrine] || '/app/conta')); w.dispatchEvent(new w.PopStateEvent('popstate')); await espera(180); }
      w.history.pushState({}, '', caminho(rota)); w.dispatchEvent(new w.PopStateEvent('popstate'));
    }
  }
  async function fecharJanelas() {
    for (let k = 0; k < 4; k++) {
      const d = doc(); if (!d) return;
      const x = [...d.querySelectorAll('.modal button.x, .modal [aria-label="Fechar"], .mf-menu')].find(visivel) as HTMLElement | undefined;
      if (!x) return;
      if (x.classList.contains('mf-menu')) d.dispatchEvent(new (win() as any).MouseEvent('mousedown', { bubbles: true })); else x.click();
      d.dispatchEvent(new (win() as any).KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await espera(150);
    }
  }
  async function montarTela(ps: PassoPub, meu: number) {
    if (!pronta) await carregar(); else await pronta;
    if (meu !== ticket) return;
    await fecharJanelas();
    const tl = ps.tela || '';
    if (tl.startsWith('aba:')) { const b = await esperarAchar(doc, `css:.lateral [data-aba="${tl.slice(4)}"]`, 1500); b?.click(); }
    else if (tl) await irPara(tl, !!ps.cliques?.length);
    await espera(450);
    if (quebrou()) { await carregar(); if (meu !== ticket) return; if (tl && !tl.startsWith('aba:')) await irPara(tl, false); await espera(500); }
    for (const c of ps.cliques || []) {
      if (meu !== ticket) return;
      const d = doc(); if (!d) return;
      if (c.startsWith('digitar:')) { if (!digitar(d, c.slice(8))) break; await espera(250); continue; }
      const alvo = await esperarAchar(doc, c, 1800);
      if (!alvo) break; // a tela de exemplo não tem esse botão: mostra até onde chegou
      alvo.click(); await espera(450);
    }
  }
  function apontar(ps: PassoPub) {
    const d = doc(); const a = ps.alvo && d ? achar(d, ps.alvo) : null;
    if (!a) { caixa.style.display = 'none'; seta.style.display = 'none'; return; }
    try { a.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch { /* ok */ }
    requestAnimationFrame(() => {
      const r = a.getBoundingClientRect(), pad = 6;
      const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad), w = Math.min(W - x - 4, r.width + pad * 2), hh = Math.min(H - y - 4, r.height + pad * 2);
      Object.assign(caixa.style, { display: 'block', left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px' });
      // seta do lado com mais espaço, apontando para o meio da moldura
      const cy = y + hh / 2, cx = x + w / 2; let sx: number, sy: number, ang: number;
      if (x > 140) { sx = x - 124; sy = cy - 30; ang = 0; }
      else if (W - (x + w) > 140) { sx = x + w + 4; sy = cy - 30; ang = 180; }
      else if (y > 90) { sx = cx - 60; sy = y - 92; ang = 90; }
      else { sx = cx - 60; sy = y + hh + 32; ang = -90; }
      Object.assign(seta.style, { display: 'block', left: sx + 'px', top: sy + 'px', transform: `rotate(${ang}deg)` });
    });
  }

  /* ---- voz ---- */
  function calar() {
    fala++; clearTimeout(tVigia); aoTerminar = null;
    if (audio) { audio.onended = null; audio.onerror = null; try { audio.pause(); } catch { /* ok */ } audio = null; }
    falando = false;
  }
  /** Toca a voz gravada da tela e chama aoFim quando termina. Nunca usa a voz do aparelho (soa robótica):
   *  se o navegador barrar o som, pede um toque em Ouvir; se o áudio não existir ou não carregar, avisa e conta o tempo de leitura. */
  async function falar(t: string, id: string | null, aoFim?: () => void) {
    calar(); const meu = fala;
    const fim = () => { if (meu !== fala) return; clearTimeout(tVigia); audio = null; falando = false; aoTerminar = null; bPausa.textContent = 'Pausar'; aoFim?.(); };
    aoTerminar = aoFim || null; pausado = false; bPausa.textContent = 'Pausar'; aviso.textContent = ''; bOuvir.textContent = 'Ouvir de novo'; bOuvir.classList.remove('pri');
    const leitura = Math.max(5000, t.length * 65);
    // sem som: conta o tempo de leitura; pausado, espera
    const vigiar = (ms: number) => { clearTimeout(tVigia); tVigia = setTimeout(() => { if (meu !== fala) return; if (pausado) vigiar(1000); else fim(); }, ms); };
    if (mudo) { falando = true; vigiar(leitura); return; }
    falando = true;
    const lista = id ? await carregarAudios(AUDIO) : {};
    if (meu !== fala) return;
    const semAudio = (msg: string) => { if (meu !== fala) return; audio = null; aviso.textContent = msg; vigiar(leitura); };
    const a = id ? lista[id] : undefined;
    if (!a || a.texto !== t) { semAudio(Object.keys(lista).length ? 'Esta tela está sem áudio: leia o texto.' : 'O áudio não carregou: leia o texto ou toque em Ouvir de novo.'); return; }
    const au = tocador(); audio = au;
    const falhou = () => { if (audio === au && meu === fala) semAudio('O áudio não carregou: leia o texto ou toque em Ouvir de novo.'); };
    const barrado = () => {
      if (audio !== au || meu !== fala) return;
      somLiberado = false; falando = false; aviso.textContent = 'Toque em Ouvir para escutar a explicação.'; bOuvir.textContent = 'Ouvir'; bOuvir.classList.add('pri');
    };
    au.onended = fim; au.onerror = falhou; au.src = AUDIO + id + '.mp3?h=' + a.h;
    // vigia: se o áudio parar de andar sem avisar que terminou (travou carregando), segue em frente
    let ultimo = -1;
    const vigiarAudio = (ms: number) => {
      clearTimeout(tVigia);
      tVigia = setTimeout(() => {
        if (meu !== fala || audio !== au) return;
        if (pausado) return vigiarAudio(1000);
        if (!au.ended && au.currentTime > ultimo + 0.2) { ultimo = au.currentTime; return vigiarAudio(3000); }
        fim();
      }, ms);
    };
    vigiarAudio(Math.max(8000, leitura));
    au.play().then(() => { if (audio === au) somLiberado = true; }).catch((e) => (e?.name === 'NotAllowedError' ? (clearTimeout(tVigia), barrado()) : e?.name === 'AbortError' ? null : falhou()));
  }
  function pausar() {
    pausado = true; bPausa.textContent = 'Continuar'; clearTimeout(tAuto);
    audio?.pause();
  }
  function continuar() {
    pausado = false; bPausa.textContent = 'Pausar';
    if (audio) void audio.play().catch(() => null);
    if (!falando && avancoPendente) avancoPendente();
  }
  let avancoPendente: (() => void) | null = null;

  /* ---- passos ---- */
  function travaProximo() {
    const falta = liberaEm - Date.now();
    bProx.disabled = falta > 0;
    if (falta > 0) setTimeout(travaProximo, falta + 30);
  }
  async function mostrar(n: number) {
    i = n; const ps = m.passos[i], meu = ++ticket;
    (titulo.querySelector('span') as HTMLElement).textContent = `Tela ${i + 1} de ${m.passos.length}`;
    (barra.firstElementChild as HTMLElement).style.width = `${Math.round((i / m.passos.length) * 100)}%`;
    h.textContent = ps.titulo; p.textContent = ps.texto;
    bVoltar.disabled = i === 0; bProx.textContent = i === m.passos.length - 1 ? 'Ir para a prova' : 'Próximo';
    liberaEm = Date.now() + (vistos[ps.id] ? 800 : 3200); travaProximo();
    caixa.style.display = 'none'; seta.style.display = 'none'; carregando.style.display = 'flex';
    clearTimeout(tAuto); avancoPendente = null;
    const t0 = Date.now(), txt = textoFalado(ps); let falou = false, montou = false;
    const avancar = () => {
      if (meu !== ticket || encerrado || !falou || !montou) return;
      avancoPendente = avancar; if (!automatico || pausado) return;
      clearTimeout(tAuto);
      tAuto = setTimeout(() => {
        if (meu !== ticket || encerrado || !automatico || pausado) return;
        avancoPendente = null;
        if (i < m.passos.length - 1) void mostrar(i + 1); else prova();
      }, Math.max(1500, liberaEm - Date.now(), t0 + txt.length * 45 - Date.now()));
    };
    avancarAtual = () => { falou = true; avancar(); };
    void falar(txt, m.id + '-' + ps.id, avancarAtual);
    if (!vistos[ps.id]) { vistos[ps.id] = Date.now(); o.marcarPasso(ps.id).catch(() => { delete vistos[ps.id]; }); }
    try { await Promise.race([montarTela(ps, meu), espera(20000)]); } catch { /* a tela de exemplo falhou: a explicação continua */ }
    if (meu !== ticket) return;
    carregando.style.display = 'none'; apontar(ps);
    montou = true; avancar();
  }
  bVoltar.onclick = () => { if (i > 0) void mostrar(i - 1); };
  bProx.onclick = () => { if (bProx.disabled) return; if (i < m.passos.length - 1) void mostrar(i + 1); else prova(); };
  bOuvir.onclick = () => { const ps = m.passos[i], volta = avancarAtual; clearTimeout(tAuto); void falar(textoFalado(ps), m.id + '-' + ps.id, () => { volta?.(); }); };
  bPausa.onclick = () => { if (pausado) continuar(); else pausar(); };
  bMudo.onclick = () => {
    mudo = !mudo; bMudo.textContent = mudo ? 'Som desligado' : 'Som ligado';
    if (mudo && falando) { const f = aoTerminar; calar(); if (f) setTimeout(f, 2500); }
  };
  bAuto.onclick = () => {
    automatico = !automatico; bAuto.textContent = 'Passar sozinho: ' + (automatico ? 'ligado' : 'desligado');
    if (!automatico) clearTimeout(tAuto); else if (!falando && avancoPendente) avancoPendente();
  };
  const fechar = (r?: ResultadoProva) => {
    if (encerrado) return; encerrado = true; ticket++; clearTimeout(tAuto); calar(); ro?.disconnect(); removeEventListener('resize', ajustar);
    removeEventListener('keydown', teclas); raiz.remove(); document.body.style.overflow = antesOverflow; o.aoFechar(r);
  };
  bSair.onclick = () => fechar();
  const teclas = (e: KeyboardEvent) => { if (raiz.contains(document.activeElement) || document.activeElement === document.body) { if (e.key === 'ArrowRight' && !bProx.disabled) bProx.click(); if (e.key === 'ArrowLeft') bVoltar.click(); } };
  addEventListener('keydown', teclas);

  /* ---- prova ---- */
  function prova(erradas: number[] = [], escolhidas: number[] = []) {
    ticket++; clearTimeout(tAuto); avancoPendente = null; calar();
    palco.style.display = 'none'; cartao.style.display = 'none';
    (barra.firstElementChild as HTMLElement).style.width = '100%';
    (titulo.querySelector('span') as HTMLElement).textContent = 'Prova do módulo';
    const area = el('div', 'trn-prova'), caixaP = el('div');
    caixaP.innerHTML = `<h3 style="margin:0">Prova: ${esc(m.titulo)}</h3><p style="margin:0;color:#475569">Responda as ${m.quiz.length} perguntas. Para passar, acerte pelo menos 70%.</p>`;
    const resp: number[] = [...escolhidas];
    m.quiz.forEach((q, k) => {
      const d = el('div', 'trn-q' + (erradas.includes(k) ? ' errada' : ''));
      d.innerHTML = `<b>${k + 1}. ${esc(q.p)}</b>` + q.o.map((op, j) => `<label><input type="radio" name="trn-q${k}" value="${j}" ${resp[k] === j ? 'checked' : ''}> <span>${esc(op)}</span></label>`).join('');
      d.querySelectorAll('input').forEach((r) => r.addEventListener('change', () => { resp[k] = Number((r as HTMLInputElement).value); }));
      caixaP.append(d);
    });
    const msg = el('div', 'trn-erro'); if (erradas.length) msg.textContent = `Você errou ${erradas.length} pergunta(s), marcadas em vermelho. Reveja as telas ou tente de novo.`;
    const bt = el('div', 'trn-botoes'), bRever = el('button', 'trn-b', 'Rever as telas') as HTMLButtonElement, bEnviar = el('button', 'trn-b pri', 'Enviar respostas') as HTMLButtonElement;
    bt.append(bRever, bEnviar); caixaP.append(msg, bt); area.append(caixaP); raiz.insertBefore(area, cartao);
    void falar(FRASE_PROVA, 'frase-prova');
    bRever.onclick = () => { area.remove(); palco.style.display = ''; cartao.style.display = ''; ajustar(); void mostrar(0); };
    bEnviar.onclick = async () => {
      if (m.quiz.some((_, k) => resp[k] === undefined)) { msg.textContent = 'Responda todas as perguntas.'; return; }
      bEnviar.disabled = true; bEnviar.textContent = 'Corrigindo…';
      try {
        const r = await o.concluir(resp);
        area.remove();
        if (r.aprovado) resultado(r); else prova(r.erradas, resp);
      } catch (e: any) {
        msg.textContent = e?.message || 'Não deu para enviar. Tente de novo.'; bEnviar.disabled = false; bEnviar.textContent = 'Enviar respostas';
      }
    };
  }
  function resultado(r: ResultadoProva) {
    const area = el('div', 'trn-prova'), c = el('div');
    const fim = r.vendasLiberadas ? 'Você concluiu o treinamento. A venda está liberada para você.' : r.faltam?.length ? `Falta: ${r.faltam.join(', ')}.` : 'Módulo concluído.';
    c.innerHTML = `<div class="trn-res" style="color:#15803D">Aprovado com nota ${r.nota}</div><p style="margin:0">${esc(fim)}</p>`;
    const bt = el('div', 'trn-botoes'), b = el('button', 'trn-b ok', esc(o.rotuloFim || 'Concluir')) as HTMLButtonElement;
    b.onclick = () => fechar(r); bt.append(b); c.append(bt); area.append(c); raiz.insertBefore(area, cartao);
    void falar(r.vendasLiberadas ? FRASE_APROVADO : FRASE_MODULO, r.vendasLiberadas ? 'frase-aprovado' : 'frase-modulo');
  }

  void mostrar(i);
  return { fechar: () => fechar() };
}
