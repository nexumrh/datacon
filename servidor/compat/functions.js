// Substituto do firebase-functions v2: cada export vira um "descritor" que o worker.js registra
// (chamadas, rotinas agendadas e gatilhos do Firestore).
import { env } from './env.js';
export class HttpsError extends Error { constructor(code, message, details) { super(message); this.code = code; this.details = details; this.httpErrorCode = { status: STATUS[code] || 'INTERNAL' }; } }
const STATUS = { ok: 'OK', cancelled: 'CANCELLED', unknown: 'UNKNOWN', 'invalid-argument': 'INVALID_ARGUMENT', 'deadline-exceeded': 'DEADLINE_EXCEEDED', 'not-found': 'NOT_FOUND', 'already-exists': 'ALREADY_EXISTS', 'permission-denied': 'PERMISSION_DENIED', 'resource-exhausted': 'RESOURCE_EXHAUSTED', 'failed-precondition': 'FAILED_PRECONDITION', aborted: 'ABORTED', 'out-of-range': 'OUT_OF_RANGE', unimplemented: 'UNIMPLEMENTED', internal: 'INTERNAL', unavailable: 'UNAVAILABLE', 'data-loss': 'DATA_LOSS', unauthenticated: 'UNAUTHENTICATED' };
export const STATUS_HTTP = { INVALID_ARGUMENT: 400, FAILED_PRECONDITION: 400, OUT_OF_RANGE: 400, UNAUTHENTICATED: 401, PERMISSION_DENIED: 403, NOT_FOUND: 404, ABORTED: 409, ALREADY_EXISTS: 409, RESOURCE_EXHAUSTED: 429, CANCELLED: 499, UNIMPLEMENTED: 501, UNAVAILABLE: 503, DEADLINE_EXCEEDED: 504, INTERNAL: 500, UNKNOWN: 500, DATA_LOSS: 500 };
export const onCall = (_o, handler) => ({ __datacon: 'chamada', handler: handler || _o });
export const onSchedule = (o, handler) => ({ __datacon: 'rotina', agenda: typeof o === 'string' ? o : o.schedule, handler, run: (e) => handler(e || {}) });
export const onDocumentWritten = (o, handler) => ({ __datacon: 'gatilho', tipo: 'escrita', padrao: typeof o === 'string' ? o : o.document, handler });
export const onDocumentCreated = (o, handler) => ({ __datacon: 'gatilho', tipo: 'criacao', padrao: typeof o === 'string' ? o : o.document, handler });
// login: no plano grátis não há função antes do login; o bloqueio usa o "disabled" do Firebase Auth e o registro de acesso é feito pelo worker
export const beforeUserSignedIn = () => ({ __datacon: 'ignorar' });
// KMS_CHAVE: no Worker a chave-mestra é o segredo CHAVE_MESTRA (compat/kms.js); qualquer nome não vazio liga a proteção.
export const defineString = (nome, o = {}) => ({ value: () => String(env(nome, '') || (nome === 'KMS_CHAVE' && env('CHAVE_MESTRA') ? 'cloudflare/CHAVE_MESTRA' : o.default ?? '')), name: nome });
export const defineSecret = (nome) => ({ value: () => String(env(nome, '')), name: nome });
