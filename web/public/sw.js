// DATACON — service worker. Guarda SÓ o aplicativo (HTML, JS, CSS, ícones) para abrir sem internet.
// Dados de empresa nunca passam por aqui: Firestore e funções são de outros endereços e não são interceptados.
const VERSAO = 'datacon-v2';
const B = new URL(self.registration.scope).pathname; // '/' ou '/datacon/'
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSAO).then((c) => c.addAll([B, B + 'index.html', B + 'manifest.webmanifest', B + 'icone.svg', B + 'icone-192.png']))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  // páginas: rede primeiro (versão nova), sem rede usa o app guardado
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(VERSAO).then((x) => x.put(B + 'index.html', c)); return r; }).catch(() => caches.match(B + 'index.html')));
    return;
  }
  // arquivos com hash no nome (/assets/...) não mudam: cache primeiro
  if (u.pathname.startsWith(B + 'assets/') || /\.(png|svg|webmanifest)$/.test(u.pathname)) {
    e.respondWith(caches.match(e.request).then((m) => m || fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(VERSAO).then((x) => x.put(e.request, c)); } return r; })));
  }
});
