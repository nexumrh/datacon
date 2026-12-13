/* Vitrine do treinamento: dados de exemplo. Nada aqui toca no armazenamento do aparelho nem no servidor. */
(function () {
  function Mem() { var d = {}; return { getItem: function (k) { return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; }, setItem: function (k, v) { d[k] = String(v); }, removeItem: function (k) { delete d[k]; }, clear: function () { d = {}; }, key: function (i) { return Object.keys(d)[i] || null; }, get length() { return Object.keys(d).length; } }; }
  var ls = Mem();
  ls.setItem('dc.guiasDesligados', '1');
  ls.setItem('datacon.caixa.loja', JSON.stringify({ tenantId: 'EMP-1', lojaId: 'L1', nome: 'Loja Centro', codigo: 'L01', empresa: 'Loja Exemplo Celulares' }));
  ls.setItem('datacon.caixa.empresa', JSON.stringify({ tenantId: 'EMP-1', empresa: 'Loja Exemplo Celulares' }));
  try { Object.defineProperty(window, 'localStorage', { value: ls, configurable: true }); } catch (e) {}
  try { window.BroadcastChannel = function () { return { postMessage: function () {}, close: function () {}, addEventListener: function () {}, removeEventListener: function () {} }; }; } catch (e) {}
  try { Object.defineProperty(window, 'sessionStorage', { value: Mem(), configurable: true }); } catch (e) {}
  try { Object.defineProperty(window, 'indexedDB', { value: { open: function () { var r = {}; setTimeout(function () { r.onerror && r.onerror({ target: r }); }, 0); return r; }, deleteDatabase: function () { return {}; } }, configurable: true }); } catch (e) {}
  try { Object.defineProperty(navigator, 'serviceWorker', { value: { register: function () { return Promise.reject(new Error('vitrine')); }, getRegistrations: function () { return Promise.resolve([]); }, addEventListener: function () {} }, configurable: true }); } catch (e) {}
  try { if (window.caches) Object.defineProperty(window, 'caches', { value: { keys: function () { return Promise.resolve([]); }, open: function () { return Promise.reject(new Error('vitrine')); }, delete: function () { return Promise.resolve(false); }, match: function () { return Promise.resolve(undefined); } }, configurable: true }); } catch (e) {}
  var f = window.fetch && window.fetch.bind(window);
  if (f) window.fetch = function (u, o) { var s = String((u && u.url) || u); if (/workers\.dev|googleapis\.com\/(identitytoolkit|v1\/projects)|firestore\.googleapis|cloudfunctions\.net/.test(s)) return Promise.reject(new Error('vitrine')); return f(u, o); };
  window.alert = function () {}; window.confirm = function () { return false; }; window.prompt = function () { return null; };
  window.open = function () { return null; };
  window.__VITRINE__ = true;
})();
