/**
 * Chave de dados de cada empresa (envelope): gerada uma vez, guardada CIFRADA pelo Cloud KMS em tenants/{tid}/meta/chave.
 * O tenant entra como dado autenticado adicional: a chave de uma empresa não abre os dados de outra.
 * Sem a chave do KMS configurada, os dados pessoais de clientes NÃO são gravados (não há modo sem criptografia).
 */
import { KeyManagementServiceClient } from '@google-cloud/kms';
import { defineString } from 'firebase-functions/params';
import { randomBytes } from 'node:crypto';
import { db, erro } from './contexto';

export const KMS_CHAVE = defineString('KMS_CHAVE', { default: '', description: 'projects/PROJETO/locations/southamerica-east1/keyRings/datacon/cryptoKeys/dados-clientes' });
let kms: KeyManagementServiceClient | null = null;
const cache = new Map<string, { k: Buffer; em: number }>();

export async function chaveDaEmpresa(tid: string): Promise<Buffer> {
  return envelope(tid, db.collection('tenants').doc(tid).collection('meta').doc('chave'), tid);
}
/** Chave da própria plataforma (segredos de integração da plataforma). Separada das chaves das empresas. */
export async function chaveDaPlataforma(): Promise<Buffer> {
  return envelope('__plataforma__', db.collection('plataforma').doc('chave'), 'DATACON-PLATAFORMA');
}

async function envelope(id: string, ref: FirebaseFirestore.DocumentReference, aadTxt: string): Promise<Buffer> {
  const tid = id;
  const c = cache.get(tid);
  if (c && Date.now() - c.em < 10 * 60e3) return c.k;
  const nome = KMS_CHAVE.value();
  if (!nome) throw erro('failed-precondition', 'A proteção de dados de clientes (Cloud KMS) ainda não foi configurada neste ambiente. Fale com o suporte DATACON.');
  kms ??= new KeyManagementServiceClient();
  const aad = Buffer.from(aadTxt);
  let s = await ref.get();
  if (!s.exists) {
    const dek = randomBytes(32);
    const [r] = await kms.encrypt({ name: nome, plaintext: dek, additionalAuthenticatedData: aad });
    try { await ref.create({ cifrada: Buffer.from(r.ciphertext as Uint8Array).toString('base64'), kms: nome, criadaEm: Date.now() }); }
    catch { /* outra chamada criou ao mesmo tempo: usa a que ficou gravada */ }
    s = await ref.get();
  }
  const [d] = await kms.decrypt({ name: String(s.get('kms')), ciphertext: Buffer.from(String(s.get('cifrada')), 'base64'), additionalAuthenticatedData: aad });
  const k = Buffer.from(d.plaintext as Uint8Array);
  cache.set(tid, { k, em: Date.now() });
  return k;
}
