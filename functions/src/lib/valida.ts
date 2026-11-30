/** Validações e formatos comuns do DATACON (sem dependência do Firebase: testáveis isoladamente). */

export const soDigitos = (v: unknown): string => String(v ?? '').replace(/\D/g, '');

export function cpfValido(v: unknown): boolean {
  const c = soDigitos(v);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (base: string, peso: number) => {
    let s = 0;
    for (let i = 0; i < base.length; i++) s += Number(base[i]) * (peso - i);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(c.slice(0, 9), 10) === Number(c[9]) && dv(c.slice(0, 10), 11) === Number(c[10]);
}

export function cnpjValido(v: unknown): boolean {
  const c = soDigitos(v);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const dv = (base: string) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = base.split('').reduce((a, d, i) => a + Number(d) * pesos[i], 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(c.slice(0, 12)) === Number(c[12]) && dv(c.slice(0, 13)) === Number(c[13]);
}

export const emailValido = (v: unknown): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v ?? '').trim());

/** Login por CPF: o Firebase Authentication usa e-mail; o CPF vira um endereço técnico fixo, nunca exibido. */
export const DOMINIO_CPF = 'cpf.datacon.app';
export const emailDoCpf = (cpf: unknown): string => `${soDigitos(cpf)}@${DOMINIO_CPF}`;

/** Códigos sequenciais: APA-00001, CAP-00001, PEL-00001, TENANT-0001... */
export const codigo = (prefixo: string, n: number, largura = 5): string => `${prefixo}-${String(n).padStart(largura, '0')}`;

export const texto = (v: unknown, max = 200): string => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

export const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

/** Código da empresa mostrado às pessoas (o TENANT-0001 é interno): TENANT-0001 → 1001, TENANT-0042 → 1042. */
export const codigoEmpresa = (tid: string): string => { const n = Number(String(tid || '').split('-')[1]); return Number.isFinite(n) && n > 0 ? String(1000 + n) : String(tid || ''); };
