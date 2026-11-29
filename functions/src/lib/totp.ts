/** TOTP (RFC 6238, SHA-1, 6 dígitos, 30 s) — verificação em duas etapas própria do DATACON (funciona no plano grátis). */
import { createHmac, randomBytes } from 'node:crypto';
const ALF = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(b: Buffer) { let bits = 0, v = 0, s = ''; for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { s += ALF[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) s += ALF[(v << (5 - bits)) & 31]; return s; }
export function deBase32(s: string) { let bits = 0, v = 0; const out: number[] = []; for (const c of s.replace(/=+$/, '').toUpperCase()) { const i = ALF.indexOf(c); if (i < 0) continue; v = (v << 5) | i; bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); }
export const novoSegredo = () => base32(randomBytes(20));
export function codigo(segredo: string, passo: number) {
  const msg = Buffer.alloc(8); msg.writeUInt32BE(Math.floor(passo / 2 ** 32), 0); msg.writeUInt32BE(passo >>> 0, 4);
  const h = createHmac('sha1', deBase32(segredo)).update(msg).digest(), o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
/** Confere o código aceitando 1 passo de diferença no relógio. Devolve o passo usado (para impedir reuso) ou null. */
export function verificar(segredo: string, cod: string, agoraMs: number, ultimoPasso = -1): number | null {
  if (!/^\d{6}$/.test(cod)) return null;
  const p = Math.floor(agoraMs / 30000);
  for (const d of [0, -1, 1]) if (p + d > ultimoPasso && codigo(segredo, p + d) === cod) return p + d;
  return null;
}
export const urlOtp = (segredo: string, conta: string) => `otpauth://totp/DATACON:${encodeURIComponent(conta)}?secret=${segredo}&issuer=DATACON&algorithm=SHA1&digits=6&period=30`;
