/**
 * Proteção de dados pessoais (item 35, LGPD): AES-256-GCM com a chave de dados da empresa. A chave de dados fica
 * guardada cifrada pelo Cloud KMS; só as Cloud Functions a abrem, e cada abertura fica registrada no Google Cloud.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

export interface Cifrado { v: 1; iv: string; tag: string; ct: string }

export function cifrar(chave: Buffer, dados: unknown): Cifrado {
  if (chave.length !== 32) throw new Error('chave inválida');
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', chave, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(dados), 'utf8'), c.final()]);
  return { v: 1, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') };
}
export function decifrar<T = any>(chave: Buffer, x: Cifrado): T {
  const d = createDecipheriv('aes-256-gcm', chave, Buffer.from(x.iv, 'base64'));
  d.setAuthTag(Buffer.from(x.tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(x.ct, 'base64')), d.final()]).toString('utf8'));
}
/** Código de busca do CPF: permite achar o cliente sem guardar o CPF legível. Depende da chave da empresa. */
export const hashBusca = (chave: Buffer, valor: string) => createHmac('sha256', chave).update('busca|' + valor).digest('hex');
