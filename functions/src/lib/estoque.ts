/** Regras puras do estoque (documento master, itens 14 a 21). Testáveis sem Firebase. */
import { soDigitos } from './valida';

/** IMEI: 15 dígitos com dígito verificador de Luhn. */
export function imeiValido(v: unknown): boolean {
  const d = soDigitos(v);
  if (d.length !== 15 || /^(\d)\1{14}$/.test(d)) return false;
  let s = 0;
  for (let i = 0; i < 15; i++) {
    let n = Number(d[i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    s += n;
  }
  return s % 10 === 0;
}

export const serialNormal = (v: unknown): string => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 40);

export const TIPOS_ACESSORIO = { CAPA: 'CAP', PELICULA: 'PEL', OUTRO: 'ACE' } as const;
export type TipoAcessorio = keyof typeof TIPOS_ACESSORIO;
export const PREFIXO_APARELHO = 'APA';

export const STATUS_APARELHO = ['DISPONIVEL', 'RESERVADO', 'VENDIDO', 'EM_TRANSFERENCIA', 'DANIFICADO', 'PERDIDO', 'EXTRAVIADO', 'ASSISTENCIA', 'DEVOLVIDO_FORNECEDOR'] as const;
export type StatusAparelho = (typeof STATUS_APARELHO)[number];

/**
 * Movimentações manuais de um aparelho (as de venda, reserva e transferência são feitas pelos módulos próprios).
 * de: estados de origem aceitos; para: estado final; aprovar: exige permissão de aprovação (ajuste autorizado, item 22).
 */
export const MOV_APARELHO: Record<string, { rotulo: string; de: StatusAparelho[]; para: StatusAparelho; aprovar?: boolean }> = {
  DANIFICADO: { rotulo: 'Registrar como danificado', de: ['DISPONIVEL', 'ASSISTENCIA'], para: 'DANIFICADO' },
  PERDIDO: { rotulo: 'Registrar como perdido', de: ['DISPONIVEL', 'DANIFICADO'], para: 'PERDIDO' },
  EXTRAVIADO: { rotulo: 'Registrar como extraviado', de: ['DISPONIVEL', 'DANIFICADO', 'EM_TRANSFERENCIA'], para: 'EXTRAVIADO' },
  ASSISTENCIA: { rotulo: 'Enviar para assistência', de: ['DISPONIVEL', 'DANIFICADO'], para: 'ASSISTENCIA' },
  RETORNO_ASSISTENCIA: { rotulo: 'Retorno da assistência', de: ['ASSISTENCIA'], para: 'DISPONIVEL' },
  DEVOLUCAO_FORNECEDOR: { rotulo: 'Devolver ao fornecedor', de: ['DISPONIVEL', 'DANIFICADO', 'ASSISTENCIA'], para: 'DEVOLVIDO_FORNECEDOR', aprovar: true },
  AJUSTE_DISPONIVEL: { rotulo: 'Ajuste autorizado: voltar a disponível', de: ['DANIFICADO', 'PERDIDO', 'EXTRAVIADO'], para: 'DISPONIVEL', aprovar: true },
};

/** Movimentações de acessórios (quantidade). sinal: +1 entra no saldo, -1 sai; AJUSTE aceita os dois e exige aprovação. */
export const MOV_ACESSORIO: Record<string, { rotulo: string; sinal: 1 | -1 | 0; aprovar?: boolean; documento?: boolean }> = {
  COMPRA: { rotulo: 'Entrada por compra', sinal: 1, documento: true },
  ENTRADA: { rotulo: 'Entrada (outras)', sinal: 1 },
  DEVOLUCAO: { rotulo: 'Devolução de cliente', sinal: 1 },
  SAIDA: { rotulo: 'Saída autorizada', sinal: -1 },
  DANIFICADO: { rotulo: 'Produto danificado', sinal: -1 },
  PERDIDO: { rotulo: 'Produto perdido', sinal: -1 },
  EXTRAVIADO: { rotulo: 'Produto extraviado', sinal: -1 },
  DEVOLUCAO_FORNECEDOR: { rotulo: 'Devolução ao fornecedor', sinal: -1, aprovar: true },
  AJUSTE: { rotulo: 'Ajuste autorizado', sinal: 0, aprovar: true },
};

/** Saldo depois de uma movimentação; null se ficaria negativo. */
export function novoSaldo(saldo: number, tipo: string, qtd: number): number | null {
  const m = MOV_ACESSORIO[tipo];
  // aceita quantidade fracionada (quilo, litro, metro) com até 3 casas
  if (!m || !Number.isFinite(qtd) || qtd === 0 || Math.abs(Math.round(qtd * 1000) - qtd * 1000) > 1e-6) return null;
  const delta = m.sinal === 0 ? qtd : m.sinal * Math.abs(qtd);
  const r = Math.round((saldo + delta) * 1000) / 1000;
  return r < 0 ? null : r;
}

/** Texto de busca: termos em minúsculas e sem acento, para pesquisar por nome, modelo, código, IMEI e serial. */
export function termosBusca(...partes: unknown[]): string {
  return partes.map((p) => String(p ?? '')).join(' ').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 500);
}
