/**
 * Motivos e códigos de bloqueio (empresa, loja ou usuário). O código aparece na tela de quem foi bloqueado,
 * para a pessoa informar ao suporte: BLQ-<alvo><número>. Alvo: E = empresa, L = loja, U = usuário, V = vendas.
 */
export const MOTIVOS_BLOQUEIO: Record<string, { nome: string; n: number; texto: string }> = {
  FALTA_PAGAMENTO: { nome: 'Inadimplência', n: 101, texto: 'Há mensalidade do DATACON em aberto.' },
  FRAUDE: { nome: 'Suspeita de fraude', n: 102, texto: 'Bloqueio preventivo por suspeita de fraude.' },
  DESLIGADO: { nome: 'Desligado da empresa', n: 103, texto: 'O vínculo com a empresa foi encerrado.' },
  USO_INDEVIDO: { nome: 'Uso indevido', n: 104, texto: 'Uso do sistema fora das regras do contrato.' },
  PEDIDO_EMPRESA: { nome: 'Pedido da empresa', n: 105, texto: 'Bloqueio pedido pela própria empresa.' },
  SEGURANCA: { nome: 'Segurança', n: 106, texto: 'Bloqueio preventivo por segurança da conta.' },
  OUTRO: { nome: 'Outro motivo', n: 109, texto: 'Bloqueio administrativo.' },
};
export type AlvoBloqueio = 'E' | 'L' | 'U' | 'V';
export const categoriaBloqueio = (c: unknown) => (typeof c === 'string' && c in MOTIVOS_BLOQUEIO ? c : 'OUTRO');
export const codigoBloqueio = (alvo: AlvoBloqueio, cat: unknown) => `BLQ-${alvo}${MOTIVOS_BLOQUEIO[categoriaBloqueio(cat)].n}`;
