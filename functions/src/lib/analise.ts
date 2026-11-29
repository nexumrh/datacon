/** Regras puras da Etapa 3: idade do estoque, divergências de inventário, reposição e fluxo de transferência. */

export const DIA = 864e5;
export type FaixaIdade = 'RECENTE' | 'INTERMEDIARIO' | 'ANTIGO' | 'PARADO';
export const NOME_FAIXA: Record<FaixaIdade, string> = { RECENTE: 'Recente (até 30 dias)', INTERMEDIARIO: 'Intermediário (31 a 60 dias)', ANTIGO: 'Antigo (61 a 90 dias)', PARADO: 'Parado (mais de 90 dias)' };
export const ALERTAS_DIAS = [30, 60, 90] as const;

export const diasDesde = (ms: number, agora = Date.now()) => Math.max(0, Math.floor((agora - ms) / DIA));
export function faixaIdade(dias: number): FaixaIdade {
  if (dias <= 30) return 'RECENTE';
  if (dias <= 60) return 'INTERMEDIARIO';
  if (dias <= 90) return 'ANTIGO';
  return 'PARADO';
}
/** Maior marco de alerta (30, 60 ou 90) já alcançado; 0 se nenhum. */
export const marcoAlerta = (dias: number) => [...ALERTAS_DIAS].reverse().find((m) => dias >= m) || 0;

/** Situações em que o aparelho deve estar fisicamente na loja (entram na contagem do inventário). */
export const STATUS_FISICOS = ['DISPONIVEL', 'RESERVADO', 'DANIFICADO'];

export interface ItemInventario { esperado: number; contado: number; itemTipo: 'APARELHO' | 'ACESSORIO'; naoEsperado?: boolean; danificado?: boolean }
export type Divergencia = 'OK' | 'FALTANTE' | 'EXCEDENTE' | 'NAO_ESPERADO' | 'DANIFICADO';

/** Situação de cada item na conferência (item 22). */
export function divergencia(i: ItemInventario): Divergencia {
  if (i.naoEsperado) return 'NAO_ESPERADO';
  if (i.contado < i.esperado) return 'FALTANTE';
  if (i.contado > i.esperado) return 'EXCEDENTE';
  if (i.danificado) return 'DANIFICADO';
  return 'OK';
}
export function resumoInventario(itens: ItemInventario[]) {
  const r: Record<Divergencia, number> = { OK: 0, FALTANTE: 0, EXCEDENTE: 0, NAO_ESPERADO: 0, DANIFICADO: 0 };
  let unidadesFaltantes = 0, unidadesExcedentes = 0;
  for (const i of itens) {
    const d = divergencia(i); r[d]++;
    if (i.contado < i.esperado) unidadesFaltantes += i.esperado - i.contado;
    if (i.contado > i.esperado) unidadesExcedentes += i.contado - i.esperado;
  }
  return { ...r, unidadesFaltantes, unidadesExcedentes, conferidos: itens.length };
}

/**
 * Sugestão de reposição (item 24) a partir das vendas do período:
 * média diária × dias de cobertura − saldo atual, arredondado para cima. Sem venda no período = sem sugestão.
 */
export function sugestaoReposicao(vendidos: number, diasPeriodo: number, saldo: number, diasCobertura: number) {
  if (!(vendidos > 0) || !(diasPeriodo > 0)) return { mediaDia: 0, necessario: 0, sugerido: 0 };
  const mediaDia = vendidos / diasPeriodo, necessario = Math.ceil(mediaDia * diasCobertura);
  return { mediaDia: Math.round(mediaDia * 100) / 100, necessario, sugerido: Math.max(0, necessario - Math.max(0, saldo)) };
}

/** Fluxo da transferência (item 23): solicitação → aprovação → separação → reserva → envio → recebimento → atualização. */
export const ETAPAS_TRANSFERENCIA = ['SOLICITACAO', 'APROVACAO', 'SEPARACAO', 'RESERVA', 'ENVIO', 'RECEBIMENTO', 'ATUALIZACAO_ESTOQUE'] as const;
export const NOME_ETAPA: Record<string, string> = { SOLICITACAO: 'Solicitação', APROVACAO: 'Aprovação', SEPARACAO: 'Separação', RESERVA: 'Reserva', ENVIO: 'Envio', RECEBIMENTO: 'Confirmação de recebimento', ATUALIZACAO_ESTOQUE: 'Atualização do estoque', RECUSA: 'Recusada', CANCELAMENTO: 'Cancelada' };
export const STATUS_TRANSF: Record<string, { rotulo: string; proximos: string[] }> = {
  SOLICITADA: { rotulo: 'Aguardando aprovação', proximos: ['APROVADA', 'RECUSADA', 'CANCELADA'] },
  APROVADA: { rotulo: 'Aprovada: aguardando separação', proximos: ['SEPARADA', 'CANCELADA'] },
  SEPARADA: { rotulo: 'Separada e reservada: aguardando envio', proximos: ['EM_TRANSITO', 'CANCELADA'] },
  EM_TRANSITO: { rotulo: 'Em trânsito', proximos: ['RECEBIDA'] },
  RECEBIDA: { rotulo: 'Recebida', proximos: [] },
  RECUSADA: { rotulo: 'Recusada', proximos: [] },
  CANCELADA: { rotulo: 'Cancelada', proximos: [] },
};
export const podeIr = (de: string, para: string) => STATUS_TRANSF[de]?.proximos.includes(para) ?? false;

/** Saldo disponível de um acessório na loja: o que está reservado (transferências) não pode sair. */
export const disponivel = (qtd: number, reservado: number) => Math.max(0, (qtd || 0) - (reservado || 0));
