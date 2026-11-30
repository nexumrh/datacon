/**
 * DATACON Intelligence — entendimento da pergunta (puro, testável). O motor é determinístico: a pergunta vira uma
 * intenção e um período; os números vêm de consultas fixas, feitas com as permissões e a empresa de quem pergunta.
 * Nenhuma intenção recebe empresa como parâmetro: não existe caminho para dados de outra empresa.
 */
export type Intencao =
  | 'VENDAS_LOJA' | 'VENDAS_VENDEDOR' | 'PRODUTOS' | 'METAS' | 'PARADOS' | 'RECEBIDO' | 'LUCRO' | 'REPOSICAO'
  | 'DIVERGENCIAS' | 'PENDENTES' | 'RESUMO' | 'PREVISAO' | 'ANOMALIAS' | 'ACAO_PROIBIDA' | 'OUTRA_EMPRESA' | 'AJUDA';

export const INTENCOES: Record<Intencao, string> = {
  VENDAS_LOJA: 'Vendas por loja', VENDAS_VENDEDOR: 'Vendas por vendedor', PRODUTOS: 'Produtos mais vendidos', METAS: 'Metas',
  PARADOS: 'Aparelhos parados', RECEBIDO: 'Valores recebidos', LUCRO: 'Lucro estimado', REPOSICAO: 'Sugestão de reposição',
  DIVERGENCIAS: 'Divergências de estoque', PENDENTES: 'Protocolos pendentes', RESUMO: 'Resumo e comparação de períodos',
  PREVISAO: 'Previsão de vendas', ANOMALIAS: 'Alertas e anomalias', ACAO_PROIBIDA: 'Ação que a IA não executa',
  OUTRA_EMPRESA: 'Dados de outra empresa', AJUDA: 'O que posso perguntar',
};

export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const REGRAS: [Intencao, RegExp][] = [
  // primeiro o que a IA nunca faz: pedidos de ação, mesmo educados
  ['ACAO_PROIBIDA', /^ (por favor )?((voce |vc )?(pode|poderia|consegue|conseguiria) |quero que (voce|vc) |preciso que (voce|vc) |favor )?(cancel(e|ar)|exclu(a|ir)|apag(ue|ar)|bloque(ie|ar)|desbloque(ie|ar)|estorn(e|ar)|aprov(e|ar)|reprov(e|ar)|alter(e|ar)|mud(e|ar)|transfir(a)|transferir|d(e|ar) baixa|baix(e|ar)|lanc(e|ar)|cri(e|ar)|cadastr(e|ar)|remov(a|er)|pag(ue|ar)|registr(e|ar)|emit(a|ir)|desconto)\b/],
  ['OUTRA_EMPRESA', /\b(outra empresa|outras empresas|concorrente|concorrencia|todas as empresas|empresa vizinha|outro tenant|outro cliente do datacon|demais empresas)\b/],
  ['ANOMALIAS', /\b(anomali|fraude|suspeit|alerta|irregular|estranh)/],
  ['DIVERGENCIAS', /\b(divergen|diferenca (no|de) estoque|falt(ou|ando) (no|do) estoque|sobr(a|ou) (no|de) estoque|inventario)/],
  ['REPOSICAO', /\b(reposicao|repor|reabastec|comprar mais|precis\w* (de )?(comprar|repor)|acaband|estoque baixo|estoque minimo|esgotad)/],
  ['PARADOS', /\b(parad|encalhad|sem giro|nao vend\w* ha|mais antig|idade do estoque)/],
  ['PENDENTES', /\b(pendente|pendencia|aguardando pagamento|em aberto|protocolos? abert|ordens? abert|nao pag|faltam? pagar|sem pagamento)/],
  ['RECEBIDO', /\b(recebid|recebemos|recebi|entrou no caixa|entrada de caixa|recebimento|quanto entrou|financeira|forma de pagamento|formas de pagamento|cartao|pix|dinheiro)/],
  ['LUCRO', /\b(lucro|margem|resultado|lucrativ|ganhamos|custo das mercadorias|cmv)/],
  ['PREVISAO', /\b(previs|projec|vai vender|vamos vender|tendencia|fechar o mes|estimativa de venda)/],
  ['METAS', /\b(meta|metas|bateu|bateram|atingiu|atingiram)/],
  ['PRODUTOS', /\b(produto|modelo|aparelho|capa|pelicula|acessorio)s? mais vendid|\bmais vendid|\bo que mais vende/],
  ['VENDAS_VENDEDOR', /\b(vendedor|vendedora|funcionario|quem vendeu|ranking|melhor vendedor)/],
  ['VENDAS_LOJA', /\b(loja|lojas|filial|filiais|unidade)\b.*\b(vend|fatur)|\b(vend|fatur)\w*\b.*\b(loja|lojas|filial|unidade)\b/],
  ['RESUMO', /\b(resumo|como (foi|foram|esta|estao)|compar|em relacao|versus|\bvs\b|relatorio|desempenho|faturamento|vendas)/],
  ['AJUDA', /\b(o que (voce|vc) (sabe|faz)|ajuda|como (te )?uso|exemplos?)\b/],
];

/** Intenção da pergunta (ou null: não entendi). */
export function interpretar(pergunta: string): Intencao | null {
  const q = ` ${norm(pergunta)} `;
  for (const [i, r] of REGRAS) if (r.test(q)) return i;
  return null;
}

export interface Periodo { de: number; ate: number; rotulo: string; chave: string }
const BR = 3 * 3600e3, DIA = 864e5;
const inicioDia = (ms: number) => { const d = new Date(ms - BR); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + BR; };

/** Período citado na pergunta, no fuso de Brasília. Sem período: o padrão da intenção. */
export function periodoDe(pergunta: string, agora: number, padrao: 'HOJE' | 'MES' | '30D' = 'MES'): Periodo {
  const q = norm(pergunta), hoje = inicioDia(agora), d = new Date(agora - BR);
  const mes = (y: number, m: number) => ({ de: Date.UTC(y, m, 1) + BR, ate: Date.UTC(y, m + 1, 1) + BR - 1 });
  let n: RegExpMatchArray | null;
  if (/\bontem\b/.test(q)) return { de: hoje - DIA, ate: hoje - 1, rotulo: 'ontem', chave: 'ONTEM' };
  if (/\bhoje\b|\bdo dia\b/.test(q)) return { de: hoje, ate: agora, rotulo: 'hoje', chave: 'HOJE' };
  if ((n = q.match(/ultim[oa]s? (\d{1,3}) dias?/))) { const k = Math.min(400, Number(n[1])); return { de: hoje - (k - 1) * DIA, ate: agora, rotulo: `últimos ${k} dias`, chave: `${k}D` }; }
  const dow = (d.getUTCDay() + 6) % 7, seg = hoje - dow * DIA;
  if (/semana passada|ultima semana/.test(q)) return { de: seg - 7 * DIA, ate: seg - 1, rotulo: 'semana passada', chave: 'SEMANA_PASSADA' };
  if (/\bsemana\b/.test(q)) return { de: seg, ate: agora, rotulo: 'esta semana', chave: 'SEMANA' };
  if (/mes passado|ultimo mes|mes anterior/.test(q)) { const p = mes(d.getUTCFullYear(), d.getUTCMonth() - 1); return { ...p, rotulo: 'mês passado', chave: 'MES_PASSADO' }; }
  if (/ano passado/.test(q)) return { de: Date.UTC(d.getUTCFullYear() - 1, 0, 1) + BR, ate: Date.UTC(d.getUTCFullYear(), 0, 1) + BR - 1, rotulo: 'ano passado', chave: 'ANO_PASSADO' };
  if (/\b(este ano|esse ano|no ano|do ano)\b/.test(q)) return { de: Date.UTC(d.getUTCFullYear(), 0, 1) + BR, ate: agora, rotulo: 'este ano', chave: 'ANO' };
  if (/\bmes\b/.test(q)) { const p = mes(d.getUTCFullYear(), d.getUTCMonth()); return { de: p.de, ate: agora, rotulo: 'este mês', chave: 'MES' }; }
  if (padrao === 'HOJE') return { de: hoje, ate: agora, rotulo: 'hoje', chave: 'HOJE' };
  if (padrao === '30D') return { de: hoje - 29 * DIA, ate: agora, rotulo: 'últimos 30 dias', chave: '30D' };
  const p = mes(d.getUTCFullYear(), d.getUTCMonth()); return { de: p.de, ate: agora, rotulo: 'este mês', chave: 'MES' };
}

/** Período anterior de mesma duração (para comparar). */
export const anterior = (p: Periodo): Periodo => ({ de: p.de - (p.ate - p.de) - 1, ate: p.de - 1, rotulo: 'período anterior', chave: 'ANTERIOR' });

export const SUGESTOES = [
  'Qual loja vendeu mais hoje?', 'Qual vendedor vendeu mais no mês?', 'Quais aparelhos estão parados?', 'Quanto foi recebido hoje por forma de pagamento?',
  'Qual o lucro estimado do mês?', 'Quais produtos precisam de reposição?', 'Existem divergências no estoque?', 'Quais protocolos estão pendentes?',
  'Compare esta semana com a semana passada', 'Qual a previsão de vendas do mês?', 'Quais os produtos mais vendidos nos últimos 30 dias?', 'Existe alguma atividade suspeita?',
];

const brl = (v: number) => 'R$ ' + (Number(v) || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const fmt = { brl, pct: (v: number) => `${(Number(v) || 0).toFixed(1).replace('.', ',')}%`, var: (v: number | null) => (v === null || v === undefined ? 'sem base de comparação' : `${v >= 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')}%`) };
