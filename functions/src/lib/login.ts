/** Tipo do que a pessoa digitou no campo de entrada: e-mail, CPF, CNPJ da empresa (administrador) ou matrícula (M + 7 números, o M é opcional). */
import { cpfValido, cnpjValido, soDigitos } from './valida';

export type TipoLogin = { tipo: 'EMAIL' | 'CPF' | 'CNPJ' | 'MATRICULA' | 'INVALIDO'; valor: string };
const INVALIDO: TipoLogin = { tipo: 'INVALIDO', valor: '' };

export function tipoDeLogin(x: unknown): TipoLogin {
  const t = String(x ?? '').trim();
  if (!t) return INVALIDO;
  if (t.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? { tipo: 'EMAIL', valor: t.toLowerCase() } : INVALIDO;
  const dig = soDigitos(t);
  if (dig.length === 11) return cpfValido(dig) ? { tipo: 'CPF', valor: dig } : INVALIDO;
  if (dig.length === 14) return cnpjValido(dig) ? { tipo: 'CNPJ', valor: dig } : INVALIDO;
  if (/^m?[\d.\-\s]+$/i.test(t) && /^\d{7,8}$/.test(dig)) return { tipo: 'MATRICULA', valor: 'M' + dig };
  return INVALIDO;
}
