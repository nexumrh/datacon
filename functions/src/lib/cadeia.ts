/** Auditoria imutável (item 43): cada registro guarda o hash do anterior. Alterar ou apagar um registro quebra a cadeia. */
import { createHash } from 'node:crypto';

/** JSON com chaves em ordem fixa, para o hash não depender da ordem dos campos. */
export function estavel(v: unknown): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return Number.isFinite(v) ? JSON.stringify(v) : 'null';
  if (typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(estavel).join(',') + ']';
  const o = v as Record<string, unknown>;
  return '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + estavel(o[k])).join(',') + '}';
}

export const sha256 = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');

export const GENESE = '0'.repeat(64);

export interface RegistroAuditoria {
  seq: number; em: number; escopo: string; operacao: string;
  uid: string; nome?: string; papel?: string; loja?: string | null;
  alvo?: string | null; motivo?: string | null; protocolo?: string | null; autorizacao?: string | null;
  antes?: unknown; depois?: unknown; prevHash: string; hash?: string;
}

export function hashDo(r: RegistroAuditoria): string {
  const { hash: _h, ...resto } = r;
  return sha256(r.prevHash + '|' + estavel(resto));
}

export interface ResultadoVerificacao { ok: boolean; total: number; quebraEm?: number; motivo?: string }

/** Recalcula a cadeia inteira em ordem de seq. */
export function verificarCadeia(regs: RegistroAuditoria[]): ResultadoVerificacao {
  const l = [...regs].sort((a, b) => a.seq - b.seq);
  let prev = GENESE;
  for (let i = 0; i < l.length; i++) {
    const r = l[i];
    if (r.seq !== i + 1) return { ok: false, total: l.length, quebraEm: i + 1, motivo: `registro ${i + 1} ausente (sequência pulou para ${r.seq})` };
    if (r.prevHash !== prev) return { ok: false, total: l.length, quebraEm: r.seq, motivo: 'encadeamento divergente' };
    if (hashDo(r) !== r.hash) return { ok: false, total: l.length, quebraEm: r.seq, motivo: 'conteúdo alterado' };
    prev = r.hash!;
  }
  return { ok: true, total: l.length };
}
