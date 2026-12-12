/** Regras puras de vendas (itens 11 a 13): totais, descontos, pagamento e situações da ordem. */

export const FORMAS = { DINHEIRO: 'Dinheiro', PIX: 'PIX', DEBITO: 'Cartão de débito', CREDITO: 'Cartão de crédito', FINANCIAMENTO: 'Financeira', CREDITO_TROCA: 'Crédito de troca', CASHBACK: 'Cashback' } as const;
export type Forma = keyof typeof FORMAS;

export const STATUS_VENDA: Record<string, { rotulo: string; aberta: boolean }> = {
  ORCAMENTO: { rotulo: 'Orçamento', aberta: true },
  ORCAMENTO_VENCIDO: { rotulo: 'Orçamento vencido', aberta: false },
  DESCONTO_PENDENTE: { rotulo: 'Desconto aguardando autorização', aberta: true },
  AGUARDANDO_PAGAMENTO: { rotulo: 'Aguardando pagamento', aberta: true },
  RESERVA_VENCIDA: { rotulo: 'Reserva vencida', aberta: true },
  PAGA: { rotulo: 'Paga', aberta: false },
  PERDIDA: { rotulo: 'Venda perdida', aberta: false },
  CANCELADA: { rotulo: 'Cancelada', aberta: false },
  DEVOLVIDA: { rotulo: 'Devolvida', aberta: false },
  DEVOLVIDA_PARCIAL: { rotulo: 'Devolvida em parte', aberta: false },
};
/** Situações em que os produtos ficam reservados para a ordem. */
export const RESERVAM = ['DESCONTO_PENDENTE', 'AGUARDANDO_PAGAMENTO'];

export const r2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

export interface ItemVenda { precoUnit: number; qtd: number; desconto?: number }
/** Totais da ordem. Desconto por item em reais; desconto geral em reais aplicado sobre o subtotal. */
export function totais(itens: ItemVenda[], descontoGeral = 0) {
  const subtotal = r2(itens.reduce((s, i) => s + i.precoUnit * i.qtd, 0));
  const descItens = r2(itens.reduce((s, i) => s + Math.max(0, i.desconto || 0), 0));
  const descontoTotal = r2(Math.min(subtotal, descItens + Math.max(0, descontoGeral)));
  const total = r2(subtotal - descontoTotal);
  return { subtotal, descontoTotal, total, descontoPct: subtotal ? r2((descontoTotal / subtotal) * 100) : 0 };
}

/** Limite de desconto do perfil (administrador sem limite). */
export function limiteDesconto(papel: string, cfg: { descontoMaxVendedorPct?: number; descontoMaxGerentePct?: number }) {
  if (papel === 'ADMIN') return 100;
  if (papel === 'GERENTE') return Number(cfg.descontoMaxGerentePct) || 0;
  return Number(cfg.descontoMaxVendedorPct) || 0;
}

export interface Pagamento { forma: string; valor: number; parcelas?: number }
/** Confere o plano de pagamento: formas válidas, parcelas no limite e soma igual ao total. */
export function validarPagamentos(p: Pagamento[], total: number, parcelasMax: number): string | null {
  if (!p.length) return 'Escolha a forma de pagamento.';
  for (const x of p) {
    if (!(x.forma in FORMAS) || x.forma === 'CREDITO_TROCA') return 'Forma de pagamento inválida.';
    if (!(x.valor > 0)) return 'Valor de pagamento inválido.';
    const n = x.parcelas || 1;
    if (!Number.isInteger(n) || n < 1 || n > (x.forma === 'CREDITO' ? parcelasMax : x.forma === 'FINANCIAMENTO' ? 48 : 1)) return x.forma === 'CREDITO' ? `Parcelamento no cartão até ${parcelasMax}x.` : 'Quantidade de parcelas inválida.';
  }
  if (Math.abs(r2(p.reduce((s, x) => s + x.valor, 0)) - r2(total)) > 0.009) return 'A soma dos pagamentos precisa ser igual ao total da venda.';
  return null;
}

export const cpfMascarado = (cpf: string) => { const d = String(cpf || '').replace(/\D/g, ''); return d.length === 11 ? `***.${d.slice(3, 6)}.***-${d.slice(9)}` : ''; };

/** Cancelamento administrativo (item 6): só ordem aberta, sem pagamento confirmado e sem documento fiscal autorizado. */
export function elegivelCancelamentoAdm(v: { status: string; pagamentosConfirmados?: number; notaFiscal?: unknown }): string | null {
  if (!STATUS_VENDA[v.status]?.aberta) return 'A ordem não está aberta.';
  if ((v.pagamentosConfirmados || 0) > 0) return 'A ordem tem pagamento confirmado: o cancelamento segue as regras de estorno da empresa.';
  if (v.notaFiscal) return 'A ordem tem documento fiscal autorizado: siga a legislação fiscal para cancelamento.';
  return null;
}
