/** Tipos da central de notificações (item 40). Os marcados como críticos não podem ser silenciados. */
export const TIPOS_AVISO: Record<string, { nome: string; critico?: boolean }> = {
  NOVA_VENDA: { nome: 'Nova venda' }, PAGAMENTO_CONFIRMADO: { nome: 'Pagamento confirmado' }, PAGAMENTO_PENDENTE: { nome: 'Pagamento pendente' },
  RESERVA_VENCIDA: { nome: 'Reserva vencida' }, DESCONTO: { nome: 'Desconto para autorizar' }, CANCELAMENTO: { nome: 'Venda cancelada' },
  CANCELAMENTO_SOLICITADO: { nome: 'Cancelamento solicitado', critico: true }, CANCELAMENTO_ADMINISTRATIVO: { nome: 'Cancelamento pela plataforma', critico: true },
  ESTORNO: { nome: 'Estorno' }, ESTOQUE_BAIXO: { nome: 'Estoque baixo' }, ESTOQUE_ESGOTADO: { nome: 'Estoque esgotado' },
  PRODUTO_PARADO: { nome: 'Produto parado' }, IDADE_ESTOQUE: { nome: 'Idade do estoque' },
  DIVERGENCIA_ESTOQUE: { nome: 'Divergência de estoque', critico: true }, DIVERGENCIA_CAIXA: { nome: 'Divergência de caixa', critico: true },
  TRANSFERENCIA: { nome: 'Transferência' }, COMPRA: { nome: 'Compras' },
  APROVACAO_USUARIO: { nome: 'Aprovação de cadastro' }, APROVACAO_CADASTRO: { nome: 'Cadastro da empresa' }, USUARIO_ATIVO: { nome: 'Acesso ativado' },
  CHAMADO_RESPONDIDO: { nome: 'Chamado respondido' }, META: { nome: 'Metas' }, META_ATINGIDA: { nome: 'Meta atingida' },
  COMISSAO: { nome: 'Comissões' }, CAMPANHA: { nome: 'Campanhas' }, ASSISTENCIA: { nome: 'Assistência técnica' },
  ASSISTENCIA_PRAZO: { nome: 'Prazo da assistência', critico: true }, GARANTIA_VENCENDO: { nome: 'Garantia vencendo' },
  RESUMO_DIARIO: { nome: 'Resumo diário' }, SITUACAO_EMPRESA: { nome: 'Situação da empresa', critico: true }, ATIVIDADE_SUSPEITA: { nome: 'Atividade suspeita', critico: true },
};
export const silenciaveis = (l: unknown): string[] => (Array.isArray(l) ? l : []).map(String).filter((t) => TIPOS_AVISO[t] && !TIPOS_AVISO[t].critico);
