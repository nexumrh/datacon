// Substituto do Cloud KMS: a chave mestra fica no segredo CHAVE_MESTRA do Cloudflare (32 bytes em base64).
// Mesma interface (encrypt/decrypt com dado autenticado adicional = a empresa).
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from './env.js';
const mestra = () => { const k = Buffer.from(String(env('CHAVE_MESTRA') || ''), 'base64'); if (k.length !== 32) throw new Error('CHAVE_MESTRA ausente ou inválida (precisa de 32 bytes em base64).'); return k; };
export class KeyManagementServiceClient {
  async encrypt({ plaintext, additionalAuthenticatedData }) {
    const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', mestra(), iv); if (additionalAuthenticatedData) c.setAAD(Buffer.from(additionalAuthenticatedData));
    const ct = Buffer.concat([c.update(Buffer.from(plaintext)), c.final()]);
    return [{ ciphertext: Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), ct]) }];
  }
  async decrypt({ ciphertext, additionalAuthenticatedData }) {
    const b = Buffer.from(ciphertext); if (b[0] !== 1) throw new Error('Formato de chave desconhecido');
    const d = createDecipheriv('aes-256-gcm', mestra(), b.subarray(1, 13)); d.setAuthTag(b.subarray(13, 29)); if (additionalAuthenticatedData) d.setAAD(Buffer.from(additionalAuthenticatedData));
    return [{ plaintext: Buffer.concat([d.update(b.subarray(29)), d.final()]) }];
  }
}
