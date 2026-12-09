/**
 * Ramos de negócio do DATACON (o sistema serve para todo comércio).
 * A empresa escolhe o ramo no cadastro (e pode trocar em Configurações). O ramo decide:
 *  - quais telas aparecem no menu (aparelhos com IMEI, grade, lotes, mesas e cozinha...);
 *  - os nomes usados nas telas (Produtos, Cardápio, Peças...);
 *  - os campos do cadastro do produto e as regras da venda (receita, venda por quilo, sem estoque...).
 * Mesmo arquivo no servidor e na tela (@nucleo/ramos).
 */
export const RAMOS = {
  CELULARES: { nome: 'Celulares e eletrônicos', produtos: 'Acessórios', produto: 'acessório', imei: true, capasPeliculas: true, garantias: true, grade: false, lotes: false, receita: false, restaurante: false, fracionado: false },
  ROUPAS: { nome: 'Roupas e calçados', produtos: 'Produtos e grade', produto: 'produto', imei: false, capasPeliculas: false, garantias: false, grade: true, lotes: false, receita: false, restaurante: false, fracionado: false },
  RESTAURANTE: { nome: 'Restaurantes e lanchonetes', produtos: 'Cardápio', produto: 'item do cardápio', imei: false, capasPeliculas: false, garantias: false, grade: false, lotes: false, receita: false, restaurante: true, fracionado: true },
  FARMACIA: { nome: 'Farmácias e drogarias', produtos: 'Produtos', produto: 'produto', imei: false, capasPeliculas: false, garantias: false, grade: false, lotes: true, receita: true, restaurante: false, fracionado: true },
  ACESSORIOS: { nome: 'Acessórios e presentes', produtos: 'Produtos', produto: 'produto', imei: false, capasPeliculas: false, garantias: true, grade: true, lotes: false, receita: false, restaurante: false, fracionado: false },
  GERAL: { nome: 'Comércio em geral', produtos: 'Produtos', produto: 'produto', imei: false, capasPeliculas: false, garantias: false, grade: true, lotes: true, receita: false, restaurante: false, fracionado: true },
} as const;
export type Ramo = keyof typeof RAMOS;
export type PerfilRamo = (typeof RAMOS)[Ramo];

/** Empresas antigas (sem ramo) continuam como lojas de celulares. */
export const ramoDe = (r: unknown): Ramo => (typeof r === 'string' && r in RAMOS ? (r as Ramo) : 'CELULARES');
export const perfilRamo = (r: unknown): PerfilRamo => RAMOS[ramoDe(r)];

/** Unidades de venda. As fracionadas aceitam casas decimais (até 3). */
export const UNIDADES: Record<string, { nome: string; fracionada: boolean }> = {
  UN: { nome: 'Unidade', fracionada: false }, PC: { nome: 'Peça', fracionada: false }, PAR: { nome: 'Par', fracionada: false },
  CX: { nome: 'Caixa', fracionada: false }, PCT: { nome: 'Pacote', fracionada: false }, FR: { nome: 'Frasco', fracionada: false },
  KG: { nome: 'Quilo', fracionada: true }, G: { nome: 'Grama', fracionada: false }, L: { nome: 'Litro', fracionada: true }, ML: { nome: 'Mililitro', fracionada: false },
  M: { nome: 'Metro', fracionada: true }, PORCAO: { nome: 'Porção', fracionada: false },
};
export const unidadeDe = (u: unknown) => (typeof u === 'string' && u in UNIDADES ? u : 'UN');
export const fracionada = (u: unknown) => UNIDADES[unidadeDe(u)].fracionada;
/** Quantidade válida para a unidade: inteira, ou até 3 casas nas fracionadas. */
export function qtdValida(q: unknown, unidade: unknown, max = 100000): number {
  const n = Number(q); if (!Number.isFinite(n)) return 0;
  const v = fracionada(unidade) ? Math.round(n * 1000) / 1000 : Math.floor(n);
  return v > 0 && v <= max ? v : 0;
}
export const arred3 = (n: number) => Math.round(n * 1000) / 1000;

/** Tamanhos prontos para a grade (o lojista pode digitar outros). */
export const GRADES_PADRAO: Record<string, string[]> = {
  'Roupas (letras)': ['PP', 'P', 'M', 'G', 'GG', 'XG'],
  'Roupas (números)': ['34', '36', '38', '40', '42', '44', '46', '48'],
  'Calçados': ['33', '34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44'],
  'Infantil': ['RN', 'P', 'M', 'G', '1', '2', '3', '4', '6', '8', '10', '12', '14'],
  'Tamanho único': ['U'],
};

/** Receita de medicamento controlado (farmácia): dados mínimos guardados na venda. */
export function receitaValida(r: any): { ok: boolean; erro?: string; dados?: any } {
  const t = (s: unknown, n: number) => String(s ?? '').trim().slice(0, n);
  const d = { paciente: t(r?.paciente, 120), prescritor: t(r?.prescritor, 120), registro: t(r?.registro, 30).toUpperCase(), uf: t(r?.uf, 2).toUpperCase(), numero: t(r?.numero, 40), data: t(r?.data, 10), tipo: t(r?.tipo, 40) };
  if (d.paciente.split(' ').length < 2) return { ok: false, erro: 'Informe o nome completo do paciente da receita.' };
  if (d.prescritor.length < 3) return { ok: false, erro: 'Informe o nome do prescritor (médico ou dentista).' };
  if (!/^[A-Z]{2,5}\s*\d{2,10}$/.test(d.registro.replace(/[-./]/g, '')) && !/^\d{2,10}$/.test(d.registro)) return { ok: false, erro: 'Informe o registro do prescritor (ex.: CRM 12345).' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data)) return { ok: false, erro: 'Informe a data da receita.' };
  const dias = (Date.now() - new Date(d.data + 'T12:00:00Z').getTime()) / 864e5;
  if (dias < -1) return { ok: false, erro: 'A data da receita não pode ser no futuro.' };
  if (dias > 30) return { ok: false, erro: 'Receita com mais de 30 dias: confira a validade antes de vender.' };
  return { ok: true, dados: d };
}
