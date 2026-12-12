/**
 * Cashback da loja (novidade 19). Cada empresa liga ou desliga, escolhe o percentual e em quantos dias o saldo vence
 * sem compra. O cliente ganha na venda paga (só sobre o que pagou em dinheiro, PIX, cartão ou financeira) e usa o saldo
 * como forma de pagamento no caixa. O saldo fica no cadastro do cliente, na própria empresa.
 */
const r2c = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
export const FORMAS_SEM_CASHBACK = ['CREDITO_TROCA', 'CASHBACK'];

/** Configuração saneada: desligado por padrão, de 0 a 10%, vence de 30 a 730 dias sem compra (padrão 180). */
export function cfgFidelidade(cfg: any) {
  return {
    ativo: cfg?.fidelidadeAtivo === true,
    pct: Math.max(0, Math.min(10, r2c(cfg?.fidelidadePct))),
    validadeDias: Math.max(30, Math.min(730, Math.floor(Number(cfg?.fidelidadeValidadeDias) || 180))),
  };
}

/** Saldo que ainda vale: depois do prazo sem compra, o saldo vence e conta como zero. */
export function saldoValido(cliente: any, agoraMs: number): number {
  const s = r2c(cliente?.fidelidadeSaldo), exp = Number(cliente?.fidelidadeExpiraEm) || 0;
  return s > 0 && exp > agoraMs ? s : 0;
}

/** Cashback ganho numa venda paga: percentual sobre o que entrou de dinheiro de verdade (sem crédito de troca nem cashback). */
export function cashbackGanho(pagamentos: { forma: string; valor: number }[], pct: number): number {
  if (!(pct > 0)) return 0;
  const base = (pagamentos || []).filter((p) => !FORMAS_SEM_CASHBACK.includes(p.forma)).reduce((s, p) => s + (Number(p.valor) || 0), 0);
  return r2c((base * pct) / 100);
}
