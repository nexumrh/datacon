/**
 * Contratação pelo site de vendas: regras puras (sem banco), testáveis.
 * 1. O cliente pede pelo site só com CNPJ, nome da empresa, telefone e e-mail (sem criar conta antes).
 * 2. Depois da aprovação, o acesso (e-mail, matrícula e senha provisória) vai só para o e-mail cadastrado.
 * 3. No primeiro acesso, o administrador cria a senha e informa nome, endereço, lojas e funcionários.
 */
import { randomInt } from 'crypto';
import { cnpjValido, cpfValido, emailValido, soDigitos, texto, UFS } from './valida';
import { ramoDe } from './ramos';

type Ok<T> = { ok: true; v: T } | { ok: false; msg: string };

/** Senha provisória de 8 caracteres, sem letras e números que se confundem (0/O, 1/l/I). */
export function senhaTemporaria(n = 8): string {
  const M = 'ABCDEFGHJKMNPQRSTUVWXYZ', m = 'abcdefghjkmnpqrstuvwxyz', N = '23456789', T = M + m + N;
  const c = [M[randomInt(M.length)], m[randomInt(m.length)], N[randomInt(N.length)]];
  while (c.length < Math.max(6, n)) c.push(T[randomInt(T.length)]);
  for (let i = c.length - 1; i > 0; i--) { const j = randomInt(i + 1); [c[i], c[j]] = [c[j], c[i]]; }
  return c.join('');
}

export type PedidoSite = { cnpj: string; empresa: string; telefone: string; email: string; plano: string; ramo: ReturnType<typeof ramoDe> };

export function validarContratacao(d: any): Ok<PedidoSite> {
  d = d || {};
  const v: PedidoSite = {
    cnpj: soDigitos(d.cnpj), empresa: texto(d.empresa, 150), telefone: soDigitos(d.telefone),
    email: String(d.email || '').trim().toLowerCase().slice(0, 150), plano: texto(d.plano, 40), ramo: ramoDe(d.ramo),
  };
  if (!cnpjValido(v.cnpj)) return { ok: false, msg: 'CNPJ inválido. Confira os 14 números.' };
  if (v.empresa.length < 2) return { ok: false, msg: 'Informe o nome da empresa.' };
  if (v.telefone.length < 10 || v.telefone.length > 13) return { ok: false, msg: 'Informe o telefone (WhatsApp) com DDD.' };
  if (!emailValido(v.email)) return { ok: false, msg: 'Informe um e-mail válido: é por ele que chega o acesso ao sistema.' };
  if (d.aceiteTermos !== true) return { ok: false, msg: 'É preciso aceitar os termos de uso e a política de privacidade.' };
  return { ok: true, v };
}

export type DadosPrimeiroAcesso = {
  nome: string; cpf: string; telefone: string;
  endereco: { cep: string; logradouro: string; numero: string; bairro: string; cidade: string; uf: string };
  qtdLojas: number; qtdFuncionarios: number; lojas: string[];
};

export const MAX_LOJAS_PRIMEIRO_ACESSO = 20;

export function validarPrimeiroAcesso(d: any): Ok<DadosPrimeiroAcesso> {
  d = d || {};
  const e = d.endereco || {};
  const qtdLojas = Math.floor(Number(d.qtdLojas) || 0), qtdFuncionarios = Math.floor(Number(d.qtdFuncionarios));
  const v: DadosPrimeiroAcesso = {
    nome: texto(d.nome, 120), cpf: soDigitos(d.cpf), telefone: soDigitos(d.telefone),
    endereco: { cep: soDigitos(e.cep).slice(0, 8), logradouro: texto(e.logradouro, 150), numero: texto(e.numero, 20), bairro: texto(e.bairro, 80), cidade: texto(e.cidade, 80), uf: texto(e.uf, 2).toUpperCase() },
    qtdLojas, qtdFuncionarios: Number.isFinite(qtdFuncionarios) ? qtdFuncionarios : -1,
    lojas: (Array.isArray(d.lojas) ? d.lojas : []).map((x: unknown) => texto(x, 100)),
  };
  if (v.nome.split(' ').filter(Boolean).length < 2) return { ok: false, msg: 'Informe o seu nome completo.' };
  if (v.cpf && !cpfValido(v.cpf)) return { ok: false, msg: 'CPF inválido.' };
  if (!v.endereco.logradouro || !v.endereco.cidade || !UFS.includes(v.endereco.uf)) return { ok: false, msg: 'Informe o endereço da empresa (rua, cidade e UF).' };
  if (v.qtdLojas < 1 || v.qtdLojas > 999) return { ok: false, msg: 'Informe quantas lojas a empresa tem.' };
  if (v.qtdFuncionarios < 0 || v.qtdFuncionarios > 9999) return { ok: false, msg: 'Informe quantos funcionários a empresa tem.' };
  // as lojas criadas agora (até 20); se mandar menos nomes que a quantidade, completa com Loja 1, Loja 2...
  const n = Math.min(v.qtdLojas, MAX_LOJAS_PRIMEIRO_ACESSO);
  v.lojas = Array.from({ length: n }, (_, i) => (v.lojas[i] && v.lojas[i].length >= 2 ? v.lojas[i] : `Loja ${i + 1}`));
  return { ok: true, v };
}

/** Como o acesso chegou ao cliente aprovado pelo site (nunca a senha). */
export type ComoAcesso = 'PROVISORIA' | 'SENHA_ATUAL' | 'LINK_SENHA' | 'NAO_ENVIADO';
