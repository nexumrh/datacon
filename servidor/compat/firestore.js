// Substituto do firebase-admin/firestore para o Cloudflare Workers, sobre a API REST oficial do Firestore.
// Cobre o que o servidor do DATACON usa: documentos, consultas (incl. collectionGroup, in, array-contains,
// orderBy, limit, startAfter), transações com leituras de consulta, lotes, getAll e FieldValue
// (arrayUnion, arrayRemove, increment, delete, serverTimestamp).
import { env, registrarEscrita } from './env.js';

// ---------------------------------------------------------------- credencial da conta de serviço
const conta = () => { const raw = env('FIREBASE_SERVICE_ACCOUNT'); if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT não configurado'); return typeof raw === 'string' ? JSON.parse(raw) : raw; };
export const projeto = () => conta().project_id;
const b64url = (buf) => { const s = typeof buf === 'string' ? btoa(unescape(encodeURIComponent(buf))) : btoa(String.fromCharCode(...new Uint8Array(buf))); return s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const pemParaDer = (pem) => Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
/** Assina um JWT RS256 com a chave da conta de serviço (usado pelo token de login personalizado do Auth). */
export async function assinarJwt(corpoObj) {
  const sa = conta(), cab = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })), corpo = b64url(JSON.stringify({ iss: sa.client_email, sub: sa.client_email, ...corpoObj }));
  const chave = await crypto.subtle.importKey('pkcs8', pemParaDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const ass = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(cab + '.' + corpo));
  return cab + '.' + corpo + '.' + b64url(ass);
}
let cacheToken = null;
export async function tokenAcesso() {
  if (cacheToken && cacheToken.exp > Date.now() + 60e3) return cacheToken.t;
  const sa = conta(), agora = Math.floor(Date.now() / 1000);
  const cab = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const corpo = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/firebase https://www.googleapis.com/auth/cloud-platform', aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600 }));
  const chave = await crypto.subtle.importKey('pkcs8', pemParaDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const ass = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(cab + '.' + corpo));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + cab + '.' + corpo + '.' + b64url(ass) });
  const j = await r.json();
  if (!j.access_token) throw new Error('Login da conta de serviço falhou: ' + JSON.stringify(j));
  cacheToken = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return cacheToken.t;
}

// ---------------------------------------------------------------- FieldValue
class Sentinela { constructor(tipo, valor) { this.tipo = tipo; this.valor = valor; } }
export const FieldValue = {
  arrayUnion: (...v) => new Sentinela('arrayUnion', v), arrayRemove: (...v) => new Sentinela('arrayRemove', v),
  increment: (n) => new Sentinela('increment', n), delete: () => new Sentinela('delete'), serverTimestamp: () => new Sentinela('serverTimestamp'),
};
export class Timestamp {
  constructor(ms) { this._ms = ms; }
  static now() { return new Timestamp(Date.now()); } static fromMillis(ms) { return new Timestamp(ms); } static fromDate(d) { return new Timestamp(d.getTime()); }
  toMillis() { return this._ms; } toDate() { return new Date(this._ms); } get seconds() { return Math.floor(this._ms / 1000); }
}

// ---------------------------------------------------------------- valores JS <-> Firestore
const ehObjetoSimples = (v) => v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && !(v instanceof Timestamp) && !(v instanceof Sentinela) && !(v instanceof Uint8Array) && !(v instanceof DocumentReference);
export function paraFs(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) && Math.abs(v) < 2 ** 53 ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'bigint') return { integerValue: String(v) };
  if (typeof v === 'string') return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (v instanceof Timestamp) return { timestampValue: new Date(v._ms).toISOString() };
  if (v instanceof Uint8Array) { let s = ''; for (let i = 0; i < v.length; i += 32768) s += String.fromCharCode(...v.subarray(i, i + 32768)); return { bytesValue: btoa(s) }; }
  if (v instanceof DocumentReference) return { referenceValue: v._nome };
  if (Array.isArray(v)) return { arrayValue: { values: v.filter((x) => x !== undefined).map(paraFs) } };
  if (typeof v === 'object') return { mapValue: { fields: campos(v) } };
  return { stringValue: String(v) };
}
const campos = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined && !(x instanceof Sentinela)).map(([k, x]) => [k, paraFs(x)]));
export function deFs(v) {
  if (!v) return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return new Timestamp(Date.parse(v.timestampValue));
  if ('bytesValue' in v) { const b = atob(v.bytesValue), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return Buffer.from(u); }
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(deFs);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, deFs(x)]));
  if ('referenceValue' in v) return v.referenceValue;
  if ('geoPointValue' in v) return v.geoPointValue;
  return null;
}
const seg = (k) => (/^[A-Za-z_][A-Za-z_0-9]*$/.test(k) ? k : '`' + String(k).replace(/[`\\]/g, (c) => '\\' + c) + '`');
const caminho = (partes) => partes.map(seg).join('.');
const caminhoPonto = (k) => caminho(String(k).split('.'));

// ---------------------------------------------------------------- REST
const raiz = () => `projects/${projeto()}/databases/(default)/documents`;
const URL_FS = 'https://firestore.googleapis.com/v1/';
async function rest(cam, corpo, metodo = 'POST') {
  for (let t = 0; ; t++) {
    const r = await fetch(URL_FS + cam, { method: corpo === undefined ? 'GET' : metodo, headers: { Authorization: 'Bearer ' + (await tokenAcesso()), 'Content-Type': 'application/json' }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const txt = await r.text(); let j = {}; try { j = txt ? JSON.parse(txt) : {}; } catch { j = {}; }
    if (r.ok) return j;
    const msg = (Array.isArray(j) ? j[0]?.error?.message : j.error?.message) || txt.slice(0, 300);
    if ((r.status === 503 || r.status === 429) && t < 3) { await new Promise((ok) => setTimeout(ok, 300 * (t + 1))); continue; }
    const e = new Error('Firestore ' + r.status + ': ' + msg); e.status = r.status; e.code = r.status === 409 ? 'aborted' : r.status === 404 ? 'not-found' : r.status === 400 && /ALREADY_EXISTS|already exists/i.test(msg) ? 'already-exists' : r.status;
    if (r.status === 409 && /already exists/i.test(msg)) e.code = 'already-exists';
    if (/FAILED_PRECONDITION|requires an index/i.test(msg) && /index/i.test(msg)) e.message = 'Índice do Firestore faltando: ' + msg;
    throw e;
  }
}

// ---------------------------------------------------------------- escritas
/** Converte uma operação (set/update/create/delete) no formato "Write" do commit. */
function montarEscrita(ref, op, dados, opcoes) {
  if (op === 'delete') return { delete: ref._nome };
  const transformacoes = [], mascara = [], fields = {};
  const aplicar = (partes, v) => { // grava v em fields no caminho partes
    let o = fields; for (let i = 0; i < partes.length - 1; i++) { o[partes[i]] ??= {}; o = o[partes[i]]; } o[partes[partes.length - 1]] = v;
  };
  const sentinela = (partes, s) => {
    const fp = caminho(partes);
    if (s.tipo === 'delete') { mascara.push(fp); return; }
    if (s.tipo === 'arrayUnion') transformacoes.push({ fieldPath: fp, appendMissingElements: { values: s.valor.map(paraFs) } });
    else if (s.tipo === 'arrayRemove') transformacoes.push({ fieldPath: fp, removeAllFromArray: { values: s.valor.map(paraFs) } });
    else if (s.tipo === 'increment') transformacoes.push({ fieldPath: fp, increment: paraFs(s.valor) });
    else if (s.tipo === 'serverTimestamp') transformacoes.push({ fieldPath: fp, setToServerValue: 'REQUEST_TIME' });
  };
  // percorre um objeto: em "folhas" decide entre valor normal e sentinela; profundo=true expande mapas (set merge)
  const percorrer = (partes, v, profundo, noMask) => {
    if (v instanceof Sentinela) { sentinela(partes, v); return; }
    if (v === undefined) return;
    if (profundo && ehObjetoSimples(v) && Object.keys(v).length) { for (const [k, x] of Object.entries(v)) percorrer([...partes, k], x, true, noMask); return; }
    // mapa com sentinela dentro (sem ser merge): grava o mapa e aplica as sentinelas por caminho
    if (ehObjetoSimples(v) && temSentinela(v)) { const limpo = semSentinelas(v); aplicar(partes, limpo); if (!noMask) mascara.push(caminho(partes)); for (const [p, s] of sentinelasDe(v, partes)) sentinela(p, s); return; }
    aplicar(partes, v); if (!noMask) mascara.push(caminho(partes));
  };
  const w = {};
  if (op === 'update') {
    for (const [k, v] of Object.entries(dados)) percorrer(String(k).split('.'), v, false, false);
    w.updateMask = { fieldPaths: mascara }; w.currentDocument = { exists: true };
  } else if (op === 'set' && opcoes?.merge) {
    for (const [k, v] of Object.entries(dados)) percorrer([k], v, true, false);
    w.updateMask = { fieldPaths: mascara };
  } else { // set sem merge e create: documento inteiro
    for (const [k, v] of Object.entries(dados)) percorrer([k], v, false, true);
    if (op === 'create') w.currentDocument = { exists: false };
  }
  w.update = { name: ref._nome, fields: campos(fields) };
  if (transformacoes.length) w.updateTransforms = transformacoes;
  return w;
}
const temSentinela = (o) => Object.values(o).some((x) => x instanceof Sentinela || (ehObjetoSimples(x) && temSentinela(x)));
const semSentinelas = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => !(x instanceof Sentinela)).map(([k, x]) => [k, ehObjetoSimples(x) ? semSentinelas(x) : x]));
const sentinelasDe = (o, base) => Object.entries(o).flatMap(([k, x]) => (x instanceof Sentinela ? [[[...base, k], x]] : ehObjetoSimples(x) ? sentinelasDe(x, [...base, k]) : []));

async function commit(escritas, transacao) {
  if (!escritas.length && !transacao) return;
  await rest(`${raiz()}:commit`, { writes: escritas.map((e) => e.w), ...(transacao ? { transaction: transacao } : {}) });
  for (const e of escritas) registrarEscrita(e.caminho, e.tipo);
}

// ---------------------------------------------------------------- snapshots
const pegar = (o, campo) => String(campo).split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
class DocumentSnapshot {
  constructor(ref, doc) { this.ref = ref; this.id = ref.id; this._doc = doc; this.exists = !!doc; this._dados = doc ? deFs({ mapValue: { fields: doc.fields || {} } }) : undefined; this.createTime = doc?.createTime ? new Timestamp(Date.parse(doc.createTime)) : undefined; this.updateTime = doc?.updateTime ? new Timestamp(Date.parse(doc.updateTime)) : undefined; }
  data() { return this._doc ? deFs({ mapValue: { fields: this._doc.fields || {} } }) : undefined; }
  get(campo) { return this._dados ? pegar(this._dados, campo) : undefined; }
}
class QuerySnapshot {
  constructor(docs) { this.docs = docs; this.size = docs.length; this.empty = !docs.length; }
  forEach(f) { this.docs.forEach(f); }
}

// ---------------------------------------------------------------- referências
export class DocumentReference {
  constructor(db, cam) { this.db = db; this.path = cam; const p = cam.split('/'); this.id = p[p.length - 1]; }
  get _nome() { return `${raiz()}/${this.path}`; }
  get parent() { return new CollectionReference(this.db, this.path.split('/').slice(0, -1).join('/')); }
  collection(sub) { return new CollectionReference(this.db, `${this.path}/${sub}`); }
  async get() { return (await this.db.getAll(this))[0]; }
  async set(d, o) { await commit([{ w: montarEscrita(this, 'set', d, o), caminho: this.path, tipo: 'escrita' }]); }
  async update(d) { await commit([{ w: montarEscrita(this, 'update', d), caminho: this.path, tipo: 'escrita' }]); }
  async create(d) { await commit([{ w: montarEscrita(this, 'create', d), caminho: this.path, tipo: 'criacao' }]); }
  async delete() { await commit([{ w: montarEscrita(this, 'delete'), caminho: this.path, tipo: 'exclusao' }]); }
}
const OPS = { '==': 'EQUAL', '!=': 'NOT_EQUAL', '<': 'LESS_THAN', '<=': 'LESS_THAN_OR_EQUAL', '>': 'GREATER_THAN', '>=': 'GREATER_THAN_OR_EQUAL', in: 'IN', 'not-in': 'NOT_IN', 'array-contains': 'ARRAY_CONTAINS', 'array-contains-any': 'ARRAY_CONTAINS_ANY' };
export class Query {
  constructor(db, colPath, grupo = false, filtros = [], ordens = [], lim = 0, depois = null, campos = null) { Object.assign(this, { db, colPath, grupo, filtros, ordens, lim, depois, campos }); }
  _c(m) { return new Query(this.db, this.colPath, this.grupo, m.filtros ?? this.filtros, m.ordens ?? this.ordens, m.lim ?? this.lim, m.depois ?? this.depois, m.campos ?? this.campos); }
  select(...c) { return this._c({ campos: c }); }
  where(c, op, v) { if (!OPS[op]) throw new Error('Operador não suportado: ' + op); return this._c({ filtros: [...this.filtros, [c, op, v]] }); }
  orderBy(c, d = 'asc') { return this._c({ ordens: [...this.ordens, [c, d]] }); }
  limit(n) { return this._c({ lim: n }); }
  startAfter(s) { return this._c({ depois: s }); }
  _consulta() {
    const partes = this.colPath.split('/'), colId = partes[partes.length - 1], pai = partes.slice(0, -1).join('/');
    const q = { from: [{ collectionId: colId, allDescendants: this.grupo }] };
    const f = this.filtros.map(([c, op, v]) => ({ fieldFilter: { field: { fieldPath: caminhoPonto(c) }, op: OPS[op], value: paraFs(v) } }));
    if (f.length === 1) q.where = f[0]; else if (f.length > 1) q.where = { compositeFilter: { op: 'AND', filters: f } };
    const ordens = [...this.ordens];
    if (this.depois && !ordens.some(([c]) => c === '__name__')) ordens.push(['__name__', ordens.length ? ordens[ordens.length - 1][1] : 'asc']);
    if (ordens.length) q.orderBy = ordens.map(([c, d]) => ({ field: { fieldPath: c === '__name__' ? '__name__' : caminhoPonto(c) }, direction: d === 'desc' ? 'DESCENDING' : 'ASCENDING' }));
    if (this.depois) q.startAt = { before: false, values: ordens.map(([c]) => (c === '__name__' ? { referenceValue: this.depois.ref._nome } : paraFs(this.depois.get(c)))) };
    if (this.lim) q.limit = this.lim;
    if (this.campos) q.select = { fields: (this.campos.length ? this.campos : ['__name__']).map((c) => ({ fieldPath: caminhoPonto(c) })) };
    return { pai: this.grupo ? raiz() : pai ? `${raiz()}/${pai}` : raiz(), q };
  }
  async _executar(transacao) {
    const { pai, q } = this._consulta();
    const r = await rest(`${pai}:runQuery`, { structuredQuery: q, ...(transacao ? { transaction: transacao } : {}) });
    const docs = (Array.isArray(r) ? r : []).filter((x) => x.document).map((x) => new DocumentSnapshot(new DocumentReference(this.db, x.document.name.slice(raiz().length + 1)), x.document));
    return new QuerySnapshot(docs);
  }
  get() { return this._executar(); }
}
export class CollectionReference extends Query {
  constructor(db, cam) { super(db, cam); this.path = cam; const p = cam.split('/'); this.id = p[p.length - 1]; }
  doc(id) { return new DocumentReference(this.db, `${this.path}/${id ?? autoId()}`); }
  async add(d) { const r = this.doc(); await r.create(d); return r; }
}
const autoId = () => { const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', b = crypto.getRandomValues(new Uint8Array(20)); return [...b].map((x) => a[x % 62]).join(''); };

async function lerDocs(refs, transacao) {
  if (!refs.length) return [];
  const r = await rest(`${raiz()}:batchGet`, { documents: refs.map((x) => x._nome), ...(transacao ? { transaction: transacao } : {}) });
  const porNome = {}; for (const x of Array.isArray(r) ? r : []) if (x.found) porNome[x.found.name] = x.found;
  return refs.map((x) => new DocumentSnapshot(x, porNome[x._nome] || null));
}

// ---------------------------------------------------------------- lote e transação
class WriteBatch {
  constructor() { this.e = []; }
  set(ref, d, o) { this.e.push({ w: montarEscrita(ref, 'set', d, o), caminho: ref.path, tipo: 'escrita' }); return this; }
  update(ref, d) { this.e.push({ w: montarEscrita(ref, 'update', d), caminho: ref.path, tipo: 'escrita' }); return this; }
  create(ref, d) { this.e.push({ w: montarEscrita(ref, 'create', d), caminho: ref.path, tipo: 'criacao' }); return this; }
  delete(ref) { this.e.push({ w: montarEscrita(ref, 'delete'), caminho: ref.path, tipo: 'exclusao' }); return this; }
  async commit() { for (let i = 0; i < this.e.length; i += 450) await commit(this.e.slice(i, i + 450)); }
}
class Transaction extends WriteBatch {
  constructor(id) { super(); this.id = id; }
  async get(alvo) { if (alvo instanceof Query && !(alvo instanceof DocumentReference)) return alvo._executar(this.id); return (await lerDocs([alvo], this.id))[0]; }
  getAll(...refs) { return lerDocs(refs.flat(), this.id); }
}

export class Firestore {
  collection(p) { return new CollectionReference(this, p); }
  doc(p) { return new DocumentReference(this, p); }
  collectionGroup(id) { return new Query(this, id, true); }
  batch() { return new WriteBatch(); }
  getAll(...refs) { return lerDocs(refs.flat()); }
  async runTransaction(fn) {
    // disputa entre transações (409 ABORTED) pode vir na leitura ou no commit: tenta de novo, com prioridade (retryTransaction)
    const disputa = (e) => e?.code === 'aborted' && !/already exists/i.test(String(e?.message || ''));
    let ant = null;
    for (let t = 0; t < 7; t++) {
      const { transaction } = await rest(`${raiz()}:beginTransaction`, ant ? { options: { readWrite: { retryTransaction: ant } } } : {});
      const tx = new Transaction(transaction);
      let r;
      try { r = await fn(tx); }
      catch (e) {
        await rest(`${raiz()}:rollback`, { transaction }).catch(() => null);
        if (!disputa(e) || t === 6) throw e;
        ant = transaction; await new Promise((ok) => setTimeout(ok, 80 * 2 ** t + Math.random() * 150)); continue;
      }
      try { await commit(tx.e, transaction); return r; }
      catch (e) { if (!disputa(e) || t === 6) throw e; ant = transaction; await new Promise((ok) => setTimeout(ok, 80 * 2 ** t + Math.random() * 150)); }
    }
  }
}
let instancia = null;
export const getFirestore = () => (instancia ??= new Firestore());

// ---------------------------------------------------------------- cópia completa (backup grátis pelo GitHub Actions)
/** Percorre o banco inteiro (todas as coleções e subcoleções) e chama aoDoc(caminho, campos REST) para cada documento. */
export async function percorrerBanco(aoDoc, pai = raiz()) {
  let tok;
  const cols = [];
  do { const r = await rest(`${pai}:listCollectionIds`, { pageSize: 300, ...(tok ? { pageToken: tok } : {}) }); cols.push(...(r.collectionIds || [])); tok = r.nextPageToken; } while (tok);
  for (const c of cols) {
    let pt;
    do {
      const r = await rest(`${pai}/${c}?pageSize=300&showMissing=true${pt ? '&pageToken=' + encodeURIComponent(pt) : ''}`);
      for (const d of r.documents || []) {
        const cam = d.name.split('/documents/')[1];
        if (d.fields) await aoDoc(cam, d.fields);
        await percorrerBanco(aoDoc, d.name);
      }
      pt = r.nextPageToken;
    } while (pt);
  }
}
/** Regrava um documento a partir dos campos REST guardados na cópia. */
export async function regravarDoc(cam, campos) { await commit([{ update: { name: `${raiz()}/${cam}`, fields: campos } }]); }
