/** Senha do Minhas Metas: começa como 123456 (troca obrigatória no primeiro acesso) e fica guardada só como hash. */
import { pbkdf2Sync, randomBytes, timingSafeEqual } from 'node:crypto';

export const SENHA_PADRAO = '123456';
// senha guardada só como hash (PBKDF2-SHA256 com sal próprio)
const ITER = 20000;
export function hashSenha(senha: string, sal = randomBytes(16).toString('hex')) { return { sal, hash: pbkdf2Sync(senha, sal, ITER, 32, 'sha256').toString('hex') }; }
export function senhaConfere(senha: string, sal: string, hash: string) {
  if (!sal || !hash) return false;
  const a = Buffer.from(pbkdf2Sync(senha, sal, ITER, 32, 'sha256').toString('hex')), b = Buffer.from(String(hash));
  return a.length === b.length && timingSafeEqual(a, b);
}
/** Regras da senha criada pela pessoa: 6 a 64 caracteres, diferente da senha padrão e sem ser um número só repetido. */
export function senhaNovaOk(s: string): string | null {
  if (s.length < 6 || s.length > 64) return 'A senha nova precisa ter de 6 a 64 caracteres.';
  if (s === SENHA_PADRAO) return 'A senha nova não pode ser 123456. Crie uma senha sua.';
  if (/^(.)\1+$/.test(s) || ['123456', '1234567', '12345678', '654321', '000000', '111111', 'senha123'].includes(s.toLowerCase())) return 'Essa senha é fácil demais. Crie outra.';
  return null;
}

