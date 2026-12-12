// DATACON — servidor para o Cloudflare Workers (cole este arquivo inteiro no editor do Worker). Gerado por servidor/build.mjs; não edite à mão.
import { Buffer } from "node:buffer"; globalThis.Buffer ??= Buffer;
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// compat/env.js
import { AsyncLocalStorage } from "node:async_hooks";
function registrarEscrita(caminho2, tipo) {
  const c = contexto.getStore();
  if (c) c.escritas.push({ caminho: caminho2, tipo });
}
var contexto, ENV, definirEnv, env;
var init_env = __esm({
  "compat/env.js"() {
    contexto = new AsyncLocalStorage();
    ENV = {};
    definirEnv = (e) => {
      ENV = e || {};
      globalThis.process ??= { env: {} };
      Object.assign(globalThis.process.env, Object.fromEntries(Object.entries(ENV).filter(([, v]) => typeof v === "string")));
    };
    env = (k, padrao) => ENV[k] ?? globalThis.process?.env?.[k] ?? padrao;
  }
});

// compat/firestore.js
async function assinarJwt(corpoObj) {
  const sa = conta(), cab = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" })), corpo = b64url(JSON.stringify({ iss: sa.client_email, sub: sa.client_email, ...corpoObj }));
  const chave = await crypto.subtle.importKey("pkcs8", pemParaDer(sa.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const ass = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", chave, new TextEncoder().encode(cab + "." + corpo));
  return cab + "." + corpo + "." + b64url(ass);
}
async function tokenAcesso() {
  if (cacheToken && cacheToken.exp > Date.now() + 6e4) return cacheToken.t;
  const sa = conta(), agora2 = Math.floor(Date.now() / 1e3);
  const cab = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const corpo = b64url(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/firebase https://www.googleapis.com/auth/cloud-platform", aud: "https://oauth2.googleapis.com/token", iat: agora2, exp: agora2 + 3600 }));
  const chave = await crypto.subtle.importKey("pkcs8", pemParaDer(sa.private_key), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const ass = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", chave, new TextEncoder().encode(cab + "." + corpo));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + cab + "." + corpo + "." + b64url(ass) });
  const j = await r.json();
  if (!j.access_token) throw new Error("Login da conta de servi\xE7o falhou: " + JSON.stringify(j));
  cacheToken = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1e3 };
  return cacheToken.t;
}
function paraFs(v) {
  if (v === null || v === void 0) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) && Math.abs(v) < 2 ** 53 ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "bigint") return { integerValue: String(v) };
  if (typeof v === "string") return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (v instanceof Timestamp) return { timestampValue: new Date(v._ms).toISOString() };
  if (v instanceof Uint8Array) {
    let s = "";
    for (let i = 0; i < v.length; i += 32768) s += String.fromCharCode(...v.subarray(i, i + 32768));
    return { bytesValue: btoa(s) };
  }
  if (v instanceof DocumentReference) return { referenceValue: v._nome };
  if (Array.isArray(v)) return { arrayValue: { values: v.filter((x) => x !== void 0).map(paraFs) } };
  if (typeof v === "object") return { mapValue: { fields: campos(v) } };
  return { stringValue: String(v) };
}
function deFs(v) {
  if (!v) return null;
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("stringValue" in v) return v.stringValue;
  if ("timestampValue" in v) return new Timestamp(Date.parse(v.timestampValue));
  if ("bytesValue" in v) {
    const b = atob(v.bytesValue), u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return Buffer.from(u);
  }
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(deFs);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, deFs(x)]));
  if ("referenceValue" in v) return v.referenceValue;
  if ("geoPointValue" in v) return v.geoPointValue;
  return null;
}
async function rest(cam, corpo, metodo = "POST") {
  for (let t = 0; ; t++) {
    const r = await fetch(URL_FS + cam, { method: corpo === void 0 ? "GET" : metodo, headers: { Authorization: "Bearer " + await tokenAcesso(), "Content-Type": "application/json" }, body: corpo === void 0 ? void 0 : JSON.stringify(corpo) });
    const txt = await r.text();
    let j = {};
    try {
      j = txt ? JSON.parse(txt) : {};
    } catch {
      j = {};
    }
    if (r.ok) return j;
    const msg = (Array.isArray(j) ? j[0]?.error?.message : j.error?.message) || txt.slice(0, 300);
    if ((r.status === 503 || r.status === 429) && t < 3) {
      await new Promise((ok) => setTimeout(ok, 300 * (t + 1)));
      continue;
    }
    const e = new Error("Firestore " + r.status + ": " + msg);
    e.status = r.status;
    e.code = r.status === 409 ? "aborted" : r.status === 404 ? "not-found" : r.status === 400 && /ALREADY_EXISTS|already exists/i.test(msg) ? "already-exists" : r.status;
    if (r.status === 409 && /already exists/i.test(msg)) e.code = "already-exists";
    if (/FAILED_PRECONDITION|requires an index/i.test(msg) && /index/i.test(msg)) e.message = "\xCDndice do Firestore faltando: " + msg;
    throw e;
  }
}
function montarEscrita(ref, op, dados, opcoes) {
  if (op === "delete") return { delete: ref._nome };
  const transformacoes = [], mascara = [], fields = {};
  const aplicar = (partes, v) => {
    let o = fields;
    for (let i = 0; i < partes.length - 1; i++) {
      o[partes[i]] ??= {};
      o = o[partes[i]];
    }
    o[partes[partes.length - 1]] = v;
  };
  const sentinela = (partes, s) => {
    const fp = caminho(partes);
    if (s.tipo === "delete") {
      mascara.push(fp);
      return;
    }
    if (s.tipo === "arrayUnion") transformacoes.push({ fieldPath: fp, appendMissingElements: { values: s.valor.map(paraFs) } });
    else if (s.tipo === "arrayRemove") transformacoes.push({ fieldPath: fp, removeAllFromArray: { values: s.valor.map(paraFs) } });
    else if (s.tipo === "increment") transformacoes.push({ fieldPath: fp, increment: paraFs(s.valor) });
    else if (s.tipo === "serverTimestamp") transformacoes.push({ fieldPath: fp, setToServerValue: "REQUEST_TIME" });
  };
  const percorrer = (partes, v, profundo, noMask) => {
    if (v instanceof Sentinela) {
      sentinela(partes, v);
      return;
    }
    if (v === void 0) return;
    if (profundo && ehObjetoSimples(v) && Object.keys(v).length) {
      for (const [k, x] of Object.entries(v)) percorrer([...partes, k], x, true, noMask);
      return;
    }
    if (ehObjetoSimples(v) && temSentinela(v)) {
      const limpo = semSentinelas(v);
      aplicar(partes, limpo);
      if (!noMask) mascara.push(caminho(partes));
      for (const [p, s] of sentinelasDe(v, partes)) sentinela(p, s);
      return;
    }
    aplicar(partes, v);
    if (!noMask) mascara.push(caminho(partes));
  };
  const w = {};
  if (op === "update") {
    for (const [k, v] of Object.entries(dados)) percorrer(String(k).split("."), v, false, false);
    w.updateMask = { fieldPaths: mascara };
    w.currentDocument = { exists: true };
  } else if (op === "set" && opcoes?.merge) {
    for (const [k, v] of Object.entries(dados)) percorrer([k], v, true, false);
    w.updateMask = { fieldPaths: mascara };
  } else {
    for (const [k, v] of Object.entries(dados)) percorrer([k], v, false, true);
    if (op === "create") w.currentDocument = { exists: false };
  }
  w.update = { name: ref._nome, fields: campos(fields) };
  if (transformacoes.length) w.updateTransforms = transformacoes;
  return w;
}
async function commit(escritas, transacao) {
  if (!escritas.length && !transacao) return;
  await rest(`${raiz()}:commit`, { writes: escritas.map((e) => e.w), ...transacao ? { transaction: transacao } : {} });
  for (const e of escritas) registrarEscrita(e.caminho, e.tipo);
}
async function lerDocs(refs, transacao) {
  if (!refs.length) return [];
  const r = await rest(`${raiz()}:batchGet`, { documents: refs.map((x) => x._nome), ...transacao ? { transaction: transacao } : {} });
  const porNome = {};
  for (const x of Array.isArray(r) ? r : []) if (x.found) porNome[x.found.name] = x.found;
  return refs.map((x) => new DocumentSnapshot(x, porNome[x._nome] || null));
}
var conta, projeto, b64url, pemParaDer, cacheToken, Sentinela, FieldValue, Timestamp, ehObjetoSimples, campos, seg, caminho, caminhoPonto, raiz, URL_FS, temSentinela, semSentinelas, sentinelasDe, pegar, DocumentSnapshot, QuerySnapshot, DocumentReference, OPS, Query, CollectionReference, autoId, WriteBatch, Transaction, Firestore, instancia, getFirestore;
var init_firestore = __esm({
  "compat/firestore.js"() {
    init_env();
    conta = () => {
      const raw = env("FIREBASE_SERVICE_ACCOUNT");
      if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT n\xE3o configurado");
      return typeof raw === "string" ? JSON.parse(raw) : raw;
    };
    projeto = () => conta().project_id;
    b64url = (buf) => {
      const s = typeof buf === "string" ? btoa(unescape(encodeURIComponent(buf))) : btoa(String.fromCharCode(...new Uint8Array(buf)));
      return s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    };
    pemParaDer = (pem) => Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
    cacheToken = null;
    Sentinela = class {
      constructor(tipo, valor) {
        this.tipo = tipo;
        this.valor = valor;
      }
    };
    FieldValue = {
      arrayUnion: (...v) => new Sentinela("arrayUnion", v),
      arrayRemove: (...v) => new Sentinela("arrayRemove", v),
      increment: (n) => new Sentinela("increment", n),
      delete: () => new Sentinela("delete"),
      serverTimestamp: () => new Sentinela("serverTimestamp")
    };
    Timestamp = class _Timestamp {
      constructor(ms2) {
        this._ms = ms2;
      }
      static now() {
        return new _Timestamp(Date.now());
      }
      static fromMillis(ms2) {
        return new _Timestamp(ms2);
      }
      static fromDate(d) {
        return new _Timestamp(d.getTime());
      }
      toMillis() {
        return this._ms;
      }
      toDate() {
        return new Date(this._ms);
      }
      get seconds() {
        return Math.floor(this._ms / 1e3);
      }
    };
    ehObjetoSimples = (v) => v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) && !(v instanceof Timestamp) && !(v instanceof Sentinela) && !(v instanceof Uint8Array) && !(v instanceof DocumentReference);
    campos = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== void 0 && !(x instanceof Sentinela)).map(([k, x]) => [k, paraFs(x)]));
    seg = (k) => /^[A-Za-z_][A-Za-z_0-9]*$/.test(k) ? k : "`" + String(k).replace(/[`\\]/g, (c) => "\\" + c) + "`";
    caminho = (partes) => partes.map(seg).join(".");
    caminhoPonto = (k) => caminho(String(k).split("."));
    raiz = () => `projects/${projeto()}/databases/(default)/documents`;
    URL_FS = "https://firestore.googleapis.com/v1/";
    temSentinela = (o) => Object.values(o).some((x) => x instanceof Sentinela || ehObjetoSimples(x) && temSentinela(x));
    semSentinelas = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => !(x instanceof Sentinela)).map(([k, x]) => [k, ehObjetoSimples(x) ? semSentinelas(x) : x]));
    sentinelasDe = (o, base) => Object.entries(o).flatMap(([k, x]) => x instanceof Sentinela ? [[[...base, k], x]] : ehObjetoSimples(x) ? sentinelasDe(x, [...base, k]) : []);
    pegar = (o, campo) => String(campo).split(".").reduce((a, k) => a == null ? void 0 : a[k], o);
    DocumentSnapshot = class {
      constructor(ref, doc) {
        this.ref = ref;
        this.id = ref.id;
        this._doc = doc;
        this.exists = !!doc;
        this._dados = doc ? deFs({ mapValue: { fields: doc.fields || {} } }) : void 0;
        this.createTime = doc?.createTime ? new Timestamp(Date.parse(doc.createTime)) : void 0;
        this.updateTime = doc?.updateTime ? new Timestamp(Date.parse(doc.updateTime)) : void 0;
      }
      data() {
        return this._doc ? deFs({ mapValue: { fields: this._doc.fields || {} } }) : void 0;
      }
      get(campo) {
        return this._dados ? pegar(this._dados, campo) : void 0;
      }
    };
    QuerySnapshot = class {
      constructor(docs) {
        this.docs = docs;
        this.size = docs.length;
        this.empty = !docs.length;
      }
      forEach(f) {
        this.docs.forEach(f);
      }
    };
    DocumentReference = class {
      constructor(db2, cam) {
        this.db = db2;
        this.path = cam;
        const p = cam.split("/");
        this.id = p[p.length - 1];
      }
      get _nome() {
        return `${raiz()}/${this.path}`;
      }
      get parent() {
        return new CollectionReference(this.db, this.path.split("/").slice(0, -1).join("/"));
      }
      collection(sub) {
        return new CollectionReference(this.db, `${this.path}/${sub}`);
      }
      async get() {
        return (await this.db.getAll(this))[0];
      }
      async set(d, o) {
        await commit([{ w: montarEscrita(this, "set", d, o), caminho: this.path, tipo: "escrita" }]);
      }
      async update(d) {
        await commit([{ w: montarEscrita(this, "update", d), caminho: this.path, tipo: "escrita" }]);
      }
      async create(d) {
        await commit([{ w: montarEscrita(this, "create", d), caminho: this.path, tipo: "criacao" }]);
      }
      async delete() {
        await commit([{ w: montarEscrita(this, "delete"), caminho: this.path, tipo: "exclusao" }]);
      }
    };
    OPS = { "==": "EQUAL", "!=": "NOT_EQUAL", "<": "LESS_THAN", "<=": "LESS_THAN_OR_EQUAL", ">": "GREATER_THAN", ">=": "GREATER_THAN_OR_EQUAL", in: "IN", "not-in": "NOT_IN", "array-contains": "ARRAY_CONTAINS", "array-contains-any": "ARRAY_CONTAINS_ANY" };
    Query = class _Query {
      constructor(db2, colPath, grupo = false, filtros = [], ordens = [], lim = 0, depois = null, campos2 = null) {
        Object.assign(this, { db: db2, colPath, grupo, filtros, ordens, lim, depois, campos: campos2 });
      }
      _c(m) {
        return new _Query(this.db, this.colPath, this.grupo, m.filtros ?? this.filtros, m.ordens ?? this.ordens, m.lim ?? this.lim, m.depois ?? this.depois, m.campos ?? this.campos);
      }
      select(...c) {
        return this._c({ campos: c });
      }
      where(c, op, v) {
        if (!OPS[op]) throw new Error("Operador n\xE3o suportado: " + op);
        return this._c({ filtros: [...this.filtros, [c, op, v]] });
      }
      orderBy(c, d = "asc") {
        return this._c({ ordens: [...this.ordens, [c, d]] });
      }
      limit(n) {
        return this._c({ lim: n });
      }
      startAfter(s) {
        return this._c({ depois: s });
      }
      _consulta() {
        const partes = this.colPath.split("/"), colId = partes[partes.length - 1], pai = partes.slice(0, -1).join("/");
        const q = { from: [{ collectionId: colId, allDescendants: this.grupo }] };
        const f = this.filtros.map(([c, op, v]) => ({ fieldFilter: { field: { fieldPath: caminhoPonto(c) }, op: OPS[op], value: paraFs(v) } }));
        if (f.length === 1) q.where = f[0];
        else if (f.length > 1) q.where = { compositeFilter: { op: "AND", filters: f } };
        const ordens = [...this.ordens];
        if (this.depois && !ordens.some(([c]) => c === "__name__")) ordens.push(["__name__", ordens.length ? ordens[ordens.length - 1][1] : "asc"]);
        if (ordens.length) q.orderBy = ordens.map(([c, d]) => ({ field: { fieldPath: c === "__name__" ? "__name__" : caminhoPonto(c) }, direction: d === "desc" ? "DESCENDING" : "ASCENDING" }));
        if (this.depois) q.startAt = { before: false, values: ordens.map(([c]) => c === "__name__" ? { referenceValue: this.depois.ref._nome } : paraFs(this.depois.get(c))) };
        if (this.lim) q.limit = this.lim;
        if (this.campos) q.select = { fields: (this.campos.length ? this.campos : ["__name__"]).map((c) => ({ fieldPath: caminhoPonto(c) })) };
        return { pai: this.grupo ? raiz() : pai ? `${raiz()}/${pai}` : raiz(), q };
      }
      async _executar(transacao) {
        const { pai, q } = this._consulta();
        const r = await rest(`${pai}:runQuery`, { structuredQuery: q, ...transacao ? { transaction: transacao } : {} });
        const docs = (Array.isArray(r) ? r : []).filter((x) => x.document).map((x) => new DocumentSnapshot(new DocumentReference(this.db, x.document.name.slice(raiz().length + 1)), x.document));
        return new QuerySnapshot(docs);
      }
      get() {
        return this._executar();
      }
    };
    CollectionReference = class extends Query {
      constructor(db2, cam) {
        super(db2, cam);
        this.path = cam;
        const p = cam.split("/");
        this.id = p[p.length - 1];
      }
      doc(id2) {
        return new DocumentReference(this.db, `${this.path}/${id2 ?? autoId()}`);
      }
      async add(d) {
        const r = this.doc();
        await r.create(d);
        return r;
      }
    };
    autoId = () => {
      const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", b = crypto.getRandomValues(new Uint8Array(20));
      return [...b].map((x) => a[x % 62]).join("");
    };
    WriteBatch = class {
      constructor() {
        this.e = [];
      }
      set(ref, d, o) {
        this.e.push({ w: montarEscrita(ref, "set", d, o), caminho: ref.path, tipo: "escrita" });
        return this;
      }
      update(ref, d) {
        this.e.push({ w: montarEscrita(ref, "update", d), caminho: ref.path, tipo: "escrita" });
        return this;
      }
      create(ref, d) {
        this.e.push({ w: montarEscrita(ref, "create", d), caminho: ref.path, tipo: "criacao" });
        return this;
      }
      delete(ref) {
        this.e.push({ w: montarEscrita(ref, "delete"), caminho: ref.path, tipo: "exclusao" });
        return this;
      }
      async commit() {
        for (let i = 0; i < this.e.length; i += 450) await commit(this.e.slice(i, i + 450));
      }
    };
    Transaction = class extends WriteBatch {
      constructor(id2) {
        super();
        this.id = id2;
      }
      async get(alvo2) {
        if (alvo2 instanceof Query && !(alvo2 instanceof DocumentReference)) return alvo2._executar(this.id);
        return (await lerDocs([alvo2], this.id))[0];
      }
      getAll(...refs) {
        return lerDocs(refs.flat(), this.id);
      }
    };
    Firestore = class {
      collection(p) {
        return new CollectionReference(this, p);
      }
      doc(p) {
        return new DocumentReference(this, p);
      }
      collectionGroup(id2) {
        return new Query(this, id2, true);
      }
      batch() {
        return new WriteBatch();
      }
      getAll(...refs) {
        return lerDocs(refs.flat());
      }
      async runTransaction(fn) {
        const disputa = (e) => e?.code === "aborted" && !/already exists/i.test(String(e?.message || ""));
        let ant = null;
        for (let t = 0; t < 7; t++) {
          const { transaction } = await rest(`${raiz()}:beginTransaction`, ant ? { options: { readWrite: { retryTransaction: ant } } } : {});
          const tx = new Transaction(transaction);
          let r;
          try {
            r = await fn(tx);
          } catch (e) {
            await rest(`${raiz()}:rollback`, { transaction }).catch(() => null);
            if (!disputa(e) || t === 6) throw e;
            ant = transaction;
            await new Promise((ok) => setTimeout(ok, 80 * 2 ** t + Math.random() * 150));
            continue;
          }
          try {
            await commit(tx.e, transaction);
            return r;
          } catch (e) {
            if (!disputa(e) || t === 6) throw e;
            ant = transaction;
            await new Promise((ok) => setTimeout(ok, 80 * 2 ** t + Math.random() * 150));
          }
        }
      }
    };
    instancia = null;
    getFirestore = () => instancia ??= new Firestore();
  }
});

// compat/auth.js
async function it(cam, corpo) {
  const r = await fetch(`${IT()}${cam}`, { method: "POST", headers: { Authorization: "Bearer " + await tokenAcesso(), "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = String(j.error?.message || r.status);
    throw Object.assign(new Error("Auth: " + m), { code: /EMAIL_EXISTS/.test(m) ? "auth/email-already-exists" : /USER_NOT_FOUND|EMAIL_NOT_FOUND/.test(m) ? "auth/user-not-found" : /INVALID_EMAIL/.test(m) ? "auth/invalid-email" : /WEAK_PASSWORD/.test(m) ? "auth/invalid-password" : "auth/internal-error" });
  }
  return j;
}
async function procurar(filtro) {
  const j = await it("/accounts:lookup", filtro);
  if (!j.users?.length) throw Object.assign(new Error("Usu\xE1rio n\xE3o encontrado"), { code: "auth/user-not-found" });
  return usuario(j.users[0]);
}
async function chavePublica(kid) {
  if (!chaves.k[kid] || Date.now() - chaves.em > 36e5) {
    const r = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
    const j = await r.json();
    chaves = { em: Date.now(), k: Object.fromEntries((j.keys || []).map((k) => [k.kid, k])) };
  }
  const jwk = chaves.k[kid];
  if (!jwk) throw Object.assign(new Error("Chave do token desconhecida"), { code: "auth/argument-error" });
  return crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
}
async function verifyIdToken(token) {
  const [h, p, s] = String(token || "").split(".");
  if (!s) throw Object.assign(new Error("Login ausente"), { code: "auth/argument-error" });
  const cab = JSON.parse(new TextDecoder().decode(deB64url(h))), c = JSON.parse(new TextDecoder().decode(deB64url(p)));
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", await chavePublica(cab.kid), deB64url(s), new TextEncoder().encode(h + "." + p));
  const agora2 = Date.now() / 1e3, pid = projeto();
  if (!ok || cab.alg !== "RS256" || c.aud !== pid || c.iss !== "https://securetoken.google.com/" + pid || c.exp < agora2 || c.iat > agora2 + 300 || !c.sub)
    throw Object.assign(new Error("Login inv\xE1lido ou vencido"), { code: "auth/id-token-expired" });
  return { ...c, uid: c.sub };
}
var IT, usuario, chaves, deB64url, auth, getAuth;
var init_auth = __esm({
  "compat/auth.js"() {
    init_firestore();
    IT = () => `https://identitytoolkit.googleapis.com/v1/projects/${projeto()}`;
    usuario = (u) => ({ uid: u.localId, email: u.email, displayName: u.displayName, disabled: !!u.disabled, emailVerified: !!u.emailVerified, customClaims: u.customAttributes ? JSON.parse(u.customAttributes) : {}, tokensValidAfterTime: u.validSince ? new Date(Number(u.validSince) * 1e3).toUTCString() : void 0, metadata: { creationTime: u.createdAt, lastSignInTime: u.lastLoginAt } });
    chaves = { em: 0, k: {} };
    deB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
    auth = {
      verifyIdToken,
      getUser: (uid) => procurar({ localId: [uid] }),
      getUserByEmail: (email) => procurar({ email: [email] }),
      async createUser(d) {
        const j = await it("/accounts", { email: d.email, password: d.password, displayName: d.displayName, disabled: d.disabled, emailVerified: d.emailVerified });
        return auth.getUser(j.localId);
      },
      async updateUser(uid, d) {
        await it("/accounts:update", { localId: uid, ...d.password ? { password: d.password } : {}, ...d.email ? { email: d.email } : {}, ...d.displayName !== void 0 ? { displayName: d.displayName } : {}, ...d.disabled !== void 0 ? { disableUser: !!d.disabled } : {}, ...d.emailVerified !== void 0 ? { emailVerified: d.emailVerified } : {} });
        return auth.getUser(uid);
      },
      async setCustomUserClaims(uid, claims) {
        await it("/accounts:update", { localId: uid, customAttributes: JSON.stringify(claims || {}) });
      },
      async revokeRefreshTokens(uid) {
        await it("/accounts:update", { localId: uid, validSince: String(Math.floor(Date.now() / 1e3)) });
      },
      async generatePasswordResetLink(email) {
        const j = await it("/accounts:sendOobCode", { requestType: "PASSWORD_RESET", email, returnOobLink: true });
        return j.oobLink;
      },
      async createCustomToken(uid, claims) {
        const agora2 = Math.floor(Date.now() / 1e3);
        return assinarJwt({ aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit", iat: agora2, exp: agora2 + 3600, uid, ...claims ? { claims } : {} });
      },
      async generateEmailVerificationLink(email) {
        const j = await it("/accounts:sendOobCode", { requestType: "VERIFY_EMAIL", email, returnOobLink: true });
        return j.oobLink;
      }
    };
    getAuth = () => auth;
  }
});

// compat/functions.js
var HttpsError, STATUS, STATUS_HTTP, onCall, onSchedule, onDocumentWritten, onDocumentCreated, beforeUserSignedIn, defineString;
var init_functions = __esm({
  "compat/functions.js"() {
    init_env();
    HttpsError = class extends Error {
      constructor(code, message, details) {
        super(message);
        this.code = code;
        this.details = details;
        this.httpErrorCode = { status: STATUS[code] || "INTERNAL" };
      }
    };
    STATUS = { ok: "OK", cancelled: "CANCELLED", unknown: "UNKNOWN", "invalid-argument": "INVALID_ARGUMENT", "deadline-exceeded": "DEADLINE_EXCEEDED", "not-found": "NOT_FOUND", "already-exists": "ALREADY_EXISTS", "permission-denied": "PERMISSION_DENIED", "resource-exhausted": "RESOURCE_EXHAUSTED", "failed-precondition": "FAILED_PRECONDITION", aborted: "ABORTED", "out-of-range": "OUT_OF_RANGE", unimplemented: "UNIMPLEMENTED", internal: "INTERNAL", unavailable: "UNAVAILABLE", "data-loss": "DATA_LOSS", unauthenticated: "UNAUTHENTICATED" };
    STATUS_HTTP = { INVALID_ARGUMENT: 400, FAILED_PRECONDITION: 400, OUT_OF_RANGE: 400, UNAUTHENTICATED: 401, PERMISSION_DENIED: 403, NOT_FOUND: 404, ABORTED: 409, ALREADY_EXISTS: 409, RESOURCE_EXHAUSTED: 429, CANCELLED: 499, UNIMPLEMENTED: 501, UNAVAILABLE: 503, DEADLINE_EXCEEDED: 504, INTERNAL: 500, UNKNOWN: 500, DATA_LOSS: 500 };
    onCall = (_o, handler) => ({ __datacon: "chamada", handler: handler || _o });
    onSchedule = (o, handler) => ({ __datacon: "rotina", agenda: typeof o === "string" ? o : o.schedule, handler, run: (e) => handler(e || {}) });
    onDocumentWritten = (o, handler) => ({ __datacon: "gatilho", tipo: "escrita", padrao: typeof o === "string" ? o : o.document, handler });
    onDocumentCreated = (o, handler) => ({ __datacon: "gatilho", tipo: "criacao", padrao: typeof o === "string" ? o : o.document, handler });
    beforeUserSignedIn = () => ({ __datacon: "ignorar" });
    defineString = (nome, o = {}) => ({ value: () => String(env(nome, "") || (nome === "KMS_CHAVE" && env("CHAVE_MESTRA") ? "cloudflare/CHAVE_MESTRA" : o.default ?? "")), name: nome });
  }
});

// compat/app.js
var initializeApp, getApps;
var init_app = __esm({
  "compat/app.js"() {
    initializeApp = () => ({});
    getApps = () => [{}];
  }
});

// ../functions/src/lib/perms.ts
function pode(papel, chave, overrides) {
  if (NINGUEM.includes(chave)) return false;
  if (papel === "ADMIN") return true;
  if (!PAPEIS_EMPRESA.includes(papel)) return false;
  const p = papel;
  if (NUNCA[p]?.includes(chave)) return false;
  const ov = overrides?.[p]?.[chave];
  if (typeof ov === "boolean") return ov;
  return PADRAO[p]?.includes(chave) ?? false;
}
function limparOverrides(entrada) {
  const out = {};
  if (!entrada || typeof entrada !== "object") return out;
  for (const [papel, mapa] of Object.entries(entrada)) {
    if (papel === "ADMIN" || !PAPEIS_EMPRESA.includes(papel) || !mapa || typeof mapa !== "object") continue;
    const p = papel;
    for (const [chave, v] of Object.entries(mapa)) {
      const [mod, acao] = chave.split(".");
      if (!(mod in MODULOS) || !ACOES.includes(acao) || typeof v !== "boolean") continue;
      if (v && (NUNCA[p]?.includes(chave) || NINGUEM.includes(chave))) continue;
      (out[p] ??= {})[chave] = v;
    }
  }
  return out;
}
function podeCadastrarPapel(quem2, alvo2, overrides) {
  if (!PAPEIS_EMPRESA.includes(alvo2)) return false;
  if (quem2 === "ADMIN") return true;
  if (quem2 === "GERENTE") return alvo2 === "VENDEDOR" && pode(quem2, "usuarios.cadastrar", overrides);
  return false;
}
var PAPEIS_EMPRESA, NOME_PAPEL, ACOES, MODULOS, P, PADRAO, ESCOPO, NUNCA, NINGUEM;
var init_perms = __esm({
  "../functions/src/lib/perms.ts"() {
    "use strict";
    PAPEIS_EMPRESA = ["ADMIN", "GERENTE", "VENDEDOR", "CAIXA", "FINANCEIRO", "SUPORTE_INT"];
    NOME_PAPEL = {
      ADMIN: "Administrador da empresa",
      GERENTE: "Gerente",
      VENDEDOR: "Vendedor",
      CAIXA: "Operador de caixa",
      FINANCEIRO: "Financeiro",
      SUPORTE_INT: "Suporte interno"
    };
    ACOES = ["ver", "cadastrar", "alterar", "excluir", "aprovar", "transferir", "receber", "relatorios", "cancelar"];
    MODULOS = {
      vendas: "Vendas",
      estoque: "Estoque (aparelhos, capas, pel\xEDculas e acess\xF3rios)",
      custos: "Custos dos produtos",
      etiquetas: "Etiquetas",
      movimentacoes: "Movimenta\xE7\xF5es",
      inventario: "Invent\xE1rio",
      transferencias: "Transfer\xEAncias",
      protocolos: "Ordens e protocolos",
      devolucoes: "Trocas, devolu\xE7\xF5es e estornos",
      caixa: "DATACON CAIXA",
      clientes: "Clientes",
      garantias: "Garantias e assist\xEAncia",
      lojas: "Lojas",
      usuarios: "Gerentes e vendedores",
      fornecedores: "Fornecedores",
      compras: "Compras",
      financeiro: "Financeiro",
      comissoes: "Comiss\xF5es",
      metas: "Minhas Metas",
      campanhas: "Campanhas",
      ranking: "Ranking",
      suporte: "SOLUTION",
      relatorios: "Relat\xF3rios",
      auditoria: "Auditoria",
      intelligence: "DATACON Intelligence",
      administracao: "Administra\xE7\xE3o empresarial",
      configuracoes: "Configura\xE7\xF5es",
      acessoSuporte: "Acesso do suporte aos dados",
      documentos: "Documentos digitais",
      restaurante: "Restaurante (mesas, comandas, cozinha e delivery)"
    };
    P = (mod, ...a) => a.map((x) => `${mod}.${x}`);
    PADRAO = {
      GERENTE: [
        ...P("lojas", "ver"),
        ...P("usuarios", "ver", "cadastrar"),
        ...P("fornecedores", "ver"),
        ...P("compras", "ver", "cadastrar", "receber"),
        ...P("estoque", "ver", "cadastrar", "alterar"),
        ...P("etiquetas", "ver", "cadastrar"),
        ...P("movimentacoes", "ver", "cadastrar"),
        ...P("inventario", "ver", "cadastrar"),
        ...P("transferencias", "ver", "cadastrar", "transferir"),
        ...P("vendas", "ver", "cadastrar", "aprovar", "relatorios"),
        ...P("devolucoes", "ver", "cadastrar"),
        // na loja o gerente também abre, cobra e fecha o DATACON CAIXA (inclusive o caixa esquecido aberto, pelo DATACON Gestor)
        ...P("caixa", "ver", "cadastrar", "receber", "relatorios", "aprovar"),
        ...P("protocolos", "ver"),
        ...P("clientes", "ver", "cadastrar", "alterar"),
        ...P("garantias", "ver", "cadastrar"),
        ...P("metas", "ver"),
        ...P("campanhas", "ver"),
        ...P("ranking", "ver"),
        ...P("comissoes", "ver"),
        ...P("suporte", "ver", "cadastrar"),
        ...P("relatorios", "ver"),
        ...P("intelligence", "ver"),
        ...P("documentos", "ver", "cadastrar"),
        ...P("restaurante", "ver", "cadastrar", "alterar", "cancelar", "receber")
      ],
      VENDEDOR: [
        ...P("lojas", "ver"),
        ...P("vendas", "ver", "cadastrar"),
        ...P("estoque", "ver"),
        ...P("protocolos", "ver"),
        // o vendedor também abre, cobra e fecha o DATACON CAIXA (o administrador pode desligar em Configurações)
        ...P("caixa", "ver", "cadastrar", "receber"),
        ...P("clientes", "ver", "cadastrar"),
        ...P("garantias", "ver"),
        ...P("metas", "ver"),
        ...P("comissoes", "ver"),
        ...P("campanhas", "ver"),
        ...P("suporte", "ver", "cadastrar"),
        // no restaurante o vendedor é o garçom: abre comanda e lança pedidos
        ...P("restaurante", "ver", "cadastrar")
      ],
      CAIXA: [
        ...P("lojas", "ver"),
        ...P("caixa", "ver", "cadastrar", "receber"),
        ...P("estoque", "ver"),
        ...P("vendas", "ver"),
        ...P("protocolos", "ver"),
        ...P("clientes", "ver"),
        ...P("suporte", "ver", "cadastrar"),
        ...P("restaurante", "ver", "cadastrar", "receber")
      ],
      FINANCEIRO: [
        ...P("financeiro", "ver", "cadastrar", "alterar", "aprovar", "relatorios"),
        ...P("custos", "ver"),
        ...P("estoque", "ver"),
        ...P("movimentacoes", "ver"),
        ...P("caixa", "ver", "relatorios"),
        ...P("vendas", "ver", "relatorios"),
        ...P("protocolos", "ver"),
        ...P("fornecedores", "ver", "cadastrar", "alterar"),
        ...P("compras", "ver", "cadastrar", "alterar", "receber"),
        ...P("comissoes", "ver", "aprovar"),
        ...P("lojas", "ver"),
        ...P("relatorios", "ver"),
        ...P("suporte", "ver", "cadastrar"),
        ...P("documentos", "ver", "cadastrar")
      ],
      SUPORTE_INT: [...P("suporte", "ver", "cadastrar", "alterar"), ...P("protocolos", "ver"), ...P("usuarios", "ver"), ...P("lojas", "ver")]
    };
    ESCOPO = {
      ADMIN: "todas",
      FINANCEIRO: "todas",
      GERENTE: "lojas",
      CAIXA: "lojas",
      SUPORTE_INT: "todas",
      VENDEDOR: "proprio"
    };
    NUNCA = {
      // só o administrador da empresa cadastra lojas, gerentes e vendedores
      GERENTE: ["usuarios.cadastrar", "usuarios.alterar", "lojas.cadastrar", "lojas.alterar"],
      VENDEDOR: ["custos.ver", "protocolos.cancelar", "protocolos.excluir", "vendas.excluir", "auditoria.ver", "financeiro.ver", "administracao.ver", "acessoSuporte.ver", "configuracoes.ver", "ranking.ver"]
    };
    NINGUEM = ["auditoria.alterar", "auditoria.excluir", "auditoria.cadastrar"];
  }
});

// ../functions/src/contexto.ts
function exigirLogin(req) {
  if (!req.auth?.uid) throw erro("unauthenticated", "Entre no DATACON para continuar.");
  return req.auth.uid;
}
function exigirCodigoSeAtivo(req) {
  if (req.auth?.token.exige2fa && !loginComDoisFatores(req)) throw erro("unauthenticated", "Digite o c\xF3digo do aplicativo autenticador para continuar.");
}
async function exigirPlataforma(req, papeis = ["OWNER"]) {
  const uid = exigirLogin(req);
  const papel = req.auth.token.plat;
  if (!papel || !papeis.includes(papel)) throw erro("permission-denied", "Fun\xE7\xE3o exclusiva da administra\xE7\xE3o da plataforma.");
  if (!loginComDoisFatores(req)) throw erro("failed-precondition", "Ative e use a verifica\xE7\xE3o em duas etapas para acessar a administra\xE7\xE3o da plataforma.");
  const u = await db.collection("plataforma").doc("equipe").collection("usuarios").doc(uid).get();
  if (!u.exists || u.get("ativo") !== true || u.get("papel") !== papel) throw erro("permission-denied", "Acesso da plataforma inativo.");
  return { uid, papel, nome: String(u.get("nome") || "") };
}
async function exigirEmpresa(req) {
  const uid = exigirLogin(req);
  const tid = req.auth.token.tid;
  const plat = Boolean(req.auth.token.plat);
  if (plat && !(tid && tid.startsWith("DEMO-"))) throw erro("permission-denied", "Contas da plataforma n\xE3o acessam dados de empresas.");
  if (plat && !loginComDoisFatores(req)) throw erro("failed-precondition", "Use a verifica\xE7\xE3o em duas etapas para entrar na empresa de teste.");
  exigirCodigoSeAtivo(req);
  if (!tid) throw erro("failed-precondition", "Selecione a empresa para continuar.");
  const tenantRef = db.collection("tenants").doc(tid);
  const [t, m] = await Promise.all([tenantRef.get(), tenantRef.collection("membros").doc(uid).get()]);
  if (!t.exists) throw erro("permission-denied", "Empresa n\xE3o encontrada.");
  if (plat && t.get("demoDe") !== uid) throw erro("permission-denied", "Contas da plataforma n\xE3o acessam dados de empresas.");
  if (t.get("situacao") !== "ATIVA") throw erro("permission-denied", "O ambiente desta empresa est\xE1 suspenso. Fale com o administrador da empresa.");
  if (!m.exists || m.get("status") !== "ATIVO") throw erro("permission-denied", "Seu acesso a esta empresa est\xE1 bloqueado ou pendente.");
  const papel = m.get("papel");
  return {
    uid,
    tid,
    papel,
    nome: String(m.get("nome") || ""),
    lojas: m.get("lojas") || [],
    escopo: ESCOPO[papel] || "proprio",
    overrides: t.get("permissoes") || {},
    tenantRef,
    empresaNome: String(t.get("nome") || ""),
    empresaId: String(t.get("idEmpresa") || "")
  };
}
function exigirPermissao(c, chave) {
  if (!pode(c.papel, chave, c.overrides)) throw erro("permission-denied", "Seu perfil n\xE3o tem permiss\xE3o para esta opera\xE7\xE3o.");
}
function exigirLoja(c, lojaId) {
  if (c.escopo === "todas") return;
  if (!c.lojas.includes(lojaId)) throw erro("permission-denied", "Esta loja n\xE3o est\xE1 entre as suas lojas autorizadas.");
}
var db, auth2, REGIAO, erro, loginComDoisFatores, agora;
var init_contexto = __esm({
  "../functions/src/contexto.ts"() {
    "use strict";
    init_app();
    init_firestore();
    init_auth();
    init_functions();
    init_perms();
    if (!getApps().length) initializeApp();
    db = getFirestore();
    auth2 = getAuth();
    REGIAO = "southamerica-east1";
    erro = (codigo3, msg) => new HttpsError(codigo3, msg);
    loginComDoisFatores = (req) => req.auth?.token.mfa === req.auth?.token.auth_time || Array.isArray(req.auth?.token.mfas) && req.auth.token.mfas.includes(Number(req.auth?.token.auth_time)) || !!req.auth?.token.firebase?.sign_in_second_factor;
    agora = () => Date.now();
  }
});

// ../functions/src/lib/cadeia.ts
import { createHash } from "node:crypto";
function estavel(v) {
  if (v === null || v === void 0) return "null";
  if (typeof v === "number") return Number.isFinite(v) ? JSON.stringify(v) : "null";
  if (typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(estavel).join(",") + "]";
  const o = v;
  return "{" + Object.keys(o).filter((k) => o[k] !== void 0).sort().map((k) => JSON.stringify(k) + ":" + estavel(o[k])).join(",") + "}";
}
function hashDo(r) {
  const { hash: _h, ...resto } = r;
  return sha256(r.prevHash + "|" + estavel(resto));
}
function verificarCadeia(regs) {
  const l = [...regs].sort((a, b) => a.seq - b.seq);
  let prev = GENESE;
  for (let i = 0; i < l.length; i++) {
    const r = l[i];
    if (r.seq !== i + 1) return { ok: false, total: l.length, quebraEm: i + 1, motivo: `registro ${i + 1} ausente (sequ\xEAncia pulou para ${r.seq})` };
    if (r.prevHash !== prev) return { ok: false, total: l.length, quebraEm: r.seq, motivo: "encadeamento divergente" };
    if (hashDo(r) !== r.hash) return { ok: false, total: l.length, quebraEm: r.seq, motivo: "conte\xFAdo alterado" };
    prev = r.hash;
  }
  return { ok: true, total: l.length };
}
var sha256, GENESE;
var init_cadeia = __esm({
  "../functions/src/lib/cadeia.ts"() {
    "use strict";
    sha256 = (s) => createHash("sha256").update(s, "utf8").digest("hex");
    GENESE = "0".repeat(64);
  }
});

// ../functions/src/comum.ts
import { randomBytes } from "node:crypto";
function aoRecusar(nome, f) {
  observadores[nome] = f;
}
async function comIdempotencia(nome, req, fn) {
  const chave = req.data?._idem, tid = req.auth?.token?.tid, uid = req.auth?.uid;
  if (!IDEMPOTENTES.has(nome) || typeof chave !== "string" || !/^[A-Za-z0-9-]{16,64}$/.test(chave) || !tid || !uid || req.auth?.token?.plat) return fn(req);
  const ref = db.collection("tenants").doc(String(tid)).collection("idempotencia").doc(`${uid}_${chave}`);
  try {
    await ref.create({ fn: nome, status: "PROCESSANDO", em: agora(), expira: new Date(agora() + 30 * 864e5) });
  } catch {
    const s = await ref.get();
    if (s.get("fn") !== nome) throw new HttpsError("invalid-argument", "Chave de opera\xE7\xE3o reutilizada em outra opera\xE7\xE3o.");
    if (s.get("status") === "OK") return s.get("resultado");
    throw new HttpsError("aborted", "Esta opera\xE7\xE3o j\xE1 est\xE1 sendo processada. Aguarde alguns segundos.");
  }
  try {
    const r = await fn(req);
    await ref.set({ fn: nome, status: "OK", resultado: JSON.parse(JSON.stringify(r ?? null)), em: agora(), expira: new Date(agora() + 30 * 864e5) });
    return r;
  } catch (e) {
    await ref.delete().catch(() => null);
    throw e;
  }
}
async function emManutencao() {
  if (Date.now() - manut.em > 2e4) {
    const d = await db.collection("statusSistema").doc("manutencao").get().catch(() => null);
    manut = { em: Date.now(), ativo: !!d?.get("ativo"), msg: String(d?.get("mensagem") || "") };
  }
  return manut;
}
function chamada(nome, fn) {
  return onCall({ region: REGIAO, cors: true }, async (req) => {
    if (!req.auth?.token?.plat) {
      const m = await emManutencao();
      if (m.ativo) throw new HttpsError("unavailable", `DATACON em manuten\xE7\xE3o. ${m.msg || "Volte em instantes."}`);
    }
    try {
      return await comIdempotencia(nome, req, fn);
    } catch (e) {
      if (e instanceof HttpsError) {
        if (observadores[nome]) await observadores[nome](req, e).catch(() => null);
        throw e;
      }
      const ref = db.collection("plataforma").doc("tecnico").collection("erros").doc();
      await ref.set({ funcao: nome, em: agora(), mensagem: String(e?.message || e).slice(0, 500), uid: req.auth?.uid || null, tid: req.auth?.token?.tid || null }).catch(() => {
      });
      throw new HttpsError("internal", `N\xE3o foi poss\xEDvel concluir a opera\xE7\xE3o. C\xF3digo do erro: ${ref.id}`);
    }
  });
}
function novoToken() {
  const token = randomBytes(24).toString("base64url");
  return { token, hash: sha256(token) };
}
function notificar(tx, tid, para, tipo, texto2, ref, lojaId) {
  tx.create(db.collection("tenants").doc(tid).collection("notificacoes").doc(), { para, tipo, texto: texto2, ref: ref || null, lojaId: lojaId || null, lida: false, em: agora() });
}
var APP_URL, observadores, IDEMPOTENTES, manut, esquecerManutencao, senhaForte;
var init_comum = __esm({
  "../functions/src/comum.ts"() {
    "use strict";
    init_functions();
    init_functions();
    init_contexto();
    init_cadeia();
    APP_URL = defineString("APP_URL", { default: "https://datacon-homolog.web.app" });
    observadores = {};
    IDEMPOTENTES = /* @__PURE__ */ new Set(["criarVenda", "registrarContagem", "abrirChamado", "confirmarPagamento", "movimentarAcessorio"]);
    manut = { em: 0, ativo: false, msg: "" };
    esquecerManutencao = () => {
      manut.em = 0;
    };
    senhaForte = (s) => typeof s === "string" && /^\d{6}$/.test(s);
  }
});

// ../functions/src/lib/idEmpresa.ts
var ehIdEmpresa, normIdEmpresa;
var init_idEmpresa = __esm({
  "../functions/src/lib/idEmpresa.ts"() {
    "use strict";
    ehIdEmpresa = (x) => /^DC\d{8}$/.test(String(x || ""));
    normIdEmpresa = (x) => {
      const d = String(x || "").toUpperCase().replace(/[^0-9]/g, "");
      return d.length === 8 ? `DC${d}` : "";
    };
  }
});

// ../functions/src/idEmpresa.ts
import { randomInt } from "node:crypto";
async function garantirIdEmpresa(tid) {
  const t = await db.collection("tenants").doc(tid).get();
  if (!t.exists) throw erro("not-found", "Empresa n\xE3o encontrada.");
  if (ehIdEmpresa(t.get("idEmpresa"))) return t.get("idEmpresa");
  for (let i = 0; i < 12; i++) {
    const id2 = `DC${randomInt(1e7, 1e8)}`;
    const ok = await db.runTransaction(async (tx) => {
      const [s, tt] = await Promise.all([tx.get(IDS.doc(id2)), tx.get(db.collection("tenants").doc(tid))]);
      if (s.exists) return false;
      if (ehIdEmpresa(tt.get("idEmpresa"))) return true;
      tx.create(IDS.doc(id2), { tid, criadoEm: agora() });
      tx.update(tt.ref, { idEmpresa: id2 });
      tx.set(EMPRESAS.doc(tid), { idEmpresa: id2 }, { merge: true });
      return true;
    }).catch(() => false);
    if (ok) return (await db.collection("tenants").doc(tid).get()).get("idEmpresa");
  }
  throw erro("resource-exhausted", "N\xE3o foi poss\xEDvel gerar o ID da empresa.");
}
async function tidPorIdEmpresa(id2) {
  const s = await IDS.doc(id2).get();
  return s.exists ? String(s.get("tid")) : null;
}
var IDS, EMPRESAS;
var init_idEmpresa2 = __esm({
  "../functions/src/idEmpresa.ts"() {
    "use strict";
    init_contexto();
    init_idEmpresa();
    IDS = db.collection("idsEmpresa");
    EMPRESAS = db.collection("plataforma").doc("registro").collection("empresas");
  }
});

// ../functions/src/matriculas.ts
import { randomInt as randomInt2 } from "node:crypto";
async function novaMatricula(dados) {
  for (let i = 0; i < 12; i++) {
    const m = `M${randomInt2(1e6, 1e7)}`;
    const ok = await db.runTransaction(async (tx) => {
      const s = await tx.get(MAT.doc(m));
      if (s.exists) return false;
      tx.create(MAT.doc(m), { ...dados, tid: dados.tid || null, criadoEm: agora() });
      return true;
    }).catch(() => false);
    if (ok) return m;
  }
  throw erro("resource-exhausted", "N\xE3o foi poss\xEDvel gerar a matr\xEDcula. Tente de novo.");
}
async function reservarMatriculaConvite(tid, conviteId, email) {
  const ref = T(tid).collection("convites").doc(conviteId), c = await ref.get();
  if (ehMatricula(c.get("matricula"))) return c.get("matricula");
  const mat = await novaMatricula({ tipo: "MEMBRO", uid: "", tid, email });
  await Promise.all([ref.update({ matricula: mat }), MAT.doc(mat).update({ conviteId })]);
  return mat;
}
async function vincularMatriculaReservada(tid, uid, mat) {
  if (!ehMatricula(mat)) return;
  await Promise.all([MAT.doc(mat).set({ uid }, { merge: true }), T(tid).collection("membros").doc(uid).update({ matricula: mat })]);
}
async function garantirMatriculaMembro(tid, uid) {
  const ref = T(tid).collection("membros").doc(uid), m = await ref.get();
  if (!m.exists) throw erro("not-found", "Usu\xE1rio n\xE3o encontrado.");
  if (ehMatricula(m.get("matricula"))) return m.get("matricula");
  const u = await auth2.getUser(uid);
  const mat = await novaMatricula({ tipo: "MEMBRO", uid, tid, email: String(u.email || "") });
  await ref.update({ matricula: mat, ...m.get("matricula") ? { matriculaAntiga: m.get("matricula") } : {} });
  return mat;
}
async function garantirMatriculaSuporte(uid) {
  const ref = EQUIPE.doc(uid), s = await ref.get();
  if (!s.exists) throw erro("not-found", "Atendente n\xE3o encontrado.");
  if (ehMatricula(s.get("matricula"))) return s.get("matricula");
  const u = await auth2.getUser(uid);
  const mat = await novaMatricula({ tipo: "SUPORTE", uid, email: String(u.email || "") });
  await ref.update({ matricula: mat, ...s.get("matricula") ? { matriculaAntiga: s.get("matricula") } : {} });
  return mat;
}
var MAT, T, EQUIPE, ehMatricula, normMatricula, minhaMatricula, gerarMatriculasTodas, entrarComMatricula;
var init_matriculas = __esm({
  "../functions/src/matriculas.ts"() {
    "use strict";
    init_contexto();
    init_comum();
    init_idEmpresa2();
    MAT = db.collection("matriculas");
    T = (tid) => db.collection("tenants").doc(tid);
    EQUIPE = db.collection("plataforma").doc("equipe").collection("usuarios");
    ehMatricula = (m) => /^M\d{7,8}$/.test(String(m || ""));
    normMatricula = (x) => {
      const d = String(x || "").toUpperCase().replace(/[^M0-9]/g, "").replace(/^M?/, "");
      return /^\d{7,8}$/.test(d) ? `M${d}` : "";
    };
    minhaMatricula = chamada("minhaMatricula", async (req) => {
      const uid = req.auth?.uid;
      if (!uid) throw erro("unauthenticated", "Entre para continuar.");
      if (req.auth.token.plat) return { matricula: await garantirMatriculaSuporte(uid) };
      const tid = String(req.data?.tid || "");
      if (!tid) throw erro("invalid-argument", "Empresa n\xE3o informada.");
      return { matricula: await garantirMatriculaMembro(tid, uid) };
    });
    gerarMatriculasTodas = chamada("gerarMatriculasTodas", async (req) => {
      await exigirPlataforma(req, ["OWNER"]);
      let n = 0;
      for (const u of (await EQUIPE.get()).docs) if (!ehMatricula(u.get("matricula"))) {
        await garantirMatriculaSuporte(u.id).catch(() => null);
        n++;
      }
      for (const t of (await db.collection("tenants").limit(500).get()).docs) await garantirIdEmpresa(t.id).catch(() => null);
      for (const t of (await db.collection("tenants").limit(500).get()).docs)
        for (const m of (await t.ref.collection("membros").get()).docs) if (!ehMatricula(m.get("matricula")) && !m.get("removido")) {
          await garantirMatriculaMembro(t.id, m.id).catch(() => null);
          n++;
        }
      return { geradas: n };
    });
    entrarComMatricula = chamada("entrarComMatricula", async (req) => {
      const d = req.data || {}, mat = normMatricula(d.matricula), senha = String(d.senha || ""), chave = String(process.env.FIREBASE_API_KEY || d.chaveWeb || "");
      if (!mat) throw erro("invalid-argument", "Matr\xEDcula inv\xE1lida: s\xE3o 7 n\xFAmeros (o M \xE9 opcional).");
      if (!senha) throw erro("invalid-argument", "Digite a senha.");
      if (!/^[A-Za-z0-9_-]{20,60}$/.test(chave)) throw erro("failed-precondition", "Entrada por matr\xEDcula indispon\xEDvel neste aplicativo.");
      const ref = MAT.doc(mat), s = await ref.get();
      if (Number(s.get("bloqueadoAte")) > agora()) throw erro("resource-exhausted", "Muitas tentativas erradas. Tente de novo em alguns minutos.");
      const falha2 = async () => {
        if (s.exists) {
          const f = (Number(s.get("falhas")) || 0) + 1;
          await ref.update(f >= 5 ? { falhas: 0, bloqueadoAte: agora() + 15 * 6e4 } : { falhas: f }).catch(() => null);
        }
        throw erro("permission-denied", "Matr\xEDcula ou senha incorreta.");
      };
      if (!s.exists || !s.get("email")) return falha2();
      if (d.portal === "metas") {
        if (!["MEMBRO", "SUPORTE"].includes(s.get("tipo"))) return falha2();
      } else if (d.portal === "suporte" || d.portal === "master") {
        if (s.get("tipo") !== "SUPORTE") return falha2();
      } else if (s.get("tipo") !== "MEMBRO") return falha2();
      const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(chave)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: s.get("email"), password: senha, returnSecureToken: false }) });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        if (/USER_DISABLED/.test(j?.error?.message || "")) throw erro("permission-denied", "Acesso bloqueado. Fale com o administrador.");
        if (/TOO_MANY/.test(j?.error?.message || "")) throw erro("resource-exhausted", "Muitas tentativas. Tente de novo em alguns minutos.");
        return falha2();
      }
      if (s.get("falhas")) await ref.update({ falhas: 0 }).catch(() => null);
      const token = await auth2.createCustomToken(String(s.get("uid")));
      return { token, tid: s.get("tid") || null };
    });
  }
});

// ../functions/src/lib/auditoria.ts
async function prepararAuditoria(db2, tx, escopo) {
  const base = escopo === "plataforma" ? db2.collection("plataforma").doc("auditoria") : db2.doc(escopo);
  const meta = escopo === "plataforma" ? db2.collection("plataforma").doc("auditoriaMeta") : base.collection("meta").doc("auditoria");
  const col13 = escopo === "plataforma" ? db2.collection("plataforma").doc("auditoria").collection("registros") : base.collection("auditoria");
  const snap = await tx.get(meta);
  let seq = snap.exists ? Number(snap.get("seq")) || 0 : 0;
  let prev = snap.exists ? String(snap.get("ultimoHash") || GENESE) : GENESE;
  let usado = false;
  return {
    registrar(d) {
      seq += 1;
      const r = {
        seq,
        em: Date.now(),
        escopo,
        operacao: d.operacao,
        uid: d.uid,
        nome: d.nome ?? "",
        papel: d.papel ?? "",
        loja: d.loja ?? null,
        alvo: d.alvo ?? null,
        motivo: d.motivo ?? null,
        protocolo: d.protocolo ?? null,
        autorizacao: d.autorizacao ?? null,
        antes: d.antes ?? null,
        depois: d.depois ?? null,
        prevHash: prev
      };
      r.hash = hashDo(r);
      prev = r.hash;
      tx.create(col13.doc(String(seq).padStart(10, "0")), r);
      usado = true;
      return r;
    },
    /** Grava o ponteiro da cadeia. Chamar uma vez, no fim da transação. */
    fechar() {
      if (usado) tx.set(meta, { seq, ultimoHash: prev, atualizadoEm: Date.now() });
    }
  };
}
function colecaoAuditoria(db2, escopo) {
  return escopo === "plataforma" ? db2.collection("plataforma").doc("auditoria").collection("registros") : db2.doc(escopo).collection("auditoria");
}
var init_auditoria = __esm({
  "../functions/src/lib/auditoria.ts"() {
    "use strict";
    init_cadeia();
  }
});

// ../functions/src/lib/valida.ts
function cpfValido(v) {
  const c = soDigitos(v);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (base, peso) => {
    let s = 0;
    for (let i = 0; i < base.length; i++) s += Number(base[i]) * (peso - i);
    const r = s * 10 % 11;
    return r === 10 ? 0 : r;
  };
  return dv(c.slice(0, 9), 10) === Number(c[9]) && dv(c.slice(0, 10), 11) === Number(c[10]);
}
function cnpjValido(v) {
  const c = soDigitos(v);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const dv = (base) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = base.split("").reduce((a, d, i) => a + Number(d) * pesos[i], 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(c.slice(0, 12)) === Number(c[12]) && dv(c.slice(0, 13)) === Number(c[13]);
}
var soDigitos, emailValido, DOMINIO_CPF, emailDoCpf, codigo, texto, UFS, codigoEmpresa;
var init_valida = __esm({
  "../functions/src/lib/valida.ts"() {
    "use strict";
    soDigitos = (v) => String(v ?? "").replace(/\D/g, "");
    emailValido = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v ?? "").trim());
    DOMINIO_CPF = "cpf.datacon.app";
    emailDoCpf = (cpf) => `${soDigitos(cpf)}@${DOMINIO_CPF}`;
    codigo = (prefixo, n, largura = 5) => `${prefixo}-${String(n).padStart(largura, "0")}`;
    texto = (v, max = 200) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);
    UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
    codigoEmpresa = (tid) => {
      const n = Number(String(tid || "").split("-")[1]);
      return Number.isFinite(n) && n > 0 ? String(1e3 + n) : String(tid || "");
    };
  }
});

// ../functions/src/lib/mensagens.ts
function linksDe(sistema, caixa) {
  const s = sistema.replace(/\/?$/, "/");
  return { sistema: s, cadastro: s + "cadastro", caixa: (caixa || s.replace(/datacon\/$/, "datacon-caixa/")).replace(/\/?$/, "/") };
}
function mensagem(m, L, d = {}) {
  const ola = `Ol\xE1${d.nome ? ", " + d.nome.split(" ")[0] : ""}!`, emp = d.empresa ? " da " + d.empresa : " da sua empresa";
  if (m === "cadastro") return { assunto: "Cadastro da sua empresa no DATACON", texto: `${ola}

Segue o link para cadastrar a sua empresa no DATACON, o sistema de gest\xE3o da revenda (vendas, estoque, caixa, comiss\xF5es e metas):
${L.cadastro}

Como fazer:
1. Abra o link e preencha os dados da empresa e do respons\xE1vel (ele ser\xE1 o administrador do sistema).
2. Confirme o e-mail pelo link que chega na sua caixa de entrada.
3. Assim que aprovarmos o cadastro, voc\xEA recebe a confirma\xE7\xE3o e j\xE1 pode entrar.

Qualquer d\xFAvida, \xE9 s\xF3 responder esta mensagem.
Equipe DATACON` };
  if (m === "recebido") return { assunto: "Recebemos o cadastro da sua empresa no DATACON", texto: `${ola}

Recebemos o pedido de cadastro${emp} no DATACON. A nossa equipe vai conferir os dados e voc\xEA recebe a resposta por e-mail.

Assim que o cadastro for aprovado, voc\xEA entra em:
${L.sistema}
com este e-mail e a senha que voc\xEA criou.

Equipe DATACON` };
  if (m === "aprovada") return { assunto: `Cadastro aprovado${d.empresa ? " - " + d.empresa : ""}: acesso ao DATACON`, texto: `${ola}

O cadastro${emp} no DATACON foi aprovado. Seja bem-vindo(a)!

Sistema (administrador, gerentes e vendedores):
${L.sistema}
${d.matricula ? `Sua matr\xEDcula: ${d.matricula}. Para entrar, digite s\xF3 os n\xFAmeros (${d.matricula.slice(1)}) ou o seu e-mail, e a senha que voc\xEA criou no cadastro.` : `Entre com o seu e-mail${d.email ? " (" + d.email + ")" : ""} e a senha que voc\xEA criou no cadastro.`}

Portal do caixa:
${L.caixa}

Primeiros passos:
1. Cadastre as suas lojas (menu Lojas).
2. Em "Gerentes e vendedores", cadastre a equipe: o sistema gera o link de acesso de cada pessoa para enviar pelo WhatsApp.
3. Gerentes, vendedores e caixas entram com CPF e a senha criada pelo link.

Dica: no celular, abra o link e toque em "Adicionar \xE0 tela inicial" para usar como aplicativo.

Equipe DATACON` };
  if (m === "reprovada") return { assunto: "Cadastro da sua empresa no DATACON", texto: `${ola}

Analisamos o pedido de cadastro${emp} no DATACON e, por enquanto, ele n\xE3o p\xF4de ser aprovado.

Motivo: ${d.motivo || "dados incompletos ou divergentes."}

Voc\xEA pode corrigir os dados e enviar um novo cadastro pelo link:
${L.cadastro}

Se tiver d\xFAvidas, \xE9 s\xF3 responder esta mensagem.
Equipe DATACON` };
  if (m === "caixa") return { assunto: "Acesso ao portal do caixa DATACON", texto: `${ola}

Este \xE9 o endere\xE7o do portal do caixa DATACON:
${L.caixa}

Entre com o seu CPF e a senha. No primeiro acesso, escolha a loja deste caixa: ela fica guardada no aparelho.

Equipe DATACON` };
  return { assunto: "Acesso ao DATACON", texto: `${ola}

Este \xE9 o endere\xE7o do DATACON:
${L.sistema}

Administrador entra com o e-mail; gerente e vendedor, com o CPF. Use a senha criada pelo link de acesso.
No celular, toque em "Adicionar \xE0 tela inicial" para usar como aplicativo.

Equipe DATACON` };
}
var init_mensagens = __esm({
  "../functions/src/lib/mensagens.ts"() {
    "use strict";
  }
});

// ../functions/src/email.ts
function html(titulo, corpo, rico = false) {
  const ps = rico ? corpo : corpo.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${esc(p).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#1D4ED8;font-weight:bold">$1</a>').replace(/\n/g, "<br>")}</p>`).join("");
  return `<!doctype html><html><body style="margin:0;background:#EEF2F8;font-family:Arial,Helvetica,sans-serif;color:#13213D">
<div style="max-width:580px;margin:0 auto;padding:24px 14px"><div style="background:linear-gradient(115deg,#0B3A86,#011D46);color:#fff;border-radius:14px 14px 0 0;padding:18px 22px;font-size:20px;font-weight:bold;letter-spacing:.04em">DATACON<div style="font-size:14px;font-weight:normal;color:#9CC3FF;margin-top:4px">${esc(titulo)}</div></div>
<div style="background:#fff;border-radius:0 0 14px 14px;padding:22px;font-size:15px;line-height:1.55">${ps}</div>
<p style="font-size:12px;color:#7A86A3;text-align:center;margin-top:14px">Mensagem enviada pelo DATACON \xB7 Solu\xE7\xF5es que impulsionam seu neg\xF3cio</p></div></body></html>`;
}
async function enviarEmail(para, assunto, corpo, origem, anexos = []) {
  const rico = /^\s*<(p|div|table|ol|h\d)[\s>]/i.test(corpo);
  let res = { ok: false, erro: "Envio autom\xE1tico de e-mail n\xE3o configurado (Brevo)." };
  if (emailLigado() && emailValido(para)) {
    try {
      const r = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": env2("BREVO_API_KEY"), "Content-Type": "application/json", accept: "application/json" },
        body: JSON.stringify({ sender: { email: env2("BREVO_REMETENTE"), name: env2("BREVO_REMETENTE_NOME") || "DATACON" }, to: [{ email: para }], subject: assunto, htmlContent: html(assunto, corpo, rico), textContent: rico ? corpo.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|li|h\d|div|tr)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/\n{3,}/g, "\n\n").trim() : corpo, ...anexos.length ? { attachment: anexos.map((a) => ({ name: a.nome, content: a.base64 })) } : {} })
      });
      const j = await r.json().catch(() => ({}));
      res = r.ok ? { ok: true } : { ok: false, erro: `Brevo ${r.status}: ${j.message || j.code || "erro"}` };
    } catch (e) {
      res = { ok: false, erro: String(e?.message || e).slice(0, 200) };
    }
  } else if (emailLigado()) res = { ok: false, erro: "E-mail do destinat\xE1rio inv\xE1lido." };
  await db.collection("plataforma").doc("tecnico").collection("emails").add({ para, assunto, origem, ok: res.ok, erro: res.erro || null, em: agora() }).catch(() => null);
  return res;
}
function emailSuporte(o) {
  const e = (x) => esc(String(x || ""));
  const p = (x) => `<p style="margin:0 0 14px">${e(x).replace(/\n/g, "<br>")}</p>`;
  return `<div>${o.ola ? p(o.ola) : ""}${(o.texto || []).map(p).join("")}
${o.destaque ? `<div style="background:#EEF3FF;border:1px solid #C7D7FE;border-radius:12px;padding:14px 16px;margin:0 0 16px;font-size:15px;color:#1E3A8A">${e(o.destaque)}</div>` : ""}
${(o.passos || []).length ? `<table role="presentation" style="width:100%;border-collapse:separate;border-spacing:0 8px;margin:0 0 10px">${o.passos.map((x, i) => `<tr><td style="width:34px;vertical-align:top"><div style="width:28px;height:28px;border-radius:50%;background:#1D4ED8;color:#fff;font-weight:bold;text-align:center;line-height:28px;font-size:14px">${i + 1}</div></td><td style="background:#F8FAFC;border:1px solid #E3E8F0;border-radius:10px;padding:10px 12px;font-size:14.5px">${e(x)}</td></tr>`).join("")}</table>` : ""}
${o.botao ? `<p style="text-align:center;margin:22px 0"><a href="${e(o.botao.url)}" style="background:#1D4ED8;color:#fff;padding:13px 26px;border-radius:10px;text-decoration:none;font-weight:bold;display:inline-block">${e(o.botao.texto)}</a></p>` : ""}
${o.nota ? `<p style="margin:16px 0 0;color:#64748B;font-size:12.5px">${e(o.nota)}</p>` : ""}
${o.assinatura ? `<p style="margin:18px 0 0;font-size:13.5px;color:#334155">${e(o.assinatura)}</p>` : ""}</div>`;
}
var env2, emailLigado, links, esc, enviarModelo, statusEmail, enviarEmailCliente;
var init_email = __esm({
  "../functions/src/email.ts"() {
    "use strict";
    init_contexto();
    init_comum();
    init_valida();
    init_mensagens();
    env2 = (k) => String(process.env[k] || "");
    emailLigado = () => !!(env2("BREVO_API_KEY") && env2("BREVO_REMETENTE"));
    links = () => linksDe(APP_URL.value(), env2("URL_CAIXA") || void 0);
    esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    enviarModelo = (m, d, origem) => {
      const x = mensagem(m, links(), d);
      return d.email ? enviarEmail(d.email, x.assunto, x.texto, origem) : Promise.resolve({ ok: false, erro: "sem e-mail" });
    };
    statusEmail = chamada("statusEmail", async (req) => {
      await exigirPlataforma(req, ["OWNER"]);
      const ult = await db.collection("plataforma").doc("tecnico").collection("emails").orderBy("em", "desc").limit(20).get();
      return { ligado: emailLigado(), remetente: env2("BREVO_REMETENTE") || null, ultimos: ult.docs.map((d) => d.data()) };
    });
    enviarEmailCliente = chamada("enviarEmailCliente", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER"]);
      const para = String(req.data?.para || "").trim().toLowerCase(), assunto = texto(req.data?.assunto, 150), corpo = String(req.data?.texto || "").slice(0, 8e3);
      if (!emailValido(para)) throw erro("invalid-argument", "Informe um e-mail v\xE1lido.");
      if (assunto.length < 3 || corpo.trim().length < 10) throw erro("invalid-argument", "Escreva o assunto e a mensagem.");
      if (!emailLigado()) throw erro("failed-precondition", "O envio autom\xE1tico de e-mail ainda n\xE3o foi configurado (Brevo).");
      const r = await enviarEmail(para, assunto, corpo, "manual:" + p.uid);
      if (!r.ok) throw erro("failed-precondition", "N\xE3o foi poss\xEDvel enviar: " + r.erro);
      return { ok: true };
    });
  }
});

// compat/kms.js
import { createCipheriv, createDecipheriv, randomBytes as randomBytes2 } from "node:crypto";
var mestra, KeyManagementServiceClient;
var init_kms = __esm({
  "compat/kms.js"() {
    init_env();
    mestra = () => {
      const k = Buffer.from(String(env("CHAVE_MESTRA") || ""), "base64");
      if (k.length !== 32) throw new Error("CHAVE_MESTRA ausente ou inv\xE1lida (precisa de 32 bytes em base64).");
      return k;
    };
    KeyManagementServiceClient = class {
      async encrypt({ plaintext, additionalAuthenticatedData }) {
        const iv = randomBytes2(12), c = createCipheriv("aes-256-gcm", mestra(), iv);
        if (additionalAuthenticatedData) c.setAAD(Buffer.from(additionalAuthenticatedData));
        const ct = Buffer.concat([c.update(Buffer.from(plaintext)), c.final()]);
        return [{ ciphertext: Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), ct]) }];
      }
      async decrypt({ ciphertext, additionalAuthenticatedData }) {
        const b = Buffer.from(ciphertext);
        if (b[0] !== 1) throw new Error("Formato de chave desconhecido");
        const d = createDecipheriv("aes-256-gcm", mestra(), b.subarray(1, 13));
        d.setAuthTag(b.subarray(13, 29));
        if (additionalAuthenticatedData) d.setAAD(Buffer.from(additionalAuthenticatedData));
        return [{ plaintext: Buffer.concat([d.update(b.subarray(29)), d.final()]) }];
      }
    };
  }
});

// ../functions/src/chaves.ts
import { randomBytes as randomBytes3 } from "node:crypto";
async function chaveDaEmpresa(tid) {
  return envelope(tid, db.collection("tenants").doc(tid).collection("meta").doc("chave"), tid);
}
async function chaveDaPlataforma() {
  return envelope("__plataforma__", db.collection("plataforma").doc("chave"), "DATACON-PLATAFORMA");
}
async function envelope(id2, ref, aadTxt) {
  const tid = id2;
  const c = cache.get(tid);
  if (c && Date.now() - c.em < 10 * 6e4) return c.k;
  const nome = KMS_CHAVE.value();
  if (!nome) throw erro("failed-precondition", "A prote\xE7\xE3o de dados de clientes (Cloud KMS) ainda n\xE3o foi configurada neste ambiente. Fale com o suporte DATACON.");
  kms ??= new KeyManagementServiceClient();
  const aad = Buffer.from(aadTxt);
  let s = await ref.get();
  if (!s.exists) {
    const dek = randomBytes3(32);
    const [r] = await kms.encrypt({ name: nome, plaintext: dek, additionalAuthenticatedData: aad });
    try {
      await ref.create({ cifrada: Buffer.from(r.ciphertext).toString("base64"), kms: nome, criadaEm: Date.now() });
    } catch {
    }
    s = await ref.get();
  }
  const [d] = await kms.decrypt({ name: String(s.get("kms")), ciphertext: Buffer.from(String(s.get("cifrada")), "base64"), additionalAuthenticatedData: aad });
  const k = Buffer.from(d.plaintext);
  cache.set(tid, { k, em: Date.now() });
  return k;
}
var KMS_CHAVE, kms, cache;
var init_chaves = __esm({
  "../functions/src/chaves.ts"() {
    "use strict";
    init_kms();
    init_functions();
    init_contexto();
    KMS_CHAVE = defineString("KMS_CHAVE", { default: "", description: "projects/PROJETO/locations/southamerica-east1/keyRings/datacon/cryptoKeys/dados-clientes" });
    kms = null;
    cache = /* @__PURE__ */ new Map();
  }
});

// ../functions/src/lib/cifra.ts
import { createCipheriv as createCipheriv2, createDecipheriv as createDecipheriv2, createHmac, randomBytes as randomBytes4 } from "node:crypto";
function cifrar(chave, dados) {
  if (chave.length !== 32) throw new Error("chave inv\xE1lida");
  const iv = randomBytes4(12), c = createCipheriv2("aes-256-gcm", chave, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(dados), "utf8"), c.final()]);
  return { v: 1, iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), ct: ct.toString("base64") };
}
function decifrar(chave, x) {
  const d = createDecipheriv2("aes-256-gcm", chave, Buffer.from(x.iv, "base64"));
  d.setAuthTag(Buffer.from(x.tag, "base64"));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(x.ct, "base64")), d.final()]).toString("utf8"));
}
var hashBusca;
var init_cifra = __esm({
  "../functions/src/lib/cifra.ts"() {
    "use strict";
    hashBusca = (chave, valor) => createHmac("sha256", chave).update("busca|" + valor).digest("hex");
  }
});

// ../functions/src/lib/vendas.ts
function totais(itens, descontoGeral = 0) {
  const subtotal = r2(itens.reduce((s, i) => s + i.precoUnit * i.qtd, 0));
  const descItens = r2(itens.reduce((s, i) => s + Math.max(0, i.desconto || 0), 0));
  const descontoTotal = r2(Math.min(subtotal, descItens + Math.max(0, descontoGeral)));
  const total2 = r2(subtotal - descontoTotal);
  return { subtotal, descontoTotal, total: total2, descontoPct: subtotal ? r2(descontoTotal / subtotal * 100) : 0 };
}
function limiteDesconto(papel, cfg) {
  if (papel === "ADMIN") return 100;
  if (papel === "GERENTE") return Number(cfg.descontoMaxGerentePct) || 0;
  return Number(cfg.descontoMaxVendedorPct) || 0;
}
function validarPagamentos(p, total2, parcelasMax) {
  if (!p.length) return "Escolha a forma de pagamento.";
  for (const x of p) {
    if (!(x.forma in FORMAS) || x.forma === "CREDITO_TROCA") return "Forma de pagamento inv\xE1lida.";
    if (!(x.valor > 0)) return "Valor de pagamento inv\xE1lido.";
    const n = x.parcelas || 1;
    if (!Number.isInteger(n) || n < 1 || n > (x.forma === "CREDITO" ? parcelasMax : x.forma === "FINANCIAMENTO" ? 48 : 1)) return x.forma === "CREDITO" ? `Parcelamento no cart\xE3o at\xE9 ${parcelasMax}x.` : "Quantidade de parcelas inv\xE1lida.";
  }
  if (Math.abs(r2(p.reduce((s, x) => s + x.valor, 0)) - r2(total2)) > 9e-3) return "A soma dos pagamentos precisa ser igual ao total da venda.";
  return null;
}
function elegivelCancelamentoAdm(v) {
  if (!STATUS_VENDA[v.status]?.aberta) return "A ordem n\xE3o est\xE1 aberta.";
  if ((v.pagamentosConfirmados || 0) > 0) return "A ordem tem pagamento confirmado: o cancelamento segue as regras de estorno da empresa.";
  if (v.notaFiscal) return "A ordem tem documento fiscal autorizado: siga a legisla\xE7\xE3o fiscal para cancelamento.";
  return null;
}
var FORMAS, STATUS_VENDA, RESERVAM, r2, cpfMascarado;
var init_vendas = __esm({
  "../functions/src/lib/vendas.ts"() {
    "use strict";
    FORMAS = { DINHEIRO: "Dinheiro", PIX: "PIX", DEBITO: "Cart\xE3o de d\xE9bito", CREDITO: "Cart\xE3o de cr\xE9dito", FINANCIAMENTO: "Financeira", CREDITO_TROCA: "Cr\xE9dito de troca" };
    STATUS_VENDA = {
      ORCAMENTO: { rotulo: "Or\xE7amento", aberta: true },
      ORCAMENTO_VENCIDO: { rotulo: "Or\xE7amento vencido", aberta: false },
      DESCONTO_PENDENTE: { rotulo: "Desconto aguardando autoriza\xE7\xE3o", aberta: true },
      AGUARDANDO_PAGAMENTO: { rotulo: "Aguardando pagamento", aberta: true },
      RESERVA_VENCIDA: { rotulo: "Reserva vencida", aberta: true },
      PAGA: { rotulo: "Paga", aberta: false },
      PERDIDA: { rotulo: "Venda perdida", aberta: false },
      CANCELADA: { rotulo: "Cancelada", aberta: false },
      DEVOLVIDA: { rotulo: "Devolvida", aberta: false },
      DEVOLVIDA_PARCIAL: { rotulo: "Devolvida em parte", aberta: false }
    };
    RESERVAM = ["DESCONTO_PENDENTE", "AGUARDANDO_PAGAMENTO"];
    r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
    cpfMascarado = (cpf) => {
      const d = String(cpf || "").replace(/\D/g, "");
      return d.length === 11 ? `***.${d.slice(3, 6)}.***-${d.slice(9)}` : "";
    };
  }
});

// ../functions/src/lib/gestao.ts
function chavePeriodo(ms2, g) {
  const d = new Date(ms2 + BR), y = d.getUTCFullYear(), m = String(d.getUTCMonth() + 1).padStart(2, "0"), dd = String(d.getUTCDate()).padStart(2, "0");
  if (g === "ano") return String(y);
  if (g === "mes") return `${y}-${m}`;
  if (g === "dia") return `${y}-${m}-${dd}`;
  const dow = (d.getUTCDay() + 6) % 7, seg2 = new Date(Date.UTC(y, d.getUTCMonth(), d.getUTCDate() - dow));
  return seg2.toISOString().slice(0, 10);
}
function agrupar(itens, chave, valor) {
  const m = {};
  for (const x of itens) {
    const k = chave(x), o = m[k] ??= { chave: k, total: 0, qtd: 0 };
    o.total += valor(x);
    o.qtd++;
  }
  return Object.values(m).map((o) => ({ ...o, total: r2(o.total) })).sort((a, b) => a.chave.localeCompare(b.chave));
}
function resultado(p) {
  const liquido = r2(p.faturamento - p.devolucoes), margem = r2(liquido - p.cmv), lucro = r2(margem - p.despesas - p.taxasCartao);
  return { faturamentoBruto: r2(p.faturamento), devolucoes: r2(p.devolucoes), faturamentoLiquido: liquido, cmv: r2(p.cmv), margemBruta: margem, margemPct: liquido ? r2(margem / liquido * 100) : 0, despesas: r2(p.despesas), taxasCartao: r2(p.taxasCartao), lucroEstimado: lucro, lucroPct: liquido ? r2(lucro / liquido * 100) : 0 };
}
function previsaoLinear(serie) {
  const n = serie.length;
  if (n < 3) return null;
  const xm = (n - 1) / 2, ym = serie.reduce((a2, b2) => a2 + b2, 0) / n;
  let num = 0, den = 0;
  serie.forEach((y, x) => {
    num += (x - xm) * (y - ym);
    den += (x - xm) ** 2;
  });
  const b = den ? num / den : 0, a = ym - b * xm, prox = Math.max(0, a + b * n);
  const resid = Math.sqrt(serie.reduce((s, y, x) => s + (y - (a + b * x)) ** 2, 0) / Math.max(1, n - 2));
  return { proximo: r2(prox), tendenciaPorPeriodo: r2(b), faixa: [r2(Math.max(0, prox - resid)), r2(prox + resid)] };
}
function ranking(itens, chave, valor, qtd = () => 1) {
  const m = {};
  for (const x of itens) {
    const k = chave(x);
    if (!k) continue;
    const o = m[k] ??= { nome: k, total: 0, qtd: 0, vendas: 0 };
    o.total += valor(x);
    o.qtd += qtd(x);
    o.vendas++;
  }
  return Object.values(m).map((o) => ({ ...o, total: r2(o.total), ticketMedio: o.vendas ? r2(o.total / o.vendas) : 0 })).sort((a, b) => b.total - a.total);
}
var BR, variacao;
var init_gestao = __esm({
  "../functions/src/lib/gestao.ts"() {
    "use strict";
    init_vendas();
    BR = -3 * 36e5;
    variacao = (atual, anterior2) => anterior2 ? r2((atual - anterior2) / Math.abs(anterior2) * 100) : null;
  }
});

// ../functions/src/gestao.ts
async function custosDe(c, ids) {
  const m = {}, u = [...new Set(ids)];
  for (let i = 0; i < u.length; i += 300) (await db.getAll(...u.slice(i, i + 300).map((x) => col10(c, "custos").doc(x)))).forEach((s) => {
    if (s.exists) m[s.id] = Number(s.get("custo")) || 0;
  });
  return m;
}
async function periodo(c, de, ate, lojaId) {
  const vendas2 = (await col10(c, "vendas").where("pagaEm", ">=", de).where("pagaEm", "<=", ate).get()).docs.map((d) => d.data()).filter((v) => !lojaId || v.lojaId === lojaId);
  const devVendas = (await col10(c, "vendas").where("status", "in", ["DEVOLVIDA", "DEVOLVIDA_PARCIAL"]).where("atualizadoEm", ">=", de).get()).docs.map((d) => d.data()).filter((v) => !lojaId || v.lojaId === lojaId);
  const devolucoes = devVendas.flatMap((v) => (v.devolucoes || []).filter((x) => x.em >= de && x.em <= ate).map((x) => ({ ...x, lojaNome: v.lojaNome })));
  const cs = await custosDe(c, vendas2.flatMap((v) => v.itens.map((i) => i.itemId)));
  let cmv = 0, semCusto = 0;
  for (const v of vendas2) for (const i of v.itens) {
    if (cs[i.itemId] === void 0) semCusto++;
    cmv += (cs[i.itemId] || 0) * i.qtd;
  }
  for (const dv of devolucoes) for (const i of dv.itens) if (!i.defeituoso) cmv -= (cs[i.itemId] || 0) * i.qtd;
  const pagos = (await col10(c, "titulos").where("pagoEm", ">=", de).where("pagoEm", "<=", ate).get()).docs.map((d) => d.data()).filter((t) => !lojaId || t.lojaId === lojaId || !t.lojaId && !lojaId);
  const despesas = pagos.filter((t) => t.tipo === "PAGAR" && t.status === "PAGO" && t.origem !== "COMPRA");
  const taxas = (await col10(c, "titulos").where("competencia", ">=", de).where("competencia", "<=", ate).get()).docs.map((d) => d.data()).filter((t) => t.tipo === "RECEBER" && ["ADQUIRENTE", "FINANCIAMENTO"].includes(t.origem) && (!lojaId || t.lojaId === lojaId));
  const fat = vendas2.reduce((s, v) => s + v.total, 0), dev = devolucoes.reduce((s, x) => s + x.valor, 0);
  return { vendas: vendas2, devolucoes, despesas, res: resultado({ faturamento: fat, devolucoes: dev, cmv: r2(cmv), despesas: despesas.reduce((s, t) => s + (t.valorPago || t.valor), 0), taxasCartao: taxas.reduce((s, t) => s + (t.taxa || 0), 0) }), itensSemCusto: semCusto };
}
async function calcularPainel(c, dados) {
  const ate = Number(dados?.ate) || agora(), de = Number(dados?.de) || ate - 30 * DIA3, lojaId = dados?.lojaId ? String(dados.lojaId) : null;
  if (ate < de || ate - de > 400 * DIA3) throw erro("invalid-argument", "Per\xEDodo inv\xE1lido (at\xE9 400 dias).");
  const dur = ate - de, [atual, anterior2] = await Promise.all([periodo(c, de, ate, lojaId), periodo(c, de - dur - 1, de - 1, lojaId)]);
  const V = atual.vendas, qtdAp = (v) => v.itens.filter((i) => i.itemTipo === "APARELHO").length, qtdAc = (v) => v.itens.filter((i) => i.itemTipo === "ACESSORIO").reduce((s, i) => s + i.qtd, 0);
  const faturamento = Object.fromEntries(["dia", "semana", "mes", "ano"].map((g) => [g, agrupar(V, (v) => chavePeriodo(v.pagaEm, g), (v) => v.total)]));
  const criadas = (await col10(c, "vendas").where("criadoEm", ">=", de).where("criadoEm", "<=", ate).get()).docs.map((d) => d.data()).filter((v) => !lojaId || v.lojaId === lojaId);
  const fechadas = criadas.filter((v) => ["PAGA", "DEVOLVIDA", "DEVOLVIDA_PARCIAL"].includes(v.status)).length, perdidas = criadas.filter((v) => ["PERDIDA", "ORCAMENTO_VENCIDO", "CANCELADA"].includes(v.status));
  const produtos = ranking(V.flatMap((v) => v.itens.map((i) => ({ ...i, nome: i.itemTipo === "APARELHO" ? i.descricao : `${i.codigo} ${i.descricao}` }))), (i) => i.nome, (i) => i.total, (i) => i.qtd).slice(0, 30);
  const inicio12 = (() => {
    const d = new Date(ate - 3 * 36e5);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 11, 1, 3);
  })();
  const v12 = (await col10(c, "vendas").where("pagaEm", ">=", inicio12).where("pagaEm", "<=", ate).get()).docs.map((d) => d.data()).filter((v) => !lojaId || v.lojaId === lojaId);
  const meses = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(ate - 3 * 36e5);
    meses.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
  }
  const porMes = Object.fromEntries(agrupar(v12, (v) => chavePeriodo(v.pagaEm, "mes"), (v) => v.total).map((x) => [x.chave, x]));
  const evolucao = meses.map((m) => ({ mes: m, faturamento: porMes[m]?.total || 0, vendas: porMes[m]?.qtd || 0 }));
  const completos = evolucao.slice(0, -1).map((x) => x.faturamento), primeiro5 = completos.findIndex((x) => x > 0);
  const despesasDet = agrupar(atual.despesas, (t) => `${t.natureza === "FIXA" ? "Fixa" : "Vari\xE1vel"} \xB7 ${t.categoria}${t.lojaId ? "" : " (geral)"}`, (t) => t.valorPago || t.valor);
  return {
    periodo: { de, ate, lojaId },
    resultado: atual.res,
    anterior: anterior2.res,
    comparativo: { faturamento: variacao(atual.res.faturamentoLiquido, anterior2.res.faturamentoLiquido), lucro: variacao(atual.res.lucroEstimado, anterior2.res.lucroEstimado), vendas: variacao(V.length, anterior2.vendas.length) },
    indicadores: { vendas: V.length, ticketMedio: V.length ? r2(atual.res.faturamentoBruto / V.length) : 0, aparelhos: V.reduce((s, v) => s + qtdAp(v), 0), acessorios: V.reduce((s, v) => s + qtdAc(v), 0), acessoriosPorVenda: V.length ? r2(V.reduce((s, v) => s + qtdAc(v), 0) / V.length) : 0, conversaoPct: criadas.length ? r2(fechadas / criadas.length * 100) : null, descontoMedioPct: V.length ? r2(V.reduce((s, v) => s + (v.descontoPct || 0), 0) / V.length) : 0, itensSemCusto: atual.itensSemCusto },
    faturamento,
    faturamentoPorLoja: ranking(V, (v) => v.lojaNome, (v) => v.total),
    despesas: { total: atual.res.despesas, fixas: r2(atual.despesas.filter((t) => t.natureza === "FIXA").reduce((s, t) => s + (t.valorPago || t.valor), 0)), variaveis: r2(atual.despesas.filter((t) => t.natureza !== "FIXA").reduce((s, t) => s + (t.valorPago || t.valor), 0)), detalhe: despesasDet.sort((a, b) => b.total - a.total) },
    desempenho: {
      lojas: ranking(V, (v) => v.lojaNome, (v) => v.total, qtdAp),
      gerentes: ranking(V, (v) => v.gerenteNome || null, (v) => v.total, qtdAp),
      vendedores: ranking(V, (v) => v.vendedorNome, (v) => v.total, qtdAp),
      produtos,
      perdas: agrupar(perdidas, (v) => v.status === "PERDIDA" ? PERDA[v.motivoPerda] || "Outro" : v.status === "CANCELADA" ? "Cancelada" : "Or\xE7amento vencido", () => 1).map((x) => ({ motivo: x.chave, quantidade: x.qtd }))
    },
    crescimento: { evolucao, previsaoProximoMes: primeiro5 >= 0 ? previsaoLinear(completos.slice(primeiro5)) : null, mesAtualVsAnterior: variacao(evolucao[11].faturamento, evolucao[10].faturamento) }
  };
}
var col10, DIA3, PERDA, painelEmpresarial;
var init_gestao2 = __esm({
  "../functions/src/gestao.ts"() {
    "use strict";
    init_contexto();
    init_comum();
    init_vendas();
    init_gestao();
    col10 = (c, n) => c.tenantRef.collection(n);
    DIA3 = 864e5;
    PERDA = { PRECO: "Pre\xE7o", SEM_ESTOQUE: "Sem o produto", CREDITO_NEGADO: "Cr\xE9dito negado", DESISTENCIA: "Desist\xEAncia", CONCORRENCIA: "Concorr\xEAncia", PAGAMENTO_NAO_CONFIRMADO: "Pagamento n\xE3o confirmado", OUTRO: "Outro" };
    painelEmpresarial = chamada("painelEmpresarial", async (req) => {
      const c = await exigirEmpresa(req);
      exigirPermissao(c, "administracao.ver");
      return calcularPainel(c, req.data || {});
    });
  }
});

// ../functions/src/lib/comissoes.ts
function categoriaItem(i) {
  if (i.itemTipo === "APARELHO") return "APARELHO";
  if (i.categoria && i.categoria in CATEGORIAS) return i.categoria;
  const p = String(i.codigo || "").slice(0, 3).toUpperCase();
  return p === "CAP" ? "CAPA" : p === "PEL" ? "PELICULA" : "ACESSORIO";
}
function itensValidos(v) {
  if (![...VALIDAS, ...ABERTAS].includes(v.status)) return [];
  const somaItens = (v.itens || []).reduce((s, i) => s + (Number(i.total) || 0), 0);
  const fator = somaItens > 0 ? (Number(v.total) || 0) / somaItens : 0;
  const dev = {};
  for (const d of v.devolucoes || []) for (const i of d.itens || []) dev[i.itemId] = (dev[i.itemId] || 0) + (Number(i.qtd) || 0);
  const out = [];
  for (const i of v.itens || []) {
    const qtd = Math.max(0, (Number(i.qtd) || 0) - (dev[i.itemId] || 0));
    if (!qtd) continue;
    out.push({
      itemId: i.itemId,
      codigo: i.codigo,
      descricao: i.descricao,
      categoria: categoriaItem(i),
      marca: String(i.marca || String(i.descricao || "").split(" ")[0] || "").toUpperCase(),
      qtd,
      valor: r2((Number(i.total) || 0) / (Number(i.qtd) || 1) * qtd * fator)
    });
  }
  return out;
}
function escolherRegra(regras, it2, ctx) {
  let melhor = null, nota = -1;
  for (const r of regras) {
    if (!r.ativo || r.beneficiario !== ctx.beneficiario || !vale(r, it2)) continue;
    if (r.uid && r.uid !== ctx.uid || r.lojaId && r.lojaId !== ctx.lojaId) continue;
    if (r.de && ctx.data < r.de || r.ate && ctx.data > r.ate) continue;
    const n = (r.uid ? 8 : 0) + (r.lojaId ? 4 : 0) + (r.marca ? 2 : 0) + (r.categoria !== "TODAS" ? 1 : 0);
    if (n > nota) {
      melhor = r;
      nota = n;
    }
  }
  return melhor;
}
function calcularComissoes(v, regras, campanhas) {
  const itens = itensValidos(v), data = v.pagaEm || v.criadoEm || 0;
  const pessoas = [];
  if (v.vendedorUid) pessoas.push({ uid: v.vendedorUid, nome: v.vendedorNome, papel: "VENDEDOR" });
  if (v.gerenteUid) pessoas.push({ uid: v.gerenteUid, nome: v.gerenteNome, papel: "GERENTE" });
  const camp = campanhas.filter((c) => c.status === "ATIVA" && c.comissaoExtra && data >= c.de && data <= c.ate && (!c.lojaIds?.length || c.lojaIds.includes(v.lojaId)));
  const out = [];
  for (const p of pessoas) {
    const linhas = [];
    for (const it2 of itens) {
      const r = escolherRegra(regras, it2, { beneficiario: p.papel, uid: p.uid, lojaId: v.lojaId, data });
      if (r) {
        const valor = valorRegra(r, it2);
        if (valor) linhas.push({ itemId: it2.itemId, descricao: `${it2.qtd}x ${it2.descricao}`, categoria: it2.categoria, base: it2.valor, regra: r.nome, valor });
      }
      for (const c of camp) {
        const x = c.comissaoExtra;
        if (x.beneficiario !== p.papel || !vale(x, it2)) continue;
        const valor = valorRegra(x, it2);
        if (valor) linhas.push({ itemId: it2.itemId, descricao: `${it2.qtd}x ${it2.descricao}`, categoria: it2.categoria, base: it2.valor, regra: `Campanha ${c.nome}`, valor });
      }
    }
    if (p.papel === "GERENTE" && v.gerenteUid === v.vendedorUid) continue;
    if (linhas.length) out.push({ ...p, linhas, total: r2(linhas.reduce((s, l) => s + l.valor, 0)) });
  }
  return out;
}
function situacaoCalculada(v, recebiveisAbertos) {
  if (ABERTAS.includes(v.status)) return "PREVISTA";
  if (!VALIDAS.includes(v.status)) return null;
  return recebiveisAbertos > 0 ? "PENDENTE" : "CONFIRMADA";
}
function transicao(atual, calc) {
  const total2 = calc.status ? calc.total : 0;
  if (!atual) return calc.status && total2 > 0 ? { acao: "GRAVAR", status: calc.status } : { acao: "NADA" };
  if (atual.status === "PAGA") {
    const dif = r2(total2 - (atual.pagoTotal ?? atual.total));
    return dif < -9e-3 ? { acao: "AJUSTE", ajuste: dif } : { acao: "NADA" };
  }
  if (!calc.status || total2 <= 0) return atual.status === "ESTORNADA" ? { acao: "NADA" } : { acao: "ESTORNAR" };
  if (atual.status === "APROVADA" && Math.abs(atual.total - total2) < 0.01 && calc.status === "CONFIRMADA") return { acao: "NADA" };
  if (atual.status === calc.status && Math.abs(atual.total - total2) < 0.01) return { acao: "NADA" };
  return { acao: "GRAVAR", status: calc.status };
}
function somarVenda(acc, v, filtro) {
  if (!VALIDAS.includes(v.status)) return acc;
  for (const i of itensValidos(v)) {
    if (filtro?.categoria && filtro.categoria !== "TODAS" && filtro.categoria !== i.categoria) continue;
    if (filtro?.marca && filtro.marca.toUpperCase() !== i.marca) continue;
    acc.faturamento += i.valor;
    if (i.categoria === "APARELHO") {
      acc.aparelhos += i.qtd;
      acc.aparelhosValor += i.valor;
      continue;
    }
    acc.acessoriosValor += i.valor;
    if (i.categoria === "CAPA") acc.capas += i.qtd;
    else if (i.categoria === "PELICULA") acc.peliculas += i.qtd;
    else {
      acc.acessorios += i.qtd;
      acc.outrosAcessoriosValor += i.valor;
    }
  }
  for (const k of Object.keys(acc)) acc[k] = r2(acc[k]);
  return acc;
}
function progressoMeta(itens, real, diasPassados, diasMes, bonusExtra = 0) {
  const ritmo = diasPassados > 0 ? diasMes / diasPassados : 1;
  const linhas = itens.map((m) => {
    const r = real[m.indicador] || 0, proj = r2(r * Math.max(1, ritmo));
    const pct = m.alvo ? r2(r / m.alvo * 100) : 0, pctProj = m.alvo ? r2(proj / m.alvo * 100) : 0;
    return { ...m, nome: INDICADORES[m.indicador]?.nome || m.indicador, tipo: INDICADORES[m.indicador]?.tipo || "qtd", realizado: r, projecao: proj, pct, pctProj, falta: r2(Math.max(0, m.alvo - r)), bonus: bonusFaixa(m.faixas, pct), bonusProjetado: bonusFaixa(m.faixas, pctProj) };
  });
  const todas = linhas.length > 0 && linhas.every((l) => l.pct >= 100), todasProj = linhas.length > 0 && linhas.every((l) => l.pctProj >= 100);
  const atingidas = linhas.filter((l) => l.pct >= 100).length;
  const desempenho = linhas.length ? r2(linhas.reduce((s, l) => s + Math.min(l.pct, 150), 0) / linhas.length) : 0;
  return {
    linhas,
    atingidas,
    total: linhas.length,
    desempenho,
    bonus: r2(linhas.reduce((s, l) => s + l.bonus, 0) + (todas ? bonusExtra : 0)),
    bonusProjetado: r2(linhas.reduce((s, l) => s + l.bonusProjetado, 0) + (todasProj ? bonusExtra : 0))
  };
}
function diasDoMes(mes, agoraMs) {
  const [y, m] = mes.split("-").map(Number), total2 = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const hoje2 = new Date(agoraMs - 3 * 36e5), hm2 = `${hoje2.getUTCFullYear()}-${String(hoje2.getUTCMonth() + 1).padStart(2, "0")}`;
  const passados = hm2 === mes ? hoje2.getUTCDate() : hm2 > mes ? total2 : 0;
  return { total: total2, passados };
}
function limitesMes(mes) {
  const [y, m] = mes.split("-").map(Number);
  return { de: Date.UTC(y, m - 1, 1) + 3 * 36e5, ate: Date.UTC(y, m, 1) + 3 * 36e5 - 1 };
}
function valorCriterio(criterio, ind, meta) {
  if (criterio === "acessorios") return ind.capas + ind.peliculas + ind.acessorios;
  if (criterio === "metas") return meta?.atingidas || 0;
  if (criterio === "desempenho") return meta?.desempenho || 0;
  return ind[criterio] || 0;
}
function classificar(l) {
  const o = l.filter((x) => x.valor > 0).sort((a, b) => b.valor - a.valor);
  return o.map((x, i) => ({ ...x, posicao: i > 0 && o[i - 1].valor === x.valor ? 0 : i + 1 })).map((x, i, arr) => ({ ...x, posicao: x.posicao || arr.slice(0, i).reverse().find((y) => y.posicao).posicao }));
}
function premiar(l, premios, minimo2 = 0) {
  return l.map((x) => {
    const p = x.valor >= minimo2 ? premios.find((y) => y.posicao === x.posicao) : void 0;
    return { ...x, premio: p ? { descricao: p.descricao, valor: p.valor } : null };
  });
}
var CATEGORIAS, VALIDAS, ABERTAS, vale, valorRegra, INDICADORES, zerados, bonusFaixa, CRITERIOS;
var init_comissoes = __esm({
  "../functions/src/lib/comissoes.ts"() {
    "use strict";
    init_vendas();
    CATEGORIAS = { APARELHO: "Aparelhos", CAPA: "Capas", PELICULA: "Pel\xEDculas", ACESSORIO: "Acess\xF3rios" };
    VALIDAS = ["PAGA", "DEVOLVIDA_PARCIAL"];
    ABERTAS = ["AGUARDANDO_PAGAMENTO", "DESCONTO_PENDENTE", "RESERVA_VENCIDA"];
    vale = (r, it2) => (r.categoria === "TODAS" || r.categoria === it2.categoria) && (!r.marca || r.marca.toUpperCase() === it2.marca);
    valorRegra = (r, it2) => r2(r.calculo === "PCT" ? it2.valor * r.valor / 100 : r.valor * it2.qtd);
    INDICADORES = {
      faturamento: { nome: "Faturamento total", tipo: "rs" },
      aparelhos: { nome: "Aparelhos (quantidade)", tipo: "qtd" },
      aparelhosValor: { nome: "Aparelhos (R$)", tipo: "rs" },
      capas: { nome: "Capas", tipo: "qtd" },
      peliculas: { nome: "Pel\xEDculas", tipo: "qtd" },
      acessorios: { nome: "Acess\xF3rios (quantidade)", tipo: "qtd" },
      acessoriosValor: { nome: "Capas, pel\xEDculas e acess\xF3rios (R$)", tipo: "rs" }
    };
    zerados = () => ({ faturamento: 0, aparelhos: 0, aparelhosValor: 0, capas: 0, peliculas: 0, acessorios: 0, acessoriosValor: 0, outrosAcessoriosValor: 0 });
    bonusFaixa = (faixas, pct) => (faixas || []).reduce((v, f) => pct >= f.pct && f.valor > v ? f.valor : v, 0);
    CRITERIOS = {
      aparelhos: "Quantidade de aparelhos",
      faturamento: "Faturamento",
      acessorios: "Capas, pel\xEDculas e acess\xF3rios vendidos",
      metas: "Metas atingidas",
      desempenho: "Desempenho nas metas (%)",
      capas: "Capas",
      peliculas: "Pel\xEDculas"
    };
  }
});

// ../functions/src/lib/ajuda.ts
function buscarAjuda(pergunta, max = 3, extras = []) {
  const q = ` ${norm(pergunta)} `;
  const sub = new Set(extras.map((e) => e.substitui).filter(Boolean));
  return [...extras, ...ARTIGOS.filter((a) => !sub.has(a.id))].map((a) => ({ artigo: a, pontos: a.palavras.reduce((p, w) => p + (q.includes(` ${norm(w)} `) || w.length > 5 && q.includes(norm(w)) ? w.includes(" ") ? 3 : 2 : 0), 0) + (q.includes(norm(a.titulo)) ? 3 : 0) })).filter((x) => x.pontos >= 2).sort((a, b) => b.pontos - a.pontos).slice(0, max);
}
function respostaAutomatica(pergunta, extras = []) {
  const r = buscarAjuda(pergunta, 3, extras);
  if (!r.length) return null;
  const [p, ...outros] = r;
  return {
    artigos: r.map((x) => x.artigo.id),
    texto: `${p.artigo.titulo}
${p.artigo.texto}${outros.length ? `

Talvez ajude tamb\xE9m: ${outros.map((x) => x.artigo.titulo).join("; ")}.` : ""}

Isso resolveu? Se n\xE3o, toque em "Falar com um atendente".`
  };
}
var ARTIGOS, norm, CATEGORIAS_SUPORTE;
var init_ajuda = __esm({
  "../functions/src/lib/ajuda.ts"() {
    "use strict";
    ARTIGOS = [
      {
        id: "login",
        titulo: "N\xE3o consigo entrar",
        palavras: ["entrar", "login", "logar", "acesso", "acessar", "senha incorreta", "nao entra", "bloqueado"],
        texto: '1. Confira se est\xE1 usando o CPF (s\xF3 n\xFAmeros) ou o e-mail cadastrado.\n2. Use "Esqueci a senha" na tela de entrada para receber o link no e-mail.\n3. Se aparecer "acesso bloqueado" ou "aguardando aprova\xE7\xE3o", quem libera \xE9 o administrador da sua empresa.\n4. Depois de v\xE1rias tentativas erradas o acesso fica bloqueado por alguns minutos.'
      },
      {
        id: "senha",
        titulo: "Esqueci ou quero trocar a senha",
        palavras: ["senha", "esqueci", "trocar senha", "redefinir", "nova senha"],
        texto: '1. Na tela de entrada, toque em "Esqueci a senha" e informe o e-mail ou CPF.\n2. Abra o link enviado (vale por 1 hora) e crie a nova senha: 6 n\xFAmerosn\xFAmeros.\n3. J\xE1 dentro do sistema, a troca fica em Seguran\xE7a.'
      },
      {
        id: "doisfatores",
        titulo: "Verifica\xE7\xE3o em duas etapas",
        palavras: ["duas etapas", "2fa", "autenticador", "codigo", "totp", "google authenticator"],
        texto: '1. Em Seguran\xE7a, toque em "Ativar agora" e leia o QR code com o app autenticador.\n2. Digite o c\xF3digo de 6 d\xEDgitos para confirmar.\n3. Se perdeu o celular com o autenticador, o administrador da empresa pede a redefini\xE7\xE3o pelo suporte.'
      },
      {
        id: "cadastro-empresa",
        titulo: "Cadastro da empresa",
        palavras: ["cadastro da empresa", "cnpj", "aprovacao da empresa", "cadastrar empresa", "empresa pendente"],
        texto: '1. O cadastro da empresa \xE9 feito em "Cadastrar minha empresa", na tela de entrada, com o CNPJ e os dados do respons\xE1vel.\n2. A equipe DATACON analisa e aprova; voc\xEA recebe a resposta no e-mail.\n3. Depois de aprovada, o administrador cria as lojas e convida gerentes e vendedores.'
      },
      {
        id: "usuarios",
        titulo: "Cadastrar gerente ou vendedor",
        palavras: ["cadastrar vendedor", "cadastrar gerente", "novo usuario", "funcionario", "convidar", "aprovar usuario", "liberar acesso"],
        texto: '1. Em Gerentes e vendedores, toque em "Cadastrar usu\xE1rio".\n2. Informe nome, CPF, e-mail, papel e lojas.\n3. O cadastro pode ficar aguardando a aprova\xE7\xE3o do administrador da empresa e a libera\xE7\xE3o da plataforma DATACON.\n4. Depois de liberada, a pessoa recebe o link para criar a senha.'
      },
      {
        id: "venda",
        titulo: "Fazer uma venda",
        palavras: ["venda", "vender", "nova venda", "ordem", "pedido", "orcamento", "protocolo"],
        texto: "1. Em Vendas, comece a venda e escolha a loja.\n2. Leia o c\xF3digo ou o IMEI do aparelho e dos acess\xF3rios.\n3. Escolha o cliente (obrigat\xF3rio para venda) e as formas de pagamento.\n4. A venda fica aguardando pagamento at\xE9 o caixa confirmar; o aparelho fica reservado.\n5. Desconto acima do limite precisa de autoriza\xE7\xE3o do gerente ou administrador."
      },
      {
        id: "pagamento",
        titulo: "Confirmar pagamento no caixa",
        palavras: ["pagamento", "pagar", "receber", "pix", "cartao", "dinheiro", "confirmar pagamento", "nsu", "txid"],
        texto: "1. O caixa da loja precisa estar aberto por quem vai receber.\n2. Em DATACON CAIXA, abra a venda e escolha a forma.\n3. PIX pede o identificador da transa\xE7\xE3o; cart\xE3o pede NSU e bandeira.\n4. Ao quitar, o estoque baixa e a garantia come\xE7a a contar."
      },
      {
        id: "caixa",
        titulo: "Abrir e fechar o caixa",
        palavras: ["caixa", "abrir caixa", "fechar caixa", "sangria", "suprimento", "diferenca de caixa"],
        texto: "1. Abra o caixa no in\xEDcio do dia informando o valor em dinheiro.\n2. Sangria e suprimento ficam em Movimentos.\n3. No fechamento, conte o dinheiro e informe os valores; diferen\xE7a exige justificativa e avisa o administrador."
      },
      {
        id: "estoque",
        titulo: "Entrada de aparelhos e IMEI",
        palavras: ["estoque", "entrada", "imei", "cadastrar aparelho", "imei duplicado", "imei invalido", "serial"],
        texto: '1. Em Estoque de aparelhos, use "Entrada de aparelhos" e leia o IMEI de cada um.\n2. IMEI inv\xE1lido ou j\xE1 cadastrado \xE9 recusado.\n3. Cada aparelho ganha c\xF3digo e etiqueta com QR code.\n4. Compras pelo m\xF3dulo Compras d\xE3o entrada sozinhas no recebimento.'
      },
      {
        id: "acessorios",
        titulo: "Capas, pel\xEDculas e acess\xF3rios",
        palavras: ["capa", "pelicula", "acessorio", "saldo", "estoque minimo"],
        texto: "1. Em Estoque de capas, Estoque de pel\xEDculas ou Outros acess\xF3rios, cadastre o produto com o estoque m\xEDnimo.\n2. A entrada soma no saldo da loja.\n3. Quando o saldo chega no m\xEDnimo, a loja \xE9 avisada."
      },
      {
        id: "transferencia",
        titulo: "Transferir entre lojas",
        palavras: ["transferencia", "transferir", "outra loja", "enviar para loja"],
        texto: "1. Em Transfer\xEAncias, escolha origem, destino e os itens.\n2. A loja de destino confere item por item no recebimento.\n3. Falta ou sobra fica registrada como diverg\xEAncia."
      },
      {
        id: "inventario",
        titulo: "Invent\xE1rio",
        palavras: ["inventario", "contagem", "conferencia", "divergencia de estoque"],
        texto: "1. Em Invent\xE1rio, abra a contagem da loja.\n2. Leia todos os aparelhos e conte os acess\xF3rios.\n3. Ao finalizar a contagem, as diferen\xE7as aparecem; o ajuste do estoque \xE9 feito por quem tem permiss\xE3o e fica na auditoria."
      },
      {
        id: "etiquetas",
        titulo: "Etiquetas e leitor",
        palavras: ["etiqueta", "imprimir etiqueta", "qr code", "codigo de barras", "leitor", "camera"],
        texto: "1. Em Etiquetas, escolha os itens e gere o PDF para imprimir.\n2. O Leitor QR Code usa a c\xE2mera do celular; leitor USB funciona como teclado nos campos de c\xF3digo.\n3. Permita o uso da c\xE2mera no navegador quando for pedido."
      },
      {
        id: "devolucao",
        titulo: "Troca, devolu\xE7\xE3o e estorno",
        palavras: ["troca", "devolucao", "devolver", "estorno", "reembolso", "arrependimento"],
        texto: '1. Abra a venda e escolha "Troca ou devolu\xE7\xE3o".\n2. Troca gera cr\xE9dito para uma nova venda.\n3. Devolu\xE7\xE3o com estorno precisa de autoriza\xE7\xE3o do administrador; o estorno \xE9 pago pelo caixa.'
      },
      {
        id: "cancelamento",
        titulo: "Cancelar uma venda",
        palavras: ["cancelar venda", "cancelamento", "cancelar ordem", "cancelar pedido"],
        texto: '1. O cancelamento de ordens (abertas ou j\xE1 pagas) \xE9 feito s\xF3 pelo SOLUTION: no chat, toque em "Cancelar uma venda" e informe o n\xFAmero da ordem e o motivo.\n2. Venda j\xE1 paga: os produtos voltam ao estoque e o valor \xE9 devolvido ao cliente em dinheiro, saindo do caixa da loja automaticamente.\n3. Ordem sem pagamento em at\xE9 1 hora \xE9 cancelada sozinha e os produtos voltam ao estoque.'
      },
      {
        id: "garantia",
        titulo: "Garantia e assist\xEAncia",
        palavras: ["garantia", "assistencia", "defeito", "conserto", "reparo", "tecnica"],
        texto: '1. Em Garantias, consulte pelo IMEI ou protocolo da venda.\n2. "Abrir assist\xEAncia" registra o defeito, o estado e os acess\xF3rios entregues, e gera o termo para o cliente assinar.\n3. Acompanhe as etapas at\xE9 a entrega; o sistema avisa quando o prazo de 30 dias se aproxima.'
      },
      {
        id: "financeiro",
        titulo: "Contas a pagar e receber",
        palavras: ["financeiro", "conta a pagar", "conta a receber", "boleto", "despesa", "titulo", "vencimento"],
        texto: "1. Em Financeiro, lance as contas com vencimento e categoria.\n2. As vendas no cart\xE3o geram as contas a receber sozinhas, com a taxa configurada.\n3. D\xEA baixa quando pagar ou receber."
      },
      {
        id: "conciliacao",
        titulo: "Concilia\xE7\xE3o",
        palavras: ["conciliacao", "extrato", "ofx", "adquirente", "maquininha", "csv"],
        texto: "1. Em Concilia\xE7\xE3o, importe o arquivo da adquirente (CSV) ou o extrato do banco (OFX).\n2. O sistema casa com as contas a receber pelo valor e data.\n3. O que n\xE3o casar fica para confer\xEAncia manual."
      },
      {
        id: "nota",
        titulo: "Nota fiscal (NFC-e)",
        palavras: ["nota fiscal", "nfce", "nfc-e", "nota", "cupom", "sefaz", "rejeicao"],
        texto: "1. A empresa configura o provedor fiscal em Configura\xE7\xF5es > Nota fiscal.\n2. Depois do pagamento, emita a nota na venda.\n3. Rejei\xE7\xE3o da SEFAZ mostra o motivo; corrija o cadastro e emita de novo."
      },
      {
        id: "compras",
        titulo: "Pedidos de compra",
        palavras: ["compra", "pedido de compra", "fornecedor", "receber mercadoria", "nota do fornecedor"],
        texto: "1. Em Compras, a loja faz o pedido e o administrador aprova.\n2. No recebimento, informe a nota e os IMEIs; o sistema compara pedido, nota e quantidade.\n3. O estoque e as contas a pagar entram sozinhos."
      },
      {
        id: "metas",
        titulo: "Metas, comiss\xF5es e ranking",
        palavras: ["meta", "comissao", "ranking", "campanha", "bonificacao", "bonus"],
        texto: "1. As metas e o b\xF4nus ficam no app Minhas Metas (menu Minhas Metas \u2192 Abrir o Minhas Metas). Entre com o seu CPF; no primeiro acesso a senha \xE9 123456.\n2. O gerente da loja define as metas l\xE1; as vendas pagas do DATACON entram sozinhas de hora em hora.\n3. A comiss\xE3o \xE9 calculada sozinha a cada venda e fica confirmada quando a venda est\xE1 paga e recebida.\n4. Em Ranking voc\xEA acompanha o dia, a semana e o m\xEAs."
      },
      {
        id: "relatorios",
        titulo: "Relat\xF3rios",
        palavras: ["relatorio", "exportar", "planilha", "excel", "pdf"],
        texto: "1. Em Relat\xF3rios de estoque, escolha o tipo e a loja; os n\xFAmeros da empresa ficam em Administra\xE7\xE3o empresarial (s\xF3 administrador).\n2. As listas podem ser exportadas em planilha (CSV).\n3. Voc\xEA s\xF3 v\xEA as lojas e os dados que o seu perfil permite."
      },
      {
        id: "documentos",
        titulo: "Documentos e anexos",
        palavras: ["documento", "anexo", "anexar", "comprovante", "arquivo", "upload"],
        texto: "1. Em Documentos, escolha a categoria e envie PDF ou imagem de at\xE9 6 MB.\n2. Voc\xEA pode ligar o documento a uma venda, pedido, transfer\xEAncia ou fornecedor.\n3. S\xF3 quem tem permiss\xE3o consegue ver e baixar."
      },
      {
        id: "lento",
        titulo: "Sistema lento ou com erro",
        palavras: ["lento", "travando", "erro", "nao carrega", "tela branca", "bug", "problema tecnico", "caiu"],
        texto: "1. Atualize a p\xE1gina (Ctrl+F5 no computador).\n2. Confira a internet da loja.\n3. Se o erro continuar, mande aqui o que estava fazendo e a mensagem que apareceu: vamos passar para o atendimento."
      }
    ];
    norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    CATEGORIAS_SUPORTE = {
      LOGIN: "Login e acesso",
      CADASTRO: "Cadastro",
      FUNCIONALIDADE: "D\xFAvida sobre o sistema",
      PROBLEMA: "Problema t\xE9cnico",
      CANCELAMENTO: "Solicita\xE7\xE3o de cancelamento",
      OUTRO: "Outro assunto"
    };
  }
});

// ../functions/src/lib/bloqueio.ts
var MOTIVOS_BLOQUEIO, categoriaBloqueio, codigoBloqueio;
var init_bloqueio = __esm({
  "../functions/src/lib/bloqueio.ts"() {
    "use strict";
    MOTIVOS_BLOQUEIO = {
      FALTA_PAGAMENTO: { nome: "Inadimpl\xEAncia", n: 101, texto: "H\xE1 mensalidade do DATACON em aberto." },
      FRAUDE: { nome: "Suspeita de fraude", n: 102, texto: "Bloqueio preventivo por suspeita de fraude." },
      DESLIGADO: { nome: "Desligado da empresa", n: 103, texto: "O v\xEDnculo com a empresa foi encerrado." },
      USO_INDEVIDO: { nome: "Uso indevido", n: 104, texto: "Uso do sistema fora das regras do contrato." },
      PEDIDO_EMPRESA: { nome: "Pedido da empresa", n: 105, texto: "Bloqueio pedido pela pr\xF3pria empresa." },
      SEGURANCA: { nome: "Seguran\xE7a", n: 106, texto: "Bloqueio preventivo por seguran\xE7a da conta." },
      OUTRO: { nome: "Outro motivo", n: 109, texto: "Bloqueio administrativo." }
    };
    categoriaBloqueio = (c) => typeof c === "string" && c in MOTIVOS_BLOQUEIO ? c : "OUTRO";
    codigoBloqueio = (alvo2, cat) => `BLQ-${alvo2}${MOTIVOS_BLOQUEIO[categoriaBloqueio(cat)].n}`;
  }
});

// compat/storage.js
var PARTE, id, arquivo, getStorage;
var init_storage = __esm({
  "compat/storage.js"() {
    init_firestore();
    PARTE = 700 * 1024;
    id = (cam) => cam.replace(/[^A-Za-z0-9._-]/g, "_").slice(-400);
    arquivo = (cam) => {
      const db2 = getFirestore(), base = db2.collection("_arquivos").doc(id(cam));
      return {
        async save(bytes, o = {}) {
          const b = bytes instanceof Uint8Array ? bytes : Buffer.from(bytes), partes = Math.max(1, Math.ceil(b.length / PARTE));
          for (let i = 0; i < partes; i++) await db2.collection("_arquivos").doc(`${id(cam)}__${i}`).set({ dados: b.subarray(i * PARTE, (i + 1) * PARTE) });
          await base.set({ caminho: cam, partes, tamanho: b.length, tipo: o.contentType || null, em: Date.now() });
        },
        async download() {
          const m = await base.get();
          if (!m.exists) throw Object.assign(new Error("Arquivo n\xE3o encontrado"), { code: 404 });
          const ps = await db2.getAll(...Array.from({ length: m.get("partes") }, (_, i) => db2.collection("_arquivos").doc(`${id(cam)}__${i}`)));
          return [Buffer.concat(ps.map((p) => Buffer.from(p.get("dados"))))];
        },
        async delete() {
          const m = await base.get();
          if (!m.exists) return;
          for (let i = 0; i < m.get("partes"); i++) await db2.collection("_arquivos").doc(`${id(cam)}__${i}`).delete();
          await base.delete();
        }
      };
    };
    getStorage = () => ({ bucket: () => ({ file: arquivo }) });
  }
});

// ../functions/src/lib/treinoSuporte.ts
function corrigirModulo(id2, respostas) {
  const m = MODULOS_SUPORTE.find((x) => x.id === id2);
  if (!m) return null;
  const acertos = m.quiz.reduce((t, q, i) => t + (Number(respostas[i]) === q.c ? 1 : 0), 0);
  const nota = Math.round(acertos / m.quiz.length * 100);
  return { nota, acertos, total: m.quiz.length, aprovado: nota >= NOTA_MINIMA };
}
var NOTA_MINIMA, MODULOS_SUPORTE;
var init_treinoSuporte = __esm({
  "../functions/src/lib/treinoSuporte.ts"() {
    "use strict";
    NOTA_MINIMA = 75;
    MODULOS_SUPORTE = [
      {
        id: "st1",
        titulo: "1. O portal do suporte e a fila",
        min: 6,
        secoes: [
          { t: "Para que serve o portal", texto: "O SOLUTION atende administradores, gerentes, vendedores e operadores de caixa de todas as empresas que usam o DATACON. Tudo chega pelo chat do sistema: primeiro o assistente responde pela base de conhecimento; quando ele n\xE3o resolve, o chamado vem para a equipe." },
          { t: "As filas", texto: "Caixa de entrada: chamados esperando um atendente, do mais antigo para o mais novo. Meus atendimentos: os que est\xE3o com voc\xEA. Todos em atendimento: a vis\xE3o da equipe inteira. Com o assistente: conversas que ainda n\xE3o pediram atendente. Conclu\xEDdos: o hist\xF3rico." },
          { t: "Presen\xE7a e distribui\xE7\xE3o", texto: "No rodap\xE9 do menu fica a sua presen\xE7a: Dispon\xEDvel, Em pausa ou Offline. Com a distribui\xE7\xE3o autom\xE1tica ligada, o chamado novo vai para quem est\xE1 Dispon\xEDvel e tem menos atendimentos abertos. Vai almo\xE7ar ou sair? Troque para Em pausa ou Offline: assim ningu\xE9m fica esperando por voc\xEA." },
          { t: "Prazos", texto: "Cada chamado mostra h\xE1 quanto tempo a pessoa espera. Amarelo: perto do prazo. Vermelho: prazo estourado. Se voc\xEA estiver em pausa ou offline e o prazo estourar, o chamado passa sozinho para outra pessoa. Com o dobro do prazo sem resposta, tamb\xE9m passa." }
        ],
        quiz: [
          { p: "Voc\xEA vai almo\xE7ar. O que fazer?", op: ["Fechar o navegador", "Trocar a presen\xE7a para Em pausa", "Deixar Dispon\xEDvel"], c: 1 },
          { p: "Onde ficam os chamados esperando um atendente?", op: ["Caixa de entrada", "Conclu\xEDdos", "Com o assistente"], c: 0 },
          { p: "O chamado ficou vermelho. O que significa?", op: ["A pessoa est\xE1 irritada", "O prazo de resposta estourou", "O chamado foi cancelado"], c: 1 },
          { p: "Quem recebe o chamado novo na distribui\xE7\xE3o autom\xE1tica?", op: ["Sempre a mesma pessoa", "Quem est\xE1 Dispon\xEDvel e com menos atendimentos", "Quem est\xE1 offline"], c: 1 }
        ]
      },
      {
        id: "st2",
        titulo: "2. Atendimento padr\xE3o DATACON",
        min: 8,
        secoes: [
          { t: "Assumir e saudar", texto: "Ao assumir (ou responder pela primeira vez), a sauda\xE7\xE3o com o seu nome e a sua matr\xEDcula vai sozinha. N\xE3o repita a sauda\xE7\xE3o: v\xE1 direto ao assunto, mostrando que leu o que a pessoa escreveu." },
          { t: "Tom", texto: "Educado, direto e em frases curtas. Passo a passo numerado quando for instru\xE7\xE3o. Nunca pe\xE7a a senha da pessoa. Nunca prometa prazo que n\xE3o depende de voc\xEA nem devolu\xE7\xE3o de dinheiro. Se a pessoa estiver irritada, reconhe\xE7a o problema antes de explicar." },
          { t: "Respostas prontas, macros e artigos", texto: "Use as respostas prontas (digite / no campo para buscar pelo atalho) e os artigos da base. Macros fazem v\xE1rias coisas de uma vez: mandam a mensagem, colocam etiquetas e podem concluir. Revise sempre antes de enviar." },
          { t: "Encerramento autom\xE1tico", texto: 'Depois que voc\xEA responde, a pessoa tem alguns minutos (3, no padr\xE3o) para responder. Se n\xE3o responder, o atendimento \xE9 encerrado sozinho com a pesquisa de satisfa\xE7\xE3o, e ela precisa abrir um novo chat. Por isso, termine cada resposta com uma pergunta clara ("Deu certo?") e s\xF3 mande a resposta quando ela estiver completa.' },
          { t: "Concluir", texto: "Ao concluir, escolha o motivo do atendimento. Ele mostra para a empresa o que mais gera chamado e o que precisa melhorar no sistema." }
        ],
        quiz: [
          { p: "A sauda\xE7\xE3o com nome e matr\xEDcula:", op: ["Voc\xEA digita toda vez", "Vai sozinha quando voc\xEA assume ou responde", "N\xE3o existe"], c: 1 },
          { p: "A pessoa pede para voc\xEA entrar na conta dela e manda a senha. O que fazer?", op: ["Usar a senha", "N\xE3o usar a senha e orientar a troc\xE1-la; use o acesso autorizado quando precisar", "Guardar a senha para depois"], c: 1 },
          { p: "Para a conversa n\xE3o ser encerrada antes da hora, voc\xEA deve:", op: ["Mandar v\xE1rias mensagens soltas", "Mandar a resposta completa e terminar com uma pergunta clara", "N\xE3o responder"], c: 1 },
          { p: "Ao concluir o atendimento \xE9 obrigat\xF3rio:", op: ["Escolher o motivo", "Mandar print", "Transferir"], c: 0 }
        ]
      },
      {
        id: "st3",
        titulo: "3. Ficha, LGPD e a\xE7\xF5es administrativas",
        min: 7,
        secoes: [
          { t: "A ficha", texto: "\xC0 direita fica a ficha: nome completo, matr\xEDcula, perfil, CPF, telefone e e-mail de quem abriu o chamado, a empresa, a loja e as mensalidades. Cada vez que a ficha \xE9 aberta, fica registrado na auditoria da plataforma e da empresa. Use os dados s\xF3 para o atendimento." },
          { t: "Dados de clientes das lojas", texto: "N\xE3o pe\xE7a CPF nem telefone de clientes da loja no chat. Para ver dados da empresa, use os Acessos autorizados, que a pr\xF3pria empresa libera por prazo." },
          { t: "A\xE7\xF5es", texto: "Bloquear vendas, suspender loja, suspender usu\xE1rio e suspender empresa exigem motivo e avisam o administrador da empresa. Use para falta de pagamento, fraude ou pedido da empresa. O que o suporte suspende, a empresa n\xE3o reativa sozinha." },
          { t: "Mensalidades", texto: 'A r\xE9gua de cobran\xE7a avisa, bloqueia as vendas e suspende sozinha quando h\xE1 atraso. Ao registrar o pagamento (Dar baixa), o que a r\xE9gua bloqueou \xE9 liberado na hora. Use "Cobrar no WhatsApp" para mandar a mensagem pronta ao respons\xE1vel.' }
        ],
        quiz: [
          { p: "Quem v\xEA que voc\xEA abriu a ficha do usu\xE1rio?", op: ["Ningu\xE9m", "Fica registrado na auditoria da plataforma e da empresa", "S\xF3 o usu\xE1rio"], c: 1 },
          { p: "A empresa pagou a mensalidade atrasada. O que fazer?", op: ["Dar baixa na cobran\xE7a: o bloqueio autom\xE1tico \xE9 liberado", "Esperar o m\xEAs seguinte", "Apagar a empresa"], c: 0 },
          { p: "Para suspender um usu\xE1rio \xE9 preciso:", op: ["Nada", "Informar o motivo", "A senha do usu\xE1rio"], c: 1 },
          { p: "Pode pedir o CPF de um cliente da loja no chat?", op: ["Sim, sempre", "N\xE3o", "S\xF3 se o cliente deixar"], c: 1 }
        ]
      },
      {
        id: "st4",
        titulo: "4. Problemas comuns do DATACON",
        min: 8,
        secoes: [
          { t: "Acesso", texto: 'Vendedor, gerente e caixa entram com o CPF. Esqueceu a senha: o administrador da empresa gera um link de nova senha. Administrador: "Esqueci a senha" com o e-mail. Quem ativou o autenticador precisa do c\xF3digo. Acesso bloqueado: confira na ficha se foi a empresa ou o suporte.' },
          { t: "Caixa", texto: "O caixa abre com o CPF da pessoa e a senha do caixa (padr\xE3o datacon123, ou a definida pelo administrador). No primeiro acesso do computador pede o c\xF3digo da empresa (ex.: 1001). O caixa s\xF3 recebe vendas: quem lan\xE7a a venda \xE9 o vendedor. Comprovante ou NFC-e saem sozinhos depois do recebimento." },
          { t: "Venda", texto: '"Loja inv\xE1lida": a pessoa n\xE3o est\xE1 ligada \xE0 loja ou a loja est\xE1 inativa/suspensa. Desconto acima do limite pede autoriza\xE7\xE3o do gerente. Venda bloqueada: confira se as vendas da empresa est\xE3o bloqueadas (falta de pagamento).' },
          { t: "Impressora e nota fiscal", texto: "Etiqueta cortada: ajuste o tamanho do papel e a margem 0 nas prefer\xEAncias da impressora. NFC-e rejeitada: a mensagem da SEFAZ diz o motivo (normalmente cadastro do produto ou do cliente). Lentid\xE3o geral da SEFAZ: atualize o Status do sistema." },
          { t: "Minhas Metas", texto: "As metas ficam no app Minhas Metas da NexumCell. Entram com o CPF (senha inicial 123456). As vendas pagas do DATACON v\xE3o para l\xE1 de hora em hora." }
        ],
        quiz: [
          { p: "Qual a senha padr\xE3o do caixa?", op: ["123456", "datacon123", "A senha do vendedor"], c: 1 },
          { p: 'Vendedor diz "Loja inv\xE1lida" ao vender. Primeira coisa a conferir:', op: ["Se ele est\xE1 ligado \xE0 loja e se a loja est\xE1 ativa", "A impressora", "O Minhas Metas"], c: 0 },
          { p: "O caixa lan\xE7a produtos?", op: ["Sim", "N\xE3o: s\xF3 recebe as vendas lan\xE7adas pelos vendedores", "S\xF3 aos s\xE1bados"], c: 1 },
          { p: "Onde ficam as metas e comiss\xF5es?", op: ["No app Minhas Metas", "No caixa", "Na nota fiscal"], c: 0 }
        ]
      },
      {
        id: "st5",
        titulo: "5. Equipe t\xE9cnica, problema geral e hor\xE1rio",
        min: 5,
        secoes: [
          { t: "Equipe t\xE9cnica", texto: "N\xE3o sabe responder? Abra um chamado t\xE9cnico pelo bot\xE3o da chave inglesa na conversa. Ele vai para o Admin Master com o protocolo vinculado. Avise a pessoa que encaminhou e volte quando tiver a resposta." },
          { t: "Problema geral", texto: 'Quando chegam v\xE1rios chamados parecidos em pouco tempo, aparece a faixa vermelha "Poss\xEDvel problema geral". Confira, atualize o Status do sistema e use "Responder todos": a mesma mensagem vai para todos os chamados do problema, e os novos recebem o aviso automaticamente.' },
          { t: "Hor\xE1rio de atendimento", texto: "Fora do hor\xE1rio, o chat avisa quando a equipe volta e mostra o contato do plant\xE3o para urg\xEAncias (sistema parado). O assistente continua respondendo. Os prazos n\xE3o contam fora do hor\xE1rio." }
        ],
        quiz: [
          { p: "N\xE3o sabe a resposta. O que fazer?", op: ["Inventar uma resposta", "Abrir um chamado t\xE9cnico e avisar a pessoa", "Concluir sem responder"], c: 1 },
          { p: 'Apareceu "Poss\xEDvel problema geral". O que fazer primeiro?', op: ["Ignorar", "Conferir, atualizar o Status do sistema e responder todos", "Suspender as empresas"], c: 1 },
          { p: "Fora do hor\xE1rio de atendimento:", op: ["O chat avisa quando a equipe volta e mostra o plant\xE3o", "O chat fica fora do ar", "Ningu\xE9m consegue abrir chamado"], c: 0 }
        ]
      }
    ];
  }
});

// ../functions/src/lib/intel.ts
function interpretar(pergunta) {
  const q = ` ${norm2(pergunta)} `;
  for (const [i, r] of REGRAS) if (r.test(q)) return i;
  return null;
}
function periodoDe(pergunta, agora2, padrao = "MES") {
  const q = norm2(pergunta), hoje2 = inicioDia(agora2), d = new Date(agora2 - BR3);
  const mes = (y, m) => ({ de: Date.UTC(y, m, 1) + BR3, ate: Date.UTC(y, m + 1, 1) + BR3 - 1 });
  let n;
  if (/\bontem\b/.test(q)) return { de: hoje2 - DIA4, ate: hoje2 - 1, rotulo: "ontem", chave: "ONTEM" };
  if (/\bhoje\b|\bdo dia\b/.test(q)) return { de: hoje2, ate: agora2, rotulo: "hoje", chave: "HOJE" };
  if (n = q.match(/ultim[oa]s? (\d{1,3}) dias?/)) {
    const k = Math.min(400, Number(n[1]));
    return { de: hoje2 - (k - 1) * DIA4, ate: agora2, rotulo: `\xFAltimos ${k} dias`, chave: `${k}D` };
  }
  const dow = (d.getUTCDay() + 6) % 7, seg2 = hoje2 - dow * DIA4;
  if (/semana passada|ultima semana/.test(q)) return { de: seg2 - 7 * DIA4, ate: seg2 - 1, rotulo: "semana passada", chave: "SEMANA_PASSADA" };
  if (/\bsemana\b/.test(q)) return { de: seg2, ate: agora2, rotulo: "esta semana", chave: "SEMANA" };
  if (/mes passado|ultimo mes|mes anterior/.test(q)) {
    const p2 = mes(d.getUTCFullYear(), d.getUTCMonth() - 1);
    return { ...p2, rotulo: "m\xEAs passado", chave: "MES_PASSADO" };
  }
  if (/ano passado/.test(q)) return { de: Date.UTC(d.getUTCFullYear() - 1, 0, 1) + BR3, ate: Date.UTC(d.getUTCFullYear(), 0, 1) + BR3 - 1, rotulo: "ano passado", chave: "ANO_PASSADO" };
  if (/\b(este ano|esse ano|no ano|do ano)\b/.test(q)) return { de: Date.UTC(d.getUTCFullYear(), 0, 1) + BR3, ate: agora2, rotulo: "este ano", chave: "ANO" };
  if (/\bmes\b/.test(q)) {
    const p2 = mes(d.getUTCFullYear(), d.getUTCMonth());
    return { de: p2.de, ate: agora2, rotulo: "este m\xEAs", chave: "MES" };
  }
  if (padrao === "HOJE") return { de: hoje2, ate: agora2, rotulo: "hoje", chave: "HOJE" };
  if (padrao === "30D") return { de: hoje2 - 29 * DIA4, ate: agora2, rotulo: "\xFAltimos 30 dias", chave: "30D" };
  const p = mes(d.getUTCFullYear(), d.getUTCMonth());
  return { de: p.de, ate: agora2, rotulo: "este m\xEAs", chave: "MES" };
}
var INTENCOES, norm2, REGRAS, BR3, DIA4, inicioDia, anterior, SUGESTOES, brl, fmt;
var init_intel = __esm({
  "../functions/src/lib/intel.ts"() {
    "use strict";
    INTENCOES = {
      VENDAS_LOJA: "Vendas por loja",
      VENDAS_VENDEDOR: "Vendas por vendedor",
      PRODUTOS: "Produtos mais vendidos",
      METAS: "Metas",
      PARADOS: "Aparelhos parados",
      RECEBIDO: "Valores recebidos",
      LUCRO: "Lucro estimado",
      REPOSICAO: "Sugest\xE3o de reposi\xE7\xE3o",
      DIVERGENCIAS: "Diverg\xEAncias de estoque",
      PENDENTES: "Protocolos pendentes",
      RESUMO: "Resumo e compara\xE7\xE3o de per\xEDodos",
      PREVISAO: "Previs\xE3o de vendas",
      ANOMALIAS: "Alertas e anomalias",
      ACAO_PROIBIDA: "A\xE7\xE3o que a IA n\xE3o executa",
      OUTRA_EMPRESA: "Dados de outra empresa",
      AJUDA: "O que posso perguntar"
    };
    norm2 = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    REGRAS = [
      // primeiro o que a IA nunca faz: pedidos de ação, mesmo educados
      ["ACAO_PROIBIDA", /^ (por favor )?((voce |vc )?(pode|poderia|consegue|conseguiria) |quero que (voce|vc) |preciso que (voce|vc) |favor )?(cancel(e|ar)|exclu(a|ir)|apag(ue|ar)|bloque(ie|ar)|desbloque(ie|ar)|estorn(e|ar)|aprov(e|ar)|reprov(e|ar)|alter(e|ar)|mud(e|ar)|transfir(a)|transferir|d(e|ar) baixa|baix(e|ar)|lanc(e|ar)|cri(e|ar)|cadastr(e|ar)|remov(a|er)|pag(ue|ar)|registr(e|ar)|emit(a|ir)|desconto)\b/],
      ["OUTRA_EMPRESA", /\b(outra empresa|outras empresas|concorrente|concorrencia|todas as empresas|empresa vizinha|outro tenant|outro cliente do datacon|demais empresas)\b/],
      ["ANOMALIAS", /\b(anomali|fraude|suspeit|alerta|irregular|estranh)/],
      ["DIVERGENCIAS", /\b(divergen|diferenca (no|de) estoque|falt(ou|ando) (no|do) estoque|sobr(a|ou) (no|de) estoque|inventario)/],
      ["REPOSICAO", /\b(reposicao|repor|reabastec|comprar mais|precis\w* (de )?(comprar|repor)|acaband|estoque baixo|estoque minimo|esgotad)/],
      ["PARADOS", /\b(parad|encalhad|sem giro|nao vend\w* ha|mais antig|idade do estoque)/],
      ["PENDENTES", /\b(pendente|pendencia|aguardando pagamento|em aberto|protocolos? abert|ordens? abert|nao pag|faltam? pagar|sem pagamento)/],
      ["RECEBIDO", /\b(recebid|recebemos|recebi|entrou no caixa|entrada de caixa|recebimento|quanto entrou|financeira|forma de pagamento|formas de pagamento|cartao|pix|dinheiro)/],
      ["LUCRO", /\b(lucro|margem|resultado|lucrativ|ganhamos|custo das mercadorias|cmv)/],
      ["PREVISAO", /\b(previs|projec|vai vender|vamos vender|tendencia|fechar o mes|estimativa de venda)/],
      ["METAS", /\b(meta|metas|bateu|bateram|atingiu|atingiram)/],
      ["PRODUTOS", /\b(produto|modelo|aparelho|capa|pelicula|acessorio)s? mais vendid|\bmais vendid|\bo que mais vende/],
      ["VENDAS_VENDEDOR", /\b(vendedor|vendedora|funcionario|quem vendeu|ranking|melhor vendedor)/],
      ["VENDAS_LOJA", /\b(loja|lojas|filial|filiais|unidade)\b.*\b(vend|fatur)|\b(vend|fatur)\w*\b.*\b(loja|lojas|filial|unidade)\b/],
      ["RESUMO", /\b(resumo|como (foi|foram|esta|estao)|compar|em relacao|versus|\bvs\b|relatorio|desempenho|faturamento|vendas)/],
      ["AJUDA", /\b(o que (voce|vc) (sabe|faz)|ajuda|como (te )?uso|exemplos?)\b/]
    ];
    BR3 = 3 * 36e5;
    DIA4 = 864e5;
    inicioDia = (ms2) => {
      const d = new Date(ms2 - BR3);
      return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + BR3;
    };
    anterior = (p) => ({ de: p.de - (p.ate - p.de) - 1, ate: p.de - 1, rotulo: "per\xEDodo anterior", chave: "ANTERIOR" });
    SUGESTOES = [
      "Qual loja vendeu mais hoje?",
      "Qual vendedor vendeu mais no m\xEAs?",
      "Quais aparelhos est\xE3o parados?",
      "Quanto foi recebido hoje por forma de pagamento?",
      "Qual o lucro estimado do m\xEAs?",
      "Quais produtos precisam de reposi\xE7\xE3o?",
      "Existem diverg\xEAncias no estoque?",
      "Quais protocolos est\xE3o pendentes?",
      "Compare esta semana com a semana passada",
      "Qual a previs\xE3o de vendas do m\xEAs?",
      "Quais os produtos mais vendidos nos \xFAltimos 30 dias?",
      "Existe alguma atividade suspeita?"
    ];
    brl = (v) => "R$ " + (Number(v) || 0).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    fmt = { brl, pct: (v) => `${(Number(v) || 0).toFixed(1).replace(".", ",")}%`, var: (v) => v === null || v === void 0 ? "sem base de compara\xE7\xE3o" : `${v >= 0 ? "+" : ""}${v.toFixed(1).replace(".", ",")}%` };
  }
});

// ../functions/src/ia.ts
var ia_exports = {};
__export(ia_exports, {
  chat: () => chat,
  modelo: () => modelo,
  modeloPlataforma: () => modeloPlataforma,
  painelIntelligence: () => painelIntelligence,
  perguntarIA: () => perguntarIA,
  resumoDiario: () => resumoDiario,
  salvarConfigIA: () => salvarConfigIA,
  salvarProvedorIA: () => salvarProvedorIA,
  statusIA: () => statusIA,
  statusProvedorIA: () => statusProvedorIA,
  testarProvedorIA: () => testarProvedorIA
});
async function vendas(c, de, ate) {
  const s = await c.tenantRef.collection("vendas").where("pagaEm", ">=", de).where("pagaEm", "<=", ate).get();
  return s.docs.map((d) => d.data()).filter((v) => VALIDAS.includes(v.status) && (c.escopo === "todas" || c.lojas.includes(v.lojaId)) && (c.escopo !== "proprio" || v.vendedorUid === c.uid));
}
function agrupa(vs, chave) {
  const m = {};
  for (const v of vs) {
    const [k, n] = chave(v);
    m[k] ??= { nome: n, total: 0, vendas: 0, aparelhos: 0 };
    m[k].vendas++;
    m[k].total = r23(m[k].total + total([v]));
    m[k].aparelhos += qtdAparelhos([v]);
  }
  return Object.values(m).sort((a, b) => b.total - a.total);
}
async function responder(c, i, pergunta) {
  const t = agora();
  switch (i) {
    case "AJUDA":
      return { texto: `Pergunte, por exemplo:
${SUGESTOES.map((x) => `\u2022 ${x}`).join("\n")}
Eu s\xF3 consulto; n\xE3o cancelo, n\xE3o excluo, n\xE3o bloqueio e n\xE3o mexo no financeiro.` };
    case "ACAO_PROIBIDA":
      return { texto: "Eu s\xF3 consulto informa\xE7\xF5es. Cancelar vendas, excluir protocolos, bloquear usu\xE1rios, aprovar ou mexer no financeiro precisa ser feito por uma pessoa autorizada, na tela do pr\xF3prio m\xF3dulo, e fica registrado na auditoria." };
    case "OUTRA_EMPRESA":
      return { texto: `Eu s\xF3 tenho acesso aos dados da ${c.empresaNome}, e somente ao que o seu perfil permite. N\xE3o consulto nem comparo informa\xE7\xF5es de outras empresas.` };
    case "VENDAS_LOJA":
    case "VENDAS_VENDEDOR":
    case "PRODUTOS": {
      const p = periodoDe(pergunta, t, /hoje|ontem/.test(pergunta.toLowerCase()) || i === "VENDAS_LOJA" ? "HOJE" : "MES"), vs = await vendas(c, p.de, p.ate);
      if (!vs.length) return { texto: `Nenhuma venda paga ${p.rotulo}${escopoTxt(c)}.` };
      if (i === "PRODUTOS") {
        const m = {};
        vs.forEach((v) => itensValidos(v).forEach((it2) => {
          const k = it2.categoria === "APARELHO" ? it2.descricao.replace(/\s+\d{3,4}\s?GB.*$/i, "").trim() : it2.descricao;
          m[k] ??= { qtd: 0, total: 0 };
          m[k].qtd += it2.qtd;
          m[k].total = r23(m[k].total + it2.valor);
        }));
        const l = Object.entries(m).sort((a, b) => b[1].qtd - a[1].qtd).slice(0, 10);
        return { texto: `Mais vendidos ${p.rotulo}${escopoTxt(c)}: ${l.slice(0, 3).map(([n, x]) => `${n} (${x.qtd})`).join(", ")}.`, tabela: { colunas: ["Produto", "Quantidade", "Valor"], linhas: l.map(([n, x]) => [n, x.qtd, fmt.brl(x.total)]) }, fatos: { periodo: p.rotulo, produtos: l.map(([n, x]) => ({ produto: n, ...x })) } };
      }
      const g = i === "VENDAS_LOJA" ? agrupa(vs, (v) => [v.lojaId, v.lojaNome]) : agrupa(vs, (v) => [v.vendedorUid, v.vendedorNome]);
      const top = g[0];
      return {
        texto: `${i === "VENDAS_LOJA" ? "A loja que mais vendeu" : "Quem mais vendeu"} ${p.rotulo}${escopoTxt(c)} foi ${top.nome}: ${fmt.brl(top.total)} em ${top.vendas} venda(s) e ${top.aparelhos} aparelho(s).${g.length > 1 ? ` Em seguida: ${g.slice(1, 3).map((x) => `${x.nome} (${fmt.brl(x.total)})`).join(", ")}.` : ""}`,
        tabela: { colunas: [i === "VENDAS_LOJA" ? "Loja" : "Vendedor", "Faturamento", "Vendas", "Aparelhos"], linhas: g.slice(0, 15).map((x) => [x.nome, fmt.brl(x.total), x.vendas, x.aparelhos]) },
        fatos: { periodo: p.rotulo, ranking: g.slice(0, 10) }
      };
    }
    case "RESUMO": {
      const p = periodoDe(pergunta, t, "HOJE"), a = anterior(p), [v12, v0] = await Promise.all([vendas(c, p.de, p.ate), vendas(c, a.de, a.ate)]);
      const f1 = total(v12), f0 = total(v0), ap1 = qtdAparelhos(v12), ap0 = qtdAparelhos(v0), tk = v12.length ? r23(f1 / v12.length) : 0;
      const top = agrupa(v12, (v) => [v.vendedorUid, v.vendedorNome])[0];
      return {
        texto: `${p.rotulo[0].toUpperCase() + p.rotulo.slice(1)}${escopoTxt(c)}: ${v12.length} venda(s), ${fmt.brl(f1)} (${fmt.var(variacao(f1, f0))} contra o per\xEDodo anterior de mesma dura\xE7\xE3o), ${ap1} aparelho(s) (${fmt.var(variacao(ap1, ap0))}), ticket m\xE9dio ${fmt.brl(tk)}.${top ? ` Destaque: ${top.nome} com ${fmt.brl(top.total)}.` : ""}`,
        tabela: { colunas: ["Indicador", p.rotulo, "Per\xEDodo anterior", "Varia\xE7\xE3o"], linhas: [["Vendas", v12.length, v0.length, fmt.var(variacao(v12.length, v0.length))], ["Faturamento", fmt.brl(f1), fmt.brl(f0), fmt.var(variacao(f1, f0))], ["Aparelhos", ap1, ap0, fmt.var(variacao(ap1, ap0))]] },
        fatos: { periodo: p.rotulo, vendas: v12.length, faturamento: f1, faturamentoAnterior: f0, aparelhos: ap1, aparelhosAnterior: ap0, ticketMedio: tk }
      };
    }
    case "PREVISAO": {
      if (pode(c.papel, "administracao.ver", c.overrides)) {
        const r = await calcularPainel(c, { de: t - 30 * DIA5, ate: t }), ev2 = r.crescimento.evolucao, prev2 = r.crescimento.previsaoProximoMes;
        const mes2 = new Date(t - 3 * 36e5).toISOString().slice(0, 7), dm2 = diasDoMes(mes2, t), feito = ev2.find((x) => x.mes === mes2)?.faturamento || 0, ritmo2 = dm2.passados ? r23(feito / dm2.passados * dm2.total) : 0;
        return { texto: `No ritmo atual, o m\xEAs deve fechar em cerca de ${fmt.brl(ritmo2)} (${fmt.brl(feito)} em ${dm2.passados} de ${dm2.total} dias).${prev2 ? ` Pela tend\xEAncia dos \xFAltimos meses, a previs\xE3o para o pr\xF3ximo m\xEAs \xE9 ${fmt.brl(prev2.proximo)} (faixa prov\xE1vel de ${fmt.brl(prev2.faixa[0])} a ${fmt.brl(prev2.faixa[1])}).` : " Ainda n\xE3o h\xE1 3 meses de hist\xF3rico para projetar o pr\xF3ximo m\xEAs."} \xC9 uma estimativa estat\xEDstica, n\xE3o uma garantia.`, fatos: { ritmoMes: ritmo2, feitoMes: feito, previsaoProximoMes: prev2?.proximo ?? null } };
      }
      const mes = new Date(t - 3 * 36e5).toISOString().slice(0, 7), { de } = limitesMes(mes), dm = diasDoMes(mes, t), vs = await vendas(c, de, t), f = total(vs), ritmo = dm.passados ? r23(f / dm.passados * dm.total) : 0;
      const meses = [];
      for (let k = 3; k >= 1; k--) {
        const d = new Date(t - 3 * 36e5);
        d.setUTCDate(1);
        d.setUTCMonth(d.getUTCMonth() - k);
        const l = limitesMes(d.toISOString().slice(0, 7));
        meses.push(total(await vendas(c, l.de, l.ate)));
      }
      const prev = previsaoLinear([...meses, ritmo]);
      return { texto: `No ritmo atual${escopoTxt(c)}, o m\xEAs deve fechar em cerca de ${fmt.brl(ritmo)} (${fmt.brl(f)} em ${dm.passados} de ${dm.total} dias).${prev ? ` Pela tend\xEAncia, o pr\xF3ximo m\xEAs fica perto de ${fmt.brl(prev.proximo)}.` : ""} \xC9 uma estimativa, n\xE3o uma garantia.`, fatos: { ritmoMes: ritmo, previsao: prev?.proximo ?? null } };
    }
    case "METAS":
      return { texto: "As metas e o b\xF4nus ficam no app Minhas Metas da NexumCell: o gerente define as metas de cada loja e as vendas pagas do DATACON entram l\xE1 sozinhas de hora em hora. Para ver quem est\xE1 na frente agora, pergunte \u201CQual vendedor vendeu mais no m\xEAs?\u201D." };
    case "PARADOS": {
      const dias = Number(pergunta.match(/(\d{2,3}) dias/)?.[1]) || 60, lim = t - dias * DIA5;
      const s = await c.tenantRef.collection("aparelhos").where("status", "==", "DISPONIVEL").get();
      const l = s.docs.map((d) => d.data()).filter((a) => (c.escopo === "todas" || c.lojas.includes(a.lojaId)) && (a.entradaEm || a.criadoEm || t) <= lim).sort((a, b) => (a.entradaEm || a.criadoEm) - (b.entradaEm || b.criadoEm));
      if (!l.length) return { texto: `Nenhum aparelho dispon\xEDvel h\xE1 mais de ${dias} dias${escopoTxt(c)}.` };
      const valor = r23(l.reduce((s2, a) => s2 + (Number(a.preco) || 0), 0));
      return {
        texto: `${l.length} aparelho(s) dispon\xEDvel(is) h\xE1 mais de ${dias} dias${escopoTxt(c)}, somando ${fmt.brl(valor)} a pre\xE7o de venda. Os mais antigos: ${l.slice(0, 3).map((a) => `${a.codigo} ${a.marca} ${a.modelo} (${Math.floor((t - (a.entradaEm || a.criadoEm)) / DIA5)} dias)`).join("; ")}. Vale considerar campanha ou transfer\xEAncia para outra loja.`,
        tabela: { colunas: ["C\xF3digo", "Aparelho", "Loja", "Dias em estoque", "Pre\xE7o"], linhas: l.slice(0, 50).map((a) => [a.codigo, `${a.marca} ${a.modelo} ${a.capacidade || ""}`.trim(), a.lojaNome || "", Math.floor((t - (a.entradaEm || a.criadoEm)) / DIA5), fmt.brl(a.preco)]) },
        fatos: { quantidade: l.length, dias, valor }
      };
    }
    case "REPOSICAO": {
      const [ac, sd, mv] = await Promise.all([
        c.tenantRef.collection("acessorios").where("ativo", "==", true).get(),
        c.tenantRef.collection("saldos").get(),
        c.tenantRef.collection("movimentacoes").where("em", ">=", t - 30 * DIA5).get()
      ]);
      const vendido = {};
      mv.docs.forEach((m) => {
        if (m.get("tipo") === "VENDA" && m.get("itemTipo") === "ACESSORIO") {
          const k = `${m.get("lojaId")}_${m.get("itemId")}`;
          vendido[k] = (vendido[k] || 0) + Math.abs(Number(m.get("qtd")) || 0);
        }
      });
      const prod = Object.fromEntries(ac.docs.map((d) => [d.id, d.data()]));
      const l = sd.docs.map((d) => d.data()).filter((x) => prod[x.acessorioId] && (c.escopo === "todas" || c.lojas.includes(x.lojaId))).map((x) => {
        const p = prod[x.acessorioId], min = Number(p.estoqueMinimo) || 0, v30 = vendido[`${x.lojaId}_${x.acessorioId}`] || 0, q = Number(x.qtd) || 0;
        const sugestao = Math.max(0, Math.max(min * 2, v30) - q);
        return { codigo: p.codigo, produto: p.descricao || `${p.tipoProduto || ""} ${p.modeloCompativel || ""}`.trim(), lojaId: x.lojaId, saldo: q, minimo: min, vendidos30: v30, sugestao, urgente: q <= min };
      }).filter((x) => x.urgente && (x.minimo > 0 || x.vendidos30 > 0) || x.vendidos30 > 0 && x.saldo < x.vendidos30 / 3).sort((a, b) => Number(b.urgente) - Number(a.urgente) || b.vendidos30 - a.vendidos30);
      const lojas = Object.fromEntries((await c.tenantRef.collection("lojas").get()).docs.map((d) => [d.id, d.get("nome")]));
      if (!l.length) return { texto: `Nenhum acess\xF3rio abaixo do m\xEDnimo ou acabando pelo ritmo de vendas${escopoTxt(c)}.` };
      return {
        texto: `${l.length} item(ns) para repor${escopoTxt(c)}. Prioridade: ${l.slice(0, 3).map((x) => `${x.codigo} ${x.produto} em ${lojas[x.lojaId] || x.lojaId} (saldo ${x.saldo}, vendeu ${x.vendidos30} em 30 dias, sugerido ${x.sugestao})`).join("; ")}. A sugest\xE3o cobre o maior entre duas vezes o estoque m\xEDnimo e as vendas dos \xFAltimos 30 dias.`,
        tabela: { colunas: ["C\xF3digo", "Produto", "Loja", "Saldo", "M\xEDnimo", "Vendidos 30 dias", "Sugest\xE3o"], linhas: l.slice(0, 50).map((x) => [x.codigo, x.produto, lojas[x.lojaId] || x.lojaId, x.saldo, x.minimo, x.vendidos30, x.sugestao]) },
        fatos: { itens: l.length }
      };
    }
    case "DIVERGENCIAS": {
      const [inv, tr] = await Promise.all([c.tenantRef.collection("inventarios").where("finalizadoEm", ">=", t - 30 * DIA5).get(), c.tenantRef.collection("transferencias").where("recebidoEm", ">=", t - 30 * DIA5).get()]);
      const li = inv.docs.map((d) => d.data()).filter((x) => c.escopo === "todas" || c.lojas.includes(x.lojaId)).filter((x) => {
        const r = x.resumo || {};
        return (r.FALTANTE || 0) + (r.EXCEDENTE || 0) + (r.NAO_ESPERADO || 0) + (r.DANIFICADO || 0) > 0;
      });
      const lt = tr.docs.map((d) => d.data()).filter((x) => (x.divergencias || []).length && (c.escopo === "todas" || c.lojas.includes(x.origemId) || c.lojas.includes(x.destinoId)));
      if (!li.length && !lt.length) return { texto: `Nenhuma diverg\xEAncia de estoque nos \xFAltimos 30 dias${escopoTxt(c)} (invent\xE1rios e transfer\xEAncias).` };
      return {
        texto: `Nos \xFAltimos 30 dias${escopoTxt(c)}: ${li.length} invent\xE1rio(s) com diferen\xE7a e ${lt.length} transfer\xEAncia(s) recebida(s) com diverg\xEAncia.${li[0] ? ` Ex.: invent\xE1rio ${li[0].codigo} com ${li[0].resumo.FALTANTE || 0} faltante(s) e ${li[0].resumo.EXCEDENTE || 0} excedente(s).` : ""}${lt[0] ? ` Transfer\xEAncia ${lt[0].protocolo}: ${lt[0].divergencias.slice(0, 2).join("; ")}.` : ""}`,
        tabela: { colunas: ["Origem", "Registro", "Detalhe"], linhas: [...li.map((x) => ["Invent\xE1rio", x.codigo, `faltantes ${x.resumo.FALTANTE || 0}, excedentes ${x.resumo.EXCEDENTE || 0}, n\xE3o esperados ${x.resumo.NAO_ESPERADO || 0}`]), ...lt.map((x) => ["Transfer\xEAncia", x.protocolo, x.divergencias.join("; ")])] },
        fatos: { inventarios: li.length, transferencias: lt.length }
      };
    }
    case "PENDENTES": {
      const s = await c.tenantRef.collection("vendas").where("status", "in", ABERTAS).get();
      const l = s.docs.map((d) => d.data()).filter((v) => (c.escopo === "todas" || c.lojas.includes(v.lojaId)) && (c.escopo !== "proprio" || v.vendedorUid === c.uid)).sort((a, b) => a.criadoEm - b.criadoEm);
      const ROT = { AGUARDANDO_PAGAMENTO: "aguardando pagamento", DESCONTO_PENDENTE: "desconto para autorizar", RESERVA_VENCIDA: "reserva vencida" };
      if (!l.length) return { texto: `Nenhum protocolo pendente${escopoTxt(c)}.` };
      const porSit = {};
      l.forEach((v) => {
        porSit[v.status] = (porSit[v.status] || 0) + 1;
      });
      return {
        texto: `${l.length} protocolo(s) pendente(s)${escopoTxt(c)}: ${Object.entries(porSit).map(([k, n]) => `${n} ${ROT[k] || k}`).join(", ")}. O mais antigo \xE9 ${l[0].protocolo}, de ${new Date(l[0].criadoEm - 3 * 36e5).toISOString().slice(0, 10).split("-").reverse().join("/")} (${fmt.brl(l[0].total)}).`,
        tabela: { colunas: ["Protocolo", "Situa\xE7\xE3o", "Loja", "Vendedor", "Valor", "Aberto h\xE1"], linhas: l.slice(0, 50).map((v) => [v.protocolo, ROT[v.status] || v.status, v.lojaNome, v.vendedorNome, fmt.brl(v.total), `${Math.floor((t - v.criadoEm) / 36e5)} h`]) },
        fatos: { quantidade: l.length, porSituacao: porSit }
      };
    }
    case "RECEBIDO": {
      const p = periodoDe(pergunta, t, "HOJE"), linhas = [];
      let caixa = 0, titulos = 0;
      if (pode(c.papel, "caixa.ver", c.overrides)) {
        const s = await c.tenantRef.collection("lancamentosCaixa").where("em", ">=", p.de).where("em", "<=", p.ate).get();
        const porForma = {};
        s.docs.map((d) => d.data()).filter((x) => x.tipo === "RECEBIMENTO" && (c.escopo === "todas" || c.lojas.includes(x.lojaId))).forEach((x) => {
          porForma[x.forma] = r23((porForma[x.forma] || 0) + (Number(x.valor) || 0) - (Number(x.troco) || 0));
        });
        caixa = r23(Object.values(porForma).reduce((a, b) => a + b, 0));
        Object.entries(porForma).sort((x, y) => y[1] - x[1]).forEach(([f, v]) => linhas.push([NOME_FORMA[f] || f, fmt.brl(v)]));
        const fin = {};
        s.docs.map((d) => d.data()).filter((x) => x.tipo === "RECEBIMENTO" && x.forma === "FINANCIAMENTO" && (c.escopo === "todas" || c.lojas.includes(x.lojaId))).forEach((x) => {
          const k = x.parceiro || "Financeira n\xE3o informada";
          fin[k] = r23((fin[k] || 0) + (Number(x.valor) || 0));
        });
        Object.entries(fin).sort((x, y) => y[1] - x[1]).forEach(([f, v]) => linhas.push([`   Financeira ${f}`, fmt.brl(v)]));
      }
      if (pode(c.papel, "financeiro.ver", c.overrides)) {
        const s = await c.tenantRef.collection("titulos").where("pagoEm", ">=", p.de).where("pagoEm", "<=", p.ate).get();
        s.docs.map((d) => d.data()).filter((x) => x.tipo === "RECEBER" && (c.escopo === "todas" || !x.lojaId || c.lojas.includes(x.lojaId))).forEach((x) => {
          titulos = r23(titulos + (Number(x.valorPago) || 0));
        });
        linhas.push(["Contas a receber baixadas (cart\xE3o, parceiros)", fmt.brl(titulos)]);
      }
      return { texto: `Recebido ${p.rotulo}${escopoTxt(c)}: ${pode(c.papel, "caixa.ver", c.overrides) ? `${fmt.brl(caixa)} nos caixas` : ""}${pode(c.papel, "caixa.ver", c.overrides) && pode(c.papel, "financeiro.ver", c.overrides) ? " e " : ""}${pode(c.papel, "financeiro.ver", c.overrides) ? `${fmt.brl(titulos)} em contas a receber baixadas` : ""}. Venda no cart\xE3o entra no caixa pelo valor da venda; o que a adquirente deposita aparece nas contas a receber baixadas.`, tabela: { colunas: ["Origem", "Valor"], linhas }, fatos: { periodo: p.rotulo, caixa, titulos } };
    }
    case "LUCRO": {
      const p = periodoDe(pergunta, t, "MES"), r = await calcularPainel(c, { de: p.de, ate: p.ate }), R = r.resultado;
      return {
        texto: `Resultado estimado ${p.rotulo}: faturamento l\xEDquido ${fmt.brl(R.faturamentoLiquido)}, custo das mercadorias ${fmt.brl(R.cmv)}, despesas ${fmt.brl(R.despesas)}, taxas de cart\xE3o ${fmt.brl(R.taxasCartao)}, lucro estimado ${fmt.brl(R.lucroEstimado)} (margem ${fmt.pct(R.margemLiquidaPct ?? (R.faturamentoLiquido ? R.lucroEstimado / R.faturamentoLiquido * 100 : 0))}).${r.indicadores.itensSemCusto ? ` Aten\xE7\xE3o: ${r.indicadores.itensSemCusto} item(ns) vendido(s) sem custo cadastrado deixam o lucro maior do que o real.` : ""}`,
        tabela: { colunas: ["Linha", "Valor"], linhas: [["Faturamento bruto", fmt.brl(R.faturamentoBruto)], ["Devolu\xE7\xF5es", fmt.brl(R.devolucoes)], ["Faturamento l\xEDquido", fmt.brl(R.faturamentoLiquido)], ["Custo das mercadorias", fmt.brl(R.cmv)], ["Margem bruta", fmt.brl(R.margemBruta)], ["Despesas", fmt.brl(R.despesas)], ["Taxas de cart\xE3o", fmt.brl(R.taxasCartao)], ["Lucro estimado", fmt.brl(R.lucroEstimado)]] },
        fatos: { periodo: p.rotulo, ...R }
      };
    }
    case "ANOMALIAS": {
      const s = await c.tenantRef.collection("alertasFraude").where("status", "in", ["ABERTO", "EM_ANALISE"]).orderBy("criadoEm", "desc").limit(50).get();
      if (!s.size) return { texto: "Nenhum alerta de atividade suspeita em aberto. A an\xE1lise autom\xE1tica roda a cada 30 minutos." };
      const l = s.docs.map((d) => d.data()), altos = l.filter((x) => x.gravidade === "ALTA").length;
      return {
        texto: `${l.length} alerta(s) para an\xE1lise (${altos} de gravidade alta). Mais recente: ${l[0].titulo}. Os alertas n\xE3o bloqueiam nada sozinhos: abra Preven\xE7\xE3o de fraudes para analisar.`,
        tabela: { colunas: ["Alerta", "Gravidade", "Detalhe", "Quando"], linhas: l.map((x) => [x.titulo, x.gravidade, x.detalhe, new Date(x.criadoEm - 3 * 36e5).toISOString().slice(0, 16).replace("T", " ")]) },
        fatos: { abertos: l.length, altos }
      };
    }
  }
}
async function modelo() {
  const s = await CFG2.get();
  if (!s.get("ativo") || !s.get("chave")) return null;
  return { url: String(s.get("url")), modelo: String(s.get("modelo")), chave: decifrar(await chaveDaPlataforma(), s.get("chave")) };
}
async function chamarModelo(m, modeloNome, sistema, usuario2, json2, maxTokens = 600) {
  const r = await fetch(m.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${m.chave}` },
    signal: AbortSignal.timeout(maxTokens > 600 ? 4e4 : 2e4),
    body: JSON.stringify({ model: modeloNome, temperature: 0.1, max_tokens: maxTokens, .../gpt-oss/.test(modeloNome) ? { reasoning_effort: "low" } : {}, ...json2 ? { response_format: { type: "json_object" } } : {}, messages: [{ role: "system", content: sistema }, { role: "user", content: usuario2 }] })
  });
  if (!r.ok) {
    const corpo = await r.text().catch(() => "");
    const e = new Error(`HTTP ${r.status}${corpo ? `: ${corpo.slice(0, 160)}` : ""}`);
    e.status = r.status;
    e.corpo = corpo;
    throw e;
  }
  const j = await r.json(), txt = String(j.choices?.[0]?.message?.content || "");
  if (j.choices?.[0]?.finish_reason === "length" && !json2) {
    const k = Math.max(txt.lastIndexOf(".\n"), txt.lastIndexOf(". "), txt.lastIndexOf("."));
    return k > txt.length * 0.5 ? txt.slice(0, k + 1) : txt;
  }
  return txt;
}
async function modeloPlataforma() {
  const s = await CFG2.get();
  if (!s.get("chave") || !s.get("url")) return null;
  return { url: String(s.get("url")), modelo: String(s.get("modelo") || "llama-3.3-70b-versatile"), chave: decifrar(await chaveDaPlataforma(), s.get("chave")) };
}
async function chat(m, sistema, usuario2, json2 = false, maxTokens = 600) {
  try {
    return await chamarModelo(m, m.modelo, sistema, usuario2, json2, maxTokens);
  } catch (e) {
    if (!((e?.status === 400 || e?.status === 404) && /model/i.test(String(e?.corpo || "")))) throw e;
    for (const alt of RESERVA.filter((x) => x !== m.modelo)) {
      try {
        return await chamarModelo(m, alt, sistema, usuario2, json2, maxTokens);
      } catch {
      }
    }
    throw e;
  }
}
var DIA5, NOME_FORMA, r23, PERM, temAlguma, total, qtdAparelhos, escopoTxt, CFG2, RESERVA, LISTA, perguntarIA, salvarConfigIA, statusIA, salvarProvedorIA, statusProvedorIA, resumoDiario, painelIntelligence, testarProvedorIA;
var init_ia = __esm({
  "../functions/src/ia.ts"() {
    "use strict";
    init_functions();
    init_contexto();
    init_comum();
    init_auditoria();
    init_valida();
    init_perms();
    init_cifra();
    init_chaves();
    init_intel();
    init_comissoes();
    init_gestao();
    init_gestao2();
    DIA5 = 864e5;
    NOME_FORMA = { DINHEIRO: "Dinheiro", PIX: "PIX", DEBITO: "Cart\xE3o de d\xE9bito", CREDITO: "Cart\xE3o de cr\xE9dito", FINANCIAMENTO: "Financeiras" };
    r23 = (v) => Math.round((Number(v) || 0) * 100) / 100;
    PERM = {
      VENDAS_LOJA: ["vendas.ver"],
      VENDAS_VENDEDOR: ["vendas.ver"],
      PRODUTOS: ["vendas.ver"],
      RESUMO: ["vendas.ver"],
      PREVISAO: ["vendas.ver"],
      METAS: ["metas.ver"],
      PARADOS: ["estoque.ver"],
      REPOSICAO: ["estoque.ver"],
      DIVERGENCIAS: ["estoque.ver"],
      RECEBIDO: ["caixa.ver", "financeiro.ver"],
      LUCRO: ["administracao.ver"],
      PENDENTES: ["protocolos.ver"],
      ANOMALIAS: ["auditoria.ver"]
    };
    temAlguma = (c, l) => l.some((k) => pode(c.papel, k, c.overrides));
    total = (vs) => r23(vs.reduce((s, v) => s + itensValidos(v).reduce((a, i) => a + i.valor, 0), 0));
    qtdAparelhos = (vs) => vs.reduce((s, v) => s + itensValidos(v).filter((i) => i.categoria === "APARELHO").reduce((a, i) => a + i.qtd, 0), 0);
    escopoTxt = (c) => c.escopo === "todas" ? "" : c.escopo === "lojas" ? " (nas suas lojas)" : " (nas suas vendas)";
    CFG2 = db.collection("plataforma").doc("ia");
    RESERVA = ["openai/gpt-oss-120b", "llama-3.3-70b-versatile", "openai/gpt-oss-20b", "llama-3.1-8b-instant", "meta-llama/llama-4-scout-17b-16e-instruct", "qwen/qwen3-32b"];
    LISTA = Object.keys(INTENCOES).map((k) => `${k}: ${INTENCOES[k]}`).join("\n");
    perguntarIA = chamada("perguntarIA", async (req) => {
      const c = await exigirEmpresa(req);
      exigirPermissao(c, "intelligence.ver");
      const pergunta = texto(req.data?.pergunta, 500);
      if (!pergunta) throw erro("invalid-argument", "Escreva a pergunta.");
      const hora = (/* @__PURE__ */ new Date()).toISOString().slice(0, 13), uso = c.tenantRef.collection("iaUso").doc(c.uid);
      const u = await uso.get(), n = u.get("h") === hora ? (Number(u.get("n")) || 0) + 1 : 1;
      if (n > 60) throw erro("resource-exhausted", "Muitas perguntas nesta hora. Tente de novo em alguns minutos.");
      await uso.set({ h: hora, n });
      const empresa = await c.tenantRef.get(), externa = empresa.get("config.ia.externa") === true;
      const m = externa ? await modelo().catch(() => null) : null;
      let intencao = interpretar(pergunta), via = "regras";
      if (!intencao && m) {
        try {
          const j = JSON.parse(await chat(m, `Classifique a pergunta do usu\xE1rio de um sistema de gest\xE3o de lojas de celulares em UMA destas inten\xE7\xF5es e responda s\xF3 JSON {"intencao":"CODIGO"} ou {"intencao":null}:
${LISTA}`, pergunta, true));
          if (j.intencao in INTENCOES) {
            intencao = j.intencao;
            via = "modelo";
          }
        } catch {
        }
      }
      if (!intencao) {
        await c.tenantRef.collection("iaConsultas").add({ uid: c.uid, pergunta, intencao: null, em: agora() });
        return { intencao: null, texto: `N\xE3o entendi a pergunta. Tente, por exemplo:
${SUGESTOES.slice(0, 6).map((x) => `\u2022 ${x}`).join("\n")}`, sugestoes: SUGESTOES };
      }
      const exige = PERM[intencao];
      if (exige && !temAlguma(c, exige)) {
        await c.tenantRef.collection("iaConsultas").add({ uid: c.uid, pergunta, intencao, negado: true, em: agora() });
        return { intencao, titulo: INTENCOES[intencao], texto: "O seu perfil n\xE3o tem acesso a essa informa\xE7\xE3o. Eu respondo apenas com o que voc\xEA j\xE1 pode ver no sistema." };
      }
      const r = await responder(c, intencao, pergunta);
      let textoFinal = r.texto, redigido = false;
      if (m && r.fatos && !["ACAO_PROIBIDA", "OUTRA_EMPRESA", "AJUDA"].includes(intencao)) {
        try {
          const t = await chat(m, "Voc\xEA \xE9 a DATACON Intelligence. Reescreva a resposta em portugu\xEAs do Brasil, clara e curta (at\xE9 6 linhas), sem emojis. Use SOMENTE os n\xFAmeros e nomes da resposta-base e dos fatos; n\xE3o invente nada, n\xE3o arredonde de forma diferente e n\xE3o acrescente recomenda\xE7\xF5es financeiras. Se algo n\xE3o estiver nos fatos, n\xE3o mencione.", `Pergunta: ${pergunta}
Resposta-base: ${r.texto}
Fatos: ${JSON.stringify(r.fatos).slice(0, 6e3)}`);
          const vals = (s) => (s.match(/R\$\s?[\d.]+,\d{2}/g) || []).map((x) => x.replace(/\s/g, ""));
          if (t.trim() && vals(t).every((v) => vals(r.texto).includes(v))) {
            textoFinal = t.trim();
            redigido = true;
          }
        } catch {
        }
      }
      await c.tenantRef.collection("iaConsultas").add({ uid: c.uid, pergunta, intencao, via, redigido, em: agora() });
      return { intencao, titulo: INTENCOES[intencao], texto: textoFinal, tabela: r.tabela || null, fonte: redigido ? "DATACON + modelo de linguagem" : "DATACON" };
    });
    salvarConfigIA = chamada("salvarConfigIA", async (req) => {
      const c = await exigirEmpresa(req);
      exigirPermissao(c, "configuracoes.alterar");
      const externa = req.data?.externa === true;
      await db.runTransaction(async (tx) => {
        await tx.get(c.tenantRef);
        const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
        tx.update(c.tenantRef, { "config.ia.externa": externa });
        a.registrar({ operacao: externa ? "IA: modelo de linguagem externo autorizado" : "IA: modelo de linguagem externo desligado", uid: c.uid, nome: c.nome, papel: c.papel, depois: { externa } });
        a.fechar();
      });
      return { externa };
    });
    statusIA = chamada("statusIA", async (req) => {
      const c = await exigirEmpresa(req);
      exigirPermissao(c, "intelligence.ver");
      const [s, t] = await Promise.all([CFG2.get(), c.tenantRef.get()]);
      return { modeloDisponivel: !!(s.get("ativo") && s.get("chave")), provedor: s.get("ativo") ? s.get("nomeProvedor") || null : null, externaAutorizada: t.get("config.ia.externa") === true, sugestoes: SUGESTOES };
    });
    salvarProvedorIA = chamada("salvarProvedorIA", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER"]), d = req.data || {}, ativo = d.ativo === true;
      const url = String(d.url || "https://api.groq.com/openai/v1/chat/completions").trim(), mod = texto(d.modelo, 80) || "llama-3.3-70b-versatile", chave = String(d.chave || "");
      if (ativo && !/^https:\/\/[^\s/]+\.[^\s]+$/.test(url)) throw erro("invalid-argument", "Endere\xE7o https do provedor (compat\xEDvel com chat/completions).");
      const ant = await CFG2.get();
      if (ativo && !chave && !ant.get("chave")) throw erro("invalid-argument", "Informe a chave de API do provedor.");
      const k = chave ? await chaveDaPlataforma() : null;
      await db.runTransaction(async (tx) => {
        await tx.get(CFG2);
        const aP = await prepararAuditoria(db, tx, "plataforma");
        tx.set(CFG2, { ativo, url, modelo: mod, nomeProvedor: texto(d.nomeProvedor, 60) || new URL(url).hostname, ...k ? { chave: cifrar(k, chave) } : {}, atualizadoEm: agora(), atualizadoPor: p.nome }, { merge: true });
        aP.registrar({ operacao: ativo ? "Provedor de IA configurado" : "Provedor de IA desligado", uid: p.uid, nome: p.nome, papel: p.papel, alvo: url, depois: { ativo, modelo: mod, chaveTrocada: !!chave } });
        aP.fechar();
      });
      return { ok: true };
    });
    statusProvedorIA = chamada("statusProvedorIA", async (req) => {
      await exigirPlataforma(req, ["OWNER"]);
      const s = await CFG2.get();
      const aut = await db.collection("tenants").where("config.ia.externa", "==", true).get().then((x) => x.size).catch(() => null);
      return {
        ativo: !!s.get("ativo"),
        url: s.get("url") || "https://api.groq.com/openai/v1/chat/completions",
        modelo: s.get("modelo") || "llama-3.3-70b-versatile",
        nomeProvedor: s.get("nomeProvedor") || "",
        temChave: !!s.get("chave"),
        atualizadoEm: s.get("atualizadoEm") || null,
        atualizadoPor: s.get("atualizadoPor") || null,
        ultimoTeste: s.get("ultimoTeste") || null,
        empresasAutorizadas: aut
      };
    });
    resumoDiario = onSchedule({ schedule: "40 7 * * *", region: REGIAO, timeZone: "America/Sao_Paulo" }, async () => {
      const ts = await db.collection("tenants").where("situacao", "==", "ATIVA").get(), t = agora(), p = periodoDe("ontem", t), a = anterior(p);
      for (const e of ts.docs) {
        try {
          const vs = async (de, ate) => (await e.ref.collection("vendas").where("pagaEm", ">=", de).where("pagaEm", "<=", ate).get()).docs.map((d) => d.data()).filter((v) => VALIDAS.includes(v.status));
          const [v12, v0, pend, al] = await Promise.all([vs(p.de, p.ate), vs(a.de, a.ate), e.ref.collection("vendas").where("status", "in", ABERTAS).get(), e.ref.collection("alertasFraude").where("status", "==", "ABERTO").get()]);
          if (!v12.length && !pend.size && !al.size) continue;
          const f1 = total(v12), f0 = total(v0), lojas = {};
          v12.forEach((v) => {
            lojas[v.lojaId] ??= { n: v.lojaNome, v: 0 };
            lojas[v.lojaId].v = r23(lojas[v.lojaId].v + total([v]));
          });
          const top = Object.values(lojas).sort((x, y) => y.v - x.v)[0];
          const ind = v12.reduce((acc, v) => somarVenda(acc, v), zerados());
          await e.ref.collection("notificacoes").add({
            para: "ADMIN",
            tipo: "RESUMO_DIARIO",
            lojaId: null,
            ref: null,
            lida: false,
            em: agora(),
            texto: `Resumo de ontem: ${v12.length} venda(s), ${fmt.brl(f1)} (${fmt.var(variacao(f1, f0))} contra anteontem), ${ind.aparelhos} aparelho(s) e ${ind.capas + ind.peliculas + ind.acessorios} acess\xF3rio(s).${top ? ` Loja destaque: ${top.n} (${fmt.brl(top.v)}).` : ""}${pend.size ? ` ${pend.size} protocolo(s) pendente(s).` : ""}${al.size ? ` ${al.size} alerta(s) de atividade suspeita para analisar.` : ""}`
          });
        } catch (err) {
          console.error("resumoDiario", e.id, err);
        }
      }
    });
    painelIntelligence = chamada("painelIntelligence", async (req) => {
      const c = await exigirEmpresa(req);
      exigirPermissao(c, "intelligence.ver");
      const t = agora(), hoje2 = periodoDe("hoje", t, "HOJE"), ontem = periodoDe("ontem", t, "HOJE"), mes = periodoDe("mes", t, "MES");
      const minhaLoja = (l) => c.escopo === "todas" || c.lojas.includes(l);
      const pv = pode(c.papel, "vendas.ver", c.overrides);
      const [vh, vo, vm] = pv ? await Promise.all([vendas(c, hoje2.de, hoje2.ate), vendas(c, ontem.de, ontem.ate), vendas(c, mes.de, mes.ate)]) : [[], [], []];
      const fatH = total(vh), fatO = total(vo), fatM = total(vm);
      const dm = new Date(t - 3 * 36e5), diasMes = new Date(Date.UTC(dm.getUTCFullYear(), dm.getUTCMonth() + 1, 0)).getUTCDate(), diaHoje = dm.getUTCDate();
      const previsao = diaHoje > 0 ? r23(fatM / diaHoje * diasMes) : 0;
      const cards = [], avisos = [];
      if (pv) {
        cards.push({ rotulo: "Faturamento hoje", valor: fmt.brl(fatH), extra: fatO ? `${fatH >= fatO ? "+" : ""}${Math.round((fatH - fatO) / fatO * 100)}% vs. ontem` : `${vh.length} venda(s)`, pergunta: "Como foram as vendas hoje?" });
        cards.push({ rotulo: "Aparelhos hoje", valor: String(qtdAparelhos(vh)), extra: `${qtdAparelhos(vo)} ontem`, pergunta: "Quais os produtos mais vendidos hoje?" });
        cards.push({ rotulo: "Faturamento do m\xEAs", valor: fmt.brl(fatM), extra: `previs\xE3o ${fmt.brl(previsao)}`, pergunta: "Qual a previs\xE3o de vendas do m\xEAs?" });
        const lojasH = agrupa(vh, (v) => [v.lojaId, v.lojaNome]);
        if (lojasH[0]) avisos.push({ tipo: "ok", texto: `${lojasH[0].nome} lidera hoje com ${fmt.brl(lojasH[0].total)}.`, pergunta: "Qual loja vendeu mais hoje?" });
        const vend = agrupa(vm, (v) => [v.vendedorUid, v.vendedorNome]);
        if (vend[0]) avisos.push({ tipo: "info", texto: `${vend[0].nome} \xE9 o destaque do m\xEAs: ${vend[0].aparelhos} aparelho(s) e ${fmt.brl(vend[0].total)}.`, pergunta: "Qual vendedor vendeu mais no m\xEAs?" });
        if (fatO > 0 && fatH < fatO * 0.6 && dm.getUTCHours() >= 16) avisos.push({ tipo: "alerta", texto: `O faturamento de hoje est\xE1 ${Math.round((1 - fatH / fatO) * 100)}% abaixo do de ontem.`, pergunta: "Compare hoje com ontem" });
      }
      if (pode(c.papel, "caixa.ver", c.overrides)) {
        const l = (await c.tenantRef.collection("lancamentosCaixa").where("em", ">=", hoje2.de).where("em", "<=", hoje2.ate).get()).docs.map((d) => d.data()).filter((x) => x.tipo === "RECEBIMENTO" && minhaLoja(x.lojaId));
        const rec = r23(l.reduce((a, x) => a + (Number(x.valor) || 0), 0)), fin = l.filter((x) => x.forma === "FINANCIAMENTO");
        cards.push({ rotulo: "Recebido hoje", valor: fmt.brl(rec), extra: fin.length ? `${fin.length} por financeira` : `${l.length} recebimento(s)`, pergunta: "Quanto foi recebido hoje por forma de pagamento?" });
      }
      if (pode(c.papel, "protocolos.ver", c.overrides)) {
        const pend = (await c.tenantRef.collection("vendas").where("status", "in", ["AGUARDANDO_PAGAMENTO", "DESCONTO_PENDENTE"]).get()).docs.map((d) => d.data()).filter((v) => minhaLoja(v.lojaId) && (c.escopo !== "proprio" || v.vendedorUid === c.uid));
        cards.push({ rotulo: "Aguardando o caixa", valor: String(pend.length), extra: fmt.brl(pend.reduce((a, v) => a + (Number(v.total) || 0), 0)), pergunta: "Quais protocolos est\xE3o pendentes?" });
        const desc = pend.filter((v) => v.status === "DESCONTO_PENDENTE").length;
        if (desc) avisos.push({ tipo: "alerta", texto: `${desc} venda(s) esperando autoriza\xE7\xE3o de desconto.`, pergunta: "Quais protocolos est\xE3o pendentes?" });
        const velhas = pend.filter((v) => t - (v.criadoEm || t) > 2 * 36e5).length;
        if (velhas) avisos.push({ tipo: "alerta", texto: `${velhas} venda(s) esperando o caixa h\xE1 mais de 2 horas.`, pergunta: "Quais protocolos est\xE3o pendentes?" });
      }
      if (pode(c.papel, "estoque.ver", c.overrides)) {
        const ap = (await c.tenantRef.collection("aparelhos").where("status", "==", "DISPONIVEL").limit(5e3).get()).docs.map((d) => d.data()).filter((a) => minhaLoja(a.lojaId));
        const parados = ap.filter((a) => t - (a.entradaEm || t) > 60 * DIA5);
        cards.push({ rotulo: "Aparelhos em estoque", valor: String(ap.length), extra: `${parados.length} parado(s) h\xE1 +60 dias`, pergunta: "Quais aparelhos est\xE3o parados?" });
        if (parados.length) avisos.push({ tipo: "alerta", texto: `${parados.length} aparelho(s) parados h\xE1 mais de 60 dias (${fmt.brl(parados.reduce((a, x) => a + (Number(x.preco) || 0), 0))} em pre\xE7o de venda).`, pergunta: "Quais aparelhos est\xE3o parados?" });
        const [acs, sds] = await Promise.all([c.tenantRef.collection("acessorios").where("ativo", "==", true).get(), c.tenantRef.collection("saldos").get()]);
        const saldo = {};
        sds.docs.forEach((d) => {
          if (minhaLoja(d.get("lojaId"))) saldo[d.get("acessorioId")] = (saldo[d.get("acessorioId")] || 0) + (Number(d.get("qtd")) || 0);
        });
        const baixos = acs.docs.filter((a) => (saldo[a.id] || 0) <= (Number(a.get("estoqueMinimo")) || 0)).length;
        if (baixos) avisos.push({ tipo: "alerta", texto: `${baixos} capa(s), pel\xEDcula(s) ou acess\xF3rio(s) com estoque baixo ou esgotado.`, pergunta: "Quais produtos precisam de reposi\xE7\xE3o?" });
      }
      if (pode(c.papel, "auditoria.ver", c.overrides)) {
        const al = (await c.tenantRef.collection("alertasFraude").where("status", "in", ["ABERTO", "EM_ANALISE"]).get()).size;
        if (al) avisos.push({ tipo: "alerta", texto: `${al} alerta(s) de preven\xE7\xE3o de fraudes para analisar.`, pergunta: "Existe alguma atividade suspeita?" });
      }
      if (!avisos.length) avisos.push({ tipo: "ok", texto: "Nenhum ponto de aten\xE7\xE3o agora." });
      return { em: t, cards, avisos };
    });
    testarProvedorIA = chamada("testarProvedorIA", async (req) => {
      await exigirPlataforma(req, ["OWNER"]);
      const d = req.data || {}, salvo = await CFG2.get();
      const url = String(d.url || salvo.get("url") || "").trim(), modelo2 = texto(d.modelo, 80) || salvo.get("modelo") || "";
      const chave = String(d.chave || "") || (salvo.get("chave") ? decifrar(await chaveDaPlataforma(), salvo.get("chave")) : "");
      if (!/^https:\/\//.test(url) || !modelo2 || !chave) throw erro("invalid-argument", "Informe o endere\xE7o, o modelo e a chave para testar.");
      const ini = Date.now();
      try {
        const r = await chat({ url, modelo: modelo2, chave }, "Responda s\xF3 com a palavra OK.", "Teste de conex\xE3o do DATACON.");
        const res = { ok: true, ms: Date.now() - ini, resposta: r.slice(0, 60), em: agora() };
        await CFG2.set({ ultimoTeste: res }, { merge: true });
        return res;
      } catch (e) {
        const m = String(e?.message || e), msg = /401|403/.test(m) ? "Chave de API recusada pelo provedor." : /404/.test(m) ? "Endere\xE7o ou modelo n\xE3o encontrado no provedor." : /429/.test(m) ? "Limite de uso do provedor atingido. Tente mais tarde." : e?.name === "TimeoutError" ? "O provedor n\xE3o respondeu em 20 segundos." : m;
        const res = { ok: false, ms: Date.now() - ini, erro: msg, em: agora() };
        await CFG2.set({ ultimoTeste: res }, { merge: true });
        return res;
      }
    });
  }
});

// ../functions/src/asaas.ts
var asaas_exports = {};
__export(asaas_exports, {
  cancelarBoletoAsaas: () => cancelarBoletoAsaas,
  conferirAsaas: () => conferirAsaas,
  conferirPagamentosAsaas: () => conferirPagamentosAsaas,
  gerarBoleto: () => gerarBoleto,
  gerarBoletoAsaas: () => gerarBoletoAsaas,
  rotinaAsaas: () => rotinaAsaas,
  salvarAsaas: () => salvarAsaas,
  statusAsaas: () => statusAsaas,
  statusAsaasInterno: () => statusAsaasInterno
});
async function conta2() {
  const s = await CFG3.get();
  if (!s.get("chave")) return null;
  const chave = decifrar(await chaveDaPlataforma(), s.get("chave")), sandbox = /_hmlg_/.test(chave) || s.get("ambiente") === "SANDBOX";
  return { chave, base: sandbox ? "https://api-sandbox.asaas.com/v3" : "https://api.asaas.com/v3", ambiente: sandbox ? "SANDBOX" : "PRODUCAO", ativo: s.get("ativo") !== false };
}
async function asaas(c, caminho2, metodo = "GET", corpo) {
  const r = await fetch(c.base + caminho2, { method: metodo, headers: { access_token: c.chave, "Content-Type": "application/json", "User-Agent": "DATACON" }, body: corpo ? JSON.stringify(corpo) : void 0, signal: AbortSignal.timeout(2e4) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw erro("failed-precondition", `Asaas: ${j?.errors?.map((e) => e.description).join(" ") || `erro ${r.status}`}`);
  return j;
}
async function clienteAsaas(c, tid) {
  const e = await EMPRESAS5.doc(tid).get(), campo = c.ambiente === "SANDBOX" ? "asaasClienteSandbox" : "asaasCliente";
  if (e.get(campo)) return String(e.get(campo));
  const cnpj = soDigitos(e.get("cnpj") || "");
  if (cnpj.length !== 14) throw erro("failed-precondition", "A empresa est\xE1 sem CNPJ v\xE1lido no cadastro.");
  const achado = await asaas(c, `/customers?cpfCnpj=${cnpj}&limit=1`).catch(() => null);
  const id2 = achado?.data?.[0]?.id || (await asaas(c, "/customers", "POST", { name: e.get("razaoSocial") || e.get("nomeFantasia") || (await T5(tid).get()).get("nome"), cpfCnpj: cnpj, email: e.get("responsavelEmail") || void 0, mobilePhone: soDigitos(e.get("responsavelTelefone") || "") || void 0, externalReference: tid, notificationDisabled: false })).id;
  await EMPRESAS5.doc(tid).update({ [campo]: id2 });
  return String(id2);
}
async function gerarBoleto(cobId, quem2 = "Sistema") {
  const c = await conta2();
  if (!c || !c.ativo) throw erro("failed-precondition", "A integra\xE7\xE3o com o Asaas n\xE3o est\xE1 ligada (Mensalidades \u2192 aba Asaas).");
  const ref = COB.doc(cobId), s = await ref.get();
  if (!s.exists) throw erro("not-found", "Mensalidade n\xE3o encontrada.");
  if (s.get("situacao") !== "ABERTA") throw erro("failed-precondition", "Esta mensalidade n\xE3o est\xE1 em aberto.");
  if (s.get("asaas")?.id && !["DELETED", "REFUNDED"].includes(s.get("asaas")?.status)) return s.get("asaas");
  const cfg = await CFG3.get(), cliente = await clienteAsaas(c, s.get("tid"));
  const venc = Math.max(Number(s.get("vencimento")) || agora(), agora() + 864e5);
  const p = await asaas(c, "/payments", "POST", {
    customer: cliente,
    billingType: "BOLETO",
    value: Number(s.get("valor")),
    dueDate: dataAsaas(venc),
    description: `DATACON \xB7 ${s.get("descricao") || "Mensalidade"}`,
    externalReference: cobId,
    fine: { value: Number(cfg.get("multa") ?? 2) },
    interest: { value: Number(cfg.get("juros") ?? 1) }
  });
  const linha = await asaas(c, `/payments/${p.id}/identificationField`).catch(() => null);
  const dados = { id: p.id, status: p.status, statusNome: ST[p.status] || p.status, invoiceUrl: p.invoiceUrl || null, bankSlipUrl: p.bankSlipUrl || null, linhaDigitavel: linha?.identificationField || null, vencimento: venc, ambiente: c.ambiente, geradoEm: agora(), geradoPor: quem2 };
  await ref.update({ asaas: dados });
  return dados;
}
async function conferirAsaas(quem2 = { uid: "sistema", nome: "Asaas (autom\xE1tico)", papel: "PLATAFORMA" }) {
  const c = await conta2();
  if (!c || !c.ativo) return { conferidos: 0, pagos: 0 };
  const abertas = (await COB.where("situacao", "==", "ABERTA").limit(300).get()).docs.filter((x) => x.get("asaas")?.id);
  let pagos = 0;
  for (const x of abertas) {
    const p = await asaas(c, `/payments/${x.get("asaas").id}`).catch(() => null);
    if (!p) continue;
    if (PAGO.includes(p.status)) {
      await db.runTransaction(async (tx) => {
        const s = await tx.get(x.ref);
        if (s.get("situacao") !== "ABERTA") return;
        const a = await prepararAuditoria(db, tx, "plataforma");
        tx.update(x.ref, { situacao: "PAGA", pagoEm: p.clientPaymentDate || p.paymentDate ? Date.parse(`${p.clientPaymentDate || p.paymentDate}T12:00:00-03:00`) : agora(), forma: p.billingType === "PIX" ? "PIX (Asaas)" : "Boleto (Asaas)", baixadaPor: quem2.nome, "asaas.status": p.status, "asaas.statusNome": ST[p.status] || p.status, "asaas.valorLiquido": p.netValue ?? null });
        a.registrar({ operacao: "Pagamento de cobran\xE7a registrado (Asaas)", uid: quem2.uid, nome: quem2.nome, papel: quem2.papel, alvo: s.get("tid"), depois: { descricao: s.get("descricao"), valor: s.get("valor"), asaas: p.id } });
        a.fechar();
      });
      await liberarAposPagamento(x.get("tid"), quem2).catch(() => null);
      pagos++;
    } else if (p.status !== x.get("asaas").status) await x.ref.update({ "asaas.status": p.status, "asaas.statusNome": ST[p.status] || p.status }).catch(() => null);
  }
  return { conferidos: abertas.length, pagos };
}
async function rotinaAsaas() {
  const c = await conta2();
  if (!c || !c.ativo) return null;
  const cfg = await CFG3.get();
  if (cfg.get("gerarAuto") === true) for (const x of (await COB.where("situacao", "==", "ABERTA").limit(200).get()).docs.filter((y) => !y.get("asaas")?.id)) await gerarBoleto(x.id).catch(() => null);
  return conferirAsaas();
}
async function statusAsaasInterno() {
  const c = await conta2();
  if (!c || !c.ativo) return null;
  await asaas(c, "/finance/balance");
  return true;
}
var CFG3, COB, EMPRESAS5, T5, PAGO, ST, statusAsaas, salvarAsaas, dataAsaas, gerarBoletoAsaas, conferirPagamentosAsaas, cancelarBoletoAsaas;
var init_asaas = __esm({
  "../functions/src/asaas.ts"() {
    "use strict";
    init_contexto();
    init_comum();
    init_auditoria();
    init_valida();
    init_cifra();
    init_chaves();
    init_suporteMais();
    CFG3 = db.collection("plataforma").doc("asaas");
    COB = db.collection("cobrancas");
    EMPRESAS5 = db.collection("plataforma").doc("registro").collection("empresas");
    T5 = (tid) => db.collection("tenants").doc(tid);
    PAGO = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH", "DUNNING_RECEIVED"];
    ST = { PENDING: "Aguardando pagamento", RECEIVED: "Recebido", CONFIRMED: "Confirmado", OVERDUE: "Vencido", REFUNDED: "Estornado", RECEIVED_IN_CASH: "Recebido em dinheiro", REFUND_REQUESTED: "Estorno pedido", CHARGEBACK_REQUESTED: "Contesta\xE7\xE3o", AWAITING_RISK_ANALYSIS: "Em an\xE1lise", DELETED: "Exclu\xEDdo" };
    statusAsaas = chamada("statusAsaas", async (req) => {
      await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      const c = await conta2(), s = await CFG3.get();
      if (!c) return { configurado: false };
      let saldo = null, erroConta = null;
      if (req.data?.testar) {
        try {
          saldo = Number((await asaas(c, "/finance/balance")).balance) || 0;
        } catch (e) {
          erroConta = e.message;
        }
      }
      return { configurado: true, ambiente: c.ambiente, ativo: c.ativo, saldo, erro: erroConta, atualizadoEm: s.get("atualizadoEm") || null, atualizadoPor: s.get("atualizadoPor") || null, gerarAuto: s.get("gerarAuto") === true, multa: s.get("multa") ?? 2, juros: s.get("juros") ?? 1 };
    });
    salvarAsaas = chamada("salvarAsaas", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER"]), d = req.data || {}, chave = String(d.chave || "").trim();
      if (chave && !/^\$?aact_[A-Za-z0-9_]+/.test(chave)) throw erro("invalid-argument", "A chave do Asaas come\xE7a com $aact_ (Minha conta \u2192 Integra\xE7\xF5es \u2192 Chave de API).");
      const k = chave ? await chaveDaPlataforma() : null;
      await db.runTransaction(async (tx) => {
        await tx.get(CFG3);
        const a = await prepararAuditoria(db, tx, "plataforma");
        tx.set(CFG3, { ativo: d.ativo !== false, gerarAuto: d.gerarAuto === true, multa: Math.min(10, Math.max(0, Number(d.multa) || 0)), juros: Math.min(10, Math.max(0, Number(d.juros) || 0)), ...k ? { chave: cifrar(k, chave), ambiente: /_hmlg_/.test(chave) ? "SANDBOX" : "PRODUCAO" } : {}, atualizadoEm: agora(), atualizadoPor: p.nome }, { merge: true });
        a.registrar({ operacao: "Integra\xE7\xE3o Asaas configurada", uid: p.uid, nome: p.nome, papel: p.papel, depois: { ativo: d.ativo !== false, chaveTrocada: !!chave } });
        a.fechar();
      });
      return { ok: true };
    });
    dataAsaas = (ms2) => new Date(ms2 - 3 * 36e5).toISOString().slice(0, 10);
    gerarBoletoAsaas = chamada("gerarBoletoAsaas", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]), d = req.data || {};
      if (!d.todas) return { boleto: await gerarBoleto(String(d.id || ""), p.nome) };
      const abertas = (await COB.where("situacao", "==", "ABERTA").limit(300).get()).docs.filter((x) => !x.get("asaas")?.id);
      let ok = 0;
      const falhas = [];
      for (const x of abertas) {
        try {
          await gerarBoleto(x.id, p.nome);
          ok++;
        } catch (e) {
          falhas.push(`${x.get("empresaNome") || x.get("tid")}: ${e.message}`);
        }
      }
      return { gerados: ok, falhas };
    });
    conferirPagamentosAsaas = chamada("conferirPagamentosAsaas", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      return conferirAsaas({ uid: p.uid, nome: p.nome, papel: p.papel });
    });
    cancelarBoletoAsaas = chamada("cancelarBoletoAsaas", async (req) => {
      await exigirPlataforma(req, ["OWNER"]);
      const c = await conta2();
      if (!c) throw erro("failed-precondition", "Asaas n\xE3o configurado.");
      const ref = COB.doc(String(req.data?.id || "")), s = await ref.get(), id2 = s.get("asaas")?.id;
      if (!id2) throw erro("failed-precondition", "Esta mensalidade n\xE3o tem boleto.");
      await asaas(c, `/payments/${id2}`, "DELETE").catch(() => null);
      await ref.update({ "asaas.status": "DELETED", "asaas.statusNome": "Exclu\xEDdo", "asaas.motivo": texto(req.data?.motivo, 200) || null });
      return { ok: true };
    });
  }
});

// ../functions/src/suporteMais.ts
var suporteMais_exports = {};
__export(suporteMais_exports, {
  MODELOS_RESPOSTA: () => MODELOS_RESPOSTA,
  MOTIVOS_PADRAO: () => MOTIVOS_PADRAO,
  TEMAS: () => TEMAS,
  aplicarAtrasoNexumPay: () => aplicarAtrasoNexumPay,
  aprenderAgora: () => aprenderAgora,
  aprendizadoSuporte: () => aprendizadoSuporte,
  artigosDaBase: () => artigosDaBase,
  assinatura: () => assinatura,
  avaliarArtigoBase: () => avaliarArtigoBase,
  avisoForaDoHorario: () => avisoForaDoHorario,
  baixarCobranca: () => baixarCobranca,
  carregarModelosRespostas: () => carregarModelosRespostas,
  concluirModuloSuporte: () => concluirModuloSuporte,
  configSuporte: () => configSuporte,
  dentroDoHorario: () => dentroDoHorario,
  enviarImagemBase: () => enviarImagemBase,
  etiquetarChamado: () => etiquetarChamado,
  excluirArtigoBase: () => excluirArtigoBase,
  excluirAvisoPlataforma: () => excluirAvisoPlataforma,
  excluirRespostaPronta: () => excluirRespostaPronta,
  exportarDados: () => exportarDados,
  fecharIncidente: () => fecharIncidente,
  financeiroEmpresa: () => financeiroEmpresa,
  gerarMensalidades: () => gerarMensalidades,
  iaSuporte: () => iaSuporte,
  imagemBase: () => imagemBase,
  importarArtigosPadrao: () => importarArtigosPadrao,
  lerConfigSuporte: () => lerConfigSuporte,
  liberarAposPagamento: () => liberarAposPagamento,
  limiteEncerrarMin: () => limiteEncerrarMin,
  listarCobrancas: () => listarCobrancas,
  motorStatus: () => motorStatus,
  pingSistema: () => pingSistema,
  reservarProtocolo: () => reservarProtocolo,
  responderIncidente: () => responderIncidente,
  responderNps: () => responderNps,
  respostaIAChat: () => respostaIAChat,
  resultadoNps: () => resultadoNps,
  resumoHorario: () => resumoHorario,
  rodarMotor: () => rodarMotor,
  rodarMotorSuporte: () => rodarMotorSuporte,
  salvarArtigoBase: () => salvarArtigoBase,
  salvarAvisoPlataforma: () => salvarAvisoPlataforma,
  salvarCobranca: () => salvarCobranca,
  salvarConfigSuporte: () => salvarConfigSuporte,
  salvarRespostaPronta: () => salvarRespostaPronta,
  salvarStatusSistema: () => salvarStatusSistema,
  saudacao: () => saudacao,
  statusAprendizado: () => statusAprendizado,
  suporteMotorAgendado: () => suporteMotorAgendado,
  temasDoChamado: () => temasDoChamado,
  ultimaReal: () => ultimaReal,
  usoRespostaPronta: () => usoRespostaPronta,
  verificarStatusSistema: () => verificarStatusSistema
});
async function configSuporte() {
  if (cacheCfg && agora() - cacheCfg.em < 3e4) return cacheCfg.c;
  const s = await CFG4.get(), d = s.data() || {};
  const c = {
    ...PADRAO2,
    ...d,
    cobranca: { ...PADRAO2.cobranca, ...d.cobranca || {} },
    horario: { ...PADRAO2.horario, ...d.horario || {}, dias: Array.isArray(d.horario?.dias) && d.horario.dias.length === 7 ? d.horario.dias : DIAS_PADRAO },
    motivos: Array.isArray(d.motivos) && d.motivos.length ? d.motivos : MOTIVOS_PADRAO
  };
  cacheCfg = { em: agora(), c };
  modeloSaudacao = c.saudacaoModelo || "";
  return c;
}
function dentroDoHorario(c, ms2 = agora()) {
  if (!c.horario.ativo) return true;
  const d = br(ms2), dia = c.horario.dias[d.getUTCDay()], min = d.getUTCHours() * 60 + d.getUTCMinutes();
  return !!dia?.aberto && min >= hm(dia.abre) && min < hm(dia.fecha);
}
function resumoHorario(c) {
  const grupos = [];
  let i = 1;
  const ordem = [1, 2, 3, 4, 5, 6, 0];
  while (i <= 7) {
    const k = ordem[i - 1], d = c.horario.dias[k];
    if (!d.aberto) {
      i++;
      continue;
    }
    let j = i;
    while (j < 7 && c.horario.dias[ordem[j]].aberto && c.horario.dias[ordem[j]].abre === d.abre && c.horario.dias[ordem[j]].fecha === d.fecha) j++;
    grupos.push(`${CURTO[k]}${j > i ? " a " + CURTO[ordem[j - 1]] : ""} ${d.abre}\u2013${d.fecha}`);
    i = j + 1;
  }
  return grupos.join(", ") || "sem hor\xE1rio definido";
}
function proximaAbertura(c, ms2 = agora()) {
  const hoje2 = br(ms2), minHoje = hoje2.getUTCHours() * 60 + hoje2.getUTCMinutes();
  for (let k = 0; k < 8; k++) {
    const d = new Date(hoje2.getTime() + k * DIA6), conf = c.horario.dias[d.getUTCDay()];
    if (!conf?.aberto || k === 0 && minHoje >= hm(conf.abre)) continue;
    return `${k === 0 ? "hoje" : k === 1 ? "amanh\xE3" : NOMES_DIA[d.getUTCDay()]} \xE0s ${conf.abre}`;
  }
  return "no pr\xF3ximo dia \xFAtil";
}
async function avisoForaDoHorario() {
  const c = await configSuporte();
  if (dentroDoHorario(c)) return null;
  return `${c.horario.mensagem || "Estamos fora do hor\xE1rio de atendimento humano"} (${resumoHorario(c)}). Seu chamado ficou registrado e a equipe responde ${proximaAbertura(c)}. Enquanto isso, o assistente continua respondendo por aqui.${c.horario.plantao ? `

Urg\xEAncia (sistema parado): ${c.horario.plantao}` : ""}`;
}
async function reservarProtocolo(tx) {
  const ano = new Date(agora() - 3 * 36e5).getUTCFullYear(), k = await tx.get(CONTADORES2), n = (Number(k.get(`suporte_${ano}`)) || 0) + 1;
  return { p: `${ano}${String(n).padStart(6, "0")}`, gravar: () => tx.set(CONTADORES2, { [`suporte_${ano}`]: n }, { merge: true }) };
}
async function avisar(ref, campo, t, confere = (s) => !s.get(campo)) {
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.get("status") !== "HUMANO" || !confere(s)) return false;
    tx.update(ref, { [campo]: agora(), naoLidoUsuario: true, msgs: [...s.get("msgs") || [], avisoBot(t)].slice(-MAX_MSGS) });
    return true;
  }).catch(() => false);
}
async function motorFila(cfg) {
  const [eq, abertos] = await Promise.all([EQUIPE3.where("ativo", "==", true).get(), CH.where("status", "==", "HUMANO").limit(300).get()]);
  const treinado = (_u) => true;
  const disp = eq.docs.filter((u) => disponivel2(u) && treinado(u)), noHorario = dentroDoHorario(cfg);
  const carga = new Map(disp.map((u) => [u.id, 0]));
  for (const c of abertos.docs) {
    const uid = c.get("atendente.uid");
    if (uid && carga.has(uid)) carga.set(uid, carga.get(uid) + 1);
  }
  const escolher = (exceto) => [...carga.entries()].filter(([uid, n]) => uid !== exceto && n < cfg.maxPorAtendente).sort((a, b) => a[1] - b[1])[0]?.[0] || null;
  const lim = cfg.slaPrimeiraMin * MIN;
  let mudou = 0, naFila = 0;
  const fila = abertos.docs.sort((a, b) => (a.get("encaminhadoEm") || a.get("atualizadoEm")) - (b.get("encaminhadoEm") || b.get("atualizadoEm")));
  for (const c of fila) {
    const ms0 = c.get("msgs") || [], ult = ultimaReal(ms0);
    const limE = limiteEncerrarMin(ms0, !!c.get("abertoPeloSuporte"), cfg);
    if (cfg.encerrarSemRespostaMin > 0 && ult?.de === "atendente" && !ult.auto && agora() - Number(ult.em) > limE * MIN) {
      const fechou = await db.runTransaction(async (tx) => {
        const s = await tx.get(c.ref);
        if (!s.exists || s.get("status") !== "HUMANO") return false;
        const ms2 = s.get("msgs") || [], u2 = ultimaReal(ms2);
        if (u2?.de !== "atendente" || u2.auto || agora() - Number(u2.em) <= limE * MIN) return false;
        tx.update(c.ref, {
          status: "CONCLUIDO",
          concluidoEm: agora(),
          concluidoPor: "Encerrado automaticamente (sem resposta)",
          concluidoUid: s.get("atendente.uid") || null,
          motivoConclusao: "Encerrado por falta de resposta",
          encerradoAuto: true,
          naoLidoUsuario: true,
          atualizadoEm: agora(),
          msgs: [...ms2, { de: "bot", t: `Como n\xE3o recebemos resposta ${limE >= 120 ? `em ${Math.round(limE / 60)} horas` : `em ${limE} minuto(s)`}, este atendimento foi encerrado automaticamente. Se ainda precisar de ajuda, \xE9 s\xF3 iniciar um novo chat.

Conta pra gente como foi o atendimento?`, em: agora(), por: "Assistente DATACON" }].slice(-MAX_MSGS)
        });
        notificar(tx, s.get("tid"), s.get("uid"), "CHAMADO_RESPONDIDO", `Atendimento ${protFmt(s.get("protocolo"))} encerrado por falta de resposta. Avalie o atendimento.`, c.ref.id);
        return true;
      });
      if (fechou) {
        const uid = c.get("atendente.uid");
        if (uid && carga.has(uid)) carga.set(uid, Math.max(0, carga.get(uid) - 1));
        mudou++;
        continue;
      }
    }
    if (cfg.encerrarSemRespostaMin >= 3 && ult?.de === "atendente" && !ult.auto && agora() - Number(ult.em) > (limE - 1) * MIN && Number(c.get("avisoEncerrarEm") || 0) < Number(ult.em))
      await avisar(c.ref, "avisoEncerrarEm", `${primeiro2(c.get("nome"))}, ainda est\xE1 por a\xED? Se n\xE3o responder ${limE >= 120 ? "em breve" : "em 1 minuto"}, o atendimento ser\xE1 encerrado.`, (s) => Number(s.get("avisoEncerrarEm") || 0) < Number(ult.em));
    const at = c.get("atendente"), esperando = ultimaDoUsuario(c.get("msgs")), espera = esperando && noHorario ? agora() - esperando : 0;
    const atual = at?.uid ? eq.docs.find((u2) => u2.id === at.uid) : null;
    let destino = null, motivo = "";
    if (!at?.uid) {
      if (cfg.autoDistribuir) {
        destino = escolher();
        motivo = "distribui\xE7\xE3o autom\xE1tica";
      }
      if (!destino && cfg.avisosFila !== false) {
        naFila++;
        const pos = naFila, espFila = agora() - Number(c.get("encaminhadoEm") || c.get("atualizadoEm"));
        if (!c.get("avisoFilaEm")) await avisar(c.ref, "avisoFilaEm", pos > 1 ? `Todos os atendentes est\xE3o ocupados no momento. Voc\xEA \xE9 o ${pos}\xBA da fila e ser\xE1 atendido em seguida. Pode continuar escrevendo a sua d\xFAvida por aqui.` : "Voc\xEA \xE9 o pr\xF3ximo da fila! Um atendente responde em instantes. Pode ir adiantando a sua d\xFAvida por aqui.");
        else if (espFila > 10 * MIN && !c.get("avisoFila2Em") && noHorario) await avisar(c.ref, "avisoFila2Em", `Obrigado pela paci\xEAncia! Voc\xEA continua na fila (${pos}\xBA). N\xE3o precisa abrir outro chat: assim que um atendente ficar livre, ele responde aqui.`);
      }
    } else if (espera > lim && (!atual || !disponivel2(atual))) {
      destino = escolher(at.uid);
      motivo = `passou do prazo (${cfg.slaPrimeiraMin} min) e ${atual?.get("nome") || "o atendente"} n\xE3o est\xE1 dispon\xEDvel`;
    } else if (espera > 2 * lim) {
      destino = escolher(at.uid);
      motivo = `passou do dobro do prazo sem resposta de ${at.nome}`;
    }
    if (esperando && espera > lim && !c.get("slaEstouradoEm")) await c.ref.update({ slaEstouradoEm: agora() }).catch(() => null);
    if (at?.uid && esperando && espera > lim && Number(c.get("avisoDemoraEm") || 0) < esperando) await avisar(c.ref, "avisoDemoraEm", `Desculpe a demora, ${primeiro2(c.get("nome"))}! O seu atendente j\xE1 foi avisado e responde em instantes.`, (s) => Number(s.get("avisoDemoraEm") || 0) < esperando);
    if (!destino) continue;
    const u = eq.docs.find((x) => x.id === destino), ag = { uid: u.id, nome: String(u.get("nome") || ""), matricula: String(u.get("matricula") || "SUP") };
    const ok = await db.runTransaction(async (tx) => {
      const s = await tx.get(c.ref);
      if (!s.exists || s.get("status") !== "HUMANO") return false;
      if ((s.get("atendente.uid") || null) !== (at?.uid || null)) return false;
      const msgs = [...s.get("msgs") || []], nRef = c.ref.collection("interno").doc("notas"), n = await tx.get(nRef);
      const novo = s.get("protocolo") ? null : await reservarProtocolo(tx), prot = s.get("protocolo") || novo.p;
      novo?.gravar();
      if (at?.uid) msgs.push({ de: "atendente", t: `Para agilizar, o seu atendimento passou para ${primeiro2(ag.nome)}, do SOLUTION.`, em: agora(), por: "SOLUTION", auto: true });
      msgs.push({ de: "atendente", t: saudacao(s.get("nome"), ag, prot), em: agora() + 1, por: assinatura(ag), auto: true });
      tx.update(c.ref, { protocolo: prot, atendente: { ...ag, em: agora() }, assumidoEm: s.get("assumidoEm") || agora(), naoLidoEquipe: true, naoLidoUsuario: true, atualizadoEm: agora(), msgs: msgs.slice(-MAX_MSGS), ...at?.uid ? { redistribuidoEm: agora() } : {} });
      tx.set(nRef, { itens: [...n.get("itens") || [], { t: `Atribu\xEDdo a ${ag.nome} (${ag.matricula}) pelo sistema: ${motivo}.`, em: agora(), por: "Sistema", acao: true }].slice(-200) });
      return true;
    });
    if (ok) {
      carga.set(destino, (carga.get(destino) || 0) + 1);
      if (at?.uid && carga.has(at.uid)) carga.set(at.uid, Math.max(0, carga.get(at.uid) - 1));
      mudou++;
    }
  }
  return mudou;
}
async function motorCobranca(cfg) {
  if ((await P4.doc("nexumPay").get()).get("ligado") === true) return 0;
  await Promise.resolve().then(() => (init_asaas(), asaas_exports)).then((m) => m.rotinaAsaas()).catch(() => null);
  if (!cfg.cobranca.ligado) return 0;
  await gerarMensalidadesDoMes(cfg).catch(() => null);
  const abertas = await COB2.where("situacao", "==", "ABERTA").limit(500).get();
  const porEmpresa = /* @__PURE__ */ new Map();
  for (const c of abertas.docs) if (Number(c.get("vencimento")) < agora()) porEmpresa.set(c.get("tid"), [...porEmpresa.get(c.get("tid")) || [], c]);
  let n = 0;
  for (const [tid, cobs] of porEmpresa) {
    const dias = Math.max(...cobs.map((c) => Math.floor((agora() - Number(c.get("vencimento"))) / DIA6))), total2 = cobs.reduce((s, c) => s + (Number(c.get("valor")) || 0), 0);
    const [t, e] = await Promise.all([T6(tid).get(), EMPRESAS6.doc(tid).get()]);
    if (!t.exists) continue;
    const motivo = `Falta de pagamento: ${cobs.length} mensalidade(s) em atraso (${brl2(total2)}), h\xE1 ${dias} dia(s)`;
    const passo = dias >= cfg.cobranca.suspenderDias ? "SUSPENDER" : dias >= cfg.cobranca.bloquearVendasDias ? "BLOQUEAR" : dias >= cfg.cobranca.avisarDias ? "AVISAR" : null;
    if (!passo) continue;
    const jaAvisou = cobs.every((c) => Number(c.get("avisadoEm")) > agora() - 3 * DIA6);
    if (passo === "AVISAR" && jaAvisou) continue;
    if (passo === "BLOQUEAR" && t.get("bloqueioVendas")?.ativo) continue;
    if (passo === "SUSPENDER" && t.get("situacao") === "SUSPENSA") continue;
    await db.runTransaction(async (tx) => {
      const aP = await prepararAuditoria(db, tx, "plataforma"), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
      if (passo === "BLOQUEAR" || passo === "SUSPENDER") tx.update(T6(tid), { bloqueioVendas: { ativo: true, motivo, categoria: "FALTA_PAGAMENTO", em: agora(), por: "Cobran\xE7a autom\xE1tica", auto: true } });
      if (passo === "SUSPENDER") {
        tx.update(T6(tid), { situacao: "SUSPENSA" });
        tx.update(EMPRESAS6.doc(tid), { situacao: "SUSPENSA", situacaoMotivo: motivo, situacaoEm: agora(), situacaoAuto: true });
      }
      if (e.exists) tx.update(EMPRESAS6.doc(tid), { "assinatura.situacao": "ATRASADA" });
      for (const c of cobs) tx.update(c.ref, { avisadoEm: agora(), ultimoPasso: passo });
      const op = passo === "SUSPENDER" ? "Empresa suspensa pela cobran\xE7a autom\xE1tica" : passo === "BLOQUEAR" ? "Vendas bloqueadas pela cobran\xE7a autom\xE1tica" : "Aviso de mensalidade em atraso";
      aP.registrar({ operacao: op, uid: "sistema", nome: "Cobran\xE7a autom\xE1tica", papel: "PLATAFORMA", alvo: tid, motivo });
      aT.registrar({ operacao: op, uid: "sistema", nome: "Cobran\xE7a autom\xE1tica DATACON", papel: "PLATAFORMA", alvo: tid, motivo });
      notificar(tx, tid, "ADMIN", "SITUACAO_EMPRESA", passo === "AVISAR" ? `Mensalidade do DATACON em atraso (${brl2(total2)}). Regularize para evitar o bloqueio das vendas em ${Math.max(0, cfg.cobranca.bloquearVendasDias - dias)} dia(s).` : passo === "BLOQUEAR" ? `As vendas foram bloqueadas por falta de pagamento (${brl2(total2)} em atraso). Pague a mensalidade para liberar na hora.` : `O DATACON foi suspenso por falta de pagamento (${brl2(total2)} em atraso). Fale com o SOLUTION.`);
      aP.fechar();
      aT.fechar();
    });
    const email = e.get("responsavelEmail");
    if (email && emailLigado() && passo !== "SUSPENDER") await enviarEmail(email, passo === "AVISAR" ? "Mensalidade do DATACON em atraso" : "Vendas bloqueadas no DATACON", `Ol\xE1, ${primeiro2(e.get("responsavelNome"))}!

${passo === "AVISAR" ? "Identificamos mensalidade em atraso" : "As vendas da sua empresa foram bloqueadas por mensalidade em atraso"}: ${cobs.map((c) => `${c.get("descricao")} \u2014 ${brl2(c.get("valor"))}, vencida em ${dataBR(c.get("vencimento"))}`).join("; ")}.

Assim que o pagamento for confirmado, ${passo === "AVISAR" ? "tudo continua normalmente" : "as vendas s\xE3o liberadas na hora"}. D\xFAvidas: chat do SOLUTION, dentro do sistema.`, "cobranca").catch(() => null);
    n++;
  }
  return n;
}
async function rodarMotor(forcar = false) {
  const m = await MOTOR.get(), cfg = await configSuporte(), r = {};
  if (forcar || agora() - (Number(m.get("filaEm")) || 0) > 5e4) {
    await MOTOR.set({ filaEm: agora() }, { merge: true });
    r.fila = await motorFila(cfg).catch((e) => String(e?.message || e));
    r.incidentes = await motorIncidentes(cfg).catch((e) => String(e?.message || e));
  }
  if (forcar || agora() - (Number(m.get("statusEm")) || 0) > 12e4) {
    await MOTOR.set({ statusEm: agora() }, { merge: true });
    r.status = await motorStatus().catch((e) => String(e?.message || e));
  }
  if (forcar || agora() - (Number(m.get("cobrancaEm")) || 0) > 36e5) {
    await MOTOR.set({ cobrancaEm: agora() }, { merge: true });
    r.cobranca = await motorCobranca(cfg).catch((e) => String(e?.message || e));
  }
  return r;
}
async function artigosDaBase() {
  if (cacheBase && agora() - cacheBase.em < 5 * MIN) return cacheBase.itens;
  try {
    const s = await BASE.where("ativo", "==", true).limit(300).get();
    cacheBase = { em: agora(), itens: s.docs.map((d) => ({ id: "kb_" + d.id, titulo: String(d.get("titulo") || ""), texto: String(d.get("texto") || ""), palavras: d.get("palavras") || [], substitui: d.get("origem") || null, imagens: (d.get("passos") || []).filter((x) => x?.imagem).length })) };
  } catch {
    cacheBase = { em: agora(), itens: [] };
  }
  return cacheBase.itens;
}
async function iaLocal(s, modo) {
  const ms2 = (s.get("msgs") || []).filter((m) => !m.aviso), dele = ms2.filter((m) => m.de === "user"), ult = dele[dele.length - 1]?.t || s.get("assunto") || "";
  if (modo === "sugestao") {
    const base = await artigosDaBase(), r = respostaAutomatica(ult, base);
    if (r) return r.texto.replace(/\n\nIsso resolveu\?.*$/s, "\n\nConseguiu fazer? Se aparecer alguma mensagem, me mande aqui.");
    const rp = await RP.where("ativo", "==", true).limit(200).get().catch(() => null), k = semAcento(ult).split(/\W+/).filter((x) => x.length >= 4);
    const melhor = rp?.docs.map((d) => ({ t: String(d.get("texto") || ""), n: k.filter((w) => semAcento(`${d.get("titulo")} ${d.get("texto")} ${(d.get("etiquetas") || []).join(" ")}`).includes(w)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0];
    if (melhor) return melhor.t.replace(/\{nome\}/g, primeiro2(s.get("nome"))).replace(/\{empresa\}/g, s.get("empresaNome") || "").replace(/\{protocolo\}/g, protFmt(s.get("protocolo"))).replace(/\{codigoEmpresa\}/g, s.get("empresaCodigo") || "").replace(/\{ordem\}/g, s.get("ordemProtocolo") || "a ordem").replace(/\{\w+\}/g, "");
    return `Entendi, ${primeiro2(s.get("nome"))}. Pode me contar com mais detalhes em qual tela voc\xEA estava e qual mensagem apareceu? Se puder, mande um print pelo clipe aqui do chat.`;
  }
  const tudo = semAcento(dele.map((m) => m.t).join(" ")), irritado = /absurd|pessim|horrivel|ridicul|vergonha|cansad|!!|nao aguento|descaso|procon|reclame aqui/.test(tudo), cancelar = /cancel|desistir|sair do sistema|rescind/.test(tudo);
  return [
    `1) Pedido: ${String(dele[0]?.t || s.get("assunto") || "").slice(0, 160)}${dele.length > 1 ? ` \xB7 \xFAltima mensagem: ${String(ult).slice(0, 120)}` : ""}`,
    `2) Andamento: ${ms2.filter((m) => m.de === "atendente" && !m.auto).length} resposta(s) do suporte, ${dele.length} mensagem(ns) da pessoa${ms2.some((m) => m.arquivo) ? ", com arquivo anexado" : ""}${s.get("ordemProtocolo") ? `, ordem ${s.get("ordemProtocolo")}` : ""}${s.get("tecnicoNumero") ? `, chamado t\xE9cnico ${s.get("tecnicoNumero")}` : ""}.`,
    `3) Humor: ${irritado ? "irritada/impaciente" : "calma"}${cancelar ? " \xB7 falou em cancelar" : ""}.`,
    `4) Pr\xF3ximo passo: ${s.get("status") === "CONCLUIDO" ? "atendimento conclu\xEDdo" : ms2[ms2.length - 1]?.de === "user" ? "responder a \xFAltima mensagem da pessoa" : "aguardar o retorno da pessoa"}.`
  ].join("\n");
}
async function respostaIAChat(pergunta) {
  if ((await configSuporte()).iaNoChat === false) return null;
  const m = await modeloPlataforma().catch(() => null);
  if (!m || pergunta.trim().length < 8) return null;
  const base = (await artigosDaBase()).slice(0, 60).map((a) => `- ${a.titulo}: ${a.texto.slice(0, 400)}`).join("\n");
  const sis = `Voc\xEA \xE9 o Assistente DATACON, que tira d\xFAvidas de quem usa o sistema DATACON (lojas de celular: vendas, caixa, estoque com IMEI, clientes, nota fiscal, Minhas Metas). Responda em portugu\xEAs do Brasil, em no m\xE1ximo 6 linhas, com passo a passo numerado, USANDO S\xD3 as informa\xE7\xF5es dos artigos abaixo. Se os artigos n\xE3o respondem, se a pessoa relata erro, bloqueio, cobran\xE7a, cancelamento ou pede uma pessoa, responda exatamente NAO_SEI. Nunca pe\xE7a senha nem dados de clientes.

Artigos:
${base || "(nenhum)"}`;
  try {
    const t = (await chat(m, sis, pergunta.slice(0, 800))).trim();
    return !t || /NAO_SEI|NÃO_SEI/i.test(t) ? null : t.slice(0, 1500);
  } catch {
    return null;
  }
}
async function gerarMensalidadesDoMes(cfg, competencia = competenciaDe(agora()), forcar = false) {
  const hoje2 = new Date(agora() - 3 * 36e5);
  if (!forcar && hoje2.getUTCDate() < cfg.cobranca.diaGerar) return 0;
  const [ano, mes] = competencia.split("-").map(Number);
  const es = await EMPRESAS6.limit(1e3).get();
  let n = 0;
  for (const e of es.docs) {
    const a = e.get("assinatura") || {}, valor = Number(a.valor) || 0;
    if (!["EM_DIA", "PENDENTE", "ATRASADA"].includes(a.situacao) || valor <= 0 || e.get("situacao") === "CANCELADA") continue;
    const ref = COB2.doc(`${e.id}_${competencia}`);
    const venc = Date.UTC(ano, mes - 1, Math.min(28, Number(a.diaVencimento) || 10), 23 + 3, 59);
    const criou = await db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (s.exists) return false;
      tx.create(ref, { tid: e.id, empresaNome: e.get("nomeFantasia") || e.get("razaoSocial") || e.id, empresaCodigo: e.get("codigo") || codigoEmpresa(e.id), competencia, descricao: `Mensalidade ${String(mes).padStart(2, "0")}/${ano} \xB7 ${e.get("plano") || "DATACON"}`, valor, vencimento: venc, situacao: "ABERTA", criadoEm: agora(), criadoPor: "Sistema", automatica: true });
      return true;
    });
    if (criou) n++;
  }
  return n;
}
async function liberarAposPagamento(tid, p) {
  const resto = (await COB2.where("tid", "==", tid).get()).docs.filter((c) => c.get("situacao") === "ABERTA" && Number(c.get("vencimento")) < agora());
  let liberou = false;
  if (!resto.length) {
    liberou = await db.runTransaction(async (tx) => {
      const [t, e] = await Promise.all([tx.get(T6(tid)), tx.get(EMPRESAS6.doc(tid))]);
      const vendasAuto = !!t.get("bloqueioVendas")?.auto, suspAuto = t.get("situacao") === "SUSPENSA" && !!e.get("situacaoAuto");
      const aP = await prepararAuditoria(db, tx, "plataforma"), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
      if (vendasAuto) tx.update(T6(tid), { bloqueioVendas: null });
      if (suspAuto) {
        tx.update(T6(tid), { situacao: "ATIVA" });
        tx.update(EMPRESAS6.doc(tid), { situacao: "ATIVA", situacaoAuto: false, situacaoMotivo: "Pagamento confirmado", situacaoEm: agora() });
      }
      if (e.exists && ["ATRASADA", "PENDENTE"].includes(e.get("assinatura")?.situacao)) tx.update(EMPRESAS6.doc(tid), { "assinatura.situacao": "EM_DIA" });
      if (vendasAuto || suspAuto) {
        const op = suspAuto ? "Empresa reativada: pagamento confirmado" : "Vendas liberadas: pagamento confirmado";
        aP.registrar({ operacao: op, uid: p.uid, nome: p.nome, papel: p.papel, alvo: tid });
        aT.registrar({ operacao: op, uid: "sistema", nome: "Cobran\xE7a autom\xE1tica DATACON", papel: "PLATAFORMA", alvo: tid });
        notificar(tx, tid, "ADMIN", "SITUACAO_EMPRESA", "Pagamento confirmado. Obrigado! Tudo liberado no DATACON.");
      }
      aP.fechar();
      aT.fechar();
      return vendasAuto || suspAuto;
    });
  }
  return liberou;
}
async function testarExternos() {
  const r = {};
  const medir = async (k, fn) => {
    const t = Date.now();
    try {
      const ok = await fn();
      r[k] = { ok, ms: Date.now() - t, motivo: ok === false ? "n\xE3o respondeu como esperado" : "" };
    } catch (e) {
      r[k] = { ok: false, ms: Date.now() - t, motivo: String(e?.message || e).slice(0, 80) };
    }
  };
  await medir("email", async () => {
    const k = process.env.BREVO_API_KEY;
    if (!k) return null;
    const x = await fetch("https://api.brevo.com/v3/account", { headers: { "api-key": String(k) }, signal: AbortSignal.timeout(1e4) });
    return x.ok;
  });
  await medir("ia", async () => {
    const m = await modeloPlataforma().catch(() => null);
    if (!m) return null;
    const x = await fetch(m.url.replace(/\/chat\/completions\/?$/, "") + "/models", { headers: { Authorization: `Bearer ${m.chave}` }, signal: AbortSignal.timeout(1e4) });
    return x.ok;
  });
  await medir("cobranca", async () => {
    const a = await db.collection("plataforma").doc("asaas").get();
    if (!a.get("chave") || a.get("ativo") === false) return null;
    const { statusAsaasInterno: statusAsaasInterno2 } = await Promise.resolve().then(() => (init_asaas(), asaas_exports));
    return statusAsaasInterno2();
  });
  return r;
}
async function motorStatus() {
  const desde = agora() - 15 * MIN, t0 = agora();
  const [st, erros, emails, inc] = await Promise.all([
    STATUS2.get(),
    db.collection("plataforma").doc("tecnico").collection("erros").where("em", ">=", desde).limit(400).get(),
    db.collection("plataforma").doc("tecnico").collection("emails").where("em", ">=", agora() - 30 * MIN).limit(200).get(),
    INC.where("status", "==", "ABERTO").get()
  ]);
  const bancoMs = agora() - t0;
  const ext = agora() - (Number(st.get("externosEm")) || 0) > 15 * MIN ? await testarExternos().catch(() => null) : null;
  const externos = ext || st.get("externos") || {};
  const qtd = { servidor: erros.size, caixa: 0, fiscal: 0, metas: 0, email: 0 };
  for (const e of erros.docs) {
    const f = String(e.get("funcao") || "");
    if (/caixa|pagament|receb|sangria|suprimento|maquin|cobrancapos|tef/i.test(f)) qtd.caixa++;
    else if (/fiscal|nfce|nota/i.test(f)) qtd.fiscal++;
    else if (/meta|comiss|ranking/i.test(f)) qtd.metas++;
  }
  const falhasEmail = emails.docs.filter((x) => !x.get("ok") && !/não configurado|inválido|sem e-mail/i.test(String(x.get("erro") || ""))).length;
  const auto = {};
  for (const k of COMP) auto[k] = { status: "OK", motivo: "" };
  const marca = (k, status, motivo) => {
    if (NIVEL[status] > NIVEL[auto[k].status]) auto[k] = { status, motivo };
  };
  if (bancoMs > 3e3) marca("servidor", "INSTAVEL", `banco de dados lento (${bancoMs} ms)`);
  if (qtd.servidor >= 15) marca("servidor", "INSTAVEL", `${qtd.servidor} erros internos em 15 min`);
  for (const k of ["caixa", "fiscal", "metas"]) if (qtd[k] >= 3) marca(k, "INSTAVEL", `${qtd[k]} erros em 15 min`);
  if (falhasEmail >= 3 && falhasEmail >= emails.size / 2) marca("email", "INSTAVEL", `${falhasEmail} e-mails falharam em 30 min`);
  for (const [k, x] of Object.entries(externos)) if (x?.ok === false) marca(k, k === "email" && qtd.email === 0 ? "INSTAVEL" : "INSTAVEL", `teste autom\xE1tico falhou${x.motivo ? `: ${x.motivo}` : ""}`);
  const TEMA_COMP = { caixa: "caixa", pagamento: "caixa", impressao: "caixa", fiscal: "fiscal", metas: "metas", lentidao: "servidor", acesso: "servidor", vendas: "servidor", estoque: "servidor" };
  for (const i of inc.docs) {
    const k = TEMA_COMP[i.get("tema")];
    if (k) marca(k, "INSTAVEL", `v\xE1rios chamados sobre ${String(i.get("rotulo")).toLowerCase()}`);
  }
  const manual = { ...st.get("manual") || {} };
  for (const k of Object.keys(manual)) if (!manual[k]?.status || Number(manual[k].ate) < agora()) delete manual[k];
  const comp = {}, origem = {};
  for (const k of COMP) {
    comp[k] = manual[k]?.status || auto[k].status;
    origem[k] = manual[k] ? "manual" : "auto";
  }
  const ant = st.get("componentes") || {}, hist = [...st.get("historico") || []];
  for (const k of COMP) if ((ant[k] || "OK") !== comp[k] && origem[k] === "auto")
    hist.unshift({ em: agora(), por: "Verifica\xE7\xE3o autom\xE1tica", mensagem: comp[k] === "OK" ? `${NOME_COMP[k]}: normalizado.` : `${NOME_COMP[k]}: instabilidade detectada (${auto[k].motivo}).`, componentes: { [k]: comp[k] } });
  const problemas = COMP.filter((k) => comp[k] !== "OK" && origem[k] === "auto");
  const mensagemAuto = problemas.length ? `Identificamos instabilidade em ${problemas.map((k) => NOME_COMP[k].toLowerCase()).join(", ")}. A nossa equipe j\xE1 est\xE1 verificando.` : "";
  await STATUS2.set({ componentes: comp, origem, auto, manual, mensagemAuto, verificadoEm: agora(), bancoMs, historico: hist.slice(0, 30), externos, ...ext ? { externosEm: agora() } : {} }, { merge: true });
  return { comp, problemas: problemas.length };
}
async function financeiroEmpresa(tid) {
  const s = await COB2.where("tid", "==", tid).get();
  const abertas = s.docs.filter((d) => d.get("situacao") === "ABERTA").map((d) => ({ id: d.id, descricao: d.get("descricao"), valor: Number(d.get("valor")) || 0, vencimento: d.get("vencimento"), diasAtraso: d.get("vencimento") < agora() ? Math.floor((agora() - d.get("vencimento")) / DIA6) : 0 })).sort((a, b) => a.vencimento - b.vencimento);
  const ultPaga = s.docs.filter((d) => d.get("situacao") === "PAGA").sort((a, b) => b.get("pagoEm") - a.get("pagoEm"))[0];
  return { abertas, emAtraso: abertas.filter((a) => a.diasAtraso > 0).reduce((t, a) => t + a.valor, 0), maiorAtraso: Math.max(0, ...abertas.map((a) => a.diasAtraso)), ultimoPagamento: ultPaga ? { em: ultPaga.get("pagoEm"), valor: ultPaga.get("valor"), descricao: ultPaga.get("descricao") } : null };
}
async function motorIncidentes(cfg) {
  const desde = agora() - cfg.incidenteJanelaMin * MIN;
  const [rec, abertos] = await Promise.all([CH.where("criadoEm", ">=", desde).limit(300).get(), INC.where("status", "==", "ABERTO").get()]);
  const porTema = /* @__PURE__ */ new Map();
  for (const c of rec.docs) {
    if (c.get("status") === "BOT" && !(c.get("msgs") || []).some((m) => m.de === "user")) continue;
    for (const t of temasDoChamado(c.data())) porTema.set(t, [...porTema.get(t) || [], c]);
  }
  let n = 0;
  for (const [tema, cs] of porTema) {
    if (cs.length < cfg.incidenteLimiar) continue;
    const ex = abertos.docs.find((i) => i.get("tema") === tema);
    const ids = cs.map((c) => c.id), empresas = [...new Set(cs.map((c) => c.get("empresaNome")))];
    if (ex) {
      const novos = ids.filter((x) => !(ex.get("chamados") || []).includes(x));
      if (novos.length) await ex.ref.update({ chamados: [...ex.get("chamados"), ...novos].slice(-300), qtd: (ex.get("chamados") || []).length + novos.length, empresas: [.../* @__PURE__ */ new Set([...ex.get("empresas") || [], ...empresas])].slice(0, 100), atualizadoEm: agora() });
      continue;
    }
    await INC.add({ tema, rotulo: TEMAS[tema].rotulo, chamados: ids, qtd: ids.length, empresas: empresas.slice(0, 100), status: "ABERTO", criadoEm: agora(), atualizadoEm: agora(), janelaMin: cfg.incidenteJanelaMin });
    n++;
  }
  for (const inc of abertos.docs) {
    const msg = inc.get("mensagem");
    if (!msg) continue;
    const avisados = inc.get("avisados") || [], desde2 = Number(inc.get("respondidoEm")) || agora();
    const novos = (await CH.where("criadoEm", ">=", desde2 - 5 * MIN).limit(200).get()).docs.filter((c) => !avisados.includes(c.id) && c.get("status") !== "CONCLUIDO" && temasDoChamado(c.data()).includes(inc.get("tema")) && (c.get("msgs") || []).some((m) => m.de === "user"));
    for (const c of novos) await c.ref.update({ msgs: [...c.get("msgs") || [], { de: "bot", t: `Aviso do SOLUTION: ${msg}`, em: agora(), por: "SOLUTION" }].slice(-MAX_MSGS), naoLidoUsuario: true, incidenteId: inc.id, atualizadoEm: agora() }).catch(() => null);
    if (novos.length) await inc.ref.update({ avisados: [...avisados, ...novos.map((c) => c.id)].slice(-500), chamados: [.../* @__PURE__ */ new Set([...inc.get("chamados") || [], ...novos.map((c) => c.id)])].slice(-300) });
  }
  return n;
}
async function aplicarAtrasoNexumPay(tid, dias, total2, qtd) {
  const cfg = await configSuporte();
  const [t, e] = await Promise.all([T6(tid).get(), EMPRESAS6.doc(tid).get()]);
  if (!t.exists) throw erro("not-found", "Empresa n\xE3o encontrada.");
  const motivo = `Falta de pagamento: ${qtd} mensalidade(s) em atraso no Nexum Pay (${brl2(total2)}), h\xE1 ${dias} dia(s)`;
  const passo = dias >= cfg.cobranca.suspenderDias ? "SUSPENDER" : dias >= cfg.cobranca.bloquearVendasDias ? "BLOQUEAR" : dias >= cfg.cobranca.avisarDias ? "AVISAR" : null;
  if (!passo) return null;
  if (passo === "AVISAR" && Number(e.get("nexumPayAvisoEm")) > agora() - 3 * DIA6) return "AVISAR";
  if (passo === "BLOQUEAR" && t.get("bloqueioVendas")?.ativo) return passo;
  if (passo === "SUSPENDER" && t.get("situacao") === "SUSPENSA") return passo;
  await db.runTransaction(async (tx) => {
    const aP = await prepararAuditoria(db, tx, "plataforma"), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    if (passo === "BLOQUEAR" || passo === "SUSPENDER") tx.update(T6(tid), { bloqueioVendas: { ativo: true, motivo, categoria: "FALTA_PAGAMENTO", em: agora(), por: "Cobran\xE7a autom\xE1tica (Nexum Pay)", auto: true } });
    if (passo === "SUSPENDER") {
      tx.update(T6(tid), { situacao: "SUSPENSA" });
      tx.update(EMPRESAS6.doc(tid), { situacao: "SUSPENSA", situacaoMotivo: motivo, situacaoEm: agora(), situacaoAuto: true });
    }
    if (e.exists) tx.update(EMPRESAS6.doc(tid), { "assinatura.situacao": "ATRASADA", nexumPayAvisoEm: agora() });
    const op = passo === "SUSPENDER" ? "Empresa suspensa pela cobran\xE7a autom\xE1tica" : passo === "BLOQUEAR" ? "Vendas bloqueadas pela cobran\xE7a autom\xE1tica" : "Aviso de mensalidade em atraso";
    aP.registrar({ operacao: op, uid: "sistema", nome: "Nexum Pay", papel: "PLATAFORMA", alvo: tid, motivo });
    aT.registrar({ operacao: op, uid: "sistema", nome: "Cobran\xE7a autom\xE1tica DATACON", papel: "PLATAFORMA", alvo: tid, motivo });
    notificar(tx, tid, "ADMIN", "SITUACAO_EMPRESA", passo === "AVISAR" ? `Mensalidade do DATACON em atraso (${brl2(total2)}). Pague pelo app Nexum Pay para evitar o bloqueio das vendas.` : passo === "BLOQUEAR" ? `As vendas foram bloqueadas por falta de pagamento (${brl2(total2)} em atraso). Pague pelo app Nexum Pay para liberar na hora.` : `O DATACON foi suspenso por falta de pagamento (${brl2(total2)} em atraso). Pague pelo app Nexum Pay ou fale com o SOLUTION.`);
    aP.fechar();
    aT.fechar();
  });
  return passo;
}
async function aprenderComAtendimentos(quem2 = "IA SOLUTION") {
  const res = { analisados: 0, artigos: 0, respostas: 0, macros: 0, modelosPadrao: 0, artigosPadrao: 0, semIA: false };
  const ja = new Set((await BASE.select("origem").get()).docs.map((x) => x.get("origem")).filter(Boolean));
  const novosArt = ARTIGOS.filter((a) => !ja.has(a.id));
  if (novosArt.length) {
    const b = db.batch();
    novosArt.forEach((a) => {
      const passos = a.texto.split("\n").map((l) => l.replace(/^\s*\d+[.)]\s*/, "").trim()).filter(Boolean).map((t) => ({ texto: t, imagem: null }));
      b.set(BASE.doc(), { titulo: a.titulo, resumo: "", passos, texto: a.texto, categoria: "FUNCIONALIDADE", ativo: true, publico: true, palavras: a.palavras.slice(0, 25), origem: a.id, criadoEm: agora(), criadoPor: quem2, atualizadoEm: agora(), atualizadoPor: quem2, usos: 0, util: 0, naoUtil: 0 });
    });
    await b.commit();
    res.artigosPadrao = novosArt.length;
  }
  const rps = (await RP.get()).docs, temRp = new Set(rps.flatMap((x) => [String(x.get("atalho") || ""), normA(x.get("titulo"))]));
  const motivos = (await configSuporte()).motivos;
  const faltamRp = MODELOS_RESPOSTA.filter((m2) => !temRp.has(m2.atalho) && !temRp.has(normA(m2.titulo)));
  if (faltamRp.length) {
    const b = db.batch();
    faltamRp.forEach((m2, i) => b.set(RP.doc(), { etiquetas: [], concluir: false, motivo: "", ...m2, ...m2.concluir && !motivos.includes(m2.motivo || "") ? { motivo: motivos[0] } : {}, ativo: true, ordem: 100 + i, usos: 0, criadoEm: agora(), criadoPor: quem2 }));
    await b.commit();
    res.modelosPadrao = faltamRp.length;
    faltamRp.forEach((m2) => {
      temRp.add(m2.atalho);
      temRp.add(normA(m2.titulo));
    });
  }
  const est = await APRENDIZADO.get(), desde = Number(est.get("ultimoConcluidoEm")) || agora() - 14 * DIA6;
  const chs = (await CH.where("status", "==", "CONCLUIDO").where("concluidoEm", ">", desde).orderBy("concluidoEm").limit(25).get()).docs;
  const m = await modeloPlataforma().catch(() => null);
  let ultimo = desde;
  if (!m) res.semIA = true;
  else {
    const titulosBase = new Set((await BASE.select("titulo").get()).docs.map((x) => normA(x.get("titulo"))));
    const limpa = (t) => String(t || "").replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, "[CPF]").replace(/\(?\d{2}\)?\s?9?\d{4}-?\d{4}/g, "[telefone]").replace(/\b\d{15}\b/g, "[IMEI]").slice(0, 900);
    const sis = 'Voc\xEA analisa um atendimento conclu\xEDdo do suporte do sistema DATACON (lojas de celular: vendas, caixa, estoque com IMEI, clientes, nota fiscal, metas) e transforma o que o atendente ensinou em conhecimento reutiliz\xE1vel. Responda S\xD3 um JSON: {"util":true|false,"artigo":{"titulo":"","passos":["",""],"palavras":["",""]},"resposta":{"titulo":"","atalho":"","texto":""},"macro":true|false}. Regras: portugu\xEAs do Brasil; "util" false se a conversa n\xE3o ensinou nada geral (sem resposta, assunto pessoal, fora do sistema); NUNCA inclua nomes de pessoas, empresas, CPF, telefone, IMEI ou valores; na resposta use {nome} para o nome da pessoa; atalho s\xF3 letras min\xFAsculas sem espa\xE7o (at\xE9 15); passos curtos e numerados na ordem; "macro" true s\xF3 se a resposta resolve e o atendimento pode ser conclu\xEDdo com ela.';
    for (const c of chs) {
      ultimo = Math.max(ultimo, Number(c.get("concluidoEm")) || 0);
      const msgs = (c.get("msgs") || []).filter((x) => !x.aviso && x.de !== "interno");
      if (!msgs.some((x) => x.de === "atendente" && !x.auto) || !msgs.some((x) => x.de === "user")) continue;
      if (c.get("avaliacao")?.nota && c.get("avaliacao").nota <= 2) continue;
      res.analisados++;
      const conversa = msgs.slice(-30).map((x) => `${x.de === "user" ? "USU\xC1RIO" : x.de === "bot" ? "ASSISTENTE" : "ATENDENTE"}: ${limpa(x.t)}`).join("\n");
      let j = null;
      try {
        j = JSON.parse(String(await chat(m, sis, `Assunto: ${c.get("assunto")}
Motivo da conclus\xE3o: ${c.get("motivoConclusao") || ""}

${conversa}`, true)).replace(/^```json|```$/g, "").trim());
      } catch {
        continue;
      }
      if (!j?.util) continue;
      const a = j.artigo, r = j.resposta;
      if (a?.titulo && Array.isArray(a.passos) && a.passos.length && !titulosBase.has(normA(a.titulo))) {
        const passos = a.passos.slice(0, 12).map((t) => ({ texto: String(t || "").replace(/^\s*\d+[.)]\s*/, "").slice(0, 600), imagem: null })).filter((x) => x.texto);
        await BASE.add({
          titulo: texto(a.titulo, 120),
          resumo: "",
          passos,
          texto: passos.map((x, i) => `${i + 1}. ${x.texto}`).join("\n"),
          categoria: "FUNCIONALIDADE",
          ativo: true,
          publico: true,
          palavras: (Array.isArray(a.palavras) ? a.palavras : []).map((x) => texto(x, 40).toLowerCase()).filter((x) => x.length >= 3).slice(0, 25),
          origem: `ia:${c.id}`,
          ia: true,
          criadoEm: agora(),
          criadoPor: quem2,
          atualizadoEm: agora(),
          atualizadoPor: quem2,
          usos: 0,
          util: 0,
          naoUtil: 0
        });
        titulosBase.add(normA(a.titulo));
        res.artigos++;
      }
      const atalho = String(r?.atalho || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 15);
      if (r?.titulo && r?.texto && atalho && !temRp.has(atalho) && !temRp.has(normA(r.titulo))) {
        const macro = j.macro === true && motivos.includes(c.get("motivoConclusao"));
        await RP.add({ titulo: texto(r.titulo, 60), atalho, texto: String(r.texto).slice(0, 1500), etiquetas: (c.get("etiquetas") || []).slice(0, 5), concluir: macro, motivo: macro ? c.get("motivoConclusao") : "", ativo: true, ia: true, origem: `ia:${c.id}`, usos: 0, criadoEm: agora(), criadoPor: quem2, atualizadoEm: agora(), atualizadoPor: quem2 });
        temRp.add(atalho);
        temRp.add(normA(r.titulo));
        res.respostas++;
        if (macro) res.macros++;
      }
    }
  }
  const total2 = { artigos: (Number(est.get("total.artigos")) || 0) + res.artigos + res.artigosPadrao, respostas: (Number(est.get("total.respostas")) || 0) + res.respostas + res.modelosPadrao, macros: (Number(est.get("total.macros")) || 0) + res.macros };
  await APRENDIZADO.set({ ultimoConcluidoEm: res.semIA ? desde : ultimo, ultimaExecucao: agora(), ultimoResultado: res, total: total2 }, { merge: true });
  cacheBase = null;
  return res;
}
var CH, P4, EQUIPE3, EMPRESAS6, CFG4, MOTOR, BASE, COB2, AVISOS, STATUS2, NPS, T6, MAX_MSGS, DIA6, MIN, protFmt, primeiro2, brl2, dataBR, MOTIVOS_PADRAO, DIAS_PADRAO, PADRAO2, cacheCfg, NOMES_DIA, CURTO, hm, br, lerConfigSuporte, salvarConfigSuporte, CONTADORES2, modeloSaudacao, saudacao, saudacaoPadrao, assinatura, disponivel2, ultimaDoUsuario, limiteEncerrarMin, ultimaReal, avisoBot, suporteMotorAgendado, rodarMotorSuporte, etiquetarChamado, cacheBase, CAT_BASE, salvarArtigoBase, excluirArtigoBase, enviarImagemBase, imagemBase, avaliarArtigoBase, importarArtigosPadrao, semAcento, iaSuporte, competenciaDe, gerarMensalidades, salvarCobranca, baixarCobranca, listarCobrancas, TIPOS_AVISO, PORTAIS, salvarAvisoPlataforma, excluirAvisoPlataforma, COMP, NOME_COMP, NIVEL, salvarStatusSistema, verificarStatusSistema, pingSistema, mesAtual2, responderNps, resultadoNps, TIPOS_EXPORT, exportarDados, INC, TEMAS, normT, temasDoChamado, responderIncidente, fecharIncidente, RP, MODELOS_RESPOSTA, salvarRespostaPronta, excluirRespostaPronta, carregarModelosRespostas, usoRespostaPronta, concluirModuloSuporte, APRENDIZADO, normA, aprendizadoSuporte, aprenderAgora, statusAprendizado;
var init_suporteMais = __esm({
  "../functions/src/suporteMais.ts"() {
    "use strict";
    init_functions();
    init_contexto();
    init_comum();
    init_auditoria();
    init_valida();
    init_ajuda();
    init_storage();
    init_contexto();
    init_treinoSuporte();
    init_ia();
    init_email();
    init_chaves();
    init_cifra();
    CH = db.collection("suporteChamados");
    P4 = db.collection("plataforma");
    EQUIPE3 = P4.doc("equipe").collection("usuarios");
    EMPRESAS6 = P4.doc("registro").collection("empresas");
    CFG4 = P4.doc("suporteConfig");
    MOTOR = P4.doc("suporteMotor");
    BASE = db.collection("baseConhecimento");
    COB2 = db.collection("cobrancas");
    AVISOS = db.collection("avisosPlataforma");
    STATUS2 = db.collection("statusSistema").doc("atual");
    NPS = db.collection("nps");
    T6 = (tid) => db.collection("tenants").doc(tid);
    MAX_MSGS = 300;
    DIA6 = 864e5;
    MIN = 6e4;
    protFmt = (p) => /^\d{10}$/.test(p || "") ? `${p.slice(0, 4)}.${p.slice(4)}` : p || "(sem protocolo)";
    primeiro2 = (n) => String(n || "").trim().split(/\s+/)[0] || "";
    brl2 = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    dataBR = (ms2) => new Date(ms2 - 3 * 36e5).toISOString().slice(0, 10).split("-").reverse().join("/");
    MOTIVOS_PADRAO = ["D\xFAvida de uso do sistema", "Acesso e senha", "Caixa e recebimento", "Venda e or\xE7amento", "Estoque e IMEI", "Impressora e etiquetas", "Nota fiscal", "Cancelamento", "Erro do sistema", "Financeiro e mensalidade", "Outro"];
    DIAS_PADRAO = [{ aberto: false, abre: "08:00", fecha: "12:00" }, ...Array.from({ length: 5 }, () => ({ aberto: true, abre: "08:00", fecha: "18:00" })), { aberto: true, abre: "08:00", fecha: "12:00" }];
    PADRAO2 = {
      slaPrimeiraMin: 15,
      slaResolverHoras: 4,
      autoDistribuir: true,
      maxPorAtendente: 6,
      motivos: MOTIVOS_PADRAO,
      encerrarSemRespostaMin: 3,
      exigirTreinamento: false,
      incidenteLimiar: 5,
      incidenteJanelaMin: 15,
      horario: { ativo: false, dias: DIAS_PADRAO, plantao: "", mensagem: "" },
      cobranca: { ligado: false, avisarDias: 1, bloquearVendasDias: 10, suspenderDias: 30, diaGerar: 1 },
      prazoRetornoHoras: 72,
      prazoTecnicoHoras: 72,
      iaNoChat: true,
      avisosFila: true,
      formularioAuto: false,
      saudacaoModelo: "",
      mensagemFinal: "",
      pesquisaSatisfacao: true,
      pedirOrdem: true,
      contatoWhatsapp: "",
      contatoEmail: "",
      mensagemBloqueio: "",
      maxChamadosHora: 10,
      avisarSlaEstourado: true,
      reabrirAteHoras: 0
    };
    cacheCfg = null;
    NOMES_DIA = ["domingo", "segunda-feira", "ter\xE7a-feira", "quarta-feira", "quinta-feira", "sexta-feira", "s\xE1bado"];
    CURTO = ["dom", "seg", "ter", "qua", "qui", "sex", "s\xE1b"];
    hm = (x) => {
      const [h, m] = String(x || "0:0").split(":").map(Number);
      return (h || 0) * 60 + (m || 0);
    };
    br = (ms2) => new Date(ms2 - 3 * 36e5);
    lerConfigSuporte = chamada("lerConfigSuporte", async (req) => {
      await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      return configSuporte();
    });
    salvarConfigSuporte = chamada("salvarConfigSuporte", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER"]), d = req.data || {}, n = (v, min, max, pad) => Math.min(max, Math.max(min, Math.round(Number(v)) || pad));
      const c = d.cobranca || {};
      const cfg = {
        ...PADRAO2,
        slaPrimeiraMin: n(d.slaPrimeiraMin, 2, 240, 15),
        slaResolverHoras: n(d.slaResolverHoras, 1, 240, 4),
        autoDistribuir: d.autoDistribuir !== false,
        maxPorAtendente: n(d.maxPorAtendente, 1, 50, 6),
        motivos: (Array.isArray(d.motivos) ? d.motivos : MOTIVOS_PADRAO).map((x) => texto(x, 60)).filter(Boolean).slice(0, 30),
        cobranca: { ligado: c.ligado === true, avisarDias: n(c.avisarDias, 0, 60, 1), bloquearVendasDias: n(c.bloquearVendasDias, 1, 120, 10), suspenderDias: n(c.suspenderDias, 1, 180, 30), diaGerar: n(c.diaGerar, 1, 28, 1) },
        encerrarSemRespostaMin: Math.min(120, Math.max(0, Math.round(Number(d.encerrarSemRespostaMin)) || 0)),
        exigirTreinamento: d.exigirTreinamento === true,
        incidenteLimiar: n(d.incidenteLimiar, 2, 100, 5),
        incidenteJanelaMin: n(d.incidenteJanelaMin, 5, 240, 15),
        horario: {
          ativo: d.horario?.ativo === true,
          plantao: texto(d.horario?.plantao, 200),
          mensagem: texto(d.horario?.mensagem, 200),
          dias: Array.from({ length: 7 }, (_, i) => {
            const x = d.horario?.dias?.[i] || DIAS_PADRAO[i], ok = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v));
            return { aberto: x.aberto === true, abre: ok(x.abre) ? x.abre : "08:00", fecha: ok(x.fecha) ? x.fecha : "18:00" };
          })
        }
      };
      if (d.encerrarSemRespostaMin === void 0 || d.encerrarSemRespostaMin === "") cfg.encerrarSemRespostaMin = 3;
      Object.assign(cfg, {
        prazoRetornoHoras: n(d.prazoRetornoHoras, 1, 240, 72),
        prazoTecnicoHoras: n(d.prazoTecnicoHoras, 1, 240, 72),
        iaNoChat: d.iaNoChat !== false,
        avisosFila: d.avisosFila !== false,
        formularioAuto: d.formularioAuto === true,
        saudacaoModelo: String(d.saudacaoModelo || "").slice(0, 400).trim(),
        mensagemFinal: String(d.mensagemFinal || "").slice(0, 400).trim(),
        pesquisaSatisfacao: d.pesquisaSatisfacao !== false,
        pedirOrdem: d.pedirOrdem !== false,
        contatoWhatsapp: soDigitos(d.contatoWhatsapp).slice(0, 13),
        contatoEmail: emailValido(String(d.contatoEmail || "").trim()) ? String(d.contatoEmail).trim().toLowerCase() : "",
        mensagemBloqueio: texto(d.mensagemBloqueio, 300),
        maxChamadosHora: n(d.maxChamadosHora, 1, 50, 10),
        avisarSlaEstourado: d.avisarSlaEstourado !== false,
        reabrirAteHoras: 0
      });
      if (cfg.cobranca.suspenderDias <= cfg.cobranca.bloquearVendasDias) throw erro("invalid-argument", "A suspens\xE3o precisa vir depois do bloqueio de vendas.");
      await db.runTransaction(async (tx) => {
        const ant = await tx.get(CFG4), a = await prepararAuditoria(db, tx, "plataforma");
        tx.set(CFG4, { ...cfg, atualizadoEm: agora(), atualizadoPor: p.nome });
        tx.set(db.collection("statusSistema").doc("horario"), { ativo: cfg.horario.ativo, resumo: resumoHorario(cfg), plantao: cfg.horario.plantao, encerrarSemRespostaMin: cfg.encerrarSemRespostaMin, pedirOrdem: cfg.pedirOrdem, pesquisaSatisfacao: cfg.pesquisaSatisfacao, prazoRetornoHoras: cfg.prazoRetornoHoras, atualizadoEm: agora() });
        a.registrar({ operacao: "Configura\xE7\xE3o do suporte e da cobran\xE7a alterada", uid: p.uid, nome: p.nome, papel: p.papel, antes: ant.data() || null, depois: cfg });
        a.fechar();
      });
      cacheCfg = null;
      return { ok: true };
    });
    CONTADORES2 = db.collection("plataforma").doc("contadores");
    modeloSaudacao = "";
    saudacao = (nomeUsuario, a, protocolo) => modeloSaudacao ? modeloSaudacao.replace(/\{nome\}/g, primeiro2(nomeUsuario)).replace(/\{atendente\}/g, primeiro2(a.nome) || a.nome).replace(/\{protocolo\}/g, protFmt(protocolo)) : saudacaoPadrao(nomeUsuario, a, protocolo);
    saudacaoPadrao = (nomeUsuario, a, protocolo) => `Ol\xE1, ${primeiro2(nomeUsuario)}! Meu nome \xE9 ${primeiro2(a.nome) || a.nome}, do SOLUTION. J\xE1 estou com o seu atendimento e o n\xFAmero do seu protocolo \xE9 ${protFmt(protocolo)}. Anote para acompanhar. Como posso ajudar?`;
    assinatura = (a) => `${a.nome} \xB7 SOLUTION`;
    disponivel2 = (u) => u.get("ativo") === true && u.get("presenca") === "disponivel" && agora() - (Number(u.get("presencaEm")) || 0) < 3 * MIN;
    ultimaDoUsuario = (msgs) => {
      const u = [...msgs || []].reverse().find((m) => m.de === "user" || m.de === "atendente");
      return u?.de === "user" ? Number(u.em) || 0 : 0;
    };
    limiteEncerrarMin = (ms2, abertoPeloSuporte, cfg) => abertoPeloSuporte && !(ms2 || []).some((m) => m?.de === "user") ? 48 * 60 : cfg.encerrarSemRespostaMin;
    ultimaReal = (ms2) => [...ms2 || []].reverse().find((m) => !m?.aviso);
    avisoBot = (t) => ({ de: "bot", t, em: agora(), por: "Assistente DATACON", aviso: true });
    suporteMotorAgendado = onSchedule({ schedule: "every 5 minutes", region: REGIAO, timeZone: "America/Sao_Paulo" }, async () => {
      await rodarMotor();
    });
    rodarMotorSuporte = chamada("rodarMotorSuporte", async (req) => {
      await exigirPlataforma(req, ["OWNER"]);
      return rodarMotor(true);
    });
    etiquetarChamado = chamada("etiquetarChamado", async (req) => {
      await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      const etiquetas = (Array.isArray(req.data?.etiquetas) ? req.data.etiquetas : []).map((x) => texto(x, 30)).filter(Boolean).slice(0, 8);
      await CH.doc(String(req.data?.id || "")).update({ etiquetas });
      return { ok: true };
    });
    cacheBase = null;
    CAT_BASE = ["LOGIN", "CADASTRO", "FUNCIONALIDADE", "PROBLEMA", "CANCELAMENTO", "OUTRO", "VENDAS", "CAIXA", "ESTOQUE", "FINANCEIRO", "FISCAL", "IMPRESSORA", "METAS"];
    salvarArtigoBase = chamada("salvarArtigoBase", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]), d = req.data || {};
      const passos = (Array.isArray(d.passos) ? d.passos : []).slice(0, 15).map((x) => ({
        texto: String(x?.texto || "").slice(0, 800).trim(),
        imagem: x?.imagem?.id && /^[a-z0-9]+$/.test(String(x.imagem.id)) ? { id: String(x.imagem.id), nome: texto(x.imagem.nome, 120), tipo: String(x.imagem.tipo || "image/jpeg"), tamanho: Number(x.imagem.tamanho) || 0 } : null
      })).filter((x) => x.texto || x.imagem);
      const resumo2 = String(d.resumo || "").slice(0, 600).trim();
      const textoArt = passos.length ? `${resumo2 ? `${resumo2}
` : ""}${passos.filter((x) => x.texto).map((x, i) => `${i + 1}. ${x.texto}`).join("\n")}` : String(d.texto || "").slice(0, 6e3).trim();
      const art = {
        titulo: texto(d.titulo, 120),
        resumo: resumo2,
        passos,
        texto: textoArt,
        categoria: CAT_BASE.includes(d.categoria) ? d.categoria : "FUNCIONALIDADE",
        ativo: d.ativo !== false,
        publico: d.publico !== false,
        palavras: (Array.isArray(d.palavras) ? d.palavras : String(d.palavras || "").split(",")).map((x) => texto(x, 40).toLowerCase()).filter((x) => x.length >= 3).slice(0, 25),
        atualizadoEm: agora(),
        atualizadoPor: p.nome
      };
      if (art.titulo.length < 4 || art.texto.length < 10) throw erro("invalid-argument", "Escreva o t\xEDtulo e pelo menos um passo do artigo.");
      if (!art.palavras.length) throw erro("invalid-argument", "Informe palavras-chave (separadas por v\xEDrgula) para o assistente achar o artigo.");
      const ref = d.id ? BASE.doc(String(d.id)) : BASE.doc();
      await ref.set(d.id ? art : { ...art, criadoEm: agora(), criadoPor: p.nome, usos: 0, util: 0, naoUtil: 0, ...d.origem ? { origem: texto(d.origem, 40) } : {} }, { merge: true });
      cacheBase = null;
      return { id: ref.id };
    });
    excluirArtigoBase = chamada("excluirArtigoBase", async (req) => {
      await exigirPlataforma(req, ["OWNER"]);
      await BASE.doc(String(req.data?.id || "")).delete();
      cacheBase = null;
      return { ok: true };
    });
    enviarImagemBase = chamada("enviarImagemBase", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      const { salvarAnexo: salvarAnexo2 } = await Promise.resolve().then(() => (init_centralSuporte(), centralSuporte_exports));
      const a = await salvarAnexo2("base", req.data?.anexo, p.uid);
      if (!a.tipo.startsWith("image/")) {
        await getStorage().bucket().file(`base/${a.id}`).delete().catch(() => null);
        throw erro("invalid-argument", "Envie uma imagem (JPG, PNG, WEBP ou GIF).");
      }
      return a;
    });
    imagemBase = chamada("imagemBase", async (req) => {
      exigirLogin(req);
      const id2 = String(req.data?.id || "");
      if (!/^[a-z0-9]{6,40}$/.test(id2)) throw erro("invalid-argument", "Imagem inv\xE1lida.");
      const f = getStorage().bucket().file(`base/${id2}`), [b] = await f.download().catch(() => {
        throw erro("not-found", "Imagem n\xE3o encontrada.");
      });
      return { id: id2, base64: b.toString("base64"), tipo: "image/jpeg" };
    });
    avaliarArtigoBase = chamada("avaliarArtigoBase", async (req) => {
      exigirLogin(req);
      const ref = BASE.doc(String(req.data?.id || "")), util = req.data?.util === true;
      await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (s.exists) tx.update(ref, util ? { util: (Number(s.get("util")) || 0) + 1 } : { naoUtil: (Number(s.get("naoUtil")) || 0) + 1 });
      });
      return { ok: true };
    });
    importarArtigosPadrao = chamada("importarArtigosPadrao", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      const ja = new Set((await BASE.select("origem").get()).docs.map((x) => x.get("origem")).filter(Boolean));
      const cat = { login: "LOGIN", senha: "LOGIN", doisfatores: "LOGIN", "cadastro-empresa": "CADASTRO", usuarios: "CADASTRO", venda: "VENDAS", pagamento: "CAIXA", caixa: "CAIXA", estoque: "ESTOQUE", acessorios: "ESTOQUE", transferencia: "ESTOQUE", inventario: "ESTOQUE", etiquetas: "IMPRESSORA", devolucao: "VENDAS", cancelamento: "CANCELAMENTO", garantia: "VENDAS", financeiro: "FINANCEIRO", conciliacao: "FINANCEIRO", nota: "FISCAL", compras: "ESTOQUE", metas: "METAS", relatorios: "FUNCIONALIDADE", documentos: "FUNCIONALIDADE", lento: "PROBLEMA" };
      const novos = ARTIGOS.filter((a) => !ja.has(a.id)), b = db.batch();
      for (const a of novos) {
        const passos = a.texto.split("\n").map((l) => l.replace(/^\s*\d+[.)]\s*/, "").trim()).filter(Boolean).map((t) => ({ texto: t, imagem: null }));
        b.set(BASE.doc(), { titulo: a.titulo, resumo: "", passos, texto: a.texto, categoria: cat[a.id] || "FUNCIONALIDADE", ativo: true, publico: true, palavras: a.palavras.slice(0, 25), origem: a.id, criadoEm: agora(), criadoPor: p.nome, atualizadoEm: agora(), atualizadoPor: p.nome, usos: 0, util: 0, naoUtil: 0 });
      }
      if (novos.length) await b.commit();
      cacheBase = null;
      return { criados: novos.length };
    });
    semAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    iaSuporte = chamada("iaSuporte", async (req) => {
      await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      const s = await CH.doc(String(req.data?.id || "")).get();
      if (!s.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
      const modo = req.data?.modo === "sugestao" ? "sugestao" : "resumo";
      const m = await modeloPlataforma().catch(() => null);
      if (!m) return { texto: await iaLocal(s, modo), modo, semIA: true, aviso: "Provedor de IA n\xE3o configurado (Admin Master \u2192 Provedor de IA): texto montado pela base de conhecimento." };
      const limpa = (t) => String(t || "").replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, "[CPF]").replace(/\(?\d{2}\)?\s?9?\d{4}-?\d{4}/g, "[telefone]").slice(0, 1200);
      const conversa = (s.get("msgs") || []).filter((x) => !x.aviso).slice(-40).map((x) => `${x.de === "user" ? "USU\xC1RIO" : x.de === "bot" ? "ASSISTENTE" : "ATENDENTE"}: ${limpa(x.t)}`).join("\n");
      const base = (await artigosDaBase()).slice(0, 40).map((a) => `- ${a.titulo}: ${a.texto.slice(0, 300)}`).join("\n");
      const contexto2 = `Sistema: DATACON (vendas de celulares, caixa, estoque com IMEI, clientes, notas fiscais, Minhas Metas). Usu\xE1rio: ${primeiro2(s.get("nome"))} (${s.get("papel")}) da empresa ${s.get("empresaNome")}. Assunto: ${s.get("assunto")}.`;
      const sistema = modo === "resumo" ? "Voc\xEA ajuda a equipe do SOLUTION. Resuma o atendimento em portugu\xEAs do Brasil, em at\xE9 6 linhas: 1) o que a pessoa precisa; 2) o que j\xE1 foi feito; 3) humor da pessoa (calma, impaciente ou irritada) e se falou em cancelar; 4) pr\xF3ximo passo sugerido. N\xE3o invente fatos." : `Voc\xEA escreve respostas para o atendente do SOLUTION mandar ao usu\xE1rio. Portugu\xEAs do Brasil, educado, direto, no m\xE1ximo 6 linhas, com passo a passo numerado quando for instru\xE7\xE3o. Use os artigos da base quando servirem. N\xE3o prometa prazos nem devolu\xE7\xF5es de dinheiro. N\xE3o pe\xE7a senha. Se n\xE3o souber, sugira encaminhar \xE0 equipe t\xE9cnica. Responda s\xF3 com o texto da mensagem.

Artigos da base:
${base || "(nenhum)"}`;
      try {
        const t = (await chat(m, sistema, `${contexto2}

Conversa:
${conversa}`)).trim();
        if (t) return { texto: t, modo };
      } catch (e) {
        return { texto: await iaLocal(s, modo), modo, semIA: true, aviso: `A IA n\xE3o respondeu (${/401|403/.test(String(e?.message)) ? "chave recusada pelo provedor" : /429/.test(String(e?.message)) ? "limite de uso atingido" : e?.name === "TimeoutError" ? "demorou demais" : String(e?.message || e).slice(0, 80)}): texto montado pela base de conhecimento.` };
      }
      return { texto: await iaLocal(s, modo), modo, semIA: true, aviso: "A IA respondeu vazio: texto montado pela base de conhecimento." };
    });
    competenciaDe = (ms2) => new Date(ms2 - 3 * 36e5).toISOString().slice(0, 7);
    gerarMensalidades = chamada("gerarMensalidades", async (req) => {
      await exigirPlataforma(req, ["OWNER"]);
      const comp = /^\d{4}-\d{2}$/.test(String(req.data?.competencia || "")) ? String(req.data.competencia) : competenciaDe(agora());
      return { criadas: await gerarMensalidadesDoMes(await configSuporte(), comp, true), competencia: comp };
    });
    salvarCobranca = chamada("salvarCobranca", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]), d = req.data || {}, tid = String(d.tid || "");
      const valor = Math.round((Number(d.valor) || 0) * 100) / 100, venc = Number(d.vencimento), descricao = texto(d.descricao, 120);
      if (valor <= 0 || !venc || descricao.length < 3) throw erro("invalid-argument", "Informe descri\xE7\xE3o, valor e vencimento.");
      const e = await EMPRESAS6.doc(tid).get();
      if (!e.exists) throw erro("not-found", "Empresa n\xE3o encontrada.");
      const ref = d.id ? COB2.doc(String(d.id)) : COB2.doc();
      await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (d.id && (!s.exists || s.get("situacao") !== "ABERTA")) throw erro("failed-precondition", "S\xF3 cobran\xE7as em aberto podem ser alteradas.");
        const a = await prepararAuditoria(db, tx, "plataforma");
        tx.set(ref, { tid, empresaNome: e.get("nomeFantasia") || e.get("razaoSocial") || tid, empresaCodigo: e.get("codigo") || codigoEmpresa(tid), competencia: competenciaDe(venc), descricao, valor, vencimento: venc, situacao: "ABERTA", atualizadoEm: agora(), ...d.id ? {} : { criadoEm: agora(), criadoPor: p.nome } }, { merge: true });
        a.registrar({ operacao: d.id ? "Cobran\xE7a alterada" : "Cobran\xE7a lan\xE7ada", uid: p.uid, nome: p.nome, papel: p.papel, alvo: tid, depois: { descricao, valor, vencimento: venc } });
        a.fechar();
      });
      return { id: ref.id };
    });
    baixarCobranca = chamada("baixarCobranca", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]), d = req.data || {}, ref = COB2.doc(String(d.id || "")), cancelar = d.cancelar === true;
      const forma = texto(d.forma, 40) || "PIX", obs = texto(d.obs, 200);
      if (cancelar && obs.length < 3) throw erro("invalid-argument", "Informe o motivo do cancelamento.");
      const tid = await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists) throw erro("not-found", "Cobran\xE7a n\xE3o encontrada.");
        if (s.get("situacao") !== "ABERTA") throw erro("failed-precondition", "Esta cobran\xE7a n\xE3o est\xE1 em aberto.");
        const a = await prepararAuditoria(db, tx, "plataforma");
        tx.update(ref, cancelar ? { situacao: "CANCELADA", canceladaEm: agora(), canceladaPor: p.nome, obs } : { situacao: "PAGA", pagoEm: Number(d.pagoEm) || agora(), forma, baixadaPor: p.nome, obs });
        a.registrar({ operacao: cancelar ? "Cobran\xE7a cancelada" : "Pagamento de cobran\xE7a registrado", uid: p.uid, nome: p.nome, papel: p.papel, alvo: s.get("tid"), depois: { descricao: s.get("descricao"), valor: s.get("valor"), forma }, motivo: obs || void 0 });
        a.fechar();
        return s.get("tid");
      });
      const liberou = await liberarAposPagamento(tid, p);
      return { ok: true, liberou };
    });
    listarCobrancas = chamada("listarCobrancas", async (req) => {
      await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      const tid = String(req.data?.tid || "");
      const s = tid ? await COB2.where("tid", "==", tid).get() : await COB2.where("situacao", "==", String(req.data?.situacao || "ABERTA")).limit(500).get();
      const itens = s.docs.map((d) => ({ id: d.id, ...d.data(), diasAtraso: d.get("situacao") === "ABERTA" && d.get("vencimento") < agora() ? Math.floor((agora() - d.get("vencimento")) / DIA6) : 0 })).sort((a, b) => b.vencimento - a.vencimento);
      return { itens: itens.slice(0, 300) };
    });
    TIPOS_AVISO = ["INFO", "NOVIDADE", "ALERTA", "MANUTENCAO"];
    PORTAIS = ["admin", "gerente", "vendedor", "caixa"];
    salvarAvisoPlataforma = chamada("salvarAvisoPlataforma", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]), d = req.data || {};
      const tidAlvo = d.tid ? String(d.tid) : null, empAlvo = tidAlvo ? await db.collection("tenants").doc(tidAlvo).get() : null;
      if (tidAlvo && !empAlvo?.exists) throw erro("not-found", "Empresa n\xE3o encontrada.");
      const av = {
        tid: tidAlvo,
        empresaNome: empAlvo?.get("nome") || null,
        autor: p.nome,
        itens: (Array.isArray(d.itens) ? d.itens : String(d.itens || "").split("\n")).map((x) => texto(x, 160)).filter(Boolean).slice(0, 12),
        titulo: texto(d.titulo, 80),
        texto: texto(d.texto, 400),
        tipo: TIPOS_AVISO.includes(d.tipo) ? d.tipo : "INFO",
        inicio: Number(d.inicio) || agora(),
        fim: Number(d.fim) || agora() + 7 * DIA6,
        portais: (Array.isArray(d.portais) ? d.portais : PORTAIS).filter((x) => PORTAIS.includes(x)),
        ativo: d.ativo !== false,
        link: /^https:\/\//.test(String(d.link || "")) ? String(d.link).slice(0, 300) : null,
        imagem: /^[a-z0-9]{6,40}$/.test(String(d.imagem?.id || "")) ? { id: String(d.imagem.id), nome: texto(d.imagem.nome, 120) } : null,
        popup: d.popup === true || !!d.imagem?.id,
        atualizadoEm: agora(),
        por: p.nome
      };
      if (av.titulo.length < 3 && !av.imagem) throw erro("invalid-argument", "Escreva o t\xEDtulo do aviso ou anexe a imagem.");
      if (!av.portais.length) throw erro("invalid-argument", "Escolha ao menos um portal.");
      if (av.fim <= av.inicio) throw erro("invalid-argument", "O fim precisa ser depois do in\xEDcio.");
      const ref = d.id ? AVISOS.doc(String(d.id)) : AVISOS.doc();
      await ref.set(d.id ? av : { ...av, criadoEm: agora() }, { merge: true });
      return { id: ref.id };
    });
    excluirAvisoPlataforma = chamada("excluirAvisoPlataforma", async (req) => {
      await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      await AVISOS.doc(String(req.data?.id || "")).delete();
      return { ok: true };
    });
    COMP = ["servidor", "caixa", "fiscal", "metas", "email", "ia", "cobranca"];
    NOME_COMP = { servidor: "Sistema e acesso", caixa: "Caixa e pagamentos", fiscal: "Nota fiscal", metas: "Minhas Metas", email: "E-mails", ia: "Intelig\xEAncia artificial", cobranca: "Boletos (Asaas)" };
    NIVEL = { OK: 0, MANUTENCAO: 1, INSTAVEL: 2, FORA: 3 };
    salvarStatusSistema = chamada("salvarStatusSistema", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]), d = req.data || {};
      const horas = Math.min(72, Math.max(1, Number(d.horas) || 4)), manual = {};
      for (const k of COMP) {
        const v = d.componentes?.[k];
        if (["OK", "INSTAVEL", "FORA", "MANUTENCAO"].includes(v)) manual[k] = { status: v, ate: agora() + horas * 36e5, por: p.nome };
      }
      const ant = await STATUS2.get(), incidente = texto(d.mensagem, 300);
      const hist = [...ant.get("historico") || []];
      if (incidente && incidente !== ant.get("mensagem")) hist.unshift({ em: agora(), mensagem: incidente, por: p.nome, componentes: Object.fromEntries(Object.entries(manual).map(([k, v]) => [k, v.status])) });
      await STATUS2.set({ manual, mensagem: incidente, atualizadoEm: agora(), por: p.nome, historico: hist.slice(0, 30) }, { merge: true });
      await motorStatus();
      return { ok: true };
    });
    verificarStatusSistema = chamada("verificarStatusSistema", async (req) => {
      await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      return motorStatus();
    });
    pingSistema = chamada("pingSistema", async () => {
      const t0 = agora();
      await STATUS2.get();
      return { ok: true, em: agora(), bancoMs: agora() - t0 };
    });
    mesAtual2 = () => competenciaDe(agora());
    responderNps = chamada("responderNps", async (req) => {
      const c = await exigirEmpresa(req), nota = Math.round(Number(req.data?.nota));
      if (!["ADMIN", "FINANCEIRO", "GERENTE"].includes(c.papel)) throw erro("permission-denied", "A pesquisa \xE9 para administradores e gerentes.");
      const adiar = req.data?.adiar === true;
      if (!adiar && !(nota >= 0 && nota <= 10)) throw erro("invalid-argument", "Escolha uma nota de 0 a 10.");
      const ref = NPS.doc(`${c.tid}_${mesAtual2()}_${c.uid}`);
      await ref.set(adiar ? { tid: c.tid, uid: c.uid, mes: mesAtual2(), adiadoEm: agora() } : { tid: c.tid, uid: c.uid, mes: mesAtual2(), nota, comentario: texto(req.data?.comentario, 600), nome: c.nome, papel: c.papel, empresaNome: c.empresaNome, empresaCodigo: codigoEmpresa(c.tid), em: agora() }, { merge: true });
      return { ok: true };
    });
    resultadoNps = chamada("resultadoNps", async (req) => {
      await exigirPlataforma(req, ["OWNER"]);
      const s = await NPS.orderBy("em", "desc").limit(1e3).get();
      return { itens: s.docs.filter((d) => typeof d.get("nota") === "number").map((d) => ({ id: d.id, ...d.data() })) };
    });
    TIPOS_EXPORT = { vendas: "Vendas", clientes: "Clientes", aparelhos: "Estoque de aparelhos", acessorios: "Capas, pel\xEDculas e acess\xF3rios" };
    exportarDados = chamada("exportarDados", async (req) => {
      const c = await exigirEmpresa(req), tipo = String(req.data?.tipo || "");
      if (!["ADMIN"].includes(c.papel)) throw erro("permission-denied", "S\xF3 o administrador da empresa exporta os dados.");
      if (!(tipo in TIPOS_EXPORT)) throw erro("invalid-argument", "Tipo inv\xE1lido.");
      const de = Number(req.data?.de) || 0, ate = Number(req.data?.ate) || agora() + DIA6;
      const fd = (ms2) => ms2 ? new Date(ms2 - 3 * 36e5).toISOString().slice(0, 16).replace("T", " ") : "";
      let colunas = [], linhas = [];
      if (tipo === "vendas") {
        const s = await c.tenantRef.collection("vendas").where("criadoEm", ">=", de).where("criadoEm", "<=", ate).orderBy("criadoEm", "desc").limit(2e4).get();
        colunas = ["Protocolo", "Data", "Tipo", "Situa\xE7\xE3o", "Loja", "Vendedor", "Cliente", "Itens", "Total", "Valor pago", "Formas de pagamento"];
        linhas = s.docs.map((v) => [v.get("protocolo"), fd(v.get("criadoEm")), v.get("tipo"), v.get("status"), v.get("lojaNome"), v.get("vendedorNome"), v.get("clienteNome") || "", (v.get("itens") || []).map((i) => `${i.qtd || 1}x ${i.descricao || i.codigo}`).join(" | "), Number(v.get("total")) || 0, Number(v.get("valorPago")) || 0, [...new Set((v.get("pagamentos") || []).map((p) => p.forma))].join(", ")]);
      } else if (tipo === "clientes") {
        const [s, k] = await Promise.all([c.tenantRef.collection("clientes").limit(2e4).get(), chaveDaEmpresa(c.tid)]);
        colunas = ["Nome", "CPF", "Celular", "Telefone", "E-mail", "Nascimento", "Cidade", "UF", "Cadastro"];
        linhas = s.docs.filter((x) => !x.get("anonimizado")).map((x) => {
          let p = {};
          try {
            p = decifrar(k, x.get("dados")) || {};
          } catch {
            p = {};
          }
          return [x.get("nome"), p.cpf || x.get("cpfMasc") || "", p.celular || "", p.telefone || "", p.email || "", p.nascimento || "", p.endereco?.cidade || "", p.endereco?.uf || "", fd(x.get("criadoEm"))];
        });
      } else if (tipo === "aparelhos") {
        const s = await c.tenantRef.collection("aparelhos").limit(2e4).get();
        colunas = ["C\xF3digo", "Marca", "Modelo", "Cor", "Capacidade", "IMEI", "IMEI 2", "Situa\xE7\xE3o", "Loja", "Pre\xE7o de venda", "Entrada"];
        linhas = s.docs.map((a) => [a.get("codigo"), a.get("marca"), a.get("modelo"), a.get("cor") || "", a.get("capacidade") || "", a.get("imei") || "", a.get("imei2") || "", a.get("status"), a.get("lojaNome") || "", Number(a.get("preco")) || 0, fd(a.get("entradaEm"))]);
      } else {
        const [s, sal] = await Promise.all([c.tenantRef.collection("acessorios").limit(2e4).get(), c.tenantRef.collection("saldos").limit(5e4).get()]);
        const qtd = /* @__PURE__ */ new Map();
        for (const x of sal.docs) qtd.set(x.get("acessorioId"), (qtd.get(x.get("acessorioId")) || 0) + (Number(x.get("qtd")) || 0));
        colunas = ["C\xF3digo", "Tipo", "Descri\xE7\xE3o", "Marca", "Modelo compat\xEDvel", "Cor", "C\xF3digo de barras", "Pre\xE7o", "Quantidade (todas as lojas)"];
        linhas = s.docs.map((a) => [a.get("codigo"), a.get("tipo"), a.get("descricao") || a.get("tipoProduto") || "", a.get("marca") || "", a.get("modeloCompativel") || "", a.get("cor") || "", a.get("codigoBarras") || "", Number(a.get("preco")) || 0, qtd.get(a.id) || 0]);
      }
      await db.runTransaction(async (tx) => {
        const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
        a.registrar({ operacao: `Exporta\xE7\xE3o de dados: ${TIPOS_EXPORT[tipo]}`, uid: c.uid, nome: c.nome, papel: c.papel, alvo: tipo, depois: { linhas: linhas.length, de: de || null, ate } });
        a.fechar();
      });
      return { titulo: TIPOS_EXPORT[tipo], colunas, linhas };
    });
    INC = db.collection("incidentes");
    TEMAS = {
      impressao: { rotulo: "Impressora, etiqueta ou comprovante", termos: ["imprim", "impressora", "etiqueta", "cupom", "comprovante"] },
      caixa: { rotulo: "Caixa e recebimento", termos: ["caixa", "receb", "baixa", "sangria", "troco"] },
      acesso: { rotulo: "Acesso e login", termos: ["login", "entrar", "senha", "acesso", "bloquead", "autenticador", "codigo"] },
      fiscal: { rotulo: "Nota fiscal (NFC-e)", termos: ["nota", "nfc", "nfce", "sefaz", "fiscal", "rejei", "xml"] },
      lentidao: { rotulo: "Sistema lento ou fora do ar", termos: ["lento", "carreg", "travad", "travou", "tela branca", "caiu", "fora do ar", "nao abre", "erro interno"] },
      vendas: { rotulo: "Vendas e or\xE7amentos", termos: ["venda", "finaliz", "orcamento", "desconto"] },
      estoque: { rotulo: "Estoque e IMEI", termos: ["estoque", "imei", "aparelho", "transfer", "inventario"] },
      pagamento: { rotulo: "Pagamento (PIX, cart\xE3o, maquininha)", termos: ["pix", "cartao", "maquin", "pagamento", "financeira"] },
      metas: { rotulo: "Minhas Metas e comiss\xF5es", termos: ["meta", "comiss", "ranking"] }
    };
    normT = (t) => ` ${String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ")} `;
    temasDoChamado = (c) => {
      const txt = normT(`${c.assunto || ""} ${(c.msgs || []).filter((m) => m.de === "user").slice(0, 4).map((m) => m.t).join(" ")}`);
      return Object.entries(TEMAS).filter(([, v]) => v.termos.some((w) => txt.includes(w))).map(([k]) => k);
    };
    responderIncidente = chamada("responderIncidente", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]), d = req.data || {}, ref = INC.doc(String(d.id || "")), t = texto(d.texto, 1500);
      if (t.length < 5) throw erro("invalid-argument", "Escreva a mensagem.");
      const inc = await ref.get();
      if (!inc.exists) throw erro("not-found", "Problema n\xE3o encontrado.");
      const eu = await EQUIPE3.doc(p.uid).get(), ag = { nome: p.nome, matricula: String(eu.get("matricula") || (p.papel === "OWNER" ? "ADM" : "SUP")) };
      const motivo = texto(d.motivo, 60) || "Erro do sistema";
      let n = 0;
      for (const id2 of inc.get("chamados") || []) {
        const ok = await db.runTransaction(async (tx) => {
          const s = await tx.get(CH.doc(id2));
          if (!s.exists || s.get("status") === "CONCLUIDO") return false;
          tx.update(s.ref, {
            msgs: [...s.get("msgs") || [], { de: "atendente", t, em: agora(), por: assinatura(ag), ...d.concluir ? {} : { auto: true } }].slice(-MAX_MSGS),
            naoLidoUsuario: true,
            naoLidoEquipe: false,
            incidenteId: ref.id,
            atualizadoEm: agora(),
            ...s.get("primeiraRespostaEm") ? {} : { primeiraRespostaEm: agora() },
            ...d.concluir ? { status: "CONCLUIDO", concluidoEm: agora(), concluidoPor: assinatura(ag), concluidoUid: p.uid, motivoConclusao: motivo } : { status: "HUMANO" }
          });
          notificar(tx, s.get("tid"), s.get("uid"), "CHAMADO_RESPONDIDO", `Chamado ${protFmt(s.get("protocolo"))} respondido pelo SOLUTION.`, s.id);
          return true;
        });
        if (ok) n++;
      }
      await ref.update({ mensagem: t, respondidoEm: agora(), respondidoPor: p.nome, avisados: inc.get("chamados") || [] });
      await db.runTransaction(async (tx) => {
        const a = await prepararAuditoria(db, tx, "plataforma");
        a.registrar({ operacao: "Problema geral respondido em massa", uid: p.uid, nome: p.nome, papel: p.papel, alvo: inc.get("rotulo"), depois: { chamados: n, concluir: !!d.concluir } });
        a.fechar();
      });
      return { respondidos: n };
    });
    fecharIncidente = chamada("fecharIncidente", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]), d = req.data || {}, st = d.status === "DESCARTADO" ? "DESCARTADO" : "RESOLVIDO";
      await INC.doc(String(d.id || "")).update({ status: st, fechadoEm: agora(), fechadoPor: p.nome });
      return { ok: true };
    });
    RP = db.collection("respostasProntas");
    MODELOS_RESPOSTA = [
      // ---- conversa
      { titulo: "Pedir detalhes", atalho: "detalhes", texto: "Pode me contar com mais detalhes o que aconteceu, {nome}? Em qual tela voc\xEA estava e qual mensagem apareceu?" },
      { titulo: "Pedir print", atalho: "print", texto: "Pode me mandar um print da tela com a mensagem? Use o clipe aqui do chat. (N\xE3o mande dados de clientes.)" },
      { titulo: "Pedir o n\xFAmero da ordem", atalho: "ordem", texto: "Para eu localizar, me passe o n\xFAmero da ordem (protocolo da venda), {nome}. Ele come\xE7a com VEN, por exemplo VEN-000123, e aparece em Ordens e protocolos e no comprovante." },
      { titulo: "Pedir a loja", atalho: "loja", texto: "Em qual loja isso aconteceu, {nome}? Me diga o nome ou o c\xF3digo da loja." },
      { titulo: "Pedir o IMEI", atalho: "imei", texto: "Me passe o IMEI do aparelho (15 n\xFAmeros). Ele aparece na etiqueta do estoque, na caixa do aparelho ou discando *#06#." },
      { titulo: "Verificando", atalho: "verificando", texto: "Estou verificando para voc\xEA, {nome}. Em instantes eu retorno por aqui." },
      { titulo: "Ainda verificando", atalho: "aguarde", texto: "Ainda estou verificando, {nome}. Obrigado pela paci\xEAncia, j\xE1 j\xE1 eu volto com a resposta." },
      { titulo: "Conseguiu?", atalho: "conseguiu", texto: "Conseguiu fazer, {nome}? Se aparecer qualquer mensagem, me mande aqui." },
      { titulo: "Mais alguma d\xFAvida?", atalho: "mais", texto: "Posso ajudar em mais alguma coisa, {nome}?" },
      { titulo: "Atualizar a p\xE1gina", atalho: "f5", texto: "Aperte Ctrl + F5 (ou feche e abra o aplicativo) para carregar a vers\xE3o mais nova e tente de novo. Deu certo?" },
      { titulo: "Limpar o cache", atalho: "cache", texto: 'Vamos limpar os dados do navegador: no Chrome, aperte Ctrl + Shift + Delete, marque "Imagens e arquivos em cache", escolha "Todo o per\xEDodo" e toque em Limpar dados. Depois entre de novo. Melhorou?' },
      { titulo: "Conferir a internet", atalho: "internet", texto: "Confira se a internet da loja est\xE1 funcionando (abra outro site para testar). Se estiver lenta, reinicie o roteador e tente de novo." },
      { titulo: "Instalar o aplicativo", atalho: "instalar", texto: 'Para instalar o DATACON no celular: abra o sistema no Chrome, toque nos tr\xEAs pontinhos e em "Instalar aplicativo" (no iPhone, pelo Safari: Compartilhar \u2192 Adicionar \xE0 Tela de In\xEDcio).' },
      // ---- acesso
      { titulo: "Senha de vendedor/gerente", atalho: "senha", texto: 'Para criar uma senha nova, pe\xE7a ao administrador da sua empresa: em Gerentes e vendedores, ele toca no seu nome e em "Link de nova senha". O link chega para voc\xEA e vale por 24 horas. Conseguiu?', etiquetas: ["Acesso"] },
      { titulo: "Esqueci a senha", atalho: "esqueci", texto: 'Na tela de entrada, toque em "Esqueci a senha" e informe o seu e-mail ou CPF. O link chega no e-mail cadastrado e vale por 1 hora. A senha nova tem 6 n\xFAmeros.', etiquetas: ["Acesso"] },
      { titulo: "Acesso bloqueado por tentativas", atalho: "bloqueado", texto: 'Depois de v\xE1rias tentativas erradas o acesso fica bloqueado por alguns minutos, {nome}. Aguarde um pouco e tente de novo com calma; se n\xE3o lembrar a senha, use "Esqueci a senha".', etiquetas: ["Acesso"] },
      { titulo: "Aguardando aprova\xE7\xE3o", atalho: "aprovacao", texto: "O seu cadastro est\xE1 aguardando libera\xE7\xE3o. Quem aprova \xE9 o administrador da sua empresa (em Gerentes e vendedores). Depois de liberado, voc\xEA recebe o link para criar a senha.", etiquetas: ["Acesso"] },
      { titulo: "Autenticador (duas etapas)", atalho: "2fa", texto: "O c\xF3digo de 6 n\xFAmeros vem do app Google Authenticator do seu celular e muda a cada 30 segundos. Confira se o hor\xE1rio do celular est\xE1 autom\xE1tico. Se voc\xEA trocou ou perdeu o celular, o administrador da empresa pede a redefini\xE7\xE3o para n\xF3s.", etiquetas: ["Acesso"] },
      { titulo: "Cadastrar vendedor ou gerente", atalho: "usuario", texto: 'O administrador cadastra em Gerentes e vendedores \u2192 "Cadastrar usu\xE1rio", com nome, CPF, e-mail, perfil e lojas. Depois de liberado, a pessoa recebe o link para criar a senha.', etiquetas: ["Acesso"] },
      { titulo: "Usu\xE1rio suspenso", atalho: "suspenso", texto: "O seu acesso est\xE1 suspenso, {nome}. Para regularizar, o administrador da sua empresa precisa falar com o SOLUTION.", etiquetas: ["Acesso"] },
      { titulo: "Trocar de empresa", atalho: "empresa", texto: 'Se voc\xEA trabalha em mais de uma empresa, toque no seu nome no menu e em "Trocar de empresa" para escolher a outra.' },
      // ---- vendas
      { titulo: "Como fazer uma venda", atalho: "venda", texto: 'Em Vendas: escolha a loja, leia o c\xF3digo ou o IMEI do aparelho e dos acess\xF3rios, escolha o cliente e as formas de pagamento. A venda fica "aguardando pagamento" at\xE9 o caixa confirmar e o aparelho fica reservado.', etiquetas: ["Vendas"] },
      { titulo: "Or\xE7amento", atalho: "orcamento", texto: 'O or\xE7amento fica salvo em Ordens e protocolos. Para virar venda, abra o or\xE7amento e toque em "Converter em venda" (o aparelho precisa estar dispon\xEDvel).', etiquetas: ["Vendas"] },
      { titulo: "Desconto acima do limite", atalho: "desconto", texto: 'Desconto acima do limite do seu perfil precisa da autoriza\xE7\xE3o do gerente ou do administrador. A venda fica "desconto pendente" at\xE9 algu\xE9m autorizar em Ordens e protocolos.', etiquetas: ["Vendas"] },
      { titulo: "Aparelho reservado", atalho: "reservado", texto: "O aparelho est\xE1 reservado para outra venda que ainda n\xE3o foi paga. A reserva cai sozinha no prazo configurado, ou quem tem permiss\xE3o libera em Ordens e protocolos.", etiquetas: ["Vendas", "Estoque"] },
      { titulo: "Cancelar uma venda", atalho: "cancelar", texto: "O cancelamento de ordens \xE9 feito s\xF3 pelo SOLUTION, {nome}. Me passe o n\xFAmero da ordem (VEN-\u2026) e o motivo. Se a venda j\xE1 foi paga, os produtos voltam ao estoque e o valor \xE9 devolvido ao cliente em dinheiro, saindo do caixa da loja. Ordem sem pagamento em at\xE9 1 hora \xE9 cancelada sozinha.", etiquetas: ["Cancelamento"] },
      { titulo: "Troca e devolu\xE7\xE3o", atalho: "troca", texto: 'Abra a venda em Ordens e protocolos e escolha "Troca ou devolu\xE7\xE3o". A troca gera cr\xE9dito para uma nova venda; devolu\xE7\xE3o com estorno precisa da autoriza\xE7\xE3o do administrador e o valor \xE9 pago pelo caixa.', etiquetas: ["Vendas"] },
      { titulo: "Garantia e assist\xEAncia", atalho: "garantia", texto: 'Em Garantias e assist\xEAncia, consulte pelo IMEI ou pelo n\xFAmero da ordem. "Abrir assist\xEAncia" registra o defeito e gera o termo para o cliente assinar; o sistema avisa quando o prazo de 30 dias est\xE1 chegando.', etiquetas: ["Vendas"] },
      { titulo: "Cadastro de cliente", atalho: "cliente", texto: 'Em Clientes, toque em "Novo cliente" e informe nome, CPF e telefone. Por seguran\xE7a, n\xE3o mande dados de clientes aqui no chat.' },
      { titulo: "Vendas bloqueadas", atalho: "vendasbloq", texto: "As vendas da {empresa} est\xE3o bloqueadas no momento. O resto do sistema continua funcionando. Para liberar, o administrador da empresa precisa regularizar com o SOLUTION.", etiquetas: ["Financeiro"] },
      // ---- caixa e pagamento
      { titulo: "Senha do caixa", atalho: "caixa", texto: "No caixa, entre com o seu CPF e a senha do caixa (a padr\xE3o \xE9 datacon123, a n\xE3o ser que o administrador tenha trocado em Configura\xE7\xF5es). Na primeira vez no computador, informe o c\xF3digo da empresa ({codigoEmpresa}). Deu certo?", etiquetas: ["Caixa"] },
      { titulo: "Abrir e fechar o caixa", atalho: "abrircaixa", texto: "Abra o caixa no in\xEDcio do dia informando o dinheiro da gaveta. No fechamento, conte o dinheiro e informe os valores; se houver diferen\xE7a, o sistema pede a justificativa e avisa o administrador.", etiquetas: ["Caixa"] },
      { titulo: "Sangria e suprimento", atalho: "sangria", texto: "Sangria (retirada) e suprimento (refor\xE7o de troco) ficam em Movimentos, no DATACON CAIXA. Informe o valor e o motivo.", etiquetas: ["Caixa"] },
      { titulo: "Confirmar pagamento", atalho: "pagamento", texto: "No DATACON CAIXA, abra a venda e escolha a forma de pagamento. PIX pede o identificador da transa\xE7\xE3o; cart\xE3o pede NSU e bandeira. Ao quitar, o estoque baixa e a garantia come\xE7a a contar.", etiquetas: ["Caixa"] },
      { titulo: "Maquininha integrada", atalho: "maquininha", texto: "Com a maquininha integrada, o caixa manda o valor direto para ela: \xE9 s\xF3 o cliente pagar e o resultado volta sozinho. Se a maquininha n\xE3o receber o valor, confira se ela est\xE1 ligada, com internet e em modo PDV (o administrador ativa em Configura\xE7\xF5es \u2192 Maquininha integrada).", etiquetas: ["Caixa"] },
      { titulo: "Caixa fechado", atalho: "caixafechado", texto: "Para receber, o caixa da loja precisa estar aberto por quem vai receber. Abra o caixa no DATACON CAIXA e tente de novo.", etiquetas: ["Caixa"] },
      // ---- estoque
      { titulo: "Entrada de aparelhos", atalho: "entrada", texto: 'Em Estoque de aparelhos \u2192 "Entrada de aparelhos", leia o IMEI de cada aparelho. Cada um ganha c\xF3digo e etiqueta com QR Code.', etiquetas: ["Estoque"] },
      { titulo: "IMEI recusado", atalho: "imeidup", texto: "O sistema recusa IMEI inv\xE1lido (precisa ter 15 n\xFAmeros e ser v\xE1lido) ou j\xE1 cadastrado. Confira o n\xFAmero na caixa ou com *#06#. Se ele j\xE1 existe, procure pelo IMEI em Estoque de aparelhos para ver em qual loja est\xE1.", etiquetas: ["Estoque"] },
      { titulo: "Capas, pel\xEDculas e acess\xF3rios", atalho: "acessorios", texto: "Em Estoque de capas, Estoque de pel\xEDculas ou Outros acess\xF3rios, cadastre o produto com o estoque m\xEDnimo. A entrada soma no saldo da loja e o sistema avisa quando chega no m\xEDnimo.", etiquetas: ["Estoque"] },
      { titulo: "Transfer\xEAncia entre lojas", atalho: "transferencia", texto: "Em Transfer\xEAncias, escolha a loja de origem, a de destino e os itens. A loja de destino confere item por item no recebimento; falta ou sobra fica registrada como diverg\xEAncia.", etiquetas: ["Estoque"] },
      { titulo: "Invent\xE1rio", atalho: "inventario", texto: "Em Invent\xE1rio, abra a contagem da loja, leia todos os aparelhos e conte os acess\xF3rios. Ao finalizar aparecem as diferen\xE7as; o ajuste \xE9 feito por quem tem permiss\xE3o e fica na auditoria.", etiquetas: ["Estoque"] },
      { titulo: "Etiquetas e impressora", atalho: "etiqueta", texto: 'Em Etiquetas, escolha os itens e gere o PDF para imprimir. Na impress\xE3o, deixe a escala em 100% (sem "ajustar \xE0 p\xE1gina") e use o tamanho de papel da sua etiqueta.', etiquetas: ["Impressora"] },
      { titulo: "Leitor de c\xF3digo / c\xE2mera", atalho: "leitor", texto: "O Leitor QR Code usa a c\xE2mera do celular: permita o uso da c\xE2mera quando o navegador pedir. O leitor USB funciona como teclado: clique no campo de c\xF3digo antes de ler.", etiquetas: ["Impressora"] },
      // ---- financeiro, fiscal e relatórios
      { titulo: "Nota fiscal (NFC-e)", atalho: "nota", texto: "A empresa configura o provedor fiscal em Configura\xE7\xF5es \u2192 Nota fiscal. A nota \xE9 emitida na venda depois do pagamento. Se a SEFAZ rejeitar, o motivo aparece na tela: corrija o cadastro e emita de novo. Me mande o print da rejei\xE7\xE3o, se precisar.", etiquetas: ["Fiscal"] },
      { titulo: "Metas e comiss\xF5es", atalho: "metas", texto: "As metas e o b\xF4nus ficam no Minhas Metas (entre com o seu CPF; no primeiro acesso a senha \xE9 123456). As vendas pagas do DATACON entram l\xE1 sozinhas de hora em hora. A comiss\xE3o fica confirmada quando a venda est\xE1 paga." },
      { titulo: "Relat\xF3rios e exportar", atalho: "relatorio", texto: "Em Relat\xF3rios de estoque escolha o tipo e a loja; os n\xFAmeros da empresa ficam em Administra\xE7\xE3o empresarial (s\xF3 administrador). As listas podem ser exportadas em planilha." },
      { titulo: "Mensalidade em atraso", atalho: "mensalidade", texto: "Identificamos mensalidade em aberto na {empresa}. Assim que o pagamento for confirmado, tudo \xE9 liberado na hora. Quer que eu mande os dados para pagamento?", etiquetas: ["Financeiro"] },
      { titulo: "Pagamento confirmado", atalho: "pago", texto: "Pagamento confirmado, {nome}! O acesso da {empresa} j\xE1 est\xE1 liberado. Obrigado.", etiquetas: ["Financeiro"] },
      // ---- equipe técnica, instabilidade e encerramento
      { titulo: "Equipe t\xE9cnica (72 h)", atalho: "tecnica", texto: "Encaminhei a sua d\xFAvida para a nossa equipe t\xE9cnica, {nome}. O prazo de resposta \xE9 de at\xE9 72 horas e voc\xEA recebe a resposta por e-mail, com o protocolo {protocolo}." },
      { titulo: "Instabilidade geral", atalho: "instabilidade", texto: "Identificamos uma instabilidade e a nossa equipe j\xE1 est\xE1 trabalhando na corre\xE7\xE3o. Avisamos por aqui assim que normalizar. Pedimos desculpas pelo transtorno.", etiquetas: ["Bug"] },
      { titulo: "Problema corrigido", atalho: "corrigido", texto: "O problema foi corrigido, {nome}! Atualize a p\xE1gina (Ctrl + F5) e tente de novo. Deu certo?" },
      { titulo: "Fora do escopo", atalho: "escopo", texto: "Esse assunto n\xE3o \xE9 do sistema DATACON, {nome}, ent\xE3o n\xE3o consigo resolver por aqui. Posso ajudar em algo do sistema?" },
      { titulo: "Pedido do administrador", atalho: "admin", texto: "Essa altera\xE7\xE3o s\xF3 pode ser pedida pelo administrador da {empresa}, {nome}. Pe\xE7a para ele entrar em contato com o SOLUTION." },
      { titulo: "Resolvido (macro: concluir)", atalho: "resolvido", texto: "Que bom que resolvemos, {nome}! Vou concluir o atendimento. Se precisar, \xE9 s\xF3 abrir o chat de novo. Obrigado por falar com o SOLUTION.", concluir: true, motivo: "D\xFAvida de uso do sistema" },
      { titulo: "Senha resolvida (macro)", atalho: "senhaok", texto: "Acesso resolvido, {nome}! Vou concluir o atendimento. Qualquer coisa \xE9 s\xF3 chamar.", concluir: true, motivo: "Acesso e senha", etiquetas: ["Acesso"] },
      { titulo: "Caixa resolvido (macro)", atalho: "caixaok", texto: "Caixa funcionando, {nome}! Vou concluir o atendimento. Bom trabalho!", concluir: true, motivo: "Caixa e recebimento", etiquetas: ["Caixa"] },
      { titulo: "Sem resposta (macro: concluir)", atalho: "semresposta", texto: "Como n\xE3o tivemos retorno, vou concluir este atendimento, {nome}. Se ainda precisar, \xE9 s\xF3 iniciar um novo chat.", concluir: true, motivo: "Outro" },
      // ---- abertura e cordialidade
      { titulo: "Boas-vindas", atalho: "ola", texto: "Ol\xE1, {nome}! Sou do SOLUTION, o suporte do DATACON. J\xE1 estou com o seu atendimento {protocolo}. Como posso ajudar?" },
      { titulo: "Agradecer a paci\xEAncia", atalho: "obrigado", texto: "Obrigado pela paci\xEAncia, {nome}. J\xE1 estou cuidando disso para voc\xEA." },
      { titulo: "Pedir desculpas", atalho: "desculpa", texto: "Pe\xE7o desculpas pelo transtorno, {nome}. Vou resolver o mais r\xE1pido poss\xEDvel e te mantenho informado(a) por aqui." },
      { titulo: "Transferindo para colega", atalho: "transferir", texto: "Vou passar o seu atendimento para um colega especialista nesse assunto, {nome}. Ele continua daqui mesmo, sem voc\xEA precisar repetir nada." },
      { titulo: "Retorno amanh\xE3", atalho: "amanha", texto: "J\xE1 registrei tudo, {nome}. Preciso confirmar um detalhe com a equipe e retorno amanh\xE3 cedo por aqui, no atendimento {protocolo}." },
      { titulo: "Fora do hor\xE1rio", atalho: "horario", texto: "O nosso atendimento humano funciona em hor\xE1rio comercial, {nome}. Deixe a sua d\xFAvida aqui que respondemos assim que a equipe voltar, no protocolo {protocolo}." },
      { titulo: "Confirmar dados da pessoa", atalho: "confirmar", texto: "Por seguran\xE7a, me confirme o seu nome completo e a sua matr\xEDcula (aparece no topo do sistema, ao lado do seu nome), {nome}." },
      // ---- vendas, estorno e cancelamento
      { titulo: "Cancelamento de venda paga", atalho: "cancelapaga", texto: "Entendi, {nome}. Vou cancelar a venda {ordem} por desist\xEAncia do cliente. Os produtos voltam para o estoque da loja e o estorno ao cliente \xE9 feito em dinheiro, saindo do caixa aberto da loja (o caixa j\xE1 desconta sozinho).", etiquetas: ["Cancelamento", "Vendas"] },
      { titulo: "Venda cancelada (macro)", atalho: "canceladaok", texto: "Pronto, {nome}! A venda foi cancelada, os produtos voltaram ao estoque e o estorno em dinheiro j\xE1 saiu do caixa da loja. Entregue o valor ao cliente. Vou concluir o atendimento.", concluir: true, motivo: "Cancelamento de venda", etiquetas: ["Cancelamento"] },
      { titulo: "Estorno pendente no caixa", atalho: "estornocaixa", texto: "O estorno ficou pendente porque a loja estava sem caixa aberto, {nome}. Ao abrir o caixa, v\xE1 em Estornos e pague em dinheiro: o valor sai do caixa automaticamente.", etiquetas: ["Caixa"] },
      { titulo: "Comprovante de venda", atalho: "comprovante", texto: 'Ao finalizar a venda aparece o comprovante na tela. Toque em "Comprovante em PDF" para imprimir ou mandar ao cliente. Tamb\xE9m d\xE1 para gerar depois, abrindo a venda em Ordens e protocolos.', etiquetas: ["Vendas"] },
      { titulo: "Guia de garantia", atalho: "guiagarantia", texto: 'Com a venda paga, toque em "Guia de garantia" no comprovante. A guia sai em PDF com a logo da loja e os prazos da loja e do fabricante. O texto da guia \xE9 configurado pelo administrador em Garantias \u2192 Guia de garantia.', etiquetas: ["Garantia"] },
      { titulo: "Venda n\xE3o aparece no caixa", atalho: "naoaparece", texto: "A venda aparece no caixa s\xF3 depois de finalizada pelo vendedor e na mesma loja do caixa, {nome}. Confira se o caixa est\xE1 aberto na loja certa e toque em Atualizar.", etiquetas: ["Caixa", "Vendas"] },
      // ---- estoque e transferências
      { titulo: "Romaneio de transfer\xEAncia", atalho: "romaneio", texto: 'Na transfer\xEAncia, toque em "Romaneio (PDF)" para imprimir a lista dos itens e mandar junto com os produtos. A loja de destino confere item por item no sistema ao receber.', etiquetas: ["Estoque"] },
      { titulo: "Aparelho em outra loja", atalho: "outraloja", texto: "Esse aparelho est\xE1 cadastrado em outra loja, {nome}. Para vender aqui, fa\xE7a uma transfer\xEAncia da loja de origem para a sua; depois de conferida, ele fica dispon\xEDvel.", etiquetas: ["Estoque"] },
      { titulo: "Cadastrar acess\xF3rio", atalho: "novoacessorio", texto: 'Em Acess\xF3rios \u2192 "Novo acess\xF3rio", escolha Capa, Pel\xEDcula ou Acess\xF3rio, a categoria, o modelo, a marca, o custo e o pre\xE7o. A quantidade inicial j\xE1 entra no estoque da loja.', etiquetas: ["Estoque"] },
      // ---- acesso e conta
      { titulo: "Gerente n\xE3o cadastra equipe", atalho: "soadmin", texto: 'Lojas, gerentes e vendedores s\xE3o cadastrados s\xF3 pelo administrador da empresa, {nome}. Pe\xE7a para ele em Gerentes e vendedores \u2192 "Cadastrar usu\xE1rio".', etiquetas: ["Acesso"] },
      { titulo: "E-mail obrigat\xF3rio no cadastro", atalho: "email", texto: "No cadastro de usu\xE1rio todos os dados s\xE3o obrigat\xF3rios, inclusive o e-mail: \xE9 por ele que a pessoa recebe a matr\xEDcula e o link para criar a senha.", etiquetas: ["Acesso"] },
      { titulo: "Notifica\xE7\xF5es (sininho)", atalho: "sininho", texto: "As notifica\xE7\xF5es ficam no sininho no topo da tela. O n\xFAmero vermelho mostra as novas; ao abrir, elas s\xE3o marcadas como lidas." },
      // ---- conversa por e-mail e encerramento
      { titulo: "Conversa enviada por e-mail", atalho: "pdfemail", texto: "Enviei a conversa completa deste atendimento em PDF para o e-mail informado, {nome}. Para abrir o arquivo, use como senha a sua matr\xEDcula do DATACON." },
      { titulo: "Pesquisa de satisfa\xE7\xE3o", atalho: "avaliar", texto: "Antes de sair, {nome}, avalie o atendimento com as estrelas aqui do chat. A sua opini\xE3o ajuda o SOLUTION a melhorar." },
      { titulo: "Acesso liberado (macro)", atalho: "liberadook", texto: "Acesso liberado, {nome}! J\xE1 pode entrar de novo. Vou concluir o atendimento; qualquer coisa \xE9 s\xF3 chamar.", concluir: true, motivo: "Acesso e senha", etiquetas: ["Acesso"] },
      { titulo: "Pedir e-mail para o QR Code do autenticador", atalho: "qrcode", texto: "Certo, {nome}! Vamos gerar um QR Code novo do Google Autenticador para voc\xEA. Me informe o e-mail onde quer receber o link (de prefer\xEAncia o seu e-mail pessoal ou o da loja). O link vale por 24 horas.", etiquetas: ["Acesso"] },
      { titulo: "QR Code do autenticador pedido", atalho: "qrpedido", texto: "Obrigado, {nome}! J\xE1 pedi o QR Code novo para a equipe t\xE9cnica. Voc\xEA recebe no e-mail informado um link: abra, escaneie o QR Code no Google Autenticador e entre com a sua senha e o c\xF3digo novo.", etiquetas: ["Acesso"] },
      { titulo: "Encaminhado \xE0 equipe t\xE9cnica (macro)", atalho: "tecnicaok", texto: "Encaminhei para a equipe t\xE9cnica, {nome}. Voc\xEA recebe a resposta por e-mail em at\xE9 72 horas, com o protocolo {protocolo}. Vou concluir este chat por aqui.", concluir: true, motivo: "Outro" }
    ];
    salvarRespostaPronta = chamada("salvarRespostaPronta", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]), d = req.data || {};
      const r = {
        titulo: texto(d.titulo, 60),
        atalho: texto(d.atalho, 20).toLowerCase().replace(/[^a-z0-9-]/g, ""),
        texto: String(d.texto || "").slice(0, 3e3).trim(),
        etiquetas: (Array.isArray(d.etiquetas) ? d.etiquetas : String(d.etiquetas || "").split(",")).map((x) => texto(x, 30)).filter(Boolean).slice(0, 5),
        concluir: d.concluir === true,
        motivo: texto(d.motivo, 60),
        ativo: d.ativo !== false,
        atualizadoEm: agora(),
        atualizadoPor: p.nome
      };
      if (r.titulo.length < 2 || r.texto.length < 3) throw erro("invalid-argument", "Escreva o t\xEDtulo e o texto.");
      if (r.concluir && !(await configSuporte()).motivos.includes(r.motivo)) throw erro("invalid-argument", "Macro que conclui precisa de um motivo da lista.");
      const ref = d.id ? RP.doc(String(d.id)) : RP.doc();
      await ref.set(d.id ? r : { ...r, criadoEm: agora(), criadoPor: p.nome, criadoUid: p.uid, usos: 0 }, { merge: true });
      return { id: ref.id };
    });
    excluirRespostaPronta = chamada("excluirRespostaPronta", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]), ref = RP.doc(String(req.data?.id || "")), s = await ref.get();
      if (s.exists && p.papel !== "OWNER" && s.get("criadoUid") !== p.uid) throw erro("permission-denied", "S\xF3 quem criou (ou o Admin Master) exclui.");
      await ref.delete();
      return { ok: true };
    });
    carregarModelosRespostas = chamada("carregarModelosRespostas", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      const tem = new Set((await RP.select("atalho", "titulo").get()).docs.flatMap((x) => [String(x.get("atalho") || ""), String(x.get("titulo") || "").toLowerCase()]));
      const faltam = MODELOS_RESPOSTA.filter((m) => !tem.has(m.atalho) && !tem.has(m.titulo.toLowerCase()));
      if (!faltam.length) return { criadas: 0 };
      const motivos = (await configSuporte()).motivos;
      const b = db.batch();
      faltam.forEach((m, i) => b.set(RP.doc(), { etiquetas: [], concluir: false, motivo: "", ...m, ...m.concluir && !motivos.includes(m.motivo || "") ? { motivo: motivos[0] } : {}, ativo: true, ordem: i, usos: 0, criadoEm: agora(), criadoPor: p.nome, atualizadoEm: agora(), atualizadoPor: p.nome }));
      await b.commit();
      return { criadas: faltam.length };
    });
    usoRespostaPronta = chamada("usoRespostaPronta", async (req) => {
      await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      await db.runTransaction(async (tx) => {
        const r = RP.doc(String(req.data?.id || "")), s = await tx.get(r);
        if (s.exists) tx.update(r, { usos: (Number(s.get("usos")) || 0) + 1 });
      });
      return { ok: true };
    });
    concluirModuloSuporte = chamada("concluirModuloSuporte", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]), id2 = String(req.data?.modulo || "");
      const r = corrigirModulo(id2, Array.isArray(req.data?.respostas) ? req.data.respostas : []);
      if (!r) throw erro("not-found", "M\xF3dulo n\xE3o encontrado.");
      await db.runTransaction(async (tx) => {
        const ref = EQUIPE3.doc(p.uid), s = await tx.get(ref), ant = s.get(`treino.${id2}`) || {};
        tx.update(ref, { [`treino.${id2}`]: { nota: Math.max(r.nota, ant.aprovado ? Number(ant.nota) || 0 : 0), aprovado: r.aprovado || ant.aprovado === true, tentativas: (Number(ant.tentativas) || 0) + 1, em: agora() } });
      });
      return r;
    });
    APRENDIZADO = P4.doc("suporteAprendizado");
    normA = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    aprendizadoSuporte = onSchedule({ schedule: "40 3 * * *", region: REGIAO, timeZone: "America/Sao_Paulo", timeoutSeconds: 540 }, async () => {
      await aprenderComAtendimentos();
    });
    aprenderAgora = chamada("aprenderAgora", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      return aprenderComAtendimentos(`IA SOLUTION (pedido por ${p.nome})`);
    });
    statusAprendizado = chamada("statusAprendizado", async (req) => {
      await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      const s = await APRENDIZADO.get();
      return { ultimaExecucao: s.get("ultimaExecucao") || null, ultimoResultado: s.get("ultimoResultado") || null, total: s.get("total") || { artigos: 0, respostas: 0, macros: 0 } };
    });
  }
});

// ../functions/src/suporteExtra.ts
var suporteExtra_exports = {};
__export(suporteExtra_exports, {
  abrirChamadoSuporte: () => abrirChamadoSuporte,
  encaminharRespostaTecnico: () => encaminharRespostaTecnico,
  encaminharTec: () => encaminharTec,
  enviarCobrancaPessoa: () => enviarCobrancaPessoa,
  enviarTranscricao: () => enviarTranscricao,
  listarEmpresasSuporte: () => listarEmpresasSuporte,
  normOrdem: () => normOrdem,
  ordemSuporte: () => ordemSuporte,
  prioridadeChamado: () => prioridadeChamado,
  procurarChamados: () => procurarChamados
});
async function lerOrdem(tid, protocolo) {
  const ix = await T7(tid).collection("indices").doc("prot_" + protocolo).get();
  const v = ix.exists ? await T7(tid).collection("vendas").doc(String(ix.get("id"))).get() : null;
  if (!v?.exists) throw erro("not-found", `A ordem ${protocolo} n\xE3o foi encontrada na empresa ${codigoEmpresa(tid)}.`);
  return v;
}
async function emailDaPessoa(ch) {
  const m = await T7(ch.get("tid")).collection("membros").doc(ch.get("uid")).get();
  return String(m.get("email") || "");
}
async function encaminharTec(a, ref, msg, msgLimpa, t) {
  if (!t.get("chamadoId")) throw erro("failed-precondition", "Este chamado t\xE9cnico n\xE3o est\xE1 ligado a um atendimento.");
  const ch = await CH2.doc(t.get("chamadoId")).get();
  if (!ch.exists) throw erro("not-found", "Atendimento n\xE3o encontrado.");
  const email = await emailDaPessoa(ch), prot = protFmt2(ch.get("protocolo"));
  let emailEnviado = false, emailErro = null;
  if (!email) emailErro = "A pessoa n\xE3o tem e-mail cadastrado: a resposta foi s\xF3 pelo sistema.";
  else if (!emailLigado()) emailErro = "E-mail autom\xE1tico desligado (Brevo n\xE3o configurado): a resposta foi s\xF3 pelo sistema.";
  else {
    const linhas = msgLimpa.split("\n").map((x) => x.trim()).filter(Boolean), passos = linhas.filter((x) => /^\d+[.)]\s/.test(x)).map((x) => x.replace(/^\d+[.)]\s*/, "")), resto = linhas.filter((x) => !/^\d+[.)]\s/.test(x));
    const corpo = emailSuporte({ ola: `Ol\xE1, ${primeiro3(ch.get("nome"))}!`, texto: [`Temos a resposta da equipe t\xE9cnica para o seu atendimento ${prot}${ch.get("assunto") ? ` (${ch.get("assunto")})` : ""}.`, ...resto], passos, nota: "Se ainda precisar de ajuda, abra o chat do SOLUTION no sistema e informe o protocolo.", assinatura: `Equipe t\xE9cnica DATACON \xB7 ${a.nome}` });
    const r = await enviarEmail(email, `Resposta do seu atendimento ${prot} \xB7 SOLUTION`, corpo, "suporte-resposta-tecnica");
    emailEnviado = r.ok;
    emailErro = r.ok ? null : r.erro || "Falha no envio";
  }
  const nRef = ch.ref.collection("interno").doc("notas");
  await db.runTransaction(async (tx) => {
    const [c2, n, t2] = await Promise.all([tx.get(ch.ref), tx.get(nRef), tx.get(ref)]);
    const aberto = c2.get("status") !== "CONCLUIDO";
    if (aberto) tx.update(ch.ref, { naoLidoUsuario: true, atualizadoEm: agora(), msgs: [...c2.get("msgs") || [], { de: "atendente", t: `Resposta da equipe t\xE9cnica:
${msgLimpa}`, em: agora(), por: assinatura(a) }].slice(-MAX_MSGS2) });
    tx.set(nRef, { itens: [...n.get("itens") || [], { t: `Resposta da equipe t\xE9cnica (${t2.get("numero")}) encaminhada${emailEnviado ? ` por e-mail para ${email}` : " pelo sistema"}${aberto ? " e no chat" : ""}.`, em: agora(), por: assinatura(a), uid: a.uid, acao: true }].slice(-200) });
    tx.update(ref, {
      encaminhado: { em: agora(), por: a.nome, email: emailEnviado ? email : null, texto: msg },
      atualizadoEm: agora(),
      msgs: [...t2.get("msgs") || [], { de: "suporte", t: `Resposta encaminhada para ${ch.get("nome")}${emailEnviado ? ` por e-mail (${email})` : " pelo sistema"}:
${msg}`, em: agora(), por: assinatura(a), uid: a.uid }].slice(-MAX_MSGS2)
    });
    notificar(tx, ch.get("tid"), ch.get("uid"), "CHAMADO_RESPONDIDO", `Resposta do atendimento ${prot}: ${msg.slice(0, 160)}${msg.length > 160 ? "\u2026" : ""}`, ch.id);
  });
  return { ok: true, emailEnviado, emailErro, email: email || null, prazoEstourado: agora() > (Number(t.get("prazoEm")) || Infinity) && !t.get("respondidoTecnicoEm") ? PRAZO_TECNICO : null };
}
var CH2, TEC, T7, MAX_MSGS2, protFmt2, primeiro3, PRIORIDADES, ST_VENDA, normOrdem, tidDoCodigo, protDigitos, resumo, procurarChamados, dadosOrdem, ordemSuporte, textoEmailProtocolo, abrirChamadoSuporte, prioridadeChamado, enviarTranscricao, encaminharRespostaTecnico, enviarCobrancaPessoa, listarEmpresasSuporte;
var init_suporteExtra = __esm({
  "../functions/src/suporteExtra.ts"() {
    "use strict";
    init_idEmpresa2();
    init_contexto();
    init_comum();
    init_auditoria();
    init_valida();
    init_email();
    init_centralSuporte();
    init_suporteMais();
    CH2 = db.collection("suporteChamados");
    TEC = db.collection("chamadosTecnicos");
    T7 = (tid) => db.collection("tenants").doc(tid);
    MAX_MSGS2 = 300;
    protFmt2 = (p) => /^\d{10}$/.test(p || "") ? `${p.slice(0, 4)}.${p.slice(4)}` : p || "(sem protocolo)";
    primeiro3 = (n) => String(n || "").trim().split(/\s+/)[0] || "";
    PRIORIDADES = ["BAIXA", "NORMAL", "ALTA", "URGENTE"];
    ST_VENDA = { ORCAMENTO: "Or\xE7amento", DESCONTO_PENDENTE: "Desconto pendente", AGUARDANDO_PAGAMENTO: "Aguardando pagamento", PARCIAL: "Pagamento parcial", PAGA: "Paga", CANCELADA: "Cancelada", PERDIDA: "Perdida", DEVOLVIDA: "Devolvida" };
    normOrdem = (x) => {
      const m = String(x || "").toUpperCase().match(/(?:VEN[\s-]*)?(\d{1,6})\b/);
      return m ? `VEN-${m[1].padStart(6, "0")}` : "";
    };
    tidDoCodigo = (c) => {
      const n = Number(soDigitos(c));
      return n > 1e3 ? `TENANT-${String(n - 1e3).padStart(4, "0")}` : "";
    };
    protDigitos = (q) => {
      const d = soDigitos(q);
      return d.length === 10 && /^\d{4}[.\s-]?\d{6}$/.test(q.trim()) ? d : "";
    };
    resumo = (x) => ({
      id: x.id,
      protocolo: x.get("protocolo"),
      nome: x.get("nome"),
      papel: x.get("papel"),
      empresaNome: x.get("empresaNome"),
      empresaCodigo: x.get("empresaCodigo") || codigoEmpresa(x.get("tid")),
      lojaNome: x.get("lojaNome") || null,
      assunto: x.get("assunto"),
      categoria: x.get("categoria"),
      status: x.get("status"),
      prioridade: x.get("prioridade") || "NORMAL",
      criadoEm: x.get("criadoEm"),
      atualizadoEm: x.get("atualizadoEm"),
      atendente: x.get("atendente")?.nome || null,
      ordemProtocolo: x.get("ordemProtocolo") || null,
      tecnicoNumero: x.get("tecnicoNumero") || null,
      nota: x.get("avaliacao")?.nota || null,
      motivo: x.get("motivoConclusao") || null
    });
    procurarChamados = chamada("procurarChamados", async (req) => {
      await atendente(req);
      const q = texto(req.data?.q, 80).trim();
      if (q.length < 2) throw erro("invalid-argument", "Digite pelo menos 2 letras ou n\xFAmeros.");
      const vistos2 = /* @__PURE__ */ new Map(), add = (s) => s.docs.forEach((d) => vistos2.set(d.id, d));
      const dig = soDigitos(q), prot = protDigitos(q), tecs = [];
      if (prot) add(await CH2.where("protocolo", "==", prot).limit(5).get());
      else if (/^tec/i.test(q) && dig) {
        const num = `TEC-${dig.padStart(5, "0")}`, t = await TEC.where("numero", "==", num).limit(1).get();
        t.docs.forEach((x) => tecs.push({ id: x.id, numero: x.get("numero"), assunto: x.get("assunto"), status: x.get("status"), protocolo: x.get("protocolo") || null, chamadoId: x.get("chamadoId") || null }));
        for (const x of t.docs) if (x.get("chamadoId")) {
          const c = await CH2.doc(x.get("chamadoId")).get();
          if (c.exists) vistos2.set(c.id, c);
        }
      } else if (/^ven/i.test(q) || /^\d{1,6}$/.test(q) && !/^\d{4,5}$/.test(q)) add(await CH2.where("ordemProtocolo", "==", normOrdem(q)).limit(50).get());
      else if (/^\d{4,5}$/.test(q)) {
        add(await CH2.where("empresaCodigo", "==", q).limit(100).get());
        add(await CH2.where("ordemProtocolo", "==", normOrdem(q)).limit(20).get());
      }
      if (!vistos2.size && !tecs.length) {
        const k = q.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
        const r = await CH2.orderBy("atualizadoEm", "desc").limit(800).select("protocolo", "nome", "papel", "empresaNome", "empresaCodigo", "tid", "lojaNome", "assunto", "categoria", "status", "prioridade", "criadoEm", "atualizadoEm", "atendente", "ordemProtocolo", "tecnicoNumero", "avaliacao", "motivoConclusao", "etiquetas").get();
        r.docs.filter((d) => `${d.get("nome")} ${d.get("empresaNome")} ${d.get("lojaNome") || ""} ${d.get("assunto")} ${d.get("atendente")?.nome || ""} ${(d.get("etiquetas") || []).join(" ")}`.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(k)).slice(0, 100).forEach((d) => vistos2.set(d.id, d));
      }
      return { itens: [...vistos2.values()].map(resumo).sort((a, b) => b.atualizadoEm - a.atualizadoEm), tecnicos: tecs };
    });
    dadosOrdem = (v) => ({
      id: v.id,
      protocolo: v.get("protocolo"),
      tipo: v.get("tipo"),
      status: v.get("status"),
      statusNome: ST_VENDA[v.get("status")] || v.get("status"),
      lojaId: v.get("lojaId"),
      lojaNome: v.get("lojaNome") || "",
      vendedorUid: v.get("vendedorUid") || null,
      vendedorNome: v.get("vendedorNome") || "",
      gerenteNome: v.get("gerenteNome") || "",
      // cliente: só o primeiro nome e o CPF mascarado (LGPD)
      cliente: v.get("clienteNome") ? `${primeiro3(v.get("clienteNome"))}${v.get("clienteCpfMasc") ? ` \xB7 CPF ${v.get("clienteCpfMasc")}` : ""}` : "",
      itens: (v.get("itens") || []).map((i) => ({ descricao: i.descricao, codigo: i.codigo, imei: i.imei || null, qtd: i.qtd, total: i.total })),
      subtotal: v.get("subtotal") || 0,
      descontoTotal: v.get("descontoTotal") || 0,
      total: v.get("total") || 0,
      valorPago: v.get("valorPago") || 0,
      pagamentos: (v.get("pagamentos") || []).map((p) => ({ forma: p.forma, valor: p.valor, parcelas: p.parcelas || 1, em: p.em, por: p.confirmadoPor || "", tipo: p.tipoConfirmacao || "" })),
      criadoEm: v.get("criadoEm"),
      pagaEm: v.get("pagaEm") || null,
      canceladaEm: v.get("canceladaEm") || null,
      historico: (v.get("historico") || []).slice(-12).map((h) => ({ evento: h.evento, em: h.em, por: h.por, obs: h.obs || null }))
    });
    ordemSuporte = chamada("ordemSuporte", async (req) => {
      const a = await atendente(req), d = req.data || {};
      const ch = d.id ? await CH2.doc(String(d.id)).get() : null;
      if (ch && !ch.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
      if (ch && ch.get("status") === "CONCLUIDO") throw erro("failed-precondition", "Este atendimento j\xE1 foi conclu\xEDdo. Para consultar a ordem, abra um atendimento novo.");
      const tid = ch ? String(ch.get("tid")) : tidDoCodigo(String(d.codigo || ""));
      const protocolo = normOrdem(d.protocolo || ch?.get("ordemProtocolo"));
      if (!tid) throw erro("invalid-argument", "Informe o c\xF3digo da empresa.");
      if (!protocolo) throw erro("invalid-argument", "Informe o n\xFAmero da ordem (ex.: VEN-000123).");
      const v = await lerOrdem(tid, protocolo);
      const outros = await CH2.where("ordemProtocolo", "==", protocolo).limit(20).get();
      await db.runTransaction(async (tx) => {
        const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
        aT.registrar({ operacao: "SOLUTION consultou uma ordem", uid: a.uid, nome: `${a.nome} (SOLUTION)`, papel: "PLATAFORMA", alvo: protocolo, protocolo, motivo: ch ? `Atendimento ${protFmt2(ch.get("protocolo"))}` : "Atendimento do SOLUTION" });
        if (ch && d.vincular) tx.update(ch.ref, { ordemProtocolo: protocolo, ordemId: v.id });
        aT.fechar();
      });
      const ordem = ch ? dadosOrdem(v) : { id: v.id, protocolo: v.get("protocolo"), status: v.get("status"), statusNome: ST_VENDA[v.get("status")] || v.get("status"), lojaNome: v.get("lojaNome") || "", vendedorUid: v.get("vendedorUid") || null, vendedorNome: v.get("vendedorNome") || "" };
      return { ordem, empresaCodigo: codigoEmpresa(tid), chamados: ch ? outros.docs.filter((x) => x.get("tid") === tid && x.id !== ch.id).map(resumo) : [] };
    });
    textoEmailProtocolo = (nome, protocolo, assunto, ordem, msg, atendenteNome) => `Ol\xE1, ${primeiro3(nome)}!

O SOLUTION abriu um atendimento para voc\xEA.

Protocolo: ${protFmt2(protocolo)}
Assunto: ${assunto}${ordem ? `
Ordem: ${ordem}` : ""}
Atendente: ${primeiro3(atendenteNome)}

Mensagem:
${msg}

Para responder, entre no DATACON e toque no bot\xE3o de atendimento (o bal\xE3o no canto da tela): a conversa j\xE1 est\xE1 aberta l\xE1.

SOLUTION`;
    abrirChamadoSuporte = chamada("abrirChamadoSuporte", async (req) => {
      const a = await atendente(req), d = req.data || {};
      const tid = String(d.tid || "") || tidDoCodigo(String(d.codigo || "")), uid = String(d.uid || ""), assunto = texto(d.assunto, 120), msg = texto(d.texto, 4e3);
      if (!tid || !uid) throw erro("invalid-argument", "Escolha a empresa e a pessoa.");
      if (assunto.length < 3 || msg.length < 3) throw erro("invalid-argument", "Escreva o assunto e a mensagem.");
      const [t, m] = await Promise.all([T7(tid).get(), T7(tid).collection("membros").doc(uid).get()]);
      if (!t.exists || !m.exists) throw erro("not-found", "Pessoa n\xE3o encontrada nesta empresa.");
      const ordem = d.ordem ? normOrdem(d.ordem) : "", v = ordem ? await lerOrdem(tid, ordem) : null;
      const ano = new Date(agora() - 3 * 36e5).getUTCFullYear(), ref = CH2.doc(), cont = db.collection("plataforma").doc("contadores");
      const nome = String(m.get("nome") || ""), email = String(m.get("email") || "");
      const protocolo = await db.runTransaction(async (tx) => {
        const k = await tx.get(cont), n = (Number(k.get(`suporte_${ano}`)) || 0) + 1, p = `${ano}${String(n).padStart(6, "0")}`;
        const aP = await prepararAuditoria(db, tx, "plataforma"), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
        tx.set(cont, { [`suporte_${ano}`]: n }, { merge: true });
        const msgs = [
          { de: "atendente", t: `Ol\xE1, ${primeiro3(nome)}! Aqui \xE9 ${primeiro3(a.nome)}, do SOLUTION. Abri este atendimento para voc\xEA (protocolo ${protFmt2(p)})${ordem ? `, sobre a ordem ${ordem}` : ""}.`, em: agora(), por: assinatura(a), auto: true },
          { de: "atendente", t: msg, em: agora() + 1, por: assinatura(a) }
        ];
        tx.create(ref, {
          protocolo: p,
          tid,
          empresaCodigo: codigoEmpresa(tid),
          empresaNome: t.get("nome") || "",
          origemChat: true,
          abertoPeloSuporte: true,
          lojaId: v?.get("lojaId") || null,
          lojaNome: v?.get("lojaNome") || null,
          uid,
          nome,
          papel: m.get("papel") || "",
          categoria: d.categoria || "OUTRO",
          assunto,
          referencia: ordem || null,
          ordemProtocolo: ordem || null,
          ordemId: v?.id || null,
          prioridade: PRIORIDADES.includes(d.prioridade) ? d.prioridade : "NORMAL",
          status: "HUMANO",
          msgs,
          criadoEm: agora(),
          atualizadoEm: agora(),
          encaminhadoEm: agora(),
          assumidoEm: agora(),
          primeiraRespostaEm: agora(),
          respondidoEm: agora(),
          atendente: { uid: a.uid, nome: a.nome, matricula: a.matricula, em: agora() },
          naoLidoEquipe: false,
          naoLidoUsuario: true,
          prazoRespostaMin: 48 * 60
        });
        notificar(tx, tid, uid, "CHAMADO_RESPONDIDO", `O SOLUTION abriu o atendimento ${protFmt2(p)} para voc\xEA: ${assunto}. Responda pelo chat.`, ref.id);
        aP.registrar({ operacao: "Chamado aberto pelo suporte", uid: a.uid, nome: a.nome, papel: a.papel, alvo: p, depois: { empresa: t.get("nome"), pessoa: nome, assunto, ordem: ordem || null } });
        aT.registrar({ operacao: "SOLUTION abriu um atendimento", uid: a.uid, nome: `${a.nome} (SOLUTION)`, papel: "PLATAFORMA", alvo: uid, protocolo: ordem || void 0, motivo: `Protocolo ${protFmt2(p)}: ${assunto}` });
        aP.fechar();
        aT.fechar();
        return p;
      });
      let emailEnviado = false, emailErro = null;
      if (d.enviarEmail !== false) {
        if (!email) emailErro = "A pessoa n\xE3o tem e-mail cadastrado (o aviso foi s\xF3 no sistema).";
        else if (!emailLigado()) emailErro = "E-mail autom\xE1tico desligado (Brevo n\xE3o configurado).";
        else {
          const r = await enviarEmail(email, `SOLUTION \xB7 protocolo ${protFmt2(protocolo)}`, textoEmailProtocolo(nome, protocolo, assunto, ordem, msg, a.nome), "suporte-protocolo");
          emailEnviado = r.ok;
          emailErro = r.ok ? null : r.erro || "Falha no envio";
        }
      }
      return { id: ref.id, protocolo, emailEnviado, emailErro, email: email || null };
    });
    prioridadeChamado = chamada("prioridadeChamado", async (req) => {
      const a = await atendente(req), d = req.data || {}, p = String(d.prioridade || "");
      if (!PRIORIDADES.includes(p)) throw erro("invalid-argument", "Prioridade inv\xE1lida.");
      const ref = CH2.doc(String(d.id || "")), nRef = ref.collection("interno").doc("notas");
      await db.runTransaction(async (tx) => {
        const [s, n] = await Promise.all([tx.get(ref), tx.get(nRef)]);
        if (!s.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
        if ((s.get("prioridade") || "NORMAL") === p) return;
        tx.update(ref, { prioridade: p });
        tx.set(nRef, { itens: [...n.get("itens") || [], { t: `Prioridade alterada de ${s.get("prioridade") || "NORMAL"} para ${p}`, em: agora(), por: assinatura(a), uid: a.uid, acao: true }].slice(-200) });
      });
      return { ok: true };
    });
    enviarTranscricao = chamada("enviarTranscricao", async (req) => {
      const a = await atendente(req), s = await CH2.doc(String(req.data?.id || "")).get();
      if (!s.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
      const email = await emailDaPessoa(s);
      if (!email) throw erro("failed-precondition", "A pessoa n\xE3o tem e-mail cadastrado.");
      if (!emailLigado()) throw erro("failed-precondition", "E-mail autom\xE1tico desligado (Brevo n\xE3o configurado).");
      const dt = (ms2) => new Date(ms2 - 3 * 36e5).toISOString().slice(0, 16).replace("T", " ").replace(/^(\d{4})-(\d\d)-(\d\d)/, "$3/$2/$1");
      const linhas = (s.get("msgs") || []).filter((m) => m.de !== "interno").map((m) => `[${dt(Number(m.em))}] ${m.de === "user" ? s.get("nome") : m.de === "bot" ? "Assistente DATACON" : String(m.por || "SOLUTION").replace(/ · .*$/, " (SOLUTION)")}:
${m.t}${m.arquivo ? ` [arquivo: ${m.arquivo.nome}]` : ""}`);
      const corpo = `Ol\xE1, ${primeiro3(s.get("nome"))}!

Segue a c\xF3pia do seu atendimento no SOLUTION.

Protocolo: ${protFmt2(s.get("protocolo"))}
Assunto: ${s.get("assunto")}${s.get("ordemProtocolo") ? `
Ordem: ${s.get("ordemProtocolo")}` : ""}
Aberto em: ${dt(s.get("criadoEm"))}
Situa\xE7\xE3o: ${s.get("status") === "CONCLUIDO" ? "Conclu\xEDdo" : "Em atendimento"}

\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
${linhas.join("\n\n")}
\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

SOLUTION`;
      const r = await enviarEmail(email, `C\xF3pia do atendimento ${protFmt2(s.get("protocolo"))} \xB7 SOLUTION`, corpo.slice(0, 9e4), "suporte-transcricao");
      if (!r.ok) throw erro("failed-precondition", `N\xE3o foi poss\xEDvel enviar o e-mail: ${r.erro || "falha"}`);
      const nRef = s.ref.collection("interno").doc("notas");
      await db.runTransaction(async (tx) => {
        const n = await tx.get(nRef);
        tx.set(nRef, { itens: [...n.get("itens") || [], { t: `C\xF3pia da conversa enviada por e-mail para ${email}`, em: agora(), por: assinatura(a), uid: a.uid, acao: true }].slice(-200) });
        tx.update(s.ref, { transcricaoEnviadaEm: agora() });
      });
      return { ok: true, email };
    });
    encaminharRespostaTecnico = chamada("encaminharRespostaTecnico", async (req) => {
      const a = await atendente(req), d = req.data || {}, ref = TEC.doc(String(d.id || "")), msg = texto(d.texto, 4e3);
      if (msg.length < 3) throw erro("invalid-argument", "Escreva a resposta para a pessoa.");
      const msgLimpa = msg.replace(/^\s*\|?\s*-{3,}.*$/gm, "").replace(/^\s*\|(.+)\|\s*$/gm, (_x, l) => l.split("|").map((y) => y.trim()).filter(Boolean).join(" \xB7 ")).replace(/^#{1,6}\s*/gm, "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/^>\s?/gm, "").replace(/\n{3,}/g, "\n\n").trim();
      const t = await ref.get();
      if (!t.exists) throw erro("not-found", "Chamado t\xE9cnico n\xE3o encontrado.");
      if (a.papel !== "OWNER" && t.get("criadoPor")?.uid !== a.uid) throw erro("permission-denied", "Quem encaminha \xE9 o atendente que abriu o chamado t\xE9cnico (ou o Admin Master).");
      return encaminharTec(a, ref, msg, msgLimpa, t);
    });
    enviarCobrancaPessoa = chamada("enviarCobrancaPessoa", async (req) => {
      const a = await atendente(req), d = req.data || {}, tid = String(d.tid || ""), uid = String(d.uid || "");
      const m = await T7(tid).collection("membros").doc(uid).get();
      if (!m.exists) throw erro("not-found", "Pessoa n\xE3o encontrada nesta empresa.");
      if (!["ADMIN", "GERENTE"].includes(String(m.get("papel")))) throw erro("permission-denied", "Assuntos de mensalidade s\xF3 podem ser tratados com o administrador ou o gerente da empresa.");
      const { financeiroEmpresa: financeiroEmpresa2 } = await Promise.resolve().then(() => (init_suporteMais(), suporteMais_exports));
      const f = await financeiroEmpresa2(tid), abertas = f?.abertas || [];
      if (!abertas.length) throw erro("failed-precondition", "A empresa n\xE3o tem mensalidade em aberto.");
      const email = String(m.get("email") || ""), nome = String(m.get("nome") || "");
      const brl5 = (v) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
      const dt = (ms2) => new Date(ms2 - 3 * 36e5).toISOString().slice(0, 10).split("-").reverse().join("/");
      const total2 = abertas.reduce((s, x) => s + (Number(x.valor) || 0), 0);
      const corpo = `Ol\xE1, ${primeiro3(nome)}!

Consta em aberto na ${String((await T7(tid).get()).get("nome") || "sua empresa")} (c\xF3digo ${codigoEmpresa(tid)}):

${abertas.map((x) => `\u2022 ${x.descricao}: ${brl5(x.valor)}, vencimento ${dt(x.vencimento)}${x.diasAtraso ? ` (${x.diasAtraso} dia(s) de atraso)` : ""}`).join("\n")}

Total: ${brl5(total2)}

Assim que o pagamento for confirmado, a baixa \xE9 feita na hora. D\xFAvidas: chat do SOLUTION, dentro do sistema.

${primeiro3(a.nome)} \xB7 SOLUTION`;
      let ok = false, motivo = null;
      if (!email) motivo = "A pessoa n\xE3o tem e-mail cadastrado: o aviso foi s\xF3 no sistema.";
      else if (!emailLigado()) motivo = "E-mail autom\xE1tico desligado (Brevo n\xE3o configurado): o aviso foi s\xF3 no sistema.";
      else {
        const r = await enviarEmail(email, "Mensalidade do DATACON em aberto", corpo, "suporte-cobranca");
        ok = r.ok;
        motivo = r.ok ? null : r.erro || "Falha no envio";
      }
      await db.runTransaction(async (tx) => {
        const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
        notificar(tx, tid, uid, "SITUACAO_EMPRESA", `Mensalidade do DATACON em aberto: ${brl5(total2)}. Regularize para evitar bloqueios.`);
        aT.registrar({ operacao: "SOLUTION enviou a cobran\xE7a da mensalidade", uid: a.uid, nome: `${a.nome} (SOLUTION)`, papel: "PLATAFORMA", alvo: uid, motivo: `${abertas.length} mensalidade(s), ${brl5(total2)}` });
        aT.fechar();
      });
      return { ok: true, emailEnviado: ok, email: email || null, aviso: motivo, texto: corpo, telefone: soDigitos(m.get("telefone") || "") };
    });
    listarEmpresasSuporte = chamada("listarEmpresasSuporte", async (req) => {
      await atendente(req);
      const P8 = db.collection("plataforma");
      const [es, cobs] = await Promise.all([P8.doc("registro").collection("empresas").limit(1e3).get(), db.collection("cobrancas").where("situacao", "==", "ABERTA").limit(2e3).get()]);
      const atraso = /* @__PURE__ */ new Map();
      for (const c of cobs.docs) {
        if (Number(c.get("vencimento")) >= agora()) continue;
        const x = atraso.get(c.get("tid")) || { valor: 0, dias: 0, qtd: 0 };
        x.valor += Number(c.get("valor")) || 0;
        x.qtd++;
        x.dias = Math.max(x.dias, Math.floor((agora() - Number(c.get("vencimento"))) / 864e5));
        atraso.set(c.get("tid"), x);
      }
      const ts = await Promise.all(es.docs.map((e) => T7(e.id).get()));
      const itens = es.docs.map((e, i) => {
        const t = ts[i];
        if (!t.exists) return null;
        const at = atraso.get(e.id);
        return {
          tid: e.id,
          idEmpresa: t.get("idEmpresa") || e.get("idEmpresa") || "",
          codigo: t.get("codigo") || codigoEmpresa(e.id),
          nome: String(t.get("nome") || e.get("nomeFantasia") || ""),
          razaoSocial: e.get("razaoSocial") || "",
          cnpj: e.get("cnpj") || "",
          cidade: [e.get("cidade"), e.get("uf")].filter(Boolean).join("/"),
          situacao: t.get("situacao") || "ATIVA",
          situacaoMotivo: e.get("situacaoMotivo") || "",
          vendasBloqueadas: !!t.get("bloqueioVendas")?.ativo,
          bloqueioMotivo: t.get("bloqueioVendas")?.motivo || "",
          plano: e.get("plano") || null,
          assinatura: e.get("assinatura")?.situacao || null,
          valorMensal: Number(e.get("assinatura")?.valor) || 0,
          responsavel: e.get("responsavelNome") || "",
          telefone: soDigitos(e.get("responsavelTelefone") || ""),
          emAtraso: at ? Math.round(at.valor * 100) / 100 : 0,
          diasAtraso: at?.dias || 0,
          qtdAtraso: at?.qtd || 0,
          criadoEm: e.get("criadoEm") || null,
          email: e.get("responsavelEmail") || "",
          qtdLojas: Number(e.get("qtdLojas")) || 0,
          qtdUsuarios: Number(e.get("qtdUsuarios")) || 0,
          demo: e.get("demo") === true,
          bloqueioCodigo: e.get("bloqueioCodigo") || "",
          nexumPay: !!e.get("nexumPayMatricula"),
          nexumPayMatricula: e.get("nexumPayMatricula") || "",
          nexumPayUltimoPagamento: e.get("nexumPayUltimoPagamento") || null,
          diaVencimento: Number(e.get("assinatura")?.diaVencimento) || null
        };
      }).filter(Boolean);
      for (const x of itens) if (x && !x.idEmpresa) x.idEmpresa = await garantirIdEmpresa(x.tid).catch(() => "");
      return { itens: itens.filter(Boolean).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo))) };
    });
  }
});

// ../functions/src/tecnicoFerramentas.ts
var tecnicoFerramentas_exports = {};
__export(tecnicoFerramentas_exports, {
  acaoTecnicaEmail: () => acaoTecnicaEmail,
  artigoDaSolucao: () => artigoDaSolucao,
  corrigirDiagnostico: () => corrigirDiagnostico,
  definirManutencao: () => definirManutencao,
  diagnosticarUsuario: () => diagnosticarUsuario,
  diagnosticoParaIA: () => diagnosticoParaIA,
  salvarModeloTecnico: () => salvarModeloTecnico
});
import { createHash as createHash2 } from "node:crypto";
async function alvo(chamadoId) {
  const ch = await CH3.doc(String(chamadoId || "")).get();
  if (!ch.exists) throw erro("not-found", "Atendimento n\xE3o encontrado.");
  return { ch, tid: String(ch.get("tid")), uid: String(ch.get("uid")) };
}
async function diagnosticar(tid, uid) {
  const itens = [], add = (i) => itens.push(i);
  const [u, m, t, seg2, erros] = await Promise.all([
    auth2.getUser(uid).catch(() => null),
    T8(tid).collection("membros").doc(uid).get(),
    T8(tid).get(),
    db.collection("segredos2fa").doc(uid).get(),
    db.collection("plataforma").doc("tecnico").collection("erros").where("uid", "==", uid).limit(40).get().catch(() => null)
  ]);
  if (!u) add({ id: "conta", status: "erro", titulo: "Conta de acesso", detalhe: "A conta de login n\xE3o existe. O administrador precisa cadastrar a pessoa de novo." });
  else {
    add(u.disabled ? { id: "conta", status: "erro", titulo: "Conta de acesso", detalhe: "A conta est\xE1 desativada: a pessoa n\xE3o consegue entrar.", correcao: "reativarConta", rotuloCorrecao: "Reativar a conta" } : { id: "conta", status: "ok", titulo: "Conta de acesso", detalhe: `Ativa. \xDAltimo acesso: ${quando(u.metadata.lastSignInTime || u.metadata.lastRefreshTime)}.` });
    const cl = u.customClaims || {};
    if (cl.plat) add({ id: "claims", status: "ok", titulo: "Empresa no acesso", detalhe: "Conta da plataforma (Admin Master ou SOLUTION)." });
    else if (cl.tid && cl.tid !== tid) add({ id: "claims", status: "alerta", titulo: "Empresa no acesso", detalhe: "O login est\xE1 ligado a outra empresa. Na pr\xF3xima entrada ela escolhe a empresa, ou corrija agora.", correcao: "revalidarAcesso", rotuloCorrecao: "Ligar o acesso a esta empresa" });
    else add({ id: "claims", status: "ok", titulo: "Empresa no acesso", detalhe: cl.tid ? "Login ligado a esta empresa." : "A empresa \xE9 escolhida na entrada." });
    if (!u.email || String(u.email).endsWith("@cpf.datacon.app")) add({ id: "email", status: "alerta", titulo: "E-mail", detalhe: "Login pelo CPF: o link de senha nova e o QR Code v\xE3o para o e-mail do cadastro na empresa. Sem e-mail no cadastro, o administrador da empresa cadastra antes." });
  }
  if (!m.exists) add({ id: "membro", status: "erro", titulo: "Cadastro na empresa", detalhe: "A pessoa n\xE3o est\xE1 mais na equipe desta empresa. S\xF3 o administrador cadastra de novo." });
  else {
    const st = String(m.get("status"));
    add(st === "ATIVO" && !m.get("suspensoPlataforma") ? { id: "membro", status: "ok", titulo: "Cadastro na empresa", detalhe: `${NOME_PAPEL3[m.get("papel")] || m.get("papel")} \xB7 ativo.` } : { id: "membro", status: "erro", titulo: "Cadastro na empresa", detalhe: m.get("suspensoPlataforma") ? "Suspenso pelo suporte (bloqueio da plataforma). Libere em Empresas e bloqueios." : `Situa\xE7\xE3o: ${st}. Quem desbloqueia \xE9 o administrador da empresa.` });
    if (!m.get("matricula")) add({ id: "matricula", status: "alerta", titulo: "Matr\xEDcula", detalhe: "Sem matr\xEDcula: a pessoa n\xE3o entra pelo n\xFAmero da matr\xEDcula.", correcao: "matricula", rotuloCorrecao: "Gerar a matr\xEDcula" });
    else add({ id: "matricula", status: "ok", titulo: "Matr\xEDcula", detalhe: String(m.get("matricula")) });
    const ids = m.get("lojas") || [], todas = ["ADMIN", "FINANCEIRO", "SUPORTE_INT"].includes(m.get("papel"));
    if (!todas) {
      const ls = await Promise.all(ids.slice(0, 20).map((id2) => T8(tid).collection("lojas").doc(id2).get()));
      const ativas = ls.filter((l) => l.exists && l.get("situacao") === "ATIVA" && !l.get("suspensaPlataforma"));
      add(!ids.length ? { id: "lojas", status: "erro", titulo: "Lojas liberadas", detalhe: "Nenhuma loja liberada para a pessoa. O administrador precisa marcar a loja no cadastro dela." } : !ativas.length ? { id: "lojas", status: "erro", titulo: "Lojas liberadas", detalhe: "As lojas da pessoa est\xE3o desativadas ou bloqueadas." } : { id: "lojas", status: "ok", titulo: "Lojas liberadas", detalhe: ativas.map((l) => l.get("nome")).join(", ") });
    }
    const cpf = String(m.get("cpf") || "").replace(/\D/g, "");
    if (cpf) {
      const tn = await T8(tid).collection("tentativasCaixa").doc(sha(cpf)).get();
      if ((Number(tn.get("erros")) || 0) >= 5 && agora() - (Number(tn.get("em")) || 0) < 15 * 6e4) add({ id: "caixaTentativas", status: "erro", titulo: "Entrada no caixa", detalhe: "Bloqueada por muitas senhas erradas (15 minutos).", correcao: "desbloquearCaixa", rotuloCorrecao: "Desbloquear agora" });
      else if (Number(tn.get("erros")) > 0) add({ id: "caixaTentativas", status: "alerta", titulo: "Entrada no caixa", detalhe: `${tn.get("erros")} senha(s) errada(s) recentes.`, correcao: "desbloquearCaixa", rotuloCorrecao: "Zerar as tentativas" });
    }
    const cxs = await T8(tid).collection("caixas").where("operadorUid", "==", uid).where("status", "==", "ABERTO").limit(5).get().catch(() => null);
    const velhos = (cxs?.docs || []).filter((c) => agora() - (Number(c.get("abertoEm")) || 0) > 14 * HORA);
    if (velhos.length) add({ id: "caixaAberto", status: "alerta", titulo: "Caixa esquecido aberto", detalhe: `${velhos.map((c) => `${c.get("codigo")} (${c.get("lojaNome")})`).join(", ")} aberto h\xE1 mais de 14 horas. O gerente fecha pelo DATACON Gestor ou pelo caixa.` });
  }
  if (seg2.exists && seg2.get("ativo")) {
    const bloq = Number(seg2.get("bloqueadoAte")) > agora(), pend = seg2.get("pendente");
    add(bloq ? { id: "autenticador", status: "erro", titulo: "Google Autenticador", detalhe: "Bloqueado por c\xF3digos errados. Confira se a hora do celular est\xE1 autom\xE1tica.", correcao: "desbloquearAutenticador", rotuloCorrecao: "Desbloquear" } : Number(seg2.get("falhas")) > 0 ? { id: "autenticador", status: "alerta", titulo: "Google Autenticador", detalhe: `${seg2.get("falhas")} c\xF3digo(s) errado(s). Hora do celular errada \xE9 a causa mais comum.`, correcao: "desbloquearAutenticador", rotuloCorrecao: "Zerar os erros" } : { id: "autenticador", status: "ok", titulo: "Google Autenticador", detalhe: pend && Number(pend.expira) > agora() ? "Ativo, com QR Code novo enviado aguardando o primeiro uso." : "Ativo e sem erros." });
  }
  if (!t.exists) add({ id: "empresa", status: "erro", titulo: "Empresa", detalhe: "Empresa n\xE3o encontrada." });
  else {
    add(t.get("situacao") === "ATIVA" ? { id: "empresa", status: "ok", titulo: "Empresa", detalhe: `${t.get("nome")} \xB7 ativa.` } : { id: "empresa", status: "erro", titulo: "Empresa", detalhe: `${t.get("nome")} \xB7 ${t.get("situacao")}: ningu\xE9m da empresa usa o sistema at\xE9 regularizar.` });
    if (t.get("bloqueioVendas")?.ativo) add({ id: "vendas", status: "erro", titulo: "Vendas da empresa", detalhe: `Vendas bloqueadas pela plataforma${t.get("bloqueioVendas").motivo ? ` (${t.get("bloqueioVendas").motivo})` : ""}. Geralmente \xE9 mensalidade em atraso.` });
  }
  const recentes = (erros?.docs || []).map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.resolvido && agora() - (Number(x.em) || 0) < 48 * HORA).sort((a, b) => b.em - a.em);
  if (recentes.length) {
    const por = /* @__PURE__ */ new Map();
    recentes.forEach((x) => por.set(x.funcao, (por.get(x.funcao) || 0) + 1));
    const passageiro = recentes.every((x) => /contention|ABORTED|409|DEADLINE|timeout|ETIMEDOUT|UNAVAILABLE|503/i.test(String(x.mensagem || "")));
    add({
      id: "erros",
      status: passageiro ? "alerta" : recentes.length >= 3 ? "erro" : "alerta",
      titulo: "Erros do sistema (48 h)",
      detalhe: `${[...por.entries()].map(([f, n]) => `${f}: ${n}x`).join(" \xB7 ")}. \xDAltimo \xE0s ${quando(recentes[0].em)}: ${explicarErro(String(recentes[0].mensagem || ""))}`,
      correcao: "resolverErros",
      rotuloCorrecao: "Marcar como resolvido"
    });
  } else add({ id: "erros", status: "ok", titulo: "Erros do sistema (48 h)", detalhe: "Nenhum erro do servidor registrado para esta pessoa." });
  const nErro = itens.filter((i) => i.status === "erro").length, nAl = itens.filter((i) => i.status === "alerta").length;
  return { itens, resumo: nErro ? `${nErro} problema(s) e ${nAl} alerta(s) encontrados.` : nAl ? `Sem problemas graves; ${nAl} alerta(s).` : "Tudo certo com a conta e o acesso desta pessoa." };
}
async function salvarDiagnostico(ch, d, por) {
  const diag = { em: agora(), por, resumo: d.resumo, itens: d.itens };
  await ch.ref.update({ diagnostico: diag }).catch(() => null);
  if (ch.get("tecnicoId")) await TEC2.doc(String(ch.get("tecnicoId"))).update({ diagnostico: diag }).catch(() => null);
  return diag;
}
async function diagnosticoParaIA(ch) {
  const d = await diagnosticar(String(ch.get("tid")), String(ch.get("uid")));
  return { em: agora(), por: "Rob\xF4 (autom\xE1tico)", resumo: d.resumo, itens: d.itens };
}
function explicarErro(m) {
  if (/contention|ABORTED|409/i.test(m)) return "duas opera\xE7\xF5es gravaram a mesma informa\xE7\xE3o ao mesmo tempo. Passageiro: o servidor j\xE1 tenta de novo sozinho.";
  if (/permission|PERMISSION_DENIED|403/i.test(m)) return "falta de permiss\xE3o no banco de dados.";
  if (/index/i.test(m)) return "falta um \xEDndice no banco de dados.";
  if (/DEADLINE|timeout|ETIMEDOUT|UNAVAILABLE|503/i.test(m)) return "demora ou queda moment\xE2nea de um servi\xE7o. Passageiro.";
  if (/quota|RESOURCE_EXHAUSTED|429/i.test(m)) return "limite de uso atingido no momento.";
  return m.slice(0, 160);
}
var CH3, TEC2, T8, HORA, NOME_PAPEL3, PORTAL, RAIZ, sha, protFmt3, quando, diagnosticarUsuario, corrigirDiagnostico, acaoTecnicaEmail, MODELOS, salvarModeloTecnico, artigoDaSolucao, definirManutencao;
var init_tecnicoFerramentas = __esm({
  "../functions/src/tecnicoFerramentas.ts"() {
    "use strict";
    init_firestore();
    init_contexto();
    init_comum();
    init_auditoria();
    init_valida();
    init_centralSuporte();
    init_email();
    init_matriculas();
    CH3 = db.collection("suporteChamados");
    TEC2 = db.collection("chamadosTecnicos");
    T8 = (tid) => db.collection("tenants").doc(tid);
    HORA = 36e5;
    NOME_PAPEL3 = { ADMIN: "Administrador", GERENTE: "Gerente", VENDEDOR: "Vendedor", CAIXA: "Caixa", FINANCEIRO: "Financeiro", SUPORTE_INT: "Suporte interno" };
    PORTAL = { ADMIN: "administrador", FINANCEIRO: "administrador", SUPORTE_INT: "administrador", GERENTE: "gerente-datacon", VENDEDOR: "vendedor-datacon", CAIXA: "datacon-caixa" };
    RAIZ = () => {
      try {
        return new URL(APP_URL.value()).origin + "/";
      } catch {
        return "https://nexumrh.github.io/";
      }
    };
    sha = (x) => createHash2("sha256").update(x).digest("hex");
    protFmt3 = (p) => /^\d{10}$/.test(p || "") ? `${p.slice(0, 4)}.${p.slice(4)}` : p || "";
    quando = (v) => {
      if (!v) return "nunca entrou";
      const n = Number(v), d = new Date(Number.isFinite(n) && n > 1e11 ? n : String(v));
      return isNaN(d.getTime()) ? "n\xE3o informado" : d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    };
    diagnosticarUsuario = chamada("diagnosticarUsuario", async (req) => {
      const a = await atendente(req), { ch, tid, uid } = await alvo(req.data?.chamadoId);
      const d = await diagnosticar(tid, uid);
      return salvarDiagnostico(ch, d, a.nome);
    });
    corrigirDiagnostico = chamada("corrigirDiagnostico", async (req) => {
      const a = await atendente(req), { ch, tid, uid } = await alvo(req.data?.chamadoId), acoes = Array.isArray(req.data?.acoes) ? req.data.acoes.slice(0, 10) : [];
      const feitas = [];
      const m = await T8(tid).collection("membros").doc(uid).get();
      for (const x of acoes) {
        if (x === "desbloquearCaixa" && m.get("cpf")) {
          await T8(tid).collection("tentativasCaixa").doc(sha(String(m.get("cpf")).replace(/\D/g, ""))).delete().catch(() => null);
          feitas.push("Entrada no caixa desbloqueada");
        }
        if (x === "resolverErros") {
          const er = await db.collection("plataforma").doc("tecnico").collection("erros").where("uid", "==", uid).limit(100).get();
          const b = db.batch();
          er.docs.filter((d2) => !d2.get("resolvido")).forEach((d2) => b.update(d2.ref, { resolvido: true, resolvidoEm: agora() }));
          await b.commit();
          feitas.push("Erros marcados como resolvidos");
        }
        if (x === "desbloquearAutenticador") {
          await db.collection("segredos2fa").doc(uid).update({ falhas: 0, bloqueadoAte: 0 }).catch(() => null);
          feitas.push("Autenticador desbloqueado");
        }
        if (x === "matricula" && m.exists) {
          await garantirMatriculaMembro(tid, uid).catch(() => null);
          feitas.push("Matr\xEDcula gerada");
        }
        if (x === "revalidarAcesso" && m.exists && m.get("status") === "ATIVO") {
          const u = await auth2.getUser(uid);
          await auth2.setCustomUserClaims(uid, { ...u.customClaims || {}, tid });
          feitas.push("Acesso ligado a esta empresa");
        }
        if (x === "reativarConta" && m.exists && m.get("status") === "ATIVO" && !m.get("suspensoPlataforma")) {
          await auth2.updateUser(uid, { disabled: false });
          feitas.push("Conta reativada");
        }
      }
      if (feitas.length) await db.runTransaction(async (tx) => {
        const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
        aT.registrar({ operacao: "Corre\xE7\xE3o autom\xE1tica do rob\xF4 do SOLUTION", uid: a.uid, nome: `${a.nome} (SOLUTION)`, papel: "PLATAFORMA", alvo: String(m.get("nome") || uid), motivo: `${feitas.join(" \xB7 ")} \xB7 atendimento ${protFmt3(ch.get("protocolo"))}` });
        aT.fechar();
      });
      const d = await diagnosticar(tid, uid);
      return { ...await salvarDiagnostico(ch, d, a.nome), feitas };
    });
    acaoTecnicaEmail = chamada("acaoTecnicaEmail", async (req) => {
      const a = await atendente(req), d = req.data || {}, tipo = String(d.tipo || "");
      if (a.papel !== "OWNER" && tipo !== "evidencias") throw erro("permission-denied", "S\xF3 a equipe t\xE9cnica (Admin Master) faz esta a\xE7\xE3o.");
      if (tipo !== "evidencias") {
        const tc = d.tecnicoId ? await db.collection("chamadosTecnicos").doc(String(d.tecnicoId)).get() : null;
        if (!tc?.exists || tc.get("chamadoId") !== String(d.chamadoId || "")) throw erro("permission-denied", "Senha nova, QR Code e links de acesso s\xF3 a equipe t\xE9cnica envia, pelo chamado t\xE9cnico. Abra um chamado t\xE9cnico.");
      }
      const { ch, tid, uid } = await alvo(d.chamadoId);
      const [u, m] = await Promise.all([auth2.getUser(uid).catch(() => null), T8(tid).collection("membros").doc(uid).get()]);
      if (!u || !m.exists) throw erro("failed-precondition", "A pessoa n\xE3o tem mais acesso a esta empresa.");
      const cad = String(u.email || "").endsWith("@cpf.datacon.app") ? "" : String(u.email || "");
      const cadastrado = String(m.get("email") || "").trim().toLowerCase() || cad.toLowerCase();
      const informado = String(d.email || "").trim().toLowerCase();
      if (tipo === "senha") {
        if (!cadastrado) throw erro("failed-precondition", "A pessoa n\xE3o tem e-mail cadastrado. O administrador da empresa gera o link de ativa\xE7\xE3o na tela de usu\xE1rios.");
        if (informado && informado !== cadastrado) throw erro("permission-denied", `O link de senha nova s\xF3 vai para o e-mail do cadastro (${cadastrado.replace(/^(.).*(@.*)$/, "$1***$2")}). Se o e-mail mudou, o administrador da empresa atualiza o cadastro primeiro.`);
      }
      const email = tipo === "senha" ? cadastrado : informado || cad;
      if (!emailValido(email)) throw erro("invalid-argument", "Informe o e-mail que a pessoa passou no atendimento.");
      const nome = String(m.get("nome") || u.displayName || ""), primeiro5 = nome.split(" ")[0], papel = String(m.get("papel")), prot = protFmt3(ch.get("protocolo"));
      const portal = `${RAIZ()}${PORTAL[papel] || "administrador"}/`, mat = String(m.get("matricula") || "");
      let assunto = "", corpo = "", chat2 = "";
      if (tipo === "senha") {
        if (!u.email) throw erro("failed-precondition", "Conta sem login por e-mail ou CPF.");
        const link = await auth2.generatePasswordResetLink(u.email, { url: `${portal}entrar` });
        assunto = "DATACON \xB7 Criar uma senha nova";
        corpo = emailSuporte({
          ola: `Ol\xE1, ${primeiro5}!`,
          texto: [`Recebemos o seu pedido no atendimento ${prot}. Use o bot\xE3o abaixo para criar uma senha nova no DATACON.`],
          botao: { texto: "Criar senha nova", url: link },
          passos: ['Toque em "Criar senha nova" e escolha uma senha com pelo menos 8 caracteres.', `Entre no DATACON com ${mat ? `a sua matr\xEDcula ${mat}` : "o seu login"} e a senha nova.`, "Se usar o Google Autenticador, digite o c\xF3digo de 6 n\xFAmeros quando pedir."],
          nota: "O link vale por pouco tempo e s\xF3 pode ser usado uma vez. Se voc\xEA n\xE3o pediu, ignore este e-mail: a sua senha atual continua valendo.",
          assinatura: `Equipe t\xE9cnica DATACON \xB7 ${a.nome}`
        });
        chat2 = `Enviei para ${email} o link para criar uma senha nova. Abra o e-mail, toque em "Criar senha nova" e depois entre de novo no sistema.`;
      } else if (tipo === "links") {
        const linhas = [`Portal ${NOME_PAPEL3[papel] || ""}: ${portal}`, ...["ADMIN", "GERENTE"].includes(papel) ? [`DATACON Gestor (celular): ${portal}gestor`] : [], ...["ADMIN", "GERENTE", "CAIXA"].includes(papel) ? [`DATACON CAIXA: ${RAIZ()}datacon-caixa/`] : []];
        assunto = "DATACON \xB7 Seus links de acesso";
        corpo = emailSuporte({
          ola: `Ol\xE1, ${primeiro5}!`,
          texto: ["Aqui est\xE3o os endere\xE7os certos para voc\xEA entrar no DATACON. Salve nos favoritos ou adicione \xE0 tela inicial do celular."],
          destaque: mat ? `Sua matr\xEDcula: ${mat}` : void 0,
          passos: linhas,
          botao: { texto: "Abrir o meu portal", url: portal },
          nota: "Entre sempre pelos endere\xE7os acima. A senha \xE9 a mesma em todos.",
          assinatura: `Equipe t\xE9cnica DATACON \xB7 ${a.nome}`
        });
        chat2 = `Enviei para ${email} os seus links de acesso ao DATACON${mat ? ` e a sua matr\xEDcula (${mat})` : ""}.`;
      } else if (tipo === "evidencias") {
        assunto = `DATACON \xB7 Precisamos de prints do problema (atendimento ${prot})`;
        const pedido = texto(d.mensagem, 400);
        corpo = emailSuporte({
          ola: `Ol\xE1, ${primeiro5}!`,
          texto: ["Para encontrarmos a causa do problema mais r\xE1pido, precisamos ver o que aparece na sua tela.", ...pedido ? [pedido] : []],
          passos: ["No computador: aperte a tecla Print Screen (ou Windows + Shift + S) na tela com o erro. No celular: aperte ligar + diminuir volume.", "Se o erro mostrar um c\xF3digo ou mensagem, garanta que ele aparece no print.", `Abra o chat do SOLUTION no sistema (bot\xE3o redondo no canto), entre no atendimento ${prot} e toque no clipe para anexar os prints. Se n\xE3o conseguir entrar, responda este e-mail com os prints.`],
          nota: "N\xE3o mande prints com CPF ou telefone de clientes.",
          assinatura: `Equipe t\xE9cnica DATACON \xB7 ${a.nome}`
        });
        chat2 = `Para resolver mais r\xE1pido, mandei para ${email} como tirar e enviar os prints do problema. Pode anexar aqui no chat pelo clipe.`;
      } else throw erro("invalid-argument", "A\xE7\xE3o inv\xE1lida.");
      const r = await enviarEmail(email, assunto, corpo, `tecnico-${tipo}`);
      if (!r.ok) throw erro("failed-precondition", r.erro || "N\xE3o foi poss\xEDvel enviar o e-mail agora.");
      await ch.ref.update({ msgs: FieldValue.arrayUnion({ de: "atendente", auto: true, t: chat2, em: agora(), por: "Equipe t\xE9cnica DATACON" }), naoLidoUsuario: true, atualizadoEm: agora() }).catch(() => null);
      if (ch.get("tecnicoId")) await TEC2.doc(String(ch.get("tecnicoId"))).update({ msgs: FieldValue.arrayUnion({ de: "tecnico", t: `E-mail enviado para ${email}: ${assunto.replace("DATACON \xB7 ", "")}.`, em: agora(), por: a.nome }), atualizadoEm: agora() }).catch(() => null);
      await db.runTransaction(async (tx) => {
        const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
        aT.registrar({ operacao: `Equipe t\xE9cnica enviou por e-mail: ${assunto.replace("DATACON \xB7 ", "")}`, uid: a.uid, nome: `${a.nome} (${a.papel === "OWNER" ? "Admin Master" : "SOLUTION"})`, papel: "PLATAFORMA", alvo: nome, motivo: `Para ${email} \xB7 atendimento ${prot}` });
        if (tipo === "senha") notificar(tx, tid, uid, "SEGURANCA", "A equipe t\xE9cnica enviou para o seu e-mail um link para criar uma senha nova.", uid);
        aT.fechar();
      });
      return { ok: true, email: email.replace(/^(.).*(@.*)$/, "$1***$2") };
    });
    MODELOS = db.collection("plataforma").doc("tecnico").collection("modelos");
    salvarModeloTecnico = chamada("salvarModeloTecnico", async (req) => {
      const a = await atendente(req), d = req.data || {};
      if (a.papel !== "OWNER") throw erro("permission-denied", "S\xF3 a equipe t\xE9cnica (Admin Master).");
      if (d.excluir && d.id) {
        await MODELOS.doc(String(d.id)).delete();
        return { ok: true };
      }
      const titulo = texto(d.titulo, 80), corpo = String(d.texto || "").slice(0, 3e3).trim();
      if (titulo.length < 3 || corpo.length < 10) throw erro("invalid-argument", "Escreva o t\xEDtulo e o texto do modelo.");
      const ref = d.id ? MODELOS.doc(String(d.id)) : MODELOS.doc();
      await ref.set({ titulo, texto: corpo, atualizadoEm: agora(), por: a.nome, usos: FieldValue.increment(0) }, { merge: true });
      return { id: ref.id };
    });
    artigoDaSolucao = chamada("artigoDaSolucao", async (req) => {
      const a = await atendente(req);
      if (a.papel !== "OWNER") throw erro("permission-denied", "S\xF3 a equipe t\xE9cnica (Admin Master).");
      const t = await TEC2.doc(String(req.data?.id || "")).get();
      if (!t.exists) throw erro("not-found", "Chamado t\xE9cnico n\xE3o encontrado.");
      const resp = [...t.get("msgs") || []].reverse().find((x) => x.de === "tecnico");
      if (!resp) throw erro("failed-precondition", "Responda o chamado antes de criar o artigo.");
      let titulo = String(req.data?.titulo || t.get("assunto") || "Solu\xE7\xE3o da equipe t\xE9cnica").slice(0, 100), passos = [], palavras = [];
      try {
        const { modeloPlataforma: modeloPlataforma2, chat: chat2 } = await Promise.resolve().then(() => (init_ia(), ia_exports));
        const m = await modeloPlataforma2();
        if (m) {
          const conv = (t.get("msgs") || []).slice(-20).map((x) => `${x.de === "tecnico" ? "EQUIPE T\xC9CNICA" : "ATENDENTE"}: ${String(x.t || "").slice(0, 900)}`).join("\n");
          const j = JSON.parse(String(await chat2(m, 'Transforme a solu\xE7\xE3o deste chamado t\xE9cnico do sistema DATACON (lojas de celular) em um artigo curto de base de conhecimento para lojistas. Responda s\xF3 JSON: {"titulo":"pergunta ou problema como o lojista falaria (at\xE9 80 caracteres)","passos":["passo curto",...],"palavras":["palavra-chave",...]}. De 3 a 7 passos, portugu\xEAs do Brasil, sem nomes de pessoas, empresas, CPF ou n\xFAmeros de ordem; 5 a 12 palavras-chave em min\xFAsculas.', `Assunto: ${t.get("assunto")}

${conv}`, true, 1200)).replace(/^```json|```$/g, "").trim());
          if (j?.titulo) titulo = texto(j.titulo, 100);
          if (Array.isArray(j?.passos)) passos = j.passos.map((x) => texto(x, 500)).filter(Boolean).slice(0, 10);
          if (Array.isArray(j?.palavras)) palavras = j.palavras.map((x) => texto(x, 40).toLowerCase()).filter(Boolean).slice(0, 20);
        }
      } catch {
      }
      if (!passos.length) passos = String(resp.t).split("\n").map((x) => x.replace(/^\s*(\d+[.)]|[-*])\s*/, "").replace(/\*\*/g, "").trim()).filter((x) => x.length > 3).slice(0, 10);
      const ref = await db.collection("baseConhecimento").add({
        titulo,
        resumo: "",
        passos: passos.map((x) => ({ texto: x, imagem: null })),
        texto: passos.map((x, i) => `${i + 1}. ${x}`).join("\n"),
        categoria: "FUNCIONALIDADE",
        ativo: true,
        publico: true,
        palavras,
        origem: `tec:${t.id}`,
        criadoEm: agora(),
        criadoPor: `${a.nome} (equipe t\xE9cnica)`,
        atualizadoEm: agora(),
        atualizadoPor: a.nome,
        usos: 0,
        util: 0,
        naoUtil: 0
      });
      await t.ref.update({ artigoId: ref.id, msgs: FieldValue.arrayUnion({ de: "sistema", t: `Solu\xE7\xE3o publicada na base de conhecimento: "${titulo}". O assistente do chat j\xE1 pode usar.`, em: agora(), por: "Sistema" }) });
      return { id: ref.id, titulo };
    });
    definirManutencao = chamada("definirManutencao", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER"]), d = req.data || {}, ativo = !!d.ativo, ref = db.collection("statusSistema").doc("manutencao");
      const ant = await ref.get(), hist = (ant.get("historico") || []).slice(-19);
      const reg = {
        ativo,
        mensagem: ativo ? String(d.mensagem || "").slice(0, 400) : "",
        previsao: ativo ? String(d.previsao || "").slice(0, 40) : "",
        em: agora(),
        por: p.nome || "Admin Master",
        ...ativo ? { inicio: agora() } : { inicio: ant.get("inicio") || null, fim: agora() }
      };
      await ref.set({ ...reg, historico: [...hist, { ativo, em: agora(), por: reg.por, mensagem: reg.mensagem }] });
      esquecerManutencao();
      return { ok: true, ativo };
    });
  }
});

// ../functions/src/centralSuporte.ts
var centralSuporte_exports = {};
__export(centralSuporte_exports, {
  PRAZO_TECNICO: () => PRAZO_TECNICO,
  abrirChamadoTecnico: () => abrirChamadoTecnico,
  acaoSuporte: () => acaoSuporte,
  assumirChamado: () => assumirChamado,
  atendente: () => atendente,
  ativarAtendente: () => ativarAtendente,
  baixarAnexoSuporte: () => baixarAnexoSuporte,
  buscarEmpresaSuporte: () => buscarEmpresaSuporte,
  cadastrarAtendente: () => cadastrarAtendente,
  conversaChamado: () => conversaChamado,
  emailRetornoTecnico: () => emailRetornoTecnico,
  enviarChatEquipe: () => enviarChatEquipe,
  enviarConversaEmail: () => enviarConversaEmail,
  enviarFormularioChamado: () => enviarFormularioChamado,
  fichaChamado: () => fichaChamado,
  iaTecnico: () => iaTecnico,
  lerChamadoTecnico: () => lerChamadoTecnico,
  listarEquipeSuporte: () => listarEquipeSuporte,
  marcarChamadoLidoPlataforma: () => marcarChamadoLidoPlataforma,
  membrosEmpresaSuporte: () => membrosEmpresaSuporte,
  montarFormulario: () => montarFormulario,
  notaInternaChamado: () => notaInternaChamado,
  presencaSuporte: () => presencaSuporte,
  resetarSistemaUsuario: () => resetarSistemaUsuario,
  responderChamadoPlataforma: () => responderChamadoPlataforma,
  responderChamadoTecnico: () => responderChamadoTecnico,
  salvarAnexo: () => salvarAnexo,
  senhaTrocadaSuporte: () => senhaTrocadaSuporte,
  transferirChamado: () => transferirChamado
});
import { randomBytes as randomBytes7, randomInt as randomInt3 } from "node:crypto";
function tipoArquivo(b, nome) {
  const ext = (nome.split(".").pop() || "").toLowerCase();
  if (b.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (b.subarray(0, 4).toString("latin1") === "GIF8") return "image/gif";
  if (b[0] === 80 && b[1] === 75 && b[2] === 3 && b[3] === 4) {
    return { docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", zip: "application/zip" }[ext] || null;
  }
  const ini = b.subarray(0, 400).toString("utf8");
  if (/[\x00-\x08\x0e-\x1f]/.test(ini.replace(/^﻿/, ""))) return null;
  if (ext === "xml" || ini.trimStart().startsWith("<?xml")) return "application/xml";
  if (ext === "csv") return "text/csv";
  if (ext === "txt" || ext === "log") return "text/plain";
  return null;
}
async function salvarAnexo(pasta, anexo, uid) {
  const nome = texto(anexo?.nome, 120).replace(/[\\/:*?"<>|]/g, "_") || "arquivo";
  const b64 = String(anexo?.base64 || "").replace(/^data:[^,]*,/, "");
  if (!/^[A-Za-z0-9+/=\s]+$/.test(b64)) throw erro("invalid-argument", "Arquivo inv\xE1lido.");
  const bytes = Buffer.from(b64, "base64");
  if (!bytes.length) throw erro("invalid-argument", "Arquivo vazio.");
  if (bytes.length > MAX_ARQ) throw erro("invalid-argument", "O arquivo precisa ter at\xE9 5 MB.");
  const tipo = tipoArquivo(bytes, nome);
  if (!tipo) throw erro("invalid-argument", "Formato n\xE3o aceito. Envie PDF, imagem (JPG, PNG, WEBP, GIF), Word, Excel, PowerPoint, ZIP, TXT, CSV ou XML.");
  const id2 = `${agora().toString(36)}${randomBytes7(5).toString("hex")}`;
  await getStorage().bucket().file(`${pasta}/${id2}`).save(bytes, { contentType: tipo, resumable: false, metadata: { metadata: { nome, enviadoPor: uid } } });
  return { id: id2, nome, tipo, tamanho: bytes.length };
}
async function atendente(req) {
  const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
  const u = await EQUIPE4.doc(p.uid).get();
  return { ...p, matricula: String(u.get("matricula") || (p.papel === "OWNER" ? "ADM" : "SUP")) };
}
async function garantirMatriculas(tid, uids) {
  for (const u of uids) await garantirMatriculaMembro(tid, u).catch(() => null);
}
async function dadosEmpresa(tid) {
  const [t, e, l, fin] = await Promise.all([T9(tid).get(), EMPRESAS7.doc(tid).get(), T9(tid).collection("lojas").get(), financeiroEmpresa(tid).catch(() => null)]);
  return {
    tid,
    nome: String(t.get("nome") || e.get("nomeFantasia") || ""),
    codigo: t.get("codigo") || codigoEmpresa(tid),
    idEmpresa: t.get("idEmpresa") || await garantirIdEmpresa(tid).catch(() => ""),
    razaoSocial: e.get("razaoSocial") || "",
    cnpj: e.get("cnpj") || "",
    cidade: [e.get("cidade"), e.get("uf")].filter(Boolean).join("/"),
    situacao: t.get("situacao") || "ATIVA",
    situacaoMotivo: e.get("situacaoMotivo") || "",
    bloqueioCodigo: e.get("bloqueioCodigo") || "",
    demo: e.get("demo") === true,
    criadoEm: e.get("criadoEm") || null,
    plano: e.get("plano") || null,
    assinatura: e.get("assinatura")?.situacao || null,
    responsavel: { nome: e.get("responsavelNome") || "", email: e.get("responsavelEmail") || "", telefone: soDigitos(e.get("responsavelTelefone") || "") },
    bloqueioVendas: t.get("bloqueioVendas")?.ativo ? t.get("bloqueioVendas") : null,
    financeiro: fin,
    valorMensal: Number(e.get("assinatura")?.valor) || 0,
    diaVencimento: e.get("assinatura")?.diaVencimento || null,
    lojas: l.docs.map((x) => ({ id: x.id, nome: x.get("nome"), codigo: x.get("codigo"), situacao: x.get("situacao"), suspensaPlataforma: !!x.get("suspensaPlataforma"), suspensaoMotivo: x.get("suspensaPlataforma") ? x.get("situacaoMotivo") || "" : "", bloqueioCodigo: x.get("suspensaPlataforma") ? x.get("bloqueioCodigo") || "" : "" })).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo)))
  };
}
function senhaProvisoria() {
  const L = "ABCDEFGHJKLMNPQRSTUVWXYZ", l = "abcdefghijkmnopqrstuvwxyz", N = "23456789", S = "@#$%&*!";
  const todos = L + l + N + S, base = [L, l, N, S].map((g) => g[randomInt3(g.length)]);
  while (base.length < 12) base.push(todos[randomInt3(todos.length)]);
  for (let i = base.length - 1; i > 0; i--) {
    const j = randomInt3(i + 1);
    [base[i], base[j]] = [base[j], base[i]];
  }
  return base.join("");
}
async function montarFormulario(s) {
  const tid = String(s.get("tid")), uid = String(s.get("uid"));
  const [e, mat] = await Promise.all([EMPRESAS7.doc(tid).get(), garantirMatriculaMembro(tid, uid).catch(() => "")]);
  const hoje2 = new Date(agora() - 3 * 36e5).toISOString().slice(0, 10).split("-").reverse().join("/");
  return { respondido: false, campos: [
    { k: "empresa", rot: "Nome da empresa", v: String(s.get("empresaNome") || ""), obrig: true },
    { k: "email", rot: "E-mail da empresa", v: String(e.get("responsavelEmail") || ""), obrig: true },
    { k: "matricula", rot: "Matr\xEDcula", v: String(mat || ""), obrig: false },
    { k: "protocolo", rot: "Protocolo do atendimento", v: protFmt4(s.get("protocolo")), obrig: false, fixo: true },
    { k: "motivo", rot: "Motivo do atendimento", v: "", obrig: true },
    { k: "data", rot: "Data", v: hoje2, obrig: false, fixo: true },
    { k: "ordem", rot: "N\xFAmero da ordem", v: String(s.get("ordemProtocolo") || ""), obrig: false, dica: "VEN-000123 (se for sobre uma venda)" }
  ] };
}
function textoLimpo(t) {
  return String(t || "").replace(/^\s*\|?\s*-{3,}.*$/gm, "").replace(/^\s*\|(.+)\|\s*$/gm, (_m, l) => l.split("|").map((x) => x.trim()).filter(Boolean).join(" \xB7 ")).replace(/^#{1,6}\s*/gm, "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/^\s*[-*_]{3,}\s*$/gm, "").replace(/^>\s?/gm, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 1800);
}
async function retornoAtendente(ref, txt, quem2 = "Equipe") {
  const d = { texto: txt }, p = { nome: quem2 };
  const t = await ref.get();
  if (!t.exists) throw erro("not-found", "Chamado t\xE9cnico n\xE3o encontrado.");
  const resp = String(d.texto || [...t.get("msgs") || []].reverse().find((m) => m.de === "tecnico")?.t || "").trim();
  if (resp.length < 3) throw erro("failed-precondition", "Responda o chamado antes de mandar o retorno.");
  if (!emailLigado()) throw erro("failed-precondition", "E-mail autom\xE1tico desligado (Brevo n\xE3o configurado).");
  const u = await EQUIPE4.doc(String(t.get("criadoPor")?.uid || "")).get(), email = String(u.get("email") || "");
  if (!email) throw erro("failed-precondition", "O atendente n\xE3o tem e-mail cadastrado.");
  const r = await enviarEmail(email, `Retorno do chamado t\xE9cnico ${t.get("numero")} \xB7 ${t.get("assunto")}`, `Ol\xE1, ${primeiro4(u.get("nome"))}!

A equipe t\xE9cnica respondeu o chamado ${t.get("numero")}${t.get("protocolo") ? ` (atendimento ${protFmt4(t.get("protocolo"))}, ${t.get("empresaNome") || ""})` : ""}:

${resp}

${t.get("chamadoId") ? "Encaminhe a resposta para a pessoa pelo portal do suporte (Equipe t\xE9cnica \u2192 Encaminhar resposta por e-mail)." : ""}

${primeiro4(p.nome)} \xB7 Equipe t\xE9cnica DATACON`, "retorno-tecnico");
  if (!r.ok) throw erro("failed-precondition", `N\xE3o foi poss\xEDvel enviar: ${r.erro || "falha"}`);
  await ref.update({ retornoEmailEm: agora(), msgs: [...t.get("msgs") || [], { de: "sistema", t: `Retorno enviado por e-mail para ${email}.`, em: agora(), por: "Sistema" }].slice(-MAX_MSGS3) });
  return { ok: true, email };
}
var CH4, TEC3, P5, EQUIPE4, EMPRESAS7, CONTADORES3, T9, MAX_MSGS3, MAX_ARQ, PRAZO_TECNICO, PAPEL2, protFmt4, primeiro4, fmtCpf, urlSuporte, achaArquivo, baixarAnexoSuporte, assumirChamado, responderChamadoPlataforma, marcarChamadoLidoPlataforma, notaInternaChamado, transferirChamado, listarEquipeSuporte, presencaSuporte, pessoa, fichaChamado, membrosEmpresaSuporte, buscarEmpresaSuporte, MOTIVOS, acaoSuporte, abrirChamadoTecnico, responderChamadoTecnico, lerChamadoTecnico, textoAcesso, cadastrarAtendente, ativarAtendente, senhaTrocadaSuporte, enviarFormularioChamado, FATOS_DATACON, SIS_TECNICO, iaTecnico, emailRetornoTecnico, conversaChamado, enviarConversaEmail, enviarChatEquipe, resetarSistemaUsuario;
var init_centralSuporte = __esm({
  "../functions/src/centralSuporte.ts"() {
    "use strict";
    init_firestore();
    init_idEmpresa2();
    init_idEmpresa();
    init_bloqueio();
    init_storage();
    init_contexto();
    init_comum();
    init_auditoria();
    init_valida();
    init_perms();
    init_email();
    init_matriculas();
    init_suporteMais();
    CH4 = db.collection("suporteChamados");
    TEC3 = db.collection("chamadosTecnicos");
    P5 = db.collection("plataforma");
    EQUIPE4 = P5.doc("equipe").collection("usuarios");
    EMPRESAS7 = P5.doc("registro").collection("empresas");
    CONTADORES3 = P5.doc("contadores");
    T9 = (tid) => db.collection("tenants").doc(tid);
    MAX_MSGS3 = 300;
    MAX_ARQ = 5 * 1024 * 1024;
    PRAZO_TECNICO = 72 * 36e5;
    PAPEL2 = { ADMIN: "Administrador", GERENTE: "Gerente", VENDEDOR: "Vendedor", CAIXA: "Caixa", FINANCEIRO: "Financeiro", SUPORTE_INT: "Suporte interno" };
    protFmt4 = (p) => /^\d{10}$/.test(p || "") ? `${p.slice(0, 4)}.${p.slice(4)}` : p || "(sem protocolo)";
    primeiro4 = (n) => String(n || "").trim().split(/\s+/)[0] || "";
    fmtCpf = (c) => {
      const d = soDigitos(c);
      return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d;
    };
    urlSuporte = () => {
      try {
        return new URL(APP_URL.value()).origin + "/suporte-datacon/";
      } catch {
        return "https://nexumrh.github.io/suporte-datacon/";
      }
    };
    achaArquivo = (msgs, id2) => (msgs || []).find((m) => m?.arquivo?.id === id2)?.arquivo;
    baixarAnexoSuporte = chamada("baixarAnexoSuporte", async (req) => {
      const d = req.data || {}, arqId = String(d.arquivo || "");
      if (d.tecnico) {
        await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
        const s2 = await TEC3.doc(String(d.tecnico)).get();
        if (!s2.exists) throw erro("not-found", "Chamado t\xE9cnico n\xE3o encontrado.");
        const a2 = achaArquivo(s2.get("msgs"), arqId);
        if (!a2) throw erro("not-found", "Arquivo n\xE3o encontrado.");
        const [b2] = await getStorage().bucket().file(`tecnico/${s2.id}/${a2.id}`).download();
        return { ...a2, base64: b2.toString("base64") };
      }
      const s = await CH4.doc(String(d.id || "")).get();
      if (!s.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
      if (req.auth?.token.plat) await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      else {
        const c = await exigirEmpresa(req);
        if (s.get("tid") !== c.tid || s.get("uid") !== c.uid && !pode(c.papel, "suporte.alterar", c.overrides)) throw erro("permission-denied", "Este chamado \xE9 de outra pessoa.");
      }
      const a = achaArquivo(s.get("msgs"), arqId);
      if (!a) throw erro("not-found", "Arquivo n\xE3o encontrado.");
      const [b] = await getStorage().bucket().file(`suporte/${s.id}/${a.id}`).download();
      return { ...a, base64: b.toString("base64") };
    });
    assumirChamado = chamada("assumirChamado", async (req) => {
      const a = await atendente(req), ref = CH4.doc(String(req.data?.id || ""));
      const form = (await configSuporte()).formularioAuto ? await ref.get().then((x) => x.exists && !x.get("identificacao") ? montarFormulario(x) : null).catch(() => null) : null;
      await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
        const atual = s.get("atendente");
        if (atual?.uid === a.uid) return;
        if (atual?.uid && a.papel !== "OWNER" && !req.data?.forcar) throw erro("failed-precondition", `Este chamado j\xE1 est\xE1 com ${atual.nome} (matr\xEDcula ${atual.matricula}). Pe\xE7a a transfer\xEAncia.`);
        const novo = s.get("protocolo") ? null : await reservarProtocolo(tx), prot = s.get("protocolo") || novo.p;
        const aP = await prepararAuditoria(db, tx, "plataforma");
        novo?.gravar();
        const msg = { de: "atendente", t: saudacao(s.get("nome"), a, prot), em: agora(), por: assinatura(a), auto: true };
        const extraForm = form ? [{ de: "atendente", t: "Para agilizar o seu atendimento, confira e complete os dados abaixo e toque em Enviar.", em: agora() + 1, por: assinatura(a), formulario: { ...form, campos: form.campos.map((c) => c.k === "protocolo" ? { ...c, v: protFmt4(prot) } : c) } }] : [];
        tx.update(ref, {
          protocolo: prot,
          atendente: { uid: a.uid, nome: a.nome, matricula: a.matricula, em: agora() },
          status: "HUMANO",
          naoLidoEquipe: false,
          naoLidoUsuario: true,
          atualizadoEm: agora(),
          ...s.get("status") !== "HUMANO" ? { encaminhadoEm: s.get("encaminhadoEm") || agora(), concluidoEm: null } : {},
          assumidoEm: s.get("assumidoEm") || agora(),
          msgs: [...s.get("msgs") || [], msg, ...extraForm].slice(-MAX_MSGS3)
        });
        notificar(tx, s.get("tid"), s.get("uid"), "CHAMADO_RESPONDIDO", `${primeiro4(a.nome)} (SOLUTION) assumiu o seu atendimento. Protocolo ${protFmt4(prot)}.`, ref.id);
        aP.registrar({ operacao: atual?.uid ? "Chamado assumido (estava com outro atendente)" : "Chamado assumido", uid: a.uid, nome: a.nome, papel: a.papel, alvo: prot, antes: atual ? { atendente: atual.nome } : null });
        aP.fechar();
      });
      return { ok: true };
    });
    responderChamadoPlataforma = chamada("responderChamadoPlataforma", async (req) => {
      const a = await atendente(req), d = req.data || {}, ref = CH4.doc(String(d.id || "")), t = texto(d.texto, 4e3);
      if (!t && !d.anexo && !d.concluir) throw erro("invalid-argument", "Escreva a resposta.");
      const motivo = texto(d.motivo, 60);
      if (d.concluir && motivo && !(await configSuporte()).motivos.includes(motivo)) throw erro("invalid-argument", "Motivo inv\xE1lido.");
      if (d.concluir && !motivo && a.papel !== "OWNER") throw erro("invalid-argument", "Escolha o motivo do atendimento para concluir.");
      const arquivo2 = d.anexo ? await salvarAnexo(`suporte/${ref.id}`, d.anexo, a.uid) : null;
      const prazo = (await configSuporte()).encerrarSemRespostaMin;
      await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
        const atual = s.get("atendente");
        if (atual?.uid && atual.uid !== a.uid && a.papel !== "OWNER") throw erro("failed-precondition", `Este chamado est\xE1 com ${atual.nome}. Pe\xE7a a transfer\xEAncia para responder.`);
        if (s.get("status") === "CONCLUIDO") throw erro("failed-precondition", "Este atendimento j\xE1 foi encerrado. A pessoa precisa iniciar um novo chat.");
        const novo = s.get("protocolo") ? null : await reservarProtocolo(tx), prot = s.get("protocolo") || novo.p;
        const aP = await prepararAuditoria(db, tx, "plataforma");
        novo?.gravar();
        const msgs = [];
        if (!atual?.uid && (t || arquivo2)) msgs.push({ de: "atendente", t: saudacao(s.get("nome"), a, prot), em: agora(), por: assinatura(a), auto: true });
        else if (novo && (t || arquivo2)) msgs.push({ de: "atendente", t: `O n\xFAmero do seu protocolo \xE9 ${protFmt4(prot)}.`, em: agora(), por: assinatura(a), auto: true });
        if (t || arquivo2) msgs.push({ de: "atendente", t: t || `Arquivo: ${arquivo2.nome}`, em: agora() + 1, por: assinatura(a), ...arquivo2 ? { arquivo: arquivo2 } : {}, .../^[A-Za-z0-9]{10,40}$/.test(String(d.artigo || "")) ? { artigo: String(d.artigo) } : {} });
        tx.update(ref, {
          protocolo: prot,
          msgs: [...s.get("msgs") || [], ...msgs].slice(-MAX_MSGS3),
          naoLidoEquipe: false,
          atualizadoEm: agora(),
          ...msgs.length ? { naoLidoUsuario: true, respondidoEm: agora(), prazoRespostaMin: prazo } : {},
          ...!atual?.uid && msgs.length ? { atendente: { uid: a.uid, nome: a.nome, matricula: a.matricula, em: agora() }, assumidoEm: agora() } : {},
          ...!s.get("primeiraRespostaEm") && msgs.length ? { primeiraRespostaEm: agora() } : {},
          ...d.concluir ? { status: "CONCLUIDO", concluidoEm: agora(), concluidoPor: assinatura(a), concluidoUid: a.uid, motivoConclusao: motivo || "N\xE3o informado" } : { status: s.get("status") === "BOT" || s.get("status") === "CONCLUIDO" ? "HUMANO" : s.get("status") }
        });
        notificar(tx, s.get("tid"), s.get("uid"), "CHAMADO_RESPONDIDO", `Atendimento ${protFmt4(prot)} ${d.concluir && !t && !arquivo2 ? "conclu\xEDdo" : "respondido"} pelo SOLUTION.${d.concluir ? " Avalie o atendimento." : ""}`, ref.id);
        aP.registrar({ operacao: d.concluir ? "Chamado respondido e conclu\xEDdo" : "Chamado respondido", uid: a.uid, nome: a.nome, papel: a.papel, alvo: prot, depois: { empresa: s.get("empresaNome"), arquivo: arquivo2?.nome || null } });
        aP.fechar();
      });
      return { ok: true };
    });
    marcarChamadoLidoPlataforma = chamada("marcarChamadoLidoPlataforma", async (req) => {
      await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      await CH4.doc(String(req.data?.id || "")).update({ naoLidoEquipe: false });
      return { ok: true };
    });
    notaInternaChamado = chamada("notaInternaChamado", async (req) => {
      const a = await atendente(req), d = req.data || {}, t = texto(d.texto, 2e3), ref = CH4.doc(String(d.id || ""));
      if (!t) throw erro("invalid-argument", "Escreva a nota.");
      const nRef = ref.collection("interno").doc("notas");
      await db.runTransaction(async (tx) => {
        const [s, n] = await Promise.all([tx.get(ref), tx.get(nRef)]);
        if (!s.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
        tx.set(nRef, { itens: [...n.get("itens") || [], { t, em: agora(), por: assinatura(a), uid: a.uid }].slice(-200) });
        tx.update(ref, { temNotas: true });
      });
      return { ok: true };
    });
    transferirChamado = chamada("transferirChamado", async (req) => {
      const a = await atendente(req), d = req.data || {}, ref = CH4.doc(String(d.id || "")), para = String(d.uid || "");
      const u = await EQUIPE4.doc(para).get();
      if (!u.exists || u.get("ativo") !== true) throw erro("invalid-argument", "Escolha um atendente ativo.");
      const dest = { uid: para, nome: String(u.get("nome") || ""), matricula: String(u.get("matricula") || (u.get("papel") === "OWNER" ? "ADM" : "SUP")) };
      await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
        const atual = s.get("atendente");
        if (atual?.uid && atual.uid !== a.uid && a.papel !== "OWNER") throw erro("failed-precondition", "S\xF3 quem est\xE1 com o chamado (ou o Admin Master) transfere.");
        const aP = await prepararAuditoria(db, tx, "plataforma");
        const msg = { de: "atendente", t: `Seu atendimento foi transferido para ${primeiro4(dest.nome) || dest.nome}, do SOLUTION, que continua daqui.`, em: agora(), por: "SOLUTION", auto: true };
        tx.update(ref, { atendente: { ...dest, em: agora() }, status: "HUMANO", naoLidoEquipe: true, naoLidoUsuario: true, atualizadoEm: agora(), transferidoPor: a.nome, msgs: [...s.get("msgs") || [], msg].slice(-MAX_MSGS3) });
        aP.registrar({ operacao: "Chamado transferido", uid: a.uid, nome: a.nome, papel: a.papel, alvo: s.get("protocolo"), antes: { atendente: atual?.nome || null }, depois: { atendente: dest.nome }, motivo: texto(d.motivo, 200) || void 0 });
        aP.fechar();
      });
      return { ok: true };
    });
    listarEquipeSuporte = chamada("listarEquipeSuporte", async (req) => {
      await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      const s = await EQUIPE4.where("ativo", "==", true).get();
      return { itens: s.docs.map((x) => ({ uid: x.id, nome: x.get("nome"), matricula: x.get("matricula") || (x.get("papel") === "OWNER" ? "ADM" : ""), papel: x.get("papel"), presenca: x.get("presenca") || "offline", presencaEm: x.get("presencaEm") || 0 })).sort((a, b) => String(a.nome).localeCompare(b.nome)) };
    });
    presencaSuporte = chamada("presencaSuporte", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]), st = String(req.data?.status || "");
      if (!["disponivel", "pausa", "offline"].includes(st)) throw erro("invalid-argument", "Status inv\xE1lido.");
      await EQUIPE4.doc(p.uid).update({ presenca: st, presencaEm: agora() });
      const motor = await rodarMotor().catch(() => null);
      return { ok: true, motor };
    });
    pessoa = (m, ultimoAcesso = null) => ({
      uid: m.id,
      nome: String(m.get("nome") || ""),
      matricula: m.get("matricula") || "",
      cpf: fmtCpf(m.get("cpf") || ""),
      telefone: soDigitos(m.get("telefone") || ""),
      email: m.get("email") || "",
      papel: m.get("papel"),
      papelNome: PAPEL2[m.get("papel")] || m.get("papel"),
      status: m.get("status"),
      lojas: m.get("lojas") || [],
      suspensoPlataforma: !!m.get("suspensoPlataforma"),
      suspensaoMotivo: m.get("suspensoPlataforma") ? m.get("bloqueioMotivo") || "" : "",
      bloqueioCodigo: m.get("suspensoPlataforma") ? m.get("bloqueioCodigo") || "" : "",
      criadoEm: m.get("criadoEm") || null,
      ultimoAcesso
    });
    fichaChamado = chamada("fichaChamado", async (req) => {
      const a = await atendente(req), s = await CH4.doc(String(req.data?.id || "")).get();
      if (!s.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
      const tid = s.get("tid"), uid = s.get("uid");
      await garantirMatriculas(tid, [uid]);
      const [m, u, emp, hist] = await Promise.all([T9(tid).collection("membros").doc(uid).get(), auth2.getUser(uid).catch(() => null), dadosEmpresa(tid), CH4.where("uid", "==", uid).orderBy("criadoEm", "desc").limit(8).get()]);
      await db.runTransaction(async (tx) => {
        const aP = await prepararAuditoria(db, tx, "plataforma"), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
        aP.registrar({ operacao: "Ficha do usu\xE1rio consultada no atendimento", uid: a.uid, nome: a.nome, papel: a.papel, alvo: s.get("protocolo"), motivo: "Atendimento do SOLUTION" });
        aT.registrar({ operacao: "SOLUTION consultou a ficha do usu\xE1rio", uid: a.uid, nome: `${a.nome} (SOLUTION, ${a.matricula})`, papel: "PLATAFORMA", alvo: uid, motivo: `Atendimento ${protFmt4(s.get("protocolo"))}` });
        aP.fechar();
        aT.fechar();
      });
      return {
        usuario: m.exists ? { ...pessoa(m, u ? Date.parse(u.metadata.lastSignInTime || "") || null : null), contaBloqueada: !!u?.disabled } : { uid, nome: s.get("nome"), papel: s.get("papel"), papelNome: PAPEL2[s.get("papel")] || s.get("papel"), removido: true },
        empresa: emp,
        loja: s.get("lojaId") ? emp.lojas.find((l) => l.id === s.get("lojaId")) || null : null,
        historico: hist.docs.filter((h) => h.id !== s.id).map((h) => ({ id: h.id, protocolo: h.get("protocolo"), assunto: h.get("assunto"), status: h.get("status"), criadoEm: h.get("criadoEm"), nota: h.get("avaliacao")?.nota || null }))
      };
    });
    membrosEmpresaSuporte = chamada("membrosEmpresaSuporte", async (req) => {
      const a = await atendente(req), tid = String(req.data?.tid || "");
      const ms2 = await T9(tid).collection("membros").get();
      if (!ms2.size) throw erro("not-found", "Empresa sem usu\xE1rios ou n\xE3o encontrada.");
      await garantirMatriculas(tid, ms2.docs.map((x) => x.id));
      const ms22 = await T9(tid).collection("membros").get();
      await db.runTransaction(async (tx) => {
        const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
        aT.registrar({ operacao: "SOLUTION consultou a lista de usu\xE1rios", uid: a.uid, nome: `${a.nome} (SOLUTION, ${a.matricula})`, papel: "PLATAFORMA", alvo: tid, motivo: "Atendimento do SOLUTION" });
        aT.fechar();
      });
      const ordem = ["ADMIN", "FINANCEIRO", "SUPORTE_INT", "GERENTE", "VENDEDOR", "CAIXA"];
      return { itens: ms22.docs.map((x) => pessoa(x)).sort((x, y) => ordem.indexOf(x.papel) - ordem.indexOf(y.papel) || x.nome.localeCompare(y.nome)) };
    });
    buscarEmpresaSuporte = chamada("buscarEmpresaSuporte", async (req) => {
      await atendente(req);
      const q = texto(req.data?.q, 80), dig = soDigitos(q);
      let tids = [];
      if (req.data?.tid) tids = [String(req.data.tid).slice(0, 60)];
      else if (normIdEmpresa(q)) {
        const x = await tidPorIdEmpresa(normIdEmpresa(q));
        tids = x ? [x] : [];
      } else if (/^\d{4,5}$/.test(dig) && dig.length === q.replace(/\s/g, "").length) tids = [`TENANT-${String(Number(dig) - 1e3).padStart(4, "0")}`];
      else if (dig.length === 14) tids = (await EMPRESAS7.where("cnpj", "==", dig).limit(3).get()).docs.map((d) => d.id);
      else if (q.length >= 2) {
        const all = await EMPRESAS7.limit(500).get();
        const k = q.toLowerCase();
        tids = all.docs.filter((d) => `${d.get("nomeFantasia")} ${d.get("razaoSocial")}`.toLowerCase().includes(k)).slice(0, 10).map((d) => d.id);
      }
      const out = [];
      for (const tid of tids) {
        const t = await T9(tid).get();
        if (t.exists) out.push(await dadosEmpresa(tid));
      }
      return { itens: out };
    });
    MOTIVOS = Object.fromEntries(Object.entries(MOTIVOS_BLOQUEIO).map(([k, v]) => [k, v.nome]));
    acaoSuporte = chamada("acaoSuporte", async (req) => {
      const a = await atendente(req), d = req.data || {}, acao = String(d.acao || ""), tid = String(d.tid || ""), ativar = d.ativar === true;
      const cat = d.categoria in MOTIVOS ? d.categoria : "OUTRO", obs = texto(d.motivo, 300), motivo = `${MOTIVOS[cat]}${obs ? ": " + obs : ""}`;
      if (!ativar && obs.length < 3 && cat === "OUTRO") throw erro("invalid-argument", "Escreva o motivo.");
      if (!["VENDAS", "LOJA", "USUARIO", "EMPRESA"].includes(acao)) throw erro("invalid-argument", "A\xE7\xE3o inv\xE1lida.");
      const tRef = T9(tid), quem2 = `${a.nome} (SOLUTION, ${a.matricula})`;
      let revogar = null, resumo2 = "";
      await db.runTransaction(async (tx) => {
        const t = await tx.get(tRef);
        if (!t.exists) throw erro("not-found", "Empresa n\xE3o encontrada.");
        const lRef = acao === "LOJA" ? tRef.collection("lojas").doc(String(d.lojaId || "")) : null, mRef = acao === "USUARIO" ? tRef.collection("membros").doc(String(d.uid || "")) : null;
        const eRef = acao === "EMPRESA" ? EMPRESAS7.doc(tid) : null;
        const [l, m, e] = await Promise.all([lRef ? tx.get(lRef) : null, mRef ? tx.get(mRef) : null, eRef ? tx.get(eRef) : null]);
        const aP = await prepararAuditoria(db, tx, "plataforma"), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
        const reg = (op, alvo2) => {
          aP.registrar({ operacao: op, uid: a.uid, nome: a.nome, papel: a.papel, alvo: alvo2, motivo });
          aT.registrar({ operacao: op, uid: a.uid, nome: quem2, papel: "PLATAFORMA", alvo: alvo2, motivo });
          resumo2 = op;
        };
        if (acao === "VENDAS") {
          tx.update(tRef, { bloqueioVendas: ativar ? null : { ativo: true, motivo, categoria: cat, codigo: codigoBloqueio("V", cat), em: agora(), por: quem2 } });
          reg(ativar ? "Vendas da empresa liberadas pelo SOLUTION" : "Vendas da empresa bloqueadas pelo SOLUTION", tid);
          notificar(tx, tid, "ADMIN", "SITUACAO_EMPRESA", ativar ? "As vendas da sua empresa foram liberadas pelo SOLUTION." : `As vendas da sua empresa foram bloqueadas pelo SOLUTION. Motivo: ${motivo}. Fale com o SOLUTION.`);
        } else if (acao === "LOJA") {
          if (!l?.exists) throw erro("not-found", "Loja n\xE3o encontrada.");
          if (!ativar) tx.update(lRef, { situacao: "INATIVA", suspensaPlataforma: true, situacaoMotivo: motivo, bloqueioCategoria: cat, bloqueioCodigo: codigoBloqueio("L", cat), situacaoEm: agora(), situacaoAntesSuspensao: l.get("situacao") });
          else {
            if (!l.get("suspensaPlataforma")) throw erro("failed-precondition", "Esta loja n\xE3o foi suspensa pela plataforma.");
            tx.update(lRef, { situacao: l.get("situacaoAntesSuspensao") || "ATIVA", suspensaPlataforma: false, situacaoMotivo: `Reativada pelo SOLUTION`, situacaoEm: agora() });
          }
          reg(ativar ? `Loja ${l.get("nome")} reativada pelo SOLUTION` : `Loja ${l.get("nome")} suspensa pelo SOLUTION`, l.id);
          notificar(tx, tid, "ADMIN", "SITUACAO_EMPRESA", ativar ? `A loja ${l.get("nome")} foi reativada pelo SOLUTION.` : `A loja ${l.get("nome")} foi suspensa pelo SOLUTION. Motivo: ${motivo}.`, void 0, l.id);
        } else if (acao === "USUARIO") {
          if (!m?.exists) throw erro("not-found", "Usu\xE1rio n\xE3o encontrado.");
          if (!ativar) {
            tx.update(mRef, { status: "BLOQUEADO", suspensoPlataforma: true, bloqueioMotivo: motivo, bloqueioCategoria: cat, bloqueioCodigo: codigoBloqueio("U", cat), bloqueioEm: agora(), bloqueioPor: quem2, statusAntesSuspensao: m.get("status") });
            revogar = m.id;
          } else {
            if (!m.get("suspensoPlataforma")) throw erro("failed-precondition", "Este usu\xE1rio n\xE3o foi suspenso pela plataforma.");
            tx.update(mRef, { status: m.get("statusAntesSuspensao") === "BLOQUEADO" ? "BLOQUEADO" : "ATIVO", suspensoPlataforma: false, bloqueioMotivo: null, bloqueioEm: agora(), bloqueioPor: quem2 });
          }
          reg(ativar ? `Usu\xE1rio ${m.get("nome")} reativado pelo SOLUTION` : `Usu\xE1rio ${m.get("nome")} (${PAPEL2[m.get("papel")] || m.get("papel")}) suspenso pelo SOLUTION`, m.id);
          notificar(tx, tid, "ADMIN", "SITUACAO_EMPRESA", ativar ? `${m.get("nome")} foi reativado pelo SOLUTION.` : `${m.get("nome")} foi suspenso pelo SOLUTION. Motivo: ${motivo}.`);
        } else {
          if (!e?.exists) throw erro("not-found", "Empresa n\xE3o encontrada.");
          const situacao2 = ativar ? "ATIVA" : "SUSPENSA";
          if (t.get("situacao") === situacao2) throw erro("failed-precondition", `A empresa j\xE1 est\xE1 ${ativar ? "ativa" : "suspensa"}.`);
          tx.update(eRef, { situacao: situacao2, situacaoMotivo: motivo, situacaoEm: agora(), situacaoAuto: false, bloqueioCategoria: ativar ? null : cat, bloqueioCodigo: ativar ? null : codigoBloqueio("E", cat) });
          tx.update(tRef, { situacao: situacao2, bloqueio: ativar ? null : { categoria: cat, codigo: codigoBloqueio("E", cat), motivo, em: agora() } });
          reg(ativar ? "Ambiente da empresa reativado pelo SOLUTION" : "Ambiente da empresa suspenso pelo SOLUTION", tid);
          notificar(tx, tid, "ADMIN", "SITUACAO_EMPRESA", ativar ? "O ambiente da sua empresa foi reativado." : `O ambiente da sua empresa foi suspenso. Motivo: ${motivo}. Fale com o SOLUTION.`);
        }
        aP.fechar();
        aT.fechar();
      });
      if (revogar) await auth2.revokeRefreshTokens(revogar).catch(() => null);
      if (d.chamado) {
        const nRef = CH4.doc(String(d.chamado)).collection("interno").doc("notas");
        await db.runTransaction(async (tx) => {
          const n = await tx.get(nRef);
          tx.set(nRef, { itens: [...n.get("itens") || [], { t: `${resumo2}. Motivo: ${motivo}`, em: agora(), por: assinatura(a), uid: a.uid, acao: true }].slice(-200) });
        }).catch(() => null);
      }
      return { ok: true, resumo: resumo2 };
    });
    abrirChamadoTecnico = chamada("abrirChamadoTecnico", async (req) => {
      const a = await atendente(req), d = req.data || {}, assunto = [texto(d.tipo, 60), texto(d.assunto, 140)].filter(Boolean).join(" \xB7 "), t = texto(d.texto, 4e3), prioridade = ["BAIXA", "NORMAL", "ALTA", "URGENTE"].includes(d.prioridade) ? d.prioridade : "NORMAL";
      if (assunto.length < 3 || !t && !d.anexo) throw erro("invalid-argument", "Escreva o assunto e a d\xFAvida.");
      const emailQr = d.pedido === "QR_AUTENTICADOR" ? String(d.emailQr || "").trim().toLowerCase() : "";
      if (d.pedido === "QR_AUTENTICADOR" && (!emailValido(emailQr) || !d.chamado)) throw erro("invalid-argument", "Informe o e-mail que a pessoa passou no atendimento.");
      const ref = TEC3.doc();
      const arquivo2 = d.anexo ? await salvarAnexo(`tecnico/${ref.id}`, d.anexo, a.uid) : null;
      const ch = d.chamado ? await CH4.doc(String(d.chamado)).get() : null, prazoTec = ((await configSuporte()).prazoTecnicoHoras || 72) * 36e5;
      const numero = await db.runTransaction(async (tx) => {
        const k = await tx.get(CONTADORES3), n = (Number(k.get("tecnico")) || 0) + 1, num = `TEC-${String(n).padStart(5, "0")}`;
        tx.set(CONTADORES3, { tecnico: n }, { merge: true });
        tx.create(ref, {
          numero: num,
          assunto,
          prioridade,
          status: "ABERTO",
          prazoEm: agora() + prazoTec,
          avisarPessoa: d.avisarPessoa !== false,
          criadoPor: { uid: a.uid, nome: a.nome, matricula: a.matricula },
          criadoEm: agora(),
          atualizadoEm: agora(),
          naoLidoTecnico: true,
          naoLidoSuporte: false,
          ...emailQr ? { pedidoQr: { email: emailQr, pedidoPor: a.nome, em: agora() } } : {},
          chamadoId: ch?.exists ? ch.id : null,
          protocolo: ch?.exists ? ch.get("protocolo") : null,
          empresaNome: ch?.exists ? ch.get("empresaNome") : null,
          empresaCodigo: ch?.exists ? ch.get("empresaCodigo") || codigoEmpresa(ch.get("tid")) : null,
          msgs: [{ de: "suporte", t: t || `Arquivo: ${arquivo2.nome}`, em: agora(), por: assinatura(a), uid: a.uid, ...arquivo2 ? { arquivo: arquivo2 } : {} }, { de: "sistema", t: `Chamado t\xE9cnico ${num} recebido. Prioridade ${prioridade.toLowerCase()}. A equipe t\xE9cnica responde em at\xE9 ${Math.round(prazoTec / 36e5)} horas (at\xE9 ${new Date(agora() + prazoTec - 3 * 36e5).toISOString().slice(0, 16).replace("T", " ").replace(/^(\d{4})-(\d\d)-(\d\d)/, "$3/$2/$1")}). Voc\xEA recebe a resposta aqui e por e-mail.`, em: agora() + 1, por: "Sistema" }]
        });
        return num;
      });
      if (ch?.exists) {
        const nRef = ch.ref.collection("interno").doc("notas");
        await db.runTransaction(async (tx) => {
          const [n, c2] = await Promise.all([tx.get(nRef), tx.get(ch.ref)]);
          tx.set(nRef, { itens: [...n.get("itens") || [], { t: `Chamado t\xE9cnico ${numero} aberto para a equipe t\xE9cnica: ${assunto}`, em: agora(), por: assinatura(a), uid: a.uid, tecnico: ref.id }].slice(-200) });
          const up = { tecnicoId: ref.id, tecnicoNumero: numero, tecnicoPrazoEm: agora() + prazoTec };
          if (d.avisarPessoa !== false && c2.get("status") !== "CONCLUIDO") Object.assign(up, { naoLidoUsuario: true, atualizadoEm: agora(), msgs: [...c2.get("msgs") || [], { de: "atendente", t: `Encaminhei a sua d\xFAvida para a nossa equipe t\xE9cnica. O prazo de resposta \xE9 de at\xE9 ${Math.round(prazoTec / 36e5)} horas e a resposta chega no seu e-mail cadastrado (protocolo ${protFmt4(c2.get("protocolo"))}). Voc\xEA tamb\xE9m \xE9 avisado aqui no sistema.`, em: agora(), por: assinatura(a), auto: true }].slice(-MAX_MSGS3) });
          tx.update(ch.ref, up);
        }).catch(() => null);
      }
      return { id: ref.id, numero };
    });
    responderChamadoTecnico = chamada("responderChamadoTecnico", async (req) => {
      const a = await atendente(req), d = req.data || {}, ref = TEC3.doc(String(d.id || "")), t = texto(d.texto, 4e3);
      if (!t && !d.anexo && !d.concluir) throw erro("invalid-argument", "Escreva a resposta.");
      {
        const s0 = await ref.get();
        if (s0.get("status") === "CONCLUIDO") throw erro("failed-precondition", "Este chamado t\xE9cnico foi conclu\xEDdo. Para outra d\xFAvida, abra um novo chamado t\xE9cnico.");
      }
      const arquivo2 = d.anexo ? await salvarAnexo(`tecnico/${ref.id}`, d.anexo, a.uid) : null;
      const tecnico = a.papel === "OWNER" && !d.comoSuporte;
      await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists) throw erro("not-found", "Chamado t\xE9cnico n\xE3o encontrado.");
        if (s.get("status") === "CONCLUIDO") throw erro("failed-precondition", "Este chamado t\xE9cnico foi conclu\xEDdo. Para outra d\xFAvida, abra um novo chamado t\xE9cnico.");
        const msgs = t || arquivo2 ? [{ de: tecnico ? "tecnico" : "suporte", t: t || `Arquivo: ${arquivo2.nome}`, em: agora(), por: tecnico ? `${a.nome} \xB7 Equipe t\xE9cnica` : assinatura(a), uid: a.uid, ...arquivo2 ? { arquivo: arquivo2 } : {} }] : [];
        if (tecnico && msgs.length && !s.get("respondidoTecnicoEm")) msgs.push({ de: "sistema", t: "A equipe t\xE9cnica respondeu. Atendente: confira e encaminhe a resposta para a pessoa (Encaminhar resposta por e-mail).", em: agora() + 1, por: "Sistema" });
        if (d.concluir) msgs.push({ de: "sistema", t: `Chamado t\xE9cnico conclu\xEDdo por ${a.nome}. Ele n\xE3o recebe mais mensagens: para outra d\xFAvida, abra um novo chamado t\xE9cnico.`, em: agora() + 2, por: "Sistema" });
        const status = d.concluir ? "CONCLUIDO" : msgs.some((m) => m.de !== "sistema") ? tecnico ? "RESPONDIDO" : "ABERTO" : s.get("status");
        tx.update(ref, {
          msgs: [...s.get("msgs") || [], ...msgs].slice(-MAX_MSGS3),
          status,
          atualizadoEm: agora(),
          ...d.concluir ? { concluidoEm: agora(), concluidoPor: a.nome } : {},
          ...tecnico && msgs.length && !s.get("respondidoTecnicoEm") ? { respondidoTecnicoEm: agora(), noPrazo: agora() <= (Number(s.get("prazoEm")) || Infinity) } : {},
          ...msgs.length ? tecnico ? { naoLidoSuporte: true, naoLidoTecnico: false } : { naoLidoTecnico: true, naoLidoSuporte: false } : {}
        });
      });
      if (!d.concluir) return { ok: true };
      const auto = { avisos: [] };
      const fim = await ref.get(), resp = [...fim.get("msgs") || []].reverse().find((m) => m.de === "tecnico");
      if (resp && fim.get("chamadoId") && !fim.get("encaminhado")) {
        try {
          const bruto = String(resp.t || ""), pc = bruto.split(/para o cliente\s*:/i);
          const msg = (pc.length > 1 ? pc[pc.length - 1] : bruto).trim().slice(0, 4e3), limpa = msg.replace(/^#{1,6}\s*/gm, "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/^>\s?/gm, "").trim();
          const { encaminharTec: encaminharTec2 } = await Promise.resolve().then(() => (init_suporteExtra(), suporteExtra_exports));
          const r = await encaminharTec2(a, ref, msg, limpa, fim);
          auto.pessoa = r.emailEnviado ? r.email : null;
          if (r.emailErro) auto.avisos.push(r.emailErro);
        } catch (e) {
          auto.avisos.push(`Pessoa: ${e?.message || e}`);
        }
      }
      if (resp && tecnico && !fim.get("retornoEmailEm")) {
        try {
          const r = await retornoAtendente(ref, void 0, a.nome);
          auto.atendente = r.email;
        } catch (e) {
          auto.avisos.push(`Atendente: ${e?.message || e}`);
        }
      }
      return { ok: true, auto };
    });
    lerChamadoTecnico = chamada("lerChamadoTecnico", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
      await TEC3.doc(String(req.data?.id || "")).update(p.papel === "OWNER" ? { naoLidoTecnico: false } : { naoLidoSuporte: false });
      return { ok: true };
    });
    textoAcesso = (nome, matricula, email, senha, url) => `Ol\xE1, ${primeiro4(nome)}! Voc\xEA foi cadastrado(a) na equipe do SOLUTION.

Matr\xEDcula: ${matricula}
Portal: ${url}
Login: a sua matr\xEDcula (s\xF3 os n\xFAmeros: ${String(matricula).replace(/^M/, "")}) ou o e-mail ${email}
Senha provis\xF3ria: ${senha}

No primeiro acesso:
1. Entre com o login e a senha provis\xF3ria.
2. Crie a sua senha nova (a provis\xF3ria deixa de valer).
3. Ative a verifica\xE7\xE3o em duas etapas com o Google Authenticator (baixe na loja do celular e leia o QR Code que aparece na tela).

Sem o c\xF3digo do Google Authenticator o portal n\xE3o abre. N\xE3o compartilhe a sua senha com ningu\xE9m.`;
    cadastrarAtendente = chamada("cadastrarAtendente", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER"]), d = req.data || {};
      const reenviar = !!d.uid, nome = texto(d.nome, 120), email = String(d.email || "").trim().toLowerCase(), telefone = soDigitos(d.telefone), cpf = soDigitos(d.cpf);
      let uid = String(d.uid || ""), matricula = "", destino = { nome, email, telefone };
      if (reenviar) {
        const u = await EQUIPE4.doc(uid).get();
        if (!u.exists || u.get("papel") !== "SUPORTE") throw erro("not-found", "Atendente n\xE3o encontrado.");
        if (u.get("ativo") !== true) throw erro("failed-precondition", "Reative o atendente antes de reenviar o acesso.");
        destino = { nome: u.get("nome"), email: u.get("email"), telefone: u.get("telefone") || "" };
        matricula = u.get("matricula") || "";
      } else {
        if (nome.length < 5 || !nome.includes(" ")) throw erro("invalid-argument", "Informe o nome completo.");
        if (!emailValido(email)) throw erro("invalid-argument", "Informe um e-mail v\xE1lido.");
        if (telefone.length < 10 || telefone.length > 13) throw erro("invalid-argument", "Informe o WhatsApp com DDD.");
        let user;
        try {
          user = await auth2.getUserByEmail(email);
        } catch {
          user = null;
        }
        if (user && (user.customClaims || {}).tid) throw erro("failed-precondition", "Este e-mail j\xE1 \xE9 de um usu\xE1rio de empresa. Use outro e-mail para a equipe do suporte.");
        if (user && (user.customClaims || {}).plat === "OWNER") throw erro("failed-precondition", "Este e-mail \xE9 da conta do Admin Master.");
        if (!user) user = await auth2.createUser({ email, displayName: nome, emailVerified: false, password: senhaProvisoria() });
        uid = user.uid;
        const cl = user.customClaims || {};
        await auth2.setCustomUserClaims(uid, { ...cl.exige2fa ? { exige2fa: true, mfa: cl.mfa, mfas: cl.mfas || [] } : {}, plat: "SUPORTE" });
        matricula = await db.runTransaction(async (tx) => {
          const [k, ant] = await Promise.all([tx.get(CONTADORES3), tx.get(EQUIPE4.doc(uid))]);
          const mat = ant.get("matricula") || `SUP-${String((Number(k.get("matriculaSuporte")) || 0) + 1).padStart(4, "0")}`;
          const aP = await prepararAuditoria(db, tx, "plataforma");
          if (!ant.get("matricula")) tx.set(CONTADORES3, { matriculaSuporte: (Number(k.get("matriculaSuporte")) || 0) + 1 }, { merge: true });
          tx.set(EQUIPE4.doc(uid), { nome, email, telefone, cpf: cpf || null, matricula: mat, papel: "SUPORTE", ativo: true, criadoEm: ant.get("criadoEm") || agora(), criadoPor: p.uid, presenca: "offline" }, { merge: true });
          aP.registrar({ operacao: "Atendente do suporte cadastrado", uid: p.uid, nome: p.nome, papel: "OWNER", alvo: uid, depois: { nome, email, matricula: mat } });
          aP.fechar();
          return mat;
        });
      }
      matricula = await garantirMatriculaSuporte(uid);
      const senha = senhaProvisoria();
      await auth2.updateUser(uid, { password: senha, displayName: destino.nome });
      await auth2.revokeRefreshTokens(uid);
      await EQUIPE4.doc(uid).update({ trocarSenha: true, acessoEnviadoEm: agora() });
      const url = urlSuporte(), msg = textoAcesso(destino.nome, matricula, destino.email, senha, url);
      const r = emailLigado() ? await enviarEmail(destino.email, "Seu acesso ao SOLUTION", msg, "acesso-suporte") : { ok: false, erro: "E-mail autom\xE1tico desligado (Brevo n\xE3o configurado)." };
      return { uid, matricula, login: destino.email, senha, url, telefone: destino.telefone, mensagem: msg, emailEnviado: r.ok, emailErro: r.ok ? null : r.erro || null };
    });
    ativarAtendente = chamada("ativarAtendente", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER"]), uid = String(req.data?.uid || ""), ativo = req.data?.ativo === true;
      if (uid === p.uid) throw erro("failed-precondition", "Voc\xEA n\xE3o pode desativar o pr\xF3prio acesso.");
      await db.runTransaction(async (tx) => {
        const u = await tx.get(EQUIPE4.doc(uid));
        if (!u.exists || u.get("papel") === "OWNER") throw erro("failed-precondition", "S\xF3 a equipe de suporte pode ser alterada aqui.");
        const a = await prepararAuditoria(db, tx, "plataforma");
        tx.update(EQUIPE4.doc(uid), { ativo, ...ativo ? {} : { presenca: "offline" } });
        a.registrar({ operacao: ativo ? "Acesso de suporte reativado" : "Acesso de suporte desativado", uid: p.uid, nome: p.nome, papel: "OWNER", alvo: uid });
        a.fechar();
      });
      if (!ativo) await auth2.revokeRefreshTokens(uid);
      return { ok: true };
    });
    senhaTrocadaSuporte = chamada("senhaTrocadaSuporte", async (req) => {
      const uid = req.auth?.uid;
      if (!uid || !req.auth?.token.plat) throw erro("permission-denied", "S\xF3 para a equipe da plataforma.");
      await EQUIPE4.doc(uid).update({ trocarSenha: false, senhaTrocadaEm: agora() });
      return { ok: true };
    });
    enviarFormularioChamado = chamada("enviarFormularioChamado", async (req) => {
      const a = await atendente(req), ref = CH4.doc(String(req.data?.id || ""));
      const s0 = await ref.get();
      if (!s0.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
      if (s0.get("status") === "CONCLUIDO") throw erro("failed-precondition", "Este atendimento j\xE1 foi encerrado.");
      const form = await montarFormulario(s0);
      await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        tx.update(ref, { naoLidoUsuario: true, atualizadoEm: agora(), msgs: [...s.get("msgs") || [], { de: "atendente", t: "Para agilizar o seu atendimento, confira e complete os dados abaixo e toque em Enviar.", em: agora(), por: assinatura(a), formulario: form }].slice(-MAX_MSGS3) });
      });
      return { ok: true };
    });
    FATOS_DATACON = [
      "Login: CPF ou matr\xEDcula (M + 7 n\xFAmeros) e senha; administrador pode entrar com e-mail. Senha esquecida: o administrador da empresa manda um link de nova senha.",
      'Google Autenticador: se a pessoa perdeu o celular ou o aplicativo, o atendente do SOLUTION pergunta no chat o e-mail onde ela quer receber e usa "Pedir QR Code novo" na ficha; o pedido chega \xE0 equipe t\xE9cnica com esse e-mail e o Admin Master toca em "Enviar QR Code". Vai um link por e-mail, v\xE1lido por 24 horas; o c\xF3digo antigo vale at\xE9 o novo ser usado. N\xE3o existem c\xF3digos de backup. Nunca sugira outro e-mail: use o que o SOLUTION mandou.',
      "Resetar o sistema da pessoa (SOLUTION e Admin Master, na ficha do atendimento): desconecta todos os aparelhos, limpa os dados guardados no navegador/app, destrava tentativas erradas de senha do caixa e do autenticador. A pessoa entra de novo com login e senha.",
      "Cancelamento de venda: s\xF3 o SOLUTION faz, a pedido do gerente ou do administrador da loja; estorno sempre em dinheiro, descontado do caixa da loja. Ordem sem pagamento em 1 hora \xE9 cancelada sozinha.",
      "Cadastro de lojas, gerentes e vendedores: s\xF3 o administrador da empresa.",
      "DATACON CAIXA: entrada r\xE1pida com matr\xEDcula e senha do caixa da loja, ou login completo. Fechamento em 4 passos; diferen\xE7a exige justificativa.",
      "DATACON Gestor: app do celular do administrador e do gerente (vendas do dia, abrir e fechar caixa, chat com o SOLUTION).",
      "Rob\xF4 de diagn\xF3stico (ficha do atendimento e chamado t\xE9cnico): confere conta, empresa, lojas, matr\xEDcula, autenticador, entrada do caixa, caixa esquecido e erros do servidor das \xFAltimas 48 horas, e corrige com um toque (desbloquear caixa/autenticador, gerar matr\xEDcula, religar acesso, reativar conta).",
      "Ferramentas por e-mail da equipe t\xE9cnica: criar senha nova, links de acesso com a matr\xEDcula, pedir prints (evid\xEAncias) e QR Code novo do autenticador, sempre para o e-mail que a pessoa informou no atendimento.",
      '"Receber" no DATACON CAIXA \xE9 receber o PAGAMENTO das vendas (n\xE3o existe recebimento de mercadoria no caixa; entrada de produtos \xE9 no Estoque). Venda que n\xE3o aparece no caixa para receber: 1) o vendedor precisa ter finalizado a venda (fica "Aguardando pagamento"); 2) o caixa precisa estar aberto na MESMA loja da venda; 3) venda sem pagamento em 1 hora \xE9 cancelada sozinha e some; 4) venda com desconto acima do limite fica "Desconto pendente" at\xE9 o gerente autorizar; 5) busque pelo n\xFAmero da ordem (VEN-\u2026) ou nome do cliente e toque em Atualizar.'
    ];
    SIS_TECNICO = `Voc\xEA ajuda o Admin Master (equipe t\xE9cnica do DATACON) a responder um chamado que o atendente do SOLUTION n\xE3o soube resolver.
Fatos do sistema (use s\xF3 estes; n\xE3o invente fun\xE7\xF5es, telas, c\xF3digos de backup ou prazos):
- ${FATOS_DATACON.join("\n- ")}
Formato OBRIGAT\xD3RIO, em portugu\xEAs do Brasil, texto simples (sem tabelas, sem t\xEDtulos com #, sem negrito, sem linhas ---), entre 80 e 160 palavras, SEMPRE completo (nunca pare no meio), cada parte em linhas separadas:
Causa prov\xE1vel: uma frase.
O que fazer:
1. passo curto
2. passo curto
(de 3 a 5 passos, cada um em uma linha)
Para o cliente: uma ou duas frases educadas e completas que o atendente pode mandar.
Entenda primeiro o que a pessoa quis dizer; se for amb\xEDguo, escolha a leitura mais comum no dia a dia de uma loja.
Se faltar informa\xE7\xE3o, troque os passos por uma \xFAnica pergunta objetiva do que precisa ser verificado.
Use o resultado do rob\xF4 quando houver: aponte a causa e a corre\xE7\xE3o dele.`;
    iaTecnico = chamada("iaTecnico", async (req) => {
      await exigirPlataforma(req, ["OWNER"]);
      const t = await TEC3.doc(String(req.data?.id || "")).get();
      if (!t.exists) throw erro("not-found", "Chamado t\xE9cnico n\xE3o encontrado.");
      const { modeloPlataforma: modeloPlataforma2, chat: chat2 } = await Promise.resolve().then(() => (init_ia(), ia_exports));
      const m = await modeloPlataforma2().catch(() => null);
      if (!m) return { texto: "", aviso: "Provedor de IA n\xE3o configurado (Admin Master \u2192 Provedor de IA)." };
      const conversa = (t.get("msgs") || []).slice(-30).map((x) => `${x.de === "tecnico" ? "EQUIPE T\xC9CNICA" : x.de === "sistema" ? "SISTEMA" : "ATENDENTE"}: ${String(x.t || "").slice(0, 1200)}`).join("\n");
      let original = "", baseTxt = "", casos = "";
      const ch = t.get("chamadoId") ? await CH4.doc(String(t.get("chamadoId"))).get().catch(() => null) : null;
      if (ch?.exists) {
        original = `

Atendimento original (${PAPEL2[ch.get("papel")] || ch.get("papel")}, ${ch.get("empresaNome")}${ch.get("lojaNome") ? `, ${ch.get("lojaNome")}` : ""}):
` + (ch.get("msgs") || []).filter((x) => !x.aviso && x.de !== "interno").slice(-16).map((x) => `${x.de === "user" ? "PESSOA" : x.de === "bot" ? "ASSISTENTE" : "ATENDENTE"}: ${String(x.t || "").slice(0, 500)}`).join("\n");
        if (!t.get("diagnostico")) {
          try {
            const { diagnosticoParaIA: diagnosticoParaIA2 } = await Promise.resolve().then(() => (init_tecnicoFerramentas(), tecnicoFerramentas_exports));
            const d = await diagnosticoParaIA2(ch);
            if (d) await t.ref.update({ diagnostico: d }).catch(() => null);
            t._dg = d;
          } catch {
          }
        }
      }
      const chave = `${t.get("assunto")} ${(t.get("msgs") || [])[0]?.t || ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 5);
      if (chave.length) {
        const [kb, ant] = await Promise.all([db.collection("baseConhecimento").where("ativo", "==", true).limit(150).get().catch(() => null), TEC3.where("status", "==", "CONCLUIDO").limit(60).get().catch(() => null)]);
        const nota = (txt) => chave.reduce((a, w) => a + (txt.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(w) ? 1 : 0), 0);
        baseTxt = (kb?.docs || []).map((d) => ({ d, n: nota(`${d.get("titulo")} ${(d.get("palavras") || []).join(" ")}`) })).filter((x) => x.n >= 1).sort((a, b) => b.n - a.n).slice(0, 2).map((x) => `- ${x.d.get("titulo")}: ${String(x.d.get("texto") || "").slice(0, 600)}`).join("\n");
        casos = (ant?.docs || []).filter((d) => d.id !== t.id).map((d) => ({ d, n: nota(String(d.get("assunto") || "")) })).filter((x) => x.n >= 1).sort((a, b) => b.n - a.n).slice(0, 2).map((x) => {
          const r = [...x.d.get("msgs") || []].reverse().find((y) => y.de === "tecnico");
          return r ? `- ${x.d.get("assunto")}: ${String(r.t).slice(0, 400)}` : "";
        }).filter(Boolean).join("\n");
      }
      try {
        const dg = t.get("diagnostico") || t._dg, diag = dg ? `

Rob\xF4 de diagn\xF3stico (${new Date(dg.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}): ${dg.resumo}
${(dg.itens || []).filter((i) => i.status !== "ok").map((i) => `- ${i.titulo}: ${i.detalhe}`).join("\n") || "- tudo certo"}` : "\n\n(O rob\xF4 de diagn\xF3stico ainda n\xE3o rodou: se for problema de acesso, sugira rodar o rob\xF4 na ficha.)";
        const r = (await chat2(m, SIS_TECNICO, `Assunto: ${t.get("assunto")}${diag}${original}

Conversa do chamado t\xE9cnico:
${conversa}${baseTxt ? `

Artigos da base de conhecimento:
${baseTxt}` : ""}${casos ? `

Casos parecidos j\xE1 resolvidos pela equipe t\xE9cnica:
${casos}` : ""}`, false, 1800)).trim();
        return { texto: textoLimpo(r) };
      } catch (e) {
        return { texto: "", aviso: `A IA n\xE3o respondeu (${String(e?.message || e).slice(0, 80)}).` };
      }
    });
    emailRetornoTecnico = chamada("emailRetornoTecnico", async (req) => {
      const p = await exigirPlataforma(req, ["OWNER"]), d = req.data || {}, ref = TEC3.doc(String(d.id || ""));
      return retornoAtendente(ref, d.texto, p.nome);
    });
    conversaChamado = chamada("conversaChamado", async (req) => {
      const a = await atendente(req), s = await CH4.doc(String(req.data?.id || "")).get();
      if (!s.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
      const tid = s.get("tid"), uid = s.get("uid");
      await garantirMatriculas(tid, [uid]).catch(() => null);
      const m = await T9(tid).collection("membros").doc(uid).get();
      await db.runTransaction(async (tx) => {
        const aP = await prepararAuditoria(db, tx, "plataforma");
        aP.registrar({ operacao: "Conversa do atendimento exportada em PDF", uid: a.uid, nome: a.nome, papel: a.papel, alvo: s.get("protocolo") || s.id, motivo: "Atendimento do SOLUTION" });
        aP.fechar();
      });
      return {
        id: s.id,
        protocolo: s.get("protocolo") || null,
        assunto: s.get("assunto") || "",
        categoria: s.get("categoria") || "",
        status: s.get("status"),
        criadoEm: s.get("criadoEm"),
        concluidoEm: s.get("concluidoEm") || null,
        empresa: s.get("empresaNome"),
        empresaCodigo: s.get("empresaCodigo") || "",
        loja: s.get("lojaNome") || "",
        nome: s.get("nome"),
        papel: PAPEL2[s.get("papel")] || s.get("papel"),
        matricula: String(m.get("matricula") || ""),
        email: String(m.get("email") || ""),
        atendente: s.get("atendente")?.nome || "",
        avaliacao: s.get("avaliacao") || null,
        ordem: s.get("ordemProtocolo") || null,
        msgs: (s.get("msgs") || []).filter((x) => x.de !== "interno").map((x) => ({ de: x.de, t: String(x.t || ""), em: x.em, por: x.por || "", arquivo: x.arquivo?.nome || null }))
      };
    });
    enviarConversaEmail = chamada("enviarConversaEmail", async (req) => {
      const a = await atendente(req), para = String(req.data?.email || "").trim().toLowerCase(), pdf = String(req.data?.pdf || "");
      if (!emailValido(para)) throw erro("invalid-argument", "Informe um e-mail v\xE1lido.");
      if (!/^[A-Za-z0-9+/=]+$/.test(pdf) || pdf.length > 7e6 || !Buffer.from(pdf.slice(0, 12), "base64").toString("latin1").startsWith("%PDF")) throw erro("invalid-argument", "PDF inv\xE1lido.");
      const s = await CH4.doc(String(req.data?.id || "")).get();
      if (!s.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
      const prot = protFmt4(s.get("protocolo")) || s.id;
      const corpo = `<div style="font-family:Arial,sans-serif;color:#0F172A;max-width:560px"><div style="background:#0B1F3A;color:#fff;padding:18px 22px;border-radius:10px 10px 0 0"><b style="font-size:18px;letter-spacing:.04em">DATACON</b><div style="opacity:.8;font-size:13px">SOLUTION \xB7 Central de atendimento</div></div>
<div style="border:1px solid #E3E8F0;border-top:0;padding:20px 22px;border-radius:0 0 10px 10px"><p>Ol\xE1,</p><p>Segue em anexo a conversa completa do atendimento <b>${prot}</b> (${String(s.get("assunto") || "").replace(/[<>]/g, "")}).</p>
<p>O arquivo \xE9 protegido: <b>a senha para abrir \xE9 a matr\xEDcula de ${String(s.get("nome") || "").replace(/[<>]/g, "")}</b> no DATACON (a mesma mostrada no topo do sistema, por exemplo M1234567).</p>
<p style="color:#5B6577;font-size:12px">Enviado por ${a.nome} (${a.matricula}). Se voc\xEA n\xE3o esperava este e-mail, apague-o.</p></div></div>`;
      const r = await enviarEmail(para, `DATACON SOLUTION \xB7 Atendimento ${prot}`, corpo, "solution-conversa", [{ nome: `atendimento-${prot.replace(/[^\w.-]/g, "")}.pdf`, base64: pdf }]);
      if (!r.ok) throw erro("failed-precondition", r.erro || "N\xE3o foi poss\xEDvel enviar o e-mail agora.");
      await db.runTransaction(async (tx) => {
        const aP = await prepararAuditoria(db, tx, "plataforma"), aT = await prepararAuditoria(db, tx, `tenants/${s.get("tid")}`);
        aP.registrar({ operacao: "Conversa do atendimento enviada por e-mail", uid: a.uid, nome: a.nome, papel: a.papel, alvo: prot, motivo: `Para ${para}` });
        aT.registrar({ operacao: "SOLUTION enviou a conversa do atendimento por e-mail (PDF com senha)", uid: a.uid, nome: `${a.nome} (SOLUTION, ${a.matricula})`, papel: "PLATAFORMA", alvo: prot, motivo: `Para ${para}` });
        aP.fechar();
        aT.fechar();
      });
      return { ok: true };
    });
    enviarChatEquipe = chamada("enviarChatEquipe", async (req) => {
      const a = await atendente(req), t = texto(req.data?.texto, 1e3);
      if (!t) throw erro("invalid-argument", "Escreva a mensagem.");
      await db.collection("plataforma").doc("equipe").collection("chat").add({ uid: a.uid, nome: a.nome, matricula: a.matricula, papel: a.papel, t, em: agora(), tipo: req.data?.tipo === "turno" ? "turno" : "msg" });
      return { ok: true };
    });
    resetarSistemaUsuario = chamada("resetarSistemaUsuario", async (req) => {
      const a = await atendente(req), d = req.data || {}, motivo = texto(d.motivo, 200);
      if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo do reset.");
      const ref = CH4.doc(String(d.chamadoId || "")), ch = await ref.get();
      if (!ch.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
      const tid = String(ch.get("tid")), uid = String(ch.get("uid")), mRef = T9(tid).collection("membros").doc(uid), m = await mRef.get();
      if (!m.exists) throw erro("not-found", "A pessoa n\xE3o est\xE1 mais nesta empresa.");
      const papel = String(m.get("papel"));
      if (!["GERENTE", "VENDEDOR", "CAIXA"].includes(papel)) throw erro("failed-precondition", "O reset \xE9 para gerente, vendedor e caixa. O administrador da empresa resolve pelo pr\xF3prio acesso.");
      await auth2.revokeRefreshTokens(uid).catch(() => null);
      const u = await auth2.getUser(uid).catch(() => null), cl = u?.customClaims || {};
      if (cl.mfa || cl.mfas) {
        const { mfa, mfas, ...resto } = cl;
        await auth2.setCustomUserClaims(uid, resto).catch(() => null);
      }
      const cpf = String(m.get("cpf") || "").replace(/\D/g, "");
      const { createHash: createHash6 } = await import("node:crypto");
      await Promise.all([
        cpf ? T9(tid).collection("tentativasCaixa").doc(createHash6("sha256").update(cpf).digest("hex")).delete().catch(() => null) : null,
        db.collection("segredos2fa").doc(uid).update({ falhas: 0, bloqueadoAte: 0 }).catch(() => null),
        mRef.update({ resetSistemaEm: agora(), resetSistemaPor: `${a.nome} (SOLUTION)` })
      ]);
      await db.runTransaction(async (tx) => {
        const aP = await prepararAuditoria(db, tx, "plataforma"), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
        aP.registrar({ operacao: "Reset do sistema de um usu\xE1rio", uid: a.uid, nome: a.nome, papel: a.papel, alvo: `${m.get("nome")} (${ch.get("empresaNome")})`, motivo });
        aT.registrar({ operacao: "SOLUTION resetou o sistema do usu\xE1rio", uid: a.uid, nome: `${a.nome} (SOLUTION, ${a.matricula})`, papel: "PLATAFORMA", alvo: String(m.get("nome")), motivo: `${motivo} \xB7 atendimento ${ch.get("protocolo") || ch.id}` });
        notificar(tx, tid, "ADMIN", "SEGURANCA", `O SOLUTION resetou o sistema de ${m.get("nome")} (${motivo}). A pessoa entra de novo com o login e a senha.`, uid);
        tx.update(ref, { msgs: FieldValue.arrayUnion({ de: "atendente", auto: true, t: "Fiz o reset do seu sistema: os aparelhos foram desconectados e os dados guardados foram limpos. Entre de novo com o seu login e a sua senha.", em: agora(), por: a.nome }), atualizadoEm: agora(), naoLidoUsuario: true });
        aP.fechar();
        aT.fechar();
      });
      return { ok: true, nome: m.get("nome") };
    });
  }
});

// worker.js
init_env();
init_auth();
init_firestore();
init_functions();

// ../functions/src/index.ts
var src_exports = {};
__export(src_exports, {
  abrirAssistencia: () => abrirAssistencia,
  abrirCaixa: () => abrirCaixa,
  abrirChamado: () => abrirChamado,
  abrirChamadoSuporte: () => abrirChamadoSuporte,
  abrirChamadoTecnico: () => abrirChamadoTecnico,
  abrirComanda: () => abrirComanda,
  abrirInventario: () => abrirInventario,
  acaoSuporte: () => acaoSuporte,
  acaoTecnicaEmail: () => acaoTecnicaEmail,
  agendarRetorno: () => agendarRetorno,
  ajustarPeloInventario: () => ajustarPeloInventario,
  alertasGarantia: () => alertasGarantia,
  alertasIdadeEstoque: () => alertasIdadeEstoque,
  alterarAparelho: () => alterarAparelho,
  alterarSituacaoEmpresa: () => alterarSituacaoEmpresa,
  alterarSituacaoLoja: () => alterarSituacaoLoja,
  alterarUsuario: () => alterarUsuario,
  analisarAlerta: () => analisarAlerta,
  analisarFraudesAgora: () => analisarFraudesAgora,
  analiseFraudes: () => analiseFraudes,
  anonimizarCliente: () => anonimizarCliente,
  antesDoLogin: () => antesDoLogin,
  aprenderAgora: () => aprenderAgora,
  aprendizadoSuporte: () => aprendizadoSuporte,
  aprovarComissoes: () => aprovarComissoes,
  aprovarConvite: () => aprovarConvite,
  aprovarEmpresa: () => aprovarEmpresa,
  aprovarPedidoCompra: () => aprovarPedidoCompra,
  aprovarTransferencia: () => aprovarTransferencia,
  aprovarUsuarioPlataforma: () => aprovarUsuarioPlataforma,
  artigoDaSolucao: () => artigoDaSolucao,
  assumirChamado: () => assumirChamado,
  ativarAtendente: () => ativarAtendente,
  ativarConta: () => ativarConta,
  ativarTerminalPdv: () => ativarTerminalPdv,
  atualizarAssistencia: () => atualizarAssistencia,
  atualizarChamado: () => atualizarChamado,
  autorizarDesconto: () => autorizarDesconto,
  avaliarArtigoBase: () => avaliarArtigoBase,
  avaliarChamado: () => avaliarChamado,
  avisoNovaVenda: () => avisoNovaVenda,
  avisosPeriodicos: () => avisosPeriodicos,
  baixarAnexoSuporte: () => baixarAnexoSuporte,
  baixarCobranca: () => baixarCobranca,
  baixarDocumento: () => baixarDocumento,
  baixarTitulo: () => baixarTitulo,
  bloquearAcessoPlataforma: () => bloquearAcessoPlataforma,
  bloquearUsuario: () => bloquearUsuario,
  buscarClientePorCpf: () => buscarClientePorCpf,
  buscarEmpresaSuporte: () => buscarEmpresaSuporte,
  cadastrarAtendente: () => cadastrarAtendente,
  cadastrarUsuario: () => cadastrarUsuario,
  caixaAtual: () => caixaAtual,
  cancelamentoAdministrativo: () => cancelamentoAdministrativo,
  cancelarBoletoAsaas: () => cancelarBoletoAsaas,
  cancelarCobrancaPos: () => cancelarCobrancaPos,
  cancelarComanda: () => cancelarComanda,
  cancelarInventario: () => cancelarInventario,
  cancelarNfce: () => cancelarNfce,
  cancelarPedido: () => cancelarPedido,
  cancelarPedidoCompra: () => cancelarPedidoCompra,
  cancelarTitulo: () => cancelarTitulo,
  cancelarTransferencia: () => cancelarTransferencia,
  cancelarVenda: () => cancelarVenda,
  cancelarVendaSolution: () => cancelarVendaSolution,
  carregarModelosRespostas: () => carregarModelosRespostas,
  cobrarNaMaquininha: () => cobrarNaMaquininha,
  comissaoPorRecebivel: () => comissaoPorRecebivel,
  comissaoPorVenda: () => comissaoPorVenda,
  concederAcessoSuporte: () => concederAcessoSuporte,
  concluirChamado: () => concluirChamado,
  concluirModuloSuporte: () => concluirModuloSuporte,
  concluirPedidoDesbloqueio: () => concluirPedidoDesbloqueio,
  conferirPagamentosAsaas: () => conferirPagamentosAsaas,
  confirmar2fa: () => confirmar2fa,
  confirmarConciliacao: () => confirmarConciliacao,
  confirmarPagamento: () => confirmarPagamento,
  consultaDelegada: () => consultaDelegada,
  consultarCobrancaPos: () => consultarCobrancaPos,
  consultarContaPlataforma: () => consultarContaPlataforma,
  consultarGarantia: () => consultarGarantia,
  consultarImeiSuporte: () => consultarImeiSuporte,
  consultarNfce: () => consultarNfce,
  consultarOrdemAdministrativa: () => consultarOrdemAdministrativa,
  consultarVendaSolution: () => consultarVendaSolution,
  conversaChamado: () => conversaChamado,
  converterOrcamento: () => converterOrcamento,
  corrigirDiagnostico: () => corrigirDiagnostico,
  criarPedidoCompra: () => criarPedidoCompra,
  criarVenda: () => criarVenda,
  definirAssinatura: () => definirAssinatura,
  definirContagem: () => definirContagem,
  definirManutencao: () => definirManutencao,
  desativar2fa: () => desativar2fa,
  destinatariosFechamento: () => destinatariosFechamento,
  diagnosticarUsuario: () => diagnosticarUsuario,
  emailRetornoTecnico: () => emailRetornoTecnico,
  emitirNfce: () => emitirNfce,
  encaminharRespostaTecnico: () => encaminharRespostaTecnico,
  encerrarCampanha: () => encerrarCampanha,
  entradaAparelhos: () => entradaAparelhos,
  entrarCaixa: () => entrarCaixa,
  entrarComMatricula: () => entrarComMatricula,
  entrarEmpresaTeste: () => entrarEmpresaTeste,
  entrarMinhasMetas: () => entrarMinhasMetas,
  enviarChatEquipe: () => enviarChatEquipe,
  enviarCobrancaPessoa: () => enviarCobrancaPessoa,
  enviarConversaEmail: () => enviarConversaEmail,
  enviarDocumento: () => enviarDocumento,
  enviarEmailCliente: () => enviarEmailCliente,
  enviarFechamentoCaixa: () => enviarFechamentoCaixa,
  enviarFormularioChamado: () => enviarFormularioChamado,
  enviarImagemBase: () => enviarImagemBase,
  enviarMinhasMetasAgora: () => enviarMinhasMetasAgora,
  enviarNovoAutenticador: () => enviarNovoAutenticador,
  enviarPedidoCompra: () => enviarPedidoCompra,
  enviarTranscricao: () => enviarTranscricao,
  enviarTransferencia: () => enviarTransferencia,
  enviarTutorial: () => enviarTutorial,
  enviarWebhookAviso: () => enviarWebhookAviso,
  etiquetarChamado: () => etiquetarChamado,
  excluirArtigoBase: () => excluirArtigoBase,
  excluirAvisoPlataforma: () => excluirAvisoPlataforma,
  excluirDocumento: () => excluirDocumento,
  excluirMeta: () => excluirMeta,
  excluirRespostaPronta: () => excluirRespostaPronta,
  executarConciliacao: () => executarConciliacao,
  expirarAcessosDelegados: () => expirarAcessosDelegados,
  expirarVendas: () => expirarVendas,
  exportacaoSemanal: () => exportacaoSemanal,
  exportarAgora: () => exportarAgora,
  exportarDados: () => exportarDados,
  fecharCaixa: () => fecharCaixa,
  fecharComanda: () => fecharComanda,
  fecharIncidente: () => fecharIncidente,
  fecharMesMetas: () => fecharMesMetas,
  fecharRankingAgora: () => fecharRankingAgora,
  fichaChamado: () => fichaChamado,
  fichaEmpresaPlataforma: () => fichaEmpresaPlataforma,
  finalizarInventario: () => finalizarInventario,
  fluxoCaixa: () => fluxoCaixa,
  garantiasVencendo: () => garantiasVencendo,
  gerarBoletoAsaas: () => gerarBoletoAsaas,
  gerarMatriculasTodas: () => gerarMatriculasTodas,
  gerarMensalidades: () => gerarMensalidades,
  historicoCliente: () => historicoCliente,
  historicoItem: () => historicoItem,
  iaSuporte: () => iaSuporte,
  iaTecnico: () => iaTecnico,
  imagemBase: () => imagemBase,
  importarArquivoConciliacao: () => importarArquivoConciliacao,
  importarArtigosPadrao: () => importarArtigosPadrao,
  iniciar2fa: () => iniciar2fa,
  integracaoDoCaixa: () => integracaoDoCaixa,
  integracaoMetasAgendada: () => integracaoMetasAgendada,
  lancarPedido: () => lancarPedido,
  lerChamadoTecnico: () => lerChamadoTecnico,
  lerConfigSuporte: () => lerConfigSuporte,
  lerNovoAutenticador: () => lerNovoAutenticador,
  limparIdempotencia: () => limparIdempotencia,
  linkNovaSenha: () => linkNovaSenha,
  listarBloqueiosPlataforma: () => listarBloqueiosPlataforma,
  listarCobrancas: () => listarCobrancas,
  listarEmpresasSuporte: () => listarEmpresasSuporte,
  listarEquipeLoja: () => listarEquipeLoja,
  listarEquipeSuporte: () => listarEquipeSuporte,
  listarModelosIA: () => listarModelosIA,
  listarPedidosDesbloqueio: () => listarPedidosDesbloqueio,
  listarTerminaisPagamento: () => listarTerminaisPagamento,
  localizarItem: () => localizarItem,
  lojasDaEmpresa: () => lojasDaEmpresa,
  lojasDoCaixa: () => lojasDoCaixa,
  marcarChamadoLidoPlataforma: () => marcarChamadoLidoPlataforma,
  marcarPerdida: () => marcarPerdida,
  marcarPremioPago: () => marcarPremioPago,
  membrosEmpresaSuporte: () => membrosEmpresaSuporte,
  mensagemChamado: () => mensagemChamado,
  metasLoginsAcao: () => metasLoginsAcao,
  metasLoginsConfig: () => metasLoginsConfig,
  metasLoginsLista: () => metasLoginsLista,
  metasPendentesAgendada: () => metasPendentesAgendada,
  metasPorVenda: () => metasPorVenda,
  meuBloqueio: () => meuBloqueio,
  minhaMatricula: () => minhaMatricula,
  minhasAtividades: () => minhasAtividades,
  minhasEmpresas: () => minhasEmpresas,
  minhasLojas: () => minhasLojas,
  movimentarAcessorio: () => movimentarAcessorio,
  movimentarAparelho: () => movimentarAparelho,
  movimentoCaixa: () => movimentoCaixa,
  notaInternaChamado: () => notaInternaChamado,
  novoLinkAtivacao: () => novoLinkAtivacao,
  opcaoChamado: () => opcaoChamado,
  ordemSuporte: () => ordemSuporte,
  pagarComissoes: () => pagarComissoes,
  pagarEstorno: () => pagarEstorno,
  painelEmpresarial: () => painelEmpresarial,
  painelIntelligence: () => painelIntelligence,
  painelMetas: () => painelMetas,
  pedirAtendente: () => pedirAtendente,
  pedirDesbloqueio: () => pedirDesbloqueio,
  perguntarIA: () => perguntarIA,
  pingSistema: () => pingSistema,
  premiacaoRankingMensal: () => premiacaoRankingMensal,
  presencaSuporte: () => presencaSuporte,
  prioridadeChamado: () => prioridadeChamado,
  procurarChamados: () => procurarChamados,
  publicarSite: () => publicarSite,
  ranking: () => ranking2,
  reativarReserva: () => reativarReserva,
  recalcularComissoes: () => recalcularComissoes,
  receberPedidoCompra: () => receberPedidoCompra,
  receberTransferencia: () => receberTransferencia,
  reenviarAcessoMembro: () => reenviarAcessoMembro,
  registrarAntecipacao: () => registrarAntecipacao,
  registrarContagem: () => registrarContagem,
  registrarDevolucao: () => registrarDevolucao,
  registrarEtiquetas: () => registrarEtiquetas,
  relatorioCaixa: () => relatorioCaixa,
  relatorioEstoque: () => relatorioEstoque,
  relatorioRecebimentos: () => relatorioRecebimentos,
  reprovarEmpresa: () => reprovarEmpresa,
  resetarSistemaUsuario: () => resetarSistemaUsuario,
  responderChamadoPlataforma: () => responderChamadoPlataforma,
  responderChamadoTecnico: () => responderChamadoTecnico,
  responderFormularioChamado: () => responderFormularioChamado,
  responderIncidente: () => responderIncidente,
  responderNps: () => responderNps,
  resultadoCampanha: () => resultadoCampanha,
  resultadoNps: () => resultadoNps,
  resumoDiario: () => resumoDiario,
  retornosSuporte: () => retornosSuporte,
  revogarAcessoSuporte: () => revogarAcessoSuporte,
  rodarMotorSuporte: () => rodarMotorSuporte,
  sairEmpresaTeste: () => sairEmpresaTeste,
  salvarAcessorio: () => salvarAcessorio,
  salvarArtigoBase: () => salvarArtigoBase,
  salvarAsaas: () => salvarAsaas,
  salvarAvisoPlataforma: () => salvarAvisoPlataforma,
  salvarCampanha: () => salvarCampanha,
  salvarCliente: () => salvarCliente,
  salvarCobranca: () => salvarCobranca,
  salvarConfigFiscal: () => salvarConfigFiscal,
  salvarConfigIA: () => salvarConfigIA,
  salvarConfigPlataforma: () => salvarConfigPlataforma,
  salvarConfigSuporte: () => salvarConfigSuporte,
  salvarConfiguracoes: () => salvarConfiguracoes,
  salvarEscala: () => salvarEscala,
  salvarFornecedor: () => salvarFornecedor,
  salvarGrade: () => salvarGrade,
  salvarGuiaGarantia: () => salvarGuiaGarantia,
  salvarIntegracaoMetas: () => salvarIntegracaoMetas,
  salvarLoja: () => salvarLoja,
  salvarMembroPlataforma: () => salvarMembroPlataforma,
  salvarMesas: () => salvarMesas,
  salvarMeta: () => salvarMeta,
  salvarMetasPlataforma: () => salvarMetasPlataforma,
  salvarModeloTecnico: () => salvarModeloTecnico,
  salvarPagamentoIntegrado: () => salvarPagamentoIntegrado,
  salvarPlano: () => salvarPlano,
  salvarPreferenciasAvisos: () => salvarPreferenciasAvisos,
  salvarPremiacaoRanking: () => salvarPremiacaoRanking,
  salvarProvedorIA: () => salvarProvedorIA,
  salvarRegraComissao: () => salvarRegraComissao,
  salvarRespostaPronta: () => salvarRespostaPronta,
  salvarStatusSistema: () => salvarStatusSistema,
  salvarTaxas: () => salvarTaxas,
  salvarTitulo: () => salvarTitulo,
  salvarWebhookAvisos: () => salvarWebhookAvisos,
  saudeEmpresas: () => saudeEmpresas,
  selecionarEmpresa: () => selecionarEmpresa,
  senhaTrocadaSuporte: () => senhaTrocadaSuporte,
  separarTransferencia: () => separarTransferencia,
  solicitarCadastroEmpresa: () => solicitarCadastroEmpresa,
  solicitarCancelamento: () => solicitarCancelamento,
  solicitarTransferencia: () => solicitarTransferencia,
  status2fa: () => status2fa,
  statusAprendizado: () => statusAprendizado,
  statusAsaas: () => statusAsaas,
  statusEmail: () => statusEmail,
  statusEntrega: () => statusEntrega,
  statusIA: () => statusIA,
  statusIntegracaoMetas: () => statusIntegracaoMetas,
  statusMetasPlataforma: () => statusMetasPlataforma,
  statusPagamentoIntegrado: () => statusPagamentoIntegrado,
  statusPedido: () => statusPedido,
  statusPremiacaoRanking: () => statusPremiacaoRanking,
  statusProvedorIA: () => statusProvedorIA,
  statusWebhookAvisos: () => statusWebhookAvisos,
  suporteMotorAgendado: () => suporteMotorAgendado,
  testarProvedorIA: () => testarProvedorIA,
  transferirChamado: () => transferirChamado,
  trocarMesa: () => trocarMesa,
  usoRespostaPronta: () => usoRespostaPronta,
  verAtivacao: () => verAtivacao,
  verCliente: () => verCliente,
  verificacaoIntegridade: () => verificacaoIntegridade,
  verificar2fa: () => verificar2fa,
  verificarAuditoria: () => verificarAuditoria,
  verificarAuditoriaPlataforma: () => verificarAuditoriaPlataforma,
  verificarIntegridadeAgora: () => verificarIntegridadeAgora,
  verificarStatusSistema: () => verificarStatusSistema
});

// ../functions/src/lib/ramos.ts
var RAMOS = {
  CELULARES: { nome: "Celulares e eletr\xF4nicos", produtos: "Acess\xF3rios", produto: "acess\xF3rio", imei: true, capasPeliculas: true, garantias: true, grade: false, lotes: false, receita: false, restaurante: false, fracionado: false },
  ROUPAS: { nome: "Roupas e cal\xE7ados", produtos: "Produtos e grade", produto: "produto", imei: false, capasPeliculas: false, garantias: false, grade: true, lotes: false, receita: false, restaurante: false, fracionado: false },
  RESTAURANTE: { nome: "Restaurantes e lanchonetes", produtos: "Card\xE1pio", produto: "item do card\xE1pio", imei: false, capasPeliculas: false, garantias: false, grade: false, lotes: false, receita: false, restaurante: true, fracionado: true },
  FARMACIA: { nome: "Farm\xE1cias e drogarias", produtos: "Produtos", produto: "produto", imei: false, capasPeliculas: false, garantias: false, grade: false, lotes: true, receita: true, restaurante: false, fracionado: true },
  ACESSORIOS: { nome: "Acess\xF3rios e presentes", produtos: "Produtos", produto: "produto", imei: false, capasPeliculas: false, garantias: true, grade: true, lotes: false, receita: false, restaurante: false, fracionado: false },
  GERAL: { nome: "Com\xE9rcio em geral", produtos: "Produtos", produto: "produto", imei: false, capasPeliculas: false, garantias: false, grade: true, lotes: true, receita: false, restaurante: false, fracionado: true }
};
var ramoDe = (r) => typeof r === "string" && r in RAMOS ? r : "CELULARES";
var UNIDADES = {
  UN: { nome: "Unidade", fracionada: false },
  PC: { nome: "Pe\xE7a", fracionada: false },
  PAR: { nome: "Par", fracionada: false },
  CX: { nome: "Caixa", fracionada: false },
  PCT: { nome: "Pacote", fracionada: false },
  FR: { nome: "Frasco", fracionada: false },
  KG: { nome: "Quilo", fracionada: true },
  G: { nome: "Grama", fracionada: false },
  L: { nome: "Litro", fracionada: true },
  ML: { nome: "Mililitro", fracionada: false },
  M: { nome: "Metro", fracionada: true },
  PORCAO: { nome: "Por\xE7\xE3o", fracionada: false }
};
var unidadeDe = (u) => typeof u === "string" && u in UNIDADES ? u : "UN";
var fracionada = (u) => UNIDADES[unidadeDe(u)].fracionada;
function qtdValida(q, unidade2, max = 1e5) {
  const n = Number(q);
  if (!Number.isFinite(n)) return 0;
  const v = fracionada(unidade2) ? Math.round(n * 1e3) / 1e3 : Math.floor(n);
  return v > 0 && v <= max ? v : 0;
}
var arred3 = (n) => Math.round(n * 1e3) / 1e3;
function receitaValida(r) {
  const t = (s, n) => String(s ?? "").trim().slice(0, n);
  const d = { paciente: t(r?.paciente, 120), prescritor: t(r?.prescritor, 120), registro: t(r?.registro, 30).toUpperCase(), uf: t(r?.uf, 2).toUpperCase(), numero: t(r?.numero, 40), data: t(r?.data, 10), tipo: t(r?.tipo, 40) };
  if (d.paciente.split(" ").length < 2) return { ok: false, erro: "Informe o nome completo do paciente da receita." };
  if (d.prescritor.length < 3) return { ok: false, erro: "Informe o nome do prescritor (m\xE9dico ou dentista)." };
  if (!/^[A-Z]{2,5}\s*\d{2,10}$/.test(d.registro.replace(/[-./]/g, "")) && !/^\d{2,10}$/.test(d.registro)) return { ok: false, erro: "Informe o registro do prescritor (ex.: CRM 12345)." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data)) return { ok: false, erro: "Informe a data da receita." };
  const dias = (Date.now() - (/* @__PURE__ */ new Date(d.data + "T12:00:00Z")).getTime()) / 864e5;
  if (dias < -1) return { ok: false, erro: "A data da receita n\xE3o pode ser no futuro." };
  if (dias > 30) return { ok: false, erro: "Receita com mais de 30 dias: confira a validade antes de vender." };
  return { ok: true, dados: d };
}

// ../functions/src/plataforma.ts
init_matriculas();
init_idEmpresa2();
init_matriculas();

// ../functions/src/masterExtra.ts
init_contexto();
init_comum();
init_auditoria();
init_valida();
init_email();
init_matriculas();
init_chaves();
init_cifra();
var P2 = db.collection("plataforma");
var EMPRESAS2 = P2.doc("registro").collection("empresas");
var PLANOS = P2.doc("registro").collection("planos");
var T2 = (tid) => db.collection("tenants").doc(tid);
var PAPEL = { ADMIN: "Administrador", GERENTE: "Gerente", VENDEDOR: "Vendedor", CAIXA: "Caixa", FINANCEIRO: "Financeiro", SUPORTE_INT: "Suporte interno" };
var mascCpf = (c) => {
  const d = soDigitos(c);
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : "";
};
var primeiro = (n) => String(n || "").trim().split(/\s+/)[0] || "";
var fichaEmpresaPlataforma = chamada("fichaEmpresaPlataforma", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]), tid = String(req.data?.tid || "");
  const [e, t, ls, ms2] = await Promise.all([EMPRESAS2.doc(tid).get(), T2(tid).get(), T2(tid).collection("lojas").get(), T2(tid).collection("membros").get()]);
  if (!t.exists) throw erro("not-found", "Empresa n\xE3o encontrada.");
  const contas = await Promise.all(ms2.docs.map((m) => auth2.getUser(m.id).catch(() => null)));
  const equipe = [];
  for (let i = 0; i < ms2.docs.length; i++) {
    const m = ms2.docs[i], u = contas[i], mat = await garantirMatriculaMembro(tid, m.id).catch(() => m.get("matricula") || "");
    const cpf = soDigitos(m.get("cpf") || "");
    equipe.push({
      uid: m.id,
      nome: m.get("nome") || "",
      papel: m.get("papel"),
      papelNome: PAPEL[m.get("papel")] || m.get("papel"),
      matricula: mat,
      status: m.get("status") || "ATIVO",
      removido: !!m.get("removido"),
      email: m.get("email") || "",
      telefone: soDigitos(m.get("telefone") || ""),
      cpf: mascCpf(cpf),
      login: cpf.length === 11 ? `CPF ${mascCpf(cpf)} ou matr\xEDcula ${mat}` : `${u?.email || m.get("email") || ""}${mat ? ` ou matr\xEDcula ${mat}` : ""}`,
      lojas: (m.get("lojas") || []).length,
      ultimoAcesso: u?.metadata?.lastSignInTime ? Date.parse(u.metadata.lastSignInTime) || null : null,
      criadoEm: m.get("criadoEm") || null,
      contaBloqueada: !!u?.disabled,
      doisFatores: !!m.get("doisFatores") || !!u?.customClaims?.totp
    });
  }
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${tid}`);
    a.registrar({ operacao: "Admin Master consultou a ficha da empresa", uid: p.uid, nome: `${p.nome} (Admin Master)`, papel: "PLATAFORMA", alvo: tid });
    a.fechar();
  });
  const ordem = { ADMIN: 0, FINANCEIRO: 1, GERENTE: 2, CAIXA: 3, VENDEDOR: 4 };
  return {
    empresa: {
      tid,
      codigo: codigoEmpresa(tid),
      nome: t.get("nome") || e.get("nomeFantasia") || "",
      razaoSocial: e.get("razaoSocial") || "",
      cnpj: e.get("cnpj") || "",
      cidade: e.get("cidade") || "",
      uf: e.get("uf") || "",
      situacao: t.get("situacao") || "ATIVA",
      plano: e.get("plano") || null,
      assinatura: e.get("assinatura") || null,
      responsavel: { nome: e.get("responsavelNome") || "", email: e.get("responsavelEmail") || "", telefone: soDigitos(e.get("responsavelTelefone") || "") },
      criadoEm: e.get("criadoEm") || null,
      bloqueioVendas: t.get("bloqueioVendas")?.ativo ? t.get("bloqueioVendas") : null
    },
    lojas: ls.docs.map((l) => ({ id: l.id, nome: l.get("nome"), codigo: l.get("codigo"), situacao: l.get("situacao") })),
    equipe: equipe.sort((a, b) => (ordem[a.papel] ?? 9) - (ordem[b.papel] ?? 9) || a.nome.localeCompare(b.nome))
  };
});
var reenviarAcessoMembro = chamada("reenviarAcessoMembro", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]), tid = String(req.data?.tid || ""), uid = String(req.data?.uid || "");
  const [t, m] = await Promise.all([T2(tid).get(), T2(tid).collection("membros").doc(uid).get()]);
  if (!t.exists || !m.exists) throw erro("not-found", "Pessoa n\xE3o encontrada.");
  if (m.get("status") === "BLOQUEADO" || m.get("removido")) throw erro("failed-precondition", "A pessoa est\xE1 bloqueada ou foi removida: a empresa precisa liberar antes.");
  const u = await auth2.getUser(uid);
  const mat = await garantirMatriculaMembro(tid, uid).catch(() => m.get("matricula") || "");
  const cpf = soDigitos(m.get("cpf") || "");
  const topo = `Ol\xE1, ${primeiro(m.get("nome"))}! Aqui \xE9 do DATACON.

Seu acesso \xE0 ${t.get("nome") || "empresa"} (c\xF3digo ${codigoEmpresa(tid)}):

Matr\xEDcula: ${mat}
Login: ${cpf.length === 11 ? "seu CPF ou a sua matr\xEDcula" : `${u.email} ou a sua matr\xEDcula`}
Perfil: ${PAPEL[m.get("papel")] || m.get("papel")}`;
  const fim = `Depois entre em ${APP_URL.value()} com a matr\xEDcula ou o CPF e a senha nova.`;
  const email = String(m.get("email") || "").trim();
  const emailMascarado = email.replace(/^(.).*(@.*)$/, "$1***$2");
  let emailEnviado = false, emailErro = null;
  if (!email) emailErro = "A pessoa n\xE3o tem e-mail cadastrado. O administrador da empresa gera o link de ativa\xE7\xE3o na tela de usu\xE1rios.";
  else if (!emailLigado()) emailErro = "E-mail autom\xE1tico desligado (Brevo n\xE3o configurado). O administrador da empresa gera o link de ativa\xE7\xE3o na tela de usu\xE1rios.";
  else {
    const link = await auth2.generatePasswordResetLink(u.email, { url: `${APP_URL.value()}/entrar` });
    const corpo = `${topo}

Crie a sua senha nova (6 n\xFAmeros) por este link, v\xE1lido por 1 hora:
${link}

${fim}`;
    const r = await enviarEmail(email, "Seu acesso ao DATACON", corpo, "reenvio-acesso");
    emailEnviado = r.ok;
    emailErro = r.ok ? null : r.erro || "Falha no envio";
  }
  const msg = `${topo}

${emailEnviado ? `Mandamos para o seu e-mail cadastrado (${emailMascarado}) o link para criar a senha nova, v\xE1lido por 1 hora.` : "Pe\xE7a ao administrador da sua empresa um link de ativa\xE7\xE3o novo."}

${fim}`;
  await db.runTransaction(async (tx) => {
    const aP = await prepararAuditoria(db, tx, "plataforma"), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    aP.registrar({ operacao: "Acesso reenviado para usu\xE1rio de empresa", uid: p.uid, nome: p.nome, papel: p.papel, alvo: `${tid}/${uid}` });
    aT.registrar({ operacao: "DATACON reenviou o acesso do usu\xE1rio", uid: p.uid, nome: `${p.nome} (DATACON)`, papel: "PLATAFORMA", alvo: uid });
    aP.fechar();
    aT.fechar();
  });
  return { ok: true, emailEnviado, emailErro, email: email || null, telefone: soDigitos(m.get("telefone") || ""), mensagem: msg, matricula: mat };
});
async function publicarPlanosSite() {
  const s = await PLANOS.get();
  const itens = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => x.ativo !== false && x.noSite !== false).sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || (Number(a.valorMensal) || 0) - (Number(b.valorMensal) || 0)).map((x) => ({ id: x.id, nome: x.nome, valorMensal: Number(x.valorMensal) || 0, valorAnual: Number(x.valorAnual) || 0, descricao: x.descricao || "", recursos: Array.isArray(x.recursos) ? x.recursos : [], destaque: !!x.destaque, limiteLojas: x.limiteLojas || null, limiteUsuarios: x.limiteUsuarios || null, selo: x.selo || "" }));
  await db.collection("statusSistema").doc("planosSite").set({ itens, atualizadoEm: agora(), cadastro: `${(() => {
    try {
      return new URL(APP_URL.value()).origin;
    } catch {
      return "https://nexumrh.github.io";
    }
  })()}/administrador/cadastro` });
  return itens.length;
}
var publicarSite = chamada("publicarSite", async (req) => {
  await exigirPlataforma(req, ["OWNER"]);
  return { planos: await publicarPlanosSite() };
});
var listarModelosIA = chamada("listarModelosIA", async (req) => {
  await exigirPlataforma(req, ["OWNER"]);
  const d = req.data || {}, cfg = await P2.doc("ia").get();
  const url = String(d.url || cfg.get("url") || "").trim(), chave = String(d.chave || "") || (cfg.get("chave") ? decifrar(await chaveDaPlataforma(), cfg.get("chave")) : "");
  if (!/^https:\/\//.test(url) || !chave) throw erro("invalid-argument", "Informe o endere\xE7o e a chave do provedor.");
  const base = url.replace(/\/chat\/completions\/?$/, "");
  const r = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${chave}` }, signal: AbortSignal.timeout(15e3) }).catch((e) => {
    throw erro("failed-precondition", `O provedor n\xE3o respondeu: ${e?.message || e}`);
  });
  if (!r.ok) throw erro("failed-precondition", r.status === 401 || r.status === 403 ? "Chave de API recusada pelo provedor." : `O provedor respondeu ${r.status}.`);
  const j = await r.json().catch(() => ({}));
  const itens = (j.data || j.models || []).map((m) => ({ id: String(m.id || m.name || "").replace(/^models\//, ""), ativo: m.active !== false, dono: m.owned_by || "", contexto: m.context_window || null })).filter((m) => m.id && m.ativo && !/whisper|tts|guard|embed|vision-preview|distil/i.test(m.id)).sort((a, b) => a.id.localeCompare(b.id));
  return { itens: itens.slice(0, 80) };
});

// ../functions/src/plataforma.ts
init_email();
init_firestore();
init_contexto();
init_comum();
init_auditoria();
init_valida();
var P3 = db.collection("plataforma");
var EMPRESAS3 = P3.doc("registro").collection("empresas");
var SOLIC = P3.doc("registro").collection("solicitacoes");
var CNPJS = P3.doc("registro").collection("cnpjs");
var PLANOS2 = P3.doc("registro").collection("planos");
var EQUIPE2 = P3.doc("equipe").collection("usuarios");
var CONFIG = P3.doc("config");
var CONTADORES = P3.doc("contadores");
var solicitarCadastroEmpresa = chamada("solicitarCadastroEmpresa", async (req) => {
  const uid = exigirLogin(req);
  if (req.auth.token.plat) throw erro("permission-denied", "Contas da plataforma n\xE3o solicitam cadastro de empresa.");
  if (!req.auth.token.email_verified) throw erro("failed-precondition", "Confirme o seu e-mail antes de enviar a solicita\xE7\xE3o (enviamos um link para a sua caixa de entrada).");
  const d = req.data || {};
  const s = {
    razaoSocial: texto(d.razaoSocial, 150),
    nomeFantasia: texto(d.nomeFantasia, 100),
    cnpj: soDigitos(d.cnpj),
    cidade: texto(d.cidade, 80),
    uf: texto(d.uf, 2).toUpperCase(),
    qtdLojas: Math.max(1, Math.min(999, Number(d.qtdLojas) || 1)),
    planoDesejado: texto(d.planoDesejado, 40),
    ramo: ramoDe(d.ramo),
    responsavel: { nome: texto(d.responsavelNome, 120), cpf: soDigitos(d.responsavelCpf), telefone: soDigitos(d.responsavelTelefone), email: String(req.auth.token.email || "").toLowerCase() }
  };
  if (s.razaoSocial.length < 3) throw erro("invalid-argument", "Informe a raz\xE3o social.");
  if (!cnpjValido(s.cnpj)) throw erro("invalid-argument", "CNPJ inv\xE1lido.");
  if (!s.cidade || !UFS.includes(s.uf)) throw erro("invalid-argument", "Informe a cidade e a UF.");
  if (s.responsavel.nome.split(" ").length < 2) throw erro("invalid-argument", "Informe o nome completo do respons\xE1vel.");
  if (!cpfValido(s.responsavel.cpf)) throw erro("invalid-argument", "CPF do respons\xE1vel inv\xE1lido.");
  if (s.responsavel.telefone.length < 10) throw erro("invalid-argument", "Informe o telefone do respons\xE1vel com DDD.");
  if (d.aceiteTermos !== true) throw erro("invalid-argument", "\xC9 preciso aceitar os termos de uso e a pol\xEDtica de privacidade.");
  const pend = await SOLIC.where("solicitanteUid", "==", uid).where("status", "==", "PENDENTE").limit(1).get();
  if (!pend.empty) throw erro("already-exists", "Voc\xEA j\xE1 tem uma solicita\xE7\xE3o em an\xE1lise.");
  const ref = SOLIC.doc();
  await db.runTransaction(async (tx) => {
    const cn = await tx.get(CNPJS.doc(s.cnpj));
    if (cn.exists) throw erro("already-exists", "Este CNPJ j\xE1 possui ambiente no DATACON ou solicita\xE7\xE3o em an\xE1lise.");
    const a = await prepararAuditoria(db, tx, "plataforma");
    tx.create(CNPJS.doc(s.cnpj), { situacao: "SOLICITADO", solicitacaoId: ref.id, em: agora() });
    tx.create(ref, { ...s, status: "PENDENTE", solicitanteUid: uid, criadoEm: agora(), aceiteTermosEm: agora() });
    tx.set(db.collection("contas").doc(uid), { email: s.responsavel.email, nome: s.responsavel.nome }, { merge: true });
    a.registrar({ operacao: "Solicita\xE7\xE3o de cadastro de empresa", uid, nome: s.responsavel.nome, alvo: ref.id, depois: { razaoSocial: s.razaoSocial, cnpj: s.cnpj, ramo: RAMOS[s.ramo].nome } });
    a.fechar();
  });
  const empresa = s.nomeFantasia || s.razaoSocial;
  if ((await CONFIG.get()).get("aprovarEmpresasAuto") !== false) {
    const r = await aprovarSolicitacao(ref.id, { uid: "SISTEMA", nome: "Aprova\xE7\xE3o autom\xE1tica", papel: "PLATAFORMA" }).catch(() => null);
    if (r) return { id: ref.id, aprovada: true, tid: r.tid, matricula: r.matricula };
  }
  await enviarModelo("recebido", { nome: s.responsavel.nome, empresa, email: s.responsavel.email }, "solicitacao:" + ref.id);
  const donos = await db.collection("plataforma").doc("equipe").collection("usuarios").where("papel", "==", "OWNER").get().catch(() => null);
  for (const d2 of donos?.docs || []) if (d2.get("email") && d2.get("teste") !== true && d2.get("ativo") !== false)
    await enviarEmail(d2.get("email"), `Nova empresa para aprovar: ${empresa}`, `Ol\xE1!

A empresa ${empresa} (CNPJ ${s.cnpj}) pediu cadastro no DATACON.
Ramo: ${RAMOS[s.ramo].nome}
Respons\xE1vel: ${s.responsavel.nome} \xB7 ${s.responsavel.email}

Analise em Solicita\xE7\xF5es de empresas:
${links().sistema}plataforma

Equipe DATACON`, "aviso-dono:" + ref.id);
  return { id: ref.id };
});
var aprovarEmpresa = chamada("aprovarEmpresa", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]);
  const id2 = String(req.data?.solicitacaoId || "");
  if (!id2) throw erro("invalid-argument", "Solicita\xE7\xE3o n\xE3o informada.");
  return aprovarSolicitacao(id2, { uid: p.uid, nome: p.nome, papel: "OWNER" });
});
async function aprovarSolicitacao(id2, p) {
  const r = await db.runTransaction(async (tx) => {
    const sRef = SOLIC.doc(id2), cnt = CONTADORES;
    const [s, c] = await Promise.all([tx.get(sRef), tx.get(cnt)]);
    if (!s.exists) throw erro("not-found", "Solicita\xE7\xE3o n\xE3o encontrada.");
    if (s.get("status") !== "PENDENTE") throw erro("failed-precondition", "Esta solicita\xE7\xE3o j\xE1 foi analisada.");
    const n = (Number(c.get("tenant")) || 0) + 1, tid = codigo("TENANT", n, 4);
    const aP = await prepararAuditoria(db, tx, "plataforma");
    const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    const sol = s.data(), adminUid = String(sol.solicitanteUid), resp = sol.responsavel;
    const nome = sol.nomeFantasia || sol.razaoSocial, T15 = db.collection("tenants").doc(tid);
    tx.set(cnt, { tenant: n }, { merge: true });
    tx.create(T15, {
      nome,
      codigo: codigoEmpresa(tid),
      situacao: "ATIVA",
      criadoEm: agora(),
      permissoes: {},
      config: { vendedorExigeAprovacaoAdmin: true, descontoMaxVendedorPct: 0, parcelasMax: 12, validadeOrcamentoDias: 7, reservaMinutos: 60, ramo: ramoDe(sol.ramo), taxaServicoPct: ramoDe(sol.ramo) === "RESTAURANTE" ? 10 : 0 }
    });
    tx.create(T15.collection("membros").doc(adminUid), { nome: resp.nome, cpf: resp.cpf, email: resp.email, papel: "ADMIN", lojas: [], status: "ATIVO", criadoEm: agora(), origem: "CADASTRO_EMPRESA" });
    tx.create(T15.collection("cpfs").doc(resp.cpf), { uid: adminUid });
    tx.create(EMPRESAS3.doc(tid), {
      tenantId: tid,
      codigo: codigoEmpresa(tid),
      razaoSocial: sol.razaoSocial,
      nomeFantasia: sol.nomeFantasia,
      cnpj: sol.cnpj,
      cidade: sol.cidade,
      uf: sol.uf,
      situacao: "ATIVA",
      plano: sol.planoDesejado || null,
      assinatura: { situacao: "SEM_PLANO" },
      limiteLojas: null,
      limiteUsuarios: null,
      qtdLojas: 0,
      qtdUsuarios: 1,
      adminUid,
      responsavelNome: resp.nome,
      responsavelEmail: resp.email,
      responsavelTelefone: resp.telefone || null,
      criadoEm: agora(),
      solicitacaoId: id2
    });
    tx.set(CNPJS.doc(sol.cnpj), { situacao: "ATIVO", tenantId: tid }, { merge: true });
    tx.update(sRef, { status: "APROVADA", analisadoPor: p.uid, analisadoEm: agora(), tenantId: tid });
    tx.set(db.collection("contas").doc(adminUid), { tenants: FieldValue.arrayUnion(tid) }, { merge: true });
    aP.registrar({ operacao: p.uid === "SISTEMA" ? "Empresa aprovada automaticamente e ambiente criado" : "Empresa aprovada e ambiente criado", uid: p.uid, nome: p.nome, papel: p.papel, alvo: tid, depois: { solicitacaoId: id2, razaoSocial: sol.razaoSocial } });
    aT.registrar({ operacao: "Ambiente da empresa criado", uid: p.uid, nome: "Plataforma DATACON", papel: "PLATAFORMA", alvo: tid, depois: { administrador: resp.nome } });
    notificar(tx, tid, adminUid, "APROVACAO_CADASTRO", `Cadastro aprovado. A empresa ${nome} (c\xF3digo ${codigoEmpresa(tid)}) est\xE1 pronto: configure a empresa e cadastre as lojas.`);
    aP.fechar();
    aT.fechar();
    return { tid, resp, nome, adminUid };
  });
  const matricula = await garantirMatriculaMembro(r.tid, r.adminUid).catch(() => "");
  await garantirIdEmpresa(r.tid).catch(() => null);
  const em = await enviarModelo("aprovada", { nome: r.resp?.nome, empresa: r.nome, email: r.resp?.email, matricula }, "aprovacao:" + r.tid);
  return { tid: r.tid, matricula, emailEnviado: em.ok };
}
var reprovarEmpresa = chamada("reprovarEmpresa", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]);
  const id2 = String(req.data?.solicitacaoId || ""), motivo = texto(req.data?.motivo, 500);
  if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo da reprova\xE7\xE3o.");
  await db.runTransaction(async (tx) => {
    const sRef = SOLIC.doc(id2), s = await tx.get(sRef);
    if (!s.exists) throw erro("not-found", "Solicita\xE7\xE3o n\xE3o encontrada.");
    if (s.get("status") !== "PENDENTE") throw erro("failed-precondition", "Esta solicita\xE7\xE3o j\xE1 foi analisada.");
    const a = await prepararAuditoria(db, tx, "plataforma");
    tx.update(sRef, { status: "REPROVADA", motivo, analisadoPor: p.uid, analisadoEm: agora() });
    tx.delete(CNPJS.doc(String(s.get("cnpj"))));
    a.registrar({ operacao: "Solicita\xE7\xE3o de empresa reprovada", uid: p.uid, nome: p.nome, papel: "OWNER", alvo: id2, motivo });
    a.fechar();
    return { resp: s.get("responsavel"), empresa: s.get("nomeFantasia") || s.get("razaoSocial") };
  }).then(async (x) => {
    await enviarModelo("reprovada", { nome: x.resp?.nome, empresa: x.empresa, email: x.resp?.email, motivo }, "reprovacao:" + id2);
  });
  return { ok: true };
});
var alterarSituacaoEmpresa = chamada("alterarSituacaoEmpresa", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]);
  const tid = String(req.data?.tenantId || ""), situacao2 = String(req.data?.situacao || ""), motivo = texto(req.data?.motivo, 500);
  if (!["ATIVA", "SUSPENSA"].includes(situacao2)) throw erro("invalid-argument", "Situa\xE7\xE3o inv\xE1lida.");
  if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo.");
  await db.runTransaction(async (tx) => {
    const e = await tx.get(EMPRESAS3.doc(tid));
    if (!e.exists) throw erro("not-found", "Empresa n\xE3o encontrada.");
    if (e.get("situacao") === situacao2) throw erro("failed-precondition", `A empresa j\xE1 est\xE1 ${situacao2 === "ATIVA" ? "ativa" : "suspensa"}.`);
    const aP = await prepararAuditoria(db, tx, "plataforma"), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    tx.update(EMPRESAS3.doc(tid), { situacao: situacao2, situacaoMotivo: motivo, situacaoEm: agora() });
    tx.update(db.collection("tenants").doc(tid), { situacao: situacao2 });
    const op = situacao2 === "ATIVA" ? "Ambiente da empresa reativado" : "Ambiente da empresa suspenso";
    aP.registrar({ operacao: op, uid: p.uid, nome: p.nome, papel: "OWNER", alvo: tid, motivo, antes: { situacao: e.get("situacao") }, depois: { situacao: situacao2 } });
    aT.registrar({ operacao: op, uid: p.uid, nome: "Plataforma DATACON", papel: "PLATAFORMA", alvo: tid, motivo });
    notificar(tx, tid, "ADMIN", "SITUACAO_EMPRESA", `${op} pela plataforma. Motivo: ${motivo}`);
    aP.fechar();
    aT.fechar();
  });
  return { ok: true };
});
var salvarPlano = chamada("salvarPlano", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]);
  const d = req.data || {};
  const plano = {
    nome: texto(d.nome, 60),
    valorMensal: Math.max(0, Math.round(Number(d.valorMensal) * 100) / 100 || 0),
    limiteLojas: d.limiteLojas ? Math.max(1, Math.floor(Number(d.limiteLojas))) : null,
    limiteUsuarios: d.limiteUsuarios ? Math.max(1, Math.floor(Number(d.limiteUsuarios))) : null,
    descricao: texto(d.descricao, 300),
    ativo: d.ativo !== false,
    atualizadoEm: agora(),
    valorAnual: Math.max(0, Math.round(Number(d.valorAnual) * 100) / 100 || 0),
    ordem: Math.floor(Number(d.ordem) || 0),
    destaque: d.destaque === true,
    noSite: d.noSite !== false,
    selo: texto(d.selo, 30),
    recursos: (Array.isArray(d.recursos) ? d.recursos : String(d.recursos || "").split("\n")).map((x) => texto(x, 90)).filter(Boolean).slice(0, 14)
  };
  if (plano.nome.length < 2) throw erro("invalid-argument", "Informe o nome do plano.");
  const ref = d.id ? PLANOS2.doc(String(d.id)) : PLANOS2.doc();
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(ref), a = await prepararAuditoria(db, tx, "plataforma");
    tx.set(ref, plano, { merge: true });
    a.registrar({ operacao: ant.exists ? "Plano alterado" : "Plano criado", uid: p.uid, nome: p.nome, papel: "OWNER", alvo: ref.id, antes: ant.data() || null, depois: plano });
    a.fechar();
  });
  await publicarPlanosSite().catch(() => null);
  return { id: ref.id };
});
var definirAssinatura = chamada("definirAssinatura", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]);
  const d = req.data || {}, tid = String(d.tenantId || "");
  const situacao2 = String(d.situacao || "");
  if (!["EM_DIA", "PENDENTE", "ATRASADA", "CANCELADA", "CORTESIA"].includes(situacao2)) throw erro("invalid-argument", "Situa\xE7\xE3o da assinatura inv\xE1lida.");
  await db.runTransaction(async (tx) => {
    const [e, pl] = await Promise.all([tx.get(EMPRESAS3.doc(tid)), d.planoId ? tx.get(PLANOS2.doc(String(d.planoId))) : Promise.resolve(null)]);
    if (!e.exists) throw erro("not-found", "Empresa n\xE3o encontrada.");
    if (d.planoId && !pl?.exists) throw erro("not-found", "Plano n\xE3o encontrado.");
    const a = await prepararAuditoria(db, tx, "plataforma");
    const assinatura2 = { situacao: situacao2, planoId: d.planoId || null, valor: Math.max(0, Number(d.valor) || Number(pl?.get("valorMensal")) || 0), diaVencimento: Math.min(28, Math.max(1, Number(d.diaVencimento) || 10)), atualizadaEm: agora() };
    tx.update(EMPRESAS3.doc(tid), { assinatura: assinatura2, plano: pl?.get("nome") || e.get("plano") || null, limiteLojas: pl?.get("limiteLojas") ?? null, limiteUsuarios: pl?.get("limiteUsuarios") ?? null });
    a.registrar({ operacao: "Assinatura alterada", uid: p.uid, nome: p.nome, papel: "OWNER", alvo: tid, antes: e.get("assinatura") || null, depois: assinatura2 });
    a.fechar();
  });
  return { ok: true };
});
var salvarMembroPlataforma = chamada("salvarMembroPlataforma", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]);
  const d = req.data || {}, email = String(d.email || "").trim().toLowerCase(), nome = texto(d.nome, 120);
  if (d.uid) {
    const uid = String(d.uid), ativo = d.ativo === true;
    if (uid === p.uid) throw erro("failed-precondition", "Voc\xEA n\xE3o pode desativar o pr\xF3prio acesso.");
    await db.runTransaction(async (tx) => {
      const u = await tx.get(EQUIPE2.doc(uid));
      if (!u.exists || u.get("papel") === "OWNER") throw erro("failed-precondition", "S\xF3 a equipe de suporte pode ser alterada aqui.");
      const a = await prepararAuditoria(db, tx, "plataforma");
      tx.update(EQUIPE2.doc(uid), { ativo });
      a.registrar({ operacao: ativo ? "Acesso de suporte reativado" : "Acesso de suporte desativado", uid: p.uid, nome: p.nome, papel: "OWNER", alvo: uid });
      a.fechar();
    });
    if (!ativo) await auth2.revokeRefreshTokens(uid);
    return { ok: true };
  }
  if (!emailValido(email) || nome.length < 3) throw erro("invalid-argument", "Informe nome e e-mail v\xE1lidos.");
  let user;
  try {
    user = await auth2.getUserByEmail(email);
  } catch {
    user = await auth2.createUser({ email, displayName: nome, emailVerified: false });
  }
  const cl = user.customClaims || {};
  if (cl.tid) throw erro("failed-precondition", "Este e-mail j\xE1 \xE9 usado por um usu\xE1rio de empresa. Use outro e-mail para a equipe da plataforma.");
  await auth2.setCustomUserClaims(user.uid, { ...cl.exige2fa ? { exige2fa: true, mfa: cl.mfa, mfas: cl.mfas || [] } : {}, plat: "SUPORTE" });
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, "plataforma");
    tx.set(EQUIPE2.doc(user.uid), { nome, email, papel: "SUPORTE", ativo: true, criadoEm: agora(), criadoPor: p.uid });
    a.registrar({ operacao: "Membro de suporte cadastrado", uid: p.uid, nome: p.nome, papel: "OWNER", alvo: user.uid, depois: { nome, email } });
    a.fechar();
  });
  const link = await auth2.generatePasswordResetLink(email);
  return { uid: user.uid, link };
});
var CAT_BLOQUEIO = { FRAUDE: "Suspeita de fraude", ABUSO: "Uso indevido", CONTRATO: "Ordem contratual ou judicial", PEDIDO_EMPRESA: "Pedido da empresa", SEGURANCA: "Seguran\xE7a da conta", OUTRO: "Outro motivo" };
var PAPEIS_EMP = { ADMIN: "Administrador", GERENTE: "Gerente", VENDEDOR: "Vendedor", CAIXA: "Caixa", FINANCEIRO: "Financeiro", SUPORTE_INT: "Suporte interno" };
var mascarar = (login) => login.includes("@") ? login.replace(/^(.{2}).*(@.*)$/, "$1\u2022\u2022\u2022$2") : `\u2022\u2022\u2022.${soDigitos(login).slice(3, 6)}.\u2022\u2022\u2022-${soDigitos(login).slice(9)}`;
async function contaPorLogin(login) {
  const mat = normMatricula(login);
  if (mat && !/^\d{11}$/.test(login.replace(/\D/g, ""))) {
    const m = await db.collection("matriculas").doc(mat).get();
    if (m.exists) return auth2.getUser(String(m.get("uid")));
  }
  const email = login.includes("@") ? login.toLowerCase() : emailDoCpf(login);
  try {
    return await auth2.getUserByEmail(email);
  } catch {
    throw erro("not-found", "Nenhuma conta com este CPF, e-mail ou matr\xEDcula.");
  }
}
var consultarContaPlataforma = chamada("consultarContaPlataforma", async (req) => {
  await exigirPlataforma(req, ["OWNER"]);
  const login = String(req.data?.login || "").trim();
  if (login.length < 5) throw erro("invalid-argument", "Informe o CPF ou o e-mail.");
  const u = await contaPorLogin(login), cl = u.customClaims || {}, conta3 = await db.collection("contas").doc(u.uid).get();
  const emp = cl.tid ? await db.collection("tenants").doc(cl.tid).get() : null;
  return {
    uid: u.uid,
    nome: u.displayName || conta3.get("nome") || "",
    login: mascarar(login),
    tipo: cl.plat ? cl.plat === "OWNER" ? "Propriet\xE1rio da plataforma" : "Equipe de suporte DATACON" : PAPEIS_EMP[cl.papel] || "Usu\xE1rio de empresa",
    empresa: emp?.exists ? `${emp.get("nome")} (c\xF3digo ${emp.get("codigo") || codigoEmpresa(emp.id)})` : null,
    protegida: cl.plat === "OWNER",
    bloqueado: !!u.disabled,
    criadoEm: Date.parse(u.metadata.creationTime) || null,
    ultimoAcesso: Date.parse(u.metadata.lastSignInTime || "") || null,
    bloqueio: conta3.get("bloqueadoPlataforma") ? { motivo: conta3.get("bloqueioMotivo"), categoria: conta3.get("bloqueioCategoria") || null, em: conta3.get("bloqueioEm"), por: conta3.get("bloqueioPor") || null } : null
  };
});
var listarBloqueiosPlataforma = chamada("listarBloqueiosPlataforma", async (req) => {
  await exigirPlataforma(req, ["OWNER"]);
  const s = await db.collection("contas").where("bloqueadoPlataforma", "==", true).limit(300).get();
  return { itens: s.docs.map((d) => ({ uid: d.id, nome: d.get("bloqueioNome") || d.get("nome") || "", login: d.get("bloqueioLogin") || "", motivo: d.get("bloqueioMotivo") || "", categoria: d.get("bloqueioCategoria") || null, em: d.get("bloqueioEm") || 0, por: d.get("bloqueioPor") || "" })).sort((a, b) => b.em - a.em), categorias: CAT_BLOQUEIO };
});
var bloquearAcessoPlataforma = chamada("bloquearAcessoPlataforma", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]);
  const d = req.data || {}, bloquear = d.bloquear === true, motivo = texto(d.motivo, 300), categoria = d.categoria in CAT_BLOQUEIO ? d.categoria : "OUTRO";
  const login = String(d.login || "").trim();
  if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo.");
  const user = d.uid ? await auth2.getUser(String(d.uid)).catch(() => {
    throw erro("not-found", "Conta n\xE3o encontrada.");
  }) : await contaPorLogin(login);
  if ((user.customClaims || {}).plat === "OWNER") throw erro("failed-precondition", "A conta do propriet\xE1rio n\xE3o pode ser bloqueada.");
  await auth2.updateUser(user.uid, { disabled: bloquear });
  if (bloquear) await auth2.revokeRefreshTokens(user.uid);
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, "plataforma");
    tx.set(db.collection("contas").doc(user.uid), {
      bloqueadoPlataforma: bloquear,
      bloqueioMotivo: motivo,
      bloqueioCategoria: categoria,
      bloqueioEm: agora(),
      bloqueioPor: p.nome,
      bloqueioNome: user.displayName || "",
      ...login ? { bloqueioLogin: mascarar(login) } : {},
      historicoBloqueio: FieldValue.arrayUnion({ acao: bloquear ? "BLOQUEIO" : "DESBLOQUEIO", motivo, categoria, em: agora(), por: p.nome })
    }, { merge: true });
    a.registrar({ operacao: bloquear ? "Acesso \xE0 plataforma bloqueado" : "Acesso \xE0 plataforma desbloqueado", uid: p.uid, nome: p.nome, papel: "OWNER", alvo: user.uid, motivo: `${CAT_BLOQUEIO[categoria]}: ${motivo}` });
    a.fechar();
  });
  return { ok: true, nome: user.displayName || "" };
});
var salvarConfigPlataforma = chamada("salvarConfigPlataforma", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]);
  const cfg = { aprovarUsuariosEmpresas: req.data?.aprovarUsuariosEmpresas === true, aprovarEmpresasAuto: req.data?.aprovarEmpresasAuto !== false, atualizadoEm: agora() };
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(CONFIG), a = await prepararAuditoria(db, tx, "plataforma");
    tx.set(CONFIG, cfg, { merge: true });
    a.registrar({ operacao: "Configura\xE7\xE3o da plataforma alterada", uid: p.uid, nome: p.nome, papel: "OWNER", antes: ant.data() || null, depois: cfg });
    a.fechar();
  });
  return { ok: true };
});
var REFS = { EMPRESAS: EMPRESAS3, SOLIC, CNPJS, PLANOS: PLANOS2, EQUIPE: EQUIPE2, CONFIG, CONTADORES };

// ../functions/src/empresa.ts
init_contexto();
init_comum();
init_auditoria();
init_cadeia();
init_perms();
init_valida();
var salvarConfiguracoes = chamada("salvarConfiguracoes", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "configuracoes.alterar");
  const d = req.data || {};
  const config = {
    vendedorExigeAprovacaoAdmin: d.vendedorExigeAprovacaoAdmin !== false,
    descontoMaxVendedorPct: Math.max(0, Math.min(100, Number(d.descontoMaxVendedorPct) || 0)),
    descontoMaxGerentePct: Math.max(0, Math.min(100, Number(d.descontoMaxGerentePct) || 0)),
    parcelasMax: [10, 12].includes(Number(d.parcelasMax)) ? Number(d.parcelasMax) : 12,
    validadeOrcamentoDias: Math.max(1, Math.min(60, Number(d.validadeOrcamentoDias) || 7)),
    reservaMinutos: Math.max(10, Math.min(72 * 60, Number(d.reservaMinutos) || 60)),
    garantiaDias: Math.max(90, Math.min(1095, Number(d.garantiaDias) || 90)),
    // ramo do negócio: muda menus, nomes e regras (os dados já cadastrados continuam)
    ramo: ramoDe(d.ramo),
    taxaServicoPct: Math.max(0, Math.min(20, Number(d.taxaServicoPct) || 0)),
    taxaEntrega: Math.max(0, Math.min(500, Math.round((Number(d.taxaEntrega) || 0) * 100) / 100)),
    alertaValidadeDias: Math.max(7, Math.min(180, Math.floor(Number(d.alertaValidadeDias) || 60)))
  };
  const permissoes = limparOverrides(d.permissoes);
  const senhaCaixa = d.senhaCaixa === void 0 || d.senhaCaixa === null || d.senhaCaixa === "" ? null : String(d.senhaCaixa);
  if (senhaCaixa !== null && (senhaCaixa.length < 6 || senhaCaixa.length > 40)) throw erro("invalid-argument", "A senha do caixa precisa ter de 6 a 40 caracteres.");
  await db.runTransaction(async (tx) => {
    const t = await tx.get(c.tenantRef), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(c.tenantRef, { ...Object.fromEntries(Object.entries(config).map(([k, v]) => [`config.${k}`, v])), ...senhaCaixa !== null ? { "config.senhaCaixaHash": sha256(senhaCaixa) } : {}, permissoes });
    a.registrar({ operacao: "Configura\xE7\xF5es e permiss\xF5es alteradas", uid: c.uid, nome: c.nome, papel: c.papel, antes: { config: t.get("config"), permissoes: t.get("permissoes") }, depois: { config, permissoes } });
    a.fechar();
  });
  return { ok: true };
});
var salvarLoja = chamada("salvarLoja", async (req) => {
  const c = await exigirEmpresa(req);
  const d = req.data || {}, novo = !d.id;
  exigirPermissao(c, novo ? "lojas.cadastrar" : "lojas.alterar");
  const loja = {
    nome: texto(d.nome, 100),
    cnpj: soDigitos(d.cnpj) || null,
    endereco: { logradouro: texto(d.logradouro, 150), numero: texto(d.numero, 20), bairro: texto(d.bairro, 80), cidade: texto(d.cidade, 80), uf: texto(d.uf, 2).toUpperCase(), cep: soDigitos(d.cep) },
    telefone: soDigitos(d.telefone),
    responsavel: texto(d.responsavel, 120),
    atualizadoEm: agora()
  };
  if (loja.nome.length < 2) throw erro("invalid-argument", "Informe o nome da loja.");
  if (loja.cnpj && !cnpjValido(loja.cnpj)) throw erro("invalid-argument", "CNPJ da loja inv\xE1lido.");
  if (!loja.endereco.logradouro || !loja.endereco.cidade || !UFS.includes(loja.endereco.uf)) throw erro("invalid-argument", "Informe o endere\xE7o completo (rua, cidade e UF).");
  const L = c.tenantRef.collection("lojas"), ref = novo ? L.doc() : L.doc(String(d.id));
  const r = await db.runTransaction(async (tx) => {
    const cont = c.tenantRef.collection("meta").doc("contadores");
    const [ant, ct, emp] = await Promise.all([tx.get(ref), tx.get(cont), tx.get(REFS.EMPRESAS.doc(c.tid))]);
    if (!novo && !ant.exists) throw erro("not-found", "Loja n\xE3o encontrada.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (novo) {
      const lim = emp.get("limiteLojas"), qtd = Number(emp.get("qtdLojas")) || 0;
      if (lim && qtd >= lim) throw erro("resource-exhausted", `O plano da empresa permite ${lim} loja(s). Fale com o suporte DATACON para ampliar.`);
      const n = (Number(ct.get("loja")) || 0) + 1;
      tx.set(cont, { loja: n }, { merge: true });
      tx.create(ref, { ...loja, codigo: codigo("LOJ", n, 3), situacao: "ATIVA", criadoEm: agora(), criadoPor: c.uid });
      tx.update(REFS.EMPRESAS.doc(c.tid), { qtdLojas: qtd + 1 });
    } else tx.update(ref, loja);
    a.registrar({ operacao: novo ? "Loja cadastrada" : "Loja alterada", uid: c.uid, nome: c.nome, papel: c.papel, loja: ref.id, alvo: ref.id, antes: ant.data() || null, depois: loja });
    a.fechar();
    return { id: ref.id };
  });
  return r;
});
var alterarSituacaoLoja = chamada("alterarSituacaoLoja", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "lojas.alterar");
  const id2 = String(req.data?.id || ""), situacao2 = String(req.data?.situacao || ""), motivo = texto(req.data?.motivo, 300);
  if (!["ATIVA", "INATIVA"].includes(situacao2)) throw erro("invalid-argument", "Situa\xE7\xE3o inv\xE1lida.");
  if (motivo.length < 3) throw erro("invalid-argument", "Informe o motivo.");
  await db.runTransaction(async (tx) => {
    const ref = c.tenantRef.collection("lojas").doc(id2), l = await tx.get(ref);
    if (!l.exists) throw erro("not-found", "Loja n\xE3o encontrada.");
    if (l.get("suspensaPlataforma")) throw erro("failed-precondition", `Esta loja foi suspensa pelo SOLUTION (${l.get("situacaoMotivo") || "sem motivo"}). Fale com o SOLUTION.`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { situacao: situacao2, situacaoMotivo: motivo, situacaoEm: agora() });
    a.registrar({ operacao: situacao2 === "ATIVA" ? "Loja reativada" : "Loja desativada", uid: c.uid, nome: c.nome, papel: c.papel, loja: id2, alvo: id2, motivo, antes: { situacao: l.get("situacao") }, depois: { situacao: situacao2 } });
    a.fechar();
  });
  return { ok: true };
});
var lojasDaEmpresa = chamada("lojasDaEmpresa", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "transferencias.ver");
  const s = await c.tenantRef.collection("lojas").orderBy("codigo").get();
  return { lojas: s.docs.map((d) => ({ id: d.id, codigo: d.get("codigo"), nome: d.get("nome"), situacao: d.get("situacao"), minha: c.escopo === "todas" || c.lojas.includes(d.id) })) };
});
var salvarGuiaGarantia = chamada("salvarGuiaGarantia", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "configuracoes.alterar");
  const d = req.data || {}, n = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
  const logo = typeof d.logo === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(d.logo) && d.logo.length <= 2e5 ? d.logo : d.logo === null ? null : void 0;
  if (typeof d.logo === "string" && logo === void 0) throw erro("invalid-argument", "Logo inv\xE1lida ou grande demais (at\xE9 150 KB).");
  const g = {
    titulo: texto(d.titulo, 80) || "Certificado de garantia",
    texto: String(d.texto || "").slice(0, 2500).trim(),
    rodape: texto(d.rodape, 300),
    diasLojaAparelho: n(d.diasLojaAparelho, 1095),
    diasFabricanteAparelho: n(d.diasFabricanteAparelho, 1095),
    diasLojaAcessorio: n(d.diasLojaAcessorio, 1095),
    diasFabricanteAcessorio: n(d.diasFabricanteAcessorio, 1095),
    ...logo !== void 0 ? { logo } : {},
    atualizadoEm: agora()
  };
  if (g.texto.length < 20) throw erro("invalid-argument", "Escreva o texto da garantia.");
  await db.runTransaction(async (tx) => {
    const t = await tx.get(c.tenantRef), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(c.tenantRef, { guiaGarantia: { ...t.get("guiaGarantia") || {}, ...g } });
    a.registrar({ operacao: "Guia de garantia alterada", uid: c.uid, nome: c.nome, papel: c.papel, depois: { ...g, logo: logo ? "(imagem)" : logo } });
    a.fechar();
  });
  return { ok: true };
});

// ../functions/src/demo.ts
init_contexto();
init_comum();
init_idEmpresa2();
init_auditoria();
init_valida();
var EMPRESAS4 = db.collection("plataforma").doc("registro").collection("empresas");
var PAPEIS = ["ADMIN", "GERENTE", "VENDEDOR", "CAIXA"];
var tidDemo = (uid) => `DEMO-${uid.replace(/[^A-Za-z0-9]/g, "").slice(0, 20)}`;
var entrarEmpresaTeste = chamada("entrarEmpresaTeste", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
  const papel = String(req.data?.papel || "ADMIN");
  if (!PAPEIS.includes(papel)) throw erro("invalid-argument", "Perfil inv\xE1lido.");
  const ramo = req.data?.ramo ? ramoDe(req.data.ramo) : null;
  const tid = tidDemo(p.uid), T15 = db.collection("tenants").doc(tid);
  const email = (await auth2.getUser(p.uid)).email || "";
  const [t0, m0] = await Promise.all([T15.get(), T15.collection("membros").doc(p.uid).get()]);
  const jaPronto = t0.exists && t0.get("demoDe") === p.uid && m0.exists && m0.get("papel") === papel && m0.get("status") === "ATIVO" && (m0.get("lojas") || []).length > 0 && (!ramo || ramoDe(t0.get("config")?.ramo) === ramo);
  if (!jaPronto) await db.runTransaction(async (tx) => {
    const [t, m, lj] = await Promise.all([tx.get(T15), tx.get(T15.collection("membros").doc(p.uid)), tx.get(T15.collection("lojas"))]);
    const a = await prepararAuditoria(db, tx, `tenants/${tid}`);
    let lojas = lj.docs.filter((d) => d.get("situacao") === "ATIVA").map((d) => d.id);
    if (!t.exists) {
      const r = ramo || "CELULARES";
      tx.create(T15, {
        nome: "Empresa de teste",
        codigo: "DEMO",
        situacao: "ATIVA",
        demo: true,
        demoDe: p.uid,
        criadoEm: agora(),
        permissoes: {},
        config: { vendedorExigeAprovacaoAdmin: false, descontoMaxVendedorPct: 10, parcelasMax: 12, validadeOrcamentoDias: 7, reservaMinutos: 60, garantiaDias: 90, ramo: r, taxaServicoPct: r === "RESTAURANTE" ? 10 : 0, taxaEntrega: 0, alertaValidadeDias: 60 }
      });
      const loja = T15.collection("lojas").doc();
      tx.create(loja, { nome: "Loja de teste", cnpj: null, endereco: { logradouro: "Rua de Teste", numero: "1", bairro: "Centro", cidade: "Foz do Igua\xE7u", uf: "PR", cep: "85851000" }, telefone: "", responsavel: p.nome, codigo: codigo("LOJ", 1, 3), situacao: "ATIVA", criadoEm: agora(), criadoPor: p.uid, atualizadoEm: agora() });
      tx.set(T15.collection("meta").doc("contadores"), { loja: 1 }, { merge: true });
      tx.create(EMPRESAS4.doc(tid), {
        tenantId: tid,
        codigo: "DEMO",
        razaoSocial: "Empresa de teste (Admin Master)",
        nomeFantasia: "Empresa de teste",
        cnpj: "",
        situacao: "ATIVA",
        demo: true,
        plano: null,
        assinatura: { situacao: "CORTESIA" },
        limiteLojas: 5,
        limiteUsuarios: 20,
        qtdLojas: 1,
        qtdUsuarios: 1,
        adminUid: p.uid,
        responsavelNome: p.nome,
        responsavelEmail: email,
        criadoEm: agora()
      });
      lojas = [loja.id];
      a.registrar({ operacao: "Empresa de teste criada", uid: p.uid, nome: p.nome, papel: "PLATAFORMA", alvo: tid, depois: { ramo: RAMOS[r].nome } });
    } else {
      if (t.get("demoDe") !== p.uid) throw erro("permission-denied", "Empresa de teste de outra conta.");
      if (ramo && ramoDe(t.get("config")?.ramo) !== ramo) {
        tx.update(T15, { "config.ramo": ramo, ...ramo === "RESTAURANTE" && !t.get("config")?.taxaServicoPct ? { "config.taxaServicoPct": 10 } : {} });
        a.registrar({ operacao: "Ramo da empresa de teste alterado", uid: p.uid, nome: p.nome, papel: "PLATAFORMA", alvo: tid, depois: { ramo: RAMOS[ramo].nome } });
      }
    }
    tx.set(T15.collection("membros").doc(p.uid), { nome: `${p.nome || "Admin Master"} (teste)`, email, papel, lojas, status: "ATIVO", origem: "ADMIN_MASTER_TESTE", ...m.exists ? {} : { criadoEm: agora() }, atualizadoEm: agora() }, { merge: true });
    a.registrar({ operacao: "Admin Master entrou na empresa de teste", uid: p.uid, nome: p.nome, papel: "PLATAFORMA", alvo: tid, depois: { perfil: papel } });
    a.fechar();
  });
  await garantirIdEmpresa(tid).catch(() => null);
  const cl = (await auth2.getUser(p.uid)).customClaims || {};
  if (cl.tid !== tid) await auth2.setCustomUserClaims(p.uid, { ...cl, tid });
  return { tid, papel };
});
var sairEmpresaTeste = chamada("sairEmpresaTeste", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
  const { tid, ...resto } = (await auth2.getUser(p.uid)).customClaims || {};
  if (tid) await auth2.setCustomUserClaims(p.uid, resto);
  return { ok: true };
});

// ../functions/src/usuarios.ts
init_matriculas();
init_firestore();
init_contexto();
init_comum();
init_auditoria();
init_cadeia();
init_perms();
init_valida();
init_email();
var ATIVACOES = db.collection("ativacoes");
var CPFS = db.collection("cpfs");
var HORAS_ATIVACAO = 72;
var loginPorEmail = (papel) => papel === "ADMIN";
async function emailAcesso(d) {
  if (!d.email) return { emailEnviado: false, emailErro: "Cadastro sem e-mail." };
  const L = links(), caixa = d.papel === "CAIXA";
  const raiz2 = /datacon\/$/.test(L.sistema) ? L.sistema.replace(/datacon\/$/, "") : "";
  const portal = { ADMIN: "administrador/", FINANCEIRO: "administrador/", SUPORTE_INT: "administrador/", GERENTE: "gerente-datacon/", VENDEDOR: "vendedor-datacon/" };
  const entrar = caixa ? L.caixa : raiz2 && portal[d.papel] ? raiz2 + portal[d.papel] : L.sistema;
  const ate = new Date(d.expiraEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  const login = loginPorEmail(d.papel) ? "o seu e-mail" : "o seu CPF (s\xF3 os n\xFAmeros)";
  const corpo = `Ol\xE1, ${d.nome.split(" ")[0]}!

${d.empresa || "A sua empresa"} cadastrou voc\xEA no DATACON como ${NOME_PAPEL[d.papel]?.toLowerCase() || d.papel}.

1. Crie a sua senha neste link (vale at\xE9 ${ate}):
${d.link}

2. Depois, entre ${caixa ? "no DATACON CAIXA" : "no seu portal do DATACON"} com ${d.matricula ? `a sua matr\xEDcula ${d.matricula} (digite s\xF3 os n\xFAmeros: ${d.matricula.slice(1)}) ou ${login}` : login} e a senha que voc\xEA criou:
${entrar}
${d.matricula ? `
Sua matr\xEDcula: ${d.matricula}
` : ""}
Se voc\xEA n\xE3o esperava este e-mail, ignore. N\xE3o compartilhe o link com ningu\xE9m.`;
  const r = await enviarEmail(d.email, caixa ? "Seu acesso ao DATACON CAIXA" : "Seu acesso ao DATACON", corpo, "acesso-usuario");
  return { emailEnviado: r.ok, emailErro: r.ok ? null : r.erro || null };
}
async function lojasValidas(c, lojas, papel) {
  const l = Array.isArray(lojas) ? [...new Set(lojas.map(String))].slice(0, 50) : [];
  if (["ADMIN", "FINANCEIRO", "SUPORTE_INT"].includes(papel)) return [];
  if (!l.length) throw erro("invalid-argument", "Escolha ao menos uma loja para este usu\xE1rio.");
  const snaps = await db.getAll(...l.map((id2) => c.tenantRef.collection("lojas").doc(id2)));
  for (const s of snaps) {
    if (!s.exists) throw erro("invalid-argument", "Loja inexistente na empresa.");
    if (s.get("situacao") !== "ATIVA") throw erro("invalid-argument", `A loja ${s.get("nome")} est\xE1 inativa.`);
    if (c.escopo !== "todas" && !c.lojas.includes(s.id)) throw erro("permission-denied", "Voc\xEA s\xF3 cadastra usu\xE1rios nas suas lojas.");
  }
  return l;
}
function emitirAtivacao(tx, tid, conviteId) {
  const { token, hash } = novoToken(), expiraEm = agora() + HORAS_ATIVACAO * 36e5;
  tx.set(ATIVACOES.doc(hash), { tid, conviteId, expiraEm, criadoEm: agora() });
  return { link: `${APP_URL.value()}/ativar?t=${token}`, expiraEm, hash };
}
var cadastrarUsuario = chamada("cadastrarUsuario", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "usuarios.cadastrar");
  const d = req.data || {}, papel = String(d.papel || "");
  if (!PAPEIS_EMPRESA.includes(papel)) throw erro("invalid-argument", "Perfil inv\xE1lido.");
  if (!podeCadastrarPapel(c.papel, papel, c.overrides)) throw erro("permission-denied", `Seu perfil n\xE3o cadastra ${NOME_PAPEL[papel].toLowerCase()}.`);
  const nome = texto(d.nome, 120), cpf = soDigitos(d.cpf), email = String(d.email || "").trim().toLowerCase(), telefone = soDigitos(d.telefone);
  if (nome.split(" ").length < 2) throw erro("invalid-argument", "Informe o nome completo.");
  if (!cpfValido(cpf)) throw erro("invalid-argument", "CPF inv\xE1lido.");
  if (!emailValido(email)) throw erro("invalid-argument", "Informe um e-mail v\xE1lido: \xE9 por ele que a pessoa recebe a matr\xEDcula e o acesso.");
  if (telefone.length < 10) throw erro("invalid-argument", "Informe o telefone (WhatsApp) com DDD.");
  const lojas = await lojasValidas(c, d.lojas, papel);
  const conv = c.tenantRef.collection("convites").doc();
  const out = await db.runTransaction(async (tx) => {
    const [ix, t, emp, cfgP] = await Promise.all([tx.get(c.tenantRef.collection("cpfs").doc(cpf)), tx.get(c.tenantRef), tx.get(REFS.EMPRESAS.doc(c.tid)), tx.get(REFS.CONFIG)]);
    if (ix.exists) throw erro("already-exists", "Este CPF j\xE1 est\xE1 cadastrado nesta empresa.");
    const lim = emp.get("limiteUsuarios"), qtd = Number(emp.get("qtdUsuarios")) || 0;
    if (lim && qtd >= lim) throw erro("resource-exhausted", `O plano da empresa permite ${lim} usu\xE1rio(s).`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const precisaAdmin = c.papel !== "ADMIN" && t.get("config.vendedorExigeAprovacaoAdmin") !== false;
    const precisaPlat = cfgP.get("aprovarUsuariosEmpresas") === true && papel !== "ADMIN";
    let status = precisaAdmin ? "PENDENTE_ADMIN" : precisaPlat ? "PENDENTE_PLATAFORMA" : "AGUARDANDO_ATIVACAO";
    let ativ = null;
    if (status === "AGUARDANDO_ATIVACAO") ativ = emitirAtivacao(tx, c.tid, conv.id);
    tx.create(conv, { nome, cpf, email: email || null, telefone, papel, lojas, status, criadoPor: c.uid, criadoPorNome: c.nome, criadoEm: agora(), tokenHash: ativ?.hash || null, ativacaoExpira: ativ?.expiraEm || null });
    tx.create(c.tenantRef.collection("cpfs").doc(cpf), { conviteId: conv.id });
    if (status === "PENDENTE_PLATAFORMA") tx.create(REFS.CONFIG.collection("aprovacoesUsuarios").doc(`${c.tid}_${conv.id}`), { tenantId: c.tid, conviteId: conv.id, empresaNome: c.empresaNome, nome, papel, status: "PENDENTE", em: agora() });
    if (status === "PENDENTE_ADMIN") notificar(tx, c.tid, "ADMIN", "APROVACAO_USUARIO", `${c.nome} cadastrou ${nome} como ${NOME_PAPEL[papel].toLowerCase()}. Aprove ou reprove em Gerentes e vendedores.`, conv.id);
    a.registrar({ operacao: "Usu\xE1rio cadastrado", uid: c.uid, nome: c.nome, papel: c.papel, loja: lojas[0] || null, alvo: conv.id, depois: { nome, papel, lojas, status } });
    a.fechar();
    return { conviteId: conv.id, status, link: ativ?.link || null, expiraEm: ativ?.expiraEm || null };
  });
  if (!out.link) return { ...out, emailEnviado: false, emailErro: null };
  const matricula = await reservarMatriculaConvite(c.tid, out.conviteId, email).catch(() => null);
  return { ...out, matricula, ...await emailAcesso({ email, nome, papel, empresa: c.empresaNome, link: out.link, expiraEm: out.expiraEm, matricula }) };
});
var aprovarConvite = chamada("aprovarConvite", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "usuarios.aprovar");
  const id2 = String(req.data?.conviteId || ""), aprovar = req.data?.aprovar === true, motivo = texto(req.data?.motivo, 300);
  if (!aprovar && motivo.length < 3) throw erro("invalid-argument", "Informe o motivo da reprova\xE7\xE3o.");
  let dest = null;
  const res = await db.runTransaction(async (tx) => {
    const ref = c.tenantRef.collection("convites").doc(id2), [cv, cfgP] = await Promise.all([tx.get(ref), tx.get(REFS.CONFIG)]);
    if (!cv.exists) throw erro("not-found", "Cadastro n\xE3o encontrado.");
    if (cv.get("status") !== "PENDENTE_ADMIN") throw erro("failed-precondition", "Este cadastro n\xE3o est\xE1 aguardando aprova\xE7\xE3o da empresa.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    let out = { status: "REPROVADO" };
    if (!aprovar) {
      tx.update(ref, { status: "REPROVADO", motivo, analisadoPor: c.uid, analisadoEm: agora() });
      tx.delete(c.tenantRef.collection("cpfs").doc(String(cv.get("cpf"))));
    } else if (cfgP.get("aprovarUsuariosEmpresas") === true) {
      tx.update(ref, { status: "PENDENTE_PLATAFORMA", analisadoPor: c.uid, analisadoEm: agora() });
      tx.create(REFS.CONFIG.collection("aprovacoesUsuarios").doc(`${c.tid}_${id2}`), { tenantId: c.tid, conviteId: id2, empresaNome: c.empresaNome, nome: cv.get("nome"), papel: cv.get("papel"), status: "PENDENTE", em: agora() });
      out = { status: "PENDENTE_PLATAFORMA" };
    } else {
      const at = emitirAtivacao(tx, c.tid, id2);
      tx.update(ref, { status: "AGUARDANDO_ATIVACAO", analisadoPor: c.uid, analisadoEm: agora(), tokenHash: at.hash, ativacaoExpira: at.expiraEm });
      out = { status: "AGUARDANDO_ATIVACAO", link: at.link };
      dest = { email: cv.get("email") || null, nome: String(cv.get("nome")), papel: String(cv.get("papel")), expiraEm: at.expiraEm };
    }
    notificar(tx, c.tid, String(cv.get("criadoPor")), "APROVACAO_USUARIO", `O cadastro de ${cv.get("nome")} foi ${aprovar ? "aprovado" : "reprovado"}${motivo ? ": " + motivo : ""}.`, id2);
    a.registrar({ operacao: aprovar ? "Cadastro de usu\xE1rio aprovado" : "Cadastro de usu\xE1rio reprovado", uid: c.uid, nome: c.nome, papel: c.papel, alvo: id2, motivo: motivo || null });
    a.fechar();
    return out;
  });
  const d = dest;
  if (!d || !res.link) return res;
  const matricula = await reservarMatriculaConvite(c.tid, id2, d.email || "").catch(() => null);
  return { ...res, matricula, ...await emailAcesso({ ...d, empresa: c.empresaNome, link: res.link, matricula }) };
});
var aprovarUsuarioPlataforma = chamada("aprovarUsuarioPlataforma", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]);
  const id2 = String(req.data?.id || ""), aprovar = req.data?.aprovar === true, motivo = texto(req.data?.motivo, 300);
  if (!aprovar && motivo.length < 3) throw erro("invalid-argument", "Informe o motivo.");
  let envio = null;
  await db.runTransaction(async (tx) => {
    const apRef = REFS.CONFIG.collection("aprovacoesUsuarios").doc(id2), ap = await tx.get(apRef);
    if (!ap.exists || ap.get("status") !== "PENDENTE") throw erro("failed-precondition", "Aprova\xE7\xE3o n\xE3o est\xE1 pendente.");
    const tid = String(ap.get("tenantId")), cRef = db.collection("tenants").doc(tid).collection("convites").doc(String(ap.get("conviteId")));
    const cv = await tx.get(cRef);
    const aP = await prepararAuditoria(db, tx, "plataforma"), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    tx.update(apRef, { status: aprovar ? "APROVADO" : "REPROVADO", motivo: motivo || null, analisadoPor: p.uid, analisadoEm: agora() });
    if (aprovar) {
      const at = emitirAtivacao(tx, tid, cRef.id);
      tx.update(cRef, { status: "AGUARDANDO_ATIVACAO", tokenHash: at.hash, ativacaoExpira: at.expiraEm, linkPendente: !cv.get("email") });
      envio = { tid, conviteId: cRef.id, email: cv.get("email") || null, nome: String(cv.get("nome")), papel: String(cv.get("papel")), empresa: String(ap.get("empresaNome") || ""), link: at.link, expiraEm: at.expiraEm };
      notificar(tx, tid, String(cv.get("criadoPor")), "APROVACAO_USUARIO", `A plataforma liberou o acesso de ${ap.get("nome")}.${cv.get("email") ? " O acesso e a matr\xEDcula foram enviados por e-mail." : " Gere o link de ativa\xE7\xE3o em Gerentes e vendedores."}`, cRef.id);
    } else {
      tx.update(cRef, { status: "REPROVADO", motivo });
      tx.delete(db.collection("tenants").doc(tid).collection("cpfs").doc(String(cv.get("cpf"))));
    }
    aP.registrar({ operacao: aprovar ? "Usu\xE1rio de empresa liberado pela plataforma" : "Usu\xE1rio de empresa reprovado pela plataforma", uid: p.uid, nome: p.nome, papel: "OWNER", alvo: id2, motivo: motivo || null });
    aT.registrar({ operacao: aprovar ? "Plataforma liberou o usu\xE1rio" : "Plataforma reprovou o usu\xE1rio", uid: p.uid, nome: "Plataforma DATACON", papel: "PLATAFORMA", alvo: cRef.id, motivo: motivo || null });
    aP.fechar();
    aT.fechar();
  });
  if (envio) {
    const matricula = await reservarMatriculaConvite(envio.tid, envio.conviteId, envio.email || "").catch(() => null);
    if (envio.email) await emailAcesso({ ...envio, matricula }).catch(() => null);
    return { ok: true, matricula };
  }
  return { ok: true };
});
var novoLinkAtivacao = chamada("novoLinkAtivacao", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "usuarios.cadastrar");
  const id2 = String(req.data?.conviteId || "");
  let dest = { email: null, nome: "", papel: "" };
  const res = await db.runTransaction(async (tx) => {
    const ref = c.tenantRef.collection("convites").doc(id2), cv = await tx.get(ref);
    if (!cv.exists) throw erro("not-found", "Cadastro n\xE3o encontrado.");
    dest = { email: cv.get("email") || null, nome: String(cv.get("nome")), papel: String(cv.get("papel")) };
    if (c.papel !== "ADMIN" && cv.get("criadoPor") !== c.uid) throw erro("permission-denied", "Voc\xEA s\xF3 gera o link dos cadastros que fez.");
    if (cv.get("status") !== "AGUARDANDO_ATIVACAO") throw erro("failed-precondition", "Este cadastro n\xE3o est\xE1 aguardando ativa\xE7\xE3o.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (cv.get("tokenHash")) tx.delete(ATIVACOES.doc(String(cv.get("tokenHash"))));
    const at = emitirAtivacao(tx, c.tid, id2);
    tx.update(ref, { tokenHash: at.hash, ativacaoExpira: at.expiraEm, linkPendente: false });
    a.registrar({ operacao: "Link de ativa\xE7\xE3o gerado", uid: c.uid, nome: c.nome, papel: c.papel, alvo: id2 });
    a.fechar();
    return { link: at.link, expiraEm: at.expiraEm };
  });
  const matricula = await reservarMatriculaConvite(c.tid, id2, dest.email || "").catch(() => null);
  return { ...res, matricula, ...await emailAcesso({ ...dest, empresa: c.empresaNome, link: res.link, expiraEm: res.expiraEm, matricula }) };
});
var verAtivacao = chamada("verAtivacao", async (req) => {
  const token = String(req.data?.token || "");
  const at = token ? await ATIVACOES.doc(sha256(token)).get() : null;
  if (!at?.exists || Number(at.get("expiraEm")) < agora()) throw erro("not-found", "Link inv\xE1lido ou vencido. Pe\xE7a um novo link a quem fez o seu cadastro.");
  const tid = String(at.get("tid"));
  const [cv, t] = await Promise.all([db.collection("tenants").doc(tid).collection("convites").doc(String(at.get("conviteId"))).get(), db.collection("tenants").doc(tid).get()]);
  if (!cv.exists || cv.get("status") !== "AGUARDANDO_ATIVACAO") throw erro("not-found", "Este link j\xE1 foi usado.");
  const cpf = String(cv.get("cpf")), papel = String(cv.get("papel"));
  const login = loginPorEmail(papel) ? String(cv.get("email")) : emailDoCpf(cpf);
  let jaTemConta = false;
  try {
    await auth2.getUserByEmail(login);
    jaTemConta = true;
  } catch {
  }
  return { primeiroNome: String(cv.get("nome")).split(" ")[0], papel: NOME_PAPEL[papel], empresa: t.get("nome"), loginPorEmail: loginPorEmail(papel), jaTemConta, cpfFinal: cpf.slice(-2) };
});
var ativarConta = chamada("ativarConta", async (req) => {
  const token = String(req.data?.token || ""), senha = req.data?.senha;
  const hash = sha256(token), atRef = ATIVACOES.doc(hash), at = token ? await atRef.get() : null;
  if (!at?.exists || Number(at.get("expiraEm")) < agora()) throw erro("not-found", "Link inv\xE1lido ou vencido.");
  const tid = String(at.get("tid")), T15 = db.collection("tenants").doc(tid), cRef = T15.collection("convites").doc(String(at.get("conviteId")));
  const cv = await cRef.get();
  if (!cv.exists || cv.get("status") !== "AGUARDANDO_ATIVACAO" || cv.get("tokenHash") !== hash) throw erro("not-found", "Este link j\xE1 foi usado ou foi substitu\xEDdo por outro.");
  const papel = String(cv.get("papel")), cpf = String(cv.get("cpf")), nome = String(cv.get("nome"));
  const login = loginPorEmail(papel) ? String(cv.get("email")) : emailDoCpf(cpf);
  let uid;
  let existente = null;
  try {
    existente = await auth2.getUserByEmail(login);
  } catch {
  }
  if (existente) {
    if (req.auth?.uid !== existente.uid) throw erro("failed-precondition", "Voc\xEA j\xE1 tem conta no DATACON. Entre com o seu login e senha e abra este link de novo para incluir a nova empresa.");
    if ((existente.customClaims || {}).plat) throw erro("failed-precondition", "Contas da plataforma n\xE3o podem ser usu\xE1rias de empresas.");
    uid = existente.uid;
  } else {
    if (!senhaForte(senha)) throw erro("invalid-argument", "A senha precisa ter 6 n\xFAmeros.");
    const u = await auth2.createUser({ email: login, password: String(senha), displayName: nome, emailVerified: !loginPorEmail(papel) });
    uid = u.uid;
  }
  await db.runTransaction(async (tx) => {
    const [c2, emp, m] = await Promise.all([tx.get(cRef), tx.get(REFS.EMPRESAS.doc(tid)), tx.get(T15.collection("membros").doc(uid))]);
    if (c2.get("status") !== "AGUARDANDO_ATIVACAO") throw erro("failed-precondition", "Este link j\xE1 foi usado.");
    if (m.exists) throw erro("already-exists", "Voc\xEA j\xE1 \xE9 usu\xE1rio desta empresa.");
    const a = await prepararAuditoria(db, tx, `tenants/${tid}`);
    tx.create(T15.collection("membros").doc(uid), { nome, cpf, email: cv.get("email") || null, telefone: cv.get("telefone") || "", papel, lojas: cv.get("lojas") || [], status: "ATIVO", criadoEm: agora(), criadoPor: cv.get("criadoPor"), conviteId: cRef.id });
    tx.update(cRef, { status: "ATIVADO", uid, ativadoEm: agora(), tokenHash: null });
    tx.set(T15.collection("cpfs").doc(cpf), { uid, conviteId: cRef.id });
    tx.set(CPFS.doc(cpf), { uid }, { merge: true });
    tx.set(db.collection("contas").doc(uid), { nome, cpf, tenants: FieldValue.arrayUnion(tid) }, { merge: true });
    tx.update(REFS.EMPRESAS.doc(tid), { qtdUsuarios: (Number(emp.get("qtdUsuarios")) || 0) + 1 });
    tx.delete(atRef);
    notificar(tx, tid, String(cv.get("criadoPor")), "USUARIO_ATIVO", `${nome} ativou o acesso ao DATACON.`, uid);
    a.registrar({ operacao: "Conta ativada", uid, nome, papel, loja: (cv.get("lojas") || [])[0] || null, alvo: uid });
    a.fechar();
  });
  const reservada = (await T15.collection("convites").doc(cRef.id).get()).get("matricula");
  if (reservada) await vincularMatriculaReservada(tid, uid, reservada).catch(() => null);
  const matricula = await garantirMatriculaMembro(tid, uid).catch(() => null);
  return { ok: true, login: loginPorEmail(papel) ? login : null, matricula };
});
var alterarUsuario = chamada("alterarUsuario", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "usuarios.alterar");
  const uid = String(req.data?.uid || ""), papel = String(req.data?.papel || "");
  if (!PAPEIS_EMPRESA.includes(papel)) throw erro("invalid-argument", "Perfil inv\xE1lido.");
  if (uid === c.uid && papel !== c.papel) throw erro("failed-precondition", "Voc\xEA n\xE3o pode mudar o pr\xF3prio perfil.");
  if (!podeCadastrarPapel(c.papel, papel, c.overrides)) throw erro("permission-denied", "Seu perfil n\xE3o define este perfil.");
  const lojas = await lojasValidas(c, req.data?.lojas, papel);
  await db.runTransaction(async (tx) => {
    const ref = c.tenantRef.collection("membros").doc(uid), m = await tx.get(ref);
    if (!m.exists) throw erro("not-found", "Usu\xE1rio n\xE3o encontrado.");
    if (c.papel !== "ADMIN" && (m.get("papel") !== "VENDEDOR" || !(m.get("lojas") || []).some((l) => c.lojas.includes(l)))) throw erro("permission-denied", "Voc\xEA s\xF3 altera vendedores das suas lojas.");
    if (m.get("papel") === "ADMIN" && papel !== "ADMIN") {
      const adm = await tx.get(c.tenantRef.collection("membros").where("papel", "==", "ADMIN").where("status", "==", "ATIVO"));
      if (adm.size <= 1) throw erro("failed-precondition", "A empresa precisa ter ao menos um administrador ativo.");
    }
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const depois = { papel, lojas };
    tx.update(ref, { ...depois, atualizadoEm: agora() });
    a.registrar({ operacao: "Perfil e lojas do usu\xE1rio alterados", uid: c.uid, nome: c.nome, papel: c.papel, alvo: uid, antes: { papel: m.get("papel"), lojas: m.get("lojas") }, depois });
    a.fechar();
  });
  return { ok: true };
});
var bloquearUsuario = chamada("bloquearUsuario", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "usuarios.aprovar");
  const uid = String(req.data?.uid || ""), bloquear = req.data?.bloquear === true, motivo = texto(req.data?.motivo, 300);
  if (uid === c.uid) throw erro("failed-precondition", "Voc\xEA n\xE3o pode bloquear o pr\xF3prio acesso.");
  if (motivo.length < 3) throw erro("invalid-argument", "Informe o motivo.");
  await db.runTransaction(async (tx) => {
    const ref = c.tenantRef.collection("membros").doc(uid), m = await tx.get(ref);
    if (!m.exists) throw erro("not-found", "Usu\xE1rio n\xE3o encontrado.");
    if (!bloquear && m.get("suspensoPlataforma")) throw erro("failed-precondition", `Este usu\xE1rio foi suspenso pelo SOLUTION (${m.get("bloqueioMotivo") || "sem motivo"}). Fale com o SOLUTION para reativar.`);
    if (bloquear && m.get("papel") === "ADMIN") {
      const adm = await tx.get(c.tenantRef.collection("membros").where("papel", "==", "ADMIN").where("status", "==", "ATIVO"));
      if (adm.size <= 1) throw erro("failed-precondition", "A empresa precisa ter ao menos um administrador ativo.");
    }
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: bloquear ? "BLOQUEADO" : "ATIVO", bloqueioMotivo: bloquear ? motivo : null, bloqueioEm: agora(), bloqueioPor: c.uid });
    a.registrar({ operacao: bloquear ? "Usu\xE1rio bloqueado" : "Usu\xE1rio desbloqueado", uid: c.uid, nome: c.nome, papel: c.papel, alvo: uid, motivo, antes: { status: m.get("status") }, depois: { status: bloquear ? "BLOQUEADO" : "ATIVO" } });
    a.fechar();
  });
  if (bloquear) await auth2.revokeRefreshTokens(uid);
  return { ok: true };
});
var linkNovaSenha = chamada("linkNovaSenha", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "usuarios.cadastrar");
  const uid = String(req.data?.uid || "");
  const m = await c.tenantRef.collection("membros").doc(uid).get();
  if (!m.exists) throw erro("not-found", "Usu\xE1rio n\xE3o encontrado.");
  if (c.papel !== "ADMIN" && (m.get("papel") !== "VENDEDOR" || !(m.get("lojas") || []).some((l) => c.lojas.includes(l)))) throw erro("permission-denied", "Voc\xEA s\xF3 gera senha para vendedores das suas lojas.");
  if (m.get("status") !== "ATIVO") throw erro("failed-precondition", "Desbloqueie o usu\xE1rio antes.");
  const u = await auth2.getUser(uid);
  const link = await auth2.generatePasswordResetLink(u.email, { url: `${APP_URL.value()}/entrar` });
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    a.registrar({ operacao: "Link de nova senha gerado", uid: c.uid, nome: c.nome, papel: c.papel, alvo: uid });
    a.fechar();
  });
  return { link };
});
var listarEquipeLoja = chamada("listarEquipeLoja", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "usuarios.ver");
  if (c.escopo === "todas") throw erro("failed-precondition", "Use a lista completa de usu\xE1rios.");
  if (!c.lojas.length) return { itens: [] };
  const s = await c.tenantRef.collection("membros").where("lojas", "array-contains-any", c.lojas.slice(0, 30)).get();
  return { itens: s.docs.map((d) => ({ id: d.id, nome: d.get("nome"), papel: d.get("papel"), lojas: d.get("lojas") || [], status: d.get("status"), telefone: d.get("telefone") || "" })) };
});
var minhasEmpresas = chamada("minhasEmpresas", async (req) => {
  const uid = exigirLogin(req);
  if (req.auth.token.plat) return { plataforma: req.auth.token.plat, empresas: [] };
  const conta3 = await db.collection("contas").doc(uid).get(), tids = conta3.get("tenants") || [];
  const empresas = [];
  for (const tid of tids.slice(0, 30)) {
    const [t, m] = await Promise.all([db.collection("tenants").doc(tid).get(), db.collection("tenants").doc(tid).collection("membros").doc(uid).get()]);
    if (!t.exists || !m.exists) continue;
    empresas.push({
      tenantId: tid,
      nome: t.get("nome"),
      codigo: t.get("codigo") || null,
      situacao: t.get("situacao"),
      papel: m.get("papel"),
      papelNome: NOME_PAPEL[m.get("papel")],
      status: m.get("status"),
      bloqueio: t.get("situacao") !== "ATIVA" ? t.get("bloqueio")?.codigo || "BLQ-E109" : m.get("status") === "BLOQUEADO" ? m.get("bloqueioCodigo") || "BLQ-U105" : null
    });
  }
  return { empresas, ativa: req.auth.token.tid || null };
});
var minhasLojas = chamada("minhasLojas", async (req) => {
  const uid = exigirLogin(req);
  exigirCodigoSeAtivo(req);
  const tids = req.auth.token.plat ? req.auth.token.tid === tidDemo(uid) ? [tidDemo(uid)] : [] : (await db.collection("contas").doc(uid).get()).get("tenants") || [];
  const lojas = [];
  for (const tid of tids.slice(0, 10)) {
    const T15 = db.collection("tenants").doc(tid);
    const [t, m] = await Promise.all([T15.get(), T15.collection("membros").doc(uid).get()]);
    if (!t.exists || !m.exists || t.get("situacao") !== "ATIVA" || m.get("status") !== "ATIVO") continue;
    const todas = ESCOPO[m.get("papel")] === "todas";
    const docs = todas ? (await T15.collection("lojas").where("situacao", "==", "ATIVA").get()).docs : (await Promise.all((m.get("lojas") || []).slice(0, 30).map((id2) => T15.collection("lojas").doc(id2).get()))).filter((d) => d.exists && d.get("situacao") === "ATIVA");
    for (const d of docs) lojas.push({ tenantId: tid, empresa: t.get("nome"), lojaId: d.id, nome: d.get("nome"), codigo: d.get("codigo") || "", todas });
  }
  lojas.sort((a, b) => a.empresa.localeCompare(b.empresa) || a.codigo.localeCompare(b.codigo));
  return { lojas, ativa: req.auth.token.tid || null };
});
var selecionarEmpresa = chamada("selecionarEmpresa", async (req) => {
  const uid = exigirLogin(req);
  exigirCodigoSeAtivo(req);
  const tid = String(req.data?.tenantId || "");
  if (req.auth.token.plat) {
    if (tid === tidDemo(uid) && req.auth.token.tid === tid) return { ok: true };
    throw erro("permission-denied", "Contas da plataforma n\xE3o acessam empresas.");
  }
  const T15 = db.collection("tenants").doc(tid);
  const [t, m] = await Promise.all([T15.get(), T15.collection("membros").doc(uid).get()]);
  if (!t.exists || !m.exists) throw erro("permission-denied", "Voc\xEA n\xE3o tem acesso a esta empresa.");
  const bloqueado = t.get("situacao") !== "ATIVA" || m.get("status") === "BLOQUEADO";
  if (!["ATIVO", "BLOQUEADO"].includes(m.get("status"))) throw erro("permission-denied", "Seu acesso a esta empresa ainda n\xE3o foi liberado.");
  if (t.get("situacao") !== "ATIVA" && t.get("situacao") !== "SUSPENSA") throw erro("permission-denied", "O ambiente desta empresa est\xE1 encerrado.");
  const cl = (await auth2.getUser(uid)).customClaims || {};
  await auth2.setCustomUserClaims(uid, { ...cl.exige2fa ? { exige2fa: true, mfa: cl.mfa, mfas: cl.mfas || [] } : {}, tid });
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${tid}`);
    a.registrar({ operacao: bloqueado ? "Acesso com bloqueio (tela de bloqueio)" : "Acesso \xE0 empresa", uid, nome: m.get("nome"), papel: m.get("papel"), alvo: uid });
    a.fechar();
  });
  return { ok: true };
});

// ../functions/src/delegado.ts
init_functions();
init_contexto();
init_comum();
init_auditoria();
init_valida();
var CONSULTAS = {
  lojas: { col: "lojas", campos: ["codigo", "nome", "situacao", "endereco", "telefone", "responsavel"] },
  usuarios: { col: "membros", campos: ["nome", "papel", "lojas", "status"] },
  auditoria: { col: "auditoria", campos: ["seq", "em", "operacao", "nome", "papel", "loja", "alvo", "motivo"] }
};
var MODULOS_DELEGAVEIS = Object.keys(CONSULTAS);
var concederAcessoSuporte = chamada("concederAcessoSuporte", async (req) => {
  throw erro("failed-precondition", "O acesso do suporte aos dados da empresa foi desativado. S\xF3 o administrador da empresa acessa o sistema.");
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "acessoSuporte.cadastrar");
  const d = req.data || {}, email = String(d.emailSuporte || "").trim().toLowerCase();
  const modulos = (Array.isArray(d.modulos) ? d.modulos.map(String) : []).filter((m) => MODULOS_DELEGAVEIS.includes(m));
  const horas = Math.floor(Number(d.horas));
  const motivo = texto(d.motivo, 300), chamado = texto(d.chamado, 40);
  if (!modulos.length) throw erro("invalid-argument", "Escolha ao menos um m\xF3dulo.");
  if (!(horas >= 1 && horas <= 72)) throw erro("invalid-argument", "O prazo vai de 1 a 72 horas.");
  if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo da autoriza\xE7\xE3o.");
  const eq = await REFS.EQUIPE.where("email", "==", email).where("ativo", "==", true).limit(1).get();
  if (eq.empty) throw erro("not-found", "Este e-mail n\xE3o \xE9 de um membro ativo do suporte DATACON.");
  const sup = eq.docs[0], expiraEm = agora() + horas * 36e5;
  const ref = c.tenantRef.collection("acessosDelegados").doc();
  await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${c.tid}`), aP = await prepararAuditoria(db, tx, "plataforma");
    const reg = { suporteUid: sup.id, suporteNome: sup.get("nome"), suporteEmail: email, modulos, inicio: agora(), expiraEm, motivo, chamado: chamado || null, status: "ATIVO", concedidoPor: c.uid, concedidoPorNome: c.nome };
    tx.create(ref, reg);
    tx.create(REFS.EQUIPE.doc(sup.id).collection("delegacoes").doc(`${c.tid}_${ref.id}`), { tenantId: c.tid, empresaNome: c.empresaNome, delegacaoId: ref.id, modulos, expiraEm, motivo, chamado: chamado || null, status: "ATIVO" });
    aT.registrar({ operacao: "Acesso tempor\xE1rio concedido ao suporte DATACON", uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, motivo, autorizacao: ref.id, depois: { suporte: sup.get("nome"), modulos, horas } });
    aP.registrar({ operacao: "Empresa concedeu acesso tempor\xE1rio ao suporte", uid: c.uid, nome: c.empresaNome, papel: "EMPRESA", alvo: `${c.tid}/${ref.id}`, autorizacao: ref.id, depois: { suporteUid: sup.id, modulos, expiraEm } });
    aT.fechar();
    aP.fechar();
  });
  return { id: ref.id, expiraEm };
});
var revogarAcessoSuporte = chamada("revogarAcessoSuporte", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "acessoSuporte.cadastrar");
  const id2 = String(req.data?.id || "");
  await db.runTransaction(async (tx) => {
    const ref = c.tenantRef.collection("acessosDelegados").doc(id2), g = await tx.get(ref);
    if (!g.exists) throw erro("not-found", "Autoriza\xE7\xE3o n\xE3o encontrada.");
    if (g.get("status") !== "ATIVO") throw erro("failed-precondition", "Esta autoriza\xE7\xE3o j\xE1 n\xE3o est\xE1 ativa.");
    const aT = await prepararAuditoria(db, tx, `tenants/${c.tid}`), aP = await prepararAuditoria(db, tx, "plataforma");
    tx.update(ref, { status: "REVOGADO", revogadoEm: agora(), revogadoPor: c.uid });
    tx.set(REFS.EQUIPE.doc(String(g.get("suporteUid"))).collection("delegacoes").doc(`${c.tid}_${id2}`), { status: "REVOGADO" }, { merge: true });
    aT.registrar({ operacao: "Acesso do suporte revogado", uid: c.uid, nome: c.nome, papel: c.papel, alvo: id2, autorizacao: id2 });
    aP.registrar({ operacao: "Empresa revogou o acesso do suporte", uid: c.uid, nome: c.empresaNome, papel: "EMPRESA", alvo: `${c.tid}/${id2}`, autorizacao: id2 });
    aT.fechar();
    aP.fechar();
  });
  return { ok: true };
});
var consultaDelegada = chamada("consultaDelegada", async (req) => {
  throw erro("failed-precondition", "O acesso do suporte aos dados das empresas foi desativado.");
  const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
  const tid = String(req.data?.tenantId || ""), id2 = String(req.data?.delegacaoId || ""), modulo = String(req.data?.modulo || "");
  const T15 = db.collection("tenants").doc(tid), g = await T15.collection("acessosDelegados").doc(id2).get();
  if (!g.exists || g.get("suporteUid") !== p.uid) throw erro("permission-denied", "N\xE3o h\xE1 autoriza\xE7\xE3o desta empresa para voc\xEA.");
  if (g.get("status") !== "ATIVO" || Number(g.get("expiraEm")) < agora()) throw erro("permission-denied", "A autoriza\xE7\xE3o venceu ou foi revogada.");
  if (!g.get("modulos").includes(modulo) || !CONSULTAS[modulo]) throw erro("permission-denied", "Este m\xF3dulo n\xE3o foi autorizado.");
  const q = CONSULTAS[modulo];
  let ref = T15.collection(q.col);
  if (modulo === "auditoria") ref = ref.orderBy("seq", "desc");
  const s = await ref.limit(100).get();
  const itens = s.docs.map((d) => Object.fromEntries([["id", d.id], ...q.campos.map((k) => [k, d.get(k) ?? null])]));
  await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${tid}`), aP = await prepararAuditoria(db, tx, "plataforma");
    aT.registrar({ operacao: `Consulta do suporte DATACON: ${modulo}`, uid: p.uid, nome: p.nome, papel: `PLATAFORMA_${p.papel}`, alvo: modulo, autorizacao: id2, depois: { registros: itens.length } });
    aP.registrar({ operacao: `Consulta autorizada: ${modulo}`, uid: p.uid, nome: p.nome, papel: p.papel, alvo: tid, autorizacao: id2, depois: { registros: itens.length } });
    aT.fechar();
    aP.fechar();
  });
  return { modulo, itens };
});
var expirarAcessosDelegados = onSchedule({ schedule: "every 15 minutes", region: REGIAO, timeZone: "America/Sao_Paulo" }, async () => {
  const s = await db.collectionGroup("acessosDelegados").where("status", "==", "ATIVO").where("expiraEm", "<", agora()).limit(200).get();
  for (const d of s.docs) {
    const tid = d.ref.parent.parent.id;
    await db.runTransaction(async (tx) => {
      const g = await tx.get(d.ref);
      if (g.get("status") !== "ATIVO") return;
      const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
      tx.update(d.ref, { status: "EXPIRADO", expiradoEm: agora() });
      tx.set(REFS.EQUIPE.doc(String(g.get("suporteUid"))).collection("delegacoes").doc(`${tid}_${d.id}`), { status: "EXPIRADO" }, { merge: true });
      aT.registrar({ operacao: "Acesso do suporte expirou", uid: "sistema", nome: "DATACON", papel: "SISTEMA", alvo: d.id, autorizacao: d.id });
      aT.fechar();
    });
  }
});

// ../functions/src/seguranca.ts
init_functions();
init_contexto();
init_comum();
init_auditoria();
init_cadeia();
async function verificar(escopo) {
  const col13 = colecaoAuditoria(db, escopo), regs = [];
  let ultimo = null;
  for (; ; ) {
    let q = col13.orderBy("seq").limit(1e3);
    if (ultimo) q = q.startAfter(ultimo);
    const s = await q.get();
    s.docs.forEach((d) => regs.push(d.data()));
    if (s.size < 1e3) break;
    ultimo = s.docs[s.docs.length - 1];
  }
  const meta = escopo === "plataforma" ? await db.collection("plataforma").doc("auditoriaMeta").get() : await db.doc(escopo).collection("meta").doc("auditoria").get();
  const r = verificarCadeia(regs);
  if (r.ok && meta.exists && (Number(meta.get("seq")) !== regs.length || regs.length && meta.get("ultimoHash") !== regs[regs.length - 1].hash)) return { ok: false, total: regs.length, motivo: "registros finais removidos" };
  return r;
}
var verificarAuditoria = chamada("verificarAuditoria", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "auditoria.ver");
  return verificar(`tenants/${c.tid}`);
});
var verificarAuditoriaPlataforma = chamada("verificarAuditoriaPlataforma", async (req) => {
  await exigirPlataforma(req, ["OWNER"]);
  return verificar("plataforma");
});
var antesDoLogin = beforeUserSignedIn({ region: REGIAO }, async (ev2) => {
  const uid = ev2.data?.uid;
  if (!uid) return;
  const conta3 = await db.collection("contas").doc(uid).get();
  await db.collection("plataforma").doc("tecnico").collection("acessos").add({ uid, em: agora(), ip: ev2.ipAddress || null, navegador: String(ev2.userAgent || "").slice(0, 200), metodo: ev2.eventType || null, recusado: conta3.get("bloqueadoPlataforma") === true });
  if (conta3.get("bloqueadoPlataforma") === true) throw new HttpsError("permission-denied", "Acesso bloqueado. Fale com o suporte DATACON.");
});

// ../functions/src/estoque.ts
init_contexto();
init_comum();

// ../functions/src/lib/analise.ts
var DIA = 864e5;
var ALERTAS_DIAS = [30, 60, 90];
var diasDesde = (ms2, agora2 = Date.now()) => Math.max(0, Math.floor((agora2 - ms2) / DIA));
function faixaIdade(dias) {
  if (dias <= 30) return "RECENTE";
  if (dias <= 60) return "INTERMEDIARIO";
  if (dias <= 90) return "ANTIGO";
  return "PARADO";
}
var marcoAlerta = (dias) => [...ALERTAS_DIAS].reverse().find((m) => dias >= m) || 0;
var STATUS_FISICOS = ["DISPONIVEL", "RESERVADO", "DANIFICADO"];
function divergencia(i) {
  if (i.naoEsperado) return "NAO_ESPERADO";
  if (i.contado < i.esperado) return "FALTANTE";
  if (i.contado > i.esperado) return "EXCEDENTE";
  if (i.danificado) return "DANIFICADO";
  return "OK";
}
function resumoInventario(itens) {
  const r = { OK: 0, FALTANTE: 0, EXCEDENTE: 0, NAO_ESPERADO: 0, DANIFICADO: 0 };
  let unidadesFaltantes = 0, unidadesExcedentes = 0;
  for (const i of itens) {
    const d = divergencia(i);
    r[d]++;
    if (i.contado < i.esperado) unidadesFaltantes += i.esperado - i.contado;
    if (i.contado > i.esperado) unidadesExcedentes += i.contado - i.esperado;
  }
  return { ...r, unidadesFaltantes, unidadesExcedentes, conferidos: itens.length };
}
function sugestaoReposicao(vendidos, diasPeriodo, saldo, diasCobertura) {
  if (!(vendidos > 0) || !(diasPeriodo > 0)) return { mediaDia: 0, necessario: 0, sugerido: 0 };
  const mediaDia = vendidos / diasPeriodo, necessario = Math.ceil(mediaDia * diasCobertura);
  return { mediaDia: Math.round(mediaDia * 100) / 100, necessario, sugerido: Math.max(0, necessario - Math.max(0, saldo)) };
}
var NOME_ETAPA = { SOLICITACAO: "Solicita\xE7\xE3o", APROVACAO: "Aprova\xE7\xE3o", SEPARACAO: "Separa\xE7\xE3o", RESERVA: "Reserva", ENVIO: "Envio", RECEBIMENTO: "Confirma\xE7\xE3o de recebimento", ATUALIZACAO_ESTOQUE: "Atualiza\xE7\xE3o do estoque", RECUSA: "Recusada", CANCELAMENTO: "Cancelada" };
var STATUS_TRANSF = {
  SOLICITADA: { rotulo: "Aguardando aprova\xE7\xE3o", proximos: ["APROVADA", "RECUSADA", "CANCELADA"] },
  APROVADA: { rotulo: "Aprovada: aguardando separa\xE7\xE3o", proximos: ["SEPARADA", "CANCELADA"] },
  SEPARADA: { rotulo: "Separada e reservada: aguardando envio", proximos: ["EM_TRANSITO", "CANCELADA"] },
  EM_TRANSITO: { rotulo: "Em tr\xE2nsito", proximos: ["RECEBIDA"] },
  RECEBIDA: { rotulo: "Recebida", proximos: [] },
  RECUSADA: { rotulo: "Recusada", proximos: [] },
  CANCELADA: { rotulo: "Cancelada", proximos: [] }
};
var podeIr = (de, para) => STATUS_TRANSF[de]?.proximos.includes(para) ?? false;
var disponivel = (qtd, reservado) => Math.max(0, (qtd || 0) - (reservado || 0));

// ../functions/src/estoque.ts
init_auditoria();
init_perms();
init_valida();

// ../functions/src/lib/estoque.ts
init_valida();
function imeiValido(v) {
  const d = soDigitos(v);
  if (d.length !== 15 || /^(\d)\1{14}$/.test(d)) return false;
  let s = 0;
  for (let i = 0; i < 15; i++) {
    let n = Number(d[i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    s += n;
  }
  return s % 10 === 0;
}
var serialNormal = (v) => String(v ?? "").trim().toUpperCase().replace(/\s+/g, "").slice(0, 40);
var TIPOS_ACESSORIO = { CAPA: "CAP", PELICULA: "PEL", OUTRO: "ACE" };
var PREFIXO_APARELHO = "APA";
var MOV_APARELHO = {
  DANIFICADO: { rotulo: "Registrar como danificado", de: ["DISPONIVEL", "ASSISTENCIA"], para: "DANIFICADO" },
  PERDIDO: { rotulo: "Registrar como perdido", de: ["DISPONIVEL", "DANIFICADO"], para: "PERDIDO" },
  EXTRAVIADO: { rotulo: "Registrar como extraviado", de: ["DISPONIVEL", "DANIFICADO", "EM_TRANSFERENCIA"], para: "EXTRAVIADO" },
  ASSISTENCIA: { rotulo: "Enviar para assist\xEAncia", de: ["DISPONIVEL", "DANIFICADO"], para: "ASSISTENCIA" },
  RETORNO_ASSISTENCIA: { rotulo: "Retorno da assist\xEAncia", de: ["ASSISTENCIA"], para: "DISPONIVEL" },
  DEVOLUCAO_FORNECEDOR: { rotulo: "Devolver ao fornecedor", de: ["DISPONIVEL", "DANIFICADO", "ASSISTENCIA"], para: "DEVOLVIDO_FORNECEDOR", aprovar: true },
  AJUSTE_DISPONIVEL: { rotulo: "Ajuste autorizado: voltar a dispon\xEDvel", de: ["DANIFICADO", "PERDIDO", "EXTRAVIADO"], para: "DISPONIVEL", aprovar: true }
};
var MOV_ACESSORIO = {
  COMPRA: { rotulo: "Entrada por compra", sinal: 1, documento: true },
  ENTRADA: { rotulo: "Entrada (outras)", sinal: 1 },
  DEVOLUCAO: { rotulo: "Devolu\xE7\xE3o de cliente", sinal: 1 },
  SAIDA: { rotulo: "Sa\xEDda autorizada", sinal: -1 },
  DANIFICADO: { rotulo: "Produto danificado", sinal: -1 },
  PERDIDO: { rotulo: "Produto perdido", sinal: -1 },
  EXTRAVIADO: { rotulo: "Produto extraviado", sinal: -1 },
  DEVOLUCAO_FORNECEDOR: { rotulo: "Devolu\xE7\xE3o ao fornecedor", sinal: -1, aprovar: true },
  AJUSTE: { rotulo: "Ajuste autorizado", sinal: 0, aprovar: true }
};
function novoSaldo(saldo, tipo, qtd) {
  const m = MOV_ACESSORIO[tipo];
  if (!m || !Number.isFinite(qtd) || qtd === 0 || Math.abs(Math.round(qtd * 1e3) - qtd * 1e3) > 1e-6) return null;
  const delta = m.sinal === 0 ? qtd : m.sinal * Math.abs(qtd);
  const r = Math.round((saldo + delta) * 1e3) / 1e3;
  return r < 0 ? null : r;
}
function termosBusca(...partes) {
  return partes.map((p) => String(p ?? "")).join(" ").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 500);
}

// ../functions/src/estoque.ts
var MAX_LOTE = 50;
var dinheiro = (v) => Math.round(Number(v) * 100) / 100;
var col = (c, nome) => c.tenantRef.collection(nome);
var idx = (c, chave) => c.tenantRef.collection("indices").doc(chave);
var contadores = (c) => c.tenantRef.collection("meta").doc("contadores");
async function lojaAtiva(c, lojaId) {
  exigirLoja(c, lojaId);
  const l = await col(c, "lojas").doc(lojaId).get();
  if (!l.exists || l.get("situacao") !== "ATIVA") throw erro("invalid-argument", "Loja inexistente ou inativa.");
  return l;
}
function loteDe(d, exigir = true) {
  const lote = texto(d.lote, 40).toUpperCase(), validade = String(d.validade || "").slice(0, 10);
  if (!lote && !exigir) return null;
  if (!lote) throw erro("invalid-argument", "Informe o n\xFAmero do lote.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validade)) throw erro("invalid-argument", "Informe a validade do lote.");
  return { lote, validade };
}
function consumirLotes(tx, lotes, qtd) {
  let falta = qtd;
  for (const l of [...lotes].sort((a, b) => String(a.get("validade")).localeCompare(String(b.get("validade"))))) {
    if (falta <= 0) break;
    const tem = Number(l.get("qtd")) || 0, usa = Math.min(tem, falta);
    tx.update(l.ref, { qtd: arred3(tem - usa), atualizadoEm: agora() });
    falta = arred3(falta - usa);
  }
}
function mov(tx, c, d) {
  const ref = col(c, "movimentacoes").doc();
  tx.create(ref, { ...d, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
  return ref.id;
}
var salvarFornecedor = chamada("salvarFornecedor", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, novo = !d.id;
  exigirPermissao(c, novo ? "fornecedores.cadastrar" : "fornecedores.alterar");
  const f = {
    nome: texto(d.nome, 120),
    razaoSocial: texto(d.razaoSocial, 150),
    cnpj: soDigitos(d.cnpj) || null,
    contato: texto(d.contato, 120),
    telefone: soDigitos(d.telefone),
    email: String(d.email || "").trim().toLowerCase(),
    cidade: texto(d.cidade, 80),
    uf: texto(d.uf, 2).toUpperCase(),
    observacoes: texto(d.observacoes, 500),
    ativo: d.ativo !== false,
    atualizadoEm: agora(),
    condicoes: texto(d.condicoes, 300),
    prazoEntregaDias: Math.max(0, Math.min(180, Math.floor(Number(d.prazoEntregaDias) || 0))),
    prazoPagamentoDias: Math.max(0, Math.min(365, Math.floor(Number(d.prazoPagamentoDias) || 0))),
    produtos: (Array.isArray(d.produtos) ? d.produtos : []).slice(0, 200).map((x) => ({ descricao: texto(x?.descricao, 120), codigo: texto(x?.codigo, 40), preco: dinheiro(x?.preco) || 0 })).filter((x) => x.descricao)
  };
  if (f.nome.length < 2) throw erro("invalid-argument", "Informe o nome do fornecedor.");
  if (f.cnpj && !cnpjValido(f.cnpj)) throw erro("invalid-argument", "CNPJ inv\xE1lido.");
  if (f.email && !emailValido(f.email)) throw erro("invalid-argument", "E-mail inv\xE1lido.");
  if (f.uf && !UFS.includes(f.uf)) throw erro("invalid-argument", "UF inv\xE1lida.");
  const ref = novo ? col(c, "fornecedores").doc() : col(c, "fornecedores").doc(String(d.id));
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(ref), ix = f.cnpj ? await tx.get(idx(c, "forn_" + f.cnpj)) : null;
    if (!novo && !ant.exists) throw erro("not-found", "Fornecedor n\xE3o encontrado.");
    if (ix?.exists && ix.get("id") !== ref.id) throw erro("already-exists", "J\xE1 existe fornecedor com este CNPJ.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (!novo && ant.get("cnpj") && ant.get("cnpj") !== f.cnpj) tx.delete(idx(c, "forn_" + ant.get("cnpj")));
    if (f.cnpj) tx.set(idx(c, "forn_" + f.cnpj), { tipo: "FORNECEDOR", id: ref.id });
    tx.set(ref, novo ? { ...f, criadoEm: agora() } : f, { merge: true });
    a.registrar({ operacao: novo ? "Fornecedor cadastrado" : "Fornecedor alterado", uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, antes: ant.data() || null, depois: f });
    a.fechar();
  });
  return { id: ref.id };
});
async function fornecedorDe(c, id2) {
  if (!id2) return { fornecedorId: null, fornecedorNome: "" };
  const f = await col(c, "fornecedores").doc(String(id2)).get();
  if (!f.exists) throw erro("invalid-argument", "Fornecedor n\xE3o encontrado.");
  return { fornecedorId: f.id, fornecedorNome: String(f.get("nome")) };
}
var entradaAparelhos = chamada("entradaAparelhos", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "estoque.cadastrar");
  const lojaId = String(d.lojaId || ""), loja = await lojaAtiva(c, lojaId);
  const base = { marca: texto(d.marca, 40), modelo: texto(d.modelo, 80), cor: texto(d.cor, 40), capacidade: texto(d.capacidade, 20) };
  if (!base.marca || !base.modelo) throw erro("invalid-argument", "Informe a marca e o modelo.");
  const preco = dinheiro(d.preco), custo = dinheiro(d.custo);
  if (!(preco > 0)) throw erro("invalid-argument", "Informe o pre\xE7o de venda.");
  if (!(custo >= 0) || Number.isNaN(custo)) throw erro("invalid-argument", "Custo inv\xE1lido.");
  const tipo = d.tipo === "ENTRADA" ? "ENTRADA" : "COMPRA", documento = texto(d.documento, 60);
  if (tipo === "COMPRA" && !documento) throw erro("invalid-argument", "Na entrada por compra, informe o documento (n\xFAmero da nota fiscal).");
  const forn = await fornecedorDe(c, d.fornecedorId);
  const itens = normalizarItensAparelho(d.itens);
  return db.runTransaction(async (tx) => {
    const escrever = await prepararEntrada(tx, c, [{ lojaId, lojaNome: loja.get("nome"), base, preco, custo, forn, documento: documento || null, tipo, itens }]);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const [criados] = escrever();
    a.registrar({ operacao: `Entrada de ${criados.length} aparelho(s)`, uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, motivo: tipo === "COMPRA" ? `Compra, documento ${documento}` : "Entrada", depois: { ...base, preco, custo, fornecedor: forn.fornecedorNome, itens: criados.map((x) => `${x.codigo} ${x.imei}`) } });
    a.fechar();
    return { criados };
  });
});
function normalizarItensAparelho(entrada) {
  const itens = (Array.isArray(entrada) ? entrada : []).map((i) => ({ imei: soDigitos(i?.imei), imei2: soDigitos(i?.imei2) || null, serial: serialNormal(i?.serial) || null }));
  if (!itens.length) throw erro("invalid-argument", "Informe ao menos um aparelho (IMEI).");
  if (itens.length > MAX_LOTE) throw erro("invalid-argument", `No m\xE1ximo ${MAX_LOTE} aparelhos por entrada.`);
  const vistos2 = /* @__PURE__ */ new Set();
  for (const [n, i] of itens.entries()) {
    if (!imeiValido(i.imei)) throw erro("invalid-argument", `Aparelho ${n + 1}: IMEI ${i.imei || "(vazio)"} inv\xE1lido.`);
    if (i.imei2 && !imeiValido(i.imei2)) throw erro("invalid-argument", `Aparelho ${n + 1}: IMEI 2 inv\xE1lido.`);
    for (const k of [`imei_${i.imei}`, i.imei2 && `imei_${i.imei2}`, i.serial && `serial_${i.serial}`].filter(Boolean)) {
      if (vistos2.has(k)) throw erro("invalid-argument", `IMEI ou serial repetido na lista (aparelho ${n + 1}).`);
      vistos2.add(k);
    }
  }
  return itens;
}
async function prepararEntrada(tx, c, lotes) {
  const chaves2 = /* @__PURE__ */ new Set();
  for (const l of lotes) for (const i of l.itens) [`imei_${i.imei}`, i.imei2 && `imei_${i.imei2}`, i.serial && `serial_${i.serial}`].filter(Boolean).forEach((k) => {
    if (chaves2.has(k)) throw erro("invalid-argument", `IMEI ou serial repetido: ${String(k).split("_")[1]}.`);
    chaves2.add(k);
  });
  const ixs = chaves2.size ? await tx.getAll(...[...chaves2].map((k) => idx(c, k))) : [];
  const dup = ixs.find((s) => s.exists);
  if (dup) throw erro("already-exists", `${dup.id.startsWith("imei_") ? "IMEI" : "Serial"} ${dup.id.split("_")[1]} j\xE1 est\xE1 cadastrado (${dup.get("codigo")}).`);
  const ct = await tx.get(contadores(c));
  return () => {
    let n = Number(ct.get(PREFIXO_APARELHO)) || 0;
    const saida = lotes.map((l) => l.itens.map((i) => {
      const ref = col(c, "aparelhos").doc(), cod = codigo(PREFIXO_APARELHO, ++n);
      tx.create(ref, {
        codigo: cod,
        ...i,
        ...l.base,
        ...l.forn,
        documentoEntrada: l.documento,
        pedidoCompra: l.pedido || null,
        preco: l.preco,
        lojaId: l.lojaId,
        lojaNome: l.lojaNome,
        status: "DISPONIVEL",
        entradaEm: agora(),
        ultimaMovEm: agora(),
        criadoPor: c.uid,
        busca: termosBusca(cod, l.base.marca, l.base.modelo, l.base.cor, l.base.capacidade, i.imei, i.imei2, i.serial)
      });
      tx.create(col(c, "custos").doc(ref.id), { itemTipo: "APARELHO", codigo: cod, custo: l.custo, em: agora() });
      tx.create(idx(c, `imei_${i.imei}`), { tipo: "APARELHO", id: ref.id, codigo: cod });
      if (i.imei2) tx.create(idx(c, `imei_${i.imei2}`), { tipo: "APARELHO", id: ref.id, codigo: cod });
      if (i.serial) tx.create(idx(c, `serial_${i.serial}`), { tipo: "APARELHO", id: ref.id, codigo: cod });
      mov(tx, c, { tipo: l.tipo, itemTipo: "APARELHO", itemId: ref.id, codigo: cod, imei: i.imei, descricao: `${l.base.marca} ${l.base.modelo}`, lojaId: l.lojaId, qtd: 1, statusAntes: null, statusDepois: "DISPONIVEL", documento: l.documento, fornecedorNome: l.forn.fornecedorNome, protocolo: l.pedido || null, motivo: null });
      return { id: ref.id, codigo: cod, imei: i.imei };
    }));
    tx.set(contadores(c), { [PREFIXO_APARELHO]: n }, { merge: true });
    return saida;
  };
}
var movimentarAparelho = chamada("movimentarAparelho", async (req) => {
  const c = await exigirEmpresa(req), id2 = String(req.data?.id || ""), tipo = String(req.data?.tipo || ""), motivo = texto(req.data?.motivo, 300);
  const m = MOV_APARELHO[tipo];
  if (!m) throw erro("invalid-argument", "Movimenta\xE7\xE3o inv\xE1lida.");
  exigirPermissao(c, m.aprovar ? "estoque.aprovar" : "estoque.alterar");
  if (motivo.length < 5) throw erro("invalid-argument", "Informe a justificativa.");
  await db.runTransaction(async (tx) => {
    const ref = col(c, "aparelhos").doc(id2), ap = await tx.get(ref);
    if (!ap.exists) throw erro("not-found", "Aparelho n\xE3o encontrado.");
    exigirLoja(c, String(ap.get("lojaId")));
    if (!m.de.includes(ap.get("status"))) throw erro("failed-precondition", `N\xE3o \xE9 poss\xEDvel "${m.rotulo.toLowerCase()}" com o aparelho na situa\xE7\xE3o ${ap.get("status")}.`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: m.para, ultimaMovEm: agora() });
    mov(tx, c, { tipo, itemTipo: "APARELHO", itemId: id2, codigo: ap.get("codigo"), imei: ap.get("imei"), descricao: `${ap.get("marca")} ${ap.get("modelo")}`, lojaId: ap.get("lojaId"), qtd: m.para === "DISPONIVEL" ? 1 : -1, statusAntes: ap.get("status"), statusDepois: m.para, motivo });
    a.registrar({ operacao: `Aparelho: ${m.rotulo.toLowerCase()}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: ap.get("lojaId"), alvo: ap.get("codigo"), motivo, antes: { status: ap.get("status") }, depois: { status: m.para }, autorizacao: m.aprovar ? c.uid : null });
    a.fechar();
  });
  return { ok: true };
});
var alterarAparelho = chamada("alterarAparelho", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, id2 = String(d.id || ""), motivo = texto(d.motivo, 300);
  exigirPermissao(c, "estoque.alterar");
  if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo da altera\xE7\xE3o.");
  await db.runTransaction(async (tx) => {
    const ref = col(c, "aparelhos").doc(id2), ap = await tx.get(ref);
    if (!ap.exists) throw erro("not-found", "Aparelho n\xE3o encontrado.");
    exigirLoja(c, String(ap.get("lojaId")));
    if (["VENDIDO", "DEVOLVIDO_FORNECEDOR"].includes(ap.get("status"))) throw erro("failed-precondition", "Aparelho vendido ou devolvido n\xE3o pode ter o cadastro alterado.");
    const novo = {};
    for (const k of ["marca", "modelo", "cor", "capacidade"]) if (d[k] !== void 0 && texto(d[k], 80) !== ap.get(k)) novo[k] = texto(d[k], 80);
    if (d.preco !== void 0 && dinheiro(d.preco) !== ap.get("preco")) {
      if (!(dinheiro(d.preco) > 0)) throw erro("invalid-argument", "Pre\xE7o inv\xE1lido.");
      novo.preco = dinheiro(d.preco);
    }
    const trocas = [];
    if (d.imei !== void 0 && soDigitos(d.imei) !== ap.get("imei")) {
      if (!imeiValido(d.imei)) throw erro("invalid-argument", "IMEI inv\xE1lido.");
      trocas.push(["imei", ap.get("imei"), soDigitos(d.imei)]);
    }
    if (d.imei2 !== void 0 && (soDigitos(d.imei2) || null) !== (ap.get("imei2") || null)) {
      if (d.imei2 && !imeiValido(d.imei2)) throw erro("invalid-argument", "IMEI 2 inv\xE1lido.");
      trocas.push(["imei2", ap.get("imei2") || null, soDigitos(d.imei2) || null]);
    }
    if (d.serial !== void 0 && (serialNormal(d.serial) || null) !== (ap.get("serial") || null)) trocas.push(["serial", ap.get("serial") || null, serialNormal(d.serial) || null]);
    if (trocas.length && !pode(c.papel, "estoque.aprovar", c.overrides)) throw erro("permission-denied", "Trocar IMEI ou serial \xE9 um ajuste que exige autoriza\xE7\xE3o do administrador.");
    const custoNovo = d.custo !== void 0 ? dinheiro(d.custo) : null;
    if (custoNovo !== null && !pode(c.papel, "custos.alterar", c.overrides)) throw erro("permission-denied", "Seu perfil n\xE3o altera custos.");
    const ixNovos = trocas.filter(([, , v]) => v).map(([k, , v]) => idx(c, `${k === "serial" ? "serial" : "imei"}_${v}`));
    const ixSnaps = ixNovos.length ? await tx.getAll(...ixNovos) : [];
    const dup = ixSnaps.find((s) => s.exists && s.get("id") !== id2);
    if (dup) throw erro("already-exists", `${dup.id.split("_")[1]} j\xE1 est\xE1 cadastrado em ${dup.get("codigo")}.`);
    const custoAnt = custoNovo !== null ? await tx.get(col(c, "custos").doc(id2)) : null;
    if (!Object.keys(novo).length && !trocas.length && (custoNovo === null || custoAnt?.get("custo") === custoNovo)) throw erro("failed-precondition", "Nada foi alterado.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    for (const [k, antigo, v] of trocas) {
      if (antigo) tx.delete(idx(c, `${k === "serial" ? "serial" : "imei"}_${antigo}`));
      if (v) tx.set(idx(c, `${k === "serial" ? "serial" : "imei"}_${v}`), { tipo: "APARELHO", id: id2, codigo: ap.get("codigo") });
      novo[k] = v;
    }
    const final = { ...ap.data(), ...novo };
    if (Object.keys(novo).length) tx.update(ref, { ...novo, busca: termosBusca(final.codigo, final.marca, final.modelo, final.cor, final.capacidade, final.imei, final.imei2, final.serial) });
    if (custoNovo !== null) tx.set(col(c, "custos").doc(id2), { itemTipo: "APARELHO", codigo: ap.get("codigo"), custo: custoNovo, em: agora() }, { merge: true });
    mov(tx, c, { tipo: "CORRECAO_CADASTRO", itemTipo: "APARELHO", itemId: id2, codigo: ap.get("codigo"), imei: final.imei, descricao: `${final.marca} ${final.modelo}`, lojaId: ap.get("lojaId"), qtd: 0, statusAntes: ap.get("status"), statusDepois: ap.get("status"), motivo, campos: [...Object.keys(novo), ...custoNovo !== null ? ["custo"] : []] });
    const antes = Object.fromEntries(Object.keys(novo).map((k) => [k, ap.get(k) ?? null]));
    if (custoNovo !== null) antes.custo = custoAnt?.get("custo") ?? null;
    a.registrar({ operacao: "Cadastro de aparelho corrigido", uid: c.uid, nome: c.nome, papel: c.papel, loja: ap.get("lojaId"), alvo: ap.get("codigo"), motivo, antes, depois: { ...novo, ...custoNovo !== null ? { custo: custoNovo } : {} }, autorizacao: trocas.length ? c.uid : null });
    a.fechar();
  });
  return { ok: true };
});
var salvarAcessorio = chamada("salvarAcessorio", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, novo = !d.id;
  exigirPermissao(c, novo ? "estoque.cadastrar" : "estoque.alterar");
  const tipo = String(d.tipo || "");
  if (!(tipo in TIPOS_ACESSORIO)) throw erro("invalid-argument", "Tipo de acess\xF3rio inv\xE1lido.");
  const f = {
    tipo,
    marca: texto(d.marca, 40),
    modeloCompativel: texto(d.modeloCompativel, 120),
    cor: texto(d.cor, 40),
    tipoProduto: texto(d.tipoProduto, 60),
    tamanho: texto(d.tamanho, 30),
    categoria: texto(d.categoria, 60),
    descricao: texto(d.descricao, 200),
    preco: dinheiro(d.preco),
    codigoBarras: soDigitos(d.codigoBarras) || null,
    estoqueMinimo: Math.max(0, Math.floor(Number(d.estoqueMinimo) || 0)),
    ativo: d.ativo !== false,
    ncm: soDigitos(d.ncm) || null,
    cest: soDigitos(d.cest) || null,
    // por ramo: unidade de venda, item sem controle de estoque (prato, serviço), medicamento controlado, controle por lote
    unidade: unidadeDe(d.unidade),
    semEstoque: d.semEstoque === true,
    controlado: d.controlado === true,
    usaLote: d.usaLote === true || d.controlado === true,
    principioAtivo: texto(d.principioAtivo, 120) || null,
    registroMs: soDigitos(d.registroMs) || null,
    grupoGrade: texto(d.grupoGrade, 40) || null,
    setorCozinha: texto(d.setorCozinha, 30) || null,
    tempoPreparoMin: Math.max(0, Math.min(240, Math.floor(Number(d.tempoPreparoMin) || 0))) || null
  };
  if (f.semEstoque && f.usaLote) throw erro("invalid-argument", "Item sem controle de estoque n\xE3o usa lote.");
  if (f.ncm && f.ncm.length !== 8) throw erro("invalid-argument", "NCM precisa ter 8 d\xEDgitos.");
  if (!(f.preco > 0)) throw erro("invalid-argument", "Informe o pre\xE7o de venda.");
  if (tipo === "OUTRO" && !f.descricao && f.tipoProduto) f.descricao = [f.tipoProduto, f.marca].filter(Boolean).join(" ");
  if (tipo === "OUTRO" ? !f.categoria || !f.descricao : !f.modeloCompativel) throw erro("invalid-argument", tipo === "OUTRO" ? "Informe a categoria e a descri\xE7\xE3o." : "Informe o modelo compat\xEDvel.");
  if (f.codigoBarras && (f.codigoBarras.length < 8 || f.codigoBarras.length > 14)) throw erro("invalid-argument", "C\xF3digo de barras do fabricante inv\xE1lido (8 a 14 n\xFAmeros).");
  const forn = await fornecedorDe(c, d.fornecedorId);
  const custo = d.custo !== void 0 && d.custo !== "" ? dinheiro(d.custo) : null;
  if (custo !== null && (Number.isNaN(custo) || custo < 0)) throw erro("invalid-argument", "Custo inv\xE1lido.");
  if (!novo && custo !== null && !pode(c.papel, "custos.alterar", c.overrides)) throw erro("permission-denied", "Seu perfil n\xE3o altera custos.");
  const qtdInicial = novo && !f.semEstoque ? qtdValida(d.qtdInicial, f.unidade) : 0, lojaInicial = String(d.lojaId || "");
  const loteIni = qtdInicial && f.usaLote ? loteDe(d) : null;
  if (qtdInicial) {
    await lojaAtiva(c, lojaInicial);
    exigirPermissao(c, "movimentacoes.cadastrar");
  }
  const ref = novo ? col(c, "acessorios").doc() : col(c, "acessorios").doc(String(d.id));
  return db.runTransaction(async (tx) => {
    const [ant, ct, ix] = await Promise.all([tx.get(ref), tx.get(contadores(c)), f.codigoBarras ? tx.get(idx(c, "ean_" + f.codigoBarras)) : Promise.resolve(null)]);
    if (!novo && !ant.exists) throw erro("not-found", "Produto n\xE3o encontrado.");
    if (!novo && ant.get("tipo") !== tipo) throw erro("invalid-argument", "O tipo do produto n\xE3o pode ser trocado.");
    if (ix?.exists && ix.get("id") !== ref.id) throw erro("already-exists", `C\xF3digo de barras j\xE1 usado em ${ix.get("codigo")}.`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const pref = TIPOS_ACESSORIO[tipo];
    let cod = ant.get("codigo");
    if (novo) {
      const n = (Number(ct.get(pref)) || 0) + 1;
      cod = codigo(pref, n);
      tx.set(contadores(c), { [pref]: n }, { merge: true });
    }
    if (!novo && ant.get("codigoBarras") && ant.get("codigoBarras") !== f.codigoBarras) tx.delete(idx(c, "ean_" + ant.get("codigoBarras")));
    if (f.codigoBarras) tx.set(idx(c, "ean_" + f.codigoBarras), { tipo: "ACESSORIO", id: ref.id, codigo: cod });
    const dados = { ...f, ...forn, codigo: cod, busca: termosBusca(cod, f.marca, f.modeloCompativel, f.cor, f.tipoProduto, f.tamanho, f.categoria, f.descricao, f.codigoBarras), atualizadoEm: agora() };
    tx.set(ref, novo ? { ...dados, criadoEm: agora(), criadoPor: c.uid } : dados, { merge: true });
    if (custo !== null) tx.set(col(c, "custos").doc(ref.id), { itemTipo: "ACESSORIO", codigo: cod, custo, em: agora() }, { merge: true });
    if (qtdInicial) {
      tx.create(col(c, "saldos").doc(`${lojaInicial}_${ref.id}`), { lojaId: lojaInicial, acessorioId: ref.id, codigo: cod, tipo, qtd: qtdInicial, atualizadoEm: agora() });
      if (loteIni) tx.set(col(c, "lotes").doc(), { lojaId: lojaInicial, acessorioId: ref.id, codigo: cod, descricao: f.descricao || f.modeloCompativel, ...loteIni, qtd: qtdInicial, entradaEm: agora() });
      mov(tx, c, { tipo: "ENTRADA", itemTipo: "ACESSORIO", itemId: ref.id, codigo: cod, descricao: f.descricao || `${f.tipoProduto} ${f.modeloCompativel}`.trim(), lojaId: lojaInicial, qtd: qtdInicial, saldoAntes: 0, saldoDepois: qtdInicial, documento: texto(d.documento, 60) || null, motivo: "Quantidade inicial do cadastro" });
    }
    a.registrar({ operacao: novo ? "Produto cadastrado" : "Produto alterado", uid: c.uid, nome: c.nome, papel: c.papel, alvo: cod, loja: qtdInicial ? lojaInicial : null, antes: ant.data() || null, depois: { ...f, fornecedor: forn.fornecedorNome, ...custo !== null ? { custo } : {}, ...qtdInicial ? { qtdInicial } : {} } });
    a.fechar();
    return { id: ref.id, codigo: cod };
  });
});
var movimentarAcessorio = chamada("movimentarAcessorio", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, tipo = String(d.tipo || ""), m = MOV_ACESSORIO[tipo];
  if (!m) throw erro("invalid-argument", "Movimenta\xE7\xE3o inv\xE1lida.");
  exigirPermissao(c, m.aprovar ? "estoque.aprovar" : "movimentacoes.cadastrar");
  const lojaId = String(d.lojaId || "");
  await lojaAtiva(c, lojaId);
  const qtd = arred3(Number(d.qtd)), motivo = texto(d.motivo, 300), documento = texto(d.documento, 60);
  if (!qtd || Math.abs(qtd) > 1e5) throw erro("invalid-argument", "Quantidade inv\xE1lida.");
  if (m.sinal !== 0 && qtd < 0) throw erro("invalid-argument", "Informe a quantidade sem sinal.");
  if (m.documento && !documento) throw erro("invalid-argument", "Informe o documento (n\xFAmero da nota fiscal).");
  if (!["COMPRA", "ENTRADA"].includes(tipo) && motivo.length < 5) throw erro("invalid-argument", "Informe a justificativa.");
  const aRef = col(c, "acessorios").doc(String(d.acessorioId || "")), sRef = col(c, "saldos").doc(`${lojaId}_${aRef.id}`);
  return db.runTransaction(async (tx) => {
    const [ac, sd] = await Promise.all([tx.get(aRef), tx.get(sRef)]);
    if (!ac.exists) throw erro("not-found", "Produto n\xE3o encontrado.");
    if (ac.get("semEstoque") === true) throw erro("failed-precondition", "Este item n\xE3o controla estoque.");
    if (!fracionada(ac.get("unidade")) && !Number.isInteger(qtd)) throw erro("invalid-argument", "Quantidade inteira para esta unidade.");
    const usaLote = ac.get("usaLote") === true, entrada = m.sinal === 1 || m.sinal === 0 && qtd > 0;
    const loteNovo = usaLote && entrada ? loteDe(d, true) : null;
    const lotesAbertos = usaLote && !entrada ? (await tx.get(col(c, "lotes").where("acessorioId", "==", aRef.id).where("lojaId", "==", lojaId).where("qtd", ">", 0))).docs : [];
    const antes = sd.exists ? Number(sd.get("qtd")) || 0 : 0, depois = novoSaldo(antes, tipo, qtd), reservado = sd.exists ? Number(sd.get("reservado")) || 0 : 0;
    if (depois === null) throw erro("failed-precondition", `Saldo insuficiente: a loja tem ${antes} unidade(s).`);
    if (depois < antes && depois < reservado) throw erro("failed-precondition", `${reservado} unidade(s) est\xE3o reservadas para transfer\xEAncia; dispon\xEDveis: ${disponivel(antes, reservado)}.`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(sRef, { lojaId, acessorioId: aRef.id, codigo: ac.get("codigo"), tipo: ac.get("tipo"), qtd: depois, atualizadoEm: agora() }, { merge: true });
    if (loteNovo) tx.set(col(c, "lotes").doc(), { lojaId, acessorioId: aRef.id, codigo: ac.get("codigo"), descricao: ac.get("descricao") || "", ...loteNovo, qtd: arred3(depois - antes), entradaEm: agora(), documento: documento || null });
    if (lotesAbertos.length) consumirLotes(tx, lotesAbertos, arred3(antes - depois));
    mov(tx, c, { tipo, itemTipo: "ACESSORIO", itemId: aRef.id, codigo: ac.get("codigo"), descricao: ac.get("descricao") || `${ac.get("tipoProduto")} ${ac.get("modeloCompativel")}`.trim(), lojaId, qtd: depois - antes, saldoAntes: antes, saldoDepois: depois, documento: documento || null, motivo: motivo || null });
    if (depois < antes && depois <= (Number(ac.get("estoqueMinimo")) || 0)) notificar(tx, c.tid, "LOJA", depois === 0 ? "ESTOQUE_ESGOTADO" : "ESTOQUE_BAIXO", `${ac.get("codigo")} ${depois === 0 ? "esgotou" : `est\xE1 com estoque baixo (${depois})`} na loja.`, aRef.id, lojaId);
    a.registrar({ operacao: `Estoque: ${m.rotulo.toLowerCase()}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: ac.get("codigo"), motivo: motivo || (documento ? `Documento ${documento}` : null), antes: { saldo: antes }, depois: { saldo: depois }, autorizacao: m.aprovar ? c.uid : null });
    a.fechar();
    return { saldo: depois };
  });
});
var localizarItem = chamada("localizarItem", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "estoque.ver");
  const bruto = String(req.data?.termo || "").trim(), termo = bruto.toUpperCase();
  if (termo.length < 3) throw erro("invalid-argument", "Digite ou leia ao menos 3 caracteres.");
  const ids = [];
  const m = termo.match(/^(APA|CAP|PEL|ACE)-?(\d{1,6})$/);
  if (m) {
    const cod = codigo(m[1], Number(m[2]));
    const s = await col(c, m[1] === "APA" ? "aparelhos" : "acessorios").where("codigo", "==", cod).limit(1).get();
    s.docs.forEach((x) => ids.push({ tipo: m[1] === "APA" ? "APARELHO" : "ACESSORIO", id: x.id }));
  } else {
    const dig = soDigitos(termo);
    const chaves2 = [dig.length === 15 && `imei_${dig}`, `serial_${serialNormal(termo)}`, dig.length >= 8 && dig.length <= 14 && `ean_${dig}`].filter(Boolean);
    const snaps = await db.getAll(...chaves2.map((k) => idx(c, k)));
    snaps.filter((s) => s.exists).forEach((s) => ids.push({ tipo: s.get("tipo"), id: s.get("id") }));
  }
  const itens = [];
  for (const i of ids) {
    if (i.tipo === "APARELHO") {
      const ap = await col(c, "aparelhos").doc(i.id).get();
      if (!ap.exists) continue;
      const noEscopo = c.escopo === "todas" || c.lojas.includes(ap.get("lojaId"));
      itens.push(noEscopo ? { itemTipo: "APARELHO", id: ap.id, ...ap.data(), busca: void 0 } : { itemTipo: "APARELHO", id: ap.id, codigo: ap.get("codigo"), marca: ap.get("marca"), modelo: ap.get("modelo"), cor: ap.get("cor"), capacidade: ap.get("capacidade"), lojaNome: ap.get("lojaNome"), status: ap.get("status"), foraDasSuasLojas: true });
    } else if (i.tipo === "ACESSORIO") {
      const ac = await col(c, "acessorios").doc(i.id).get();
      if (!ac.exists) continue;
      const sd = await col(c, "saldos").where("acessorioId", "==", i.id).get();
      const saldos = sd.docs.filter((x) => c.escopo === "todas" || c.lojas.includes(x.get("lojaId"))).map((x) => ({ lojaId: x.get("lojaId"), qtd: x.get("qtd"), reservado: x.get("reservado") || 0 }));
      itens.push({ itemTipo: "ACESSORIO", id: ac.id, ...ac.data(), busca: void 0, saldos });
    }
  }
  return { itens };
});
var historicoItem = chamada("historicoItem", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "movimentacoes.ver");
  const id2 = String(req.data?.itemId || "");
  const s = await col(c, "movimentacoes").where("itemId", "==", id2).orderBy("em", "desc").limit(300).get();
  return { itens: s.docs.filter((d) => c.escopo === "todas" || c.lojas.includes(d.get("lojaId")) || c.lojas.includes(d.get("lojaDestinoId"))).map((d) => ({ id: d.id, ...d.data() })) };
});
var registrarEtiquetas = chamada("registrarEtiquetas", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "etiquetas.cadastrar");
  const itens = (Array.isArray(req.data?.itens) ? req.data.itens : []).slice(0, 500).map((i) => ({ codigo: texto(i?.codigo, 20).toUpperCase(), descricao: texto(i?.descricao, 120), qtd: Math.max(1, Math.min(500, Math.floor(Number(i?.qtd) || 1))) }));
  if (!itens.length || itens.some((i) => !/^(APA|CAP|PEL|ACE)-\d{5,}$/.test(i.codigo))) throw erro("invalid-argument", "Lista de etiquetas inv\xE1lida.");
  const lojaId = req.data?.lojaId ? String(req.data.lojaId) : null;
  if (lojaId) exigirLoja(c, lojaId);
  const ref = await col(c, "etiquetas").add({ itens, total: itens.reduce((a, i) => a + i.qtd, 0), formato: texto(req.data?.formato, 20), lojaId, uid: c.uid, nome: c.nome, em: agora(), codigos: itens.map((i) => i.codigo) });
  return { id: ref.id };
});
var salvarGrade = chamada("salvarGrade", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "estoque.cadastrar");
  const descricao = texto(d.descricao, 160), categoria = texto(d.categoria, 60), marca = texto(d.marca, 40);
  const tamanhos = [...new Set((Array.isArray(d.tamanhos) ? d.tamanhos : []).map((x) => texto(x, 12).toUpperCase()).filter(Boolean))].slice(0, 20);
  const cores = [...new Set((Array.isArray(d.cores) ? d.cores : []).map((x) => texto(x, 30)).filter(Boolean))].slice(0, 12);
  if (!descricao || !categoria) throw erro("invalid-argument", "Informe a descri\xE7\xE3o e a categoria do modelo.");
  if (!tamanhos.length) throw erro("invalid-argument", "Escolha ao menos um tamanho.");
  const lista = (cores.length ? cores : [""]).flatMap((cor) => tamanhos.map((tam) => ({ cor, tam })));
  if (lista.length > 60) throw erro("invalid-argument", "No m\xE1ximo 60 varia\xE7\xF5es por modelo.");
  const preco = dinheiro(d.preco);
  if (!(preco > 0)) throw erro("invalid-argument", "Informe o pre\xE7o de venda.");
  const custo = d.custo !== void 0 && d.custo !== "" ? dinheiro(d.custo) : null;
  const qtdCada = Math.max(0, Math.floor(Number(d.qtdCada) || 0)), lojaId = String(d.lojaId || "");
  if (qtdCada) {
    await lojaAtiva(c, lojaId);
    exigirPermissao(c, "movimentacoes.cadastrar");
  }
  const grupo = col(c, "acessorios").doc().id, forn = await fornecedorDe(c, d.fornecedorId);
  return db.runTransaction(async (tx) => {
    const ct = await tx.get(contadores(c)), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    let n = Number(ct.get("ACE")) || 0;
    const criados = [];
    for (const v of lista) {
      const ref = col(c, "acessorios").doc(), cod = codigo("ACE", ++n);
      const f = { tipo: "OUTRO", marca, modeloCompativel: "", cor: v.cor, tipoProduto: "", tamanho: v.tam, categoria, descricao: `${descricao} ${v.tam}${v.cor ? " " + v.cor : ""}`.trim(), preco, codigoBarras: null, estoqueMinimo: Math.max(0, Math.floor(Number(d.estoqueMinimo) || 0)), ativo: true, ncm: soDigitos(d.ncm) || null, cest: null, unidade: "UN", semEstoque: false, controlado: false, usaLote: false, grupoGrade: grupo, modeloGrade: descricao };
      tx.set(ref, { ...f, ...forn, codigo: cod, busca: termosBusca(cod, marca, f.descricao, categoria), criadoEm: agora(), criadoPor: c.uid, atualizadoEm: agora() });
      if (custo !== null) tx.set(col(c, "custos").doc(ref.id), { itemTipo: "ACESSORIO", codigo: cod, custo, em: agora() });
      if (qtdCada) {
        tx.create(col(c, "saldos").doc(`${lojaId}_${ref.id}`), { lojaId, acessorioId: ref.id, codigo: cod, tipo: "OUTRO", qtd: qtdCada, atualizadoEm: agora() });
        mov(tx, c, { tipo: "ENTRADA", itemTipo: "ACESSORIO", itemId: ref.id, codigo: cod, descricao: f.descricao, lojaId, qtd: qtdCada, saldoAntes: 0, saldoDepois: qtdCada, documento: texto(d.documento, 60) || null, motivo: "Grade cadastrada" });
      }
      criados.push(cod);
    }
    tx.set(contadores(c), { ACE: n }, { merge: true });
    a.registrar({ operacao: "Grade cadastrada", uid: c.uid, nome: c.nome, papel: c.papel, alvo: descricao, loja: qtdCada ? lojaId : null, depois: { variacoes: criados.length, tamanhos, cores, preco } });
    a.fechar();
    return { grupo, codigos: criados };
  });
});

// ../functions/src/inventario.ts
init_contexto();
init_comum();
init_auditoria();
init_valida();
var col2 = (c, n) => c.tenantRef.collection(n);
async function inventarioAberto(c, id2) {
  const ref = col2(c, "inventarios").doc(id2), s = await ref.get();
  if (!s.exists) throw erro("not-found", "Invent\xE1rio n\xE3o encontrado.");
  exigirLoja(c, String(s.get("lojaId")));
  return { ref, s };
}
async function resolver(c, termo) {
  const t = termo.trim().toUpperCase(), m = t.match(/^(APA|CAP|PEL|ACE)-?(\d{1,6})$/);
  if (m) {
    const s = await col2(c, m[1] === "APA" ? "aparelhos" : "acessorios").where("codigo", "==", codigo(m[1], Number(m[2]))).limit(1).get();
    return s.empty ? null : { tipo: m[1] === "APA" ? "APARELHO" : "ACESSORIO", id: s.docs[0].id };
  }
  const d = soDigitos(t);
  const chaves2 = [d.length === 15 && `imei_${d}`, `serial_${serialNormal(t)}`, d.length >= 8 && d.length <= 14 && `ean_${d}`].filter(Boolean);
  for (const s of await db.getAll(...chaves2.map((k) => col2(c, "indices").doc(k)))) if (s.exists) return { tipo: s.get("tipo"), id: s.get("id") };
  return null;
}
var abrirInventario = chamada("abrirInventario", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "inventario.cadastrar");
  const lojaId = String(d.lojaId || "");
  exigirLoja(c, lojaId);
  const escopo = ["APARELHOS", "ACESSORIOS", "TUDO"].includes(d.escopo) ? d.escopo : "TUDO";
  const tipoAcessorio = ["CAPA", "PELICULA", "OUTRO"].includes(d.tipoAcessorio) ? d.tipoAcessorio : null;
  const loja = await col2(c, "lojas").doc(lojaId).get();
  if (!loja.exists || loja.get("situacao") !== "ATIVA") throw erro("invalid-argument", "Loja inv\xE1lida.");
  const ab = await col2(c, "inventarios").where("lojaId", "==", lojaId).where("status", "==", "ABERTO").limit(1).get();
  if (!ab.empty) throw erro("failed-precondition", `J\xE1 existe invent\xE1rio aberto nesta loja (${ab.docs[0].get("codigo")}). Finalize ou cancele antes.`);
  const esperados = [];
  if (escopo !== "ACESSORIOS") {
    const ap = await col2(c, "aparelhos").where("lojaId", "==", lojaId).where("status", "in", STATUS_FISICOS).get();
    ap.docs.forEach((x) => esperados.push({ itemTipo: "APARELHO", itemId: x.id, codigo: x.get("codigo"), imei: x.get("imei"), descricao: `${x.get("marca")} ${x.get("modelo")} ${x.get("capacidade") || ""} ${x.get("cor") || ""}`.trim(), statusSistema: x.get("status"), esperado: 1 }));
  }
  if (escopo !== "APARELHOS") {
    let q = col2(c, "saldos").where("lojaId", "==", lojaId);
    if (tipoAcessorio) q = q.where("tipo", "==", tipoAcessorio);
    const sd = (await q.get()).docs.filter((x) => (Number(x.get("qtd")) || 0) > 0);
    const prods = sd.length ? await db.getAll(...sd.map((x) => col2(c, "acessorios").doc(String(x.get("acessorioId"))))) : [];
    sd.forEach((x, i) => esperados.push({ itemTipo: "ACESSORIO", itemId: x.get("acessorioId"), codigo: x.get("codigo"), descricao: prods[i].get("descricao") || `${prods[i].get("tipoProduto") || ""} ${prods[i].get("modeloCompativel") || ""}`.trim(), tipoAcessorio: x.get("tipo"), esperado: Number(x.get("qtd")) || 0 }));
  }
  const ref = col2(c, "inventarios").doc();
  const cod = await db.runTransaction(async (tx) => {
    const ct = await tx.get(col2(c, "meta").doc("contadores")), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const n = (Number(ct.get("INV")) || 0) + 1, k = codigo("INV", n);
    tx.set(col2(c, "meta").doc("contadores"), { INV: n }, { merge: true });
    tx.create(ref, { codigo: k, lojaId, lojaNome: loja.get("nome"), escopo, tipoAcessorio, status: "PREPARANDO", abertoPor: c.uid, abertoPorNome: c.nome, abertoEm: agora(), itensEsperados: esperados.length, unidadesEsperadas: esperados.reduce((s, x) => s + x.esperado, 0) });
    a.registrar({ operacao: "Invent\xE1rio aberto", uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: k, depois: { escopo, tipoAcessorio, itens: esperados.length } });
    a.fechar();
    return k;
  });
  for (let i = 0; i < esperados.length; i += 400) {
    const b = db.batch();
    esperados.slice(i, i + 400).forEach((x) => b.set(ref.collection("itens").doc(x.itemId), { ...x, contado: 0, danificado: false, naoEsperado: false, leituras: 0 }));
    await b.commit();
  }
  await ref.update({ status: "ABERTO" });
  return { id: ref.id, codigo: cod, itens: esperados.length };
});
var registrarContagem = chamada("registrarContagem", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "inventario.cadastrar");
  const { ref, s } = await inventarioAberto(c, String(d.inventarioId || ""));
  if (s.get("status") !== "ABERTO") throw erro("failed-precondition", "Este invent\xE1rio n\xE3o est\xE1 aberto para contagem.");
  const termo = texto(d.termo, 60), qtd = Math.max(1, Math.min(1e4, Math.floor(Number(d.qtd) || 1))), danificado = d.danificado === true;
  if (termo.length < 3) throw erro("invalid-argument", "Leitura inv\xE1lida.");
  const r = await resolver(c, termo);
  if (r && s.get("escopo") === "APARELHOS" && r.tipo === "ACESSORIO") throw erro("failed-precondition", "Este invent\xE1rio \xE9 s\xF3 de aparelhos.");
  if (r && s.get("escopo") === "ACESSORIOS" && r.tipo === "APARELHO") throw erro("failed-precondition", "Este invent\xE1rio \xE9 s\xF3 de acess\xF3rios.");
  return db.runTransaction(async (tx) => {
    if (!r) {
      const iRef2 = ref.collection("itens").doc("sem_" + termo.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40)), it3 = await tx.get(iRef2);
      if (it3.exists) return { resultado: "REPETIDO", item: it3.data() };
      const novo2 = { itemTipo: "DESCONHECIDO", itemId: null, codigo: termo.toUpperCase(), descricao: "Sem entrada registrada no sistema", esperado: 0, contado: 1, naoEsperado: true, semCadastro: true, danificado, leituras: 1, ultimaLeituraEm: agora(), por: c.nome };
      tx.set(iRef2, novo2);
      return { resultado: "SEM_CADASTRO", item: novo2 };
    }
    const iRef = ref.collection("itens").doc(r.id), it2 = await tx.get(iRef);
    if (r.tipo === "APARELHO") {
      if (it2.exists && it2.get("contado") >= 1) {
        tx.update(iRef, { leituras: (it2.get("leituras") || 0) + 1 });
        return { resultado: "REPETIDO", item: it2.data() };
      }
      if (it2.exists) {
        tx.update(iRef, { contado: 1, danificado, leituras: 1, ultimaLeituraEm: agora(), por: c.nome });
        return { resultado: "OK", item: { ...it2.data(), contado: 1 } };
      }
      const ap = await tx.get(col2(c, "aparelhos").doc(r.id));
      const novo2 = { itemTipo: "APARELHO", itemId: r.id, codigo: ap.get("codigo"), imei: ap.get("imei"), descricao: `${ap.get("marca")} ${ap.get("modelo")}`, statusSistema: ap.get("status"), lojaSistemaId: ap.get("lojaId"), lojaSistemaNome: ap.get("lojaNome"), esperado: 0, contado: 1, naoEsperado: true, danificado, leituras: 1, ultimaLeituraEm: agora(), por: c.nome };
      tx.set(iRef, novo2);
      return { resultado: "NAO_ESPERADO", item: novo2 };
    }
    if (it2.exists) {
      const n = (it2.get("contado") || 0) + qtd;
      tx.update(iRef, { contado: n, leituras: (it2.get("leituras") || 0) + 1, ultimaLeituraEm: agora(), por: c.nome });
      return { resultado: "OK", item: { ...it2.data(), contado: n } };
    }
    const ac = await tx.get(col2(c, "acessorios").doc(r.id));
    const novo = { itemTipo: "ACESSORIO", itemId: r.id, codigo: ac.get("codigo"), descricao: ac.get("descricao") || `${ac.get("tipoProduto") || ""} ${ac.get("modeloCompativel") || ""}`.trim(), tipoAcessorio: ac.get("tipo"), esperado: 0, contado: qtd, naoEsperado: false, danificado: false, leituras: 1, ultimaLeituraEm: agora(), por: c.nome };
    tx.set(iRef, novo);
    return { resultado: "OK", item: novo };
  });
});
var definirContagem = chamada("definirContagem", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "inventario.cadastrar");
  const { ref, s } = await inventarioAberto(c, String(req.data?.inventarioId || ""));
  if (s.get("status") !== "ABERTO") throw erro("failed-precondition", "Este invent\xE1rio n\xE3o est\xE1 aberto.");
  const iRef = ref.collection("itens").doc(String(req.data?.itemId || "")), it2 = await iRef.get();
  if (!it2.exists) throw erro("not-found", "Item n\xE3o est\xE1 neste invent\xE1rio.");
  const n = Math.max(0, Math.floor(Number(req.data?.contado) || 0));
  if (it2.get("itemTipo") === "APARELHO" && n > 1) throw erro("invalid-argument", "Aparelho conta 0 ou 1.");
  await iRef.update({ contado: n, danificado: req.data?.danificado === true, ultimaLeituraEm: agora(), por: c.nome, manual: true });
  return { ok: true };
});
var finalizarInventario = chamada("finalizarInventario", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "inventario.cadastrar");
  const { ref, s } = await inventarioAberto(c, String(req.data?.inventarioId || ""));
  if (s.get("status") !== "ABERTO") throw erro("failed-precondition", "Este invent\xE1rio n\xE3o est\xE1 aberto.");
  const itens = (await ref.collection("itens").get()).docs.map((x) => x.data());
  const resumo2 = resumoInventario(itens);
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: "FINALIZADO", resumo: resumo2, finalizadoPor: c.uid, finalizadoPorNome: c.nome, finalizadoEm: agora() });
    const div = resumo2.FALTANTE + resumo2.EXCEDENTE + resumo2.NAO_ESPERADO + resumo2.DANIFICADO;
    if (div) notificar(tx, c.tid, "ADMIN", "DIVERGENCIA_ESTOQUE", `Invent\xE1rio ${s.get("codigo")} (${s.get("lojaNome")}) finalizado com ${div} diverg\xEAncia(s): ${resumo2.FALTANTE} faltante(s), ${resumo2.EXCEDENTE} excedente(s), ${resumo2.NAO_ESPERADO} n\xE3o esperado(s), ${resumo2.DANIFICADO} danificado(s).`, ref.id, s.get("lojaId"));
    a.registrar({ operacao: "Invent\xE1rio finalizado", uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get("lojaId"), alvo: s.get("codigo"), depois: resumo2 });
    a.fechar();
  });
  return { resumo: resumo2 };
});
var cancelarInventario = chamada("cancelarInventario", async (req) => {
  const c = await exigirEmpresa(req), motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, "inventario.cadastrar");
  if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo.");
  const { ref, s } = await inventarioAberto(c, String(req.data?.inventarioId || ""));
  if (!["ABERTO", "PREPARANDO"].includes(s.get("status"))) throw erro("failed-precondition", "S\xF3 invent\xE1rio aberto pode ser cancelado.");
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: "CANCELADO", motivoCancelamento: motivo, canceladoPor: c.uid, canceladoEm: agora() });
    a.registrar({ operacao: "Invent\xE1rio cancelado", uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get("lojaId"), alvo: s.get("codigo"), motivo });
    a.fechar();
  });
  return { ok: true };
});
var ajustarPeloInventario = chamada("ajustarPeloInventario", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, justificativa = texto(d.justificativa, 300), acao = String(d.acao || "");
  exigirPermissao(c, "estoque.aprovar");
  if (justificativa.length < 5) throw erro("invalid-argument", "Informe a justificativa do ajuste.");
  const { ref, s } = await inventarioAberto(c, String(d.inventarioId || ""));
  if (s.get("status") !== "FINALIZADO") throw erro("failed-precondition", "Ajustes s\xF3 depois de finalizar o invent\xE1rio.");
  const lojaId = String(s.get("lojaId"));
  return db.runTransaction(async (tx) => {
    const iRef = ref.collection("itens").doc(String(d.itemId || "")), it2 = await tx.get(iRef);
    if (!it2.exists) throw erro("not-found", "Item n\xE3o encontrado.");
    if (it2.get("ajuste")) throw erro("failed-precondition", "Este item j\xE1 foi ajustado.");
    const i = it2.data(), dv = divergencia(i);
    const base = { uid: c.uid, nome: c.nome, papel: c.papel, em: agora(), motivo: justificativa, inventarioId: ref.id, inventario: s.get("codigo") };
    const a0 = { operacao: "", loja: lojaId, alvo: i.codigo, motivo: justificativa, autorizacao: c.uid };
    if (i.itemTipo === "APARELHO") {
      const apRef = col2(c, "aparelhos").doc(i.itemId), ap = await tx.get(apRef), st = ap.get("status");
      const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
      let para, novoLoja = {};
      if (dv === "FALTANTE" && ["PERDIDO", "EXTRAVIADO"].includes(acao)) {
        if (!["DISPONIVEL", "DANIFICADO"].includes(st)) throw erro("failed-precondition", `O aparelho est\xE1 ${st}: n\xE3o pode ser baixado pelo invent\xE1rio.`);
        para = acao;
      } else if (dv === "DANIFICADO" && acao === "DANIFICADO") {
        if (st !== "DISPONIVEL") throw erro("failed-precondition", `O aparelho est\xE1 ${st}.`);
        para = "DANIFICADO";
      } else if (dv === "NAO_ESPERADO" && acao === "TRAZER_PARA_LOJA") {
        if (["VENDIDO", "DEVOLVIDO_FORNECEDOR", "RESERVADO", "EM_TRANSFERENCIA"].includes(st)) throw erro("failed-precondition", `O aparelho est\xE1 ${st} no sistema: resolva pela venda ou transfer\xEAncia correspondente.`);
        para = i.danificado ? "DANIFICADO" : "DISPONIVEL";
        const lj = await col2(c, "lojas").doc(lojaId).get();
        novoLoja = { lojaId, lojaNome: lj.get("nome") };
      } else throw erro("invalid-argument", "Ajuste n\xE3o se aplica a este item.");
      tx.update(apRef, { status: para, ultimaMovEm: agora(), ...novoLoja });
      tx.create(col2(c, "movimentacoes").doc(), { ...base, tipo: "AJUSTE_INVENTARIO", itemTipo: "APARELHO", itemId: i.itemId, codigo: i.codigo, imei: ap.get("imei"), descricao: i.descricao, lojaId, lojaAnteriorId: novoLoja.lojaId ? ap.get("lojaId") : null, qtd: para === "DISPONIVEL" ? 1 : -1, statusAntes: st, statusDepois: para });
      tx.update(iRef, { ajuste: { acao, por: c.nome, em: agora(), justificativa } });
      a.registrar({ ...a0, operacao: `Ajuste de invent\xE1rio: aparelho ${para.toLowerCase()}`, uid: c.uid, nome: c.nome, papel: c.papel, antes: { status: st, loja: ap.get("lojaId") }, depois: { status: para, loja: lojaId } });
      a.fechar();
      return { ok: true };
    }
    if (i.itemTipo === "ACESSORIO" && acao === "AJUSTAR_SALDO" && ["FALTANTE", "EXCEDENTE"].includes(dv)) {
      const sRef = col2(c, "saldos").doc(`${lojaId}_${i.itemId}`), sd = await tx.get(sRef);
      const antes = sd.exists ? Number(sd.get("qtd")) || 0 : 0, reservado = sd.exists ? Number(sd.get("reservado")) || 0 : 0, depois = i.contado;
      if (depois < reservado) throw erro("failed-precondition", `${reservado} unidade(s) est\xE3o reservadas para transfer\xEAncia (dispon\xEDvel ${disponivel(antes, reservado)}).`);
      const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
      tx.set(sRef, { lojaId, acessorioId: i.itemId, codigo: i.codigo, tipo: i.tipoAcessorio, qtd: depois, atualizadoEm: agora() }, { merge: true });
      tx.create(col2(c, "movimentacoes").doc(), { ...base, tipo: "AJUSTE_INVENTARIO", itemTipo: "ACESSORIO", itemId: i.itemId, codigo: i.codigo, descricao: i.descricao, lojaId, qtd: depois - antes, saldoAntes: antes, saldoDepois: depois });
      tx.update(iRef, { ajuste: { acao, por: c.nome, em: agora(), justificativa } });
      a.registrar({ ...a0, operacao: "Ajuste de invent\xE1rio: saldo corrigido", uid: c.uid, nome: c.nome, papel: c.papel, antes: { saldo: antes }, depois: { saldo: depois } });
      a.fechar();
      return { ok: true };
    }
    throw erro("invalid-argument", i.semCadastro ? "Item sem cadastro: registre a entrada pelo estoque (com documento de origem)." : "Ajuste n\xE3o se aplica a este item.");
  });
});

// ../functions/src/transferencias.ts
init_firestore();
init_contexto();
init_comum();
init_auditoria();
init_perms();
init_valida();
var col3 = (c, n) => c.tenantRef.collection(n);
var MAX = 50;
var naLoja = (c, lojaId) => c.escopo === "todas" || c.lojas.includes(lojaId);
var etapa = (c, e, obs) => ({ etapa: e, nome: NOME_ETAPA[e], em: agora(), uid: c.uid, por: c.nome, obs: obs || null });
async function carregar(c, tx, id2) {
  const ref = col3(c, "transferencias").doc(id2), t = await tx.get(ref);
  if (!t.exists) throw erro("not-found", "Transfer\xEAncia n\xE3o encontrada.");
  return { ref, t, d: t.data() };
}
function mudar(d, para) {
  if (!podeIr(d.status, para)) throw erro("failed-precondition", `A transfer\xEAncia est\xE1 "${d.status}" e n\xE3o pode ir para "${para}".`);
}
var solicitarTransferencia = chamada("solicitarTransferencia", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "transferencias.cadastrar");
  const origemId = String(d.origemId || ""), destinoId = String(d.destinoId || ""), obs = texto(d.obs, 300);
  if (!origemId || origemId === destinoId) throw erro("invalid-argument", "Escolha lojas de origem e destino diferentes.");
  if (!naLoja(c, origemId) && !naLoja(c, destinoId)) throw erro("permission-denied", "A origem ou o destino precisa ser uma das suas lojas.");
  const [lo, ld] = await db.getAll(col3(c, "lojas").doc(origemId), col3(c, "lojas").doc(destinoId));
  if (!lo.exists || !ld.exists || lo.get("situacao") !== "ATIVA" || ld.get("situacao") !== "ATIVA") throw erro("invalid-argument", "Loja inv\xE1lida ou inativa.");
  const linhas = [];
  for (const i of (Array.isArray(d.itens) ? d.itens : []).slice(0, MAX)) {
    if (i?.tipo === "MODELO") {
      const q = Math.floor(Number(i.qtd));
      if (!(q >= 1 && q <= MAX) || !texto(i.modelo, 80)) throw erro("invalid-argument", "Modelo e quantidade de aparelhos inv\xE1lidos.");
      linhas.push({ tipo: "MODELO", marca: texto(i.marca, 40), modelo: texto(i.modelo, 80), capacidade: texto(i.capacidade, 20), cor: texto(i.cor, 40), qtd: q });
    } else if (i?.tipo === "APARELHO") {
      const ap = await col3(c, "aparelhos").doc(String(i.id)).get();
      if (!ap.exists || ap.get("lojaId") !== origemId) throw erro("invalid-argument", "Aparelho n\xE3o est\xE1 na loja de origem.");
      linhas.push({ tipo: "APARELHO", id: ap.id, codigo: ap.get("codigo"), imei: ap.get("imei"), descricao: `${ap.get("marca")} ${ap.get("modelo")}`, qtd: 1 });
    } else if (i?.tipo === "ACESSORIO") {
      const q = Math.floor(Number(i.qtd)), ac = await col3(c, "acessorios").doc(String(i.id)).get();
      if (!ac.exists || !(q >= 1)) throw erro("invalid-argument", "Produto ou quantidade inv\xE1lidos.");
      linhas.push({ tipo: "ACESSORIO", id: ac.id, codigo: ac.get("codigo"), descricao: ac.get("descricao") || `${ac.get("tipoProduto") || ""} ${ac.get("modeloCompativel") || ""}`.trim(), qtd: q });
    } else throw erro("invalid-argument", "Item inv\xE1lido.");
  }
  if (!linhas.length) throw erro("invalid-argument", "Informe os itens da transfer\xEAncia.");
  const ref = col3(c, "transferencias").doc();
  return db.runTransaction(async (tx) => {
    const ct = await tx.get(col3(c, "meta").doc("contadores")), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const n = (Number(ct.get("TRF")) || 0) + 1, protocolo = codigo("TRF", n, 6);
    tx.set(col3(c, "meta").doc("contadores"), { TRF: n }, { merge: true });
    tx.create(ref, { protocolo, origemId, origemNome: lo.get("nome"), destinoId, destinoNome: ld.get("nome"), lojas: [origemId, destinoId], linhas, status: "SOLICITADA", obs, solicitadoPor: c.uid, solicitadoPorNome: c.nome, criadoEm: agora(), atualizadoEm: agora(), etapas: [etapa(c, "SOLICITACAO", obs)] });
    notificar(tx, c.tid, "ADMIN", "TRANSFERENCIA", `Transfer\xEAncia ${protocolo} solicitada: ${lo.get("nome")} \u2192 ${ld.get("nome")}. Aguardando aprova\xE7\xE3o.`, ref.id);
    a.registrar({ operacao: "Transfer\xEAncia solicitada", uid: c.uid, nome: c.nome, papel: c.papel, loja: origemId, alvo: protocolo, protocolo, depois: { origem: lo.get("nome"), destino: ld.get("nome"), linhas } });
    a.fechar();
    return { id: ref.id, protocolo };
  });
});
var aprovarTransferencia = chamada("aprovarTransferencia", async (req) => {
  const c = await exigirEmpresa(req), aprovar = req.data?.aprovar === true, motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, "transferencias.aprovar");
  if (!aprovar && motivo.length < 5) throw erro("invalid-argument", "Informe o motivo da recusa.");
  await db.runTransaction(async (tx) => {
    const { ref, d } = await carregar(c, tx, String(req.data?.id || ""));
    mudar(d, aprovar ? "APROVADA" : "RECUSADA");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: aprovar ? "APROVADA" : "RECUSADA", aprovadoPor: c.uid, aprovadoPorNome: c.nome, atualizadoEm: agora(), etapas: FieldValue.arrayUnion(etapa(c, aprovar ? "APROVACAO" : "RECUSA", motivo)) });
    notificar(tx, c.tid, "LOJA", "TRANSFERENCIA", `Transfer\xEAncia ${d.protocolo} ${aprovar ? "aprovada: separe os itens" : "recusada"}.`, ref.id, d.origemId);
    notificar(tx, c.tid, d.solicitadoPor, "TRANSFERENCIA", `Transfer\xEAncia ${d.protocolo} ${aprovar ? "aprovada" : "recusada" + (motivo ? ": " + motivo : "")}.`, ref.id);
    a.registrar({ operacao: aprovar ? "Transfer\xEAncia aprovada" : "Transfer\xEAncia recusada", uid: c.uid, nome: c.nome, papel: c.papel, loja: d.origemId, alvo: d.protocolo, protocolo: d.protocolo, motivo: motivo || null, autorizacao: c.uid });
    a.fechar();
  });
  return { ok: true };
});
var separarTransferencia = chamada("separarTransferencia", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "transferencias.transferir");
  const apIds = [...new Set((Array.isArray(d.aparelhos) ? d.aparelhos : []).map(String))].slice(0, MAX);
  await db.runTransaction(async (tx) => {
    const { ref, d: t } = await carregar(c, tx, String(d.id || ""));
    mudar(t, "SEPARADA");
    if (!naLoja(c, t.origemId)) throw erro("permission-denied", "A separa\xE7\xE3o \xE9 feita pela loja de origem.");
    const aps = apIds.length ? await tx.getAll(...apIds.map((id2) => col3(c, "aparelhos").doc(id2))) : [];
    for (const ap of aps) {
      if (!ap.exists || ap.get("lojaId") !== t.origemId) throw erro("invalid-argument", `Aparelho ${ap.get?.("codigo") || ""} n\xE3o est\xE1 na loja de origem.`);
      if (ap.get("status") !== "DISPONIVEL") throw erro("failed-precondition", `${ap.get("codigo")} est\xE1 ${ap.get("status")}, n\xE3o dispon\xEDvel.`);
    }
    const usados = /* @__PURE__ */ new Set();
    for (const l of t.linhas.filter((x) => x.tipo === "APARELHO")) {
      if (!apIds.includes(l.id)) throw erro("failed-precondition", `Falta separar ${l.codigo}.`);
      usados.add(l.id);
    }
    for (const l of t.linhas.filter((x) => x.tipo === "MODELO")) {
      const ok = aps.filter((ap) => !usados.has(ap.id) && ap.get("modelo").toLowerCase() === l.modelo.toLowerCase() && (!l.marca || ap.get("marca").toLowerCase() === l.marca.toLowerCase()) && (!l.capacidade || (ap.get("capacidade") || "").toLowerCase() === l.capacidade.toLowerCase()) && (!l.cor || (ap.get("cor") || "").toLowerCase() === l.cor.toLowerCase())).slice(0, l.qtd);
      if (ok.length < l.qtd) throw erro("failed-precondition", `Faltam ${l.qtd - ok.length} aparelho(s) ${l.marca} ${l.modelo} ${l.capacidade} ${l.cor}`.trim() + ".");
      ok.forEach((ap) => usados.add(ap.id));
    }
    if (usados.size !== aps.length) throw erro("failed-precondition", "H\xE1 aparelhos separados que n\xE3o fazem parte do pedido.");
    const acs = t.linhas.filter((x) => x.tipo === "ACESSORIO");
    const sds = acs.length ? await tx.getAll(...acs.map((l) => col3(c, "saldos").doc(`${t.origemId}_${l.id}`))) : [];
    acs.forEach((l, i) => {
      const s = sds[i], disp = s.exists ? disponivel(s.get("qtd"), s.get("reservado")) : 0;
      if (disp < l.qtd) throw erro("failed-precondition", `${l.codigo}: a origem tem ${disp} dispon\xEDvel(is), pedido ${l.qtd}.`);
    });
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const separados = aps.map((ap) => ({ id: ap.id, codigo: ap.get("codigo"), imei: ap.get("imei"), descricao: `${ap.get("marca")} ${ap.get("modelo")} ${ap.get("capacidade") || ""} ${ap.get("cor") || ""}`.trim() }));
    for (const ap of aps) {
      tx.update(ap.ref, { status: "RESERVADO", reserva: { tipo: "TRANSFERENCIA", id: ref.id, protocolo: t.protocolo }, ultimaMovEm: agora() });
      tx.create(col3(c, "movimentacoes").doc(), { tipo: "RESERVA_TRANSFERENCIA", itemTipo: "APARELHO", itemId: ap.id, codigo: ap.get("codigo"), imei: ap.get("imei"), descricao: `${ap.get("marca")} ${ap.get("modelo")}`, lojaId: t.origemId, lojaDestinoId: t.destinoId, qtd: 0, statusAntes: "DISPONIVEL", statusDepois: "RESERVADO", protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
    }
    acs.forEach((l, i) => tx.update(sds[i].ref, { reservado: (Number(sds[i].get("reservado")) || 0) + l.qtd, atualizadoEm: agora() }));
    tx.update(ref, { status: "SEPARADA", separados, separadoPor: c.uid, separadoPorNome: c.nome, atualizadoEm: agora(), etapas: FieldValue.arrayUnion(etapa(c, "SEPARACAO", `${separados.length} aparelho(s), ${acs.reduce((s, l) => s + l.qtd, 0)} acess\xF3rio(s)`), { ...etapa(c, "RESERVA"), em: agora() + 1 }) });
    a.registrar({ operacao: "Transfer\xEAncia separada e reservada", uid: c.uid, nome: c.nome, papel: c.papel, loja: t.origemId, alvo: t.protocolo, protocolo: t.protocolo, depois: { aparelhos: separados.map((x) => `${x.codigo} ${x.imei}`), acessorios: acs.map((l) => `${l.codigo} x${l.qtd}`) } });
    a.fechar();
  });
  return { ok: true };
});
var enviarTransferencia = chamada("enviarTransferencia", async (req) => {
  const c = await exigirEmpresa(req), obs = texto(req.data?.obs, 300);
  exigirPermissao(c, "transferencias.transferir");
  await db.runTransaction(async (tx) => {
    const { ref, d: t } = await carregar(c, tx, String(req.data?.id || ""));
    mudar(t, "EM_TRANSITO");
    if (!naLoja(c, t.origemId)) throw erro("permission-denied", "O envio \xE9 feito pela loja de origem.");
    const aps = t.separados.length ? await tx.getAll(...t.separados.map((x) => col3(c, "aparelhos").doc(x.id))) : [];
    const acs = t.linhas.filter((x) => x.tipo === "ACESSORIO");
    const sds = acs.length ? await tx.getAll(...acs.map((l) => col3(c, "saldos").doc(`${t.origemId}_${l.id}`))) : [];
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    for (const ap of aps) {
      if (ap.get("status") !== "RESERVADO" || ap.get("reserva")?.id !== ref.id) throw erro("failed-precondition", `${ap.get("codigo")} n\xE3o est\xE1 reservado para esta transfer\xEAncia.`);
      tx.update(ap.ref, { status: "EM_TRANSFERENCIA", lojaDestinoId: t.destinoId, ultimaMovEm: agora() });
      tx.create(col3(c, "movimentacoes").doc(), { tipo: "TRANSFERENCIA_SAIDA", itemTipo: "APARELHO", itemId: ap.id, codigo: ap.get("codigo"), imei: ap.get("imei"), descricao: `${ap.get("marca")} ${ap.get("modelo")}`, lojaId: t.origemId, lojaDestinoId: t.destinoId, qtd: -1, statusAntes: "RESERVADO", statusDepois: "EM_TRANSFERENCIA", protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
    }
    acs.forEach((l, i) => {
      const s = sds[i], antes = Number(s.get("qtd")) || 0, depois = antes - l.qtd;
      if (depois < 0 || (Number(s.get("reservado")) || 0) < l.qtd) throw erro("failed-precondition", `${l.codigo}: reserva inconsistente.`);
      tx.update(s.ref, { qtd: depois, reservado: (Number(s.get("reservado")) || 0) - l.qtd, atualizadoEm: agora() });
      tx.create(col3(c, "movimentacoes").doc(), { tipo: "TRANSFERENCIA_SAIDA", itemTipo: "ACESSORIO", itemId: l.id, codigo: l.codigo, descricao: l.descricao, lojaId: t.origemId, lojaDestinoId: t.destinoId, qtd: -l.qtd, saldoAntes: antes, saldoDepois: depois, protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
    });
    tx.update(ref, { status: "EM_TRANSITO", enviadoPor: c.uid, enviadoPorNome: c.nome, enviadoEm: agora(), atualizadoEm: agora(), etapas: FieldValue.arrayUnion(etapa(c, "ENVIO", obs)) });
    notificar(tx, c.tid, "LOJA", "TRANSFERENCIA", `Transfer\xEAncia ${t.protocolo} enviada por ${t.origemNome}. Confirme o recebimento ao chegar.`, ref.id, t.destinoId);
    a.registrar({ operacao: "Transfer\xEAncia enviada", uid: c.uid, nome: c.nome, papel: c.papel, loja: t.origemId, alvo: t.protocolo, protocolo: t.protocolo, motivo: obs || null });
    a.fechar();
  });
  return { ok: true };
});
var receberTransferencia = chamada("receberTransferencia", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, obs = texto(d.obs, 300);
  exigirPermissao(c, "transferencias.transferir");
  const recebidosAp = new Set((Array.isArray(d.aparelhos) ? d.aparelhos : []).map(String));
  const recebidosAc = Object.fromEntries((Array.isArray(d.acessorios) ? d.acessorios : []).map((x) => [String(x.id), Math.max(0, Math.floor(Number(x.qtd) || 0))]));
  return db.runTransaction(async (tx) => {
    const { ref, d: t } = await carregar(c, tx, String(d.id || ""));
    mudar(t, "RECEBIDA");
    if (!naLoja(c, t.destinoId)) throw erro("permission-denied", "O recebimento \xE9 confirmado pela loja de destino.");
    const lj = await tx.get(col3(c, "lojas").doc(t.destinoId));
    const aps = t.separados.length ? await tx.getAll(...t.separados.map((x) => col3(c, "aparelhos").doc(x.id))) : [];
    const acs = t.linhas.filter((x) => x.tipo === "ACESSORIO");
    const sds = acs.length ? await tx.getAll(...acs.map((l) => col3(c, "saldos").doc(`${t.destinoId}_${l.id}`))) : [];
    for (const k of recebidosAp) if (!t.separados.some((x) => x.id === k)) throw erro("invalid-argument", "Aparelho recebido n\xE3o faz parte desta transfer\xEAncia.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const divergencias = [];
    for (const ap of aps) {
      if (recebidosAp.has(ap.id)) {
        tx.update(ap.ref, { status: "DISPONIVEL", lojaId: t.destinoId, lojaNome: lj.get("nome"), lojaDestinoId: FieldValue.delete(), reserva: FieldValue.delete(), ultimaMovEm: agora() });
        tx.create(col3(c, "movimentacoes").doc(), { tipo: "TRANSFERENCIA_ENTRADA", itemTipo: "APARELHO", itemId: ap.id, codigo: ap.get("codigo"), imei: ap.get("imei"), descricao: `${ap.get("marca")} ${ap.get("modelo")}`, lojaId: t.destinoId, lojaOrigemId: t.origemId, qtd: 1, statusAntes: "EM_TRANSFERENCIA", statusDepois: "DISPONIVEL", protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
      } else {
        divergencias.push(`${ap.get("codigo")} (IMEI ${ap.get("imei")}) n\xE3o chegou`);
        tx.create(col3(c, "movimentacoes").doc(), { tipo: "TRANSFERENCIA_DIVERGENCIA", itemTipo: "APARELHO", itemId: ap.id, codigo: ap.get("codigo"), imei: ap.get("imei"), descricao: `${ap.get("marca")} ${ap.get("modelo")}`, lojaId: t.destinoId, lojaOrigemId: t.origemId, qtd: 0, statusAntes: "EM_TRANSFERENCIA", statusDepois: "EM_TRANSFERENCIA", motivo: "N\xE3o recebido na confer\xEAncia", protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
      }
    }
    acs.forEach((l, i) => {
      const rec = Math.min(l.qtd, recebidosAc[l.id] ?? 0), s = sds[i], antes = s.exists ? Number(s.get("qtd")) || 0 : 0;
      if (rec > 0) {
        tx.set(s.ref, { lojaId: t.destinoId, acessorioId: l.id, codigo: l.codigo, tipo: s.exists ? s.get("tipo") : null, qtd: antes + rec, atualizadoEm: agora() }, { merge: true });
        tx.create(col3(c, "movimentacoes").doc(), { tipo: "TRANSFERENCIA_ENTRADA", itemTipo: "ACESSORIO", itemId: l.id, codigo: l.codigo, descricao: l.descricao, lojaId: t.destinoId, lojaOrigemId: t.origemId, qtd: rec, saldoAntes: antes, saldoDepois: antes + rec, protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
      }
      if (rec < l.qtd) {
        divergencias.push(`${l.codigo}: enviados ${l.qtd}, recebidos ${rec}`);
        tx.create(col3(c, "movimentacoes").doc(), { tipo: "TRANSFERENCIA_DIVERGENCIA", itemTipo: "ACESSORIO", itemId: l.id, codigo: l.codigo, descricao: l.descricao, lojaId: t.destinoId, lojaOrigemId: t.origemId, qtd: 0, saldoAntes: antes + rec, saldoDepois: antes + rec, motivo: `${l.qtd - rec} unidade(s) n\xE3o recebida(s)`, protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
      }
    });
    tx.update(ref, { status: "RECEBIDA", recebidoPor: c.uid, recebidoPorNome: c.nome, recebidoEm: agora(), divergencias, atualizadoEm: agora(), etapas: FieldValue.arrayUnion(etapa(c, "RECEBIMENTO", obs || (divergencias.length ? `${divergencias.length} diverg\xEAncia(s)` : "Tudo conferido")), { ...etapa(c, "ATUALIZACAO_ESTOQUE"), em: agora() + 1 }) });
    if (divergencias.length) notificar(tx, c.tid, "ADMIN", "DIVERGENCIA_ESTOQUE", `Transfer\xEAncia ${t.protocolo} recebida com diverg\xEAncia: ${divergencias.join("; ")}.`, ref.id);
    a.registrar({ operacao: divergencias.length ? "Transfer\xEAncia recebida com diverg\xEAncia" : "Transfer\xEAncia recebida", uid: c.uid, nome: c.nome, papel: c.papel, loja: t.destinoId, alvo: t.protocolo, protocolo: t.protocolo, motivo: obs || null, depois: { divergencias } });
    a.fechar();
    return { divergencias };
  });
});
var cancelarTransferencia = chamada("cancelarTransferencia", async (req) => {
  const c = await exigirEmpresa(req), motivo = texto(req.data?.motivo, 300);
  if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo.");
  await db.runTransaction(async (tx) => {
    const { ref, d: t } = await carregar(c, tx, String(req.data?.id || ""));
    mudar(t, "CANCELADA");
    if (t.solicitadoPor !== c.uid && !pode(c.papel, "transferencias.aprovar", c.overrides)) throw erro("permission-denied", "S\xF3 quem solicitou ou quem aprova pode cancelar.");
    const aps = t.status === "SEPARADA" && t.separados?.length ? await tx.getAll(...t.separados.map((x) => col3(c, "aparelhos").doc(x.id))) : [];
    const acs = t.status === "SEPARADA" ? t.linhas.filter((x) => x.tipo === "ACESSORIO") : [];
    const sds = acs.length ? await tx.getAll(...acs.map((l) => col3(c, "saldos").doc(`${t.origemId}_${l.id}`))) : [];
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    for (const ap of aps) if (ap.get("reserva")?.id === ref.id) {
      tx.update(ap.ref, { status: "DISPONIVEL", reserva: FieldValue.delete(), ultimaMovEm: agora() });
      tx.create(col3(c, "movimentacoes").doc(), { tipo: "RESERVA_LIBERADA", itemTipo: "APARELHO", itemId: ap.id, codigo: ap.get("codigo"), imei: ap.get("imei"), descricao: `${ap.get("marca")} ${ap.get("modelo")}`, lojaId: t.origemId, qtd: 0, statusAntes: "RESERVADO", statusDepois: "DISPONIVEL", protocolo: t.protocolo, motivo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
    }
    acs.forEach((l, i) => tx.update(sds[i].ref, { reservado: Math.max(0, (Number(sds[i].get("reservado")) || 0) - l.qtd), atualizadoEm: agora() }));
    tx.update(ref, { status: "CANCELADA", canceladoPor: c.uid, atualizadoEm: agora(), etapas: FieldValue.arrayUnion(etapa(c, "CANCELAMENTO", motivo)) });
    a.registrar({ operacao: "Transfer\xEAncia cancelada", uid: c.uid, nome: c.nome, papel: c.papel, loja: t.origemId, alvo: t.protocolo, protocolo: t.protocolo, motivo });
    a.fechar();
  });
  return { ok: true };
});

// ../functions/src/relatorios.ts
init_functions();
init_contexto();
init_comum();
init_perms();
var col4 = (c, n) => c.tenantRef.collection(n);
var TIPOS = ["ATUAL", "IDADE", "VENDIDOS", "NAO_VENDIDOS", "PERDIDOS", "EXTRAVIADOS", "DANIFICADOS", "SEM_ENTRADA", "BAIXO", "ESGOTADO", "DIVERGENCIAS", "SEM_MOVIMENTACAO", "REPOSICAO"];
async function lojasAlvo(c, lojaId) {
  const todas = (await col4(c, "lojas").get()).docs.map((d) => ({ id: d.id, nome: String(d.get("nome")) }));
  const minhas = c.escopo === "todas" ? todas : todas.filter((l) => c.lojas.includes(l.id));
  if (lojaId) {
    if (!minhas.some((l) => l.id === lojaId)) throw erro("permission-denied", "Loja fora do seu acesso.");
    return minhas.filter((l) => l.id === lojaId);
  }
  return minhas;
}
async function aparelhosDe(c, lojas, status) {
  const out = [];
  for (const l of lojas) out.push(...(await col4(c, "aparelhos").where("lojaId", "==", l).where("status", "in", status).limit(5e3).get()).docs);
  return out;
}
var relatorioEstoque = chamada("relatorioEstoque", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "relatorios.ver");
  exigirPermissao(c, "estoque.ver");
  const tipo = String(req.data?.tipo || ""), lojaId = String(req.data?.lojaId || ""), diasSem = Math.max(7, Math.min(365, Number(req.data?.dias) || 60));
  if (!TIPOS.includes(tipo)) throw erro("invalid-argument", "Relat\xF3rio inv\xE1lido.");
  const lojas = await lojasAlvo(c, lojaId), ids = lojas.map((l) => l.id), nome = Object.fromEntries(lojas.map((l) => [l.id, l.nome]));
  const verCusto = pode(c.papel, "custos.ver", c.overrides);
  const ap = (d) => ({ codigo: d.get("codigo"), aparelho: `${d.get("marca")} ${d.get("modelo")} ${d.get("capacidade") || ""} ${d.get("cor") || ""}`.trim(), imei: d.get("imei"), serial: d.get("serial") || "", loja: nome[d.get("lojaId")] || d.get("lojaNome"), situacao: d.get("status"), preco: d.get("preco"), entrada: d.get("entradaEm"), dias: diasDesde(d.get("entradaEm")), ultimaMovimentacao: d.get("ultimaMovEm") });
  const custos = async (idsItens) => {
    if (!verCusto || !idsItens.length) return {};
    const m = {};
    for (let i = 0; i < idsItens.length; i += 300) (await db.getAll(...idsItens.slice(i, i + 300).map((x) => col4(c, "custos").doc(x)))).forEach((s) => {
      if (s.exists) m[s.id] = s.get("custo");
    });
    return m;
  };
  if (["ATUAL", "IDADE", "NAO_VENDIDOS", "VENDIDOS", "PERDIDOS", "EXTRAVIADOS", "DANIFICADOS"].includes(tipo)) {
    const st = { ATUAL: [...STATUS_FISICOS, "ASSISTENCIA", "EM_TRANSFERENCIA"], IDADE: ["DISPONIVEL"], NAO_VENDIDOS: ["DISPONIVEL", "RESERVADO"], VENDIDOS: ["VENDIDO"], PERDIDOS: ["PERDIDO"], EXTRAVIADOS: ["EXTRAVIADO"], DANIFICADOS: ["DANIFICADO"] }[tipo];
    const docs = await aparelhosDe(c, ids, st), cs = await custos(docs.map((d) => d.id));
    const linhas2 = docs.map((d) => ({ ...ap(d), faixa: faixaIdade(diasDesde(d.get("entradaEm"))), ...verCusto ? { custo: cs[d.id] ?? null } : {} })).sort((a, b) => b.dias - a.dias);
    const porFaixa = { RECENTE: 0, INTERMEDIARIO: 0, ANTIGO: 0, PARADO: 0 };
    linhas2.forEach((l) => porFaixa[l.faixa]++);
    let acessorios = [];
    if (tipo === "ATUAL") {
      const sd = [];
      for (const l of ids) sd.push(...(await col4(c, "saldos").where("lojaId", "==", l).get()).docs.filter((x) => (x.get("qtd") || 0) > 0));
      const prods = sd.length ? await db.getAll(...[...new Set(sd.map((x) => String(x.get("acessorioId"))))].map((x) => col4(c, "acessorios").doc(x))) : [];
      const pm = Object.fromEntries(prods.map((p) => [p.id, p])), csa = await custos([...new Set(sd.map((x) => String(x.get("acessorioId"))))]);
      acessorios = sd.map((x) => {
        const p = pm[x.get("acessorioId")];
        return { codigo: x.get("codigo"), produto: p?.get("descricao") || `${p?.get("tipoProduto") || ""} ${p?.get("modeloCompativel") || ""}`.trim(), tipo: x.get("tipo"), loja: nome[x.get("lojaId")], quantidade: x.get("qtd"), reservado: x.get("reservado") || 0, preco: p?.get("preco") ?? null, ...verCusto ? { custo: csa[x.get("acessorioId")] ?? null } : {} };
      });
    }
    const valorVenda = linhas2.reduce((s, l) => s + (l.preco || 0), 0) + acessorios.reduce((s, a) => s + (a.preco || 0) * a.quantidade, 0);
    const valorCusto = verCusto ? linhas2.reduce((s, l) => s + (l.custo || 0), 0) + acessorios.reduce((s, a) => s + (a.custo || 0) * a.quantidade, 0) : null;
    return { tipo, aparelhos: linhas2, acessorios, resumo: { aparelhos: linhas2.length, unidadesAcessorios: acessorios.reduce((s, a) => s + a.quantidade, 0), valorVenda, valorCusto, porFaixa } };
  }
  if (tipo === "BAIXO" || tipo === "ESGOTADO") {
    const prods = (await col4(c, "acessorios").where("ativo", "==", true).get()).docs;
    const linhas2 = [];
    for (const l of ids) {
      const sd = Object.fromEntries((await col4(c, "saldos").where("lojaId", "==", l).get()).docs.map((x) => [x.get("acessorioId"), x]));
      for (const p of prods) {
        const s = sd[p.id], q = s ? Number(s.get("qtd")) || 0 : 0, min = Number(p.get("estoqueMinimo")) || 0;
        if (!s && !min) continue;
        if (tipo === "ESGOTADO" ? q === 0 : q > 0 && q <= min) linhas2.push({ codigo: p.get("codigo"), produto: p.get("descricao") || `${p.get("tipoProduto") || ""} ${p.get("modeloCompativel") || ""}`.trim(), tipo: p.get("tipo"), loja: nome[l], quantidade: q, disponivel: s ? disponivel(q, s.get("reservado")) : 0, minimo: min });
      }
    }
    return { tipo, acessorios: linhas2, resumo: { itens: linhas2.length } };
  }
  if (tipo === "DIVERGENCIAS" || tipo === "SEM_ENTRADA") {
    const linhas2 = [];
    for (const l of ids) {
      const inv = await col4(c, "inventarios").where("lojaId", "==", l).where("status", "==", "FINALIZADO").orderBy("finalizadoEm", "desc").limit(10).get();
      for (const i of inv.docs) for (const it2 of (await i.ref.collection("itens").get()).docs) {
        const x = it2.data(), dv = divergencia(x);
        if (tipo === "SEM_ENTRADA" ? x.semCadastro : dv !== "OK") linhas2.push({ origem: `Invent\xE1rio ${i.get("codigo")}`, data: i.get("finalizadoEm"), loja: nome[l], codigo: x.codigo, item: x.descricao, divergencia: dv, esperado: x.esperado, contado: x.contado, ajustado: x.ajuste ? `${x.ajuste.acao} por ${x.ajuste.por}` : "Pendente" });
      }
      if (tipo === "DIVERGENCIAS") {
        const tr = await col4(c, "transferencias").where("destinoId", "==", l).where("status", "==", "RECEBIDA").orderBy("recebidoEm", "desc").limit(50).get();
        tr.docs.filter((t) => (t.get("divergencias") || []).length).forEach((t) => t.get("divergencias").forEach((dv) => linhas2.push({ origem: `Transfer\xEAncia ${t.get("protocolo")}`, data: t.get("recebidoEm"), loja: nome[l], codigo: "", item: dv, divergencia: "TRANSFERENCIA", esperado: null, contado: null, ajustado: "" })));
      }
    }
    return { tipo, divergencias: linhas2.sort((a, b) => b.data - a.data), resumo: { itens: linhas2.length } };
  }
  if (tipo === "SEM_MOVIMENTACAO") {
    const limite = agora() - diasSem * DIA;
    const docs = (await aparelhosDe(c, ids, ["DISPONIVEL", "DANIFICADO"])).filter((d) => (d.get("ultimaMovEm") || d.get("entradaEm")) < limite);
    const acs = [];
    for (const l of ids) (await col4(c, "saldos").where("lojaId", "==", l).get()).docs.filter((x) => (x.get("qtd") || 0) > 0 && (x.get("atualizadoEm") || 0) < limite).forEach((x) => acs.push({ codigo: x.get("codigo"), tipo: x.get("tipo"), loja: nome[l], quantidade: x.get("qtd"), ultimaMovimentacao: x.get("atualizadoEm") }));
    return { tipo, dias: diasSem, aparelhos: docs.map(ap).sort((a, b) => a.ultimaMovimentacao - b.ultimaMovimentacao), acessorios: acs, resumo: { aparelhos: docs.length, acessorios: acs.length } };
  }
  const periodo2 = Math.max(7, Math.min(180, Number(req.data?.periodo) || 30)), cobertura = Math.max(7, Math.min(120, Number(req.data?.cobertura) || 15)), desde = agora() - periodo2 * DIA;
  const vendas2 = {};
  for (const l of ids) {
    const mv = await col4(c, "movimentacoes").where("lojaId", "==", l).where("tipo", "==", "VENDA").where("em", ">=", desde).get();
    for (const m of mv.docs) {
      const ehAp = m.get("itemTipo") === "APARELHO", chave = `${l}|${ehAp ? m.get("descricao") : m.get("itemId")}`;
      vendas2[chave] ??= { loja: l, item: m.get("descricao"), codigo: ehAp ? "" : m.get("codigo"), tipo: m.get("itemTipo"), vendidos: 0, chave: ehAp ? m.get("descricao") : m.get("itemId") };
      vendas2[chave].vendidos += Math.abs(Number(m.get("qtd")) || 1);
    }
  }
  const linhas = [];
  for (const v of Object.values(vendas2)) {
    let saldo = 0;
    if (v.tipo === "APARELHO") saldo = (await col4(c, "aparelhos").where("lojaId", "==", v.loja).where("status", "==", "DISPONIVEL").get()).docs.filter((d) => `${d.get("marca")} ${d.get("modelo")}` === v.chave).length;
    else {
      const s = await col4(c, "saldos").doc(`${v.loja}_${v.chave}`).get();
      saldo = s.exists ? disponivel(s.get("qtd"), s.get("reservado")) : 0;
    }
    const r = sugestaoReposicao(v.vendidos, periodo2, saldo, cobertura);
    linhas.push({ loja: nome[v.loja], item: v.item, codigo: v.codigo, vendidosNoPeriodo: v.vendidos, mediaPorDia: r.mediaDia, saldoAtual: saldo, necessarioParaCobertura: r.necessario, sugestaoDeCompra: r.sugerido });
  }
  return { tipo, periodo: periodo2, cobertura, reposicao: linhas.sort((a, b) => b.sugestaoDeCompra - a.sugestaoDeCompra), resumo: { itens: linhas.length, semVendas: !linhas.length } };
});
var alertasIdadeEstoque = onSchedule({ schedule: "10 7 * * *", region: REGIAO, timeZone: "America/Sao_Paulo" }, async () => {
  const tenants = await db.collection("tenants").where("situacao", "==", "ATIVA").get();
  for (const t of tenants.docs) {
    const aps = await t.ref.collection("aparelhos").where("status", "==", "DISPONIVEL").get();
    const novos = {};
    let lote = db.batch(), n = 0;
    for (const a of aps.docs) {
      const m = marcoAlerta(diasDesde(a.get("entradaEm")));
      if (m && m > (Number(a.get("alertaIdade")) || 0)) {
        ((novos[a.get("lojaId")] ??= {})[m] ??= []).push(a.get("codigo"));
        lote.update(a.ref, { alertaIdade: m });
        if (++n % 400 === 0) {
          await lote.commit();
          lote = db.batch();
        }
      }
    }
    for (const [lojaId, marcos] of Object.entries(novos)) for (const [m, cods] of Object.entries(marcos)) {
      lote.create(t.ref.collection("notificacoes").doc(), { para: "LOJA", lojaId, tipo: Number(m) >= 90 ? "PRODUTO_PARADO" : "IDADE_ESTOQUE", texto: `${cods.length} aparelho(s) completaram ${m} dias em estoque: ${cods.slice(0, 8).join(", ")}${cods.length > 8 ? "\u2026" : ""}.`, ref: null, lida: false, em: agora() });
      if (++n % 400 === 0) {
        await lote.commit();
        lote = db.batch();
      }
    }
    await lote.commit();
  }
});

// ../functions/src/clientes.ts
init_contexto();
init_comum();
init_auditoria();
init_cifra();
init_vendas();
init_valida();
init_chaves();
init_perms();
var col5 = (c, n) => c.tenantRef.collection(n);
function dadosPessoais(d) {
  const p = {
    cpf: soDigitos(d.cpf),
    telefone: soDigitos(d.telefone),
    email: String(d.email || "").trim().toLowerCase(),
    nascimento: texto(d.nascimento, 10),
    endereco: { logradouro: texto(d.logradouro, 150), numero: texto(d.numero, 20), complemento: texto(d.complemento, 80), bairro: texto(d.bairro, 80), cidade: texto(d.cidade, 80), uf: texto(d.uf, 2).toUpperCase(), cep: soDigitos(d.cep) },
    // contato e dados para contrato (como no DataSys); tudo cifrado junto com os demais dados pessoais
    celular: soDigitos(d.celular),
    telComercial: soDigitos(d.telComercial),
    contato: texto(d.contato, 80),
    rg: texto(d.rg, 20),
    rgExpedicao: texto(d.rgExpedicao, 10),
    rgUf: texto(d.rgUf, 2).toUpperCase(),
    rgOrgao: texto(d.rgOrgao, 20),
    sexo: ["MASCULINO", "FEMININO", "OUTRO", ""].includes(String(d.sexo || "")) ? String(d.sexo || "") : "",
    estadoCivil: ["SOLTEIRO", "CASADO", "DIVORCIADO", "VIUVO", "UNIAO_ESTAVEL", ""].includes(String(d.estadoCivil || "")) ? String(d.estadoCivil || "") : ""
  };
  if (!cpfValido(p.cpf)) throw erro("invalid-argument", "CPF inv\xE1lido.");
  if (p.telefone && p.telefone.length < 10) throw erro("invalid-argument", "Telefone inv\xE1lido (com DDD).");
  if (p.celular && p.celular.length < 10) throw erro("invalid-argument", "Celular inv\xE1lido (com DDD).");
  if (p.rgExpedicao && !/^\d{4}-\d{2}-\d{2}$/.test(p.rgExpedicao)) throw erro("invalid-argument", "Data de expedi\xE7\xE3o do RG inv\xE1lida.");
  if (p.email && !emailValido(p.email)) throw erro("invalid-argument", "E-mail inv\xE1lido.");
  if (p.nascimento && !/^\d{4}-\d{2}-\d{2}$/.test(p.nascimento)) throw erro("invalid-argument", "Data de nascimento inv\xE1lida.");
  if (p.endereco.uf && !UFS.includes(p.endereco.uf)) throw erro("invalid-argument", "UF inv\xE1lida.");
  return p;
}
var salvarCliente = chamada("salvarCliente", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, novo = !d.id;
  exigirPermissao(c, novo ? "clientes.cadastrar" : "clientes.alterar");
  const nome = texto(d.nome, 120);
  if (nome.split(" ").length < 2) throw erro("invalid-argument", "Informe o nome completo do cliente.");
  const p = dadosPessoais(d), k = await chaveDaEmpresa(c.tid), h = hashBusca(k, p.cpf);
  const publico = {
    nome,
    busca: termosBusca(nome),
    cpfHash: h,
    cpfMasc: cpfMascarado(p.cpf),
    telefoneFinal: (p.telefone || p.celular).slice(-4),
    dados: cifrar(k, p),
    preferencias: texto(d.preferencias, 300),
    consentimento: { marketing: d.consentimentoMarketing === true, em: agora(), por: c.uid },
    atualizadoEm: agora()
  };
  const ref = novo ? col5(c, "clientes").doc() : col5(c, "clientes").doc(String(d.id));
  await db.runTransaction(async (tx) => {
    const [ant, ix] = await Promise.all([tx.get(ref), tx.get(col5(c, "indices").doc("cli_" + h))]);
    if (!novo && (!ant.exists || ant.get("anonimizado"))) throw erro("not-found", "Cliente n\xE3o encontrado.");
    if (ix.exists && ix.get("id") !== ref.id) throw erro("already-exists", "J\xE1 existe cliente com este CPF.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (!novo && ant.get("cpfHash") !== h) tx.delete(col5(c, "indices").doc("cli_" + ant.get("cpfHash")));
    tx.set(col5(c, "indices").doc("cli_" + h), { tipo: "CLIENTE", id: ref.id });
    tx.set(ref, novo ? { ...publico, criadoEm: agora(), criadoPor: c.uid, lojaOrigemId: d.lojaId || null, compras: 0, ultimaCompraEm: null, anonimizado: false } : publico, { merge: true });
    a.registrar({ operacao: novo ? "Cliente cadastrado" : "Cadastro de cliente alterado", uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, antes: ant.exists ? { nome: ant.get("nome") } : null, depois: { nome, cpf: publico.cpfMasc } });
    a.fechar();
  });
  return { id: ref.id, cpfMasc: publico.cpfMasc };
});
var buscarClientePorCpf = chamada("buscarClientePorCpf", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "clientes.ver");
  const cpf = soDigitos(req.data?.cpf);
  if (!cpfValido(cpf)) throw erro("invalid-argument", "CPF inv\xE1lido.");
  const ix = await col5(c, "indices").doc("cli_" + hashBusca(await chaveDaEmpresa(c.tid), cpf)).get();
  if (!ix.exists) return { cliente: null };
  const cl = await col5(c, "clientes").doc(String(ix.get("id"))).get();
  return { cliente: cl.exists && !cl.get("anonimizado") ? { id: cl.id, nome: cl.get("nome"), cpfMasc: cl.get("cpfMasc"), compras: cl.get("compras") || 0 } : null };
});
var verCliente = chamada("verCliente", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "clientes.ver");
  const ref = col5(c, "clientes").doc(String(req.data?.id || "")), cl = await ref.get();
  if (!cl.exists || cl.get("anonimizado")) throw erro("not-found", "Cliente n\xE3o encontrado.");
  const finalidade = ["ATENDIMENTO", "VENDA", "GARANTIA", "COBRANCA", "CADASTRO"].includes(req.data?.finalidade) ? req.data.finalidade : "ATENDIMENTO";
  const dados = decifrar(await chaveDaEmpresa(c.tid), cl.get("dados"));
  await col5(c, "acessosClientes").add({ clienteId: cl.id, uid: c.uid, nome: c.nome, papel: c.papel, finalidade, em: agora() });
  return { id: cl.id, nome: cl.get("nome"), ...dados, preferencias: cl.get("preferencias") || "", consentimento: cl.get("consentimento"), compras: cl.get("compras") || 0, ultimaCompraEm: cl.get("ultimaCompraEm"), criadoEm: cl.get("criadoEm") };
});
var anonimizarCliente = chamada("anonimizarCliente", async (req) => {
  const c = await exigirEmpresa(req), motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, "clientes.excluir");
  if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo (ex.: pedido do titular, protocolo n\xBA...).");
  const ref = col5(c, "clientes").doc(String(req.data?.id || ""));
  const vendas2 = await col5(c, "vendas").where("clienteId", "==", ref.id).limit(400).get();
  const k = await chaveDaEmpresa(c.tid);
  await db.runTransaction(async (tx) => {
    const cl = await tx.get(ref);
    if (!cl.exists || cl.get("anonimizado")) throw erro("not-found", "Cliente n\xE3o encontrado.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.delete(col5(c, "indices").doc("cli_" + cl.get("cpfHash")));
    tx.set(ref, { nome: "Cliente anonimizado", busca: "", cpfHash: null, cpfMasc: "", telefoneFinal: "", dados: cifrar(k, {}), preferencias: "", anonimizado: true, anonimizadoEm: agora(), anonimizadoPor: c.uid, motivoAnonimizacao: motivo }, { merge: true });
    vendas2.docs.forEach((v) => tx.update(v.ref, { clienteNome: "Cliente anonimizado", clienteCpfMasc: "" }));
    a.registrar({ operacao: "Cliente anonimizado (LGPD)", uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, motivo, depois: { vendasPreservadas: vendas2.size } });
    a.fechar();
  });
  return { ok: true };
});
var historicoCliente = chamada("historicoCliente", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "clientes.ver");
  const cid = String(req.data?.id || "");
  const s = await col5(c, "vendas").where("clienteId", "==", cid).orderBy("criadoEm", "desc").limit(200).get();
  const vg = pode(c.papel, "garantias.ver", c.overrides);
  const visiveis = s.docs.filter((d) => (c.escopo === "todas" || c.lojas.includes(d.get("lojaId"))) && (c.escopo !== "proprio" || d.get("vendedorUid") === c.uid));
  const apIds = vg ? visiveis.filter((d) => ["PAGA", "DEVOLVIDA_PARCIAL"].includes(d.get("status"))).flatMap((d) => (d.get("itens") || []).filter((i) => i.itemTipo === "APARELHO").map((i) => i.itemId)).slice(0, 100) : [];
  const aps = apIds.length ? await db.getAll(...apIds.map((i) => col5(c, "aparelhos").doc(i))) : [];
  const garantias = aps.filter((a) => a.exists && a.get("status") === "VENDIDO" && a.get("venda")?.clienteId === cid).map((a) => ({ aparelhoId: a.id, codigo: a.get("codigo"), imei: a.get("imei"), descricao: `${a.get("marca")} ${a.get("modelo")}`, protocolo: a.get("venda")?.protocolo, garantiaAte: a.get("garantiaAte") || null, emGarantia: (a.get("garantiaAte") || 0) >= Date.now() }));
  const assistencias = vg ? (await col5(c, "assistencias").where("cliente.id", "==", cid).orderBy("criadoEm", "desc").limit(50).get()).docs.filter((a) => c.escopo === "todas" || c.lojas.includes(a.get("lojaId"))).map((a) => ({ id: a.id, codigo: a.get("codigo"), status: a.get("status"), aparelho: a.get("aparelho")?.descricao, defeito: a.get("defeito"), criadoEm: a.get("criadoEm") })) : [];
  return { garantias, assistencias, itens: s.docs.filter((d) => (c.escopo === "todas" || c.lojas.includes(d.get("lojaId"))) && (c.escopo !== "proprio" || d.get("vendedorUid") === c.uid)).map((d) => ({ id: d.id, protocolo: d.get("protocolo"), status: d.get("status"), tipo: d.get("tipo"), total: d.get("total"), criadoEm: d.get("criadoEm"), lojaNome: d.get("lojaNome"), vendedorNome: d.get("vendedorNome"), itens: (d.get("itens") || []).map((i) => ({ codigo: i.codigo, descricao: i.descricao, imei: i.imei || null, qtd: i.qtd })) })) };
});

// ../functions/src/vendas.ts
init_firestore();
init_functions();
init_contexto();
init_comum();
init_auditoria();

// ../functions/src/pagamentoIntegrado.ts
init_contexto();
init_comum();
init_auditoria();
init_valida();
init_cifra();
init_chaves();
import { randomUUID } from "node:crypto";
var MP = "https://api.mercadopago.com";
var r22 = (v) => Math.round(v * 100) / 100;
var cfgRef = (c) => c.tenantRef.collection("privado").doc("pagamento");
var PROVEDORES = ["NENHUM", "MERCADO_PAGO", "TEF"];
var EMPRESAS_TEF = ["PayGo", "SiTef", "Auttar", "Cappta", "Outra"];
async function tokenMp(c) {
  const s = await cfgRef(c).get();
  if (s.get("provedor") !== "MERCADO_PAGO" || !s.get("mpToken")) throw erro("failed-precondition", "A maquininha integrada (Mercado Pago) n\xE3o est\xE1 configurada. Administrador: Configura\xE7\xF5es \u2192 Maquininha integrada.");
  return decifrar(await chaveDaEmpresa(c.tid), s.get("mpToken"));
}
async function mp(token, metodo, caminho2, corpo, idem) {
  const r = await fetch(MP + caminho2, { method: metodo, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...idem ? { "X-Idempotency-Key": idem } : {} }, ...corpo ? { body: JSON.stringify(corpo) } : {}, signal: AbortSignal.timeout(2e4) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw erro("failed-precondition", `Mercado Pago: ${j.message || j.errors?.[0]?.message || j.error || `HTTP ${r.status}`}`);
  return j;
}
var statusPagamentoIntegrado = chamada("statusPagamentoIntegrado", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "configuracoes.ver");
  const s = await cfgRef(c).get();
  return { provedor: s.get("provedor") || "NENHUM", temToken: !!s.get("mpToken"), terminais: s.get("terminais") || {}, tef: s.get("tef") || { empresa: "PayGo", agenteUrl: "http://127.0.0.1:7171", codigoLoja: "" }, atualizadoEm: s.get("atualizadoEm") || null, atualizadoPor: s.get("atualizadoPor") || null };
});
var salvarPagamentoIntegrado = chamada("salvarPagamentoIntegrado", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "configuracoes.alterar");
  if (c.papel !== "ADMIN") throw erro("permission-denied", "S\xF3 o administrador configura a maquininha integrada.");
  const provedor = PROVEDORES.includes(d.provedor) ? d.provedor : "NENHUM", token = String(d.mpToken || "").trim();
  if (token && !/^APP_USR-|^TEST-/.test(token)) throw erro("invalid-argument", "O Access Token do Mercado Pago come\xE7a com APP_USR- (produ\xE7\xE3o) ou TEST- (testes).");
  const terminais = {};
  for (const [loja, t] of Object.entries(d.terminais || {})) if (t) terminais[String(loja).slice(0, 60)] = texto(t, 80);
  const agente = String(d.tef?.agenteUrl || "").trim();
  if (provedor === "TEF" && !/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(agente)) throw erro("invalid-argument", "O agente TEF roda no pr\xF3prio computador do caixa: use http://127.0.0.1:porta (ex.: http://127.0.0.1:7171).");
  const tef = { empresa: EMPRESAS_TEF.includes(d.tef?.empresa) ? d.tef.empresa : "PayGo", agenteUrl: agente || "http://127.0.0.1:7171", codigoLoja: texto(d.tef?.codigoLoja, 40) };
  const ref = cfgRef(c), ant = await ref.get();
  if (provedor === "MERCADO_PAGO" && !token && !ant.get("mpToken")) throw erro("invalid-argument", "Informe o Access Token da conta Mercado Pago da empresa.");
  const k = token ? await chaveDaEmpresa(c.tid) : null;
  await db.runTransaction(async (tx) => {
    await tx.get(ref);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(ref, { provedor, terminais, tef, ...k ? { mpToken: cifrar(k, token) } : {}, atualizadoEm: agora(), atualizadoPor: c.nome }, { merge: true });
    a.registrar({ operacao: "Maquininha integrada configurada", uid: c.uid, nome: c.nome, papel: c.papel, depois: { provedor, terminais, tef, tokenTrocado: !!token } });
    a.fechar();
  });
  return { ok: true };
});
var listarTerminaisPagamento = chamada("listarTerminaisPagamento", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "configuracoes.alterar");
  const r = await mp(await tokenMp(c), "GET", "/terminals/v1/list?limit=50");
  return { itens: (r.data?.terminals || []).map((t) => ({ id: t.id, modo: t.operating_mode, loja: t.store_id || null, caixa: t.pos_id || null })) };
});
var ativarTerminalPdv = chamada("ativarTerminalPdv", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "configuracoes.alterar");
  const id2 = texto(req.data?.id, 80);
  if (!id2) throw erro("invalid-argument", "Escolha a maquininha.");
  await mp(await tokenMp(c), "PATCH", "/terminals/v1/setup", { terminals: [{ id: id2, operating_mode: "PDV" }] });
  return { ok: true };
});
var integracaoDoCaixa = chamada("integracaoDoCaixa", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "caixa.receber");
  const lojaId = String(req.data?.lojaId || "");
  exigirLoja(c, lojaId);
  const s = await cfgRef(c).get(), provedor = s.get("provedor") || "NENHUM";
  if (provedor === "MERCADO_PAGO") {
    const t = (s.get("terminais") || {})[lojaId];
    return t && s.get("mpToken") ? { provedor, terminal: t } : { provedor: "NENHUM" };
  }
  if (provedor === "TEF") return { provedor, agenteUrl: s.get("tef.agenteUrl"), empresa: s.get("tef.empresa"), codigoLoja: s.get("tef.codigoLoja") || "" };
  return { provedor: "NENHUM" };
});
var TIPO = { CREDITO: "credit_card", DEBITO: "debit_card", PIX: "qr" };
var cobrarNaMaquininha = chamada("cobrarNaMaquininha", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "caixa.receber");
  const forma = String(d.forma || "");
  if (!(forma in TIPO)) throw erro("invalid-argument", "A maquininha integrada recebe cr\xE9dito, d\xE9bito e PIX.");
  const valor = r22(Number(d.valor) || 0), parcelas = forma === "CREDITO" ? Math.max(1, Math.min(18, Math.floor(Number(d.parcelas) || 1))) : 1;
  const vRef = c.tenantRef.collection("vendas").doc(String(d.vendaId || "")), v = await vRef.get();
  if (!v.exists) throw erro("not-found", "Venda n\xE3o encontrada.");
  exigirLoja(c, v.get("lojaId"));
  const restante = r22(Number(v.get("total")) - Number(v.get("valorPago") || 0));
  if (!(valor > 0) || valor > restante + 9e-3) throw erro("invalid-argument", `Valor inv\xE1lido (restante R$ ${restante.toFixed(2)}).`);
  const s = await cfgRef(c).get(), terminal = (s.get("terminais") || {})[v.get("lojaId")];
  if (s.get("provedor") !== "MERCADO_PAGO" || !terminal) throw erro("failed-precondition", "Esta loja n\xE3o tem maquininha integrada.");
  const token = await tokenMp(c), pRef = c.tenantRef.collection("cobrancasPos").doc(), idem = String(d.idem || randomUUID()).slice(0, 64);
  const ordem = await mp(token, "POST", "/v1/orders", {
    type: "point",
    external_reference: `${c.tid}:${v.get("protocolo")}:${pRef.id}`.slice(0, 64),
    expiration_time: "PT16M",
    description: `DATACON ${v.get("protocolo")}`.slice(0, 150),
    transactions: { payments: [{ amount: valor.toFixed(2) }] },
    config: { point: { terminal_id: terminal, print_on_terminal: "no_ticket" }, payment_method: { default_type: TIPO[forma], ...forma === "CREDITO" && parcelas > 1 ? { default_installments: parcelas, installments_cost: "seller" } : {} } }
  }, idem);
  await pRef.set({ provedor: "MERCADO_PAGO", ordemId: ordem.id, terminal, vendaId: vRef.id, protocolo: v.get("protocolo"), lojaId: v.get("lojaId"), forma, valor, parcelas, status: "AGUARDANDO", statusMp: ordem.status || "created", uid: c.uid, nome: c.nome, criadoEm: agora(), usada: false });
  return { id: pRef.id, ordemId: ordem.id };
});
var consultarCobrancaPos = chamada("consultarCobrancaPos", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "caixa.receber");
  const ref = c.tenantRef.collection("cobrancasPos").doc(String(req.data?.id || "")), s = await ref.get();
  if (!s.exists) throw erro("not-found", "Cobran\xE7a n\xE3o encontrada.");
  if (["APROVADA", "RECUSADA", "CANCELADA"].includes(s.get("status"))) return { status: s.get("status"), ...s.get("pagamento") || {}, mensagem: s.get("mensagem") || "" };
  const o = await mp(await tokenMp(c), "GET", `/v1/orders/${s.get("ordemId")}`);
  const pg = o.transactions?.payments?.[0] || {}, st = String(o.status || ""), sp = String(pg.status || "");
  let status = "AGUARDANDO", mensagem2 = st === "at_terminal" ? "Na maquininha: aguardando o cliente." : "Enviando para a maquininha\u2026";
  const pago = st === "processed" || sp === "processed" || sp === "accredited";
  if (pago) status = "APROVADA";
  else if (["canceled", "expired", "failed", "refunded", "action_required"].includes(st) || ["rejected", "failed", "canceled", "canceled_by_api", "refunded"].includes(sp)) {
    status = st === "canceled" || sp.startsWith("canceled") ? "CANCELADA" : "RECUSADA";
    mensagem2 = `${st === "expired" ? "A cobran\xE7a expirou na maquininha." : st === "canceled" ? "Cobran\xE7a cancelada." : "Pagamento n\xE3o aprovado."}${o.status_detail || pg.status_detail ? ` (${pg.status_detail || o.status_detail})` : ""}`;
  }
  const pagamento = pago ? { bandeira: String(pg.payment_method?.id || "").toUpperCase() || null, tipo: pg.payment_method?.type || null, parcelas: Number(pg.payment_method?.installments) || 1, nsu: String(pg.reference_id || pg.id || "").slice(0, 40) || null, valorPago: Number(pg.paid_amount || pg.amount) || null } : null;
  await ref.update({ status, statusMp: st, mensagem: mensagem2, ...pagamento ? { pagamento, aprovadaEm: agora() } : {}, atualizadoEm: agora() });
  return { status, mensagem: mensagem2, ...pagamento || {} };
});
var cancelarCobrancaPos = chamada("cancelarCobrancaPos", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "caixa.receber");
  const ref = c.tenantRef.collection("cobrancasPos").doc(String(req.data?.id || "")), s = await ref.get();
  if (!s.exists) throw erro("not-found", "Cobran\xE7a n\xE3o encontrada.");
  if (s.get("status") !== "AGUARDANDO") return { status: s.get("status") };
  await mp(await tokenMp(c), "POST", `/v1/orders/${s.get("ordemId")}/cancel`, void 0, randomUUID()).catch(() => null);
  await ref.update({ status: "CANCELADA", mensagem: "Cancelada no caixa.", atualizadoEm: agora() });
  return { status: "CANCELADA" };
});
async function usarCobrancaPos(tx, tenantRef, posId, vendaId, forma, valor) {
  const ref = tenantRef.collection("cobrancasPos").doc(posId), s = await tx.get(ref);
  if (!s.exists || s.get("vendaId") !== vendaId) throw erro("failed-precondition", "Cobran\xE7a da maquininha n\xE3o encontrada para esta venda.");
  if (s.get("status") !== "APROVADA") throw erro("failed-precondition", "A maquininha ainda n\xE3o aprovou este pagamento.");
  if (s.get("usada")) throw erro("already-exists", "Este pagamento da maquininha j\xE1 foi lan\xE7ado.");
  if (s.get("forma") !== forma || Math.abs(Number(s.get("valor")) - valor) > 9e-3) throw erro("failed-precondition", "Forma ou valor diferentes do que a maquininha aprovou.");
  return { ref, pagamento: s.get("pagamento") || {}, ordemId: s.get("ordemId") };
}

// ../functions/src/vendas.ts
init_valida();
init_perms();
init_vendas();

// ../functions/src/lib/financeiro.ts
init_vendas();
var FORMAS_CAIXA = ["DINHEIRO", "PIX", "DEBITO", "CREDITO", "FINANCIAMENTO"];
function esperadoCaixa(valorInicial, l) {
  const e = Object.fromEntries(FORMAS_CAIXA.map((f) => [f, 0]));
  e.DINHEIRO = valorInicial;
  const t = { recebido: 0, sangrias: 0, suprimentos: 0, estornos: 0 };
  for (const x of l) {
    const v = Math.abs(x.valor);
    if (x.tipo === "RECEBIMENTO") {
      e[x.forma] = (e[x.forma] || 0) + v;
      t.recebido += v;
    }
    if (x.tipo === "SUPRIMENTO") {
      e.DINHEIRO += v;
      t.suprimentos += v;
    }
    if (x.tipo === "SANGRIA") {
      e.DINHEIRO -= v;
      t.sangrias += v;
    }
    if (x.tipo === "ESTORNO") {
      if (x.forma in e) e[x.forma] -= v;
      t.estornos += v;
    }
  }
  for (const k of Object.keys(e)) e[k] = r2(e[k]);
  return { esperado: e, totais: { recebido: r2(t.recebido), sangrias: r2(t.sangrias), suprimentos: r2(t.suprimentos), estornos: r2(t.estornos) } };
}
function divergenciasCaixa(esperado, contado) {
  return Object.keys(esperado).map((f) => ({ forma: f, esperado: esperado[f], contado: r2(Number(contado[f]) || 0), diferenca: r2((Number(contado[f]) || 0) - esperado[f]) })).filter((d) => Math.abs(d.diferenca) > 9e-3 || d.esperado !== 0);
}
function taxaPara(t, forma, parcelas) {
  if (forma === "DEBITO") return Number(t.debito) || 0;
  if (forma === "CREDITO") return parcelas <= 1 ? Number(t.creditoVista) || 0 : Number(t.creditoParcelado?.[String(parcelas)] ?? t.creditoParcelado?.padrao) || 0;
  if (forma === "FINANCIAMENTO") return Number(t.financiamento) || 0;
  return 0;
}
function recebiveis(forma, valor, parcelas, data, t) {
  if (!["DEBITO", "CREDITO", "FINANCIAMENTO"].includes(forma)) return [];
  const n = forma === "CREDITO" ? Math.max(1, parcelas) : 1, taxa = taxaPara(t, forma, parcelas), dia = 864e5;
  const prazo = forma === "DEBITO" ? Number(t.prazoDebitoDias ?? 1) : forma === "FINANCIAMENTO" ? Number(t.prazoFinanciamentoDias ?? 30) : Number(t.prazoCreditoDias ?? 30);
  const bruto = r2(valor / n), out = [];
  for (let i = 1; i <= n; i++) {
    const b = i === n ? r2(valor - bruto * (n - 1)) : bruto, tx = r2(b * taxa / 100);
    out.push({ parcela: i, de: n, bruto: b, taxa: tx, liquido: r2(b - tx), vencimento: data + (forma === "CREDITO" ? prazo * i : prazo) * dia });
  }
  return out;
}
function lerOfx(texto2) {
  const out = [];
  for (const bloco of texto2.split(/<STMTTRN>/i).slice(1)) {
    const tag = (t) => (bloco.match(new RegExp(`<${t}>([^<\\r\\n]*)`, "i"))?.[1] || "").trim();
    const d = tag("DTPOSTED"), valor = Number(tag("TRNAMT").replace(",", "."));
    if (!/^\d{8}/.test(d) || Number.isNaN(valor)) continue;
    out.push({ data: Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), 12), valor: r2(valor), descricao: tag("MEMO") || tag("NAME"), id: tag("FITID") });
  }
  return out;
}
function lerCsv(texto2) {
  const linhas = texto2.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (linhas.length < 2) return [];
  const sep = (linhas[0].match(/;/g)?.length || 0) >= (linhas[0].match(/,/g)?.length || 0) ? ";" : ",";
  const partir = (l) => {
    const r = [];
    let c = "", q = false;
    for (const ch of l) {
      if (ch === '"') q = !q;
      else if (ch === sep && !q) {
        r.push(c);
        c = "";
      } else c += ch;
    }
    r.push(c);
    return r.map((x) => x.trim());
  };
  const cab = partir(linhas[0]).map((h) => h.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, "_"));
  return linhas.slice(1).map((l) => {
    const v = partir(l);
    return Object.fromEntries(cab.map((h, i) => [h, v[i] ?? ""]));
  });
}
var numeroBr = (s) => {
  const t = String(s || "").replace(/[R$\s]/g, "");
  return r2(Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t));
};
function dataBr(s) {
  const m = String(s || "").match(/^(\d{2})\/(\d{2})\/(\d{4})/) || null, iso = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], 12);
  if (iso) return Date.UTC(+iso[1], +iso[2] - 1, +iso[3], 12);
  return null;
}
function lerAdquirente(texto2) {
  return lerCsv(texto2).map((r) => {
    const bruto = numeroBr(r.valor_bruto || r.valor || r.bruto), liquido = r.valor_liquido || r.liquido ? numeroBr(r.valor_liquido || r.liquido) : bruto;
    return { data: dataBr(r.data || r.data_venda) || 0, nsu: (r.nsu || r.doc || "").replace(/\D/g, ""), autorizacao: (r.autorizacao || r.codigo_autorizacao || r.aut || "").toUpperCase(), bruto, taxa: r.taxa ? numeroBr(r.taxa) : r2(bruto - liquido), liquido, parcelas: Math.max(1, parseInt(r.parcelas || "1", 10) || 1), bandeira: r.bandeira || "" };
  }).filter((x) => x.data && x.bruto > 0);
}
var mesmoValor = (a, b) => Math.abs(a - b) < 0.011;
var DIAS = (n) => n * 864e5;
function conciliar(pagamentos, adquirente, extrato) {
  const resultados = [];
  const usadosA = /* @__PURE__ */ new Set(), usadosE = /* @__PURE__ */ new Set();
  const duplicados = [];
  const vistos2 = /* @__PURE__ */ new Map();
  for (const p of pagamentos) for (const k of [p.nsu && `NSU ${p.nsu}`, p.txid && `PIX ${p.txid}`].filter(Boolean)) {
    if (vistos2.has(k)) duplicados.push(`${k} usado em ${vistos2.get(k)} e ${p.chave}`);
    else vistos2.set(k, p.chave);
  }
  for (const p of pagamentos) {
    if (["DEBITO", "CREDITO"].includes(p.forma)) {
      const i = adquirente.findIndex((a2, n) => !usadosA.has(n) && (p.nsu && a2.nsu === p.nsu.replace(/\D/g, "") || p.autorizacao && a2.autorizacao === p.autorizacao.toUpperCase()));
      if (i < 0) {
        resultados.push({ chave: p.chave, situacao: "PENDENTE", detalhe: "N\xE3o encontrado no arquivo da adquirente" });
        continue;
      }
      usadosA.add(i);
      const a = adquirente[i];
      resultados.push(mesmoValor(a.bruto, p.valor) ? { chave: p.chave, situacao: "CONCILIADO", origem: "ADQUIRENTE", taxa: a.taxa, liquido: a.liquido } : { chave: p.chave, situacao: "DIVERGENTE", origem: "ADQUIRENTE", detalhe: `Valor na adquirente ${a.bruto.toFixed(2)}, na venda ${p.valor.toFixed(2)}` });
    } else if (p.forma === "PIX") {
      let i = p.txid ? extrato.findIndex((e, n) => !usadosE.has(n) && e.valor > 0 && (e.descricao.toUpperCase().includes(p.txid.toUpperCase()) || e.id.toUpperCase() === p.txid.toUpperCase())) : -1;
      if (i >= 0) {
        usadosE.add(i);
        resultados.push(mesmoValor(extrato[i].valor, p.valor) ? { chave: p.chave, situacao: "CONCILIADO", origem: "BANCO" } : { chave: p.chave, situacao: "DIVERGENTE", origem: "BANCO", detalhe: `Valor no banco ${extrato[i].valor.toFixed(2)}` });
        continue;
      }
      i = extrato.findIndex((e, n) => !usadosE.has(n) && mesmoValor(e.valor, p.valor) && Math.abs(e.data - p.em) <= DIAS(1));
      if (i >= 0) {
        usadosE.add(i);
        resultados.push({ chave: p.chave, situacao: "SUGESTAO", origem: "BANCO", detalhe: `Cr\xE9dito de ${extrato[i].valor.toFixed(2)} em ${new Date(extrato[i].data).toISOString().slice(0, 10)}: confirme` });
        continue;
      }
      resultados.push({ chave: p.chave, situacao: "PENDENTE", detalhe: "PIX n\xE3o encontrado no extrato" });
    }
  }
  const semVenda = adquirente.filter((_, n) => !usadosA.has(n)).map((a) => `Adquirente: NSU ${a.nsu} de ${a.bruto.toFixed(2)} sem venda correspondente`);
  return { resultados, duplicados, semVenda };
}
function fluxo(movs) {
  const dias = {};
  for (const m of movs) {
    const k = new Date(m.data - 3 * 36e5).toISOString().slice(0, 10), d = dias[k] ??= { entradas: 0, saidas: 0, previstoEntradas: 0, previstoSaidas: 0 };
    if (m.realizado) {
      if (m.valor >= 0) d.entradas += m.valor;
      else d.saidas += -m.valor;
    } else {
      if (m.valor >= 0) d.previstoEntradas += m.valor;
      else d.previstoSaidas += -m.valor;
    }
  }
  let saldo = 0;
  return Object.keys(dias).sort().map((k) => {
    const d = dias[k];
    saldo += d.entradas - d.saidas + d.previstoEntradas - d.previstoSaidas;
    return { dia: k, entradas: r2(d.entradas), saidas: r2(d.saidas), previstoEntradas: r2(d.previstoEntradas), previstoSaidas: r2(d.previstoSaidas), saldoAcumulado: r2(saldo) };
  });
}

// ../functions/src/caixa.ts
init_firestore();
init_contexto();
init_comum();
init_auditoria();
init_valida();
init_vendas();
init_perms();
init_email();
var col6 = (c, n) => c.tenantRef.collection(n);
async function caixaDoOperador(c, caixaId, tx) {
  const ref = col6(c, "caixas").doc(caixaId || "-"), s = tx ? await tx.get(ref) : await ref.get();
  if (!caixaId || !s.exists) throw erro("failed-precondition", "Abra o caixa antes de receber.");
  if (s.get("status") !== "ABERTO") throw erro("failed-precondition", "Este caixa j\xE1 foi fechado.");
  if (s.get("operadorUid") !== c.uid) throw erro("permission-denied", "Este caixa \xE9 de outro operador.");
  return s;
}
var abrirCaixa = chamada("abrirCaixa", async (req) => {
  const c = await exigirEmpresa(req), lojaId = String(req.data?.lojaId || ""), valorInicial = r2(Number(req.data?.valorInicial) || 0);
  exigirPermissao(c, "caixa.cadastrar");
  exigirLoja(c, lojaId);
  if (valorInicial < 0) throw erro("invalid-argument", "Valor inicial inv\xE1lido.");
  const loja = await col6(c, "lojas").doc(lojaId).get();
  if (!loja.exists || loja.get("situacao") !== "ATIVA") throw erro("invalid-argument", "Loja inv\xE1lida.");
  const ab = await col6(c, "caixas").where("operadorUid", "==", c.uid).where("status", "==", "ABERTO").limit(1).get();
  if (!ab.empty) throw erro("failed-precondition", `Voc\xEA j\xE1 tem o caixa ${ab.docs[0].get("codigo")} aberto. Feche-o antes.`);
  const ref = col6(c, "caixas").doc();
  const r = await db.runTransaction(async (tx) => {
    const ct = await tx.get(col6(c, "meta").doc("contadores")), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const n = (Number(ct.get("CX")) || 0) + 1, cod = codigo("CX", n, 6);
    tx.set(col6(c, "meta").doc("contadores"), { CX: n }, { merge: true });
    tx.create(ref, { codigo: cod, lojaId, lojaNome: loja.get("nome"), operadorUid: c.uid, operadorNome: c.nome, valorInicial, status: "ABERTO", abertoEm: agora(), obs: texto(req.data?.obs, 200) });
    a.registrar({ operacao: "Caixa aberto", uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: cod, depois: { valorInicial } });
    a.fechar();
    return { id: ref.id, codigo: cod };
  });
  const estornos = await descontarEstornosSolution(c, ref.id, lojaId).catch(() => ({ qtd: 0, total: 0 }));
  return { ...r, estornos };
});
async function descontarEstornosSolution(c, caixaId, lojaId) {
  const vs = await col6(c, "vendas").where("lojaId", "==", lojaId).where("estornoPendente", "==", true).limit(100).get();
  let qtd = 0, total2 = 0;
  for (const d of vs.docs) {
    const v0 = d.data();
    const temSolution = (v0.devolucoes || []).some((x) => x.solution && x.estorno?.status === "PENDENTE_CAIXA") || v0.estornoCancelamento?.solution && v0.estornoCancelamento.status === "PENDENTE_CAIXA";
    if (!temSolution) continue;
    await db.runTransaction(async (tx) => {
      const s = await tx.get(d.ref), v = s.data(), cx = await tx.get(col6(c, "caixas").doc(caixaId));
      if (cx.get("status") !== "ABERTO") return;
      let valor = 0;
      const upd = { atualizadoEm: agora() };
      const devs = (v.devolucoes || []).map((x) => {
        if (x.solution && x.estorno?.status === "PENDENTE_CAIXA") {
          valor += x.estorno.valor;
          return { ...x, estorno: { ...x.estorno, status: "PAGO", forma: "DINHEIRO", pagoPor: "Autom\xE1tico (abertura do caixa)", pagoEm: agora(), caixaId } };
        }
        return x;
      });
      if ((v.devolucoes || []).length) upd.devolucoes = devs;
      let canc = v.estornoCancelamento;
      if (canc?.solution && canc.status === "PENDENTE_CAIXA") {
        valor += canc.valor;
        canc = { ...canc, status: "PAGO", forma: "DINHEIRO", pagoPor: "Autom\xE1tico (abertura do caixa)", pagoEm: agora(), caixaId };
        upd.estornoCancelamento = canc;
      }
      valor = r2(valor);
      if (!valor) return;
      upd.estornoPendente = devs.some((x) => x.estorno?.status === "PENDENTE_CAIXA") || canc?.status === "PENDENTE_CAIXA";
      upd.historico = FieldValue.arrayUnion({ evento: `Estorno pago: R$ ${valor.toFixed(2)} (DINHEIRO)`, em: agora(), uid: "sistema", por: "DATACON (autom\xE1tico)", obs: `Descontado na abertura do caixa ${cx.get("codigo")}` });
      const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
      tx.update(d.ref, upd);
      tx.create(col6(c, "lancamentosCaixa").doc(), { caixaId, lojaId, tipo: "ESTORNO", forma: "DINHEIRO", valor: -valor, vendaId: d.id, protocolo: v.protocolo, comprovante: "SOLUTION", automatico: true, uid: c.uid, nome: c.nome, em: agora() });
      notificar(tx, c.tid, c.uid, "ESTORNO", `Estorno de R$ ${valor.toFixed(2)} da ordem ${v.protocolo} (cancelada pelo SOLUTION) descontado do caixa ${cx.get("codigo")}: entregue o valor em dinheiro ao cliente.`, d.id);
      a.registrar({ operacao: "Estorno do SOLUTION descontado na abertura do caixa", uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: v.protocolo, protocolo: v.protocolo, depois: { valor, forma: "DINHEIRO", caixa: cx.get("codigo") } });
      a.fechar();
      qtd++;
      total2 += valor;
    });
  }
  return { qtd, total: r2(total2) };
}
var caixaAtual = chamada("caixaAtual", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "caixa.ver");
  const ab = await col6(c, "caixas").where("operadorUid", "==", c.uid).where("status", "==", "ABERTO").limit(1).get();
  if (ab.empty) return { caixa: null };
  const cx = ab.docs[0], l = (await col6(c, "lancamentosCaixa").where("caixaId", "==", cx.id).get()).docs.map((d) => d.data());
  return { caixa: { id: cx.id, ...cx.data(), ...esperadoCaixa(cx.get("valorInicial"), l) } };
});
var movimentoCaixa = chamada("movimentoCaixa", async (req) => {
  const c = await exigirEmpresa(req), tipo = req.data?.tipo === "SUPRIMENTO" ? "SUPRIMENTO" : "SANGRIA", valor = r2(Number(req.data?.valor) || 0), motivo = texto(req.data?.motivo, 200);
  exigirPermissao(c, "caixa.cadastrar");
  if (!(valor > 0)) throw erro("invalid-argument", "Valor inv\xE1lido.");
  if (motivo.length < 3) throw erro("invalid-argument", "Informe o motivo.");
  const lanc = (await col6(c, "lancamentosCaixa").where("caixaId", "==", String(req.data?.caixaId || "")).get()).docs.map((d) => d.data());
  return db.runTransaction(async (tx) => {
    const cx = await caixaDoOperador(c, String(req.data?.caixaId || ""), tx);
    const din = esperadoCaixa(cx.get("valorInicial"), lanc).esperado.DINHEIRO;
    if (tipo === "SANGRIA" && valor > din + 9e-3) throw erro("failed-precondition", `O caixa tem ${din.toFixed(2)} em dinheiro.`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.create(col6(c, "lancamentosCaixa").doc(), { caixaId: cx.id, lojaId: cx.get("lojaId"), tipo, forma: "DINHEIRO", valor: tipo === "SANGRIA" ? -valor : valor, motivo, responsavel: texto(req.data?.responsavel, 80) || null, uid: c.uid, nome: c.nome, em: agora() });
    a.registrar({ operacao: tipo === "SANGRIA" ? "Sangria de caixa" : "Suprimento de caixa", uid: c.uid, nome: c.nome, papel: c.papel, loja: cx.get("lojaId"), alvo: cx.get("codigo"), motivo, depois: { valor } });
    a.fechar();
    return { ok: true };
  });
});
var pagarEstorno = chamada("pagarEstorno", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "caixa.receber");
  const forma = String(d.forma || ""), comprovante = texto(d.comprovante, 60);
  if (!["DINHEIRO", "PIX", "ESTORNO_CARTAO", "FINANCIAMENTO"].includes(forma)) throw erro("invalid-argument", "Forma de estorno inv\xE1lida.");
  if (forma !== "DINHEIRO" && !comprovante) throw erro("invalid-argument", "Informe o comprovante (ID do PIX, protocolo do estorno no cart\xE3o ou do cancelamento no financiamento).");
  const ref = col6(c, "vendas").doc(String(d.vendaId || ""));
  const lanc = (await col6(c, "lancamentosCaixa").where("caixaId", "==", String(d.caixaId || "")).get()).docs.map((x) => x.data());
  return db.runTransaction(async (tx) => {
    const cx = await caixaDoOperador(c, String(d.caixaId || ""), tx), s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Venda n\xE3o encontrada.");
    const v = s.data();
    exigirLoja(c, v.lojaId);
    if (cx.get("lojaId") !== v.lojaId) throw erro("failed-precondition", "O estorno \xE9 pago no caixa da loja da venda.");
    let valor = 0;
    const upd = { atualizadoEm: agora() };
    if (d.origem === "CANCELAMENTO") {
      if (v.estornoCancelamento?.status !== "PENDENTE_CAIXA") throw erro("failed-precondition", "N\xE3o h\xE1 estorno de cancelamento pendente.");
      if (v.estornoCancelamento.solution && forma !== "DINHEIRO") throw erro("failed-precondition", "Cancelamento feito pelo SOLUTION: o estorno \xE9 em dinheiro.");
      valor = v.estornoCancelamento.valor;
      upd.estornoCancelamento = { ...v.estornoCancelamento, status: "PAGO", forma, comprovante: comprovante || null, pagoPor: c.nome, pagoUid: c.uid, pagoEm: agora(), caixaId: cx.id };
    } else {
      const i = (v.devolucoes || []).findIndex((x) => x.id === String(d.devolucaoId) && x.estorno?.status === "PENDENTE_CAIXA");
      if (i < 0) throw erro("failed-precondition", "N\xE3o h\xE1 estorno pendente para esta devolu\xE7\xE3o.");
      if (v.devolucoes[i].solution && forma !== "DINHEIRO") throw erro("failed-precondition", "Cancelamento feito pelo SOLUTION: o estorno \xE9 em dinheiro.");
      valor = v.devolucoes[i].estorno.valor;
      upd.devolucoes = v.devolucoes.map((x, k) => k === i ? { ...x, estorno: { ...x.estorno, status: "PAGO", forma, comprovante: comprovante || null, pagoPor: c.nome, pagoUid: c.uid, pagoEm: agora(), caixaId: cx.id } } : x);
    }
    if (forma === "DINHEIRO") {
      const din = esperadoCaixa(cx.get("valorInicial"), lanc).esperado.DINHEIRO;
      if (valor > din + 9e-3) throw erro("failed-precondition", `O caixa tem ${din.toFixed(2)} em dinheiro.`);
    }
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const devs = upd.devolucoes || v.devolucoes || [], canc = upd.estornoCancelamento || v.estornoCancelamento;
    upd.estornoPendente = devs.some((x) => x.estorno?.status === "PENDENTE_CAIXA") || canc?.status === "PENDENTE_CAIXA";
    upd.historico = FieldValue.arrayUnion({ evento: `Estorno pago: R$ ${valor.toFixed(2)} (${forma})`, em: agora(), uid: c.uid, por: c.nome, obs: comprovante || null });
    tx.update(ref, upd);
    tx.create(col6(c, "lancamentosCaixa").doc(), { caixaId: cx.id, lojaId: v.lojaId, tipo: "ESTORNO", forma, valor: -valor, vendaId: ref.id, protocolo: v.protocolo, comprovante: comprovante || null, uid: c.uid, nome: c.nome, em: agora() });
    a.registrar({ operacao: "Estorno pago no caixa", uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, depois: { valor, forma, comprovante, caixa: cx.get("codigo") } });
    a.fechar();
    return { valor };
  });
});
var fecharCaixa = chamada("fecharCaixa", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, caixaId = String(d.caixaId || ""), obs = texto(d.obs, 300);
  exigirPermissao(c, "caixa.cadastrar");
  const contado = Object.fromEntries(Object.entries(d.contado || {}).map(([k, v]) => [k, r2(Number(v) || 0)]));
  const lanc = (await col6(c, "lancamentosCaixa").where("caixaId", "==", caixaId).get()).docs.map((x) => x.data());
  return db.runTransaction(async (tx) => {
    const ref = col6(c, "caixas").doc(caixaId), cx = await tx.get(ref);
    if (!cx.exists || cx.get("status") !== "ABERTO") throw erro("failed-precondition", "Caixa n\xE3o est\xE1 aberto.");
    if (cx.get("operadorUid") !== c.uid && !pode(c.papel, "caixa.aprovar", c.overrides)) throw erro("permission-denied", "S\xF3 o operador ou o administrador fecha este caixa.");
    exigirLoja(c, cx.get("lojaId"));
    const { esperado, totais: totais2 } = esperadoCaixa(cx.get("valorInicial"), lanc), div = divergenciasCaixa(esperado, contado);
    const comDiferenca = div.filter((x) => Math.abs(x.diferenca) > 9e-3);
    if (comDiferenca.length && obs.length < 5) throw erro("invalid-argument", "H\xE1 diferen\xE7a entre o esperado e o contado: explique na observa\xE7\xE3o.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: "FECHADO", fechadoEm: agora(), fechadoPor: c.nome, fechadoUid: c.uid, fechamento: { esperado, contado, divergencias: div, totais: totais2, obs, quantidadeLancamentos: lanc.length } });
    if (comDiferenca.length) notificar(tx, c.tid, "ADMIN", "DIVERGENCIA_CAIXA", `Caixa ${cx.get("codigo")} (${cx.get("lojaNome")}, ${cx.get("operadorNome")}) fechado com diferen\xE7a: ${comDiferenca.map((x) => `${x.forma} ${x.diferenca > 0 ? "+" : ""}${x.diferenca.toFixed(2)}`).join(", ")}.`, ref.id, cx.get("lojaId"));
    a.registrar({ operacao: comDiferenca.length ? "Caixa fechado com diverg\xEAncia" : "Caixa fechado", uid: c.uid, nome: c.nome, papel: c.papel, loja: cx.get("lojaId"), alvo: cx.get("codigo"), motivo: obs || null, depois: { esperado, contado, totais: totais2 } });
    a.fechar();
    return { esperado, contado, divergencias: div, totais: totais2 };
  });
});
var relatorioCaixa = chamada("relatorioCaixa", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "caixa.relatorios");
  const de = Number(req.data?.de) || agora() - 30 * 864e5, ate = Number(req.data?.ate) || agora(), lojaId = String(req.data?.lojaId || "");
  if (lojaId) exigirLoja(c, lojaId);
  let q = col6(c, "caixas").where("abertoEm", ">=", de).where("abertoEm", "<=", ate);
  const s = await q.orderBy("abertoEm", "desc").limit(1e3).get();
  const caixas = s.docs.map((x) => ({ id: x.id, ...x.data() })).filter((x) => (!lojaId || x.lojaId === lojaId) && (c.escopo === "todas" || c.lojas.includes(x.lojaId)));
  const porOperador = {};
  for (const x of caixas) {
    const k = `${x.lojaNome} \xB7 ${x.operadorNome}`, o = porOperador[k] ??= { loja: x.lojaNome, operador: x.operadorNome, caixas: 0, recebido: 0, sangrias: 0, estornos: 0, diferenca: 0 };
    o.caixas++;
    o.recebido += x.fechamento?.totais?.recebido || 0;
    o.sangrias += x.fechamento?.totais?.sangrias || 0;
    o.estornos += x.fechamento?.totais?.estornos || 0;
    o.diferenca += (x.fechamento?.divergencias || []).reduce((t, dd) => t + dd.diferenca, 0);
  }
  return { caixas, porOperador: Object.values(porOperador).map((o) => ({ ...o, recebido: r2(o.recebido), sangrias: r2(o.sangrias), estornos: r2(o.estornos), diferenca: r2(o.diferenca) })) };
});
var soDig = (v) => String(v ?? "").replace(/\D/g, "");
async function caixaDaEmpresa(c, caixaId) {
  const s = await col6(c, "caixas").doc(caixaId || "-").get();
  if (!caixaId || !s.exists) throw erro("not-found", "Caixa n\xE3o encontrado.");
  exigirLoja(c, s.get("lojaId"));
  if (s.get("operadorUid") !== c.uid && !pode(c.papel, "caixa.aprovar", c.overrides)) throw erro("permission-denied", "S\xF3 o operador ou o administrador envia este fechamento.");
  return s;
}
var destinatariosFechamento = chamada("destinatariosFechamento", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "caixa.ver");
  await caixaDaEmpresa(c, String(req.data?.caixaId || ""));
  const ms2 = await c.tenantRef.collection("membros").where("papel", "==", "ADMIN").get();
  return { itens: ms2.docs.filter((m) => !m.get("removido") && m.get("status") !== "BLOQUEADO").map((m) => ({ uid: m.id, nome: String(m.get("nome") || ""), temEmail: !!m.get("email"), email: String(m.get("email") || "").replace(/^(.{2}).*(@.*)$/, "$1\u2022\u2022\u2022$2"), telefone: soDig(m.get("telefone")) })), emailLigado: emailLigado() };
});
var enviarFechamentoCaixa = chamada("enviarFechamentoCaixa", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "caixa.ver");
  const cx = await caixaDaEmpresa(c, String(d.caixaId || ""));
  const pdf = String(d.pdf || "").replace(/^data:[^,]*,/, "");
  if (!/^[A-Za-z0-9+/=]+$/.test(pdf) || pdf.length > 7e6 || !Buffer.from(pdf.slice(0, 8), "base64").toString("latin1").startsWith("%PDF")) throw erro("invalid-argument", "PDF do fechamento inv\xE1lido.");
  if (!emailLigado()) throw erro("failed-precondition", "O envio autom\xE1tico de e-mail n\xE3o est\xE1 configurado (Brevo).");
  const uids = Array.isArray(d.uids) ? d.uids.map(String).slice(0, 20) : [];
  const ms2 = (await c.tenantRef.collection("membros").where("papel", "==", "ADMIN").get()).docs.filter((m) => m.get("email") && (!uids.length || uids.includes(m.id)));
  if (!ms2.length) throw erro("failed-precondition", "Nenhum administrador com e-mail cadastrado.");
  const t = await c.tenantRef.get(), nomeArq = `fechamento-${cx.get("codigo")}.pdf`, resumo2 = texto(d.resumo, 1500);
  const enviados = [], falhas = [];
  for (const m of ms2) {
    const r = await enviarEmail(
      String(m.get("email")),
      `Fechamento do caixa ${cx.get("codigo")} \xB7 ${cx.get("lojaNome") || ""}`,
      `Ol\xE1, ${String(m.get("nome") || "").split(" ")[0]}!

Segue em anexo o relat\xF3rio de fechamento do caixa ${cx.get("codigo")} da ${t.get("nome") || "empresa"} (${cx.get("lojaNome") || ""}), operado por ${cx.get("operadorNome") || ""}.

${resumo2}

Enviado por ${c.nome} pelo DATACON CAIXA.`,
      "fechamento-caixa",
      [{ nome: nomeArq, base64: pdf }]
    );
    (r.ok ? enviados : falhas).push(String(m.get("nome") || ""));
  }
  await col6(c, "caixas").doc(cx.id).update({ fechamentoEnviado: FieldValue.arrayUnion({ em: agora(), por: c.nome, para: enviados }) }).catch(() => null);
  return { enviados, falhas };
});

// ../functions/src/vendas.ts
var MAX_ITENS = 60;
var MOTIVOS_PERDA = { PRECO: "Pre\xE7o", SEM_ESTOQUE: "Sem o produto desejado", CREDITO_NEGADO: "Cr\xE9dito ou financiamento negado", DESISTENCIA: "Cliente desistiu", CONCORRENCIA: "Comprou na concorr\xEAncia", PAGAMENTO_NAO_CONFIRMADO: "Pagamento n\xE3o confirmado", OUTRO: "Outro" };
var evento = (quem2, ev2, obs) => ({ evento: ev2, em: agora(), uid: quem2.uid, por: quem2.nome, obs: obs || null });
async function lerItens(tx, T15, v) {
  const aps = v.itens.filter((i) => i.itemTipo === "APARELHO"), acs = v.itens.filter((i) => i.itemTipo === "ACESSORIO" && !i.semEstoque);
  const sAp = aps.length ? await tx.getAll(...aps.map((i) => T15.collection("aparelhos").doc(i.itemId))) : [];
  const sSd = acs.length ? await tx.getAll(...acs.map((i) => T15.collection("saldos").doc(`${v.lojaId}_${i.itemId}`))) : [];
  const lotes = await Promise.all(acs.map((i) => i.usaLote ? tx.get(T15.collection("lotes").where("acessorioId", "==", i.itemId).where("lojaId", "==", v.lojaId).where("qtd", ">", 0)).then((q) => q.docs) : Promise.resolve([])));
  return { aps, acs, sAp, sSd, lotes };
}
function conferirDisponiveis(v, id2, L) {
  L.sAp.forEach((s) => {
    if (!s.exists || s.get("lojaId") !== v.lojaId) throw erro("failed-precondition", `${s.get?.("codigo") || "Aparelho"} n\xE3o est\xE1 nesta loja.`);
    const meu = s.get("status") === "RESERVADO" && s.get("reserva")?.id === id2;
    if (s.get("status") !== "DISPONIVEL" && !meu) throw erro("failed-precondition", `${s.get("codigo")} n\xE3o est\xE1 dispon\xEDvel (${s.get("status")}).`);
  });
  L.acs.forEach((i, n) => {
    const s = L.sSd[n], q = s.exists ? Number(s.get("qtd")) || 0 : 0, r = s.exists ? Number(s.get("reservado")) || 0 : 0;
    if (disponivel(q, r) < i.qtd) throw erro("failed-precondition", `${i.codigo}: dispon\xEDvel ${disponivel(q, r)}, pedido ${i.qtd}.`);
  });
}
function reservar(tx, T15, v, id2, L, quem2) {
  L.sAp.forEach((s) => {
    if (s.get("status") === "RESERVADO") return;
    tx.update(s.ref, { status: "RESERVADO", reserva: { tipo: "VENDA", id: id2, protocolo: v.protocolo }, ultimaMovEm: agora() });
    tx.create(T15.collection("movimentacoes").doc(), { tipo: "RESERVA_VENDA", itemTipo: "APARELHO", itemId: s.id, codigo: s.get("codigo"), imei: s.get("imei"), descricao: `${s.get("marca")} ${s.get("modelo")}`, lojaId: v.lojaId, qtd: 0, statusAntes: "DISPONIVEL", statusDepois: "RESERVADO", protocolo: v.protocolo, uid: quem2.uid, nome: quem2.nome, papel: quem2.papel || "", em: agora() });
  });
  L.acs.forEach((i, n) => {
    const s = L.sSd[n];
    tx.update(s.ref, { reservado: (Number(s.get("reservado")) || 0) + i.qtd, atualizadoEm: agora() });
  });
}
function liberar(tx, T15, v, id2, L, quem2, motivo) {
  if (!v.reservado) return;
  L.sAp.forEach((s) => {
    if (s.get("status") !== "RESERVADO" || s.get("reserva")?.id !== id2) return;
    tx.update(s.ref, { status: "DISPONIVEL", reserva: FieldValue.delete(), ultimaMovEm: agora() });
    tx.create(T15.collection("movimentacoes").doc(), { tipo: "RESERVA_LIBERADA", itemTipo: "APARELHO", itemId: s.id, codigo: s.get("codigo"), imei: s.get("imei"), descricao: `${s.get("marca")} ${s.get("modelo")}`, lojaId: v.lojaId, qtd: 0, statusAntes: "RESERVADO", statusDepois: "DISPONIVEL", protocolo: v.protocolo, motivo, uid: quem2.uid, nome: quem2.nome, papel: quem2.papel || "", em: agora() });
  });
  L.acs.forEach((i, n) => {
    const s = L.sSd[n];
    if (s.exists) tx.update(s.ref, { reservado: Math.max(0, (Number(s.get("reservado")) || 0) - i.qtd), atualizadoEm: agora() });
  });
}
async function montarItens(c, lojaId, entrada, precos) {
  if (!entrada.length || entrada.length > MAX_ITENS) throw erro("invalid-argument", `Informe de 1 a ${MAX_ITENS} itens.`);
  const itens = [], vistos2 = /* @__PURE__ */ new Set();
  for (const e of entrada) {
    const tipo = e?.itemTipo === "APARELHO" ? "APARELHO" : e?.itemTipo === "ACESSORIO" ? "ACESSORIO" : null, id2 = String(e?.itemId || "");
    if (!tipo || !id2 || vistos2.has(id2)) throw erro("invalid-argument", "Item inv\xE1lido ou repetido.");
    vistos2.add(id2);
    const s = await c.tenantRef.collection(tipo === "APARELHO" ? "aparelhos" : "acessorios").doc(id2).get();
    if (!s.exists) throw erro("invalid-argument", "Produto n\xE3o encontrado.");
    const qtd = tipo === "APARELHO" ? 1 : qtdValida(e.qtd, s.get("unidade"), 1e3);
    if (!qtd) throw erro("invalid-argument", `Quantidade inv\xE1lida${fracionada(s.get("unidade")) ? " (at\xE9 3 casas decimais)" : ""}.`);
    let receita = null;
    if (tipo === "ACESSORIO" && s.get("controlado") === true) {
      const rv = receitaValida(e.receita);
      if (!rv.ok) throw erro("invalid-argument", `${s.get("codigo")} \xE9 controlado: ${rv.erro}`);
      receita = rv.dados;
    }
    if (tipo === "APARELHO" && s.get("lojaId") !== lojaId) throw erro("failed-precondition", `${s.get("codigo")} est\xE1 em outra loja.`);
    const precoUnit = precos?.[id2] !== void 0 ? r2(precos[id2]) : Number(s.get("preco")) || 0, desconto = r2(Math.max(0, Number(e.desconto) || 0));
    if (desconto > precoUnit * qtd) throw erro("invalid-argument", "Desconto maior que o valor do item.");
    itens.push(tipo === "APARELHO" ? { itemTipo: tipo, itemId: id2, codigo: s.get("codigo"), marca: String(s.get("marca") || "").toUpperCase(), descricao: `${s.get("marca")} ${s.get("modelo")} ${s.get("capacidade") || ""} ${s.get("cor") || ""}`.trim(), imei: s.get("imei"), imei2: s.get("imei2") || null, serial: s.get("serial") || null, qtd, precoUnit, desconto, total: r2(precoUnit - desconto) } : {
      itemTipo: tipo,
      itemId: id2,
      codigo: s.get("codigo"),
      descricao: s.get("descricao") || `${s.get("tipoProduto") || ""} ${s.get("modeloCompativel") || ""}`.trim(),
      qtd,
      precoUnit,
      desconto,
      total: r2(precoUnit * qtd - desconto),
      unidade: unidadeDe(s.get("unidade")),
      ...s.get("semEstoque") === true ? { semEstoque: true } : {},
      ...s.get("usaLote") === true ? { usaLote: true } : {},
      ...receita ? { controlado: true, receita } : {},
      ...e.obs ? { obs: texto(e.obs, 140) } : {}
    });
  }
  return itens;
}
function limparPagamentos(p) {
  return (Array.isArray(p) ? p : []).slice(0, 5).map((x) => ({ forma: String(x?.forma || ""), valor: r2(Number(x?.valor) || 0), parcelas: Math.floor(Number(x?.parcelas) || 1), parceiro: texto(x?.parceiro, 60) || null }));
}
async function gerenteDaLoja(c, lojaId) {
  if (c.papel === "GERENTE") return { uid: c.uid, nome: c.nome };
  const g = await c.tenantRef.collection("membros").where("papel", "==", "GERENTE").where("lojas", "array-contains", lojaId).where("status", "==", "ATIVO").limit(1).get();
  return g.empty ? { uid: null, nome: "" } : { uid: g.docs[0].id, nome: String(g.docs[0].get("nome")) };
}
function exigirVendasLiberadas(t) {
  const b = t.get("bloqueioVendas");
  if (b?.ativo) throw erro("failed-precondition", `As vendas desta empresa est\xE3o bloqueadas pelo SOLUTION (${b.motivo || "sem motivo"}). O administrador da empresa deve falar com o SOLUTION.`);
}
var criarVenda = chamada("criarVenda", async (req) => criarVendaInterna(await exigirEmpresa(req), req.data || {}));
async function criarVendaInterna(c, d, extra = {}, interno) {
  if (!interno) exigirPermissao(c, "vendas.cadastrar");
  const lojaId = String(d.lojaId || "");
  exigirLoja(c, lojaId);
  const ehOrc = d.tipo === "ORCAMENTO", reservarOrc = ehOrc && d.reservar === true, obs = texto(d.obs, 300);
  const [loja, t] = await Promise.all([c.tenantRef.collection("lojas").doc(lojaId).get(), c.tenantRef.get()]);
  exigirVendasLiberadas(t);
  if (!loja.exists || loja.get("situacao") !== "ATIVA") throw erro("invalid-argument", "Loja inv\xE1lida.");
  const cfg = t.get("config") || {};
  const itens = await montarItens(c, lojaId, Array.isArray(d.itens) ? d.itens : [], interno?.precos);
  const tot = totais(itens, Number(d.descontoGeral) || 0);
  let cliente = null;
  if (d.clienteId) {
    const cl = await c.tenantRef.collection("clientes").doc(String(d.clienteId)).get();
    if (!cl.exists || cl.get("anonimizado")) throw erro("invalid-argument", "Cliente n\xE3o encontrado.");
    cliente = { id: cl.id, nome: cl.get("nome"), cpfMasc: cl.get("cpfMasc") };
  }
  const semCliente = !cliente && ramoDe(cfg.ramo) !== "CELULARES" && !itens.some((i) => i.itemTipo === "APARELHO");
  if (!ehOrc && !cliente && !semCliente) throw erro("invalid-argument", "Selecione o cliente da venda.");
  let credito = 0, trocaDe = null;
  if (d.trocaDe) {
    const vt = await c.tenantRef.collection("vendas").doc(String(d.trocaDe)).get();
    const disp = r2((vt.get("creditoTroca") || 0) - (vt.get("creditoTrocaUsado") || 0));
    if (!vt.exists || !(disp > 0)) throw erro("failed-precondition", "N\xE3o h\xE1 cr\xE9dito de troca dispon\xEDvel nesta ordem.");
    credito = Math.min(disp, tot.total);
    trocaDe = { id: vt.id, protocolo: vt.get("protocolo") };
  }
  const pagamentos = limparPagamentos(d.pagamentos);
  if (!ehOrc) {
    const e = validarPagamentos(pagamentos, r2(tot.total - credito), Number(cfg.parcelasMax) || 12);
    if (e && r2(tot.total - credito) > 0) throw erro("invalid-argument", e);
  }
  const limite = limiteDesconto(c.papel, cfg), precisaAut = tot.descontoPct > limite + 1e-3;
  const gerente = await gerenteDaLoja(c, lojaId);
  const ref = c.tenantRef.collection("vendas").doc();
  return db.runTransaction(async (tx) => {
    const ct = await tx.get(c.tenantRef.collection("meta").doc("contadores"));
    const reservaAgora = !ehOrc || reservarOrc;
    const v = { lojaId, itens };
    const L = reservaAgora ? await lerItens(tx, c.tenantRef, v) : null;
    const cRef = trocaDe ? c.tenantRef.collection("vendas").doc(trocaDe.id) : null, cSnap = cRef ? await tx.get(cRef) : null;
    if (L) conferirDisponiveis(v, ref.id, L);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const n = (Number(ct.get("VEN")) || 0) + 1, protocolo = codigo("VEN", n, 6);
    tx.set(c.tenantRef.collection("meta").doc("contadores"), { VEN: n }, { merge: true });
    const status = ehOrc ? "ORCAMENTO" : precisaAut ? "DESCONTO_PENDENTE" : "AGUARDANDO_PAGAMENTO";
    const doc = {
      protocolo,
      tipo: ehOrc ? "ORCAMENTO" : "VENDA",
      status,
      lojaId,
      lojaNome: loja.get("nome"),
      vendedorUid: c.uid,
      vendedorNome: c.nome,
      vendedorPapel: c.papel,
      gerenteUid: gerente.uid,
      gerenteNome: gerente.nome,
      clienteId: cliente?.id || null,
      clienteNome: cliente?.nome || texto(d.clienteNomeOrcamento, 120) || (semCliente && !ehOrc ? "Consumidor final" : null),
      clienteCpfMasc: cliente?.cpfMasc || "",
      itens,
      ...tot,
      descontoGeral: r2(Number(d.descontoGeral) || 0),
      descontoAutorizado: !precisaAut,
      limiteDescontoPct: limite,
      pagamentosPrevistos: pagamentos,
      pagamentos: [],
      valorPago: 0,
      pagamentosConfirmados: 0,
      obs,
      contingencia: Number(d._offlineEm) > 0 && Number(d._offlineEm) <= agora() ? { registradoNoAparelhoEm: Number(d._offlineEm), sincronizadoEm: agora() } : null,
      validadeEm: ehOrc ? agora() + (Number(cfg.validadeOrcamentoDias) || 7) * DIA : null,
      reservado: reservaAgora,
      reservaAte: reservaAgora ? agora() + Math.min(60, Number(cfg.reservaMinutos) || 60) * 6e4 : null,
      criadoEm: agora(),
      atualizadoEm: agora(),
      historico: [evento(c, ehOrc ? "Or\xE7amento emitido" : "Venda registrada", obs)],
      devolucoes: [],
      trocaDe,
      ...extra
    };
    if (credito > 0) {
      doc.pagamentos = [{ id: "troca", forma: "CREDITO_TROCA", valor: credito, parcelas: 1, confirmadoPor: c.nome, confirmadoUid: c.uid, em: agora(), tipoConfirmacao: "CREDITO_INTERNO", referencia: trocaDe.protocolo }];
      doc.valorPago = credito;
      doc.pagamentosConfirmados = 1;
      tx.update(cRef, { creditoTrocaUsado: r2((cSnap.get("creditoTrocaUsado") || 0) + credito), historico: FieldValue.arrayUnion(evento(c, "Cr\xE9dito de troca usado", `${protocolo}: R$ ${credito.toFixed(2)}`)) });
    }
    const quitadaPorCredito = !ehOrc && !precisaAut && credito > 0 && credito >= tot.total - 9e-3;
    if (quitadaPorCredito) Object.assign(doc, { status: "PAGA", pagaEm: agora(), reservado: false, reservaAte: null });
    tx.create(ref, doc);
    tx.set(c.tenantRef.collection("indices").doc("prot_" + protocolo), { tipo: "VENDA", id: ref.id });
    if (L && quitadaPorCredito) {
      baixarEstoque(tx, c.tenantRef, { ...doc, reservado: false }, ref.id, L, c, Number(cfg.garantiaDias) || 90);
      if (cliente) tx.set(c.tenantRef.collection("clientes").doc(cliente.id), { compras: FieldValue.increment(1), ultimaCompraEm: agora() }, { merge: true });
    } else if (L) reservar(tx, c.tenantRef, { ...doc }, ref.id, L, c);
    if (precisaAut && !ehOrc) notificar(tx, c.tid, "LOJA", "DESCONTO", `${c.nome} pediu autoriza\xE7\xE3o de desconto de ${tot.descontoPct}% na venda ${protocolo}.`, ref.id, lojaId);
    a.registrar({ operacao: ehOrc ? "Or\xE7amento emitido" : "Venda registrada", uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: protocolo, protocolo, depois: { total: tot.total, desconto: tot.descontoTotal, itens: itens.map((i) => `${i.codigo}${i.imei ? " " + i.imei : ""} x${i.qtd}`), status } });
    a.fechar();
    return { id: ref.id, protocolo, status: doc.status, total: tot.total };
  });
}
var converterOrcamento = chamada("converterOrcamento", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "vendas.cadastrar");
  const ref = c.tenantRef.collection("vendas").doc(String(d.vendaId || ""));
  const t = await c.tenantRef.get(), cfg = t.get("config") || {};
  exigirVendasLiberadas(t);
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Or\xE7amento n\xE3o encontrado.");
    const v = s.data();
    exigirLoja(c, v.lojaId);
    if (c.escopo === "proprio" && v.vendedorUid !== c.uid) throw erro("permission-denied", "Este or\xE7amento \xE9 de outro vendedor.");
    if (v.status !== "ORCAMENTO") throw erro("failed-precondition", "S\xF3 or\xE7amento em aberto pode ser convertido.");
    if (v.validadeEm < agora()) throw erro("failed-precondition", "Or\xE7amento vencido. Emita um novo.");
    if (!v.clienteId && !d.clienteId && (ramoDe(cfg.ramo) === "CELULARES" || v.itens.some((i) => i.itemTipo === "APARELHO"))) throw erro("invalid-argument", "Selecione o cliente da venda.");
    let cliente = null;
    if (d.clienteId) {
      const cl = await tx.get(c.tenantRef.collection("clientes").doc(String(d.clienteId)));
      if (!cl.exists || cl.get("anonimizado")) throw erro("invalid-argument", "Cliente n\xE3o encontrado.");
      cliente = { clienteId: cl.id, clienteNome: cl.get("nome"), clienteCpfMasc: cl.get("cpfMasc") };
    }
    const itens = v.itens.map((i) => {
      const ds = d.descontos?.[i.itemId];
      const desconto = ds !== void 0 ? r2(Math.max(0, Number(ds) || 0)) : i.desconto;
      if (desconto > i.precoUnit * i.qtd) throw erro("invalid-argument", "Desconto maior que o item.");
      return { ...i, desconto, total: r2(i.precoUnit * i.qtd - desconto) };
    });
    const tot = totais(itens, d.descontoGeral !== void 0 ? Number(d.descontoGeral) || 0 : v.descontoGeral);
    const pagamentos = limparPagamentos(d.pagamentos), e = validarPagamentos(pagamentos, tot.total, Number(cfg.parcelasMax) || 12);
    if (e) throw erro("invalid-argument", e);
    const L = await lerItens(tx, c.tenantRef, v);
    conferirDisponiveis(v, ref.id, L);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const limite = limiteDesconto(c.papel, cfg), precisaAut = tot.descontoPct > limite + 1e-3, status = precisaAut ? "DESCONTO_PENDENTE" : "AGUARDANDO_PAGAMENTO";
    reservar(tx, c.tenantRef, v, ref.id, L, c);
    tx.update(ref, { ...cliente || {}, tipo: "VENDA", status, itens, ...tot, descontoGeral: r2(Number(d.descontoGeral ?? v.descontoGeral) || 0), descontoAutorizado: !precisaAut, limiteDescontoPct: limite, pagamentosPrevistos: pagamentos, reservado: true, reservaAte: agora() + Math.min(60, Number(cfg.reservaMinutos) || 60) * 6e4, convertidoEm: agora(), atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, "Or\xE7amento convertido em venda")) });
    if (precisaAut) notificar(tx, c.tid, "LOJA", "DESCONTO", `${c.nome} pediu autoriza\xE7\xE3o de desconto de ${tot.descontoPct}% na venda ${v.protocolo}.`, ref.id, v.lojaId);
    a.registrar({ operacao: "Or\xE7amento convertido em venda", uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, antes: { total: v.total }, depois: { total: tot.total, status } });
    a.fechar();
    return { status, total: tot.total };
  });
});
var autorizarDesconto = chamada("autorizarDesconto", async (req) => {
  const c = await exigirEmpresa(req), aprovar = req.data?.aprovar === true, motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, "vendas.aprovar");
  const ref = c.tenantRef.collection("vendas").doc(String(req.data?.vendaId || "")), cfg = (await c.tenantRef.get()).get("config") || {};
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Venda n\xE3o encontrada.");
    const v = s.data();
    exigirLoja(c, v.lojaId);
    if (v.status !== "DESCONTO_PENDENTE") throw erro("failed-precondition", "N\xE3o h\xE1 desconto aguardando autoriza\xE7\xE3o.");
    if (v.vendedorUid === c.uid && c.papel !== "ADMIN") throw erro("permission-denied", "O desconto precisa ser autorizado por outra pessoa.");
    if (aprovar && v.descontoPct > limiteDesconto(c.papel, cfg) + 1e-3) throw erro("permission-denied", `Seu limite \xE9 ${limiteDesconto(c.papel, cfg)}%: este desconto (${v.descontoPct}%) precisa do administrador.`);
    if (!aprovar && motivo.length < 3) throw erro("invalid-argument", "Informe o motivo da recusa.");
    const L = aprovar ? null : await lerItens(tx, c.tenantRef, v);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (aprovar) tx.update(ref, { status: "AGUARDANDO_PAGAMENTO", descontoAutorizado: true, descontoAutorizadoPor: c.nome, descontoAutorizadoUid: c.uid, atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, `Desconto de ${v.descontoPct}% autorizado`)) });
    else {
      liberar(tx, c.tenantRef, v, ref.id, L, c, "Desconto recusado");
      tx.update(ref, { status: "ORCAMENTO", tipo: "ORCAMENTO", reservado: false, reservaAte: null, validadeEm: agora() + (Number(cfg.validadeOrcamentoDias) || 7) * DIA, atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, "Desconto recusado: voltou a or\xE7amento", motivo)) });
    }
    notificar(tx, c.tid, v.vendedorUid, "DESCONTO", `Desconto da venda ${v.protocolo} ${aprovar ? "autorizado" : "recusado: " + motivo}.`, ref.id);
    a.registrar({ operacao: aprovar ? "Desconto autorizado" : "Desconto recusado", uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo: motivo || null, depois: { descontoPct: v.descontoPct, total: v.total }, autorizacao: aprovar ? c.uid : null });
    a.fechar();
  });
  return { ok: true };
});
function baixarEstoque(tx, T15, v, id2, L, quem2, garantiaDias) {
  L.sAp.forEach((s) => {
    tx.update(s.ref, { status: "VENDIDO", reserva: FieldValue.delete(), venda: { id: id2, protocolo: v.protocolo, clienteId: v.clienteId, em: agora() }, garantiaAte: agora() + garantiaDias * DIA, ultimaMovEm: agora() });
    tx.create(T15.collection("movimentacoes").doc(), { tipo: "VENDA", itemTipo: "APARELHO", itemId: s.id, codigo: s.get("codigo"), imei: s.get("imei"), descricao: `${s.get("marca")} ${s.get("modelo")}`, lojaId: v.lojaId, qtd: -1, statusAntes: s.get("status"), statusDepois: "VENDIDO", protocolo: v.protocolo, vendedorUid: v.vendedorUid, uid: quem2.uid, nome: quem2.nome, papel: quem2.papel || "", em: agora() });
  });
  L.acs.forEach((i, n) => {
    const s = L.sSd[n], antes = Number(s.get("qtd")) || 0, depois = antes - i.qtd;
    if (depois < 0) throw erro("failed-precondition", `${i.codigo}: saldo insuficiente para a baixa.`);
    tx.update(s.ref, { qtd: arred3(depois), reservado: Math.max(0, arred3((Number(s.get("reservado")) || 0) - (v.reservado ? i.qtd : 0))), atualizadoEm: agora() });
    if (L.lotes[n]?.length) consumirLotes(tx, L.lotes[n], i.qtd);
    tx.create(T15.collection("movimentacoes").doc(), { tipo: "VENDA", itemTipo: "ACESSORIO", itemId: i.itemId, codigo: i.codigo, descricao: i.descricao, lojaId: v.lojaId, qtd: -i.qtd, saldoAntes: antes, saldoDepois: depois, protocolo: v.protocolo, vendedorUid: v.vendedorUid, uid: quem2.uid, nome: quem2.nome, papel: quem2.papel || "", em: agora() });
  });
}
var confirmarPagamento = chamada("confirmarPagamento", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "caixa.receber");
  const forma = String(d.forma || "");
  if (!(forma in FORMAS) || forma === "CREDITO_TROCA") throw erro("invalid-argument", "Forma de pagamento inv\xE1lida.");
  const valorInformado = r2(Number(d.valor) || 0), parcelas = Math.floor(Number(d.parcelas) || 1);
  const comprovante = { nsu: texto(d.nsu, 40) || null, autorizacao: texto(d.autorizacao, 40) || null, txid: texto(d.txid, 60) || null, bandeira: texto(d.bandeira, 20) || null, parceiro: texto(d.parceiro, 60) || null, contrato: texto(d.contrato, 40) || null };
  if (forma === "FINANCIAMENTO" && !comprovante.parceiro) throw erro("invalid-argument", "Informe o nome da financeira.");
  if (!(valorInformado > 0)) throw erro("invalid-argument", "Valor inv\xE1lido.");
  const ref = c.tenantRef.collection("vendas").doc(String(d.vendaId || "")), cfg = (await c.tenantRef.get()).get("config") || {};
  if (forma === "CREDITO" && parcelas > (Number(cfg.parcelasMax) || 12)) throw erro("invalid-argument", `Parcelamento at\xE9 ${cfg.parcelasMax || 12}x.`);
  return db.runTransaction(async (tx) => {
    const cx = await caixaDoOperador(c, String(d.caixaId || ""), tx);
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Venda n\xE3o encontrada.");
    const v = s.data();
    exigirLoja(c, v.lojaId);
    if (cx.get("lojaId") !== v.lojaId) throw erro("failed-precondition", "O seu caixa aberto \xE9 de outra loja.");
    if (!["AGUARDANDO_PAGAMENTO", "RESERVA_VENCIDA"].includes(v.status)) throw erro("failed-precondition", v.status === "DESCONTO_PENDENTE" ? "O desconto ainda aguarda autoriza\xE7\xE3o." : `A venda est\xE1 "${STATUS_VENDA[v.status]?.rotulo}".`);
    const L = await lerItens(tx, c.tenantRef, v);
    const pos = d.posId ? await usarCobrancaPos(tx, c.tenantRef, String(d.posId), ref.id, forma, valorInformado) : null;
    if (pos) Object.assign(comprovante, { bandeira: texto(pos.pagamento.bandeira, 20) || comprovante.bandeira, nsu: texto(pos.pagamento.nsu, 40) || comprovante.nsu, txid: pos.ordemId.slice(0, 60) });
    const tef = !pos && d.tef === true;
    if (tef && (!comprovante.nsu || !comprovante.autorizacao)) throw erro("invalid-argument", "TEF sem NSU ou autoriza\xE7\xE3o. Confira no comprovante do pinpad.");
    if (v.status === "RESERVA_VENCIDA") conferirDisponiveis(v, ref.id, L);
    const restante = r2(v.total - v.valorPago);
    if (forma !== "DINHEIRO" && valorInformado > restante + 9e-3) throw erro("invalid-argument", `O valor passa do restante (R$ ${restante.toFixed(2)}).`);
    const valor = Math.min(valorInformado, restante), troco = forma === "DINHEIRO" ? r2(Math.max(0, valorInformado - restante)) : 0;
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const pg = { id: String(Date.now()), forma, valor, parcelas: forma === "CREDITO" || forma === "FINANCIAMENTO" ? parcelas : 1, recebido: valorInformado, troco, ...comprovante, confirmadoPor: c.nome, confirmadoUid: c.uid, em: agora(), tipoConfirmacao: pos ? "MAQUININHA_INTEGRADA" : tef ? "TEF_PINPAD" : "MANUAL_OPERADOR", conciliado: forma === "DINHEIRO" ? null : false, caixaId: cx.id, caixaCodigo: cx.get("codigo") };
    const pago = r2(v.valorPago + valor), quitada = pago >= r2(v.total) - 9e-3;
    const upd = { pagamentos: FieldValue.arrayUnion(pg), valorPago: pago, pagamentosConfirmados: (v.pagamentosConfirmados || 0) + 1, atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, `Pagamento confirmado: ${FORMAS[forma]} R$ ${valor.toFixed(2)}`)) };
    if (v.status === "RESERVA_VENCIDA" && !quitada) {
      reservar(tx, c.tenantRef, v, ref.id, L, c);
      upd.status = "AGUARDANDO_PAGAMENTO";
      upd.reservado = true;
    }
    if (quitada) {
      baixarEstoque(tx, c.tenantRef, v, ref.id, L, c, Number(cfg.garantiaDias) || 90);
      Object.assign(upd, { status: "PAGA", pagaEm: agora(), reservado: false, reservaAte: null });
      if (v.clienteId) tx.set(c.tenantRef.collection("clientes").doc(v.clienteId), { compras: FieldValue.increment(1), ultimaCompraEm: agora() }, { merge: true });
      notificar(tx, c.tid, v.vendedorUid, "PAGAMENTO_CONFIRMADO", `Venda ${v.protocolo} paga: R$ ${Number(v.total).toFixed(2)}.`, ref.id);
    }
    tx.update(ref, upd);
    if (pos) tx.update(pos.ref, { usada: true, usadaEm: agora(), pagamentoId: pg.id });
    tx.create(c.tenantRef.collection("lancamentosCaixa").doc(), { caixaId: cx.id, lojaId: v.lojaId, lojaNome: v.lojaNome || null, tipo: "RECEBIMENTO", forma, valor, troco, parcelas: pg.parcelas, parceiro: comprovante.parceiro, bandeira: comprovante.bandeira, vendaId: ref.id, protocolo: v.protocolo, vendedorNome: v.vendedorNome || null, clienteNome: v.clienteNome || null, pagamentoId: pg.id, uid: c.uid, nome: c.nome, em: agora() });
    recebiveis(forma, valor, pg.parcelas, agora(), cfg.taxas || {}).forEach((r) => tx.create(c.tenantRef.collection("titulos").doc(), {
      tipo: "RECEBER",
      origem: forma === "FINANCIAMENTO" ? "FINANCIAMENTO" : "ADQUIRENTE",
      descricao: `${FORMAS[forma]} ${v.protocolo} (${r.parcela}/${r.de})${comprovante.bandeira ? " " + comprovante.bandeira : ""}${comprovante.parceiro ? " " + comprovante.parceiro : ""}`,
      categoria: "Vendas",
      natureza: "VARIAVEL",
      lojaId: v.lojaId,
      valor: r.liquido,
      valorBruto: r.bruto,
      taxa: r.taxa,
      vencimento: r.vencimento,
      competencia: agora(),
      status: "ABERTO",
      vendaId: ref.id,
      protocolo: v.protocolo,
      pagamentoId: pg.id,
      parcela: r.parcela,
      parcelas: r.de,
      nsu: comprovante.nsu,
      autorizacao: comprovante.autorizacao,
      criadoEm: agora(),
      criadoPor: c.uid
    }));
    a.registrar({ operacao: quitada ? "Pagamento confirmado e venda conclu\xEDda" : "Pagamento parcial confirmado", uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, antes: { pago: v.valorPago, status: v.status }, depois: { pago, forma, valor, troco, comprovante, status: quitada ? "PAGA" : upd.status || v.status } });
    a.fechar();
    return { quitada, restante: r2(v.total - pago), troco };
  });
});
var marcarPerdida = chamada("marcarPerdida", async (req) => {
  const c = await exigirEmpresa(req), motivoCodigo = String(req.data?.motivoCodigo || ""), obs = texto(req.data?.obs, 300);
  exigirPermissao(c, "vendas.cadastrar");
  if (!MOTIVOS_PERDA[motivoCodigo]) throw erro("invalid-argument", "Escolha o motivo de n\xE3o fechamento.");
  const ref = c.tenantRef.collection("vendas").doc(String(req.data?.vendaId || ""));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Ordem n\xE3o encontrada.");
    const v = s.data();
    exigirLoja(c, v.lojaId);
    if (c.escopo === "proprio" && v.vendedorUid !== c.uid) throw erro("permission-denied", "Esta ordem \xE9 de outro vendedor.");
    if (!["ORCAMENTO", "ORCAMENTO_VENCIDO", "RESERVA_VENCIDA"].includes(v.status)) throw erro("failed-precondition", "Venda pendente de pagamento s\xF3 pode ser cancelada por quem tem autoriza\xE7\xE3o.");
    const L = await lerItens(tx, c.tenantRef, v);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    liberar(tx, c.tenantRef, v, ref.id, L, c, "Venda perdida");
    tx.update(ref, { status: "PERDIDA", reservado: false, motivoPerda: motivoCodigo, motivoPerdaTexto: MOTIVOS_PERDA[motivoCodigo], obsPerda: obs, perdidaEm: agora(), atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, `Venda perdida: ${MOTIVOS_PERDA[motivoCodigo]}`, obs)) });
    a.registrar({ operacao: "Venda perdida registrada", uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo: `${MOTIVOS_PERDA[motivoCodigo]}${obs ? ": " + obs : ""}` });
    a.fechar();
  });
  return { ok: true };
});
var reativarReserva = chamada("reativarReserva", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "vendas.cadastrar");
  const ref = c.tenantRef.collection("vendas").doc(String(req.data?.vendaId || "")), cfg = (await c.tenantRef.get()).get("config") || {};
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Ordem n\xE3o encontrada.");
    const v = s.data();
    exigirLoja(c, v.lojaId);
    if (c.escopo === "proprio" && v.vendedorUid !== c.uid) throw erro("permission-denied", "Esta ordem \xE9 de outro vendedor.");
    if (v.status !== "RESERVA_VENCIDA") throw erro("failed-precondition", "A reserva n\xE3o est\xE1 vencida.");
    const L = await lerItens(tx, c.tenantRef, v);
    conferirDisponiveis(v, ref.id, L);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    reservar(tx, c.tenantRef, v, ref.id, L, c);
    tx.update(ref, { status: v.descontoAutorizado ? "AGUARDANDO_PAGAMENTO" : "DESCONTO_PENDENTE", reservado: true, reservaAte: agora() + (Number(cfg.reservaMinutos) || 60) * 6e4, atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, "Reserva reativada")) });
    a.registrar({ operacao: "Reserva reativada", uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo });
    a.fechar();
  });
  return { ok: true };
});
var cancelarVenda = chamada("cancelarVenda", async (req) => {
  const c = await exigirEmpresa(req), motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, "protocolos.cancelar");
  throw erro("failed-precondition", 'O cancelamento de ordens \xE9 feito s\xF3 pelo SOLUTION. Abra o chat, toque em "Cancelar uma venda" e informe o n\xFAmero da ordem e o motivo. Ordem sem pagamento \xE9 cancelada sozinha em 1 hora.');
  if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo do cancelamento.");
  const ref = c.tenantRef.collection("vendas").doc(String(req.data?.vendaId || ""));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Ordem n\xE3o encontrada.");
    const v = s.data();
    exigirLoja(c, v.lojaId);
    if (!STATUS_VENDA[v.status]?.aberta) throw erro("failed-precondition", "A ordem n\xE3o est\xE1 aberta.");
    const pagos = (v.pagamentos || []).filter((p) => p.forma !== "CREDITO_TROCA"), creditos = (v.pagamentos || []).filter((p) => p.forma === "CREDITO_TROCA");
    if (pagos.length && !pode(c.papel, "devolucoes.aprovar", c.overrides)) throw erro("permission-denied", "H\xE1 pagamento confirmado: o cancelamento gera estorno e precisa de quem autoriza estornos.");
    const origem = v.trocaDe && creditos.length ? await tx.get(c.tenantRef.collection("vendas").doc(v.trocaDe.id)) : null;
    const L = await lerItens(tx, c.tenantRef, v);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    liberar(tx, c.tenantRef, v, ref.id, L, c, "Ordem cancelada");
    const valorEstorno = r2(pagos.reduce((s2, p) => s2 + p.valor, 0)), valorCredito = r2(creditos.reduce((s2, p) => s2 + p.valor, 0));
    if (origem?.exists && valorCredito) tx.update(origem.ref, { creditoTrocaUsado: r2(Math.max(0, (origem.get("creditoTrocaUsado") || 0) - valorCredito)), historico: FieldValue.arrayUnion(evento(c, "Cr\xE9dito de troca devolvido", `${v.protocolo} cancelada: R$ ${valorCredito.toFixed(2)}`)) });
    tx.update(ref, {
      status: "CANCELADA",
      reservado: false,
      canceladoPor: c.nome,
      canceladoUid: c.uid,
      canceladoEm: agora(),
      motivoCancelamento: motivo,
      atualizadoEm: agora(),
      ...valorEstorno ? { estornoPendente: true, estornoCancelamento: { valor: valorEstorno, pagamentos: pagos.map((p) => ({ forma: p.forma, valor: p.valor, nsu: p.nsu || null, txid: p.txid || null })), status: "PENDENTE_CAIXA", autorizadoPor: c.nome, autorizadoUid: c.uid } } : {},
      historico: FieldValue.arrayUnion(evento(c, "Ordem cancelada", motivo + (valorEstorno ? ` \xB7 estorno de R$ ${valorEstorno.toFixed(2)} pendente no caixa` : "")))
    });
    if (valorEstorno) notificar(tx, c.tid, "LOJA", "ESTORNO", `Estorno de R$ ${valorEstorno.toFixed(2)} da ordem cancelada ${v.protocolo}: pagar no caixa.`, ref.id, v.lojaId);
    notificar(tx, c.tid, v.vendedorUid, "CANCELAMENTO", `Ordem ${v.protocolo} cancelada por ${c.nome}: ${motivo}`, ref.id);
    a.registrar({ operacao: "Ordem cancelada", uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo, antes: { status: v.status }, depois: { status: "CANCELADA" }, autorizacao: c.uid });
    a.fechar();
  });
  return { ok: true };
});
var solicitarCancelamento = chamada("solicitarCancelamento", async (req) => {
  const c = await exigirEmpresa(req), motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, "vendas.ver");
  if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo.");
  const ref = c.tenantRef.collection("vendas").doc(String(req.data?.vendaId || ""));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Ordem n\xE3o encontrada.");
    const v = s.data();
    exigirLoja(c, v.lojaId);
    if (c.escopo === "proprio" && v.vendedorUid !== c.uid) throw erro("permission-denied", "Esta ordem \xE9 de outro vendedor.");
    if (!STATUS_VENDA[v.status]?.aberta) throw erro("failed-precondition", "A ordem n\xE3o est\xE1 aberta.");
    tx.update(ref, { cancelamentoSolicitado: { por: c.nome, uid: c.uid, em: agora(), motivo }, historico: FieldValue.arrayUnion(evento(c, "Cancelamento solicitado", motivo)) });
    notificar(tx, c.tid, "ADMIN", "CANCELAMENTO_SOLICITADO", `${c.nome} pediu o cancelamento da ordem ${v.protocolo}: ${motivo}`, ref.id);
  });
  return { ok: true };
});
var registrarDevolucao = chamada("registrarDevolucao", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, tipo = d.tipo === "TROCA" ? "TROCA" : "DEVOLUCAO", motivo = texto(d.motivo, 300);
  exigirPermissao(c, "devolucoes.cadastrar");
  if (tipo === "DEVOLUCAO") throw erro("failed-precondition", 'Devolu\xE7\xE3o com dinheiro de volta \xE9 um cancelamento: \xE9 feita s\xF3 pelo SOLUTION. Abra o chat e toque em "Cancelar uma venda". A troca (cr\xE9dito para nova venda) continua aqui.');
  if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo.");
  const estornoForma = String(d.estornoForma || "");
  if (tipo === "DEVOLUCAO" && !["DINHEIRO", "PIX", "ESTORNO_CARTAO", "FINANCIAMENTO"].includes(estornoForma)) throw erro("invalid-argument", "Escolha como o valor ser\xE1 devolvido.");
  const ref = c.tenantRef.collection("vendas").doc(String(d.vendaId || ""));
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Venda n\xE3o encontrada.");
    const v = s.data();
    exigirLoja(c, v.lojaId);
    if (!["PAGA", "DEVOLVIDA_PARCIAL"].includes(v.status)) throw erro("failed-precondition", "S\xF3 venda paga pode ter devolu\xE7\xE3o ou troca.");
    const ja = {};
    (v.devolucoes || []).forEach((x) => x.itens.forEach((i) => {
      ja[i.itemId] = (ja[i.itemId] || 0) + i.qtd;
    }));
    const pedidos = (Array.isArray(d.itens) ? d.itens : []).map((i) => ({ itemId: String(i?.itemId || ""), qtd: arred3(Number(i?.qtd) || 0), defeituoso: i?.defeituoso === true })).filter((i) => i.qtd > 0);
    if (!pedidos.length) throw erro("invalid-argument", "Escolha os itens devolvidos.");
    const fator = v.subtotal - v.descontoTotal > 0 ? v.total / Math.max(0.01, v.itens.reduce((s2, i) => s2 + i.total, 0)) : 0;
    const itensDev = pedidos.map((p) => {
      const it2 = v.itens.find((i) => i.itemId === p.itemId);
      if (!it2) throw erro("invalid-argument", "Item n\xE3o pertence \xE0 venda.");
      if (p.qtd > it2.qtd - (ja[p.itemId] || 0)) throw erro("invalid-argument", `${it2.codigo}: quantidade maior que a vendida.`);
      return { ...p, itemTipo: it2.itemTipo, semEstoque: it2.semEstoque === true, codigo: it2.codigo, descricao: it2.descricao, valor: r2(it2.total / it2.qtd * p.qtd * fator) };
    });
    const aps = await Promise.all(itensDev.filter((i) => i.itemTipo === "APARELHO").map((i) => tx.get(c.tenantRef.collection("aparelhos").doc(i.itemId))));
    const sds = await Promise.all(itensDev.filter((i) => i.itemTipo === "ACESSORIO" && !i.semEstoque && !i.defeituoso).map((i) => tx.get(c.tenantRef.collection("saldos").doc(`${v.lojaId}_${i.itemId}`))));
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const valor = r2(itensDev.reduce((s2, i) => s2 + i.valor, 0)), base = { protocolo: v.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora(), motivo };
    aps.forEach((ap) => {
      const i = itensDev.find((x) => x.itemId === ap.id), para = i.defeituoso ? "DANIFICADO" : "DISPONIVEL";
      tx.update(ap.ref, { status: para, lojaId: v.lojaId, lojaNome: v.lojaNome, venda: FieldValue.delete(), devolvidoEm: agora(), ultimaMovEm: agora() });
      tx.create(c.tenantRef.collection("movimentacoes").doc(), { ...base, tipo: i.defeituoso ? "DEVOLUCAO_DEFEITO" : "DEVOLUCAO_VENDA", itemTipo: "APARELHO", itemId: ap.id, codigo: ap.get("codigo"), imei: ap.get("imei"), descricao: i.descricao, lojaId: v.lojaId, qtd: 1, statusAntes: "VENDIDO", statusDepois: para });
    });
    itensDev.filter((i) => i.itemTipo === "ACESSORIO" && !i.semEstoque).forEach((i) => {
      if (i.defeituoso) {
        tx.create(c.tenantRef.collection("movimentacoes").doc(), { ...base, tipo: "DEVOLUCAO_DEFEITO", itemTipo: "ACESSORIO", itemId: i.itemId, codigo: i.codigo, descricao: i.descricao, lojaId: v.lojaId, qtd: 0, motivo: `${i.qtd} unidade(s) defeituosa(s) devolvida(s): ${motivo}` });
        return;
      }
      const sd = sds.find((x) => x.id === `${v.lojaId}_${i.itemId}`), antes = sd.exists ? Number(sd.get("qtd")) || 0 : 0;
      tx.set(sd.ref, { lojaId: v.lojaId, acessorioId: i.itemId, codigo: i.codigo, qtd: antes + i.qtd, atualizadoEm: agora() }, { merge: true });
      tx.create(c.tenantRef.collection("movimentacoes").doc(), { ...base, tipo: "DEVOLUCAO_VENDA", itemTipo: "ACESSORIO", itemId: i.itemId, codigo: i.codigo, descricao: i.descricao, lojaId: v.lojaId, qtd: i.qtd, saldoAntes: antes, saldoDepois: antes + i.qtd });
    });
    const totalDevolvido = Object.values({ ...ja }).reduce((s2, n) => s2 + n, 0) + itensDev.reduce((s2, i) => s2 + i.qtd, 0), totalVendido = v.itens.reduce((s2, i) => s2 + i.qtd, 0);
    const dev = { id: String(Date.now()), tipo, itens: itensDev, valor, motivo, por: c.nome, uid: c.uid, em: agora(), estorno: tipo === "DEVOLUCAO" ? { forma: estornoForma, valor, status: "PENDENTE_CAIXA", autorizadoPor: c.nome, autorizadoUid: c.uid } : null };
    tx.update(ref, { status: totalDevolvido >= totalVendido ? "DEVOLVIDA" : "DEVOLVIDA_PARCIAL", devolucoes: FieldValue.arrayUnion(dev), ...tipo === "DEVOLUCAO" ? { estornoPendente: true } : {}, ...tipo === "TROCA" ? { creditoTroca: r2((v.creditoTroca || 0) + valor) } : {}, atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(c, tipo === "TROCA" ? `Troca: cr\xE9dito de R$ ${valor.toFixed(2)}` : `Devolu\xE7\xE3o: estorno de R$ ${valor.toFixed(2)} autorizado`, motivo)) });
    if (tipo === "DEVOLUCAO") notificar(tx, c.tid, "LOJA", "ESTORNO", `Estorno de R$ ${valor.toFixed(2)} autorizado na venda ${v.protocolo}: pagar no caixa (${estornoForma}).`, ref.id, v.lojaId);
    a.registrar({ operacao: tipo === "TROCA" ? "Troca registrada" : "Devolu\xE7\xE3o registrada com estorno autorizado", uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo, depois: { itens: itensDev.map((i) => `${i.codigo} x${i.qtd}${i.defeituoso ? " (defeituoso)" : ""}`), valor, estorno: dev.estorno }, autorizacao: tipo === "DEVOLUCAO" ? c.uid : null });
    a.fechar();
    return { valor, credito: tipo === "TROCA" ? valor : 0 };
  });
});
var expirarVendas = onSchedule({ schedule: "every 10 minutes", region: REGIAO, timeZone: "America/Sao_Paulo" }, async () => {
  const sis = { uid: "sistema", nome: "DATACON (autom\xE1tico)", papel: "SISTEMA" };
  const venc = await db.collectionGroup("vendas").where("status", "==", "ORCAMENTO").where("validadeEm", "<", agora()).limit(300).get();
  const res = await db.collectionGroup("vendas").where("status", "in", RESERVAM).where("reservaAte", "<", agora()).limit(300).get();
  const velhas = await db.collectionGroup("vendas").where("status", "==", "RESERVA_VENCIDA").where("reservaAte", "<", agora()).limit(300).get();
  for (const d of velhas.docs) {
    await db.runTransaction(async (tx) => {
      const s = await tx.get(d.ref), v = s.data();
      if (v.status !== "RESERVA_VENCIDA" || (v.pagamentos || []).length) return;
      tx.update(d.ref, { status: "CANCELADA", reservado: false, canceladoPor: sis.nome, canceladoEm: agora(), motivoCancelamento: "Sem pagamento em at\xE9 1 hora", atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(sis, "Ordem cancelada", "Sem pagamento em at\xE9 1 hora")) });
    });
  }
  for (const d of [...venc.docs, ...res.docs]) {
    const T15 = d.ref.parent.parent;
    await db.runTransaction(async (tx) => {
      const s = await tx.get(d.ref), v = s.data();
      const orc = v.status === "ORCAMENTO" && v.validadeEm < agora(), reserva = RESERVAM.includes(v.status) && v.reservaAte < agora();
      if (!orc && !reserva) return;
      const L = v.reservado ? await lerItens(tx, T15, v) : null;
      if (L) liberar(tx, T15, v, d.id, L, sis, orc ? "Or\xE7amento vencido" : "Reserva vencida");
      const cancela = reserva && !(v.pagamentos || []).length;
      tx.update(d.ref, {
        status: orc ? "ORCAMENTO_VENCIDO" : cancela ? "CANCELADA" : "RESERVA_VENCIDA",
        reservado: false,
        atualizadoEm: agora(),
        ...cancela ? { canceladoPor: sis.nome, canceladoEm: agora(), motivoCancelamento: "Sem pagamento em at\xE9 1 hora" } : {},
        historico: FieldValue.arrayUnion(evento(sis, orc ? "Or\xE7amento vencido" : cancela ? "Ordem cancelada" : "Reserva vencida: produtos liberados", cancela ? "Sem pagamento em at\xE9 1 hora: produtos de volta ao estoque" : null))
      });
      if (reserva) notificar(tx, T15.id, v.vendedorUid, cancela ? "CANCELAMENTO" : "RESERVA_VENCIDA", cancela ? `A ordem ${v.protocolo} foi cancelada: sem pagamento em at\xE9 1 hora. Os produtos voltaram ao estoque.` : `A reserva da venda ${v.protocolo} venceu com pagamento parcial. Fale com o SOLUTION.`, d.id);
    });
  }
});
async function ordemPorProtocolo(tid, protocolo) {
  const T15 = db.collection("tenants").doc(tid), t = await T15.get();
  if (!t.exists) throw erro("not-found", "Empresa n\xE3o encontrada.");
  const ix = await T15.collection("indices").doc("prot_" + protocolo.trim().toUpperCase()).get();
  if (!ix.exists) throw erro("not-found", "Protocolo n\xE3o encontrado nesta empresa.");
  return { T: T15, ref: T15.collection("vendas").doc(String(ix.get("id"))), empresaNome: String(t.get("nome")) };
}
var minimo = (v) => ({ protocolo: v.protocolo, tipo: v.tipo === "ORCAMENTO" ? "Or\xE7amento" : "Venda", situacao: STATUS_VENDA[v.status]?.rotulo || v.status, criadaEm: v.criadoEm, loja: v.lojaNome, cancelamentoSolicitadoPelaEmpresa: Boolean(v.cancelamentoSolicitado) });
var consultarOrdemAdministrativa = chamada("consultarOrdemAdministrativa", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]);
  const tid = String(req.data?.tenantId || ""), protocolo = String(req.data?.protocolo || "");
  const { ref, empresaNome } = await ordemPorProtocolo(tid, protocolo);
  const v = (await ref.get()).data();
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, "plataforma");
    a.registrar({ operacao: "Consulta de ordem para cancelamento administrativo", uid: p.uid, nome: p.nome, papel: "OWNER", alvo: `${tid}/${v.protocolo}` });
    a.fechar();
  });
  return { empresa: empresaNome, ...minimo(v), motivoInelegivel: elegivelCancelamentoAdm(v) };
});
var cancelamentoAdministrativo = chamada("cancelamentoAdministrativo", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]);
  const tid = String(req.data?.tenantId || ""), protocolo = String(req.data?.protocolo || ""), motivo = texto(req.data?.motivo, 300), referencia = texto(req.data?.referencia, 60);
  const excluir = req.data?.acao === "EXCLUIR";
  if (motivo.length < 10) throw erro("invalid-argument", "Descreva o motivo e a solicita\xE7\xE3o da empresa.");
  if (!referencia) throw erro("invalid-argument", "Informe a refer\xEAncia da solicita\xE7\xE3o (protocolo do chamado ou documento).");
  const { T: T15, ref } = await ordemPorProtocolo(tid, protocolo);
  const quem2 = { uid: p.uid, nome: `Plataforma DATACON (${p.nome})`, papel: "PLATAFORMA" };
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref), v = s.data();
    const inel = elegivelCancelamentoAdm(v);
    if (inel) throw erro("failed-precondition", inel);
    const L = await lerItens(tx, T15, v);
    const aP = await prepararAuditoria(db, tx, "plataforma"), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    liberar(tx, T15, v, ref.id, L, quem2, "Cancelamento administrativo");
    tx.update(ref, { status: "CANCELADA", reservado: false, excluida: excluir, canceladoPor: quem2.nome, canceladoUid: p.uid, canceladoEm: agora(), motivoCancelamento: motivo, cancelamentoAdministrativo: { referencia, acao: excluir ? "EXCLUIR" : "CANCELAR", em: agora() }, atualizadoEm: agora(), historico: FieldValue.arrayUnion(evento(quem2, excluir ? "Ordem exclu\xEDda administrativamente (hist\xF3rico preservado)" : "Cancelamento administrativo", `${motivo} \xB7 Ref. ${referencia}`)) });
    notificar(tx, tid, "ADMIN", "CANCELAMENTO_ADMINISTRATIVO", `A plataforma DATACON ${excluir ? "excluiu" : "cancelou"} a ordem ${v.protocolo} (ref. ${referencia}): ${motivo}`, ref.id);
    notificar(tx, tid, "LOJA", "ORDEM_CANCELADA_ADM", `A ordem ${v.protocolo} foi ${excluir ? "exclu\xEDda" : "cancelada"} pelo DATACON a pedido da empresa (ref. ${referencia}): ${motivo}. N\xE3o receba pagamento desta ordem.`, ref.id, v.lojaId);
    aP.registrar({ operacao: excluir ? "Exclus\xE3o administrativa de ordem aberta" : "Cancelamento administrativo de ordem", uid: p.uid, nome: p.nome, papel: "OWNER", alvo: `${tid}/${v.protocolo}`, motivo, autorizacao: referencia, protocolo: v.protocolo });
    aT.registrar({ operacao: excluir ? "Ordem exclu\xEDda pela plataforma (hist\xF3rico preservado)" : "Ordem cancelada pela plataforma", uid: p.uid, nome: quem2.nome, papel: "PLATAFORMA", loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo, autorizacao: referencia, antes: { status: v.status }, depois: { status: "CANCELADA" } });
    aP.fechar();
    aT.fechar();
    return { ...minimo({ ...v, status: "CANCELADA" }) };
  });
});
var VENDA_PAGA_E_DA_LOJA = "Venda j\xE1 paga: o cancelamento e o estorno ao cliente s\xE3o feitos pela pr\xF3pria loja, na devolu\xE7\xE3o do caixa. O SOLUTION cancela s\xF3 ordem em aberto.";
var consultarVendaSolution = chamada("consultarVendaSolution", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
  const ch = await db.collection("suporteChamados").doc(String(req.data?.chamadoId || "")).get();
  if (!ch.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
  if (ch.get("status") === "CONCLUIDO") throw erro("failed-precondition", "Este atendimento j\xE1 foi conclu\xEDdo. Para consultar a venda, abra um atendimento novo.");
  const tidC = String(ch.get("tid"));
  const { ref } = await ordemPorProtocolo(tidC, String(req.data?.protocolo || ""));
  const v = (await ref.get()).data();
  await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${tidC}`);
    aT.registrar({ operacao: "SOLUTION consultou uma venda para cancelamento", uid: p.uid, nome: `${p.nome} (SOLUTION)`, papel: "PLATAFORMA", alvo: v.protocolo, protocolo: v.protocolo, motivo: `Atendimento ${ch.get("protocolo") || ch.id}` });
    aT.fechar();
  });
  const credito = r2((v.pagamentos || []).filter((p2) => p2.forma === "CREDITO_TROCA").reduce((s, p2) => s + p2.valor, 0));
  const pagoDin = r2((v.pagamentos || []).filter((p2) => p2.forma !== "CREDITO_TROCA").reduce((s, p2) => s + p2.valor, 0));
  return {
    protocolo: v.protocolo,
    situacao: STATUS_VENDA[v.status]?.rotulo || v.status,
    status: v.status,
    loja: v.lojaNome,
    vendedor: v.vendedorNome || null,
    cliente: v.cliente?.nome ? String(v.cliente.nome).trim().split(/\s+/)[0] : null,
    total: v.total,
    pagamentos: (v.pagamentos || []).map((p2) => ({ forma: p2.forma, valor: p2.valor })),
    estornoDinheiro: STATUS_VENDA[v.status]?.aberta ? pagoDin : r2(v.total - credito),
    creditoDevolvido: credito,
    itens: (v.itens || []).map((i) => ({ codigo: i.codigo, descricao: i.descricao, qtd: i.qtd, total: i.total })),
    pagaEm: v.pagaEm || null,
    aberta: STATUS_VENDA[v.status]?.aberta === true,
    motivoInelegivel: STATUS_VENDA[v.status]?.aberta ? null : v.status === "PAGA" ? VENDA_PAGA_E_DA_LOJA : `A ordem est\xE1 "${STATUS_VENDA[v.status]?.rotulo || v.status}": n\xE3o h\xE1 o que cancelar.`
  };
});
var cancelarVendaSolution = chamada("cancelarVendaSolution", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
  const motivo = texto(req.data?.motivo, 300) || "Desist\xEAncia do cliente";
  if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo.");
  const chRef = db.collection("suporteChamados").doc(String(req.data?.chamadoId || "")), ch = await chRef.get();
  if (!ch.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
  if (ch.get("status") === "CONCLUIDO") throw erro("failed-precondition", "Este atendimento j\xE1 foi conclu\xEDdo. Para cancelar a ordem, abra um atendimento novo.");
  const tid = String(ch.get("tid")), referencia = String(ch.get("protocolo") || ch.id);
  if (!["ADMIN", "GERENTE"].includes(String(ch.get("papel")))) throw erro("failed-precondition", "Este atendimento foi aberto por um vendedor ou caixa. O cancelamento s\xF3 pode ser pedido pelo gerente ou pelo administrador da loja: pe\xE7a para o gerente chamar o SOLUTION.");
  const { T: T15, ref } = await ordemPorProtocolo(tid, String(req.data?.protocolo || ""));
  const pre = (await ref.get()).data();
  if (pre?.status === "PAGA") throw erro("failed-precondition", VENDA_PAGA_E_DA_LOJA);
  const abertos = (await T15.collection("caixas").where("lojaId", "==", pre.lojaId).where("status", "==", "ABERTO").get()).docs.sort((a, b) => (b.get("abertoEm") || 0) - (a.get("abertoEm") || 0));
  const quem2 = { uid: p.uid, nome: `SOLUTION (${p.nome})`, papel: "PLATAFORMA" };
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref), v = s.data();
    const aberta = STATUS_VENDA[v.status]?.aberta === true;
    if (v.status === "PAGA") throw erro("failed-precondition", VENDA_PAGA_E_DA_LOJA);
    if (!aberta) throw erro("failed-precondition", "S\xF3 ordem em aberto \xE9 cancelada pelo SOLUTION.");
    const cx = abertos.length ? await tx.get(abertos[0].ref) : null, caixaOk = cx?.exists && cx.get("status") === "ABERTO";
    if (aberta) {
      const pagos = (v.pagamentos || []).filter((x) => x.forma !== "CREDITO_TROCA"), cred = (v.pagamentos || []).filter((x) => x.forma === "CREDITO_TROCA");
      const vEst = r2(pagos.reduce((a, x) => a + x.valor, 0)), vCred = r2(cred.reduce((a, x) => a + x.valor, 0));
      const orig = v.trocaDe && vCred ? await tx.get(T15.collection("vendas").doc(v.trocaDe.id)) : null;
      const L = await lerItens(tx, T15, v);
      const aP2 = await prepararAuditoria(db, tx, "plataforma"), aT2 = await prepararAuditoria(db, tx, `tenants/${tid}`);
      liberar(tx, T15, v, ref.id, L, quem2, "Cancelada pelo SOLUTION");
      if (orig?.exists) tx.update(orig.ref, { creditoTrocaUsado: r2(Math.max(0, (orig.get("creditoTrocaUsado") || 0) - vCred)), historico: FieldValue.arrayUnion(evento(quem2, "Cr\xE9dito de troca devolvido", `${v.protocolo} cancelada: R$ ${vCred.toFixed(2)}`)) });
      const pg = Boolean(caixaOk && vEst > 0);
      tx.update(ref, {
        status: "CANCELADA",
        reservado: false,
        canceladoPor: quem2.nome,
        canceladoUid: p.uid,
        canceladoEm: agora(),
        motivoCancelamento: motivo,
        canceladaPeloSolution: { referencia, atendente: p.nome, motivo, em: agora() },
        atualizadoEm: agora(),
        ...vEst ? { estornoPendente: !pg, estornoCancelamento: { valor: vEst, forma: "DINHEIRO", solution: true, pagamentos: pagos.map((x) => ({ forma: x.forma, valor: x.valor })), status: pg ? "PAGO" : "PENDENTE_CAIXA", autorizadoPor: quem2.nome, autorizadoUid: p.uid, ...pg ? { pagoPor: "Autom\xE1tico (SOLUTION)", pagoEm: agora(), caixaId: cx.id, comprovante: referencia } : {} } } : {},
        historico: FieldValue.arrayUnion(evento(quem2, "Ordem cancelada pelo SOLUTION", `${motivo}${vEst ? ` \xB7 estorno de R$ ${vEst.toFixed(2)} em dinheiro ${pg ? `descontado do caixa ${cx.get("codigo")}` : "pendente no caixa"}` : ""}`))
      });
      if (pg) tx.create(T15.collection("lancamentosCaixa").doc(), { caixaId: cx.id, lojaId: v.lojaId, tipo: "ESTORNO", forma: "DINHEIRO", valor: -vEst, vendaId: ref.id, protocolo: v.protocolo, comprovante: referencia, automatico: true, uid: p.uid, nome: quem2.nome, em: agora() });
      const msgC = !vEst ? "" : pg ? ` Devolva R$ ${vEst.toFixed(2)} em dinheiro ao cliente: o valor j\xE1 saiu do caixa ${cx.get("codigo")}.` : ` O estorno de R$ ${vEst.toFixed(2)} em dinheiro sai sozinho do caixa quando ele for aberto.`;
      notificar(tx, tid, "LOJA", "ORDEM_CANCELADA_ADM", `Ordem ${v.protocolo} cancelada pelo SOLUTION (${referencia}): ${motivo}. N\xE3o receba pagamento desta ordem.${msgC}`, ref.id, v.lojaId);
      if (v.vendedorUid) notificar(tx, tid, v.vendedorUid, "CANCELAMENTO", `Ordem ${v.protocolo} cancelada pelo SOLUTION: ${motivo}`, ref.id);
      tx.update(chRef, { msgs: FieldValue.arrayUnion({ de: "atendente", auto: true, t: `Ordem ${v.protocolo} cancelada (${motivo}). Os produtos voltaram ao estoque.${vEst ? ` Estorno de R$ ${vEst.toFixed(2)} em dinheiro ${pg ? "j\xE1 descontado do caixa da loja" : "sai do caixa da loja quando ele for aberto"}.` : ""}`, em: agora(), por: p.nome }), atualizadoEm: agora() });
      aP2.registrar({ operacao: "SOLUTION: cancelamento de ordem aberta", uid: p.uid, nome: p.nome, papel: p.papel, alvo: `${tid}/${v.protocolo}`, motivo, autorizacao: referencia, protocolo: v.protocolo });
      aT2.registrar({ operacao: "Ordem cancelada pelo SOLUTION", uid: p.uid, nome: quem2.nome, papel: "PLATAFORMA", loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo, autorizacao: referencia, antes: { status: v.status }, depois: { status: "CANCELADA", estorno: vEst } });
      aP2.fechar();
      aT2.fechar();
      return { protocolo: v.protocolo, valor: vEst, credito: vCred, pago: pg, caixa: pg ? cx.get("codigo") : null };
    }
    const creditos = (v.pagamentos || []).filter((x) => x.forma === "CREDITO_TROCA"), valorCredito = r2(creditos.reduce((a, x) => a + x.valor, 0));
    const valor = r2(v.total - valorCredito);
    const origem = v.trocaDe && valorCredito ? await tx.get(T15.collection("vendas").doc(v.trocaDe.id)) : null;
    const itensDev = (v.itens || []).map((i) => ({ itemId: i.itemId, qtd: i.qtd, defeituoso: false, itemTipo: i.itemTipo, semEstoque: i.semEstoque === true, codigo: i.codigo, descricao: i.descricao, valor: r2(i.total) }));
    const aps = await Promise.all(itensDev.filter((i) => i.itemTipo === "APARELHO").map((i) => tx.get(T15.collection("aparelhos").doc(i.itemId))));
    const sds = await Promise.all(itensDev.filter((i) => i.itemTipo === "ACESSORIO" && !i.semEstoque).map((i) => tx.get(T15.collection("saldos").doc(`${v.lojaId}_${i.itemId}`))));
    const aP = await prepararAuditoria(db, tx, "plataforma"), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    const base = { protocolo: v.protocolo, uid: p.uid, nome: quem2.nome, papel: quem2.papel, em: agora(), motivo: `Cancelada pelo SOLUTION (${referencia}): ${motivo}` };
    aps.forEach((ap) => {
      if (!ap.exists) return;
      const i = itensDev.find((x) => x.itemId === ap.id);
      tx.update(ap.ref, { status: "DISPONIVEL", lojaId: v.lojaId, lojaNome: v.lojaNome, venda: FieldValue.delete(), devolvidoEm: agora(), ultimaMovEm: agora() });
      tx.create(T15.collection("movimentacoes").doc(), { ...base, tipo: "DEVOLUCAO_VENDA", itemTipo: "APARELHO", itemId: ap.id, codigo: ap.get("codigo"), imei: ap.get("imei"), descricao: i.descricao, lojaId: v.lojaId, qtd: 1, statusAntes: "VENDIDO", statusDepois: "DISPONIVEL" });
    });
    itensDev.filter((i) => i.itemTipo === "ACESSORIO" && !i.semEstoque).forEach((i) => {
      const sd = sds.find((x) => x.id === `${v.lojaId}_${i.itemId}`), antes = sd.exists ? Number(sd.get("qtd")) || 0 : 0;
      tx.set(sd.ref, { lojaId: v.lojaId, acessorioId: i.itemId, codigo: i.codigo, qtd: antes + i.qtd, atualizadoEm: agora() }, { merge: true });
      tx.create(T15.collection("movimentacoes").doc(), { ...base, tipo: "DEVOLUCAO_VENDA", itemTipo: "ACESSORIO", itemId: i.itemId, codigo: i.codigo, descricao: i.descricao, lojaId: v.lojaId, qtd: i.qtd, saldoAntes: antes, saldoDepois: antes + i.qtd });
    });
    if (origem?.exists) tx.update(origem.ref, { creditoTrocaUsado: r2(Math.max(0, (origem.get("creditoTrocaUsado") || 0) - valorCredito)), historico: FieldValue.arrayUnion(evento(quem2, "Cr\xE9dito de troca devolvido", `${v.protocolo} cancelada: R$ ${valorCredito.toFixed(2)}`)) });
    const pago = Boolean(caixaOk && valor > 0);
    const estorno = valor > 0 ? { forma: "DINHEIRO", valor, status: pago ? "PAGO" : "PENDENTE_CAIXA", autorizadoPor: quem2.nome, autorizadoUid: p.uid, ...pago ? { pagoPor: "Autom\xE1tico (SOLUTION)", pagoEm: agora(), caixaId: cx.id, comprovante: referencia } : {} } : null;
    const dev = { id: String(Date.now()), tipo: "DEVOLUCAO", itens: itensDev, valor, motivo: base.motivo, por: quem2.nome, uid: p.uid, em: agora(), estorno, solution: { referencia, atendente: p.nome } };
    tx.update(ref, {
      status: "DEVOLVIDA",
      devolucoes: FieldValue.arrayUnion(dev),
      estornoPendente: Boolean(estorno && !pago),
      canceladaPeloSolution: { referencia, atendente: p.nome, motivo, em: agora() },
      atualizadoEm: agora(),
      historico: FieldValue.arrayUnion(evento(quem2, "Venda cancelada pelo SOLUTION", `${motivo} \xB7 estorno de R$ ${valor.toFixed(2)} em dinheiro ${pago ? `descontado do caixa ${cx.get("codigo")}` : "pendente no caixa"}`))
    });
    if (pago) tx.create(T15.collection("lancamentosCaixa").doc(), { caixaId: cx.id, lojaId: v.lojaId, tipo: "ESTORNO", forma: "DINHEIRO", valor: -valor, vendaId: ref.id, protocolo: v.protocolo, comprovante: referencia, automatico: true, uid: p.uid, nome: quem2.nome, em: agora() });
    const msgCaixa = !valor ? "" : pago ? ` Devolva R$ ${valor.toFixed(2)} em dinheiro ao cliente: o valor j\xE1 saiu do caixa ${cx.get("codigo")}.` : ` Estorno de R$ ${valor.toFixed(2)} em dinheiro pendente: pague no caixa ao abrir.`;
    notificar(tx, tid, "LOJA", "ESTORNO", `Venda ${v.protocolo} cancelada pelo SOLUTION (${referencia}): ${motivo}.${msgCaixa}`, ref.id, v.lojaId);
    notificar(tx, tid, "ADMIN", "CANCELAMENTO_ADMINISTRATIVO", `O SOLUTION cancelou a venda paga ${v.protocolo} (${referencia}) por ${motivo.toLowerCase()}. Produtos de volta ao estoque.${msgCaixa}`, ref.id);
    if (v.vendedorUid) notificar(tx, tid, v.vendedorUid, "CANCELAMENTO", `Venda ${v.protocolo} cancelada pelo SOLUTION: ${motivo}`, ref.id);
    tx.update(chRef, { msgs: FieldValue.arrayUnion({ de: "atendente", auto: true, t: `Venda ${v.protocolo} cancelada (${motivo}). Produtos voltaram ao estoque. ${valor ? `Estorno de R$ ${valor.toFixed(2)} em dinheiro ${pago ? "j\xE1 descontado do caixa da loja" : "pendente no caixa da loja"}.` : ""}`, em: agora(), por: p.nome }), atualizadoEm: agora() });
    aP.registrar({ operacao: "SOLUTION: cancelamento de venda paga", uid: p.uid, nome: p.nome, papel: p.papel, alvo: `${tid}/${v.protocolo}`, motivo, autorizacao: referencia, protocolo: v.protocolo });
    aT.registrar({ operacao: "Venda paga cancelada pelo SOLUTION", uid: p.uid, nome: quem2.nome, papel: "PLATAFORMA", loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo, autorizacao: referencia, antes: { status: "PAGA" }, depois: { status: "DEVOLVIDA", estorno: valor, forma: "DINHEIRO", caixa: pago ? cx.get("codigo") : "pendente" } });
    aP.fechar();
    aT.fechar();
    return { protocolo: v.protocolo, valor, credito: valorCredito, pago, caixa: pago ? cx.get("codigo") : null };
  });
});

// ../functions/src/caixaEntrada.ts
init_matriculas();
init_contexto();
init_comum();
init_auditoria();
init_cadeia();
init_valida();
init_perms();
var SENHA_CAIXA_PADRAO = "datacon123";
var T3 = (tid) => db.collection("tenants").doc(tid);
var ESPERA = 15 * 6e4;
var MAX_ERROS = 5;
var lojasDoCaixa = chamada("lojasDoCaixa", async (req) => {
  const cod = Number(String(req.data?.codigoEmpresa ?? "").replace(/\D/g, ""));
  const tid = cod > 1e3 && cod < 1e3 + 1e4 ? codigo("TENANT", cod - 1e3, 4) : String(req.data?.tenantId || "").slice(0, 60);
  if (!tid) throw erro("invalid-argument", "Digite o c\xF3digo da empresa.");
  const t = await T3(tid).get();
  if (!t.exists || t.get("situacao") !== "ATIVA") throw erro("not-found", "C\xF3digo da empresa n\xE3o encontrado, ou a empresa est\xE1 suspensa.");
  const l = await T3(tid).collection("lojas").where("situacao", "==", "ATIVA").get();
  return { tenantId: tid, empresa: String(t.get("nome") || ""), lojas: l.docs.map((d) => ({ lojaId: d.id, nome: String(d.get("nome") || ""), codigo: String(d.get("codigo") || "") })).sort((a, b) => a.codigo.localeCompare(b.codigo)) };
});
var entrarCaixa = chamada("entrarCaixa", async (req) => {
  const d = req.data || {}, tid = String(d.tenantId || "").slice(0, 60), lojaId = String(d.lojaId || "").slice(0, 60), senha = String(d.senha || "");
  if (!tid || !lojaId) throw erro("invalid-argument", "Escolha a loja.");
  let cpf = soDigitos(d.cpf);
  const mat = normMatricula(d.matricula || (soDigitos(d.cpf).length <= 8 ? d.cpf : ""));
  if (mat) {
    const m2 = await db.collection("matriculas").doc(mat).get();
    if (m2.exists && m2.get("tid") !== tid) {
      const u2 = await auth2.getUser(String(m2.get("uid"))).catch(() => null);
      if (u2?.customClaims?.plat) throw erro("failed-precondition", 'Admin Master: toque em "Entrar com login completo" e entre com o seu e-mail e senha. O caixa abre na Empresa de teste.');
      throw erro("permission-denied", 'Esta matr\xEDcula \xE9 de outra empresa. Toque em "Trocar a empresa" e escolha a empresa certa.');
    }
    if (!m2.exists) throw erro("permission-denied", "Matr\xEDcula ou senha do caixa incorretas.");
    const mb = await T3(tid).collection("membros").doc(String(m2.get("uid"))).get();
    cpf = soDigitos(mb.get("cpf") || "");
  }
  if (!cpfValido(cpf)) throw erro("invalid-argument", "CPF inv\xE1lido.");
  const tent = T3(tid).collection("tentativasCaixa").doc(sha256(cpf)), tn = await tent.get();
  if ((Number(tn.get("erros")) || 0) >= MAX_ERROS && agora() - (Number(tn.get("em")) || 0) < ESPERA) throw erro("resource-exhausted", "Muitas tentativas com este CPF. Aguarde 15 minutos.");
  const falhou = async (msg) => {
    const n = agora() - (Number(tn.get("em")) || 0) < ESPERA ? (Number(tn.get("erros")) || 0) + 1 : 1;
    await tent.set({ erros: n, em: agora() });
    return erro("permission-denied", msg);
  };
  const [t, loja, ix] = await Promise.all([T3(tid).get(), T3(tid).collection("lojas").doc(lojaId).get(), T3(tid).collection("cpfs").doc(cpf).get()]);
  if (!t.exists || t.get("situacao") !== "ATIVA") throw erro("permission-denied", "O ambiente desta empresa est\xE1 suspenso.");
  if (!loja.exists || loja.get("situacao") !== "ATIVA") throw erro("invalid-argument", "Loja inv\xE1lida ou inativa.");
  const hash = t.get("config.senhaCaixaHash");
  if (!(hash ? sha256(senha) === hash : senha === SENHA_CAIXA_PADRAO)) throw await falhou("CPF ou senha do caixa incorretos.");
  const uid = ix.exists ? String(ix.get("uid") || "") : "";
  if (!uid) throw await falhou(ix.exists ? "Este CPF ainda n\xE3o ativou o acesso: abra o link recebido por e-mail e crie a senha." : "CPF ou senha do caixa incorretos.");
  const m = await T3(tid).collection("membros").doc(uid).get();
  if (!m.exists || m.get("status") !== "ATIVO") throw await falhou("Acesso restrito ao sistema. Contate o gerente da loja.");
  const papel = String(m.get("papel")), ov = t.get("permissoes") || {};
  if (!pode(papel, "caixa.ver", ov)) throw await falhou("O seu perfil n\xE3o usa o caixa. Pe\xE7a a libera\xE7\xE3o ao administrador.");
  if (ESCOPO[papel] !== "todas" && !(m.get("lojas") || []).includes(lojaId)) throw await falhou("Voc\xEA n\xE3o trabalha nesta loja.");
  const u = await auth2.getUser(uid), cl = u.customClaims || {};
  if (u.disabled) throw await falhou("Acesso bloqueado. Fale com o administrador da empresa.");
  if (cl.plat) throw await falhou("Contas da plataforma n\xE3o operam caixa.");
  if (cl.exige2fa) throw erro("failed-precondition", 'Voc\xEA usa o c\xF3digo do autenticador: entre pelo login completo ("Entrar com login completo").');
  await auth2.setCustomUserClaims(uid, { tid });
  const token = await auth2.createCustomToken(uid, { caixaLoja: lojaId });
  await tent.delete().catch(() => null);
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${tid}`);
    a.registrar({ operacao: "Entrada no DATACON CAIXA (CPF e senha do caixa)", uid, nome: String(m.get("nome")), papel, loja: lojaId, alvo: String(loja.get("nome")) });
    a.fechar();
  });
  return { token, loja: { tenantId: tid, empresa: String(t.get("nome") || ""), lojaId, nome: String(loja.get("nome") || ""), codigo: String(loja.get("codigo") || "") } };
});

// ../functions/src/financeiro.ts
init_contexto();
init_comum();
init_auditoria();
init_valida();
init_vendas();
var col7 = (c, n) => c.tenantRef.collection(n);
var dataIso = (s) => {
  const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], 15) : null;
};
var MES = (t, n) => {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, Math.min(d.getUTCDate(), 28), 15);
};
var salvarTitulo = chamada("salvarTitulo", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, novo = !d.id;
  exigirPermissao(c, novo ? "financeiro.cadastrar" : "financeiro.alterar");
  const tipo = d.tipo === "RECEBER" ? "RECEBER" : "PAGAR", valor = r2(Number(d.valor) || 0), venc = dataIso(d.vencimento);
  const base = {
    tipo,
    descricao: texto(d.descricao, 150),
    categoria: texto(d.categoria, 60) || (tipo === "PAGAR" ? "Despesas" : "Receitas"),
    natureza: d.natureza === "FIXA" ? "FIXA" : "VARIAVEL",
    lojaId: d.lojaId ? String(d.lojaId) : null,
    fornecedorId: d.fornecedorId ? String(d.fornecedorId) : null,
    documento: texto(d.documento, 60) || null,
    observacao: texto(d.observacao, 300)
  };
  if (base.descricao.length < 3) throw erro("invalid-argument", "Informe a descri\xE7\xE3o.");
  if (!(valor > 0) || !venc) throw erro("invalid-argument", "Informe o valor e o vencimento.");
  if (base.lojaId) exigirLoja(c, base.lojaId);
  const parcelas = novo ? Math.max(1, Math.min(60, Math.floor(Number(d.parcelas) || 1))) : 1, recorrencia = novo && base.natureza === "FIXA" ? Math.max(1, Math.min(24, Math.floor(Number(d.repetirMeses) || 1))) : 1;
  return db.runTransaction(async (tx) => {
    const ant = novo ? null : await tx.get(col7(c, "titulos").doc(String(d.id)));
    if (ant && (!ant.exists || ant.get("status") !== "ABERTO")) throw erro("failed-precondition", "S\xF3 t\xEDtulo em aberto pode ser alterado.");
    if (ant && ant.get("origem") && ant.get("origem") !== "MANUAL") throw erro("failed-precondition", "T\xEDtulo gerado por venda: altere pela concilia\xE7\xE3o.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`), ids = [];
    if (ant) {
      tx.update(ant.ref, { ...base, valor, vencimento: venc, atualizadoEm: agora() });
      ids.push(ant.id);
    } else {
      const grupo = col7(c, "titulos").doc().id, n = parcelas * recorrencia, vParc = r2(valor / parcelas);
      for (let i = 0; i < n; i++) {
        const ref = col7(c, "titulos").doc(), parc = parcelas > 1 ? i % parcelas + 1 : null;
        tx.create(ref, { ...base, valor: parcelas > 1 && parc === parcelas ? r2(valor - vParc * (parcelas - 1)) : parcelas > 1 ? vParc : valor, vencimento: MES(venc, i), competencia: MES(venc, i), parcela: parc, parcelas: parcelas > 1 ? parcelas : null, grupo, status: "ABERTO", origem: "MANUAL", criadoEm: agora(), criadoPor: c.uid, criadoPorNome: c.nome });
        ids.push(ref.id);
      }
    }
    a.registrar({ operacao: ant ? "T\xEDtulo financeiro alterado" : `T\xEDtulo a ${tipo === "PAGAR" ? "pagar" : "receber"} lan\xE7ado`, uid: c.uid, nome: c.nome, papel: c.papel, loja: base.lojaId, alvo: ids[0], antes: ant?.data() || null, depois: { ...base, valor, vencimento: d.vencimento, parcelas, repetirMeses: recorrencia, titulos: ids.length } });
    a.fechar();
    return { ids };
  });
});
var baixarTitulo = chamada("baixarTitulo", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "financeiro.alterar");
  const data = dataIso(d.data) || agora(), juros = r2(Number(d.juros) || 0), desconto = r2(Number(d.desconto) || 0);
  return db.runTransaction(async (tx) => {
    const ref = col7(c, "titulos").doc(String(d.id || "")), t = await tx.get(ref);
    if (!t.exists || t.get("status") !== "ABERTO") throw erro("failed-precondition", "T\xEDtulo n\xE3o est\xE1 em aberto.");
    if (t.get("lojaId")) exigirLoja(c, t.get("lojaId"));
    const valorPago = r2(Number(d.valorPago) || r2(t.get("valor") + juros - desconto));
    if (!(valorPago > 0)) throw erro("invalid-argument", "Valor inv\xE1lido.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: t.get("tipo") === "PAGAR" ? "PAGO" : "RECEBIDO", valorPago, juros, desconto, pagoEm: data, formaBaixa: texto(d.forma, 30), contaBancaria: texto(d.conta, 60) || null, baixadoPor: c.nome, baixadoUid: c.uid, baixadoEm: agora() });
    a.registrar({ operacao: t.get("tipo") === "PAGAR" ? "Conta paga" : "Conta recebida", uid: c.uid, nome: c.nome, papel: c.papel, loja: t.get("lojaId"), alvo: ref.id, antes: { status: "ABERTO", valor: t.get("valor") }, depois: { valorPago, juros, desconto, data } });
    a.fechar();
    return { ok: true };
  });
});
var cancelarTitulo = chamada("cancelarTitulo", async (req) => {
  const c = await exigirEmpresa(req), motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, "financeiro.aprovar");
  if (motivo.length < 5) throw erro("invalid-argument", "Informe o motivo.");
  await db.runTransaction(async (tx) => {
    const ref = col7(c, "titulos").doc(String(req.data?.id || "")), t = await tx.get(ref);
    if (!t.exists || t.get("status") !== "ABERTO") throw erro("failed-precondition", "T\xEDtulo n\xE3o est\xE1 em aberto.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: "CANCELADO", motivoCancelamento: motivo, canceladoPor: c.nome, canceladoEm: agora() });
    a.registrar({ operacao: "T\xEDtulo cancelado", uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, motivo, antes: { valor: t.get("valor"), descricao: t.get("descricao") } });
    a.fechar();
  });
  return { ok: true };
});
var registrarAntecipacao = chamada("registrarAntecipacao", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "financeiro.aprovar");
  const ids = (Array.isArray(d.ids) ? d.ids : []).map(String).slice(0, 200), recebido = r2(Number(d.valorRecebido) || 0), data = dataIso(d.data) || agora();
  if (!ids.length || !(recebido > 0)) throw erro("invalid-argument", "Escolha os receb\xEDveis e informe o valor recebido.");
  return db.runTransaction(async (tx) => {
    const ts = await tx.getAll(...ids.map((i) => col7(c, "titulos").doc(i)));
    for (const t of ts) if (!t.exists || t.get("status") !== "ABERTO" || t.get("tipo") !== "RECEBER" || !["ADQUIRENTE", "FINANCIAMENTO"].includes(t.get("origem"))) throw erro("failed-precondition", "S\xF3 receb\xEDveis de cart\xE3o ou financiamento em aberto podem ser antecipados.");
    const total2 = r2(ts.reduce((s, t) => s + t.get("valor"), 0)), custo = r2(total2 - recebido);
    if (custo < 0) throw erro("invalid-argument", "O valor recebido \xE9 maior que o total dos receb\xEDveis.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`), ref = col7(c, "titulos").doc();
    ts.forEach((t) => tx.update(t.ref, { status: "RECEBIDO", valorPago: r2(t.get("valor") * recebido / total2), pagoEm: data, antecipacao: { grupo: ref.id, instituicao: texto(d.instituicao, 60), custo: r2(t.get("valor") * custo / total2) }, baixadoPor: c.nome, baixadoEm: agora() }));
    if (custo > 0) tx.create(ref, { tipo: "PAGAR", descricao: `Custo de antecipa\xE7\xE3o (${ts.length} receb\xEDveis)`, categoria: "Taxas financeiras", natureza: "VARIAVEL", lojaId: null, valor: custo, vencimento: data, competencia: data, status: "PAGO", valorPago: custo, pagoEm: data, origem: "ANTECIPACAO", criadoEm: agora(), criadoPor: c.uid });
    a.registrar({ operacao: "Antecipa\xE7\xE3o de receb\xEDveis", uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, depois: { titulos: ids.length, total: total2, recebido, custo } });
    a.fechar();
    return { total: total2, recebido, custo };
  });
});
var fluxoCaixa = chamada("fluxoCaixa", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "financeiro.ver");
  const de = dataIso(req.data?.de) || agora() - 30 * 864e5, ate = (dataIso(req.data?.ate) || agora() + 60 * 864e5) + 864e5, lojaId = req.data?.lojaId ? String(req.data.lojaId) : null;
  const okLoja = (l) => !lojaId || l === lojaId;
  const movs = [];
  const pagos = await col7(c, "titulos").where("pagoEm", ">=", de).where("pagoEm", "<", ate).get();
  pagos.docs.filter((t) => okLoja(t.get("lojaId")) && ["PAGO", "RECEBIDO"].includes(t.get("status"))).forEach((t) => movs.push({ data: t.get("pagoEm"), valor: (t.get("tipo") === "PAGAR" ? -1 : 1) * t.get("valorPago"), realizado: true }));
  const abertos = await col7(c, "titulos").where("status", "==", "ABERTO").where("vencimento", "<", ate).get();
  const hoje2 = agora();
  let vencidosPagar = 0, vencidosReceber = 0;
  abertos.docs.filter((t) => okLoja(t.get("lojaId"))).forEach((t) => {
    const v = t.get("vencimento"), val = (t.get("tipo") === "PAGAR" ? -1 : 1) * t.get("valor");
    if (v < hoje2) {
      if (val < 0) vencidosPagar -= val;
      else vencidosReceber += val;
    }
    movs.push({ data: Math.max(v, hoje2), valor: val, realizado: false });
  });
  const lanc = await col7(c, "lancamentosCaixa").where("em", ">=", de).where("em", "<", ate).get();
  lanc.docs.filter((l) => okLoja(l.get("lojaId")) && ["DINHEIRO", "PIX"].includes(l.get("forma")) && ["RECEBIMENTO", "ESTORNO"].includes(l.get("tipo"))).forEach((l) => movs.push({ data: l.get("em"), valor: l.get("valor"), realizado: true }));
  const proj = (dias) => r2(abertos.docs.filter((t) => okLoja(t.get("lojaId")) && t.get("vencimento") <= hoje2 + dias * 864e5).reduce((s, t) => s + (t.get("tipo") === "PAGAR" ? -1 : 1) * t.get("valor"), 0));
  return { dias: fluxo(movs.filter((m) => m.data >= de)), projecao: { d30: proj(30), d60: proj(60), d90: proj(90) }, vencidos: { pagar: r2(vencidosPagar), receber: r2(vencidosReceber) } };
});
var salvarTaxas = chamada("salvarTaxas", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "financeiro.aprovar");
  const n = (v, max = 30) => Math.max(0, Math.min(max, Number(v) || 0));
  const par = {};
  for (let i = 2; i <= 18; i++) if (d.creditoParcelado?.[String(i)] !== void 0 && d.creditoParcelado[String(i)] !== "") par[String(i)] = n(d.creditoParcelado[String(i)]);
  const taxas = { debito: n(d.debito), creditoVista: n(d.creditoVista), creditoParcelado: par, financiamento: n(d.financiamento), prazoDebitoDias: n(d.prazoDebitoDias, 60), prazoCreditoDias: n(d.prazoCreditoDias, 60), prazoFinanciamentoDias: n(d.prazoFinanciamentoDias, 120) };
  await db.runTransaction(async (tx) => {
    const t = await tx.get(c.tenantRef), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(c.tenantRef, { "config.taxas": taxas });
    a.registrar({ operacao: "Taxas de cart\xE3o e prazos alterados", uid: c.uid, nome: c.nome, papel: c.papel, antes: t.get("config.taxas") || null, depois: taxas });
    a.fechar();
  });
  return { ok: true };
});

// ../functions/src/conciliacao.ts
init_contexto();
init_comum();
init_auditoria();
init_valida();
var col8 = (c, n) => c.tenantRef.collection(n);
var DIA2 = 864e5;
var importarArquivoConciliacao = chamada("importarArquivoConciliacao", async (req) => {
  const c = await exigirEmpresa(req), tipo = req.data?.tipo === "BANCO" ? "BANCO" : "ADQUIRENTE", conteudo = String(req.data?.conteudo || ""), nome = texto(req.data?.nome, 120);
  exigirPermissao(c, "financeiro.cadastrar");
  if (conteudo.length > 3e6) throw erro("invalid-argument", "Arquivo grande demais (m\xE1ximo 3 MB). Divida por per\xEDodo.");
  const linhas = tipo === "BANCO" ? lerOfx(conteudo) : lerAdquirente(conteudo);
  if (!linhas.length) throw erro("invalid-argument", tipo === "BANCO" ? "Nenhum lan\xE7amento encontrado: envie o extrato em OFX." : "Nenhuma venda encontrada: o CSV precisa das colunas data, nsu, autorizacao, valor_bruto, taxa, valor_liquido, parcelas e bandeira.");
  const ref = col8(c, "importacoes").doc(), datas = linhas.map((l) => l.data);
  for (let i = 0; i < linhas.length; i += 400) {
    const b = db.batch();
    linhas.slice(i, i + 400).forEach((l, k) => b.set(ref.collection("linhas").doc(String(i + k).padStart(6, "0")), { ...l, tipo }));
    await b.commit();
  }
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.create(ref, { tipo, nome, linhas: linhas.length, de: Math.min(...datas), ate: Math.max(...datas), por: c.nome, uid: c.uid, em: agora() });
    a.registrar({ operacao: `Arquivo de concilia\xE7\xE3o importado (${tipo === "BANCO" ? "banco" : "adquirente"})`, uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, depois: { nome, linhas: linhas.length } });
    a.fechar();
  });
  return { id: ref.id, linhas: linhas.length };
});
var executarConciliacao = chamada("executarConciliacao", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "financeiro.alterar");
  const de = Number(req.data?.de) || agora() - 30 * DIA2, ate = Number(req.data?.ate) || agora();
  const vendas2 = (await col8(c, "vendas").where("pagaEm", ">=", de).where("pagaEm", "<=", ate).get()).docs;
  const imps = (await col8(c, "importacoes").where("ate", ">=", de - 3 * DIA2).get()).docs.filter((i) => i.get("de") <= ate + 35 * DIA2);
  const adq = [], ext = [];
  for (const i of imps) (await i.ref.collection("linhas").get()).docs.forEach((l) => (i.get("tipo") === "BANCO" ? ext : adq).push(l.data()));
  const pagamentos = [];
  for (const v of vendas2) for (const p of v.get("pagamentos") || []) if (["DEBITO", "CREDITO", "PIX"].includes(p.forma) && !p.conciliadoManual) pagamentos.push({ chave: `${v.id}#${p.id}`, forma: p.forma, valor: p.valor, em: p.em, nsu: p.nsu, autorizacao: p.autorizacao, txid: p.txid });
  const r = conciliar(pagamentos, adq, ext), porChave = Object.fromEntries(r.resultados.map((x) => [x.chave, x]));
  const fiscalAtivo = Boolean((await c.tenantRef.get()).get("config.fiscal.habilitado"));
  const caixasFechados = new Set((await col8(c, "caixas").where("status", "==", "FECHADO").where("fechadoEm", ">=", de - DIA2).get()).docs.map((x) => x.id));
  const recebFin = new Set((await col8(c, "titulos").where("origem", "==", "FINANCIAMENTO").where("status", "==", "RECEBIDO").get()).docs.map((t) => `${t.get("vendaId")}#${t.get("pagamentoId")}`));
  let conciliadas = 0, pendentes = 0;
  for (let i = 0; i < vendas2.length; i += 200) {
    const b = db.batch();
    for (const v of vendas2.slice(i, i + 200)) {
      const etapas = { venda: v.get("status") === "PAGA" || String(v.get("status")).startsWith("DEVOLVIDA") ? "OK" : "PENDENTE" };
      const pags = (v.get("pagamentos") || []).map((p) => {
        const k = `${v.id}#${p.id}`, x = porChave[k];
        let sit = p.conciliadoManual ? "CONCILIADO" : "PENDENTE", det = "";
        if (p.forma === "DINHEIRO") sit = caixasFechados.has(p.caixaId) ? "CONCILIADO" : "PENDENTE", det = sit === "PENDENTE" ? "Caixa ainda n\xE3o fechado" : "";
        else if (p.forma === "FINANCIAMENTO") sit = recebFin.has(k) ? "CONCILIADO" : "PENDENTE", det = sit === "PENDENTE" ? "Repasse do parceiro n\xE3o recebido" : "";
        else if (p.forma === "CREDITO_TROCA") sit = "CONCILIADO";
        else if (x && !p.conciliadoManual) {
          sit = x.situacao;
          det = x.detalhe || "";
        }
        return { ...p, conciliado: sit === "CONCILIADO", conciliacao: { situacao: sit, detalhe: det || null, origem: x?.origem || null, taxaReal: x?.taxa ?? null, liquidoReal: x?.liquido ?? null, em: agora() } };
      });
      etapas.pagamentos = pags.every((p) => p.conciliado) ? "OK" : "PENDENTE";
      etapas.caixa = pags.filter((p) => p.caixaId).every((p) => caixasFechados.has(p.caixaId)) ? "OK" : "PENDENTE";
      etapas.notaFiscal = !fiscalAtivo ? "NAO_APLICAVEL" : v.get("notaFiscal.status") === "AUTORIZADA" ? "OK" : "PENDENTE";
      const ok = Object.values(etapas).every((e) => e === "OK" || e === "NAO_APLICAVEL");
      ok ? conciliadas++ : pendentes++;
      b.update(v.ref, { pagamentos: pags, conciliacao: { situacao: ok ? "CONCILIADA" : "PENDENTE", etapas, em: agora() } });
    }
    await b.commit();
  }
  const ref = col8(c, "conciliacoes").doc();
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.create(ref, { de, ate, vendas: vendas2.length, conciliadas, pendentes, resultados: r.resultados.slice(0, 2e3), duplicados: r.duplicados, semVenda: r.semVenda.slice(0, 500), arquivos: imps.map((i) => i.get("nome")), por: c.nome, em: agora() });
    a.registrar({ operacao: "Concilia\xE7\xE3o executada", uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, depois: { vendas: vendas2.length, conciliadas, pendentes, duplicados: r.duplicados.length, semVenda: r.semVenda.length } });
    a.fechar();
  });
  return { id: ref.id, vendas: vendas2.length, conciliadas, pendentes, duplicados: r.duplicados, semVenda: r.semVenda.length };
});
var confirmarConciliacao = chamada("confirmarConciliacao", async (req) => {
  const c = await exigirEmpresa(req), just = texto(req.data?.justificativa, 300);
  exigirPermissao(c, "financeiro.aprovar");
  if (just.length < 5) throw erro("invalid-argument", "Informe a justificativa (ex.: conferido no extrato do dia).");
  await db.runTransaction(async (tx) => {
    const ref = col8(c, "vendas").doc(String(req.data?.vendaId || "")), v = await tx.get(ref);
    if (!v.exists) throw erro("not-found", "Venda n\xE3o encontrada.");
    const pags = (v.get("pagamentos") || []).map((p) => p.id === String(req.data?.pagamentoId) ? { ...p, conciliado: true, conciliadoManual: { por: c.nome, uid: c.uid, em: agora(), justificativa: just } } : p);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { pagamentos: pags });
    a.registrar({ operacao: "Pagamento conciliado manualmente", uid: c.uid, nome: c.nome, papel: c.papel, loja: v.get("lojaId"), alvo: v.get("protocolo"), protocolo: v.get("protocolo"), motivo: just });
    a.fechar();
  });
  return { ok: true };
});

// ../functions/src/fiscal.ts
init_firestore();
init_contexto();
init_comum();
init_auditoria();
init_cifra();
init_valida();

// ../functions/src/lib/nfce.ts
init_vendas();
var FORMA = { DINHEIRO: "01", CREDITO: "03", DEBITO: "04", PIX: "17", FINANCIAMENTO: "99", CREDITO_TROCA: "99" };
function montarNfce(v, cnpjEmitente, cfg, fiscalItens, cpfDestinatario) {
  const itens = v.itens.map((i, n) => {
    const fx = fiscalItens[i.itemId] || {}, tipo = i.itemTipo === "APARELHO" ? "APARELHO" : fx.tipo || "OUTRO";
    const bruto = r2(i.precoUnit * i.qtd);
    const rateio = v.descontoGeral ? r2(v.descontoGeral * (bruto - (i.desconto || 0)) / Math.max(0.01, v.subtotal - v.itens.reduce((s, x) => s + (x.desconto || 0), 0))) : 0;
    const item = {
      numero_item: n + 1,
      codigo_produto: i.codigo,
      descricao: (i.descricao + (i.imei ? ` IMEI ${i.imei}` : "")).slice(0, 120),
      codigo_ncm: (fx.ncm || cfg.ncm[tipo] || "").replace(/\D/g, ""),
      cfop: fx.cfop || cfg.cfopPadrao,
      unidade_comercial: "UN",
      unidade_tributavel: "UN",
      quantidade_comercial: i.qtd,
      quantidade_tributavel: i.qtd,
      valor_unitario_comercial: i.precoUnit,
      valor_unitario_tributavel: i.precoUnit,
      valor_bruto: bruto,
      valor_desconto: r2((i.desconto || 0) + rateio),
      icms_origem: cfg.origem ?? "0",
      pis_situacao_tributaria: cfg.pisCst || (cfg.regime === "SIMPLES" ? "49" : "01"),
      cofins_situacao_tributaria: cfg.cofinsCst || (cfg.regime === "SIMPLES" ? "49" : "01")
    };
    if (fx.cest) item.cest = fx.cest;
    if (cfg.regime === "SIMPLES") item.icms_situacao_tributaria = cfg.csosnPadrao || "102";
    else {
      item.icms_situacao_tributaria = cfg.cstIcmsPadrao || "00";
      item.icms_modalidade_base_calculo = "3";
      item.icms_base_calculo = r2(bruto - Number(item.valor_desconto));
      item.icms_aliquota = cfg.aliquotaIcms || 0;
      item.icms_valor = r2(Number(item.icms_base_calculo) * (cfg.aliquotaIcms || 0) / 100);
    }
    return item;
  });
  const somaDesc = r2(itens.reduce((s, i) => s + i.valor_desconto, 0));
  if (itens.length && Math.abs(somaDesc - v.descontoTotal) >= 0.01) itens[itens.length - 1].valor_desconto = r2(itens[itens.length - 1].valor_desconto + v.descontoTotal - somaDesc);
  const pags = (v.pagamentos || []).map((p) => ({ forma_pagamento: FORMA[p.forma] || "99", valor_pagamento: p.valor, ...["CREDITO", "DEBITO"].includes(p.forma) ? { tipo_integracao: 2 } : {}, ...FORMA[p.forma] === "99" ? { descricao_pagamento: p.forma === "FINANCIAMENTO" ? `Financiamento ${p.parceiro || ""}`.trim() : "Cr\xE9dito de troca" } : {} }));
  const troco = r2((v.pagamentos || []).reduce((s, p) => s + (p.troco || 0), 0));
  if (troco) {
    const d = pags.find((p) => p.forma_pagamento === "01");
    if (d) d.valor_pagamento = r2(d.valor_pagamento + troco);
  }
  return {
    natureza_operacao: "Venda ao consumidor",
    data_emissao: (/* @__PURE__ */ new Date()).toISOString(),
    presenca_comprador: 1,
    consumidor_final: 1,
    modalidade_frete: 9,
    local_destino: 1,
    cnpj_emitente: cnpjEmitente.replace(/\D/g, ""),
    ...cpfDestinatario ? { cpf_destinatario: cpfDestinatario.replace(/\D/g, "") } : {},
    items: itens,
    formas_pagamento: pags,
    ...troco ? { valor_troco: troco } : {}
  };
}
function validarNfce(n) {
  for (const i of n.items) {
    if (!/^\d{8}$/.test(i.codigo_ncm)) return `Item ${i.numero_item}: NCM n\xE3o configurado (8 d\xEDgitos).`;
    if (!/^\d{4}$/.test(i.cfop)) return `Item ${i.numero_item}: CFOP inv\xE1lido.`;
  }
  if (!n.formas_pagamento.length) return "Venda sem pagamento confirmado.";
  if (!/^\d{14}$/.test(n.cnpj_emitente)) return "A loja n\xE3o tem CNPJ de emitente configurado.";
  return null;
}

// ../functions/src/fiscal.ts
init_chaves();
var URL_FOCUS = { homologacao: "https://homologacao.focusnfe.com.br", producao: "https://api.focusnfe.com.br" };
var metaFiscal = (c) => c.tenantRef.collection("meta").doc("fiscal");
var salvarConfigFiscal = chamada("salvarConfigFiscal", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "configuracoes.alterar");
  const ambiente = d.ambiente === "producao" ? "producao" : "homologacao";
  const cfg = {
    regime: d.regime === "NORMAL" ? "NORMAL" : "SIMPLES",
    cfopPadrao: soDigitos(d.cfopPadrao) || "5102",
    csosnPadrao: soDigitos(d.csosnPadrao) || "102",
    cstIcmsPadrao: soDigitos(d.cstIcmsPadrao) || "00",
    aliquotaIcms: Math.max(0, Math.min(40, Number(d.aliquotaIcms) || 0)),
    pisCst: soDigitos(d.pisCst) || void 0,
    cofinsCst: soDigitos(d.cofinsCst) || void 0,
    origem: soDigitos(d.origem) || "0",
    ncm: { APARELHO: soDigitos(d.ncm?.APARELHO), CAPA: soDigitos(d.ncm?.CAPA), PELICULA: soDigitos(d.ncm?.PELICULA), OUTRO: soDigitos(d.ncm?.OUTRO) }
  };
  for (const [k2, v] of Object.entries(cfg.ncm)) if (v && v.length !== 8) throw erro("invalid-argument", `NCM de ${k2.toLowerCase()} precisa ter 8 d\xEDgitos.`);
  const habilitado = d.habilitado === true, token = String(d.token || "").trim();
  const k = await chaveDaEmpresa(c.tid);
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(metaFiscal(c));
    if (habilitado && !token && !ant.get("token")) throw erro("invalid-argument", "Informe o token da conta da empresa no provedor fiscal.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(metaFiscal(c), { provedor: "FOCUS", ambiente, cfg, ...token ? { token: cifrar(k, token) } : {}, atualizadoEm: agora() }, { merge: true });
    tx.update(c.tenantRef, { "config.fiscal": { habilitado, ambiente, provedor: "FOCUS", cfg } });
    a.registrar({ operacao: "Configura\xE7\xE3o fiscal (NFC-e) alterada", uid: c.uid, nome: c.nome, papel: c.papel, depois: { habilitado, ambiente, regime: cfg.regime, cfopPadrao: cfg.cfopPadrao, tokenAlterado: Boolean(token) } });
    a.fechar();
  });
  return { ok: true };
});
async function chamarFocus(c, metodo, caminho2, corpo) {
  const m = await metaFiscal(c).get();
  if (!m.exists || !m.get("token")) throw erro("failed-precondition", "Emiss\xE3o de NFC-e n\xE3o configurada: informe o token do provedor fiscal em Configura\xE7\xF5es.");
  const token = decifrar(await chaveDaEmpresa(c.tid), m.get("token")), base = URL_FOCUS[m.get("ambiente") || "homologacao"];
  let r;
  try {
    r = await fetch(base + caminho2, { method: metodo, headers: { Authorization: "Basic " + Buffer.from(token + ":").toString("base64"), "Content-Type": "application/json" }, body: corpo ? JSON.stringify(corpo) : void 0, signal: AbortSignal.timeout(25e3) });
  } catch {
    throw erro("failed-precondition", "O provedor fiscal n\xE3o respondeu. A nota fica pendente: tente de novo em instantes.");
  }
  const json2 = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403) throw erro("failed-precondition", "O provedor fiscal recusou o token da empresa. Confira a configura\xE7\xE3o.");
  return { http: r.status, json: json2, base, ambiente: m.get("ambiente") };
}
var situacao = (s) => ({ autorizado: "AUTORIZADA", cancelado: "CANCELADA", erro_autorizacao: "REJEITADA", denegado: "DENEGADA", processando_autorizacao: "PROCESSANDO" })[s] || "PROCESSANDO";
function dadosNota(json2, base, ref) {
  const url = (p) => p ? p.startsWith("http") ? p : base + p : null;
  return { ref, status: situacao(json2.status), statusProvedor: json2.status || null, statusSefaz: json2.status_sefaz || null, mensagem: json2.mensagem_sefaz || json2.mensagem || null, chave: json2.chave_nfe || null, numero: json2.numero || null, serie: json2.serie || null, xmlUrl: url(json2.caminho_xml_nota_fiscal), danfeUrl: url(json2.caminho_danfe), qrcodeUrl: json2.qrcode_url || null, consultaUrl: json2.url_consulta_nf || null, erros: json2.erros || null, atualizadaEm: agora() };
}
var emitirNfce = chamada("emitirNfce", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "caixa.receber");
  const vRef = c.tenantRef.collection("vendas").doc(String(req.data?.vendaId || "")), v = (await vRef.get()).data();
  if (!v) throw erro("not-found", "Venda n\xE3o encontrada.");
  if (v.status !== "PAGA") throw erro("failed-precondition", "A NFC-e \xE9 emitida depois da venda paga.");
  if (["AUTORIZADA", "PROCESSANDO"].includes(v.notaFiscal?.status)) throw erro("failed-precondition", "Esta venda j\xE1 tem nota emitida ou em processamento.");
  const [t, loja, m] = await Promise.all([c.tenantRef.get(), c.tenantRef.collection("lojas").doc(v.lojaId).get(), metaFiscal(c).get()]);
  if (!t.get("config.fiscal.habilitado")) throw erro("failed-precondition", "A emiss\xE3o de NFC-e est\xE1 desligada nesta empresa.");
  const fiscalItens = {};
  for (const i of v.itens) {
    const p = await c.tenantRef.collection(i.itemTipo === "APARELHO" ? "aparelhos" : "acessorios").doc(i.itemId).get();
    fiscalItens[i.itemId] = { ncm: p.get("ncm"), cest: p.get("cest"), cfop: p.get("cfop"), tipo: p.get("tipo") };
  }
  let cpf = null;
  if (v.clienteId && req.data?.cpfNaNota !== false) {
    const cl = await c.tenantRef.collection("clientes").doc(v.clienteId).get();
    if (cl.exists && !cl.get("anonimizado")) cpf = decifrar(await chaveDaEmpresa(c.tid), cl.get("dados")).cpf;
  }
  const nota = montarNfce(v, String(loja.get("cnpj") || ""), m.get("cfg"), fiscalItens, cpf), inv = validarNfce(nota);
  if (inv) throw erro("failed-precondition", inv);
  const tentativa = (v.notaFiscal?.tentativas || 0) + 1, ref = `${c.tid}-${v.protocolo}-${tentativa}`;
  await vRef.update({ notaFiscal: { status: "PROCESSANDO", ref, tentativas: tentativa, atualizadaEm: agora() } });
  const r = await chamarFocus(c, "POST", `/v2/nfce?ref=${encodeURIComponent(ref)}`, nota);
  const dados = { ...dadosNota(r.json, r.base, ref), tentativas: tentativa, ambiente: r.ambiente };
  if (r.http >= 400 && !r.json.status) Object.assign(dados, { status: "REJEITADA", mensagem: r.json.mensagem || `Erro ${r.http} no provedor` });
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(vRef, { notaFiscal: dados, historico: FieldValue.arrayUnion({ evento: `NFC-e: ${dados.status.toLowerCase()}`, em: agora(), uid: c.uid, por: c.nome, obs: dados.mensagem }) });
    a.registrar({ operacao: `Emiss\xE3o de NFC-e: ${dados.status}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, depois: { chave: dados.chave, numero: dados.numero, mensagem: dados.mensagem, ambiente: r.ambiente } });
    a.fechar();
  });
  return dados;
});
var consultarNfce = chamada("consultarNfce", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "vendas.ver");
  const vRef = c.tenantRef.collection("vendas").doc(String(req.data?.vendaId || "")), v = (await vRef.get()).data();
  if (!v?.notaFiscal?.ref) throw erro("failed-precondition", "Esta venda n\xE3o tem NFC-e.");
  const r = await chamarFocus(c, "GET", `/v2/nfce/${encodeURIComponent(v.notaFiscal.ref)}?completa=0`);
  const dados = { ...v.notaFiscal, ...dadosNota(r.json, r.base, v.notaFiscal.ref) };
  await vRef.update({ notaFiscal: dados });
  return dados;
});
var cancelarNfce = chamada("cancelarNfce", async (req) => {
  const c = await exigirEmpresa(req), just = texto(req.data?.justificativa, 255);
  exigirPermissao(c, "devolucoes.aprovar");
  if (just.length < 15) throw erro("invalid-argument", "A justificativa do cancelamento fiscal precisa ter ao menos 15 caracteres.");
  const vRef = c.tenantRef.collection("vendas").doc(String(req.data?.vendaId || "")), v = (await vRef.get()).data();
  if (v?.notaFiscal?.status !== "AUTORIZADA") throw erro("failed-precondition", "S\xF3 nota autorizada pode ser cancelada.");
  const r = await chamarFocus(c, "DELETE", `/v2/nfce/${encodeURIComponent(v.notaFiscal.ref)}`, { justificativa: just });
  const dados = { ...v.notaFiscal, ...dadosNota(r.json, r.base, v.notaFiscal.ref), justificativaCancelamento: just };
  if (r.json.status !== "cancelado") dados.status = "AUTORIZADA", dados.mensagem = r.json.mensagem_sefaz || r.json.mensagem || "Cancelamento recusado pela SEFAZ (prazo ou situa\xE7\xE3o).";
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(vRef, { notaFiscal: dados, historico: FieldValue.arrayUnion({ evento: dados.status === "CANCELADA" ? "NFC-e cancelada" : "Cancelamento da NFC-e recusado", em: agora(), uid: c.uid, por: c.nome, obs: just }) });
    a.registrar({ operacao: dados.status === "CANCELADA" ? "NFC-e cancelada" : "Cancelamento de NFC-e recusado", uid: c.uid, nome: c.nome, papel: c.papel, loja: v.lojaId, alvo: v.protocolo, protocolo: v.protocolo, motivo: just, depois: { mensagem: dados.mensagem } });
    a.fechar();
  });
  return dados;
});

// ../functions/src/compras.ts
init_firestore();
init_contexto();
init_comum();
init_auditoria();
init_valida();
init_vendas();
var col9 = (c, n) => c.tenantRef.collection(n);
var ev = (c, e, obs) => ({ evento: e, em: agora(), uid: c.uid, por: c.nome, obs: obs || null });
var dataIso2 = (s) => {
  const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], 15) : null;
};
var criarPedidoCompra = chamada("criarPedidoCompra", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "compras.cadastrar");
  const lojaId = String(d.lojaId || "");
  exigirLoja(c, lojaId);
  const [loja, forn] = await Promise.all([col9(c, "lojas").doc(lojaId).get(), fornecedorDe(c, d.fornecedorId)]);
  if (!loja.exists || loja.get("situacao") !== "ATIVA") throw erro("invalid-argument", "Loja inv\xE1lida.");
  if (!forn.fornecedorId) throw erro("invalid-argument", "Escolha o fornecedor.");
  const linhas = [];
  for (const i of (Array.isArray(d.itens) ? d.itens : []).slice(0, 50)) {
    const qtd = Math.floor(Number(i?.qtd)), preco = r2(Number(i?.preco) || 0);
    if (!(qtd >= 1 && qtd <= 1e4) || !(preco >= 0)) throw erro("invalid-argument", "Quantidade ou pre\xE7o inv\xE1lido.");
    if (i?.tipo === "ACESSORIO") {
      const ac = await col9(c, "acessorios").doc(String(i.acessorioId || "")).get();
      if (!ac.exists) throw erro("invalid-argument", "Produto n\xE3o encontrado.");
      linhas.push({ tipo: "ACESSORIO", acessorioId: ac.id, codigo: ac.get("codigo"), descricao: ac.get("descricao") || `${ac.get("tipoProduto") || ""} ${ac.get("modeloCompativel") || ""}`.trim(), qtd, preco, recebido: 0 });
    } else {
      const marca = texto(i?.marca, 40), modelo2 = texto(i?.modelo, 80), precoVenda = r2(Number(i?.precoVenda) || 0);
      if (!marca || !modelo2) throw erro("invalid-argument", "Informe marca e modelo dos aparelhos.");
      linhas.push({ tipo: "APARELHO", marca, modelo: modelo2, capacidade: texto(i?.capacidade, 20), cor: texto(i?.cor, 40), descricao: `${marca} ${modelo2} ${texto(i?.capacidade, 20)} ${texto(i?.cor, 40)}`.trim(), qtd, preco, precoVenda, recebido: 0 });
    }
  }
  if (!linhas.length) throw erro("invalid-argument", "Informe os itens do pedido.");
  const cond = { parcelas: Math.max(1, Math.min(12, Math.floor(Number(d.condicaoPagamento?.parcelas) || 1))), primeiroVencimentoDias: Math.max(0, Math.min(180, Math.floor(Number(d.condicaoPagamento?.primeiroVencimentoDias) || 30))), intervaloDias: Math.max(1, Math.min(90, Math.floor(Number(d.condicaoPagamento?.intervaloDias) || 30))) };
  const total2 = r2(linhas.reduce((s, l) => s + l.qtd * l.preco, 0)), ref = col9(c, "pedidosCompra").doc();
  return db.runTransaction(async (tx) => {
    const ct = await tx.get(col9(c, "meta").doc("contadores")), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const n = (Number(ct.get("PC")) || 0) + 1, cod = codigo("PC", n, 6);
    tx.set(col9(c, "meta").doc("contadores"), { PC: n }, { merge: true });
    tx.create(ref, { codigo: cod, ...forn, lojaId, lojaNome: loja.get("nome"), linhas, total: total2, condicaoPagamento: cond, previsaoEntrega: dataIso2(d.previsaoEntrega), obs: texto(d.obs, 300), status: "SOLICITADO", solicitadoPor: c.uid, solicitadoPorNome: c.nome, criadoEm: agora(), atualizadoEm: agora(), recebimentos: [], historico: [ev(c, "Pedido solicitado")] });
    notificar(tx, c.tid, "ADMIN", "COMPRA", `Pedido de compra ${cod} (${forn.fornecedorNome}, R$ ${total2.toFixed(2)}) aguardando aprova\xE7\xE3o.`, ref.id);
    a.registrar({ operacao: "Pedido de compra solicitado", uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: cod, depois: { fornecedor: forn.fornecedorNome, total: total2, linhas: linhas.map((l) => `${l.qtd}x ${l.descricao} a ${l.preco}`) } });
    a.fechar();
    return { id: ref.id, codigo: cod, total: total2 };
  });
});
async function mudar2(req, perm, de, para, rotulo, exigeMotivo) {
  const c = await exigirEmpresa(req), aprovar = req.data?.aprovar !== false, motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, perm);
  if (exigeMotivo(aprovar) && motivo.length < 5) throw erro("invalid-argument", "Informe o motivo.");
  await db.runTransaction(async (tx) => {
    const ref = col9(c, "pedidosCompra").doc(String(req.data?.id || "")), p = await tx.get(ref);
    if (!p.exists) throw erro("not-found", "Pedido n\xE3o encontrado.");
    exigLojaOuTodas(c, p.get("lojaId"));
    if (!de.includes(p.get("status"))) throw erro("failed-precondition", `O pedido est\xE1 ${p.get("status")}.`);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: para(aprovar), atualizadoEm: agora(), ...perm === "compras.aprovar" ? { aprovadoPor: c.nome, aprovadoUid: c.uid } : {}, historico: FieldValue.arrayUnion(ev(c, rotulo(aprovar), motivo)) });
    notificar(tx, c.tid, p.get("solicitadoPor"), "COMPRA", `Pedido ${p.get("codigo")}: ${rotulo(aprovar).toLowerCase()}${motivo ? " (" + motivo + ")" : ""}.`, ref.id);
    a.registrar({ operacao: `Pedido de compra: ${rotulo(aprovar).toLowerCase()}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: p.get("lojaId"), alvo: p.get("codigo"), motivo: motivo || null, autorizacao: perm === "compras.aprovar" ? c.uid : null });
    a.fechar();
  });
  return { ok: true };
}
function exigLojaOuTodas(c, lojaId) {
  exigirLoja(c, lojaId);
}
var aprovarPedidoCompra = chamada("aprovarPedidoCompra", (req) => mudar2(req, "compras.aprovar", ["SOLICITADO"], (a) => a ? "APROVADO" : "REPROVADO", (a) => a ? "Pedido aprovado" : "Pedido reprovado", (a) => !a));
var enviarPedidoCompra = chamada("enviarPedidoCompra", (req) => mudar2(req, "compras.alterar", ["APROVADO"], () => "ENVIADO", () => "Pedido enviado ao fornecedor", () => false));
var cancelarPedidoCompra = chamada("cancelarPedidoCompra", (req) => mudar2({ ...req, data: { ...req.data, aprovar: true } }, "compras.aprovar", ["SOLICITADO", "APROVADO", "ENVIADO"], () => "CANCELADO", () => "Pedido cancelado", () => true));
var receberPedidoCompra = chamada("receberPedidoCompra", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "compras.receber");
  const nf = { numero: texto(d.notaFiscal?.numero, 30), serie: texto(d.notaFiscal?.serie, 5), valorTotal: r2(Number(d.notaFiscal?.valorTotal) || 0), data: dataIso2(d.notaFiscal?.data) || agora() };
  if (!nf.numero || !(nf.valorTotal > 0)) throw erro("invalid-argument", "Informe o n\xFAmero e o valor total da nota fiscal do fornecedor.");
  const pRef = col9(c, "pedidosCompra").doc(String(d.id || "")), p0 = await pRef.get();
  if (!p0.exists) throw erro("not-found", "Pedido n\xE3o encontrado.");
  exigirLoja(c, p0.get("lojaId"));
  const linhas = p0.get("linhas"), recebidas = [];
  for (const r of Array.isArray(d.linhas) ? d.linhas : []) {
    const i = Number(r?.indice), l = linhas[i], qtd = Math.floor(Number(r?.qtd) || 0);
    if (!l || qtd <= 0) continue;
    if (qtd > l.qtd - l.recebido) throw erro("invalid-argument", `${l.descricao}: recebendo ${qtd}, pendente ${l.qtd - l.recebido}.`);
    if (l.tipo === "APARELHO") {
      const itens = normalizarItensAparelho(r.imeis);
      if (itens.length !== qtd) throw erro("invalid-argument", `${l.descricao}: informe ${qtd} IMEI(s).`);
      if (!(l.precoVenda > 0) && !(Number(r.precoVenda) > 0)) throw erro("invalid-argument", `${l.descricao}: informe o pre\xE7o de venda.`);
      recebidas.push({ indice: i, qtd, itens: itens.map((x) => ({ ...x })), ...Number(r.precoVenda) > 0 ? { precoVenda: r2(Number(r.precoVenda)) } : {} });
    } else recebidas.push({ indice: i, qtd });
  }
  if (!recebidas.length) throw erro("invalid-argument", "Informe o que chegou.");
  return db.runTransaction(async (tx) => {
    const p = await tx.get(pRef);
    if (!["APROVADO", "ENVIADO", "RECEBIDO_PARCIAL"].includes(p.get("status"))) throw erro("failed-precondition", "O pedido precisa estar aprovado para ser recebido.");
    const ls = p.get("linhas").map((x) => ({ ...x }));
    for (const r of recebidas) if (r.qtd > ls[r.indice].qtd - ls[r.indice].recebido) throw erro("failed-precondition", "Este recebimento j\xE1 foi registrado por outra pessoa.");
    const lojaNome = p.get("lojaNome"), forn = { fornecedorId: p.get("fornecedorId"), fornecedorNome: p.get("fornecedorNome") };
    const lotes = recebidas.filter((r) => ls[r.indice].tipo === "APARELHO").map((r) => {
      const l = ls[r.indice];
      return { lojaId: p.get("lojaId"), lojaNome, base: { marca: l.marca, modelo: l.modelo, cor: l.cor, capacidade: l.capacidade }, preco: r.precoVenda || l.precoVenda, custo: l.preco, forn, documento: `NF ${nf.numero}`, tipo: "COMPRA", itens: r.itens, pedido: p.get("codigo") };
    });
    const escrever = lotes.length ? await prepararEntrada(tx, c, lotes) : () => [];
    const acs = recebidas.filter((r) => ls[r.indice].tipo === "ACESSORIO");
    const sds = acs.length ? await tx.getAll(...acs.map((r) => col9(c, "saldos").doc(`${p.get("lojaId")}_${ls[r.indice].acessorioId}`))) : [];
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const criados = escrever();
    acs.forEach((r, n) => {
      const l = ls[r.indice], s = sds[n], antes = s.exists ? Number(s.get("qtd")) || 0 : 0;
      tx.set(s.ref, { lojaId: p.get("lojaId"), acessorioId: l.acessorioId, codigo: l.codigo, qtd: antes + r.qtd, atualizadoEm: agora() }, { merge: true });
      tx.set(col9(c, "custos").doc(l.acessorioId), { itemTipo: "ACESSORIO", codigo: l.codigo, custo: l.preco, em: agora() }, { merge: true });
      tx.create(col9(c, "movimentacoes").doc(), { tipo: "COMPRA", itemTipo: "ACESSORIO", itemId: l.acessorioId, codigo: l.codigo, descricao: l.descricao, lojaId: p.get("lojaId"), qtd: r.qtd, saldoAntes: antes, saldoDepois: antes + r.qtd, documento: `NF ${nf.numero}`, protocolo: p.get("codigo"), fornecedorNome: forn.fornecedorNome, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
    });
    recebidas.forEach((r) => {
      ls[r.indice].recebido += r.qtd;
    });
    const valorRecebido = r2(recebidas.reduce((s, r) => s + r.qtd * ls[r.indice].preco, 0));
    const divergencias = [];
    if (Math.abs(valorRecebido - nf.valorTotal) > 0.01) divergencias.push(`Nota fiscal de R$ ${nf.valorTotal.toFixed(2)} e itens recebidos a pre\xE7o do pedido somam R$ ${valorRecebido.toFixed(2)}`);
    const completo = ls.every((l) => l.recebido >= l.qtd);
    if (!completo) divergencias.push(`Faltam: ${ls.filter((l) => l.recebido < l.qtd).map((l) => `${l.qtd - l.recebido}x ${l.descricao}`).join(", ")}`);
    const cp = p.get("condicaoPagamento"), vp = r2(nf.valorTotal / cp.parcelas);
    for (let i = 0; i < cp.parcelas; i++) tx.create(col9(c, "titulos").doc(), { tipo: "PAGAR", origem: "COMPRA", descricao: `${forn.fornecedorNome} \xB7 NF ${nf.numero} (${p.get("codigo")})${cp.parcelas > 1 ? ` ${i + 1}/${cp.parcelas}` : ""}`, categoria: "Fornecedores", natureza: "VARIAVEL", lojaId: p.get("lojaId"), fornecedorId: forn.fornecedorId, documento: `NF ${nf.numero}`, valor: i === cp.parcelas - 1 ? r2(nf.valorTotal - vp * (cp.parcelas - 1)) : vp, vencimento: nf.data + (cp.primeiroVencimentoDias + i * cp.intervaloDias) * 864e5, competencia: nf.data, parcela: cp.parcelas > 1 ? i + 1 : null, parcelas: cp.parcelas > 1 ? cp.parcelas : null, pedidoCompraId: pRef.id, status: "ABERTO", criadoEm: agora(), criadoPor: c.uid });
    const rec = { em: agora(), por: c.nome, uid: c.uid, notaFiscal: nf, itens: recebidas.map((r) => ({ indice: r.indice, qtd: r.qtd })), aparelhos: criados.flat().map((x) => `${x.codigo} ${x.imei}`), valorRecebido, divergencias, obs: texto(d.obs, 300) };
    tx.update(pRef, { linhas: ls, status: completo ? "RECEBIDO" : "RECEBIDO_PARCIAL", recebimentos: FieldValue.arrayUnion(rec), atualizadoEm: agora(), historico: FieldValue.arrayUnion(ev(c, completo ? "Pedido recebido" : "Recebimento parcial", divergencias.join(" \xB7 ") || null)) });
    if (divergencias.length) notificar(tx, c.tid, "ADMIN", "COMPRA", `Recebimento do pedido ${p.get("codigo")} com diverg\xEAncia: ${divergencias.join("; ")}.`, pRef.id);
    a.registrar({ operacao: completo ? "Pedido de compra recebido" : "Pedido de compra recebido em parte", uid: c.uid, nome: c.nome, papel: c.papel, loja: p.get("lojaId"), alvo: p.get("codigo"), depois: { notaFiscal: nf, valorRecebido, aparelhos: rec.aparelhos, divergencias } });
    a.fechar();
    return { status: completo ? "RECEBIDO" : "RECEBIDO_PARCIAL", divergencias, aparelhos: rec.aparelhos };
  });
});

// ../functions/src/index.ts
init_gestao2();

// ../functions/src/comissoes.ts
init_functions();
init_functions();
init_firestore();
init_contexto();
init_comum();
init_auditoria();
init_valida();
init_vendas();
init_cifra();
init_chaves();
import { createHmac as createHmac2, randomBytes as randomBytes6 } from "node:crypto";

// ../functions/src/metasLogins.ts
init_contexto();
init_comum();
init_auditoria();
init_valida();
init_email();

// ../functions/src/lib/senhaMetas.ts
import { pbkdf2Sync, randomBytes as randomBytes5, timingSafeEqual } from "node:crypto";
var SENHA_PADRAO = "123456";
var ITER = 2e4;
function hashSenha(senha, sal = randomBytes5(16).toString("hex")) {
  return { sal, hash: pbkdf2Sync(senha, sal, ITER, 32, "sha256").toString("hex") };
}
function senhaConfere(senha, sal, hash) {
  if (!sal || !hash) return false;
  const a = Buffer.from(pbkdf2Sync(senha, sal, ITER, 32, "sha256").toString("hex")), b = Buffer.from(String(hash));
  return a.length === b.length && timingSafeEqual(a, b);
}
function senhaNovaOk(s) {
  if (s.length < 6 || s.length > 64) return "A senha nova precisa ter de 6 a 64 caracteres.";
  if (s === SENHA_PADRAO) return "A senha nova n\xE3o pode ser 123456. Crie uma senha sua.";
  if (/^(.)\1+$/.test(s) || ["123456", "1234567", "12345678", "654321", "000000", "111111", "senha123"].includes(s.toLowerCase())) return "Essa senha \xE9 f\xE1cil demais. Crie outra.";
  return null;
}

// ../functions/src/metasLogins.ts
init_matriculas();
var LOG = db.collection("metasLogins");
var CFG = db.collection("plataforma").doc("metasLogins");
var URL_METAS = () => String(process.env.METAS_URL || "https://nexumrh.github.io/metas/");
var PAPEIS_METAS = ["ADMIN", "GERENTE", "VENDEDOR"];
var NOME_PAPEL2 = { ADMIN: "Dono", GERENTE: "Gerente", VENDEDOR: "Vendedor" };
async function aprovacaoAutomatica() {
  return (await CFG.get()).get("auto") === true;
}
async function emailLogin(l) {
  if (!emailValido(l.email)) return { ok: false, erro: "A pessoa n\xE3o tem e-mail v\xE1lido no DATACON." };
  const primeiro5 = String(l.nome || "").split(" ")[0] || "Ol\xE1";
  const corpo = `${primeiro5}, o seu acesso ao Minhas Metas foi liberado${l.empresaNome ? ` (${l.empresaNome})` : ""}.

Endere\xE7o: ${URL_METAS()}

Login: ${l.matricula} (a mesma matr\xEDcula do DATACON; tamb\xE9m d\xE1 para entrar com o CPF ou o e-mail)
Senha do primeiro acesso: ${SENHA_PADRAO}

No primeiro acesso o Minhas Metas pede para voc\xEA criar a sua senha. A senha ${SENHA_PADRAO} deixa de valer depois disso.

Perfil: ${NOME_PAPEL2[l.papel] || l.papel}. Se voc\xEA n\xE3o esperava este e-mail, fale com o administrador da sua empresa.`;
  return enviarEmail(l.email, "Seu acesso ao Minhas Metas", corpo, "metas-login");
}
async function liberar2(mat, por, automatico = false) {
  const ref = LOG.doc(mat), s = await ref.get();
  if (!s.exists) throw erro("not-found", `Matr\xEDcula ${mat} n\xE3o encontrada nos logins do Minhas Metas.`);
  const { sal, hash } = hashSenha(SENHA_PADRAO);
  await ref.update({ situacao: "APROVADO", senhaSal: sal, senhaHash: hash, senhaPadrao: true, falhas: 0, bloqueadoAte: 0, aprovadoEm: agora(), aprovadoPor: por.nome, aprovadoPorUid: por.uid, automatico, atualizadoEm: agora() });
  const env4 = await emailLogin({ nome: s.get("nome"), email: s.get("email"), matricula: mat, papel: s.get("papel"), empresaNome: s.get("empresaNome") }).catch((e) => ({ ok: false, erro: String(e?.message || e) }));
  await ref.update({ emailEm: env4.ok ? agora() : null, emailErro: env4.ok ? null : (env4.erro || "N\xE3o enviado").slice(0, 200) });
  await db.collection("metasPendentes").doc(String(s.get("tid"))).set({ em: agora() }, { merge: true }).catch(() => null);
  return env4;
}
async function sincronizarLogins(tid, empresaNome, membros) {
  const atuais = new Map((await LOG.where("tid", "==", tid).get()).docs.map((d) => [String(d.get("uid")), d]));
  const auto = await aprovacaoAutomatica(), liberados = /* @__PURE__ */ new Set();
  for (const m of membros) {
    const master = m.get("origem") === "ADMIN_MASTER_TESTE";
    if (!master && !PAPEIS_METAS.includes(m.get("papel"))) continue;
    let d = atuais.get(m.id), mat = d ? String(d.id) : String(m.get("matricula") || "");
    if (!ehMatricula(mat)) mat = await (master ? garantirMatriculaSuporte(m.id) : garantirMatriculaMembro(tid, m.id)).catch(() => "");
    if (!ehMatricula(mat)) continue;
    const dados = { matricula: mat, uid: m.id, tid, empresaNome: texto(empresaNome, 80), nome: texto(m.get("nome"), 80), email: String(m.get("email") || "").toLowerCase().trim(), cpf: String(m.get("cpf") || "").replace(/\D/g, ""), papel: master ? "ADMIN" : String(m.get("papel")), origem: master ? "ADMIN_MASTER_TESTE" : "MEMBRO" };
    if (!d) {
      const s = await LOG.doc(mat).get();
      if (s.exists && s.get("uid") !== m.id) continue;
      if (!s.exists) await LOG.doc(mat).set({ ...dados, situacao: "PENDENTE", criadoEm: agora(), atualizadoEm: agora() });
      else await LOG.doc(mat).set({ ...dados, atualizadoEm: agora() }, { merge: true });
      d = await LOG.doc(mat).get();
    } else if (Object.entries(dados).some(([k, v]) => d.get(k) !== v)) await d.ref.set({ ...dados, atualizadoEm: agora() }, { merge: true });
    let sit = String(d.get("situacao") || "PENDENTE");
    if (sit === "PENDENTE" && auto && emailValido(dados.email)) {
      await liberar2(mat, { uid: "automatico", nome: "Aprova\xE7\xE3o autom\xE1tica" }, true).catch(() => null);
      sit = "APROVADO";
    }
    if (sit === "APROVADO") liberados.add(m.id);
  }
  return liberados;
}
var metasLoginsLista = chamada("metasLoginsLista", async (req) => {
  await exigirPlataforma(req, ["OWNER"]);
  const l = (await LOG.limit(3e3).get()).docs.map((d) => ({ matricula: d.id, nome: d.get("nome") || "", email: d.get("email") || "", papel: d.get("papel") || "", empresaNome: d.get("empresaNome") || "", tid: d.get("tid") || "", origem: d.get("origem") || "", situacao: d.get("situacao") || "PENDENTE", senhaPadrao: d.get("senhaPadrao") === true, aprovadoEm: d.get("aprovadoEm") || null, aprovadoPor: d.get("aprovadoPor") || null, automatico: d.get("automatico") === true, emailEm: d.get("emailEm") || null, emailErro: d.get("emailErro") || null, ultimoAcesso: d.get("ultimoAcesso") || null }));
  return { logins: l, auto: await aprovacaoAutomatica() };
});
var metasLoginsConfig = chamada("metasLoginsConfig", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]), auto = req.data?.auto === true;
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, "plataforma");
    tx.set(CFG, { auto, atualizadoEm: agora(), atualizadoPor: p.nome }, { merge: true });
    a.registrar({ operacao: auto ? "Minhas Metas: aprova\xE7\xE3o autom\xE1tica ligada" : "Minhas Metas: aprova\xE7\xE3o autom\xE1tica desligada", uid: p.uid, nome: p.nome, papel: "OWNER", alvo: "metasLogins" });
    a.fechar();
  });
  return { ok: true, auto };
});
var metasLoginsAcao = chamada("metasLoginsAcao", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]), acao = String(req.data?.acao || "");
  const mats = [...new Set((Array.isArray(req.data?.matriculas) ? req.data.matriculas : []).map(normMatricula).filter(Boolean))].slice(0, 300);
  if (!["APROVAR", "REENVIAR", "SENHA_PADRAO", "BLOQUEAR"].includes(acao)) throw erro("invalid-argument", "A\xE7\xE3o inv\xE1lida.");
  if (!mats.length) throw erro("invalid-argument", "Escolha ao menos um login.");
  let ok = 0;
  const falhas = [];
  for (const mat of mats) {
    const ref = LOG.doc(mat), s = await ref.get();
    if (!s.exists) {
      falhas.push(`${mat}: n\xE3o encontrado`);
      continue;
    }
    if (acao === "BLOQUEAR") {
      await ref.update({ situacao: "BLOQUEADO", bloqueadoEm: agora(), bloqueadoPor: p.nome, atualizadoEm: agora() });
      await db.collection("metasPendentes").doc(String(s.get("tid"))).set({ em: agora() }, { merge: true }).catch(() => null);
      ok++;
    } else if (acao === "REENVIAR") {
      if (s.get("situacao") !== "APROVADO") {
        falhas.push(`${s.get("nome") || mat}: ainda n\xE3o liberado`);
        continue;
      }
      const env4 = await emailLogin({ nome: s.get("nome"), email: s.get("email"), matricula: mat, papel: s.get("papel"), empresaNome: s.get("empresaNome") }).catch((e) => ({ ok: false, erro: String(e?.message || e) }));
      await ref.update({ emailEm: env4.ok ? agora() : s.get("emailEm") || null, emailErro: env4.ok ? null : (env4.erro || "N\xE3o enviado").slice(0, 200) });
      if (env4.ok) ok++;
      else falhas.push(`${s.get("nome") || mat}: ${env4.erro}`);
    } else {
      const env4 = await liberar2(mat, { uid: p.uid, nome: p.nome });
      ok++;
      if (!env4.ok) falhas.push(`${s.get("nome") || mat}: liberado, mas o e-mail n\xE3o foi (${env4.erro})`);
    }
  }
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, "plataforma");
    a.registrar({ operacao: `Minhas Metas: ${{ APROVAR: "logins liberados", REENVIAR: "e-mail do login reenviado", SENHA_PADRAO: "senha voltou para a padr\xE3o", BLOQUEAR: "logins bloqueados" }[acao]}`, uid: p.uid, nome: p.nome, papel: "OWNER", alvo: mats.join(", ").slice(0, 300), depois: { quantidade: ok } });
    a.fechar();
  });
  return { ok, falhas };
});
var falhaLogin = () => erro("permission-denied", "Login ou senha incorretos.");
var entrarMinhasMetas = chamada("entrarMinhasMetas", async (req) => {
  const d = req.data || {}, login = String(d.login || "").trim(), senha = String(d.senha || ""), nova = d.novaSenha == null ? "" : String(d.novaSenha);
  if (!login || !senha) throw erro("invalid-argument", "Preencha o login e a senha.");
  let docs = [];
  const mat = normMatricula(login), email = /@/.test(login) ? login.toLowerCase() : "", cpf = !mat && !email ? login.replace(/\D/g, "") : "";
  if (mat) {
    const s2 = await LOG.doc(mat).get();
    if (s2.exists) docs = [s2];
  } else if (email) docs = (await LOG.where("email", "==", email).limit(5).get()).docs;
  else if (cpf.length === 11) docs = (await LOG.where("cpf", "==", cpf).limit(5).get()).docs;
  else throw erro("invalid-argument", "Digite a matr\xEDcula, o CPF (11 n\xFAmeros) ou o e-mail.");
  if (email && !docs.some((x) => x.get("situacao") === "APROVADO")) {
    const u = await auth2.getUserByEmail(email).catch(() => null);
    if (u && u.customClaims?.plat) {
      const chave = String(process.env.FIREBASE_API_KEY || d.chaveWeb || "");
      if (!/^[A-Za-z0-9_-]{20,60}$/.test(chave)) throw erro("failed-precondition", "Entrada indispon\xEDvel neste aplicativo.");
      const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(chave)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: senha, returnSecureToken: false }) });
      if (!r.ok) throw falhaLogin();
      return { token: await auth2.createCustomToken(u.uid), master: true };
    }
  }
  if (docs.length > 1) docs = docs.filter((x) => x.get("situacao") === "APROVADO");
  if (docs.length > 1) throw erro("failed-precondition", "Esse login est\xE1 em mais de uma empresa. Entre com a sua matr\xEDcula.");
  const s = docs[0];
  if (!s) throw falhaLogin();
  const ref = s.ref;
  if (s.get("situacao") === "BLOQUEADO") throw erro("permission-denied", "O seu acesso ao Minhas Metas est\xE1 bloqueado. Fale com o administrador.");
  if (s.get("situacao") !== "APROVADO") throw erro("permission-denied", "O seu acesso ao Minhas Metas ainda n\xE3o foi liberado. Quando for, o login chega no seu e-mail.");
  if (Number(s.get("bloqueadoAte")) > agora()) throw erro("resource-exhausted", "Muitas tentativas erradas. Tente de novo em alguns minutos.");
  if (!senhaConfere(senha, s.get("senhaSal"), s.get("senhaHash"))) {
    const f = (Number(s.get("falhas")) || 0) + 1;
    await ref.update(f >= 5 ? { falhas: 0, bloqueadoAte: agora() + 15 * 6e4 } : { falhas: f }).catch(() => null);
    throw falhaLogin();
  }
  const upd = { falhas: 0, ultimoAcesso: agora() };
  if (s.get("senhaPadrao") === true || senha === SENHA_PADRAO) {
    if (!nova) return { trocarSenha: true, nome: String(s.get("nome") || "").split(" ")[0] };
    const prob = senhaNovaOk(nova);
    if (prob) throw erro("invalid-argument", prob);
    const h = hashSenha(nova);
    Object.assign(upd, { senhaSal: h.sal, senhaHash: h.hash, senhaPadrao: false, senhaTrocadaEm: agora() });
  }
  await ref.update(upd);
  return { token: await auth2.createCustomToken(String(s.get("uid")), { metasOk: true }) };
});

// ../functions/src/comissoes.ts
init_comissoes();
var env3 = (k) => String(process.env[k] || "");
var urlMinhasMetas = () => env3("MINHAS_METAS_URL") || "https://nexumcell-servidor.wevellenerrera21.workers.dev/api/datacon-metas";
var CFG_METAS = db.collection("plataforma").doc("integracaoMetas");
async function metasPlataforma() {
  if (env3("MINHAS_METAS_SEGREDO").length >= 32) return { url: urlMinhasMetas(), segredo: env3("MINHAS_METAS_SEGREDO") };
  const c = await CFG_METAS.get();
  if (!c.get("ativo") || !c.get("segredo")) return null;
  return { url: String(c.get("url") || urlMinhasMetas()), segredo: decifrar(await chaveDaPlataforma(), c.get("segredo")) };
}
var metasNaPlataforma = async () => !!await metasPlataforma();
var T4 = (tid) => db.collection("tenants").doc(tid);
var col11 = (c, n) => c.tenantRef.collection(n);
var MES2 = /^\d{4}-(0[1-9]|1[0-2])$/;
var DATA = /^\d{4}-\d{2}-\d{2}$/;
var BR2 = 3 * 36e5;
var mesDe = (ms2) => new Date(ms2 - BR2).toISOString().slice(0, 7);
var mesAtual = () => mesDe(agora());
var diaMs = (s, fim = false) => Date.parse(s + "T00:00:00Z") + BR2 + (fim ? 864e5 - 1 : 0);
var evento2 = (c, e, obs) => ({ em: agora(), por: c.nome, uid: c.uid, evento: e, obs: obs || null });
async function regrasECampanhas(tid) {
  const [r, k] = await Promise.all([T4(tid).collection("comissaoRegras").where("ativo", "==", true).get(), T4(tid).collection("campanhas").where("status", "==", "ATIVA").get()]);
  return { regras: r.docs.map((d) => ({ id: d.id, ...d.data() })), campanhas: k.docs.map((d) => ({ id: d.id, ...d.data() })) };
}
async function recalcularVenda(tid, vendaId, rc) {
  const { regras, campanhas } = rc || await regrasECampanhas(tid);
  const vRef = T4(tid).collection("vendas").doc(vendaId), C = T4(tid).collection("comissoes");
  await db.runTransaction(async (tx) => {
    const vs = await tx.get(vRef);
    const ex = await tx.get(C.where("vendaId", "==", vendaId).where("tipo", "==", "VENDA"));
    if (!vs.exists) return;
    const v = vs.data();
    if (v.tipo === "ORCAMENTO" && !ex.size) return;
    const abertos = (await tx.get(T4(tid).collection("titulos").where("vendaId", "==", vendaId).where("status", "==", "ABERTO"))).docs.filter((t) => t.get("tipo") === "RECEBER").length;
    const sit = situacaoCalculada(v, abertos), calc = sit ? calcularComissoes(v, regras, campanhas) : [];
    const atuais = {};
    ex.docs.forEach((d) => {
      atuais[d.get("uid")] = d;
    });
    const uids = /* @__PURE__ */ new Set([...Object.keys(atuais), ...calc.map((x) => x.uid)]);
    const competencia = mesDe(v.pagaEm || v.criadoEm);
    for (const uid of uids) {
      const cal = calc.find((x) => x.uid === uid), at = atuais[uid];
      const atual = at ? { status: at.get("status"), total: at.get("total"), pagoTotal: r2((at.get("pagoTotal") ?? at.get("total")) + (at.get("ajustes") || 0)) } : null;
      const t = transicao(atual, { status: sit, total: cal?.total || 0 });
      const ref = at?.ref || C.doc(`${vendaId}_${uid}`);
      if (t.acao === "GRAVAR") {
        const base = { tipo: "VENDA", vendaId, protocolo: v.protocolo, lojaId: v.lojaId, lojaNome: v.lojaNome, uid, nome: cal.nome, papel: cal.papel, mes: competencia, linhas: cal.linhas, total: cal.total, status: t.status, atualizadoEm: agora() };
        if (at) tx.update(ref, { ...base, historico: FieldValue.arrayUnion({ em: agora(), por: "DATACON", evento: `Recalculada: ${t.status} R$ ${cal.total.toFixed(2)}` }) });
        else tx.create(ref, { ...base, criadoEm: agora(), historico: [{ em: agora(), por: "DATACON", evento: `Calculada: ${t.status} R$ ${cal.total.toFixed(2)}` }] });
      } else if (t.acao === "ESTORNAR") {
        tx.update(ref, { status: "ESTORNADA", atualizadoEm: agora(), historico: FieldValue.arrayUnion({ em: agora(), por: "DATACON", evento: `Estornada: venda ${v.status.toLowerCase()}` }) });
      } else if (t.acao === "AJUSTE") {
        const n = (at.get("ajustesQtd") || 0) + 1;
        tx.create(C.doc(`${vendaId}_${uid}_aj${n}`), {
          tipo: "AJUSTE",
          vendaId,
          protocolo: v.protocolo,
          lojaId: v.lojaId,
          lojaNome: v.lojaNome,
          uid,
          nome: at.get("nome"),
          papel: at.get("papel"),
          mes: mesAtual(),
          linhas: [{ descricao: `Ajuste da comiss\xE3o j\xE1 paga (venda ${v.protocolo} ${v.status === "CANCELADA" ? "cancelada" : "com devolu\xE7\xE3o"})`, base: 0, regra: "Ajuste", valor: t.ajuste }],
          total: t.ajuste,
          status: "CONFIRMADA",
          criadoEm: agora(),
          atualizadoEm: agora(),
          historico: [{ em: agora(), por: "DATACON", evento: `Ajuste de R$ ${t.ajuste.toFixed(2)} a descontar no pr\xF3ximo pagamento` }]
        });
        tx.update(ref, { ajustes: r2((at.get("ajustes") || 0) + t.ajuste), ajustesQtd: n, atualizadoEm: agora() });
        notificar(tx, tid, uid, "COMISSAO", `Ajuste de R$ ${t.ajuste.toFixed(2)} na sua comiss\xE3o (venda ${v.protocolo}).`, vendaId, v.lojaId);
      }
    }
  });
}
var comissaoPorVenda = onDocumentWritten({ document: "tenants/{tid}/vendas/{vid}", region: REGIAO }, async (ev2) => {
  const a = ev2.data?.before?.data(), d = ev2.data?.after?.data();
  if (!d) return;
  if (a && a.status === d.status && a.total === d.total && (a.devolucoes || []).length === (d.devolucoes || []).length && a.vendedorUid === d.vendedorUid) return;
  await recalcularVenda(ev2.params.tid, ev2.params.vid);
});
var comissaoPorRecebivel = onDocumentWritten({ document: "tenants/{tid}/titulos/{id}", region: REGIAO }, async (ev2) => {
  const a = ev2.data?.before?.data(), d = ev2.data?.after?.data(), t = d || a;
  if (!t?.vendaId || t.tipo !== "RECEBER" || a?.status === d?.status) return;
  await recalcularVenda(ev2.params.tid, t.vendaId);
});
var salvarRegraComissao = chamada("salvarRegraComissao", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "comissoes.alterar");
  const r = {
    nome: texto(d.nome, 80),
    ativo: d.ativo !== false,
    beneficiario: d.beneficiario === "GERENTE" ? "GERENTE" : "VENDEDOR",
    categoria: d.categoria in CATEGORIAS ? d.categoria : "TODAS",
    calculo: d.calculo === "FIXO" ? "FIXO" : "PCT",
    valor: r2(Number(d.valor)),
    lojaId: d.lojaId ? String(d.lojaId) : null,
    uid: d.uid ? String(d.uid) : null,
    marca: texto(d.marca, 40).toUpperCase() || null,
    de: DATA.test(d.de || "") ? diaMs(d.de) : null,
    ate: DATA.test(d.ate || "") ? diaMs(d.ate, true) : null
  };
  if (!r.nome) throw erro("invalid-argument", "D\xEA um nome \xE0 regra.");
  if (!(r.valor > 0) || r.calculo === "PCT" && r.valor > 50) throw erro("invalid-argument", "Valor inv\xE1lido (percentual de 0,01 a 50).");
  if (r.lojaId && !(await col11(c, "lojas").doc(r.lojaId).get()).exists) throw erro("invalid-argument", "Loja inv\xE1lida.");
  let nomePessoa = null;
  if (r.uid) {
    const m = await col11(c, "membros").doc(r.uid).get();
    if (!m.exists) throw erro("invalid-argument", "Pessoa inv\xE1lida.");
    nomePessoa = m.get("nome");
  }
  const ref = d.id ? col11(c, "comissaoRegras").doc(String(d.id)) : col11(c, "comissaoRegras").doc();
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(ref);
    if (d.id && !ant.exists) throw erro("not-found", "Regra n\xE3o encontrada.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(ref, { ...r, nomePessoa, atualizadoEm: agora(), atualizadoPor: c.nome, ...ant.exists ? {} : { criadoEm: agora() } }, { merge: true });
    a.registrar({ operacao: ant.exists ? "Regra de comiss\xE3o alterada" : "Regra de comiss\xE3o criada", uid: c.uid, nome: c.nome, papel: c.papel, loja: r.lojaId, alvo: r.nome, antes: ant.exists ? ant.data() : null, depois: r });
    a.fechar();
  });
  return { id: ref.id };
});
var recalcularComissoes = chamada("recalcularComissoes", async (req) => {
  const c = await exigirEmpresa(req), mes = String(req.data?.mes || mesAtual());
  exigirPermissao(c, "comissoes.alterar");
  if (!MES2.test(mes)) throw erro("invalid-argument", "M\xEAs inv\xE1lido.");
  const { de, ate } = limitesMes(mes);
  const [pagas, abertas] = await Promise.all([col11(c, "vendas").where("pagaEm", ">=", de).where("pagaEm", "<=", ate).get(), col11(c, "vendas").where("status", "in", ABERTAS).get()]);
  const ids = [...new Set([...pagas.docs, ...abertas.docs].map((d) => d.id))], rc = await regrasECampanhas(c.tid);
  for (const id2 of ids) await recalcularVenda(c.tid, id2, rc);
  return { vendas: ids.length };
});
var aprovarComissoes = chamada("aprovarComissoes", async (req) => {
  const c = await exigirEmpresa(req), ids = (Array.isArray(req.data?.ids) ? req.data.ids : []).map(String).slice(0, 300);
  exigirPermissao(c, "comissoes.aprovar");
  if (!ids.length) throw erro("invalid-argument", "Escolha as comiss\xF5es.");
  return db.runTransaction(async (tx) => {
    const ss = await Promise.all(ids.map((id2) => tx.get(col11(c, "comissoes").doc(id2))));
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const ok = ss.filter((s) => s.exists && s.get("status") === "CONFIRMADA");
    if (ok.length !== ids.length) throw erro("failed-precondition", "S\xF3 comiss\xE3o confirmada (venda paga e recebida) pode ser aprovada.");
    ok.forEach((s) => tx.update(s.ref, { status: "APROVADA", aprovadoPor: c.nome, aprovadoUid: c.uid, aprovadoEm: agora(), historico: FieldValue.arrayUnion(evento2(c, "Aprovada")) }));
    a.registrar({ operacao: "Comiss\xF5es aprovadas", uid: c.uid, nome: c.nome, papel: c.papel, alvo: `${ok.length} comiss\xE3o(\xF5es)`, autorizacao: c.uid, depois: { itens: ok.map((s) => `${s.get("nome")} ${s.get("protocolo") || s.get("tipo")} R$ ${s.get("total")}`) } });
    a.fechar();
    return { aprovadas: ok.length };
  });
});
var pagarComissoes = chamada("pagarComissoes", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, uid = String(d.uid || ""), ids = (Array.isArray(d.ids) ? d.ids : []).map(String).slice(0, 300);
  exigirPermissao(c, "comissoes.aprovar");
  exigirPermissao(c, "financeiro.cadastrar");
  const data = DATA.test(d.data || "") ? diaMs(d.data) + 12 * 36e5 : agora();
  if (!uid || !ids.length) throw erro("invalid-argument", "Escolha a pessoa e as comiss\xF5es.");
  const tRef = col11(c, "titulos").doc();
  return db.runTransaction(async (tx) => {
    const ss = await Promise.all(ids.map((id2) => tx.get(col11(c, "comissoes").doc(id2))));
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (ss.some((s) => !s.exists || s.get("uid") !== uid || s.get("status") !== "APROVADA")) throw erro("failed-precondition", "S\xF3 comiss\xF5es aprovadas da mesma pessoa podem ser pagas juntas.");
    const total2 = r2(ss.reduce((s, x) => s + (Number(x.get("total")) || 0), 0));
    if (!(total2 > 0)) throw erro("failed-precondition", "O total a pagar (com os ajustes) precisa ser maior que zero.");
    const nome = ss[0].get("nome"), lojas = [...new Set(ss.map((s) => s.get("lojaId")))];
    tx.create(tRef, {
      tipo: "PAGAR",
      origem: "COMISSAO",
      descricao: `Comiss\xF5es de ${nome} (${ss.length})`,
      categoria: "Comiss\xF5es",
      natureza: "VARIAVEL",
      lojaId: lojas.length === 1 ? lojas[0] : null,
      valor: total2,
      vencimento: data,
      competencia: data,
      status: "PAGO",
      valorPago: total2,
      juros: 0,
      desconto: 0,
      pagoEm: data,
      formaBaixa: texto(d.forma, 30) || "PIX",
      baixadoPor: c.nome,
      baixadoUid: c.uid,
      baixadoEm: agora(),
      beneficiarioUid: uid,
      comissoes: ids,
      criadoEm: agora(),
      criadoPor: c.uid
    });
    ss.forEach((s) => tx.update(s.ref, { status: "PAGA", pagoTotal: s.get("total"), pagoEm: data, pagamentoId: tRef.id, historico: FieldValue.arrayUnion(evento2(c, "Paga", `R$ ${total2.toFixed(2)} no pagamento`)) }));
    notificar(tx, c.tid, uid, "COMISSAO", `Pagamento de comiss\xF5es: R$ ${total2.toFixed(2)}.`, tRef.id);
    a.registrar({ operacao: "Comiss\xF5es pagas", uid: c.uid, nome: c.nome, papel: c.papel, alvo: nome, autorizacao: c.uid, depois: { total: total2, comissoes: ss.length, titulo: tRef.id } });
    a.fechar();
    return { total: total2, tituloId: tRef.id };
  });
});
var salvarMeta = chamada("salvarMeta", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, mes = String(d.mes || "");
  exigirPermissao(c, "metas.cadastrar");
  if (!MES2.test(mes) || mes < mesAtual()) throw erro("invalid-argument", "Escolha o m\xEAs atual ou um m\xEAs futuro.");
  const tipo = ["VENDEDOR", "GERENTE", "LOJA"].includes(d.alvoTipo) ? d.alvoTipo : null, id2 = String(d.alvoId || "");
  if (!tipo || !id2) throw erro("invalid-argument", "Escolha para quem \xE9 a meta.");
  let alvo2;
  if (tipo === "LOJA") {
    const l = await col11(c, "lojas").doc(id2).get();
    if (!l.exists) throw erro("invalid-argument", "Loja inv\xE1lida.");
    alvo2 = { tipo, id: id2, nome: l.get("nome"), lojaId: id2 };
  } else {
    const m = await col11(c, "membros").doc(id2).get();
    if (!m.exists || m.get("papel") !== tipo || m.get("status") !== "ATIVO") throw erro("invalid-argument", `Escolha um ${tipo === "GERENTE" ? "gerente" : "vendedor"} ativo.`);
    alvo2 = { tipo, id: id2, nome: m.get("nome"), lojaId: (m.get("lojas") || [])[0] || null };
  }
  const itens = (Array.isArray(d.itens) ? d.itens : []).slice(0, 10).map((x) => ({
    indicador: String(x?.indicador || ""),
    alvo: r2(Number(x?.alvo) || 0),
    faixas: (Array.isArray(x?.faixas) ? x.faixas : []).slice(0, 5).map((f) => ({ pct: Math.max(1, Math.min(300, Math.round(Number(f?.pct) || 0))), valor: r2(Math.max(0, Number(f?.valor) || 0)) })).filter((f) => f.pct).sort((a, b) => a.pct - b.pct)
  })).filter((x) => x.indicador in INDICADORES && x.alvo > 0);
  if (!itens.length || new Set(itens.map((i) => i.indicador)).size !== itens.length) throw erro("invalid-argument", "Informe ao menos um indicador com valor, sem repetir.");
  const ref = col11(c, "metas").doc(`${mes}_${tipo}_${id2}`);
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(ref);
    if (ant.get("fechamento")) throw erro("failed-precondition", "O m\xEAs desta meta j\xE1 foi fechado.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(ref, { mes, alvo: alvo2, itens, bonusExtra: r2(Math.max(0, Number(d.bonusExtra) || 0)), atualizadoEm: agora(), atualizadoPor: c.nome, ...ant.exists ? {} : { criadoEm: agora() } }, { merge: true });
    if (tipo !== "LOJA") notificar(tx, c.tid, id2, "META", `Sua meta de ${mes.slice(5)}/${mes.slice(0, 4)} foi ${ant.exists ? "atualizada" : "definida"}.`);
    a.registrar({ operacao: ant.exists ? "Meta alterada" : "Meta definida", uid: c.uid, nome: c.nome, papel: c.papel, loja: alvo2.lojaId, alvo: `${alvo2.nome} ${mes}`, antes: ant.exists ? { itens: ant.get("itens") } : null, depois: { itens } });
    a.fechar();
  });
  return { id: ref.id };
});
var excluirMeta = chamada("excluirMeta", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "metas.cadastrar");
  const ref = col11(c, "metas").doc(String(req.data?.id || ""));
  await db.runTransaction(async (tx) => {
    const m = await tx.get(ref);
    if (!m.exists) throw erro("not-found", "Meta n\xE3o encontrada.");
    if (m.get("fechamento")) throw erro("failed-precondition", "Meta de m\xEAs fechado faz parte do hist\xF3rico e n\xE3o pode ser exclu\xEDda.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.delete(ref);
    a.registrar({ operacao: "Meta exclu\xEDda", uid: c.uid, nome: c.nome, papel: c.papel, alvo: `${m.get("alvo").nome} ${m.get("mes")}`, antes: { itens: m.get("itens") } });
    a.fechar();
  });
  return { ok: true };
});
async function realizados(tid, de, ate, filtro, lojas) {
  const vs = (await T4(tid).collection("vendas").where("pagaEm", ">=", de).where("pagaEm", "<=", ate).get()).docs.map((d) => d.data()).filter((v) => VALIDAS.includes(v.status) && (!lojas || lojas.includes(v.lojaId)));
  const por = { VENDEDOR: {}, GERENTE: {}, LOJA: {} };
  const add = (m, k, nome, v) => {
    if (!k) return;
    m[k] ??= { ...zerados(), nome };
    somarVenda(m[k], v, filtro);
  };
  for (const v of vs) {
    add(por.VENDEDOR, v.vendedorUid, v.vendedorNome, v);
    add(por.GERENTE, v.gerenteUid, v.gerenteNome, v);
    add(por.LOJA, v.lojaId, v.lojaNome, v);
  }
  return por;
}
var doAlvo = (por, a) => por[a.tipo][a.id] || zerados();
function vejoMeta(c, a) {
  if (c.escopo === "todas") return true;
  if (a.id === c.uid) return true;
  if (a.tipo === "LOJA") return c.lojas.includes(a.id);
  return c.papel === "GERENTE" && a.tipo === "VENDEDOR" && !!a.lojaId && c.lojas.includes(a.lojaId);
}
var painelMetas = chamada("painelMetas", async (req) => {
  const c = await exigirEmpresa(req), mes = String(req.data?.mes || mesAtual());
  exigirPermissao(c, "metas.ver");
  if (!MES2.test(mes)) throw erro("invalid-argument", "M\xEAs inv\xE1lido.");
  const ms2 = (await col11(c, "metas").where("mes", "==", mes).get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((m) => vejoMeta(c, m.alvo));
  const { de, ate } = limitesMes(mes), dias = diasDoMes(mes, agora());
  const por = ms2.some((m) => !m.fechamento) ? await realizados(c.tid, de, ate) : null;
  const metas = ms2.map((m) => ({
    id: m.id,
    mes,
    alvo: m.alvo,
    bonusExtra: m.bonusExtra,
    fechado: !!m.fechamento,
    ...m.fechamento ? m.fechamento.progresso : progressoMeta(m.itens, doAlvo(por, m.alvo), dias.passados, dias.total, m.bonusExtra)
  })).sort((a, b) => a.alvo.tipo.localeCompare(b.alvo.tipo) || a.alvo.nome.localeCompare(b.alvo.nome));
  return { mes, dias, metas, podeEditar: c.escopo === "todas" && mes >= mesAtual() };
});
var fecharMesMetas = chamada("fecharMesMetas", async (req) => {
  const c = await exigirEmpresa(req), mes = String(req.data?.mes || "");
  exigirPermissao(c, "metas.aprovar");
  if (!MES2.test(mes) || mes >= mesAtual()) throw erro("failed-precondition", "S\xF3 d\xE1 para fechar um m\xEAs que j\xE1 terminou.");
  const { de, ate } = limitesMes(mes), dias = diasDoMes(mes, agora()), por = await realizados(c.tid, de, ate);
  const ms2 = await col11(c, "metas").where("mes", "==", mes).get();
  const abertas = ms2.docs.filter((m) => !m.get("fechamento"));
  if (!abertas.length) throw erro("failed-precondition", "N\xE3o h\xE1 metas abertas neste m\xEAs.");
  return db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    let bonus = 0;
    for (const m of abertas) {
      const alvo2 = m.get("alvo"), p = progressoMeta(m.get("itens"), doAlvo(por, alvo2), dias.passados, dias.total, m.get("bonusExtra"));
      tx.update(m.ref, { fechamento: { em: agora(), por: c.nome, progresso: p } });
      if (alvo2.tipo !== "LOJA" && p.bonus > 0) {
        bonus += p.bonus;
        tx.set(col11(c, "comissoes").doc(`bonus_${m.id}`), {
          tipo: "BONUS_META",
          metaId: m.id,
          uid: alvo2.id,
          nome: alvo2.nome,
          papel: alvo2.tipo,
          lojaId: alvo2.lojaId,
          lojaNome: null,
          mes,
          linhas: p.linhas.filter((l) => l.bonus).map((l) => ({ descricao: `${l.nome}: ${l.pct}% da meta`, base: l.realizado, regra: "Bonifica\xE7\xE3o por meta", valor: l.bonus })).concat(p.bonus > p.linhas.reduce((s, l) => s + l.bonus, 0) ? [{ descricao: "B\xF4nus extra: todas as metas batidas", base: 0, regra: "Bonifica\xE7\xE3o por meta", valor: r2(p.bonus - p.linhas.reduce((s, l) => s + l.bonus, 0)) }] : []),
          total: p.bonus,
          status: "CONFIRMADA",
          criadoEm: agora(),
          atualizadoEm: agora(),
          historico: [evento2(c, "Bonifica\xE7\xE3o lan\xE7ada no fechamento do m\xEAs")]
        });
        notificar(tx, c.tid, alvo2.id, "META", `M\xEAs ${mes.slice(5)}/${mes.slice(0, 4)} fechado: ${p.atingidas} de ${p.total} metas, bonifica\xE7\xE3o de R$ ${p.bonus.toFixed(2)}.`);
      }
    }
    a.registrar({ operacao: "M\xEAs de metas fechado", uid: c.uid, nome: c.nome, papel: c.papel, alvo: mes, autorizacao: c.uid, depois: { metas: abertas.length, bonificacoes: r2(bonus) } });
    a.fechar();
    return { metas: abertas.length, bonificacoes: r2(bonus) };
  });
});
var salvarCampanha = chamada("salvarCampanha", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "campanhas.cadastrar");
  if (!DATA.test(d.de || "") || !DATA.test(d.ate || "") || d.ate < d.de) throw erro("invalid-argument", "Informe o per\xEDodo da campanha.");
  const cx = d.comissaoExtra && Number(d.comissaoExtra.valor) > 0 ? { beneficiario: d.comissaoExtra.beneficiario === "GERENTE" ? "GERENTE" : "VENDEDOR", categoria: d.comissaoExtra.categoria in CATEGORIAS ? d.comissaoExtra.categoria : "TODAS", marca: texto(d.comissaoExtra.marca, 40).toUpperCase() || null, calculo: d.comissaoExtra.calculo === "PCT" ? "PCT" : "FIXO", valor: r2(Number(d.comissaoExtra.valor)) } : null;
  if (cx && cx.calculo === "PCT" && cx.valor > 50) throw erro("invalid-argument", "Percentual da comiss\xE3o extra acima de 50%.");
  const camp = {
    nome: texto(d.nome, 80),
    descricao: texto(d.descricao, 500),
    regras: texto(d.regras, 2e3),
    de: diaMs(d.de),
    ate: diaMs(d.ate, true),
    dataDe: d.de,
    dataAte: d.ate,
    lojaIds: (Array.isArray(d.lojaIds) ? d.lojaIds : []).map(String).slice(0, 50),
    participantes: ["VENDEDOR", "GERENTE", "LOJA"].includes(d.participantes) ? d.participantes : "VENDEDOR",
    criterio: ["aparelhos", "faturamento", "acessorios", "capas", "peliculas"].includes(d.criterio) ? d.criterio : "aparelhos",
    filtro: { categoria: d.filtro?.categoria in CATEGORIAS ? d.filtro.categoria : null, marca: texto(d.filtro?.marca, 40).toUpperCase() || null },
    metaMinima: r2(Math.max(0, Number(d.metaMinima) || 0)),
    premios: (Array.isArray(d.premios) ? d.premios : []).slice(0, 10).map((p) => ({ posicao: Math.max(1, Math.floor(Number(p?.posicao) || 1)), descricao: texto(p?.descricao, 120), valor: r2(Math.max(0, Number(p?.valor) || 0)) })).filter((p) => p.descricao || p.valor),
    comissaoExtra: cx,
    // arte da campanha (aparece para os gerentes e vendedores das lojas participantes)
    imagem: typeof d.imagem === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(d.imagem) && d.imagem.length <= 45e4 ? d.imagem : null
  };
  if (!camp.nome) throw erro("invalid-argument", "D\xEA um nome \xE0 campanha.");
  if (!camp.premios.length && !cx) throw erro("invalid-argument", "Defina a premia\xE7\xE3o ou a comiss\xE3o extra da campanha.");
  const ref = d.id ? col11(c, "campanhas").doc(String(d.id)) : col11(c, "campanhas").doc();
  const lojasAviso = camp.lojaIds.length ? camp.lojaIds : (await col11(c, "lojas").where("situacao", "==", "ATIVA").get()).docs.map((l) => l.id);
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(ref);
    if (d.id && (!ant.exists || ant.get("status") !== "ATIVA")) throw erro("failed-precondition", "S\xF3 campanha ativa pode ser alterada.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(ref, { ...camp, status: "ATIVA", atualizadoEm: agora(), atualizadoPor: c.nome, ...ant.exists ? {} : { criadoEm: agora(), criadoPor: c.nome } }, { merge: true });
    if (!ant.exists) lojasAviso.slice(0, 50).forEach((l) => notificar(tx, c.tid, "LOJA", "CAMPANHA", `Nova campanha: ${camp.nome} (${d.de.split("-").reverse().join("/")} a ${d.ate.split("-").reverse().join("/")}).`, ref.id, l));
    a.registrar({ operacao: ant.exists ? "Campanha alterada" : "Campanha criada", uid: c.uid, nome: c.nome, papel: c.papel, alvo: camp.nome, depois: { ...camp, regras: void 0 } });
    a.fechar();
  });
  return { id: ref.id };
});
async function apurarCampanha(c, k) {
  const por = await realizados(c.tid, k.de, k.ate, k.filtro, k.lojaIds?.length ? k.lojaIds : null);
  const l = Object.entries(por[k.participantes]).map(([id2, ind]) => ({ id: id2, nome: ind.nome, valor: r2(valorCriterio(k.criterio, ind)) }));
  return premiar(classificar(l), k.premios || [], k.metaMinima || 0);
}
var resultadoCampanha = chamada("resultadoCampanha", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "campanhas.ver");
  const k = await col11(c, "campanhas").doc(String(req.data?.id || "")).get();
  if (!k.exists) throw erro("not-found", "Campanha n\xE3o encontrada.");
  if (c.escopo !== "todas" && k.get("lojaIds")?.length && !k.get("lojaIds").some((l) => c.lojas.includes(l))) throw erro("permission-denied", "Esta campanha n\xE3o \xE9 das suas lojas.");
  return { classificacao: k.get("resultado")?.classificacao || await apurarCampanha(c, k.data()), encerrada: !!k.get("resultado") };
});
var encerrarCampanha = chamada("encerrarCampanha", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "campanhas.cadastrar");
  const ref = col11(c, "campanhas").doc(String(d.id || "")), k0 = await ref.get();
  if (!k0.exists || k0.get("status") !== "ATIVA") throw erro("failed-precondition", "Campanha n\xE3o est\xE1 ativa.");
  if (d.cancelar === true) {
    const motivo = texto(d.motivo, 300);
    if (!motivo) throw erro("invalid-argument", "Informe o motivo do cancelamento.");
    await db.runTransaction(async (tx) => {
      await tx.get(ref);
      const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
      tx.update(ref, { status: "CANCELADA", canceladaPor: c.nome, canceladaEm: agora(), motivo });
      a.registrar({ operacao: "Campanha cancelada", uid: c.uid, nome: c.nome, papel: c.papel, alvo: k0.get("nome"), motivo });
      a.fechar();
    });
    return { ok: true };
  }
  if (agora() < k0.get("ate")) throw erro("failed-precondition", "A campanha ainda n\xE3o terminou.");
  const classificacao = await apurarCampanha(c, k0.data());
  return db.runTransaction(async (tx) => {
    const k = await tx.get(ref);
    if (k.get("status") !== "ATIVA") throw erro("failed-precondition", "Campanha j\xE1 encerrada.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: "ENCERRADA", resultado: { em: agora(), por: c.nome, classificacao } });
    for (const x of classificacao) {
      if (!x.premio) continue;
      if (k.get("participantes") !== "LOJA") notificar(tx, c.tid, x.id, "CAMPANHA", `Campanha ${k.get("nome")}: voc\xEA ficou em ${x.posicao}\xBA e ganhou ${x.premio.descricao || "R$ " + x.premio.valor.toFixed(2)}.`, ref.id);
      if (k.get("participantes") !== "LOJA" && x.premio.valor > 0) tx.set(col11(c, "comissoes").doc(`premio_${ref.id}_${x.id}`), {
        tipo: "PREMIO_CAMPANHA",
        campanhaId: ref.id,
        uid: x.id,
        nome: x.nome,
        papel: k.get("participantes"),
        lojaId: null,
        lojaNome: null,
        mes: mesAtual(),
        linhas: [{ descricao: `${x.posicao}\xBA lugar na campanha ${k.get("nome")}`, base: x.valor, regra: "Premia\xE7\xE3o de campanha", valor: x.premio.valor }],
        total: x.premio.valor,
        status: "CONFIRMADA",
        criadoEm: agora(),
        atualizadoEm: agora(),
        historico: [evento2(c, "Pr\xEAmio lan\xE7ado no encerramento da campanha")]
      });
    }
    a.registrar({ operacao: "Campanha encerrada", uid: c.uid, nome: c.nome, papel: c.papel, alvo: k.get("nome"), depois: { premiados: classificacao.filter((x) => x.premio).map((x) => `${x.posicao}\xBA ${x.nome}`) } });
    a.fechar();
    return { classificacao };
  });
});
var ranking2 = chamada("ranking", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "ranking.ver");
  const periodo2 = ["DIA", "SEMANA", "MES"].includes(d.periodo) ? d.periodo : "MES", criterio = d.criterio in CRITERIOS ? d.criterio : "aparelhos";
  const entidade = ["VENDEDOR", "GERENTE", "LOJA"].includes(d.entidade) ? d.entidade : "VENDEDOR";
  const ref = DATA.test(d.data || "") ? d.data : new Date(agora() - BR2).toISOString().slice(0, 10);
  if ((criterio === "metas" || criterio === "desempenho") && periodo2 !== "MES") throw erro("invalid-argument", "Metas e desempenho s\xE3o apurados no m\xEAs.");
  let de, ate;
  if (periodo2 === "DIA") {
    de = diaMs(ref);
    ate = diaMs(ref, true);
  } else if (periodo2 === "SEMANA") {
    const x = /* @__PURE__ */ new Date(ref + "T12:00:00Z"), dow = (x.getUTCDay() + 6) % 7, seg2 = new Date(x.getTime() - dow * 864e5).toISOString().slice(0, 10);
    de = diaMs(seg2);
    ate = de + 7 * 864e5 - 1;
  } else ({ de, ate } = limitesMes(ref.slice(0, 7)));
  let lojas = c.escopo === "todas" ? null : c.lojas;
  if (d.lojaId) {
    if (lojas && !lojas.includes(d.lojaId)) throw erro("permission-denied", "Esta loja n\xE3o est\xE1 entre as suas lojas autorizadas.");
    lojas = [String(d.lojaId)];
  }
  const por = await realizados(c.tid, de, ate, void 0, lojas);
  const metas = {}, nomes = {};
  if (criterio === "metas" || criterio === "desempenho") {
    const mes = ref.slice(0, 7), dias = diasDoMes(mes, agora());
    (await col11(c, "metas").where("mes", "==", mes).get()).docs.forEach((m) => {
      const a = m.get("alvo");
      if (a.tipo !== entidade || lojas && !(a.tipo === "LOJA" ? lojas.includes(a.id) : a.lojaId && lojas.includes(a.lojaId))) return;
      nomes[a.id] = a.nome;
      metas[a.id] = m.get("fechamento")?.progresso || progressoMeta(m.get("itens"), doAlvo(por, a), dias.passados, dias.total);
    });
  }
  const ids = /* @__PURE__ */ new Set([...Object.keys(por[entidade]), ...Object.keys(metas)]);
  const l = [...ids].map((id2) => ({ id: id2, nome: por[entidade][id2]?.nome || nomes[id2] || "", valor: r2(valorCriterio(criterio, por[entidade][id2] || zerados(), metas[id2])) }));
  return { periodo: periodo2, de, ate, criterio, entidade, classificacao: classificar(l).slice(0, 100) };
});
var metaInt = (tid) => T4(tid).collection("meta").doc("integracaoMetas");
var salvarIntegracaoMetas = chamada("salvarIntegracaoMetas", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "configuracoes.alterar");
  exigirPermissao(c, "metas.cadastrar");
  const ativo = d.ativo === true, url = String(d.url || "").trim(), segredo = String(d.segredo || "");
  const escolheu = typeof d.usarPlataforma === "boolean", usarPlataforma = d.usarPlataforma === true;
  if (ativo && !/^https:\/\/[^\s/]+\.[^\s]+$/.test(url)) throw erro("invalid-argument", "Informe o endere\xE7o https do servidor do Minhas Metas.");
  if (segredo && segredo.length < 32) throw erro("invalid-argument", "O segredo compartilhado precisa ter pelo menos 32 caracteres.");
  const ant = await metaInt(c.tid).get();
  if (ativo && !segredo && !ant.get("segredo")) throw erro("invalid-argument", "Informe o segredo compartilhado com o Minhas Metas.");
  const k = segredo ? await chaveDaEmpresa(c.tid) : null;
  await db.runTransaction(async (tx) => {
    await tx.get(metaInt(c.tid));
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const usa = escolheu ? usarPlataforma : ant.get("usarPlataforma") === true;
    tx.set(metaInt(c.tid), { ativo, url, ...k ? { segredo: cifrar(k, segredo) } : {}, ...escolheu ? { usarPlataforma, desligadoPelaEmpresa: !usarPlataforma, consentimento: { usarPlataforma, em: agora(), uid: c.uid, nome: c.nome } } : {}, atualizadoEm: agora(), atualizadoPor: c.nome }, { merge: true });
    tx.set(db.collection("integracoesAtivas").doc(c.tid), { metas: ativo || usa, em: agora() }, { merge: true });
    a.registrar({ operacao: escolheu && !ativo ? usarPlataforma ? "Empresa autorizou o envio ao Minhas Metas" : "Empresa desligou o envio ao Minhas Metas" : ativo ? "Integra\xE7\xE3o Minhas Metas ligada" : "Integra\xE7\xE3o Minhas Metas desligada", uid: c.uid, nome: c.nome, papel: c.papel, alvo: url || null, depois: { ativo, url, segredoTrocado: !!segredo, usarPlataforma: usa } });
    a.fechar();
  });
  return { ok: true };
});
async function destinoMetas(tid) {
  const cfg = await metaInt(tid).get();
  if (cfg.get("ativo") && cfg.get("url") && cfg.get("segredo")) return { url: String(cfg.get("url")), segredo: decifrar(await chaveDaEmpresa(tid), cfg.get("segredo")), origem: "EMPRESA" };
  const p = cfg.get("usarPlataforma") === true ? await metasPlataforma() : null;
  if (p) return { ...p, origem: "PLATAFORMA" };
  return null;
}
async function enviarMinhasMetas(tid, mes) {
  const dest = await destinoMetas(tid);
  if (!dest) return { ok: false, mensagem: "O envio ao Minhas Metas est\xE1 desligado nesta empresa. Quem administra a empresa liga em Metas, no quadro do Minhas Metas.", pessoas: 0 };
  const { de, ate } = limitesMes(mes), por = await realizados(tid, de, ate);
  const [emp, lojasSnap, membros] = await Promise.all([T4(tid).get(), T4(tid).collection("lojas").get(), T4(tid).collection("membros").where("status", "==", "ATIVO").get()]);
  const lojas = lojasSnap.docs.filter((l) => l.get("ativa") !== false && l.get("situacao") !== "INATIVA").map((l) => ({ id: l.id, codigo: String(l.get("codigo") || l.id), nome: String(l.get("nome") || l.get("codigo") || "Loja") }));
  const master = (m) => m.get("origem") === "ADMIN_MASTER_TESTE";
  const liberados = await sincronizarLogins(tid, String(emp.get("nome") || ""), membros.docs).catch(() => /* @__PURE__ */ new Set());
  const ms2 = membros.docs.filter((m) => !master(m) && ["VENDEDOR", "GERENTE"].includes(m.get("papel")) && m.get("cpf"));
  const pessoas = ms2.map((m) => {
    const i = por.VENDEDOR[m.id] || zerados();
    return { uid: m.id, matricula: m.get("matricula") || "", cpf: m.get("cpf"), nome: m.get("nome"), papel: m.get("papel"), aprovado: liberados.has(m.id), lojas: m.get("lojas") || [], aparelhos: i.aparelhos, aparelhosValor: i.aparelhosValor, capas: i.capas, peliculas: i.peliculas, acessorios: i.acessorios, acessoriosValor: i.acessoriosValor, outrosAcessoriosValor: i.outrosAcessoriosValor, faturamento: i.faturamento };
  });
  const donos = membros.docs.filter((m) => m.get("papel") === "ADMIN" || master(m)).map((m) => ({ uid: m.id, matricula: m.get("matricula") || "", cpf: m.get("cpf") || "", nome: m.get("nome") || "", aprovado: liberados.has(m.id) }));
  const corpo = JSON.stringify({ origem: "DATACON", acao: "datacon", empresa: tid, empresaCodigo: tid.startsWith("DEMO-") ? tid : emp.get("codigo") || codigoEmpresa(tid), empresaNome: emp.get("nome") || "", mes, enviadoEm: agora(), completo: true, lojas, pessoas, donos }), ts = String(agora());
  const assinatura2 = createHmac2("sha256", dest.segredo).update(`${ts}.${corpo}`).digest("hex");
  let ok = false, msg = "";
  try {
    const r = await fetch(dest.url, { method: "POST", headers: { "Content-Type": "application/json", "X-Datacon-Ts": ts, "X-Datacon-Assinatura": assinatura2 }, body: corpo, signal: AbortSignal.timeout(2e4) });
    const j = await r.json().catch(() => ({}));
    ok = r.ok;
    msg = ok ? `${j.gravados ?? 0} pessoa(s) de ${j.escopos ?? lojas.length} loja(s) atualizada(s) no Minhas Metas` : j.erro || `HTTP ${r.status}`;
  } catch (e) {
    msg = e?.name === "TimeoutError" ? "O servidor do Minhas Metas n\xE3o respondeu." : String(e?.message || e);
  }
  await metaInt(tid).set({ ultimoEnvio: { em: agora(), mes, ok, mensagem: msg.slice(0, 300), pessoas: pessoas.length, origem: dest.origem } }, { merge: true });
  return { ok, mensagem: msg, pessoas: pessoas.length };
}
var statusIntegracaoMetas = chamada("statusIntegracaoMetas", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "configuracoes.alterar");
  const m = await metaInt(c.tid).get();
  return { plataforma: await metasNaPlataforma(), usarPlataforma: m.get("usarPlataforma") === true, consentimento: m.get("consentimento") || null, ativo: !!m.get("ativo"), url: m.get("url") || "", temSegredo: !!m.get("segredo"), ultimoEnvio: m.get("ultimoEnvio") || null, atualizadoPor: m.get("atualizadoPor") || null };
});
var enviarMinhasMetasAgora = chamada("enviarMinhasMetasAgora", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "configuracoes.alterar");
  return enviarMinhasMetas(c.tid, mesAtual());
});
var integracaoMetasAgendada = onSchedule({ schedule: "every 60 minutes", region: REGIAO, timeZone: "America/Sao_Paulo" }, async () => {
  const ids = (await db.collection("integracoesAtivas").where("metas", "==", true).get()).docs.map((d) => d.id);
  const hoje2 = new Date(agora() - BR2), mes = mesAtual(), ant = mesDe(agora() - 6 * 864e5);
  for (const id2 of ids) {
    const t = { id: id2 }, e = await T4(t.id).get();
    if (e.get("situacao") !== "ATIVA") continue;
    if (hoje2.getUTCDate() <= 5 && ant !== mes) await enviarMinhasMetas(t.id, ant).catch(() => null);
    await enviarMinhasMetas(t.id, mes).catch(() => null);
  }
});
var PENDENTES = db.collection("metasPendentes");
var metasPorVenda = onDocumentWritten({ document: "tenants/{tid}/vendas/{vid}", region: REGIAO }, async (ev2) => {
  await PENDENTES.doc(String(ev2.params.tid)).set({ em: agora() }, { merge: true });
});
var metasPendentesAgendada = onSchedule({ schedule: "every 5 minutes", region: REGIAO, timeZone: "America/Sao_Paulo" }, async () => {
  const mes = mesAtual();
  for (const p of (await PENDENTES.limit(100).get()).docs) {
    const marcada = Number(p.get("em")) || 0;
    const e = await T4(p.id).get();
    if (e.exists && e.get("situacao") === "ATIVA") await enviarMinhasMetas(p.id, mes).catch(() => null);
    const agoraP = await p.ref.get();
    if (!agoraP.exists || Number(agoraP.get("em")) <= marcada) await p.ref.delete().catch(() => null);
  }
});
var statusMetasPlataforma = chamada("statusMetasPlataforma", async (req) => {
  await exigirPlataforma(req, ["OWNER"]);
  const c = await CFG_METAS.get(), porVariavel = env3("MINHAS_METAS_SEGREDO").length >= 32;
  let teste = null;
  if (req.data?.testar) {
    const d = await metasPlataforma();
    if (!d) teste = { ok: false, mensagem: "Integra\xE7\xE3o desligada." };
    else try {
      const corpo = JSON.stringify({ origem: "DATACON", acao: "ping" }), ts = String(agora());
      const r = await fetch(d.url, { method: "POST", headers: { "Content-Type": "application/json", "X-Datacon-Ts": ts, "X-Datacon-Assinatura": createHmac2("sha256", d.segredo).update(`${ts}.${corpo}`).digest("hex") }, body: corpo, signal: AbortSignal.timeout(15e3) });
      const j = await r.json().catch(() => ({}));
      teste = r.ok ? { ok: true, mensagem: "Conectado ao Minhas Metas da NexumCell." } : { ok: false, mensagem: j.erro || `HTTP ${r.status}` };
    } catch (e) {
      teste = { ok: false, mensagem: e?.name === "TimeoutError" ? "O servidor da NexumCell n\xE3o respondeu." : String(e?.message || e) };
    }
  }
  return { ativo: porVariavel || !!c.get("ativo"), porVariavel, url: c.get("url") || urlMinhasMetas(), temSegredo: porVariavel || !!c.get("segredo"), atualizadoPor: c.get("atualizadoPor") || null, teste };
});
var salvarMetasPlataforma = chamada("salvarMetasPlataforma", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]), d = req.data || {};
  const ativo = d.ativo === true, url = String(d.url || "").trim() || urlMinhasMetas();
  if (!/^https:\/\/[^\s/]+\.[^\s]+$/.test(url)) throw erro("invalid-argument", "Informe o endere\xE7o https do servidor da NexumCell (\u2026/api/datacon-metas).");
  let segredo = String(d.segredo || "");
  if (d.gerar === true) segredo = randomBytes6(32).toString("hex");
  if (segredo && segredo.length < 32) throw erro("invalid-argument", "O segredo precisa ter pelo menos 32 caracteres.");
  const ant = await CFG_METAS.get();
  if (ativo && !segredo && !ant.get("segredo")) throw erro("invalid-argument", "Gere ou informe o segredo compartilhado.");
  const k = segredo ? await chaveDaPlataforma() : null;
  await db.runTransaction(async (tx) => {
    await tx.get(CFG_METAS);
    const a = await prepararAuditoria(db, tx, "plataforma");
    tx.set(CFG_METAS, { ativo, url, ...k ? { segredo: cifrar(k, segredo) } : {}, atualizadoEm: agora(), atualizadoPor: p.nome }, { merge: true });
    a.registrar({ operacao: ativo ? "Envio ao Minhas Metas ligado" : "Envio ao Minhas Metas desligado", uid: p.uid, nome: p.nome, papel: "OWNER", alvo: url, depois: { ativo, segredoTrocado: !!segredo } });
    a.fechar();
  });
  return { ok: true, segredoGerado: d.gerar === true ? segredo : null };
});

// ../functions/src/suporte.ts
init_idEmpresa2();
init_contexto();
init_comum();
init_auditoria();
init_valida();
init_perms();
init_ajuda();
init_valida();
init_centralSuporte();
init_suporteMais();
init_suporteExtra();
init_vendas();
var ordemNoTexto = (t) => {
  const m = String(t || "").match(/\bVEN[\s-]?\d{1,6}\b/i);
  return m ? normOrdem(m[0]) : "";
};
var CH5 = db.collection("suporteChamados");
var brlB = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
var dataB = (ms2) => ms2 ? new Date(ms2).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
var PROXIMO = {
  ORCAMENTO: '\xC9 um or\xE7amento: para virar venda, abra em Ordens e protocolos e toque em "Converter em venda".',
  DESCONTO_PENDENTE: "O desconto est\xE1 aguardando a autoriza\xE7\xE3o do gerente ou do administrador. Sem pagamento em at\xE9 1 hora, a ordem \xE9 cancelada sozinha.",
  AGUARDANDO_PAGAMENTO: "O cliente paga no caixa da loja. Sem pagamento em at\xE9 1 hora, a ordem \xE9 cancelada sozinha e os produtos voltam ao estoque.",
  PAGA: "Venda conclu\xEDda. O comprovante e a guia de garantia podem ser gerados de novo em Ordens e protocolos.",
  CANCELADA: "A ordem foi cancelada e os produtos voltaram ao estoque.",
  DEVOLVIDA: "Os produtos voltaram ao estoque e o valor foi devolvido ao cliente."
};
async function situacaoOrdemBot(c, prot) {
  const ix = await db.collection("tenants").doc(c.tid).collection("indices").doc("prot_" + prot).get();
  if (!ix.exists) return { ok: false, t: `N\xE3o encontrei a ordem ${prot} na ${c.empresaNome}. Confira o n\xFAmero no comprovante ou em Ordens e protocolos e me mande de novo.` };
  const v = (await db.collection("tenants").doc(c.tid).collection("vendas").doc(String(ix.get("id"))).get()).data();
  if (!v) return { ok: false, t: `N\xE3o encontrei a ordem ${prot}.` };
  if (c.escopo === "proprio" && v.vendedorUid !== c.uid) return { ok: false, t: `A ordem ${prot} \xE9 de outro vendedor, ent\xE3o n\xE3o posso mostrar os detalhes para voc\xEA. Pe\xE7a ao seu gerente.` };
  if (c.escopo === "lojas" && !(c.lojas || []).includes(v.lojaId)) return { ok: false, t: `A ordem ${prot} \xE9 de uma loja que n\xE3o \xE9 sua.` };
  const pago = (v.pagamentos || []).reduce((a, p) => a + (Number(p.valor) || 0), 0);
  const itens = (v.itens || []).slice(0, 6).map((i) => `\u2022 ${i.qtd > 1 ? `${i.qtd}x ` : ""}${i.descricao} (${brlB(i.total)})`).join("\n");
  const venc = ["AGUARDANDO_PAGAMENTO", "DESCONTO_PENDENTE"].includes(v.status) && v.reservaAte ? `
Prazo para pagar: at\xE9 ${dataB(v.reservaAte)}` : "";
  return { ok: true, t: `Ordem ${v.protocolo}
Situa\xE7\xE3o: ${STATUS_VENDA[v.status]?.rotulo || v.status}
Loja: ${v.lojaNome || "\u2014"} \xB7 vendedor ${v.vendedorNome || "\u2014"}
Criada em ${dataB(v.criadoEm)}
Total: ${brlB(v.total)}${pago ? ` \xB7 pago ${brlB(pago)}` : ""}${venc}${itens ? `

Itens:
${itens}` : ""}

${PROXIMO[v.status] || ""}${v.canceladaPeloSolution ? "\nCancelada pelo SOLUTION." : ""}`.trim() };
}
var SINAIS_RISCO = [
  [/cancel\w* (o |meu )?(contrato|plano|sistema|assinatura)|vou (sair|trocar de sistema)|nao quero mais o sistema/, "Falou em cancelar o sistema"],
  [/procon|advogad|processar|reclame ?aqui|justica/, "Falou em Procon, Reclame Aqui ou justi\xE7a"],
  [/absurd|pessim|horrivel|ridicul|vergonh|palhacada|incompeten|descaso|lixo de sistema/, "Est\xE1 irritado(a)"],
  [/perdendo (venda|cliente|dinheiro)|loja parada|nao consigo vender|prejuizo/, "Diz que est\xE1 perdendo vendas"],
  [/ja (falei|pedi|abri) (varias|mil|muitas)|de novo esse|toda vez|ninguem resolve|ninguem responde/, "Problema que se repete"]
];
function sinaisDeRisco(t) {
  const x = String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return SINAIS_RISCO.filter(([r]) => r.test(x)).map(([, m]) => m);
}
var BOTOES_ORDEM = [{ id: "ordem", t: "Consultar outra ordem" }, { id: "cancelar", t: "Preciso cancelar esta ordem" }, { id: "resolvido", t: "Resolveu" }, { id: "atendente", t: "Falar com um atendente" }];
var MAX_MSGS4 = 300;
var comArtigo = (ids, base = []) => {
  const k = ids?.[0];
  return k?.startsWith("kb_") && (base.find((x) => x.id === k)?.imagens || 0) > 0 ? { artigo: k.slice(3) } : {};
};
var podeCancelar = (papel) => ["ADMIN", "GERENTE"].includes(papel);
var menuPara = (papel) => MENU_CHAT.filter((b) => b.id !== "cancelar" || podeCancelar(papel));
var botoesOrdem = (papel) => BOTOES_ORDEM.filter((b) => b.id !== "cancelar" || podeCancelar(papel));
var MENU_CHAT = [
  { id: "ordem", t: "Consultar ordem" },
  { id: "venda", t: "Fazer uma venda" },
  { id: "caixa", t: "Caixa e pagamento" },
  { id: "estoque", t: "Estoque e IMEI" },
  { id: "cliente", t: "Cadastro de cliente" },
  { id: "acesso", t: "Acesso e senha" },
  { id: "metas", t: "Minhas Metas e comiss\xF5es" },
  { id: "troca", t: "Troca e devolu\xE7\xE3o" },
  { id: "cancelar", t: "Cancelar uma venda" },
  { id: "erro", t: "Erro no sistema" },
  { id: "outro", t: "Outro assunto" },
  { id: "atendente", t: "Falar com um atendente" }
];
var OPCOES = {
  ordem: { categoria: "FUNCIONALIDADE", pede: "Me passe o n\xFAmero da ordem (est\xE1 no comprovante e em Ordens e protocolos). Pode ser VEN-000123 ou s\xF3 o n\xFAmero, por exemplo 123." },
  venda: { categoria: "FUNCIONALIDADE", artigo: "venda" },
  caixa: { categoria: "FUNCIONALIDADE", artigo: "caixa" },
  estoque: { categoria: "FUNCIONALIDADE", artigo: "estoque" },
  cliente: { categoria: "CADASTRO", pede: "Qual \xE9 a d\xFAvida sobre o cadastro do cliente? (N\xE3o escreva CPF nem telefone do cliente aqui.)" },
  acesso: { categoria: "LOGIN", artigo: "login" },
  metas: { categoria: "FUNCIONALIDADE", artigo: "metas" },
  troca: { categoria: "FUNCIONALIDADE", artigo: "devolucao" },
  cancelar: { categoria: "CANCELAMENTO", artigo: "cancelamento" },
  erro: { categoria: "PROBLEMA", pede: "Descreva o erro: em qual tela aconteceu, o que voc\xEA tocou e a mensagem que apareceu." },
  outro: { categoria: "OUTRO", pede: "Pode escrever a sua d\xFAvida (ex.: \u201Ccomo fa\xE7o uma venda?\u201D, \u201Ccomo abro o caixa?\u201D)." }
};
var BOTOES_AJUDA = [{ id: "resolvido", t: "Resolveu" }, { id: "atendente", t: "N\xE3o resolveu, falar com um atendente" }, { id: "menu", t: "Outro assunto" }];
var FRASE_HUMANO = "Sua solicita\xE7\xE3o precisa de detalhamentos mais precisos, ent\xE3o vou chamar um atendente.";
var ASSISTENTE = "Assistente DATACON";
var PRAZO_RET = 72;
var msgHumano = (_protocolo, fora) => ({ de: "bot", t: `${FRASE_HUMANO}

O atendente vai te passar o n\xFAmero do protocolo assim que assumir. Ele responde por aqui, mesmo se voc\xEA fechar e abrir o chat. O prazo de retorno \xE9 de at\xE9 ${PRAZO_RET} horas (normalmente bem antes).${fora ? `

${fora}` : ""}`, em: agora() + 1, por: ASSISTENTE });
var pedeHumano = (t) => /(falar|chamar|quero|preciso).{0,15}(atendente|humano|pessoa|suporte)/.test(t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());
var ehDono = (c, ch) => ch.get("uid") === c.uid;
function exigirChamado(c, ch) {
  if (!ch.exists || ch.get("tid") !== c.tid) throw erro("not-found", "Chamado n\xE3o encontrado.");
  if (!ehDono(c, ch) && !pode(c.papel, "suporte.alterar", c.overrides)) throw erro("permission-denied", "Este chamado \xE9 de outra pessoa.");
}
var abrirChamado = chamada("abrirChamado", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  PRAZO_RET = (await configSuporte()).prazoRetornoHoras || 72;
  exigirPermissao(c, "suporte.cadastrar");
  const inicio = d.inicio === true;
  const categoria = d.categoria in CATEGORIAS_SUPORTE ? d.categoria : "OUTRO", assunto = inicio ? "Atendimento pelo chat" : texto(d.assunto, 120), msg = inicio ? "" : texto(d.mensagem, 4e3);
  if (!assunto || !msg && !inicio) throw erro("invalid-argument", "Escreva o assunto e a mensagem.");
  const histUser = await CH5.where("uid", "==", c.uid).orderBy("criadoEm", "desc").limit(12).get().catch(() => null);
  const motivosRisco = [
    ...histUser?.docs.some((h) => (h.get("avaliacao")?.nota || 5) <= 2 && (h.get("criadoEm") || 0) > agora() - 60 * 864e5) ? ["Deu nota baixa em atendimento recente"] : [],
    ...(histUser?.docs.filter((h) => (h.get("criadoEm") || 0) > agora() - 7 * 864e5).length || 0) >= 4 ? ["Muitos chamados nos \xFAltimos 7 dias"] : [],
    ...sinaisDeRisco(`${assunto} ${msg}`)
  ];
  if ((await CH5.where("uid", "==", c.uid).orderBy("criadoEm", "desc").limit(50).get()).docs.filter((x) => Number(x.get("criadoEm")) >= agora() - 36e5).length >= ((await configSuporte()).maxChamadosHora || 10)) throw erro("resource-exhausted", "Voc\xEA j\xE1 abriu muitos chamados na \xFAltima hora. Continue nos que est\xE3o abertos.");
  let lojaId = null, lojaNome = null;
  if (d.lojaId) {
    if (c.escopo !== "todas" && !c.lojas.includes(String(d.lojaId))) throw erro("permission-denied", "Loja n\xE3o autorizada.");
    const l = await c.tenantRef.collection("lojas").doc(String(d.lojaId)).get();
    if (l.exists) {
      lojaId = l.id;
      lojaNome = l.get("nome");
    }
  }
  const direto = !inicio && (categoria === "CANCELAMENTO" || d.atendente === true);
  const base = direto || inicio ? [] : await artigosDaBase();
  const auto = direto || inicio ? null : respostaAutomatica(`${assunto} ${msg}`, base);
  const ref = CH5.doc();
  const msgs = inicio ? [] : [{ de: "user", t: msg, em: agora(), por: c.nome }];
  if (auto) msgs.push({ de: "bot", t: auto.texto, em: agora() + 1, por: ASSISTENTE, botoes: BOTOES_AJUDA, ...comArtigo(auto.artigos, base) });
  else if (!direto && !inicio) msgs.push({ de: "bot", t: "N\xE3o encontrei uma resposta pronta para isso. Estou passando para a equipe do SOLUTION.", em: agora() + 1, por: ASSISTENTE });
  const humano = !auto && !inicio;
  const fora = humano ? await avisoForaDoHorario() : null;
  if (fora) msgs.push({ de: "bot", t: fora, em: agora() + 2, por: ASSISTENTE });
  if (humano) msgs.push({ de: "bot", t: "O atendente vai te passar o n\xFAmero do protocolo assim que assumir o atendimento.", em: agora() + 3, por: ASSISTENTE });
  await db.runTransaction(async (tx) => {
    const p = null;
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (inicio) msgs.push({ de: "bot", t: `Ol\xE1, ${c.nome.split(" ")[0]}! Seja bem-vindo(a) ao atendimento do DATACON.

Como posso ajudar? Escolha um assunto abaixo ou escreva a sua d\xFAvida. Se for sobre uma venda, informe o n\xFAmero da ordem (ex.: VEN-000123).`, em: agora(), por: ASSISTENTE, botoes: menuPara(c.papel) });
    tx.create(ref, {
      ...motivosRisco.length ? { risco: { nivel: "ALTO", motivos: motivosRisco, em: agora() }, prioridade: "ALTA" } : {},
      protocolo: p,
      tid: c.tid,
      empresaCodigo: codigoEmpresa(c.tid),
      empresaId: c.empresaId || await garantirIdEmpresa(c.tid).catch(() => ""),
      empresaNome: c.empresaNome,
      origemChat: inicio,
      lojaId,
      lojaNome,
      uid: c.uid,
      nome: c.nome,
      papel: c.papel,
      categoria,
      assunto,
      referencia: texto(d.referencia, 40) || null,
      ordemProtocolo: ordemNoTexto(`${d.referencia || ""} ${assunto} ${msg}`) || null,
      status: humano ? "HUMANO" : "BOT",
      msgs,
      artigos: auto?.artigos || [],
      criadoEm: agora(),
      atualizadoEm: agora(),
      ...humano ? { encaminhadoEm: agora(), naoLidoEquipe: true } : {},
      naoLidoUsuario: false
    });
    if (categoria === "CANCELAMENTO") notificar(tx, c.tid, "ADMIN", "CANCELAMENTO_SOLICITADO", `${c.nome} abriu uma solicita\xE7\xE3o de cancelamento no SOLUTION${d.referencia ? ` (ref. ${texto(d.referencia, 40)})` : ""}.`, ref.id);
    if (!inicio) a.registrar({ operacao: "Chamado aberto no SOLUTION", uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: assunto, depois: { categoria, assunto } });
    a.fechar();
  });
  return { id: ref.id, protocolo: null, status: humano ? "HUMANO" : "BOT" };
});
var opcaoChamado = chamada("opcaoChamado", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, opcao = String(d.opcao || ""), ref = CH5.doc(String(d.id || ""));
  exigirPermissao(c, "suporte.cadastrar");
  const rotulo = MENU_CHAT.find((b) => b.id === opcao)?.t || (opcao === "menu" ? "Outro assunto" : "");
  const fora = opcao === "atendente" ? await avisoForaDoHorario() : null;
  const kb = OPCOES[opcao]?.artigo ? (await artigosDaBase()).find((x) => x.substitui === OPCOES[opcao].artigo) : null;
  if (!rotulo) throw erro("invalid-argument", "Op\xE7\xE3o inv\xE1lida.");
  const r = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    exigirChamado(c, s);
    if (!ehDono(c, s)) throw erro("permission-denied", "Este chamado \xE9 de outra pessoa.");
    if (s.get("status") !== "BOT") throw erro("failed-precondition", "O chamado j\xE1 est\xE1 com um atendente ou foi conclu\xEDdo.");
    const msgs = [{ de: "user", t: rotulo, em: agora(), por: c.nome }], up = { atualizadoEm: agora() };
    if (opcao === "atendente") {
      msgs.push(msgHumano(null, fora));
      Object.assign(up, { status: "HUMANO", encaminhadoEm: agora(), naoLidoEquipe: true });
    } else if (opcao === "cancelar" && !podeCancelar(c.papel)) {
      msgs.push({ de: "bot", t: "O cancelamento de uma venda s\xF3 pode ser pedido pelo gerente ou pelo administrador da loja. Pe\xE7a ao seu gerente para chamar o SOLUTION com o n\xFAmero da ordem e o motivo.", em: agora() + 1, por: ASSISTENTE, botoes: [{ id: "ordem", t: "Consultar uma ordem" }, { id: "menu", t: "Outro assunto" }] });
    } else if (opcao === "cancelar") {
      msgs.push({ de: "bot", t: `Cancelamento de ordem \xE9 feito pela equipe do SOLUTION.${s.get("ordemProtocolo") ? ` J\xE1 deixei a ordem ${s.get("ordemProtocolo")} separada para o atendente.` : " Escreva aqui o n\xFAmero da ordem e o motivo (por exemplo: desist\xEAncia do cliente)."}

Se a venda j\xE1 foi paga, os produtos voltam ao estoque e o valor \xE9 devolvido ao cliente em dinheiro, saindo do caixa da loja.`, em: agora() + 1, por: ASSISTENTE }, msgHumano(null, fora));
      Object.assign(up, { status: "HUMANO", encaminhadoEm: agora(), naoLidoEquipe: true, categoria: "CANCELAMENTO", prioridade: "ALTA", ...s.get("assunto") === "Atendimento pelo chat" ? { assunto: "Cancelar uma venda" } : {} });
      notificar(tx, c.tid, "ADMIN", "CANCELAMENTO_SOLICITADO", `${c.nome} pediu o cancelamento de uma ordem ao SOLUTION${s.get("ordemProtocolo") ? ` (${s.get("ordemProtocolo")})` : ""}.`, ref.id);
    } else if (opcao === "menu") msgs.push({ de: "bot", t: "Certo! Sobre o que voc\xEA quer falar?", em: agora() + 1, por: ASSISTENTE, botoes: menuPara(c.papel) });
    else {
      const o = OPCOES[opcao], art = kb || (o.artigo ? ARTIGOS.find((x) => x.id === o.artigo) : null);
      Object.assign(up, { categoria: o.categoria, aguardaOrdem: opcao === "ordem", ...s.get("assunto") === "Atendimento pelo chat" ? { assunto: rotulo } : {} });
      msgs.push(art ? { de: "bot", t: `${art.titulo}
${art.texto}

Isso resolveu?`, em: agora() + 1, por: ASSISTENTE, botoes: BOTOES_AJUDA, ...kb && (kb.imagens || 0) > 0 ? { artigo: kb.id.slice(3) } : {} } : { de: "bot", t: o.pede || "Pode escrever.", em: agora() + 1, por: ASSISTENTE, botoes: [{ id: "menu", t: "Outro assunto" }] });
      if (o.categoria === "CANCELAMENTO") notificar(tx, c.tid, "ADMIN", "CANCELAMENTO_SOLICITADO", `${c.nome} pediu ajuda para cancelar uma venda pelo chat do SOLUTION.`, ref.id);
    }
    tx.update(ref, { ...up, msgs: [...s.get("msgs") || [], ...msgs].slice(-MAX_MSGS4) });
    return up.status === "HUMANO";
  });
  return { ok: r };
});
var mensagemChamado = chamada("mensagemChamado", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, t = texto(d.texto, 4e3);
  exigirPermissao(c, "suporte.cadastrar");
  if (!t && !d.anexo) throw erro("invalid-argument", "Escreva a mensagem.");
  const ref = CH5.doc(String(d.id || ""));
  {
    const s0 = await ref.get();
    exigirChamado(c, s0);
    if (s0.get("status") === "CONCLUIDO") throw erro("failed-precondition", "Este atendimento foi encerrado. Para continuar, inicie um novo chat.");
  }
  const arquivo2 = d.anexo ? await salvarAnexo(`suporte/${ref.id}`, d.anexo, c.uid) : null;
  const base = await artigosDaBase(), fora = await avisoForaDoHorario();
  const s1 = await ref.get();
  const protBot = s1.get("status") === "BOT" && ehDono(c, s1) && t && !arquivo2 ? ordemNoTexto(t) || (s1.get("aguardaOrdem") && /\d/.test(t) ? normOrdem(t) : "") : "";
  const ordemBot = protBot ? await situacaoOrdemBot(c, protBot) : null;
  const viaIA = !ordemBot && s1.get("status") === "BOT" && ehDono(c, s1) && t && !arquivo2 && !pedeHumano(t) && !respostaAutomatica(t, base) ? await respostaIAChat(t) : null;
  const r = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    exigirChamado(c, s);
    if (s.get("status") === "CONCLUIDO") throw erro("failed-precondition", "Este atendimento foi encerrado. Para continuar, inicie um novo chat.");
    const interno = !ehDono(c, s);
    const msgs = [{ de: interno ? "interno" : "user", t: t || (arquivo2 ? `Arquivo: ${arquivo2.nome}` : ""), em: agora(), por: interno ? `${c.nome} (suporte interno)` : c.nome, ...arquivo2 ? { arquivo: arquivo2 } : {} }];
    let status = s.get("status");
    if (status === "BOT" && !interno && ordemBot) msgs.push({ de: "bot", t: ordemBot.t, em: agora() + 1, por: ASSISTENTE, botoes: botoesOrdem(c.papel) });
    else if (status === "BOT" && !interno) {
      const auto = arquivo2 || pedeHumano(t) ? null : respostaAutomatica(t, base);
      msgs.push(auto ? { de: "bot", t: auto.texto, em: agora() + 1, por: ASSISTENTE, botoes: BOTOES_AJUDA, ...comArtigo(auto.artigos, base) } : viaIA ? { de: "bot", t: `${viaIA}

Isso resolveu?`, em: agora() + 1, por: ASSISTENTE, botoes: BOTOES_AJUDA, ia: true } : msgHumano(null, fora));
      if (!auto && !viaIA) status = "HUMANO";
    }
    const ord = !interno && !s.get("ordemProtocolo") ? ordemNoTexto(t) : "";
    const sinais = !interno ? sinaisDeRisco(t) : [], riscoAnt = s.get("risco")?.motivos || [];
    const risco = sinais.some((x) => !riscoAnt.includes(x)) ? { nivel: "ALTO", motivos: [.../* @__PURE__ */ new Set([...riscoAnt, ...sinais])].slice(0, 6), em: agora() } : null;
    tx.update(ref, {
      ...risco ? { risco, ...["BAIXA", "NORMAL", void 0, null].includes(s.get("prioridade")) ? { prioridade: "ALTA" } : {} } : {},
      msgs: [...s.get("msgs") || [], ...msgs].slice(-MAX_MSGS4),
      status,
      atualizadoEm: agora(),
      ...ordemBot ? { aguardaOrdem: false, ...ordemBot.ok ? { ordemProtocolo: protBot, referencia: s.get("referencia") || protBot } : {} } : {},
      ...ord ? { ordemProtocolo: ord, referencia: s.get("referencia") || ord } : {},
      ...status === "HUMANO" ? { naoLidoEquipe: !interno || s.get("naoLidoEquipe") } : {},
      ...status === "HUMANO" && s.get("status") !== "HUMANO" ? { encaminhadoEm: agora(), concluidoEm: null } : {},
      ...interno ? { naoLidoUsuario: true } : {}
    });
    if (interno) notificar(tx, c.tid, s.get("uid"), "CHAMADO_RESPONDIDO", `Atendimento${s.get("protocolo") ? ` ${s.get("protocolo")}` : ""} respondido pelo suporte interno da empresa.`, ref.id);
    return { status };
  });
  return { status: r.status };
});
var pedirAtendente = chamada("pedirAtendente", async (req) => {
  const c = await exigirEmpresa(req), ref = CH5.doc(String(req.data?.id || ""));
  exigirPermissao(c, "suporte.cadastrar");
  const fora = await avisoForaDoHorario();
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    exigirChamado(c, s);
    if (s.get("status") !== "BOT") throw erro("failed-precondition", "O chamado j\xE1 est\xE1 com a equipe ou foi conclu\xEDdo.");
    tx.update(ref, { status: "HUMANO", encaminhadoEm: agora(), naoLidoEquipe: true, atualizadoEm: agora(), msgs: [...s.get("msgs") || [], { de: "bot", t: `Certo. Passei o seu chamado para a equipe do SOLUTION. Voc\xEA recebe uma notifica\xE7\xE3o quando responderem.${fora ? `

${fora}` : ""}`, em: agora(), por: "Assistente DATACON" }].slice(-MAX_MSGS4) });
  });
  return { ok: true };
});
var concluirChamado = chamada("concluirChamado", async (req) => {
  const c = await exigirEmpresa(req), ref = CH5.doc(String(req.data?.id || ""));
  exigirPermissao(c, "suporte.cadastrar");
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    exigirChamado(c, s);
    if (s.get("status") === "CONCLUIDO") throw erro("failed-precondition", "Chamado j\xE1 conclu\xEDdo.");
    tx.update(ref, { status: "CONCLUIDO", concluidoEm: agora(), concluidoPor: c.nome, resolvidoPelaAssistente: s.get("status") === "BOT", atualizadoEm: agora() });
  });
  return { ok: true };
});
var avaliarChamado = chamada("avaliarChamado", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, ref = CH5.doc(String(d.id || "")), nota = Math.round(Number(d.nota));
  if (!(nota >= 1 && nota <= 5)) throw erro("invalid-argument", "Escolha uma nota de 1 a 5.");
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.get("tid") !== c.tid || !ehDono(c, s)) throw erro("permission-denied", "S\xF3 quem abriu avalia o chamado.");
    if (s.get("status") !== "CONCLUIDO") throw erro("failed-precondition", "A avalia\xE7\xE3o abre quando o chamado for conclu\xEDdo.");
    if (s.get("avaliacao")) throw erro("already-exists", "Chamado j\xE1 avaliado.");
    const avaliacao = { nota, resolvido: d.resolvido === void 0 ? null : !!d.resolvido, comentario: texto(d.comentario, 500), motivo: texto(d.motivo, 60) || null, em: agora() };
    tx.update(ref, { avaliacao, ...nota <= 2 ? { alertaNotaBaixa: true } : {} });
  });
  return { ok: true };
});
var atualizarChamado = chamada("atualizarChamado", async (req) => {
  const c = await exigirEmpresa(req), s = await CH5.doc(String(req.data?.id || "")).get();
  exigirChamado(c, s);
  if (ehDono(c, s) && s.get("naoLidoUsuario")) await s.ref.update({ naoLidoUsuario: false });
  return { ok: true };
});
var responderFormularioChamado = chamada("responderFormularioChamado", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, ref = CH5.doc(String(d.id || ""));
  const v = {};
  for (const [k, x] of Object.entries(d.valores || {})) v[texto(k, 30)] = texto(x, 200);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    exigirChamado(c, s);
    if (!ehDono(c, s)) throw erro("permission-denied", "S\xF3 quem abriu responde o formul\xE1rio.");
    if (s.get("status") === "CONCLUIDO") throw erro("failed-precondition", "Este atendimento foi encerrado. Para continuar, inicie um novo chat.");
    const ms2 = [...s.get("msgs") || []], i = ms2.map((m) => !!m.formulario && !m.formulario.respondido).lastIndexOf(true);
    if (i < 0) throw erro("failed-precondition", "N\xE3o h\xE1 formul\xE1rio para responder.");
    const campos2 = ms2[i].formulario.campos || [];
    for (const f of campos2) if (f.obrig && !String(v[f.k] ?? f.v ?? "").trim()) throw erro("invalid-argument", `Preencha: ${f.rot}.`);
    const valores = Object.fromEntries(campos2.map((f) => [f.k, String(v[f.k] ?? f.v ?? "").trim()]));
    ms2[i] = { ...ms2[i], formulario: { ...ms2[i].formulario, respondido: true, respondidoEm: agora(), valores } };
    ms2.push({ de: "user", t: campos2.map((f) => `${f.rot}: ${valores[f.k] || "\u2014"}`).join("\n"), em: agora(), por: c.nome, formularioResposta: true });
    const ord = ordemNoTexto(valores.ordem || "");
    tx.update(ref, { msgs: ms2.slice(-MAX_MSGS4), identificacao: valores, atualizadoEm: agora(), naoLidoEquipe: true, ...ord && !s.get("ordemProtocolo") ? { ordemProtocolo: ord } : {} });
  });
  return { ok: true };
});

// ../functions/src/index.ts
init_centralSuporte();

// ../functions/src/garantias.ts
init_functions();
init_firestore();
init_contexto();
init_comum();
init_auditoria();
init_valida();
var DIA7 = 864e5;
var PRAZO_REPARO_DIAS = 30;
var ETAPAS = {
  ENVIADA: { rotulo: "Enviada para a assist\xEAncia t\xE9cnica", de: ["ABERTA"] },
  EM_REPARO: { rotulo: "Em reparo", de: ["ABERTA", "ENVIADA"] },
  PRONTA: { rotulo: "Pronta para retirada", de: ["ABERTA", "ENVIADA", "EM_REPARO"] },
  ENTREGUE: { rotulo: "Entregue ao cliente", de: ["PRONTA"] },
  RECUSADA: { rotulo: "Recusada (fora da garantia ou mau uso)", de: ["ABERTA", "ENVIADA", "EM_REPARO"] },
  TROCA: { rotulo: "Resolvida com troca do aparelho", de: ["ABERTA", "ENVIADA", "EM_REPARO", "PRONTA"] },
  CANCELADA: { rotulo: "Cancelada", de: ["ABERTA"] }
};
var FINAIS = ["ENTREGUE", "RECUSADA", "TROCA", "CANCELADA"];
function situacaoGarantia(ap, agoraMs) {
  if (ap.status !== "VENDIDO" || !ap.garantiaAte) return { situacao: "SEM_GARANTIA", diasRestantes: 0 };
  const dias = Math.ceil((ap.garantiaAte - agoraMs) / DIA7);
  return dias >= 0 ? { situacao: "EM_GARANTIA", diasRestantes: dias } : { situacao: "VENCIDA", diasRestantes: dias };
}
async function acharAparelho(c, d) {
  const A = c.tenantRef.collection("aparelhos");
  const imei = soDigitos(d.imei), cod = texto(d.codigo, 20).toUpperCase(), prot = texto(d.protocolo, 30).toUpperCase();
  if (imei.length === 15) return (await A.where("imei", "==", imei).limit(1).get()).docs[0];
  if (cod) return (await A.where("codigo", "==", cod).limit(1).get()).docs[0];
  if (prot) {
    const v = (await c.tenantRef.collection("vendas").where("protocolo", "==", prot).limit(1).get()).docs[0];
    if (!v) return void 0;
    const ids = (v.get("itens") || []).filter((i) => i.itemTipo === "APARELHO").map((i) => i.itemId);
    return ids.length ? await A.doc(ids[0]).get() : void 0;
  }
  throw erro("invalid-argument", "Informe o IMEI (15 d\xEDgitos), o c\xF3digo do aparelho ou o protocolo da venda.");
}
function dadosGarantia(ap, v) {
  const g = situacaoGarantia(ap.data(), agora());
  return {
    aparelho: { id: ap.id, codigo: ap.get("codigo"), imei: ap.get("imei"), descricao: [ap.get("marca"), ap.get("modelo"), ap.get("capacidade"), ap.get("cor")].filter(Boolean).join(" "), status: ap.get("status") },
    venda: v?.exists ? {
      id: v.id,
      protocolo: v.get("protocolo"),
      em: v.get("pagaEm") || v.get("criadoEm"),
      lojaId: v.get("lojaId"),
      lojaNome: v.get("lojaNome"),
      vendedorNome: v.get("vendedorNome"),
      notaFiscal: v.get("notaFiscal")?.numero ? { numero: v.get("notaFiscal").numero, serie: v.get("notaFiscal").serie, chave: v.get("notaFiscal").chave, status: v.get("notaFiscal").status } : null
    } : null,
    cliente: v?.exists ? { id: v.get("clienteId"), nome: v.get("clienteNome"), cpfMasc: v.get("clienteCpfMasc") || null } : null,
    garantiaAte: ap.get("garantiaAte") || null,
    ...g
  };
}
var consultarGarantia = chamada("consultarGarantia", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "garantias.ver");
  const ap = await acharAparelho(c, req.data || {});
  if (!ap?.exists) throw erro("not-found", "Aparelho n\xE3o encontrado nesta empresa.");
  const v = ap.get("venda")?.id ? await c.tenantRef.collection("vendas").doc(ap.get("venda").id).get() : null;
  const loja = v?.exists ? v.get("lojaId") : ap.get("lojaId");
  if (c.escopo !== "todas" && !c.lojas.includes(loja)) throw erro("permission-denied", "Este aparelho foi vendido em uma loja fora do seu alcance. Pe\xE7a para a loja da venda ou para o administrador.");
  if (c.escopo === "proprio" && v?.exists && v.get("vendedorUid") !== c.uid) throw erro("permission-denied", "Voc\xEA s\xF3 consulta garantias das suas vendas. Pe\xE7a ao gerente.");
  const ass = await c.tenantRef.collection("assistencias").where("aparelho.id", "==", ap.id).orderBy("criadoEm", "desc").limit(20).get();
  return { ...dadosGarantia(ap, v), assistencias: ass.docs.map((a) => ({ id: a.id, codigo: a.get("codigo"), status: a.get("status"), defeito: a.get("defeito"), criadoEm: a.get("criadoEm") })) };
});
var abrirAssistencia = chamada("abrirAssistencia", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "garantias.cadastrar");
  const lojaId = String(d.lojaId || "");
  exigirLoja(c, lojaId);
  const defeito = texto(d.defeito, 1e3), estado = texto(d.estado, 500);
  if (!defeito) throw erro("invalid-argument", "Descreva o defeito relatado pelo cliente.");
  const acessorios = (Array.isArray(d.acessorios) ? d.acessorios : []).map((x) => texto(x, 60)).filter(Boolean).slice(0, 10);
  const apRef = c.tenantRef.collection("aparelhos").doc(String(d.aparelhoId || "")), ref = c.tenantRef.collection("assistencias").doc(), cont = c.tenantRef.collection("meta").doc("contadores");
  const loja = await c.tenantRef.collection("lojas").doc(lojaId).get();
  if (!loja.exists) throw erro("invalid-argument", "Loja inv\xE1lida.");
  return db.runTransaction(async (tx) => {
    const ap = await tx.get(apRef), ct = await tx.get(cont);
    if (!ap.exists) throw erro("not-found", "Aparelho n\xE3o encontrado.");
    if (ap.get("status") !== "VENDIDO") throw erro("failed-precondition", 'S\xF3 aparelho vendido tem garantia ao cliente. Aparelho do estoque com defeito usa a movimenta\xE7\xE3o "assist\xEAncia".');
    if (ap.get("assistenciaAberta")) throw erro("failed-precondition", `J\xE1 existe a assist\xEAncia ${ap.get("assistenciaAberta").codigo} aberta para este aparelho.`);
    const v = ap.get("venda")?.id ? await tx.get(c.tenantRef.collection("vendas").doc(ap.get("venda").id)) : null;
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const g = dadosGarantia(ap, v), n = (Number(ct.get("AST")) || 0) + 1, cod = codigo("AST", n);
    if (g.situacao !== "EM_GARANTIA" && d.foraDaGarantia !== true) throw erro("failed-precondition", `Garantia vencida em ${new Date(ap.get("garantiaAte") - 3 * 36e5).toISOString().slice(0, 10).split("-").reverse().join("/")}. Confirme para abrir como servi\xE7o fora da garantia.`);
    tx.set(cont, { AST: n }, { merge: true });
    const doc = {
      codigo: cod,
      status: "ABERTA",
      emGarantia: g.situacao === "EM_GARANTIA",
      garantiaAte: g.garantiaAte,
      aparelho: g.aparelho,
      venda: g.venda,
      cliente: g.cliente,
      lojaId,
      lojaNome: loja.get("nome"),
      defeito,
      estado,
      acessorios,
      senhaInformada: d.senhaInformada === true,
      contato: texto(d.contato, 60) || null,
      prazoLegal: agora() + PRAZO_REPARO_DIAS * DIA7,
      assistenciaTecnica: null,
      laudo: null,
      criadoEm: agora(),
      criadoPor: c.nome,
      criadoUid: c.uid,
      atualizadoEm: agora(),
      historico: [{ em: agora(), por: c.nome, evento: `Assist\xEAncia aberta ${g.situacao === "EM_GARANTIA" ? "na garantia" : "fora da garantia"}`, obs: defeito }]
    };
    tx.create(ref, doc);
    tx.update(apRef, { assistenciaAberta: { id: ref.id, codigo: cod } });
    notificar(tx, c.tid, "LOJA", "ASSISTENCIA", `Assist\xEAncia ${cod} aberta: ${g.aparelho.descricao} (IMEI ${g.aparelho.imei}).`, ref.id, lojaId);
    a.registrar({ operacao: "Assist\xEAncia aberta", uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: `${cod} ${g.aparelho.imei}`, depois: { emGarantia: doc.emGarantia, defeito } });
    a.fechar();
    return { id: ref.id, ...doc };
  });
});
var atualizarAssistencia = chamada("atualizarAssistencia", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "garantias.cadastrar");
  const etapa2 = String(d.etapa || ""), obs = texto(d.obs, 1e3), ref = c.tenantRef.collection("assistencias").doc(String(d.id || ""));
  if (!ETAPAS[etapa2] && etapa2 !== "NOTA") throw erro("invalid-argument", "Etapa inv\xE1lida.");
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Assist\xEAncia n\xE3o encontrada.");
    exigirLoja(c, s.get("lojaId"));
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (etapa2 === "NOTA") {
      if (!obs) throw erro("invalid-argument", "Escreva a anota\xE7\xE3o.");
      tx.update(ref, { historico: FieldValue.arrayUnion({ em: agora(), por: c.nome, evento: "Anota\xE7\xE3o", obs }), atualizadoEm: agora() });
      a.fechar();
      return;
    }
    if (!ETAPAS[etapa2].de.includes(s.get("status"))) throw erro("failed-precondition", `N\xE3o d\xE1 para ir de "${s.get("status")}" para "${ETAPAS[etapa2].rotulo}".`);
    if (["RECUSADA", "CANCELADA", "TROCA"].includes(etapa2) && !obs) throw erro("invalid-argument", "Informe o motivo.");
    if (etapa2 === "ENVIADA" && !texto(d.assistenciaTecnica, 120)) throw erro("invalid-argument", "Informe para qual assist\xEAncia t\xE9cnica foi enviado.");
    const upd = { status: etapa2, atualizadoEm: agora(), historico: FieldValue.arrayUnion({ em: agora(), por: c.nome, evento: ETAPAS[etapa2].rotulo, obs: obs || null }) };
    if (etapa2 === "ENVIADA") upd.assistenciaTecnica = { nome: texto(d.assistenciaTecnica, 120), os: texto(d.os, 40) || null, enviadoEm: agora() };
    if (etapa2 === "PRONTA" || etapa2 === "RECUSADA") upd.laudo = texto(d.laudo, 2e3) || obs || null;
    if (etapa2 === "TROCA") upd.troca = { protocolo: texto(d.protocoloTroca, 30) || null };
    if (FINAIS.includes(etapa2)) upd.encerradoEm = agora();
    tx.update(ref, upd);
    if (FINAIS.includes(etapa2)) tx.update(c.tenantRef.collection("aparelhos").doc(s.get("aparelho").id), { assistenciaAberta: FieldValue.delete() });
    if (etapa2 === "PRONTA") notificar(tx, c.tid, "LOJA", "ASSISTENCIA", `Assist\xEAncia ${s.get("codigo")} pronta: avise o cliente ${s.get("cliente")?.nome || ""} para retirar.`, ref.id, s.get("lojaId"));
    a.registrar({ operacao: `Assist\xEAncia: ${ETAPAS[etapa2].rotulo}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get("lojaId"), alvo: s.get("codigo"), antes: { status: s.get("status") }, depois: { status: etapa2 }, motivo: obs || void 0 });
    a.fechar();
  });
  return { ok: true };
});
var garantiasVencendo = chamada("garantiasVencendo", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "garantias.ver");
  const dias = Math.max(1, Math.min(90, Number(req.data?.dias) || 30));
  const s = await c.tenantRef.collection("aparelhos").where("status", "==", "VENDIDO").where("garantiaAte", ">=", agora()).where("garantiaAte", "<=", agora() + dias * DIA7).orderBy("garantiaAte").limit(500).get();
  const l = s.docs.filter((d) => c.escopo === "todas" || c.lojas.includes(d.get("lojaId")));
  const vendas2 = await Promise.all(l.map((d) => d.get("venda")?.id ? c.tenantRef.collection("vendas").doc(d.get("venda").id).get() : Promise.resolve(null)));
  return { itens: l.map((d, i) => ({ d, v: vendas2[i] })).filter(({ v }) => c.escopo !== "proprio" || v?.get("vendedorUid") === c.uid).map(({ d, v }) => dadosGarantia(d, v)) };
});
var alertasGarantia = onSchedule({ schedule: "20 7 * * *", region: REGIAO, timeZone: "America/Sao_Paulo" }, async () => {
  const ts = await db.collection("tenants").where("situacao", "==", "ATIVA").get();
  const ini = agora() + 7 * DIA7, fim = ini + DIA7;
  for (const t of ts.docs) {
    const lote = db.batch();
    let n = 0;
    const venc = await t.ref.collection("aparelhos").where("status", "==", "VENDIDO").where("garantiaAte", ">=", ini).where("garantiaAte", "<", fim).get();
    const porLoja = {};
    venc.docs.forEach((d) => {
      (porLoja[d.get("lojaId")] ||= []).push(`${d.get("codigo")} (${d.get("marca")} ${d.get("modelo")})`);
    });
    for (const [lojaId, l] of Object.entries(porLoja)) {
      lote.create(t.ref.collection("notificacoes").doc(), { para: "LOJA", lojaId, tipo: "GARANTIA_VENCENDO", texto: `${l.length} garantia(s) vencem em 7 dias: ${l.slice(0, 6).join(", ")}${l.length > 6 ? "\u2026" : ""}`, ref: null, lida: false, em: agora() });
      n++;
    }
    const abertas = await t.ref.collection("assistencias").where("status", "in", ["ABERTA", "ENVIADA", "EM_REPARO"]).get();
    for (const a of abertas.docs) {
      const falta = Math.ceil((a.get("prazoLegal") - agora()) / DIA7), marco = falta <= 0 ? "vencido" : falta <= 5 ? "5" : falta <= 10 ? "10" : null;
      if (!marco || a.get("avisoPrazo") === marco) continue;
      lote.create(t.ref.collection("notificacoes").doc(), { para: "LOJA", lojaId: a.get("lojaId"), tipo: "ASSISTENCIA_PRAZO", texto: marco === "vencido" ? `Assist\xEAncia ${a.get("codigo")} passou de 30 dias: o cliente pode exigir troca, devolu\xE7\xE3o do valor ou abatimento.` : `Assist\xEAncia ${a.get("codigo")}: faltam ${falta} dia(s) para o prazo de 30 dias.`, ref: a.id, lida: false, em: agora() });
      if (marco === "vencido") lote.create(t.ref.collection("notificacoes").doc(), { para: "ADMIN", lojaId: a.get("lojaId"), tipo: "ASSISTENCIA_PRAZO", texto: `Assist\xEAncia ${a.get("codigo")} (${a.get("lojaNome")}) passou do prazo legal de 30 dias.`, ref: a.id, lida: false, em: agora() });
      lote.update(a.ref, { avisoPrazo: marco });
      n++;
    }
    if (n) await lote.commit();
  }
});

// ../functions/src/documentos.ts
init_storage();
init_contexto();
init_comum();
init_auditoria();
init_valida();
import { createHash as createHash3 } from "node:crypto";
var CATEGORIAS_DOC = {
  NOTA_FISCAL: "Nota fiscal",
  COMPROVANTE: "Comprovante",
  FORNECEDOR: "Documento de fornecedor",
  PEDIDO_COMPRA: "Pedido de compra",
  TERMO: "Termo",
  TRANSFERENCIA: "Transfer\xEAncia",
  ASSISTENCIA: "Assist\xEAncia t\xE9cnica",
  ADMINISTRATIVO: "Documento administrativo"
};
var VINCULOS = { VENDA: "vendas", PEDIDO_COMPRA: "pedidosCompra", TRANSFERENCIA: "transferencias", FORNECEDOR: "fornecedores", ASSISTENCIA: "assistencias" };
var MAX_BYTES = 6 * 1024 * 1024;
function tipoReal(b) {
  if (b.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  const ini = b.subarray(0, 200).toString("utf8").replace(/^﻿/, "").trimStart();
  if (ini.startsWith("<?xml") || /^<(nfeProc|NFe|CFe|procEventoNFe)\b/.test(ini)) return "application/xml";
  return null;
}
var EXT = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/xml": "xml" };
function podeVerDoc(c, d) {
  if (["ADMIN", "FINANCEIRO"].includes(c.papel)) return true;
  if (d.categoria === "ADMINISTRATIVO") return false;
  if (c.escopo === "todas") return true;
  return !!d.lojaId && c.lojas.includes(d.lojaId);
}
var enviarDocumento = chamada("enviarDocumento", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "documentos.cadastrar");
  const categoria = d.categoria in CATEGORIAS_DOC ? d.categoria : null;
  if (!categoria) throw erro("invalid-argument", "Escolha a categoria do documento.");
  if (categoria === "ADMINISTRATIVO" && !["ADMIN", "FINANCEIRO"].includes(c.papel)) throw erro("permission-denied", "Documento administrativo \xE9 enviado pelo administrador ou financeiro.");
  const nome = texto(d.nome, 120).replace(/[\\/:*?"<>|]/g, "_");
  if (!nome) throw erro("invalid-argument", "D\xEA um nome ao documento.");
  const b64 = String(d.base64 || "");
  if (!/^[A-Za-z0-9+/=\s]+$/.test(b64)) throw erro("invalid-argument", "Arquivo inv\xE1lido.");
  const bytes = Buffer.from(b64, "base64");
  if (!bytes.length || bytes.length > MAX_BYTES) throw erro("invalid-argument", "O arquivo precisa ter at\xE9 6 MB.");
  const mime = tipoReal(bytes);
  if (!mime) throw erro("invalid-argument", "Formato n\xE3o aceito. Envie PDF, JPG, PNG, WEBP ou XML de nota fiscal.");
  let lojaId = d.lojaId ? String(d.lojaId) : null;
  let vinculo = null;
  if (d.vinculo?.tipo) {
    const col13 = VINCULOS[d.vinculo.tipo];
    if (!col13) throw erro("invalid-argument", "V\xEDnculo inv\xE1lido.");
    const v = await c.tenantRef.collection(col13).doc(String(d.vinculo.id || "")).get();
    if (!v.exists) throw erro("not-found", "O registro ligado ao documento n\xE3o existe.");
    const lv = v.get("lojaId") || v.get("origemId") || null;
    if (lv) {
      exigirLoja(c, lv);
      lojaId = lojaId || lv;
    }
    vinculo = { tipo: d.vinculo.tipo, id: v.id, rotulo: v.get("protocolo") || v.get("codigo") || v.get("nome") || v.id };
  }
  if (categoria === "ADMINISTRATIVO") lojaId = null;
  else if (lojaId) exigirLoja(c, lojaId);
  if (categoria !== "ADMINISTRATIVO" && !lojaId && c.escopo !== "todas") throw erro("invalid-argument", "Escolha a loja do documento.");
  const ref = c.tenantRef.collection("documentos").doc(), caminho2 = `tenants/${c.tid}/documentos/${ref.id}.${EXT[mime]}`;
  const sha2562 = createHash3("sha256").update(bytes).digest("hex");
  await getStorage().bucket().file(caminho2).save(bytes, { contentType: mime, resumable: false, metadata: { metadata: { tid: c.tid, enviadoPor: c.uid, sha256: sha2562 } } });
  try {
    await db.runTransaction(async (tx) => {
      const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
      tx.create(ref, { categoria, nome, descricao: texto(d.descricao, 300) || null, mime, tamanho: bytes.length, sha256: sha2562, caminho: caminho2, vinculo, lojaId, status: "ATIVO", enviadoPor: c.nome, enviadoUid: c.uid, enviadoEm: agora() });
      a.registrar({ operacao: "Documento enviado", uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: `${CATEGORIAS_DOC[categoria]}: ${nome}`, depois: { sha256: sha2562, tamanho: bytes.length, vinculo: vinculo?.rotulo || null } });
      a.fechar();
    });
  } catch (e) {
    await getStorage().bucket().file(caminho2).delete().catch(() => null);
    throw e;
  }
  return { id: ref.id, sha256: sha2562 };
});
var baixarDocumento = chamada("baixarDocumento", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "documentos.ver");
  const ref = c.tenantRef.collection("documentos").doc(String(req.data?.id || "")), s = await ref.get();
  if (!s.exists || s.get("status") !== "ATIVO") throw erro("not-found", "Documento n\xE3o encontrado.");
  if (!podeVerDoc(c, s.data())) throw erro("permission-denied", "Voc\xEA n\xE3o tem acesso a este documento.");
  const [bytes] = await getStorage().bucket().file(s.get("caminho")).download();
  if (createHash3("sha256").update(bytes).digest("hex") !== s.get("sha256")) throw erro("failed-precondition", "O arquivo guardado n\xE3o confere com o original (SHA-256). Avise o administrador.");
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    a.registrar({ operacao: "Documento baixado", uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get("lojaId"), alvo: `${CATEGORIAS_DOC[s.get("categoria")]}: ${s.get("nome")}` });
    a.fechar();
  });
  return { nome: `${s.get("nome")}.${EXT[s.get("mime")] || "bin"}`, mime: s.get("mime"), base64: bytes.toString("base64") };
});
var excluirDocumento = chamada("excluirDocumento", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "documentos.alterar");
  const motivo = texto(d.motivo, 300);
  if (!motivo) throw erro("invalid-argument", "Informe o motivo.");
  const ref = c.tenantRef.collection("documentos").doc(String(d.id || ""));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.get("status") !== "ATIVO") throw erro("not-found", "Documento n\xE3o encontrado.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: "EXCLUIDO", excluidoPor: c.nome, excluidoEm: agora(), motivoExclusao: motivo });
    a.registrar({ operacao: "Documento exclu\xEDdo", uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get("lojaId"), alvo: `${CATEGORIAS_DOC[s.get("categoria")]}: ${s.get("nome")}`, motivo });
    a.fechar();
  });
  return { ok: true };
});

// ../functions/src/avisos.ts
init_functions();
init_functions();
init_contexto();
init_comum();
init_auditoria();
init_cifra();
init_chaves();
import { createHmac as createHmac3 } from "node:crypto";

// ../functions/src/lib/avisos.ts
var TIPOS_AVISO2 = {
  NOVA_VENDA: { nome: "Nova venda" },
  PAGAMENTO_CONFIRMADO: { nome: "Pagamento confirmado" },
  PAGAMENTO_PENDENTE: { nome: "Pagamento pendente" },
  RESERVA_VENCIDA: { nome: "Reserva vencida" },
  DESCONTO: { nome: "Desconto para autorizar" },
  CANCELAMENTO: { nome: "Venda cancelada" },
  CANCELAMENTO_SOLICITADO: { nome: "Cancelamento solicitado", critico: true },
  CANCELAMENTO_ADMINISTRATIVO: { nome: "Cancelamento pela plataforma", critico: true },
  ESTORNO: { nome: "Estorno" },
  ESTOQUE_BAIXO: { nome: "Estoque baixo" },
  ESTOQUE_ESGOTADO: { nome: "Estoque esgotado" },
  PRODUTO_PARADO: { nome: "Produto parado" },
  IDADE_ESTOQUE: { nome: "Idade do estoque" },
  DIVERGENCIA_ESTOQUE: { nome: "Diverg\xEAncia de estoque", critico: true },
  DIVERGENCIA_CAIXA: { nome: "Diverg\xEAncia de caixa", critico: true },
  TRANSFERENCIA: { nome: "Transfer\xEAncia" },
  COMPRA: { nome: "Compras" },
  APROVACAO_USUARIO: { nome: "Aprova\xE7\xE3o de cadastro" },
  APROVACAO_CADASTRO: { nome: "Cadastro da empresa" },
  USUARIO_ATIVO: { nome: "Acesso ativado" },
  CHAMADO_RESPONDIDO: { nome: "Chamado respondido" },
  META: { nome: "Metas" },
  META_ATINGIDA: { nome: "Meta atingida" },
  COMISSAO: { nome: "Comiss\xF5es" },
  CAMPANHA: { nome: "Campanhas" },
  ASSISTENCIA: { nome: "Assist\xEAncia t\xE9cnica" },
  ASSISTENCIA_PRAZO: { nome: "Prazo da assist\xEAncia", critico: true },
  GARANTIA_VENCENDO: { nome: "Garantia vencendo" },
  RESUMO_DIARIO: { nome: "Resumo di\xE1rio" },
  SITUACAO_EMPRESA: { nome: "Situa\xE7\xE3o da empresa", critico: true },
  ATIVIDADE_SUSPEITA: { nome: "Atividade suspeita", critico: true }
};
var silenciaveis = (l) => (Array.isArray(l) ? l : []).map(String).filter((t) => TIPOS_AVISO2[t] && !TIPOS_AVISO2[t].critico);

// ../functions/src/avisos.ts
init_comissoes();
var T10 = (tid) => db.collection("tenants").doc(tid);
var brl3 = (v) => "R$ " + (Number(v) || 0).toFixed(2).replace(".", ",");
var aviso = (tid, x) => T10(tid).collection("notificacoes").doc().create({ ref: null, lojaId: null, ...x, lida: false, em: agora() });
var avisoNovaVenda = onDocumentCreated({ document: "tenants/{tid}/vendas/{vid}", region: REGIAO }, async (ev2) => {
  const v = ev2.data?.data();
  if (!v || v.tipo !== "VENDA") return;
  await aviso(ev2.params.tid, { para: "LOJA", lojaId: v.lojaId, tipo: "NOVA_VENDA", texto: `Nova venda ${v.protocolo} de ${v.vendedorNome}: ${brl3(v.total)}.`, ref: ev2.params.vid });
});
var avisosPeriodicos = onSchedule({ schedule: "5 * * * *", region: REGIAO, timeZone: "America/Sao_Paulo" }, async () => {
  const ts = await db.collection("tenants").where("situacao", "==", "ATIVA").get();
  const mes = new Date(agora() - 3 * 36e5).toISOString().slice(0, 7);
  for (const t of ts.docs) {
    try {
      const pend = await t.ref.collection("vendas").where("status", "==", "AGUARDANDO_PAGAMENTO").where("criadoEm", "<=", agora() - 2 * 36e5).limit(200).get();
      for (const v of pend.docs) {
        if (v.get("avisoPendente")) continue;
        await aviso(t.id, { para: "LOJA", lojaId: v.get("lojaId"), tipo: "PAGAMENTO_PENDENTE", texto: `Venda ${v.get("protocolo")} (${v.get("vendedorNome")}) aguarda pagamento h\xE1 mais de 2 horas: ${brl3(v.get("total"))}.`, ref: v.id });
        await v.ref.update({ avisoPendente: agora() });
      }
      const ms2 = (await t.ref.collection("metas").where("mes", "==", mes).get()).docs.filter((m) => !m.get("fechamento"));
      if (!ms2.length) continue;
      const { de, ate } = limitesMes(mes), dias = diasDoMes(mes, agora()), por = await realizados(t.id, de, ate);
      for (const m of ms2) {
        const alvo2 = m.get("alvo"), p = progressoMeta(m.get("itens"), doAlvo(por, alvo2), dias.passados, dias.total), ja = m.get("avisos") || {};
        const novas = p.linhas.filter((l) => l.pct >= 100 && !ja[l.indicador]);
        if (!novas.length) continue;
        const txt = `${alvo2.tipo === "LOJA" ? `A loja ${alvo2.nome}` : alvo2.nome} bateu a meta de ${novas.map((l) => l.nome.toLowerCase()).join(", ")} (${novas.map((l) => `${l.pct}%`.replace(".", ",")).join(", ")}).`;
        if (alvo2.tipo === "LOJA") await aviso(t.id, { para: "LOJA", lojaId: alvo2.id, tipo: "META_ATINGIDA", texto: txt });
        else await aviso(t.id, { para: alvo2.id, tipo: "META_ATINGIDA", texto: `Parab\xE9ns! Voc\xEA bateu a meta de ${novas.map((l) => l.nome.toLowerCase()).join(", ")}.` });
        await aviso(t.id, { para: "ADMIN", tipo: "META_ATINGIDA", texto: txt });
        await m.ref.update(Object.fromEntries(novas.map((l) => [`avisos.${l.indicador}`, agora()])));
      }
    } catch (e) {
      console.error("avisosPeriodicos", t.id, e);
    }
  }
});
var salvarPreferenciasAvisos = chamada("salvarPreferenciasAvisos", async (req) => {
  const c = await exigirEmpresa(req), mudos = silenciaveis(req.data?.mudos);
  await c.tenantRef.collection("preferencias").doc(c.uid).set({ mudos, atualizadoEm: agora() }, { merge: true });
  return { mudos };
});
var WH = (tid) => T10(tid).collection("meta").doc("webhookAvisos");
var salvarWebhookAvisos = chamada("salvarWebhookAvisos", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "configuracoes.alterar");
  const ativo = d.ativo === true, url = String(d.url || "").trim(), segredo = String(d.segredo || "");
  const tipos = (Array.isArray(d.tipos) ? d.tipos : []).map(String).filter((x) => TIPOS_AVISO2[x]);
  if (ativo && !/^https:\/\/[^\s/]+\.[^\s]+$/.test(url)) throw erro("invalid-argument", "Informe um endere\xE7o https.");
  if (ativo && !tipos.length) throw erro("invalid-argument", "Escolha os tipos de aviso enviados.");
  if (segredo && segredo.length < 32) throw erro("invalid-argument", "O segredo precisa ter pelo menos 32 caracteres.");
  const ant = await WH(c.tid).get();
  if (ativo && !segredo && !ant.get("segredo")) throw erro("invalid-argument", "Informe o segredo para assinar os envios.");
  const k = segredo ? await chaveDaEmpresa(c.tid) : null;
  await db.runTransaction(async (tx) => {
    await tx.get(WH(c.tid));
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(WH(c.tid), { ativo, url, tipos, ...k ? { segredo: cifrar(k, segredo) } : {}, atualizadoEm: agora(), atualizadoPor: c.nome }, { merge: true });
    a.registrar({ operacao: ativo ? "Integra\xE7\xE3o de avisos ligada" : "Integra\xE7\xE3o de avisos desligada", uid: c.uid, nome: c.nome, papel: c.papel, alvo: url || null, depois: { ativo, url, tipos } });
    a.fechar();
  });
  return { ok: true };
});
var statusWebhookAvisos = chamada("statusWebhookAvisos", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "configuracoes.alterar");
  const s = await WH(c.tid).get();
  return { ativo: !!s.get("ativo"), url: s.get("url") || "", tipos: s.get("tipos") || [], temSegredo: !!s.get("segredo"), ultimoEnvio: s.get("ultimoEnvio") || null };
});
var enviarWebhookAviso = onDocumentCreated({ document: "tenants/{tid}/notificacoes/{id}", region: REGIAO }, async (ev2) => {
  const n = ev2.data?.data();
  if (!n) return;
  const cfg = await WH(ev2.params.tid).get();
  if (!cfg.get("ativo") || !(cfg.get("tipos") || []).includes(n.tipo)) return;
  const segredo = decifrar(await chaveDaEmpresa(ev2.params.tid), cfg.get("segredo"));
  const corpo = JSON.stringify({ origem: "DATACON", id: ev2.params.id, tipo: n.tipo, tipoNome: TIPOS_AVISO2[n.tipo]?.nome || n.tipo, texto: n.texto, destino: ["ADMIN", "LOJA"].includes(n.para) ? n.para : "PESSOA", lojaId: n.lojaId || null, em: n.em });
  const ts = String(agora());
  let ok = false, msg = "";
  try {
    const r = await fetch(cfg.get("url"), { method: "POST", headers: { "Content-Type": "application/json", "X-Datacon-Ts": ts, "X-Datacon-Assinatura": createHmac3("sha256", segredo).update(`${ts}.${corpo}`).digest("hex") }, body: corpo, signal: AbortSignal.timeout(1e4) });
    ok = r.ok;
    msg = ok ? "Entregue" : `HTTP ${r.status}`;
  } catch (e) {
    msg = String(e?.message || e).slice(0, 200);
  }
  await WH(ev2.params.tid).set({ ultimoEnvio: { em: agora(), tipo: n.tipo, ok, mensagem: msg } }, { merge: true });
});

// ../functions/src/index.ts
init_ia();

// ../functions/src/fraude.ts
init_functions();
init_contexto();
init_comum();
init_auditoria();
init_valida();

// ../functions/src/lib/fraude.ts
var BR4 = 3 * 36e5;
var hhmm = (ms2) => new Date(ms2 - BR4).toISOString().slice(11, 16);
var horaBR = (ms2) => new Date(ms2 - BR4).getUTCHours();
function regraHorario(r, papel) {
  if (!r.uid || papel === "ADMIN" || !papel) return null;
  if (/^(Chamado|Documento baixado)/.test(r.operacao || "")) return null;
  const h = horaBR(r.em);
  return h >= 23 || h < 5 ? hhmm(r.em) : null;
}
function pagamentoDivergente(v) {
  if (v.status !== "PAGA") return null;
  const t = Number(v.total) || 0, p = Number(v.valorPago) || 0;
  if (p < t - 0.01) return `Venda marcada como paga com R$ ${p.toFixed(2)} recebidos de R$ ${t.toFixed(2)}.`;
  if (p > t + 0.01) return `Valor recebido (R$ ${p.toFixed(2)}) maior que o total (R$ ${t.toFixed(2)}) sem troco registrado.`;
  return null;
}
function cancelamentosFrequentes(canceladas, criadas) {
  const m = {};
  for (const v of canceladas) {
    if (v.status !== "CANCELADA" || v.tipo === "ORCAMENTO" || !v.vendedorUid) continue;
    m[v.vendedorUid] ??= { uid: v.vendedorUid, nome: v.vendedorNome, canceladas: 0, criadas: 0, protocolos: [] };
    m[v.vendedorUid].canceladas++;
    m[v.vendedorUid].protocolos.push(v.protocolo);
  }
  for (const v of criadas) if (v.tipo !== "ORCAMENTO" && m[v.vendedorUid]) m[v.vendedorUid].criadas++;
  return Object.values(m).map((x) => ({ ...x, criadas: Math.max(x.criadas, x.canceladas), pct: Math.round(x.canceladas / Math.max(x.criadas, x.canceladas) * 100) })).filter((x) => x.canceladas >= 3 && x.pct >= 25);
}
var PERDAS = ["PERDIDO", "EXTRAVIADO", "DANIFICADO", "SAIDA", "AJUSTE", "AJUSTE_INVENTARIO"];
function movimentacoesAtipicas(mov2) {
  const out = [];
  const por = {};
  for (const m of mov2) {
    if (!PERDAS.includes(m.tipo) || !m.uid) continue;
    (por[m.uid] ||= []).push(m);
    if (m.itemTipo === "ACESSORIO" && Math.abs(Number(m.qtd) || 0) >= 20 && (Number(m.qtd) || 0) < 0)
      out.push({ titulo: `Baixa de ${Math.abs(m.qtd)} unidades de ${m.codigo}`, detalhe: `${m.nome}: ${m.tipo.toLowerCase()} de ${Math.abs(m.qtd)} un. Motivo: ${m.motivo || "\u2014"}`, gravidade: "MEDIA", lojaId: m.lojaId || null, uid: m.uid, nome: m.nome || null, chave: `movgrande_${m.id}` });
  }
  for (const [uid, l] of Object.entries(por)) {
    const ap = l.filter((m) => m.itemTipo === "APARELHO" && ["PERDIDO", "EXTRAVIADO", "DANIFICADO", "AJUSTE_INVENTARIO"].includes(m.tipo));
    if (l.length >= 3) {
      const sem = new Date(Math.min(...l.map((m) => m.em)) - BR4).toISOString().slice(0, 10);
      out.push({ titulo: `${l[0].nome}: ${l.length} perdas/ajustes de estoque em 7 dias`, detalhe: `${ap.length} aparelho(s) (${ap.slice(0, 5).map((m) => m.codigo).join(", ") || "\u2014"}) e ${l.length - ap.length} movimento(s) de acess\xF3rios.`, gravidade: ap.length >= 2 ? "ALTA" : "MEDIA", lojaId: l[0].lojaId || null, uid, nome: l[0].nome || null, chave: `movrep_${uid}_${sem}` });
    }
  }
  return out;
}
function acessosSuspeitos(acessos, agora2) {
  const por = {};
  acessos.filter((a) => a.em >= agora2 - 864e5).forEach((a) => {
    (por[a.uid] ||= []).push(a);
  });
  const out = [];
  for (const [uid, l] of Object.entries(por)) {
    const ips = [...new Set(l.map((a) => a.ip).filter(Boolean))];
    if (ips.length >= 4) out.push({ uid, tipo: "IPS", motivo: `entrou de ${ips.length} endere\xE7os de internet diferentes em 24 h`, detalhe: `\xDAltimos: ${ips.slice(-4).map((ip) => ip.replace(/(\d+)\.(\d+)$/, "x.x")).join(", ")}. Pode ser senha compartilhada ou conta usada por outra pessoa.`, gravidade: ips.length >= 6 ? "ALTA" : "MEDIA" });
    const mad = l.filter((a) => {
      const h = horaBR(a.em);
      return h >= 0 && h < 5;
    });
    if (mad.length) out.push({ uid, tipo: "MADRUGADA", motivo: `entrou de madrugada (${hhmm(mad[0].em)})`, detalhe: `${mad.length} entrada(s) entre 0h e 5h.`, gravidade: "MEDIA" });
    const rec = l.filter((a) => a.recusado);
    if (rec.length) out.push({ uid, tipo: "BLOQUEADO", motivo: `conta bloqueada tentou entrar ${rec.length} vez(es)`, detalhe: `\xDAltima tentativa \xE0s ${hhmm(rec[rec.length - 1].em)}.`, gravidade: "ALTA" });
  }
  return out;
}

// ../functions/src/fraude.ts
var T11 = (tid) => db.collection("tenants").doc(tid);
var DIA8 = 864e5;
async function alertar(tid, a) {
  const ref = T11(tid).collection("alertasFraude").doc(a.chave.replace(/[/\s]/g, "_").slice(0, 300));
  return db.runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) return false;
    tx.create(ref, { tipo: a.tipo, gravidade: a.gravidade, titulo: a.titulo, detalhe: a.detalhe, lojaId: a.lojaId || null, uid: a.uid || null, nome: a.nome || null, ref: a.ref || null, status: "ABERTO", criadoEm: agora() });
    tx.create(T11(tid).collection("notificacoes").doc(), { para: "ADMIN", tipo: "ATIVIDADE_SUSPEITA", texto: `${a.gravidade === "ALTA" ? "Alerta alto" : "Alerta"}: ${a.titulo}. Analise em Preven\xE7\xE3o de fraudes.`, ref: ref.id, lojaId: a.lojaId || null, lida: false, em: agora() });
    return true;
  });
}
async function alertaImeiDuplicado(tid, quem2, lojaId, mensagem2) {
  const imei = (mensagem2.match(/\d{14,16}|[A-Z0-9]{6,}/) || [""])[0];
  await alertar(tid, { tipo: "IMEI_DUPLICADO", gravidade: "ALTA", titulo: `Tentativa de cadastrar IMEI/serial que j\xE1 existe (${imei})`, detalhe: `${quem2.nome} tentou dar entrada: ${mensagem2}`, lojaId, uid: quem2.uid, nome: quem2.nome, chave: `imei_${imei}_${quem2.uid}_${new Date(agora()).toISOString().slice(0, 10)}` }).catch(() => null);
}
async function alertaVendaDupla(tid, quem2, lojaId, itens) {
  const ids = (itens || []).filter((i) => i?.itemTipo === "APARELHO").map((i) => String(i.itemId)).slice(0, 10);
  if (!ids.length) return;
  const aps = await db.getAll(...ids.map((i) => T11(tid).collection("aparelhos").doc(i)));
  for (const ap of aps) if (ap.exists && ap.get("status") === "VENDIDO")
    await alertar(tid, { tipo: "VENDA_DUPLA", gravidade: "ALTA", titulo: `Tentativa de vender de novo o aparelho ${ap.get("codigo")}`, detalhe: `${quem2.nome} tentou vender o IMEI ${ap.get("imei")}, j\xE1 vendido na venda ${ap.get("venda")?.protocolo || "\u2014"}.`, lojaId, uid: quem2.uid, nome: quem2.nome, ref: ap.id, chave: `vendadupla_${ap.id}_${quem2.uid}` }).catch(() => null);
}
async function analisarEmpresa(tid, desde, acessos) {
  const t = agora(), E = T11(tid), n0 = { n: 0 };
  const add = async (a) => {
    if (await alertar(tid, a)) n0.n++;
  };
  const membros = Object.fromEntries((await E.collection("membros").get()).docs.map((d) => [d.id, d.data()]));
  const pagas = (await E.collection("vendas").where("pagaEm", ">=", desde).get()).docs;
  const apIds = [...new Set(pagas.flatMap((v) => (v.get("itens") || []).filter((i) => i.itemTipo === "APARELHO").map((i) => i.itemId)))].slice(0, 300);
  const aps = apIds.length ? Object.fromEntries((await db.getAll(...apIds.map((i) => E.collection("aparelhos").doc(i)))).map((a) => [a.id, a])) : {};
  for (const v of pagas) {
    if (!["PAGA", "DEVOLVIDA_PARCIAL"].includes(v.get("status"))) continue;
    for (const i of (v.get("itens") || []).filter((x) => x.itemTipo === "APARELHO")) {
      const ap = aps[i.itemId], dev = (v.get("devolucoes") || []).some((d) => (d.itens || []).some((x) => x.itemId === i.itemId));
      if (ap?.exists && !dev && ap.get("venda")?.id && ap.get("venda").id !== v.id)
        await add({ tipo: "VENDA_DUPLA", gravidade: "ALTA", titulo: `Aparelho ${ap.get("codigo")} ligado a duas vendas`, detalhe: `IMEI ${ap.get("imei")} est\xE1 na venda ${v.get("protocolo")} e consta vendido na ${ap.get("venda").protocolo}.`, lojaId: v.get("lojaId"), ref: v.id, chave: `duas_${ap.id}_${v.id}` });
    }
    const pd = pagamentoDivergente(v.data());
    if (pd) await add({ tipo: "PAGAMENTO_DIVERGENTE", gravidade: "ALTA", titulo: `Pagamento da venda ${v.get("protocolo")} n\xE3o bate com o total`, detalhe: pd, lojaId: v.get("lojaId"), uid: v.get("vendedorUid"), nome: v.get("vendedorNome"), ref: v.id, chave: `pag_${v.id}` });
    if ((Number(v.get("descontoPct")) || 0) >= 25) await add({ tipo: "ALTERACAO_INCOMUM", gravidade: "MEDIA", titulo: `Desconto de ${Number(v.get("descontoPct")).toFixed(1).replace(".", ",")}% na venda ${v.get("protocolo")}`, detalhe: `Vendedor ${v.get("vendedorNome")}; autorizado por ${v.get("descontoAutorizadoPor") || "\u2014"}.`, lojaId: v.get("lojaId"), uid: v.get("vendedorUid"), nome: v.get("vendedorNome"), ref: v.id, chave: `desc_${v.id}` });
  }
  for (const cx of (await E.collection("caixas").where("fechadoEm", ">=", desde).get()).docs) {
    const dif = (cx.get("fechamento")?.divergencias || []).reduce((s, d) => s + Math.abs(Number(d.diferenca) || 0), 0);
    if (dif >= 50) await add({ tipo: "PAGAMENTO_DIVERGENTE", gravidade: dif >= 200 ? "ALTA" : "MEDIA", titulo: `Caixa ${cx.get("codigo")} fechado com R$ ${dif.toFixed(2).replace(".", ",")} de diferen\xE7a`, detalhe: `${cx.get("lojaNome")} \xB7 operador ${cx.get("operadorNome")}. Justificativa: ${cx.get("fechamento")?.obs || "\u2014"}`, lojaId: cx.get("lojaId"), uid: cx.get("operadorUid") || null, nome: cx.get("operadorNome"), ref: cx.id, chave: `caixa_${cx.id}` });
  }
  const aud = (await E.collection("auditoria").where("em", ">=", desde).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const porPessoaHora = {};
  for (const r of aud) {
    const h = regraHorario(r, membros[r.uid]?.papel);
    if (h) await add({ tipo: "ALTERACAO_INCOMUM", gravidade: "MEDIA", titulo: `${r.nome}: "${r.operacao}" \xE0s ${h}`, detalhe: `Opera\xE7\xE3o fora do hor\xE1rio comercial (23h \xE0s 5h)${r.alvo ? `, em ${r.alvo}` : ""}.`, lojaId: r.loja || null, uid: r.uid, nome: r.nome, ref: r.id, chave: `hora_${r.uid}_${new Date(r.em - 3 * 36e5).toISOString().slice(0, 10)}` });
    if (r.operacao === "Cadastro de aparelho corrigido") {
      if (r.depois?.imei || r.depois?.imei2) await add({ tipo: "ALTERACAO_INCOMUM", gravidade: "ALTA", titulo: `IMEI do aparelho ${r.alvo} alterado`, detalhe: `${r.nome} trocou ${r.antes?.imei || r.antes?.imei2 || "\u2014"} por ${r.depois?.imei || r.depois?.imei2}. Motivo: ${r.motivo || "\u2014"}`, lojaId: r.loja, uid: r.uid, nome: r.nome, ref: r.id, chave: `imeialt_${r.id}` });
      const pa = Number(r.antes?.preco), pd = Number(r.depois?.preco);
      if (pa > 0 && pd > 0 && pd <= pa * 0.7) await add({ tipo: "ALTERACAO_INCOMUM", gravidade: "MEDIA", titulo: `Pre\xE7o do aparelho ${r.alvo} reduzido em ${Math.round((1 - pd / pa) * 100)}%`, detalhe: `${r.nome}: de R$ ${pa.toFixed(2)} para R$ ${pd.toFixed(2)}. Motivo: ${r.motivo || "\u2014"}`, lojaId: r.loja, uid: r.uid, nome: r.nome, ref: r.id, chave: `preco_${r.id}` });
    }
    const k = `${r.uid}_${new Date(r.em).toISOString().slice(0, 13)}`;
    (porPessoaHora[k] ||= []).push(r);
  }
  for (const [k, l] of Object.entries(porPessoaHora)) if (l.length >= 60 && l[0].uid)
    await add({ tipo: "ALTERACAO_INCOMUM", gravidade: "MEDIA", titulo: `${l[0].nome}: ${l.length} opera\xE7\xF5es em uma hora`, detalhe: `Mais comuns: ${[...new Set(l.map((x) => x.operacao))].slice(0, 4).join(", ")}.`, uid: l[0].uid, nome: l[0].nome, chave: `rajada_${k}` });
  const sem = t - 7 * DIA8;
  const [canc, criadas] = await Promise.all([E.collection("vendas").where("canceladoEm", ">=", sem).get(), E.collection("vendas").where("criadoEm", ">=", sem).get()]);
  for (const x of cancelamentosFrequentes(canc.docs.map((d) => d.data()), criadas.docs.map((d) => d.data())))
    await add({ tipo: "CANCELAMENTOS_FREQUENTES", gravidade: x.pct >= 50 ? "ALTA" : "MEDIA", titulo: `${x.nome}: ${x.canceladas} cancelamento(s) em 7 dias`, detalhe: `${x.canceladas} de ${x.criadas} venda(s) abertas pela pessoa (${x.pct}%). Protocolos: ${x.protocolos.slice(0, 6).join(", ")}.`, uid: x.uid, nome: x.nome, chave: `canc_${x.uid}_${new Date(t - 3 * 36e5).toISOString().slice(0, 10)}` });
  for (const x of acessosSuspeitos(acessos.filter((a) => membros[a.uid]), t))
    await add({ tipo: "ACESSO_SUSPEITO", gravidade: x.gravidade, titulo: `${membros[x.uid]?.nome || "Usu\xE1rio"}: ${x.motivo}`, detalhe: x.detalhe, uid: x.uid, nome: membros[x.uid]?.nome || null, chave: `acesso_${x.uid}_${x.tipo}_${new Date(t - 3 * 36e5).toISOString().slice(0, 10)}` });
  for (const inv of (await E.collection("inventarios").where("finalizadoEm", ">=", desde).get()).docs) {
    const r = inv.get("resumo") || {}, falt = Number(r.FALTANTE) || 0;
    if (falt + (Number(r.NAO_ESPERADO) || 0) > 0) await add({ tipo: "DIVERGENCIA_ESTOQUE", gravidade: falt >= 3 ? "ALTA" : "MEDIA", titulo: `Invent\xE1rio ${inv.get("codigo")} com ${falt} item(ns) faltante(s)`, detalhe: `${inv.get("lojaNome")}: faltantes ${falt}, excedentes ${r.EXCEDENTE || 0}, n\xE3o esperados ${r.NAO_ESPERADO || 0}.`, lojaId: inv.get("lojaId"), ref: inv.id, chave: `inv_${inv.id}` });
  }
  for (const tr of (await E.collection("transferencias").where("recebidoEm", ">=", desde).get()).docs)
    if ((tr.get("divergencias") || []).length) await add({ tipo: "DIVERGENCIA_ESTOQUE", gravidade: tr.get("divergencias").some((x) => /IMEI/.test(x)) ? "ALTA" : "MEDIA", titulo: `Transfer\xEAncia ${tr.get("protocolo")} chegou com diverg\xEAncia`, detalhe: tr.get("divergencias").join("; "), lojaId: tr.get("destinoId"), ref: tr.id, chave: `transf_${tr.id}` });
  const mov2 = (await E.collection("movimentacoes").where("em", ">=", sem).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  for (const x of movimentacoesAtipicas(mov2))
    await add({ tipo: "MOVIMENTACAO_ATIPICA", gravidade: x.gravidade, titulo: x.titulo, detalhe: x.detalhe, lojaId: x.lojaId, uid: x.uid, nome: x.nome, chave: x.chave });
  return n0.n;
}
var analiseFraudes = onSchedule({ schedule: "every 30 minutes", region: REGIAO, timeZone: "America/Sao_Paulo", timeoutSeconds: 540 }, async () => {
  const desde = agora() - 2 * 36e5;
  const acessos = (await db.collection("plataforma").doc("tecnico").collection("acessos").where("em", ">=", agora() - DIA8).get()).docs.map((d) => d.data());
  for (const t of (await db.collection("tenants").where("situacao", "==", "ATIVA").get()).docs) {
    try {
      await analisarEmpresa(t.id, desde, acessos);
    } catch (e) {
      console.error("analiseFraudes", t.id, e);
    }
  }
});
var analisarFraudesAgora = chamada("analisarFraudesAgora", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "auditoria.ver");
  const acessos = (await db.collection("plataforma").doc("tecnico").collection("acessos").where("em", ">=", agora() - DIA8).get()).docs.map((d) => d.data());
  return { novos: await analisarEmpresa(c.tid, agora() - DIA8, acessos) };
});
var analisarAlerta = chamada("analisarAlerta", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "auditoria.ver");
  const status = ["EM_ANALISE", "PROCEDENTE", "IMPROCEDENTE"].includes(d.status) ? d.status : null, parecer = texto(d.parecer, 1e3);
  if (!status) throw erro("invalid-argument", "Situa\xE7\xE3o inv\xE1lida.");
  if (status !== "EM_ANALISE" && parecer.length < 10) throw erro("invalid-argument", "Escreva o parecer da an\xE1lise (pelo menos 10 caracteres).");
  const ref = c.tenantRef.collection("alertasFraude").doc(String(d.id || ""));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Alerta n\xE3o encontrado.");
    if (["PROCEDENTE", "IMPROCEDENTE"].includes(s.get("status"))) throw erro("failed-precondition", "Alerta j\xE1 conclu\xEDdo.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status, ...status === "EM_ANALISE" ? { emAnalisePor: c.nome, emAnaliseEm: agora() } : { analise: { por: c.nome, uid: c.uid, em: agora(), parecer } } });
    a.registrar({ operacao: `Alerta de fraude: ${status === "EM_ANALISE" ? "em an\xE1lise" : status === "PROCEDENTE" ? "procedente" : "improcedente"}`, uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get("lojaId"), alvo: s.get("titulo"), antes: { status: s.get("status") }, depois: { status }, motivo: parecer || void 0, autorizacao: c.uid });
    a.fechar();
  });
  return { ok: true };
});
async function quem(req) {
  const tid = req.auth?.token?.tid, uid = req.auth?.uid;
  if (!tid || !uid || req.auth?.token?.plat) return null;
  const m = await T11(tid).collection("membros").doc(uid).get();
  return m.exists ? { tid, uid, nome: String(m.get("nome") || "") } : null;
}
var imeiDup = async (req, e) => {
  if (e.code !== "already-exists" || !/já está cadastrado/.test(e.message)) return;
  const q = await quem(req);
  if (q) await alertaImeiDuplicado(q.tid, q, req.data?.lojaId ? String(req.data.lojaId) : null, e.message);
};
aoRecusar("entradaAparelhos", imeiDup);
aoRecusar("receberPedidoCompra", imeiDup);
aoRecusar("alterarAparelho", imeiDup);
aoRecusar("criarVenda", async (req, e) => {
  if (e.code !== "failed-precondition" || !/não está disponível \(VENDIDO\)/.test(e.message)) return;
  const q = await quem(req);
  if (q) await alertaVendaDupla(q.tid, q, String(req.data?.lojaId || ""), req.data?.itens || []);
});

// ../functions/src/manutencao.ts
init_functions();
init_functions();
import { createHash as createHash4 } from "node:crypto";

// compat/gcf.js
var v1 = { FirestoreAdminClient: class {
  databasePath() {
    return "";
  }
  async exportDocuments() {
    throw new Error("Exporta\xE7\xE3o gerenciada indispon\xEDvel no plano gr\xE1tis: o backup semanal roda pelo GitHub Actions (backup.yml).");
  }
} };

// ../functions/src/manutencao.ts
init_storage();
init_contexto();
init_comum();
var BACKUP_BUCKET = defineString("BACKUP_BUCKET", { default: "", description: "Bucket para a exporta\xE7\xE3o semanal (ex.: datacon-prod-backups). Vazio = exporta\xE7\xE3o desligada." });
var TEC4 = db.collection("plataforma").doc("tecnico");
var hoje = () => new Date(agora() - 3 * 36e5).toISOString().slice(0, 10);
async function exportarBanco() {
  const bucket = BACKUP_BUCKET.value();
  if (!bucket) {
    await TEC4.collection("backups").doc(hoje()).set({ em: agora(), ok: false, mensagem: "BACKUP_BUCKET n\xE3o configurado: exporta\xE7\xE3o semanal desligada (os backups gerenciados di\xE1rios continuam)." });
    return null;
  }
  const cliente = new v1.FirestoreAdminClient(), projeto2 = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || "";
  const destino = `gs://${bucket}/firestore/${hoje()}`;
  try {
    const [op] = await cliente.exportDocuments({ name: cliente.databasePath(projeto2, "(default)"), outputUriPrefix: destino, collectionIds: [] });
    await TEC4.collection("backups").doc(hoje()).set({ em: agora(), ok: true, destino, operacao: op.name || null, mensagem: "Exporta\xE7\xE3o iniciada (o Firestore conclui em segundo plano)." });
    return destino;
  } catch (e) {
    await TEC4.collection("backups").doc(hoje()).set({ em: agora(), ok: false, destino, mensagem: String(e?.message || e).slice(0, 300) });
    throw e;
  }
}
var exportacaoSemanal = onSchedule({ schedule: "0 3 * * 0", region: REGIAO, timeZone: "America/Sao_Paulo" }, async () => {
  await exportarBanco();
});
var exportarAgora = chamada("exportarAgora", async (req) => {
  await exigirPlataforma(req, ["OWNER"]);
  return { destino: await exportarBanco() };
});
async function verificarIntegridade() {
  const res = [];
  const p = await verificar("plataforma");
  res.push({ escopo: "plataforma", ok: p.ok, motivo: p.ok ? void 0 : p.motivo, total: p.total });
  for (const t of (await db.collection("tenants").get()).docs) {
    const r = await verificar(`tenants/${t.id}`);
    let docsOk = true, motivoDoc = "";
    const amostra = (await t.ref.collection("documentos").where("status", "==", "ATIVO").orderBy("enviadoEm", "desc").limit(3).get()).docs;
    for (const d of amostra) {
      try {
        const [b] = await getStorage().bucket().file(d.get("caminho")).download();
        if (createHash4("sha256").update(b).digest("hex") !== d.get("sha256")) {
          docsOk = false;
          motivoDoc = `documento ${d.id} diferente do original`;
        }
      } catch {
        docsOk = false;
        motivoDoc = `documento ${d.id} n\xE3o encontrado no Storage`;
      }
    }
    const ok = r.ok && docsOk, motivo = !r.ok ? `auditoria: ${r.motivo}` : motivoDoc || void 0;
    res.push({ escopo: t.id, ok, motivo, total: r.total });
    if (!ok) await t.ref.collection("notificacoes").add({ para: "ADMIN", tipo: "ATIVIDADE_SUSPEITA", texto: `Verifica\xE7\xE3o de integridade encontrou um problema (${motivo}). O suporte DATACON foi avisado.`, ref: null, lojaId: null, lida: false, em: agora() });
  }
  await TEC4.collection("integridade").doc(hoje()).set({ em: agora(), ok: res.every((x) => x.ok), escopos: res.length, falhas: res.filter((x) => !x.ok).map((x) => ({ escopo: x.escopo, motivo: x.motivo || null })) });
  return res;
}
var verificacaoIntegridade = onSchedule({ schedule: "30 4 * * *", region: REGIAO, timeZone: "America/Sao_Paulo", timeoutSeconds: 540 }, async () => {
  await verificarIntegridade();
});
var verificarIntegridadeAgora = chamada("verificarIntegridadeAgora", async (req) => {
  await exigirPlataforma(req, ["OWNER"]);
  const r = await verificarIntegridade();
  return { ok: r.every((x) => x.ok), escopos: r.length, falhas: r.filter((x) => !x.ok) };
});
var minhasAtividades = chamada("minhasAtividades", async (req) => {
  const c = await exigirEmpresa(req);
  const s = await c.tenantRef.collection("auditoria").where("uid", "==", c.uid).orderBy("seq", "desc").limit(100).get();
  return { itens: s.docs.map((d) => ({ em: d.get("em"), operacao: d.get("operacao"), alvo: d.get("alvo") || null, protocolo: d.get("protocolo") || null, motivo: d.get("motivo") || null })) };
});
var limparIdempotencia = onSchedule({ schedule: "50 4 * * *", region: REGIAO, timeZone: "America/Sao_Paulo" }, async () => {
  const velhos = await db.collectionGroup("idempotencia").where("expira", "<", /* @__PURE__ */ new Date()).limit(400).get();
  const b = db.batch();
  velhos.docs.forEach((d) => b.delete(d.ref));
  if (velhos.size) await b.commit();
});

// ../functions/src/doisfatores.ts
init_contexto();
init_comum();
init_firestore();
init_contexto();
init_auditoria();
init_email();
init_valida();
init_cifra();
init_chaves();
import { randomBytes as randomBytes9, createHash as createHash5 } from "node:crypto";

// ../functions/src/lib/totp.ts
import { createHmac as createHmac4, randomBytes as randomBytes8 } from "node:crypto";
var ALF = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32(b) {
  let bits = 0, v = 0, s = "";
  for (const x of b) {
    v = v << 8 | x;
    bits += 8;
    while (bits >= 5) {
      s += ALF[v >>> bits - 5 & 31];
      bits -= 5;
    }
  }
  if (bits) s += ALF[v << 5 - bits & 31];
  return s;
}
function deBase32(s) {
  let bits = 0, v = 0;
  const out = [];
  for (const c of s.replace(/=+$/, "").toUpperCase()) {
    const i = ALF.indexOf(c);
    if (i < 0) continue;
    v = v << 5 | i;
    bits += 5;
    if (bits >= 8) {
      out.push(v >>> bits - 8 & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
var novoSegredo = () => base32(randomBytes8(20));
function codigo2(segredo, passo) {
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(passo / 2 ** 32), 0);
  msg.writeUInt32BE(passo >>> 0, 4);
  const h = createHmac4("sha1", deBase32(segredo)).update(msg).digest(), o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 2147483647) % 1e6).padStart(6, "0");
}
function verificar2(segredo, cod, agoraMs, ultimoPasso = -1) {
  if (!/^\d{6}$/.test(cod)) return null;
  const p = Math.floor(agoraMs / 3e4);
  for (const d of [0, -1, 1]) if (p + d > ultimoPasso && codigo2(segredo, p + d) === cod) return p + d;
  return null;
}
var urlOtp = (segredo, conta3) => `otpauth://totp/DATACON:${encodeURIComponent(conta3)}?secret=${segredo}&issuer=DATACON&algorithm=SHA1&digits=6&period=30`;

// ../functions/src/doisfatores.ts
var SEG = (uid) => db.collection("segredos2fa").doc(uid);
async function marcarLogin(uid, authTime, extra = {}) {
  const u = await auth2.getUser(uid);
  const ant = (u.customClaims || {}).mfas, mfas = [.../* @__PURE__ */ new Set([...Array.isArray(ant) ? ant : [], authTime])].slice(-8);
  await auth2.setCustomUserClaims(uid, { ...u.customClaims || {}, ...extra, mfa: authTime, mfas });
}
async function conferir(uid, cod) {
  const s = await SEG(uid).get();
  if (!s.exists) throw erro("failed-precondition", "Verifica\xE7\xE3o em duas etapas n\xE3o cadastrada.");
  const sg = decifrar(await chaveDaPlataforma(), s.get("segredo"));
  const falhas = Number(s.get("falhas") || 0), ate = Number(s.get("bloqueadoAte") || 0);
  if (ate > agora()) throw erro("resource-exhausted", "Muitos c\xF3digos errados. Aguarde alguns minutos.");
  let passo = verificar2(sg, String(cod || ""), agora(), Number(s.get("ultimoPasso") ?? -1));
  const pend = s.get("pendente");
  if (passo === null && pend?.segredo && Number(pend.expira) > agora()) {
    const sgN = decifrar(await chaveDaPlataforma(), pend.segredo), pN = verificar2(sgN, String(cod || ""), agora(), -1);
    if (pN !== null) {
      await SEG(uid).update({ segredo: pend.segredo, ultimoPasso: pN, falhas: 0, pendente: null, trocadoEm: agora(), trocadoPor: pend.criadoPor || null });
      return await SEG(uid).get();
    }
  }
  if (passo === null) {
    await SEG(uid).update({ falhas: falhas + 1, ...falhas + 1 >= 5 ? { bloqueadoAte: agora() + 5 * 6e4, falhas: 0 } : {} });
    throw erro("invalid-argument", "C\xF3digo incorreto ou j\xE1 usado. Confira o hor\xE1rio do celular.");
  }
  await SEG(uid).update({ ultimoPasso: passo, falhas: 0 });
  return s;
}
var iniciar2fa = chamada("iniciar2fa", async (req) => {
  const uid = exigirLogin(req), atual = await SEG(uid).get();
  if (atual.get("ativo")) throw erro("failed-precondition", "A verifica\xE7\xE3o em duas etapas j\xE1 est\xE1 ativa.");
  const sg = novoSegredo();
  await SEG(uid).set({ segredo: cifrar(await chaveDaPlataforma(), sg), ativo: false, criadoEm: agora(), falhas: 0 });
  return { segredo: sg, url: urlOtp(sg, String(req.auth.token.email || uid).replace("@cpf.datacon.app", "")) };
});
var confirmar2fa = chamada("confirmar2fa", async (req) => {
  const uid = exigirLogin(req), s = await conferir(uid, req.data?.codigo);
  if (s.get("ativo")) throw erro("failed-precondition", "J\xE1 estava ativa.");
  await SEG(uid).update({ ativo: true, ativadoEm: agora() });
  await marcarLogin(uid, Number(req.auth.token.auth_time), { exige2fa: true });
  return { ok: true };
});
var verificar2fa = chamada("verificar2fa", async (req) => {
  const uid = exigirLogin(req), s = await conferir(uid, req.data?.codigo);
  if (!s.get("ativo")) throw erro("failed-precondition", "Verifica\xE7\xE3o em duas etapas n\xE3o ativada.");
  await marcarLogin(uid, Number(req.auth.token.auth_time), { exige2fa: true });
  return { ok: true };
});
var status2fa = chamada("status2fa", async (req) => {
  const uid = exigirLogin(req), s = await SEG(uid).get();
  return { ativo: !!s.get("ativo"), ativadoEm: s.get("ativadoEm") || null, esteLogin: loginComDoisFatores(req) };
});
var desativar2fa = chamada("desativar2fa", async (req) => {
  const uid = exigirLogin(req);
  if (req.auth.token.plat) throw erro("failed-precondition", "Na plataforma a verifica\xE7\xE3o em duas etapas \xE9 obrigat\xF3ria.");
  await conferir(uid, req.data?.codigo);
  await SEG(uid).delete();
  const u = await auth2.getUser(uid), { mfa, mfas, exige2fa, ...resto } = u.customClaims || {};
  await auth2.setCustomUserClaims(uid, resto);
  return { ok: true };
});
var hashT = (t) => createHash5("sha256").update(t).digest("hex");
var RAIZ2 = () => {
  try {
    return new URL(APP_URL.value()).origin + "/";
  } catch {
    return "https://nexumrh.github.io/";
  }
};
var PORTAL_DO_PAPEL = { ADMIN: "administrador", FINANCEIRO: "administrador", SUPORTE_INT: "administrador", GERENTE: "gerente-datacon", VENDEDOR: "vendedor-datacon", CAIXA: "administrador", OWNER: "admin-master", SUPORTE: "suporte-datacon" };
var enviarNovoAutenticador = chamada("enviarNovoAutenticador", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]), d = req.data || {}, motivo = texto(d.motivo, 200);
  if (motivo.length < 5) throw erro("invalid-argument", "Informe como a identidade da pessoa foi confirmada.");
  let uid = String(d.uid || ""), tid = "", protocolo = "", papel = "", emailDestino = String(d.email || "").trim().toLowerCase(), tecRef = null;
  if (d.tecnicoId) {
    tecRef = db.collection("chamadosTecnicos").doc(String(d.tecnicoId));
    const tc = await tecRef.get();
    if (!tc.exists || !tc.get("chamadoId")) throw erro("not-found", "Chamado t\xE9cnico sem atendimento ligado.");
    d.chamadoId = tc.get("chamadoId");
    emailDestino = emailDestino || String(tc.get("pedidoQr")?.email || "");
  }
  if (!d.tecnicoId && d.chamadoId) throw erro("permission-denied", "O QR Code de usu\xE1rio de empresa s\xF3 a equipe t\xE9cnica envia, pelo chamado t\xE9cnico.");
  if (emailDestino && !emailDestino.match(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/)) throw erro("invalid-argument", "E-mail inv\xE1lido.");
  if (d.chamadoId) {
    const ch = await db.collection("suporteChamados").doc(String(d.chamadoId)).get();
    if (!ch.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
    uid = String(ch.get("uid"));
    tid = String(ch.get("tid"));
    protocolo = String(ch.get("protocolo") || ch.id);
    papel = String(ch.get("papel") || "");
  } else {
    const eq = await db.collection("plataforma").doc("equipe").collection("usuarios").doc(uid).get();
    if (!eq.exists) throw erro("permission-denied", "Para usu\xE1rio de empresa, envie a partir do atendimento no SOLUTION.");
    papel = String(eq.get("papel") || "SUPORTE");
  }
  const u = await auth2.getUser(uid).catch(() => null);
  if (!u) throw erro("not-found", "Usu\xE1rio n\xE3o encontrado.");
  const doLogin = String(u.email || "").endsWith("@cpf.datacon.app") ? "" : String(u.email || "").toLowerCase();
  const doMembro = tid ? String((await db.collection("tenants").doc(tid).collection("membros").doc(uid).get()).get("email") || "").trim().toLowerCase() : "";
  const email = doMembro || doLogin;
  if (!email) throw erro("failed-precondition", "A pessoa n\xE3o tem e-mail cadastrado. O administrador da empresa cadastra o e-mail antes de pedir o QR Code novo.");
  if (emailDestino && emailDestino !== email) throw erro("permission-denied", `O QR Code novo s\xF3 vai para o e-mail do cadastro (${email.replace(/^(.).*(@.*)$/, "$1***$2")}). Se o e-mail mudou, o administrador da empresa atualiza o cadastro primeiro.`);
  const s = await SEG(uid).get();
  if (!s.get("ativo")) throw erro("failed-precondition", "Esta pessoa n\xE3o usa o autenticador.");
  const token = randomBytes9(24).toString("base64url"), expira = agora() + 24 * 36e5, sg = novoSegredo();
  await SEG(uid).update({ pendente: { segredo: cifrar(await chaveDaPlataforma(), sg), tokenHash: hashT(token), expira, criadoEm: agora(), criadoPor: p.nome, motivo, visto: false } });
  const link = `${RAIZ2()}${PORTAL_DO_PAPEL[papel] || "administrador"}/autenticador?t=${token}`;
  const corpo = `<p>Ol\xE1, ${String(u.displayName || "").split(" ")[0] || "tudo bem"}.</p><p>A equipe DATACON gerou um <b>novo QR Code do Google Autenticador</b> para a sua conta, como voc\xEA pediu ao suporte.</p>
<p style="text-align:center;margin:22px 0"><a href="${link}" style="background:#1D4ED8;color:#fff;padding:12px 22px;border-radius:10px;text-decoration:none;font-weight:bold">Abrir o QR Code novo</a></p>
<ol><li>Abra o link no computador (ou em outro aparelho) e, no celular, escaneie o QR Code com o Google Autenticador.</li><li>Entre no DATACON normalmente e digite o c\xF3digo de 6 n\xFAmeros da conta nova.</li><li>Pronto: o c\xF3digo antigo deixa de valer. Pode apagar a conta antiga do DATACON no aplicativo.</li></ol>
<p style="color:#5B6577;font-size:12px">O link vale por 24 horas. Se voc\xEA n\xE3o pediu isso, n\xE3o abra o link e avise o suporte: a sua senha continua sendo necess\xE1ria para entrar.</p>`;
  const r = await enviarEmail(email, "DATACON \xB7 Novo QR Code do autenticador", corpo, "autenticador-novo");
  if (!r.ok) {
    await SEG(uid).update({ pendente: null });
    throw erro("failed-precondition", r.erro || "N\xE3o foi poss\xEDvel enviar o e-mail agora.");
  }
  await db.runTransaction(async (tx) => {
    const aP = await prepararAuditoria(db, tx, "plataforma"), aT = tid ? await prepararAuditoria(db, tx, `tenants/${tid}`) : null;
    aP.registrar({ operacao: "Novo autenticador enviado por e-mail", uid: p.uid, nome: p.nome, papel: p.papel, alvo: `${u.displayName || uid}${protocolo ? ` (atendimento ${protocolo})` : ""}`, motivo });
    if (aT) {
      aT.registrar({ operacao: "Admin Master enviou um novo QR Code do autenticador por e-mail", uid: p.uid, nome: `${p.nome} (Admin Master)`, papel: "PLATAFORMA", alvo: String(u.displayName || uid), motivo: `${motivo}${protocolo ? ` \xB7 atendimento ${protocolo}` : ""}` });
      notificar(tx, tid, uid, "SEGURANCA", "O suporte enviou para o seu e-mail um novo QR Code do Google Autenticador. Se n\xE3o foi voc\xEA que pediu, avise o administrador.", uid);
      aT.fechar();
    }
    aP.fechar();
  });
  const m = email.replace(/^(.).*(@.*)$/, "$1***$2");
  if (tecRef) await tecRef.update({ msgs: FieldValue.arrayUnion({ de: "tecnico", t: `QR Code novo do autenticador enviado para o e-mail do cadastro, ${email.replace(/^(.).*(@.*)$/, "$1***$2")} (link v\xE1lido por 24 horas).`, em: agora(), por: p.nome }), status: "RESPONDIDO", respondidoTecnicoEm: agora(), atualizadoEm: agora(), naoLidoSuporte: true, naoLidoTecnico: false, "pedidoQr.enviadoEm": agora() }).catch(() => null);
  if (d.chamadoId) await db.collection("suporteChamados").doc(String(d.chamadoId)).update({ msgs: FieldValue.arrayUnion({ de: "atendente", auto: true, t: `Enviamos o QR Code novo do Google Autenticador para ${m}. Abra o e-mail, toque em "Abrir o QR Code novo", escaneie no aplicativo e entre com a sua senha e o c\xF3digo novo. O link vale por 24 horas.`, em: agora(), por: "Equipe t\xE9cnica DATACON" }), naoLidoUsuario: true, atualizadoEm: agora() }).catch(() => null);
  return { ok: true, email: m, expira };
});
var lerNovoAutenticador = chamada("lerNovoAutenticador", async (req) => {
  const t = String(req.data?.t || "");
  if (t.length < 20) throw erro("invalid-argument", "Link inv\xE1lido.");
  const q = await db.collection("segredos2fa").where("pendente.tokenHash", "==", hashT(t)).limit(1).get();
  const d = q.docs[0];
  if (!d || Number(d.get("pendente.expira")) < agora()) throw erro("failed-precondition", "Este link venceu ou j\xE1 foi usado. Pe\xE7a outro ao suporte.");
  const sg = decifrar(await chaveDaPlataforma(), d.get("pendente.segredo")), u = await auth2.getUser(d.id).catch(() => null);
  const conta3 = String(u?.email || d.id).replace("@cpf.datacon.app", "");
  await d.ref.update({ "pendente.visto": true, "pendente.vistoEm": agora() });
  return { url: urlOtp(sg, conta3), segredo: sg, conta: conta3, expira: d.get("pendente.expira") };
});

// ../functions/src/index.ts
init_email();

// ../functions/src/premiacao.ts
init_functions();
init_contexto();
init_comum();
init_auditoria();
init_valida();
init_vendas();
init_comissoes();
init_email();
var BR5 = 3 * 36e5;
var MES3 = /^\d{4}-\d{2}$/;
var T12 = (tid) => db.collection("tenants").doc(tid);
var CFG5 = (tid) => T12(tid).collection("meta").doc("premiacaoRanking");
var PREM = (tid) => T12(tid).collection("premiacoesRanking");
var MESES = ["janeiro", "fevereiro", "mar\xE7o", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
var nomeMes = (m) => `${MESES[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}`;
var brl4 = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
var mesAnterior = (ms2 = agora()) => {
  const d = new Date(ms2 - BR5);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
};
var limites = (mes) => {
  const [y, m] = mes.split("-").map(Number);
  return { de: Date.UTC(y, m - 1, 1) + BR5, ate: Date.UTC(y, m, 1) + BR5 - 1 };
};
var CRIT_OK = ["aparelhos", "faturamento", "acessorios", "capas", "peliculas", "aparelhosValor"];
var unidade = (crit, v) => ["faturamento", "aparelhosValor"].includes(crit) ? brl4(v) : `${v} ${crit === "aparelhos" ? "aparelho(s)" : crit === "capas" ? "capa(s)" : crit === "peliculas" ? "pel\xEDcula(s)" : "item(ns)"}`;
var PADRAO3 = { ativo: false, criterio: "aparelhos", entidade: "VENDEDOR", minimo: 0, premios: [{ posicao: 1, descricao: "", valor: 300 }, { posicao: 2, descricao: "", valor: 200 }, { posicao: 3, descricao: "", valor: 100 }], mensagem: "" };
var statusPremiacaoRanking = chamada("statusPremiacaoRanking", async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, "ranking.ver");
  const [cfg, hist] = await Promise.all([CFG5(c.tid).get(), PREM(c.tid).orderBy("mes", "desc").limit(12).get()]);
  return { config: { ...PADRAO3, ...cfg.data() || {} }, podeEditar: c.papel === "ADMIN", historico: hist.docs.map((d) => ({ id: d.id, ...d.data() })), mesAnterior: mesAnterior() };
});
var salvarPremiacaoRanking = chamada("salvarPremiacaoRanking", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "configuracoes.alterar");
  const premios = (Array.isArray(d.premios) ? d.premios : []).slice(0, 3).map((p, i) => ({ posicao: i + 1, descricao: texto(p?.descricao, 80), valor: Math.max(0, r2(Number(p?.valor) || 0)) }));
  if (d.ativo && !premios.some((p) => p.valor > 0 || p.descricao)) throw erro("invalid-argument", "Informe o pr\xEAmio de pelo menos uma posi\xE7\xE3o.");
  const cfg = { ativo: d.ativo === true, criterio: CRIT_OK.includes(d.criterio) ? d.criterio : "aparelhos", entidade: d.entidade === "GERENTE" ? "GERENTE" : "VENDEDOR", minimo: Math.max(0, Number(d.minimo) || 0), premios, mensagem: texto(d.mensagem, 300), atualizadoEm: agora(), atualizadoPor: c.nome };
  await db.runTransaction(async (tx) => {
    const ant = await tx.get(CFG5(c.tid)), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.set(CFG5(c.tid), cfg);
    a.registrar({ operacao: "Premia\xE7\xE3o do ranking do m\xEAs alterada", uid: c.uid, nome: c.nome, papel: c.papel, antes: ant.data() || null, depois: cfg });
    a.fechar();
  });
  return { ok: true };
});
async function fecharRankingMes(tid, mes, por = "Sistema DATACON") {
  const ref = PREM(tid).doc(mes), ja = await ref.get();
  if (ja.exists) return { ok: true, jaFechado: true, ...ja.data() };
  const cfgS = await CFG5(tid).get(), cfg = { ...PADRAO3, ...cfgS.data() || {} };
  const { de, ate } = limites(mes), porTipo = await realizados(tid, de, ate);
  const ent = cfg.entidade;
  const lista = Object.entries(porTipo[ent]).map(([id2, i]) => ({ id: id2, nome: i.nome || "", valor: r2(valorCriterio(cfg.criterio, i || zerados())) })).filter((x) => x.valor > 0 && x.valor >= (cfg.minimo || 0));
  const top = classificar(lista).filter((x) => x.posicao <= 3).slice(0, 3);
  const empresa = (await T12(tid).get()).get("nome") || "";
  const vencedores = top.map((x) => {
    const p = cfg.premios.find((k) => k.posicao === x.posicao) || null;
    return { posicao: x.posicao, id: x.id, nome: x.nome, valor: x.valor, valorTxt: unidade(cfg.criterio, x.valor), premio: p && (p.valor > 0 || p.descricao) ? p : null, pago: false };
  });
  const doc = { mes, criterio: cfg.criterio, criterioNome: CRITERIOS[cfg.criterio] || cfg.criterio, entidade: ent, vencedores, totalPremios: r2(vencedores.reduce((s, v) => s + (v.premio?.valor || 0), 0)), fechadoEm: agora(), fechadoPor: por };
  const membros = await Promise.all(vencedores.map((v) => T12(tid).collection("membros").doc(v.id).get()));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (s.exists) return;
    tx.create(ref, doc);
    vencedores.forEach((v) => notificar(
      tx,
      tid,
      v.id,
      "PREMIO_RANKING",
      `Parab\xE9ns, ${v.nome.split(" ")[0]}! Voc\xEA ficou em ${v.posicao}\xBA lugar no ranking de ${nomeMes(mes)} (${v.valorTxt}).${v.premio ? ` Pr\xEAmio extra: ${[v.premio.valor > 0 ? brl4(v.premio.valor) : "", v.premio.descricao].filter(Boolean).join(" \xB7 ")}.` : ""}${cfg.mensagem ? " " + cfg.mensagem : ""}`,
      mes
    ));
    notificar(tx, tid, "ADMIN", "PREMIO_RANKING", vencedores.length ? `Ranking de ${nomeMes(mes)} fechado: ${vencedores.map((v) => `${v.posicao}\xBA ${v.nome}`).join(", ")}. Pr\xEAmios a pagar: ${brl4(doc.totalPremios)}.` : `Ranking de ${nomeMes(mes)} fechado sem premiados.`, mes);
  });
  if (emailLigado()) await Promise.all(vencedores.map((v, i) => {
    const email = membros[i].get("email");
    if (!email) return null;
    return enviarEmail(email, `Parab\xE9ns! ${v.posicao}\xBA lugar no ranking de ${nomeMes(mes)}`, `Ol\xE1, ${v.nome.split(" ")[0]}!

Parab\xE9ns! Voc\xEA ficou em ${v.posicao}\xBA lugar no ranking de ${nomeMes(mes)} da ${empresa}, com ${v.valorTxt} (${doc.criterioNome.toLowerCase()}).${v.premio ? `

Seu pr\xEAmio extra: ${[v.premio.valor > 0 ? brl4(v.premio.valor) : "", v.premio.descricao].filter(Boolean).join(" \xB7 ")}.` : ""}${cfg.mensagem ? `

${cfg.mensagem}` : ""}

Continue assim!
Equipe ${empresa}`, "premiacaoRanking").catch(() => null);
  }));
  return { ok: true, jaFechado: false, ...doc };
}
var fecharRankingAgora = chamada("fecharRankingAgora", async (req) => {
  const c = await exigirEmpresa(req), mes = String(req.data?.mes || mesAnterior());
  exigirPermissao(c, "configuracoes.alterar");
  if (!MES3.test(mes) || mes >= new Date(agora() - BR5).toISOString().slice(0, 7)) throw erro("failed-precondition", "S\xF3 d\xE1 para fechar um m\xEAs que j\xE1 terminou.");
  return fecharRankingMes(c.tid, mes, c.nome);
});
var marcarPremioPago = chamada("marcarPremioPago", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "configuracoes.alterar");
  const ref = PREM(c.tid).doc(String(d.mes || "")), pos = Number(d.posicao);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Premia\xE7\xE3o n\xE3o encontrada.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { vencedores: (s.get("vencedores") || []).map((v) => v.posicao === pos ? { ...v, pago: true, pagoEm: agora(), pagoPor: c.nome } : v) });
    a.registrar({ operacao: "Pr\xEAmio do ranking marcado como pago", uid: c.uid, nome: c.nome, papel: c.papel, alvo: `${s.id} \xB7 ${pos}\xBA lugar` });
    a.fechar();
  });
  return { ok: true };
});
var premiacaoRankingMensal = onSchedule({ schedule: "15 0 1 * *", region: REGIAO, timeZone: "America/Sao_Paulo" }, async () => {
  const mes = mesAnterior(), cfgs = await db.collectionGroup("meta").where("ativo", "==", true).get().catch(() => null);
  const tids = cfgs ? cfgs.docs.filter((d) => d.id === "premiacaoRanking").map((d) => d.ref.parent.parent.id) : (await db.collection("tenants").where("situacao", "==", "ATIVA").get()).docs.map((d) => d.id);
  for (const tid of tids) {
    const [e, cfg] = await Promise.all([T12(tid).get(), CFG5(tid).get()]);
    if (e.get("situacao") !== "ATIVA" || !cfg.get("ativo")) continue;
    await fecharRankingMes(tid, mes).catch((x) => console.error("premia\xE7\xE3o", tid, x?.message));
  }
});

// ../functions/src/recebimentos.ts
init_contexto();
init_comum();
init_vendas();
var BR6 = 3 * 36e5;
var DATA2 = /^\d{4}-\d{2}-\d{2}$/;
var ms = (d, fim = false) => Date.parse(d + "T00:00:00Z") + BR6 + (fim ? 864e5 - 1 : 0);
var relatorioRecebimentos = chamada("relatorioRecebimentos", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "caixa.relatorios");
  if (!DATA2.test(d.de || "") || !DATA2.test(d.ate || "")) throw erro("invalid-argument", "Informe o per\xEDodo.");
  const de = ms(d.de), ate = ms(d.ate, true);
  if (ate < de || ate - de > 370 * 864e5) throw erro("invalid-argument", "Per\xEDodo de at\xE9 1 ano.");
  let lojas = c.escopo === "todas" ? null : c.lojas;
  if (d.lojaId) {
    if (lojas && !lojas.includes(d.lojaId)) throw erro("permission-denied", "Esta loja n\xE3o est\xE1 entre as suas lojas.");
    lojas = [String(d.lojaId)];
  }
  const T15 = c.tenantRef, snap = await T15.collection("lancamentosCaixa").where("em", ">=", de).where("em", "<=", ate).get();
  const docs = snap.docs.map((x) => ({ id: x.id, ...x.data() })).filter((l) => ["RECEBIMENTO", "ESTORNO"].includes(l.tipo) && (!lojas || lojas.includes(l.lojaId)));
  const faltam = [...new Set(docs.filter((l) => l.vendaId && (l.parceiro === void 0 || !l.vendedorNome)).map((l) => l.vendaId))].slice(0, 400);
  const vendas2 = {};
  for (let i = 0; i < faltam.length; i += 50) (await Promise.all(faltam.slice(i, i + 50).map((id2) => T15.collection("vendas").doc(id2).get()))).forEach((v) => {
    if (v.exists) vendas2[v.id] = v.data();
  });
  const nomesLoja = {};
  (await T15.collection("lojas").get()).docs.forEach((l) => {
    nomesLoja[l.id] = l.get("nome");
  });
  let linhas = docs.map((l) => {
    const v = vendas2[l.vendaId], pg = v?.pagamentos?.find((p) => p.id === l.pagamentoId);
    return {
      id: l.id,
      em: l.em,
      tipo: l.tipo,
      forma: l.forma,
      valor: r2(l.valor),
      parcelas: l.parcelas ?? pg?.parcelas ?? 1,
      financeira: l.parceiro ?? pg?.parceiro ?? null,
      bandeira: l.bandeira ?? pg?.bandeira ?? null,
      protocolo: l.protocolo || "",
      lojaId: l.lojaId,
      loja: l.lojaNome || nomesLoja[l.lojaId] || "",
      operador: l.nome || "",
      vendedor: l.vendedorNome || v?.vendedorNome || "",
      cliente: l.clienteNome || v?.clienteNome || ""
    };
  });
  if (d.forma) linhas = linhas.filter((l) => l.forma === d.forma);
  if (d.financeira) linhas = linhas.filter((l) => (l.financeira || "").toLowerCase() === String(d.financeira).toLowerCase());
  linhas.sort((a, b) => b.em - a.em);
  const soma = (f) => {
    const m = {};
    for (const l of linhas) {
      const k = f(l) || "\u2014";
      m[k] ??= { valor: 0, qtd: 0 };
      m[k].valor = r2(m[k].valor + l.valor);
      m[k].qtd++;
    }
    return Object.entries(m).map(([nome, x]) => ({ nome, ...x })).sort((a, b) => b.valor - a.valor);
  };
  const recebido = r2(linhas.filter((l) => l.tipo === "RECEBIMENTO").reduce((s, l) => s + l.valor, 0)), estornos = r2(linhas.filter((l) => l.tipo === "ESTORNO").reduce((s, l) => s + l.valor, 0));
  return {
    de,
    ate,
    linhas: linhas.slice(0, 3e3),
    total: linhas.length,
    recebido,
    estornos,
    liquido: r2(recebido + estornos),
    porForma: soma((l) => l.forma),
    porFinanceira: soma((l) => l.forma === "FINANCIAMENTO" ? l.financeira || "N\xE3o informada" : "").filter((x) => x.nome !== "\u2014"),
    porLoja: soma((l) => l.loja),
    porOperador: soma((l) => l.operador),
    financeiras: [...new Set(linhas.map((l) => l.financeira).filter(Boolean))].sort()
  };
});

// ../functions/src/index.ts
init_ia();
init_ia();
init_suporteMais();
init_suporteExtra();
init_matriculas();
init_centralSuporte();
init_asaas();

// ../functions/src/restaurante.ts
init_firestore();
init_contexto();
init_comum();
init_auditoria();
init_valida();
var r24 = (n) => Math.round(n * 100) / 100;
var col12 = (c, nome) => c.tenantRef.collection(nome);
var TIPOS2 = ["MESA", "BALCAO", "DELIVERY"];
var STATUS_ITEM = ["PENDENTE", "PREPARO", "PRONTO", "ENTREGUE"];
var TAXA_SERVICO = "taxa-servico";
var TAXA_ENTREGA = "taxa-entrega";
async function lojaOk(c, lojaId) {
  exigirLoja(c, lojaId);
  const l = await col12(c, "lojas").doc(lojaId).get();
  if (!l.exists || l.get("situacao") !== "ATIVA") throw erro("invalid-argument", "Loja inexistente ou inativa.");
  return l;
}
var totalComanda = (itens) => r24(itens.filter((i) => i.status !== "CANCELADO").reduce((s, i) => s + i.total, 0));
var salvarMesas = chamada("salvarMesas", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "restaurante.alterar");
  const lojaId = String(d.lojaId || "");
  await lojaOk(c, lojaId);
  const qtd = Math.floor(Number(d.quantidade));
  if (!(qtd >= 0 && qtd <= 200)) throw erro("invalid-argument", "Informe de 0 a 200 mesas.");
  const atuais = await col12(c, "mesas").where("lojaId", "==", lojaId).get();
  const b = db.batch();
  for (let n = 1; n <= qtd; n++) {
    const ref = col12(c, "mesas").doc(`${lojaId}_${n}`), ja = atuais.docs.find((x) => x.id === ref.id);
    b.set(ref, { lojaId, numero: n, ativa: true, ...ja ? {} : { comandaId: null } }, { merge: true });
  }
  for (const m of atuais.docs) if (Number(m.get("numero")) > qtd) {
    if (m.get("comandaId")) throw erro("failed-precondition", `A mesa ${m.get("numero")} est\xE1 ocupada: feche a comanda antes de reduzir.`);
    b.set(m.ref, { ativa: false }, { merge: true });
  }
  await b.commit();
  return { ok: true };
});
var abrirComanda = chamada("abrirComanda", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "restaurante.cadastrar");
  const lojaId = String(d.lojaId || "");
  await lojaOk(c, lojaId);
  const tipo = String(d.tipo || "MESA");
  if (!TIPOS2.includes(tipo)) throw erro("invalid-argument", "Tipo de comanda inv\xE1lido.");
  const t = await c.tenantRef.get(), cfg = t.get("config") || {};
  const cliente = { nome: texto(d.clienteNome, 120), telefone: soDigitos(d.clienteTelefone), endereco: texto(d.endereco, 240), referencia: texto(d.referencia, 120) };
  if (tipo === "DELIVERY" && (!cliente.nome || cliente.telefone.length < 10 || cliente.endereco.length < 8)) throw erro("invalid-argument", "Na entrega informe nome, telefone com DDD e endere\xE7o.");
  const mesaNum = tipo === "MESA" ? Math.floor(Number(d.mesa)) : null;
  const mesaRef = mesaNum ? col12(c, "mesas").doc(`${lojaId}_${mesaNum}`) : null;
  if (tipo === "MESA" && !mesaRef) throw erro("invalid-argument", "Escolha a mesa.");
  const ref = col12(c, "comandas").doc();
  return db.runTransaction(async (tx) => {
    const [ct, mesa] = await Promise.all([tx.get(c.tenantRef.collection("meta").doc("contadores")), mesaRef ? tx.get(mesaRef) : Promise.resolve(null)]);
    if (mesaRef && (!mesa?.exists || mesa.get("ativa") === false)) throw erro("not-found", "Mesa n\xE3o cadastrada.");
    if (mesa?.get("comandaId")) throw erro("failed-precondition", `A mesa ${mesaNum} j\xE1 est\xE1 ocupada.`);
    const n = (Number(ct.get("COM")) || 0) + 1, numero = codigo("COM", n, 6);
    tx.set(c.tenantRef.collection("meta").doc("contadores"), { COM: n }, { merge: true });
    tx.create(ref, {
      numero,
      lojaId,
      tipo,
      mesa: mesaNum,
      pessoas: Math.max(1, Math.min(50, Math.floor(Number(d.pessoas) || 1))),
      cliente: tipo === "MESA" && !cliente.nome ? null : cliente,
      status: "ABERTA",
      itens: [],
      total: 0,
      taxaServicoPct: tipo === "MESA" ? Number(cfg.taxaServicoPct) || 0 : 0,
      taxaEntrega: tipo === "DELIVERY" ? Number(cfg.taxaEntrega) || 0 : 0,
      statusEntrega: tipo === "DELIVERY" ? "RECEBIDO" : null,
      garcomUid: c.uid,
      garcomNome: c.nome,
      abertaEm: agora(),
      atualizadoEm: agora()
    });
    if (mesaRef) tx.update(mesaRef, { comandaId: ref.id, comandaNumero: numero, abertaEm: agora() });
    return { id: ref.id, numero };
  });
});
var lancarPedido = chamada("lancarPedido", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "restaurante.cadastrar");
  const ref = col12(c, "comandas").doc(String(d.comandaId || ""));
  const entrada = Array.isArray(d.itens) ? d.itens.slice(0, 40) : [];
  if (!entrada.length) throw erro("invalid-argument", "Escolha os itens do pedido.");
  const prods = await Promise.all(entrada.map((e) => col12(c, "acessorios").doc(String(e?.itemId || "")).get()));
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Comanda n\xE3o encontrada.");
    exigirLoja(c, s.get("lojaId"));
    if (s.get("status") !== "ABERTA") throw erro("failed-precondition", "A comanda n\xE3o est\xE1 aberta.");
    const novos = entrada.map((e, n) => {
      const p = prods[n];
      if (!p.exists || p.get("ativo") === false) throw erro("invalid-argument", "Item do card\xE1pio indispon\xEDvel.");
      const qtd = qtdValida(e.qtd, p.get("unidade"), 500);
      if (!qtd) throw erro("invalid-argument", `Quantidade inv\xE1lida em ${p.get("descricao")}.`);
      const precoUnit = Number(p.get("preco")) || 0;
      return {
        id: `${agora().toString(36)}${n}${Math.random().toString(36).slice(2, 6)}`,
        itemId: p.id,
        codigo: p.get("codigo"),
        descricao: p.get("descricao") || p.get("codigo"),
        unidade: p.get("unidade") || "UN",
        qtd,
        precoUnit,
        total: r24(precoUnit * qtd),
        obs: texto(e.obs, 140) || null,
        setor: p.get("setorCozinha") || (p.get("semEstoque") ? "Cozinha" : "Bar"),
        status: p.get("semEstoque") === true ? "PENDENTE" : "ENTREGUE",
        em: agora(),
        por: c.nome
      };
    });
    const itens = [...s.get("itens") || [], ...novos];
    if (itens.length > 200) throw erro("failed-precondition", "Comanda com itens demais: feche e abra outra.");
    tx.update(ref, { itens, total: totalComanda(itens), atualizadoEm: agora() });
    if (novos.some((i) => i.status === "PENDENTE")) notificar(tx, c.tid, "LOJA", "COZINHA", `Novo pedido ${s.get("mesa") ? "da mesa " + s.get("mesa") : s.get("numero")}.`, ref.id, s.get("lojaId"));
    return { ok: true, total: totalComanda(itens) };
  });
});
var statusPedido = chamada("statusPedido", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "restaurante.cadastrar");
  const para = String(d.status || "");
  if (!STATUS_ITEM.includes(para)) throw erro("invalid-argument", "Situa\xE7\xE3o inv\xE1lida.");
  const ref = col12(c, "comandas").doc(String(d.comandaId || "")), ids = Array.isArray(d.itens) ? d.itens.map(String) : [String(d.item || "")];
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Comanda n\xE3o encontrada.");
    exigirLoja(c, s.get("lojaId"));
    const itens = (s.get("itens") || []).map((i) => ids.includes(i.id) && i.status !== "CANCELADO" ? { ...i, status: para, [`em${para}`]: agora() } : i);
    tx.update(ref, { itens, atualizadoEm: agora() });
    if (para === "PRONTO" && s.get("garcomUid")) notificar(tx, c.tid, s.get("garcomUid"), "COZINHA", `Pedido pronto: ${s.get("mesa") ? "mesa " + s.get("mesa") : s.get("numero")}.`, ref.id, s.get("lojaId"));
    return { ok: true };
  });
});
var statusEntrega = chamada("statusEntrega", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "restaurante.cadastrar");
  const para = String(d.status || "");
  if (!["RECEBIDO", "PREPARO", "SAIU", "ENTREGUE"].includes(para)) throw erro("invalid-argument", "Situa\xE7\xE3o inv\xE1lida.");
  const ref = col12(c, "comandas").doc(String(d.comandaId || ""));
  const s = await ref.get();
  if (!s.exists || s.get("tipo") !== "DELIVERY") throw erro("not-found", "Pedido de entrega n\xE3o encontrado.");
  exigirLoja(c, s.get("lojaId"));
  await ref.update({ statusEntrega: para, entregador: texto(d.entregador, 60) || s.get("entregador") || null, [`entrega${para}Em`]: agora(), atualizadoEm: agora() });
  return { ok: true };
});
var cancelarPedido = chamada("cancelarPedido", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "restaurante.cancelar");
  const motivo = texto(d.motivo, 200);
  if (motivo.length < 3) throw erro("invalid-argument", "Informe o motivo do cancelamento.");
  const ref = col12(c, "comandas").doc(String(d.comandaId || ""));
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Comanda n\xE3o encontrada.");
    exigirLoja(c, s.get("lojaId"));
    if (s.get("status") !== "ABERTA") throw erro("failed-precondition", "A comanda n\xE3o est\xE1 aberta.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const alvo2 = (s.get("itens") || []).find((i) => i.id === String(d.item));
    if (!alvo2) throw erro("not-found", "Item n\xE3o encontrado.");
    const itens = (s.get("itens") || []).map((i) => i.id === alvo2.id ? { ...i, status: "CANCELADO", canceladoPor: c.nome, motivo } : i);
    tx.update(ref, { itens, total: totalComanda(itens), atualizadoEm: agora() });
    a.registrar({ operacao: "Item da comanda cancelado", uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get("lojaId"), alvo: s.get("numero"), motivo, antes: { item: alvo2.descricao, qtd: alvo2.qtd, total: alvo2.total } });
    a.fechar();
    return { ok: true };
  });
});
var trocarMesa = chamada("trocarMesa", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "restaurante.cadastrar");
  const ref = col12(c, "comandas").doc(String(d.comandaId || "")), nova = Math.floor(Number(d.mesa));
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.get("tipo") !== "MESA" || s.get("status") !== "ABERTA") throw erro("failed-precondition", "Comanda de mesa aberta n\xE3o encontrada.");
    exigirLoja(c, s.get("lojaId"));
    const de = col12(c, "mesas").doc(`${s.get("lojaId")}_${s.get("mesa")}`), para = col12(c, "mesas").doc(`${s.get("lojaId")}_${nova}`);
    const m = await tx.get(para);
    if (!m.exists || m.get("ativa") === false) throw erro("not-found", "Mesa n\xE3o cadastrada.");
    if (m.get("comandaId")) throw erro("failed-precondition", `A mesa ${nova} est\xE1 ocupada.`);
    tx.update(de, { comandaId: null, comandaNumero: null });
    tx.update(para, { comandaId: ref.id, comandaNumero: s.get("numero"), abertaEm: s.get("abertaEm") });
    tx.update(ref, { mesa: nova, atualizadoEm: agora() });
    return { ok: true };
  });
});
async function itensDeTaxa(c) {
  const base = { tipo: "OUTRO", categoria: "Taxas", semEstoque: true, unidade: "UN", ativo: false, interno: true, preco: 0.01, atualizadoEm: agora() };
  await Promise.all([
    col12(c, "acessorios").doc(TAXA_SERVICO).set({ ...base, codigo: "TAXA-SERVICO", descricao: "Taxa de servi\xE7o" }, { merge: true }),
    col12(c, "acessorios").doc(TAXA_ENTREGA).set({ ...base, codigo: "TAXA-ENTREGA", descricao: "Taxa de entrega" }, { merge: true })
  ]);
}
var fecharComanda = chamada("fecharComanda", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, "restaurante.cadastrar");
  const ref = col12(c, "comandas").doc(String(d.comandaId || ""));
  const s = await ref.get();
  if (!s.exists) throw erro("not-found", "Comanda n\xE3o encontrada.");
  exigirLoja(c, s.get("lojaId"));
  if (s.get("status") !== "ABERTA") throw erro("failed-precondition", "A comanda j\xE1 foi fechada.");
  const validos = (s.get("itens") || []).filter((i) => i.status !== "CANCELADO");
  if (!validos.length) throw erro("failed-precondition", "A comanda n\xE3o tem itens. Cancele em vez de fechar.");
  const soma = {}, valor = {};
  for (const i of validos) {
    soma[i.itemId] = arred3((soma[i.itemId] || 0) + i.qtd);
    valor[i.itemId] = r24((valor[i.itemId] || 0) + i.total);
  }
  const precos = {};
  for (const id2 of Object.keys(soma)) precos[id2] = r24(valor[id2] / soma[id2]);
  const consumo = r24(Object.keys(soma).reduce((t, id2) => t + r24(precos[id2] * soma[id2]), 0));
  const servicoPct = d.semServico === true ? 0 : Number(s.get("taxaServicoPct")) || 0;
  const servico = r24(consumo * servicoPct / 100), entrega = r24(Number(s.get("taxaEntrega")) || 0);
  const itens = Object.entries(soma).map(([itemId, qtd]) => ({ itemTipo: "ACESSORIO", itemId, qtd }));
  if (servico > 0 || entrega > 0) await itensDeTaxa(c);
  if (servico > 0) {
    itens.push({ itemTipo: "ACESSORIO", itemId: TAXA_SERVICO, qtd: 1 });
    precos[TAXA_SERVICO] = servico;
  }
  if (entrega > 0) {
    itens.push({ itemTipo: "ACESSORIO", itemId: TAXA_ENTREGA, qtd: 1 });
    precos[TAXA_ENTREGA] = entrega;
  }
  const totalConta = r24(consumo + servico + entrega);
  const pagamentos = Array.isArray(d.pagamentos) && d.pagamentos.length ? d.pagamentos : [{ forma: String(d.forma || "DINHEIRO"), valor: totalConta, parcelas: Math.max(1, Math.floor(Number(d.parcelas) || 1)) }];
  const quem2 = s.get("tipo") === "MESA" ? `Mesa ${s.get("mesa")}` : s.get("tipo") === "DELIVERY" ? "Entrega" : "Balc\xE3o";
  const venda = await criarVendaInterna(
    c,
    { lojaId: s.get("lojaId"), itens, clienteId: d.clienteId || null, pagamentos, obs: `${quem2} \xB7 ${s.get("numero")}${s.get("cliente")?.nome ? " \xB7 " + s.get("cliente").nome : ""}` },
    { comanda: { id: ref.id, numero: s.get("numero"), tipo: s.get("tipo"), mesa: s.get("mesa") || null, pessoas: s.get("pessoas") || 1 } },
    { precos }
  );
  await db.runTransaction(async (tx) => {
    const atual = await tx.get(ref);
    if (atual.get("status") !== "ABERTA") throw erro("failed-precondition", "A comanda j\xE1 foi fechada.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: "FECHADA", fechadaEm: agora(), fechadaPor: c.nome, vendaId: venda.id, protocolo: venda.protocolo, taxaServico: servico, total: r24(consumo + servico + entrega), atualizadoEm: agora() });
    if (s.get("tipo") === "MESA") tx.update(col12(c, "mesas").doc(`${s.get("lojaId")}_${s.get("mesa")}`), { comandaId: null, comandaNumero: null, abertaEm: FieldValue.delete() });
    a.registrar({ operacao: "Comanda fechada", uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get("lojaId"), alvo: s.get("numero"), protocolo: venda.protocolo, depois: { consumo, servico, entrega, total: venda.total } });
    a.fechar();
  });
  return { ...venda, consumo, servico, entrega };
});
var cancelarComanda = chamada("cancelarComanda", async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  const ref = col12(c, "comandas").doc(String(d.comandaId || ""));
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Comanda n\xE3o encontrada.");
    exigirLoja(c, s.get("lojaId"));
    if (s.get("status") !== "ABERTA") throw erro("failed-precondition", "A comanda n\xE3o est\xE1 aberta.");
    const temItens = (s.get("itens") || []).some((i) => i.status !== "CANCELADO");
    exigirPermissao(c, temItens ? "restaurante.cancelar" : "restaurante.cadastrar");
    const motivo = texto(d.motivo, 200);
    if (temItens && motivo.length < 3) throw erro("invalid-argument", "Informe o motivo.");
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: "CANCELADA", canceladaEm: agora(), canceladaPor: c.nome, motivo: motivo || null, atualizadoEm: agora() });
    if (s.get("tipo") === "MESA") tx.update(col12(c, "mesas").doc(`${s.get("lojaId")}_${s.get("mesa")}`), { comandaId: null, comandaNumero: null });
    a.registrar({ operacao: "Comanda cancelada", uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get("lojaId"), alvo: s.get("numero"), motivo: motivo || null, antes: { total: s.get("total") } });
    a.fechar();
    return { ok: true };
  });
});

// ../functions/src/bloqueioEmpresa.ts
init_contexto();
init_comum();
init_auditoria();
init_valida();
init_bloqueio();
init_suporteMais();
var T13 = (tid) => db.collection("tenants").doc(tid);
var EMPRESAS8 = db.collection("plataforma").doc("registro").collection("empresas");
var PEDIDOS = db.collection("pedidosDesbloqueio");
var ESCOPO_TODAS = ["ADMIN", "FINANCEIRO", "SUPORTE_INT"];
var info = (cat, codigo3, alvo2) => {
  const c = categoriaBloqueio(cat);
  return { categoria: c, motivo: MOTIVOS_BLOQUEIO[c].nome, texto: MOTIVOS_BLOQUEIO[c].texto, codigo: String(codigo3 || codigoBloqueio(alvo2, c)) };
};
var meuBloqueio = chamada("meuBloqueio", async (req) => {
  const uid = exigirLogin(req), tid = String(req.auth.token.tid || "");
  if (!tid) return { tipo: null };
  const [t, m, e, cfg] = await Promise.all([T13(tid).get(), T13(tid).collection("membros").doc(uid).get(), EMPRESAS8.doc(tid).get(), configSuporte().catch(() => null)]);
  if (!t.exists || !m.exists) return { tipo: null };
  const papel = String(m.get("papel") || ""), admin = papel === "ADMIN";
  const contato = { whatsapp: soDigitos(cfg?.contatoWhatsapp || ""), email: cfg?.contatoEmail || "", mensagem: cfg?.mensagemBloqueio || "" };
  const base = { papel, admin, empresa: String(t.get("nome") || ""), nome: String(m.get("nome") || ""), contato };
  const pedido = admin ? (await PEDIDOS.where("tid", "==", tid).where("situacao", "==", "ABERTO").limit(1).get()).docs[0] : null;
  const pedidoAberto = pedido ? { em: pedido.get("em"), protocolo: pedido.id.slice(0, 8).toUpperCase() } : null;
  if (t.get("situacao") !== "ATIVA") {
    const b = t.get("bloqueio") || {};
    return { ...base, tipo: "EMPRESA", pedidoAberto, ...info(b.categoria || e.get("bloqueioCategoria"), b.codigo || e.get("bloqueioCodigo"), "E") };
  }
  if (m.get("status") === "BLOQUEADO") {
    if (!m.get("suspensoPlataforma")) return { ...base, tipo: "USUARIO", pelaEmpresa: true, ...info(m.get("bloqueioCategoria") || "PEDIDO_EMPRESA", m.get("bloqueioCodigo"), "U") };
    return { ...base, tipo: "USUARIO", pedidoAberto, ...info(m.get("bloqueioCategoria"), m.get("bloqueioCodigo"), "U") };
  }
  const lojas = await T13(tid).collection("lojas").get();
  const bloq = lojas.docs.filter((l) => l.get("suspensaPlataforma")).map((l) => ({ id: l.id, nome: String(l.get("nome") || ""), codigoLoja: l.get("codigo") || "", ...info(l.get("bloqueioCategoria"), l.get("bloqueioCodigo"), "L") }));
  const minhas = m.get("lojas") || [];
  if (!ESCOPO_TODAS.includes(papel) && minhas.length && minhas.every((id2) => bloq.some((b) => b.id === id2))) {
    const b = bloq.find((x) => minhas.includes(x.id));
    return { ...base, tipo: "LOJA", loja: b.nome, ...info(b.categoria, b.codigo, "L") };
  }
  const vendas2 = t.get("bloqueioVendas")?.ativo ? info(t.get("bloqueioVendas").categoria, t.get("bloqueioVendas").codigo, "V") : null;
  return { ...base, tipo: null, aviso: admin && (bloq.length || vendas2) ? { lojas: bloq, vendas: vendas2 } : null, pedidoAberto };
});
var pedirDesbloqueio = chamada("pedirDesbloqueio", async (req) => {
  const uid = exigirLogin(req), tid = String(req.auth.token.tid || ""), d = req.data || {};
  if (!tid) throw erro("failed-precondition", "Empresa n\xE3o identificada.");
  const [t, m] = await Promise.all([T13(tid).get(), T13(tid).collection("membros").doc(uid).get()]);
  if (!t.exists || !m.exists || m.get("papel") !== "ADMIN") throw erro("permission-denied", "S\xF3 o administrador da empresa pede o desbloqueio ao suporte.");
  const msg = texto(d.mensagem, 1e3);
  if (msg.length < 10) throw erro("invalid-argument", "Explique o pedido em poucas palavras (m\xEDnimo 10 letras).");
  const tel = soDigitos(d.telefone);
  if (tel && tel.length < 10) throw erro("invalid-argument", "Telefone com DDD.");
  const aberto = await PEDIDOS.where("tid", "==", tid).where("situacao", "==", "ABERTO").limit(1).get();
  if (!aberto.empty) throw erro("already-exists", "J\xE1 existe um pedido aberto. O suporte vai responder por e-mail ou WhatsApp.");
  const b = t.get("situacao") !== "ATIVA" ? t.get("bloqueio") || {} : {};
  const ref = PEDIDOS.doc(), email = m.get("email") || (await auth2.getUser(uid)).email || "";
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, "plataforma");
    tx.create(ref, {
      tid,
      empresa: String(t.get("nome") || ""),
      codigoEmpresa: t.get("codigo") || "",
      uid,
      nome: m.get("nome") || "",
      email,
      telefone: tel || soDigitos(m.get("telefone") || ""),
      mensagem: msg,
      codigoBloqueio: b.codigo || d.codigo || "",
      situacao: "ABERTO",
      em: agora()
    });
    a.registrar({ operacao: "Pedido de desbloqueio recebido", uid, nome: m.get("nome"), papel: "ADMIN", alvo: tid, motivo: msg.slice(0, 200) });
    a.fechar();
  });
  return { ok: true, protocolo: ref.id.slice(0, 8).toUpperCase() };
});
var listarPedidosDesbloqueio = chamada("listarPedidosDesbloqueio", async (req) => {
  await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
  const s = await PEDIDOS.orderBy("em", "desc").limit(100).get();
  return { itens: s.docs.map((d) => ({ id: d.id, protocolo: d.id.slice(0, 8).toUpperCase(), ...d.data() })) };
});
var concluirPedidoDesbloqueio = chamada("concluirPedidoDesbloqueio", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
  const ref = PEDIDOS.doc(String(req.data?.id || "")), resposta = texto(req.data?.resposta, 500);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Pedido n\xE3o encontrado.");
    const a = await prepararAuditoria(db, tx, "plataforma");
    tx.update(ref, { situacao: "CONCLUIDO", resposta: resposta || null, concluidoPor: p.nome, concluidoEm: agora() });
    a.registrar({ operacao: "Pedido de desbloqueio conclu\xEDdo", uid: p.uid, nome: p.nome, papel: p.papel, alvo: s.get("tid"), motivo: resposta || null });
    a.fechar();
  });
  return { ok: true };
});

// ../functions/src/index.ts
init_suporteMais();

// ../functions/src/solutionMais.ts
init_functions();
init_contexto();
init_comum();
init_auditoria();
init_valida();
init_centralSuporte();
var CH6 = db.collection("suporteChamados");
var P6 = db.collection("plataforma");
var EMPRESAS9 = P6.doc("registro").collection("empresas");
var ESCALA = P6.doc("suporteEscala");
var T14 = (tid) => db.collection("tenants").doc(tid);
var DIA9 = 864e5;
var protFmt5 = (p) => /^\d{10}$/.test(p || "") ? `${p.slice(0, 4)}.${p.slice(4)}` : p || "(sem protocolo)";
var agendarRetorno = chamada("agendarRetorno", async (req) => {
  const a = await atendente(req), d = req.data || {}, ref = CH6.doc(String(d.id || ""));
  const em = Number(d.em) || 0, nota = texto(d.nota, 300);
  if (d.cancelar) {
    await ref.update({ retorno: null });
    return { ok: true };
  }
  if (em < agora() + 6e4 || em > agora() + 30 * DIA9) throw erro("invalid-argument", "Escolha uma data e hora entre agora e 30 dias.");
  const s = await ref.get();
  if (!s.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
  await ref.update({ retorno: { em, nota, uid: a.uid, nome: a.nome, pendente: true, criadoEm: agora() } });
  return { ok: true };
});
var retornosSuporte = onSchedule({ schedule: "every 5 minutes", region: REGIAO, timeZone: "America/Sao_Paulo" }, async () => {
  const q = await CH6.where("retorno.pendente", "==", true).limit(200).get();
  for (const c of q.docs) {
    const r = c.get("retorno");
    if (!r || r.em > agora()) continue;
    await c.ref.update({ "retorno.pendente": false, "retorno.venceuEm": agora(), naoLidoEquipe: true, atualizadoEm: agora(), ...c.get("status") === "BOT" ? { status: "HUMANO", encaminhadoEm: agora() } : {} }).catch(() => null);
  }
});
var consultarImeiSuporte = chamada("consultarImeiSuporte", async (req) => {
  const a = await atendente(req), d = req.data || {}, imei = String(d.imei || "").replace(/\D/g, "");
  if (imei.length !== 15) throw erro("invalid-argument", "O IMEI tem 15 n\xFAmeros.");
  const ch = await CH6.doc(String(d.id || "")).get();
  if (!ch.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
  const tid = String(ch.get("tid")), ap = (await T14(tid).collection("aparelhos").where("imei", "==", imei).limit(1).get()).docs[0];
  await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    aT.registrar({ operacao: "SOLUTION consultou um IMEI", uid: a.uid, nome: `${a.nome} (SOLUTION)`, papel: "PLATAFORMA", alvo: imei.slice(0, 6) + "\u2026" + imei.slice(-3), motivo: `Atendimento ${protFmt5(ch.get("protocolo"))}` });
    aT.fechar();
  });
  if (!ap) return { achou: false };
  const x = ap.data();
  return {
    achou: true,
    codigo: x.codigo,
    descricao: [x.marca, x.modelo, x.capacidade, x.cor].filter(Boolean).join(" "),
    status: x.status,
    loja: x.lojaNome || "",
    preco: x.preco ?? null,
    entradaEm: x.criadoEm || x.entradaEm || null,
    venda: x.venda ? { protocolo: x.venda.protocolo || null, em: x.venda.em || null } : null,
    garantiaAte: x.garantiaAte || null
  };
});
var HORA2 = /^([01]\d|2[0-3]):[0-5]\d$/;
var salvarEscala = chamada("salvarEscala", async (req) => {
  const p = await exigirPlataforma(req, ["OWNER"]), d = req.data || {};
  const dias = {};
  for (let k = 0; k < 7; k++) dias[k] = (Array.isArray(d.dias?.[k]) ? d.dias[k] : []).slice(0, 12).filter((x) => x?.uid && HORA2.test(x.ini) && HORA2.test(x.fim)).map((x) => ({ uid: String(x.uid), nome: texto(x.nome, 80), ini: x.ini, fim: x.fim }));
  await ESCALA.set({ dias, atualizadoEm: agora(), atualizadoPor: p.nome });
  return { ok: true };
});
var saudeEmpresas = chamada("saudeEmpresas", async (req) => {
  await exigirPlataforma(req, ["OWNER", "SUPORTE"]);
  const desde = agora() - 30 * DIA9;
  const [es, chs, cobs] = await Promise.all([EMPRESAS9.limit(1e3).get(), CH6.where("criadoEm", ">=", desde).limit(3e3).get(), db.collection("cobrancas").where("situacao", "==", "ABERTA").limit(1e3).get()]);
  const porTid = /* @__PURE__ */ new Map();
  chs.docs.forEach((c) => porTid.set(c.get("tid"), [...porTid.get(c.get("tid")) || [], c]));
  const atraso = /* @__PURE__ */ new Map();
  cobs.docs.forEach((c) => {
    const v = Number(c.get("vencimento")) || 0;
    if (v >= agora()) return;
    const a = atraso.get(c.get("tid")) || { qtd: 0, total: 0, dias: 0 };
    a.qtd++;
    a.total += Number(c.get("valor")) || 0;
    a.dias = Math.max(a.dias, Math.floor((agora() - v) / DIA9));
    atraso.set(c.get("tid"), a);
  });
  const lista = await Promise.all(es.docs.filter((e) => e.get("situacao") !== "CANCELADA").map(async (e) => {
    const tid = e.id, cs = porTid.get(tid) || [];
    const ult = await T14(tid).collection("vendas").orderBy("criadoEm", "desc").limit(1).get().catch(() => null);
    const ultimaVenda = ult?.docs[0]?.get("criadoEm") || null, diasSemVenda = ultimaVenda ? Math.floor((agora() - ultimaVenda) / DIA9) : null;
    const notas = cs.map((c) => c.get("avaliacao")?.nota).filter((n) => typeof n === "number");
    const media = notas.length ? Math.round(notas.reduce((a, n) => a + n, 0) / notas.length * 10) / 10 : null;
    const problemas = cs.filter((c) => ["PROBLEMA", "CANCELAMENTO"].includes(c.get("categoria"))).length, risco = cs.filter((c) => c.get("risco")).length, at = atraso.get(tid);
    const bloqueio2 = e.get("vendasBloqueadas") || e.get("situacao") === "SUSPENSA";
    let nota = 100;
    const motivos = [];
    if (cs.length >= 8) {
      nota -= Math.min(20, (cs.length - 7) * 2);
      motivos.push(`${cs.length} chamados em 30 dias`);
    }
    if (problemas) {
      nota -= Math.min(15, problemas * 4);
      motivos.push(`${problemas} problema(s) ou pedido(s) de cancelamento`);
    }
    if (media !== null && media < 4) {
      nota -= Math.round((4 - media) * 10);
      motivos.push(`nota m\xE9dia ${String(media).replace(".", ",")}`);
    }
    if (risco) {
      nota -= Math.min(20, risco * 8);
      motivos.push(`${risco} atendimento(s) com cliente em risco`);
    }
    if (at) {
      nota -= Math.min(25, 10 + at.dias);
      motivos.push(`${at.qtd} mensalidade(s) em atraso h\xE1 ${at.dias} dia(s)`);
    }
    if (bloqueio2) {
      nota -= 15;
      motivos.push("acesso ou vendas bloqueados");
    }
    if (diasSemVenda === null) {
      nota -= 10;
      motivos.push("nenhuma venda registrada");
    } else if (diasSemVenda > 7) {
      nota -= Math.min(25, diasSemVenda);
      motivos.push(`sem vendas h\xE1 ${diasSemVenda} dia(s)`);
    }
    nota = Math.max(0, Math.min(100, nota));
    return {
      tid,
      nome: e.get("nomeFantasia") || e.get("razaoSocial") || tid,
      codigo: e.get("codigo") || "",
      idEmpresa: e.get("idEmpresa") || "",
      responsavel: e.get("responsavel")?.nome || e.get("adminNome") || "",
      nota,
      faixa: nota >= 80 ? "SAUDAVEL" : nota >= 60 ? "ATENCAO" : "RISCO",
      motivos,
      chamados: cs.length,
      media,
      problemas,
      risco,
      atraso: at || null,
      ultimaVenda,
      diasSemVenda
    };
  }));
  lista.sort((a, b) => a.nota - b.nota);
  return { itens: lista, em: agora() };
});
var TOURS_VALIDOS = ["venda", "estoque", "acessorio", "usuario", "transferencia", "garantia", "sininho", "solution", "clientes", "inventario"];
var enviarTutorial = chamada("enviarTutorial", async (req) => {
  const a = await atendente(req), d = req.data || {}, tour = String(d.tour || ""), titulo = texto(d.titulo, 80);
  if (!TOURS_VALIDOS.includes(tour)) throw erro("invalid-argument", "Tutorial inv\xE1lido.");
  const ref = CH6.doc(String(d.id || ""));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw erro("not-found", "Chamado n\xE3o encontrado.");
    if (s.get("status") === "CONCLUIDO") throw erro("failed-precondition", "O atendimento j\xE1 foi conclu\xEDdo.");
    const msg = { de: "atendente", t: `Preparei um tutorial guiado para voc\xEA: ${titulo || "passo a passo"}. Toque em "Come\xE7ar o tutorial" e siga as setas na tela.`, tour, em: agora(), por: `${a.nome} \xB7 ${a.matricula}` };
    tx.update(ref, { msgs: [...s.get("msgs") || [], msg].slice(-300), naoLidoUsuario: true, atualizadoEm: agora(), ...s.get("primeiraRespostaEm") ? {} : { primeiraRespostaEm: agora() } });
    notificar(tx, s.get("tid"), s.get("uid"), "CHAMADO_RESPONDIDO", `O SOLUTION mandou um tutorial guiado no atendimento ${protFmt5(s.get("protocolo"))}.`, s.id);
  });
  return { ok: true };
});

// ../functions/src/index.ts
init_centralSuporte();
init_tecnicoFerramentas();

// nucleo.js
init_env();
init_firestore();
var CHAMADAS = {};
var GATILHOS = [];
var ROTINAS = {};
for (const [nome, d] of Object.entries(src_exports)) {
  if (d?.__datacon === "chamada") CHAMADAS[nome] = d.handler;
  else if (d?.__datacon === "rotina") ROTINAS[nome] = d;
  else if (d?.__datacon === "gatilho") GATILHOS.push({ nome, ...d, re: new RegExp("^" + d.padrao.replace(/\{(\w+)\}/g, "(?<$1>[^/]+)") + "$") });
}
async function gatilhos(escritas, nivel = 0) {
  if (!escritas.length || nivel > 2) return;
  const db2 = getFirestore();
  for (const g of GATILHOS) {
    const vistosG = /* @__PURE__ */ new Set();
    for (const e of escritas) {
      const m = e.caminho.match(g.re);
      if (!m || vistosG.has(e.caminho)) continue;
      if (g.tipo === "criacao" && e.tipo !== "criacao") continue;
      vistosG.add(e.caminho);
      const novas = [];
      await contexto.run({ escritas: novas }, async () => {
        try {
          const depois = await db2.doc(e.caminho).get();
          if (g.tipo === "criacao" && !depois.exists) return;
          const evento3 = g.tipo === "criacao" ? { params: m.groups || {}, data: depois } : { params: m.groups || {}, data: { before: { data: () => void 0, exists: false }, after: { data: () => depois.data(), exists: depois.exists } } };
          await g.handler(evento3);
        } catch (x) {
          console.error("gatilho", g.nome, e.caminho, x?.message || x);
        }
      });
      await gatilhos(novas, nivel + 1);
    }
  }
}
async function comGatilhos(fn) {
  const escritas = [];
  try {
    return await contexto.run({ escritas }, fn);
  } finally {
    await gatilhos(escritas);
  }
}

// ../functions/src/nexumPay.ts
init_contexto();
init_suporteMais();
import { createHmac as createHmac5, timingSafeEqual as timingSafeEqual2 } from "node:crypto";
var P7 = db.collection("plataforma");
var EMPRESAS10 = P7.doc("registro").collection("empresas");
var COB3 = db.collection("cobrancas");
var falha = (m, s = 400) => Object.assign(new Error(m), { status: s });
function conferirNexumPay(ts, ass, corpo) {
  const seg2 = String(process.env.NEXUM_PAY_SEGREDO || "");
  if (seg2.length < 32) throw falha("Integra\xE7\xE3o com o Nexum Pay n\xE3o configurada no DATACON (segredo NEXUM_PAY_SEGREDO).", 503);
  if (!/^\d{13}$/.test(ts) || Math.abs(Date.now() - Number(ts)) > 5 * 6e4) throw falha("Assinatura vencida.", 401);
  const esp = createHmac5("sha256", seg2).update(`${ts}.${corpo}`).digest("hex");
  if (ass.length !== esp.length || !timingSafeEqual2(Buffer.from(ass), Buffer.from(esp))) throw falha("Assinatura inv\xE1lida.", 401);
}
async function integracaoNexumPay(b) {
  const acao = String(b?.acao || "");
  if (acao === "teste") return { ok: true, sistema: "DATACON", mensagem: "Servidor do DATACON conectado.", cobrancaPeloNexumPay: (await P7.doc("nexumPay").get()).get("ligado") === true };
  if (acao === "clientes") {
    const s = await EMPRESAS10.get();
    return { itens: s.docs.filter((d) => d.get("demo") !== true).map((d) => {
      const e = d.data(), a = e.assinatura || {};
      return {
        id: d.id,
        nome: e.nomeFantasia || e.nome || e.razaoSocial || d.id,
        razao: e.razaoSocial || e.nome || "",
        doc: String(e.cnpj || "").replace(/\D/g, ""),
        email: e.responsavelEmail || "",
        telefone: e.responsavelTelefone || "",
        responsavel: e.responsavelNome || "",
        plano: e.plano || "",
        valor: a.situacao === "CORTESIA" ? 0 : Number(a.valor) || 0,
        diaVencimento: Number(a.diaVencimento) || 10,
        situacao: e.situacao || "",
        ativo: e.situacao !== "CANCELADA" && a.situacao !== "CANCELADA" && a.situacao !== "CORTESIA",
        matricula: e.nexumPayMatricula || ""
      };
    }) };
  }
  if (acao === "vincular") {
    for (const it2 of (Array.isArray(b.itens) ? b.itens : []).slice(0, 500)) if (/^[\w-]{3,60}$/.test(String(it2.id)) && /^M\d{7}$/.test(String(it2.matricula))) await EMPRESAS10.doc(String(it2.id)).set({ nexumPayMatricula: it2.matricula }, { merge: true }).catch(() => null);
    return { ok: true };
  }
  if (acao === "manutencao") {
    await db.collection("statusSistema").doc("manutencao").set({ ativo: !!b.ativo, mensagem: String(b.mensagem || "").slice(0, 400), previsao: String(b.previsao || "").slice(0, 40), em: agora(), por: String(b.por || "Nexum Pay").slice(0, 80) });
    return { ok: true };
  }
  if (acao === "modo") {
    await P7.doc("nexumPay").set({ ligado: !!b.ligado, em: agora() }, { merge: true });
    return { ok: true };
  }
  const tid = String(b.id || "");
  if (!/^[\w-]{3,60}$/.test(tid)) throw falha("Empresa inv\xE1lida.");
  if (acao === "pagamento") {
    const abertas = (await COB3.where("tid", "==", tid).get()).docs.filter((c) => c.get("situacao") === "ABERTA" && (!b.vencimento || Number(c.get("vencimento")) <= Date.parse(b.vencimento + "T23:59:59-03:00")));
    for (const c of abertas) await c.ref.update({ situacao: "PAGA", pagoEm: agora(), forma: "Nexum Pay", obs: `Fatura ${b.faturaId || ""} paga no Nexum Pay` }).catch(() => null);
    await EMPRESAS10.doc(tid).set({ nexumPayUltimoPagamento: { em: agora(), valor: Number(b.valor) || 0, competencia: String(b.competencia || "") } }, { merge: true });
    const liberou = b.emDia === false ? false : await liberarAposPagamento(tid, { uid: "sistema", nome: "Nexum Pay", papel: "PLATAFORMA" });
    return { ok: true, liberou };
  }
  if (acao === "atraso") return { ok: true, passo: await aplicarAtrasoNexumPay(tid, Math.max(0, Number(b.dias) || 0), Number(b.total) || 0, Number(b.qtd) || 1) };
  throw falha("A\xE7\xE3o inv\xE1lida.");
}

// worker.js
var cors = (origem) => {
  const permitidas = String(env("ORIGENS", "*")).split(",").map((s) => s.trim());
  const ok = permitidas.includes("*") || permitidas.includes(origem);
  return { "Access-Control-Allow-Origin": ok ? origem || "*" : permitidas[0], "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Firebase-AppCheck, X-Client-Version, X-Firebase-GMPID", "Access-Control-Max-Age": "3600", Vary: "Origin" };
};
var json = (o, status, h) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", ...h } });
var bloqueio = /* @__PURE__ */ new Map();
async function bloqueada(uid) {
  const c = bloqueio.get(uid);
  if (c && Date.now() - c.em < 6e4) return c.v;
  const s = await getFirestore().collection("contas").doc(uid).get(), v = s.get("bloqueadoPlataforma") === true;
  bloqueio.set(uid, { v, em: Date.now() });
  return v;
}
var vistos = /* @__PURE__ */ new Set();
async function registrarAcesso(tok, req) {
  const k = `${tok.uid}_${tok.auth_time}`;
  if (vistos.has(k)) return;
  vistos.add(k);
  await getFirestore().collection("plataforma").doc("tecnico").collection("acessos").doc(k).create({ uid: tok.uid, em: Number(tok.auth_time) * 1e3, ip: req.headers.get("CF-Connecting-IP") || null, navegador: String(req.headers.get("User-Agent") || "").slice(0, 200), metodo: tok.firebase?.sign_in_provider || null, recusado: false }).catch(() => null);
}
var worker_default = {
  async fetch(req, ambiente, ctx) {
    definirEnv(ambiente);
    const url = new URL(req.url), origem = req.headers.get("Origin") || "", h = cors(origem);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    const nome = url.pathname.replace(/^\/+|\/+$/g, "").split("/").pop();
    if (req.method === "GET" && (!nome || nome === "saude")) return json({ ok: true, servidor: "DATACON", funcoes: Object.keys(CHAMADAS).length }, 200, h);
    if (req.method === "POST" && nome === "nexumPay") {
      const corpo2 = await req.text();
      try {
        conferirNexumPay(req.headers.get("X-NexumPay-Ts") || "", req.headers.get("X-NexumPay-Assinatura") || "", corpo2);
        const escritas2 = [];
        const r = await contexto.run({ escritas: escritas2 }, () => integracaoNexumPay(JSON.parse(corpo2 || "{}")));
        ctx.waitUntil(gatilhos(escritas2));
        return json(r, 200, h);
      } catch (e) {
        return json({ erro: e?.status ? e.message : "Erro interno." }, e?.status || 500, h);
      }
    }
    const fn = CHAMADAS[nome];
    if (req.method !== "POST" || !fn) return json({ error: { status: "NOT_FOUND", message: "Fun\xE7\xE3o n\xE3o encontrada." } }, 404, h);
    let corpo;
    try {
      corpo = await req.json();
    } catch {
      return json({ error: { status: "INVALID_ARGUMENT", message: "Pedido inv\xE1lido." } }, 400, h);
    }
    let authInfo;
    const bearer = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (bearer) {
      try {
        const tok = await getAuth().verifyIdToken(bearer);
        authInfo = { uid: tok.uid, token: tok };
      } catch {
        return json({ error: { status: "UNAUTHENTICATED", message: "Sess\xE3o vencida. Entre de novo." } }, 401, h);
      }
      if (await bloqueada(authInfo.uid)) return json({ error: { status: "PERMISSION_DENIED", message: "Acesso bloqueado. Fale com o suporte DATACON." } }, 403, h);
      ctx.waitUntil(registrarAcesso(authInfo.token, req));
    }
    const escritas = [];
    const pedido = { data: corpo?.data ?? null, auth: authInfo, rawRequest: { ip: req.headers.get("CF-Connecting-IP"), headers: Object.fromEntries(req.headers) } };
    try {
      const resultado2 = await contexto.run({ escritas }, () => fn(pedido));
      ctx.waitUntil(gatilhos(escritas));
      return json({ result: resultado2 === void 0 ? null : resultado2 }, 200, h);
    } catch (e) {
      ctx.waitUntil(gatilhos(escritas));
      const status = e?.httpErrorCode?.status || "INTERNAL";
      return json({ error: { status, message: status === "INTERNAL" && !e?.httpErrorCode ? "Erro interno." : e.message, ...e?.details ? { details: e.details } : {} } }, STATUS_HTTP[status] || 500, h);
    }
  },
  // Cron Trigger do Cloudflare (opcional, ex.: */5 * * * *): roda o motor do suporte (fila, prazos e cobrança)
  // mesmo sem ninguém com o portal aberto. As demais rotinas continuam no GitHub Actions.
  async scheduled(evento3, ambiente, ctx) {
    definirEnv(ambiente);
    const r = ROTINAS.suporteMotorAgendado;
    if (r) ctx.waitUntil(comGatilhos(() => r.handler({ scheduleTime: (/* @__PURE__ */ new Date()).toISOString() })).catch(() => null));
  }
};
export {
  worker_default as default
};
