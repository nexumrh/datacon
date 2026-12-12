/**
 * Montagem da NFC-e (modelo 65) no formato da API do provedor Focus NFe (v2). Os dados tributários (NCM, CFOP,
 * situação tributária) vêm da configuração fiscal da empresa e do cadastro do produto: confirmar com o contador.
 */
import { r2 } from './vendas';

export interface ConfigFiscal {
  regime: 'SIMPLES' | 'NORMAL'; cfopPadrao: string; csosnPadrao?: string; cstIcmsPadrao?: string; aliquotaIcms?: number;
  pisCst?: string; cofinsCst?: string; ncm: { APARELHO: string; CAPA: string; PELICULA: string; OUTRO: string }; origem?: string;
}
const FORMA: Record<string, string> = { DINHEIRO: '01', CREDITO: '03', DEBITO: '04', PIX: '17', FINANCIAMENTO: '99', CREDITO_TROCA: '99', CASHBACK: '05' };

export function montarNfce(v: any, cnpjEmitente: string, cfg: ConfigFiscal, fiscalItens: Record<string, { ncm?: string; cfop?: string; cest?: string; tipo?: string }>, cpfDestinatario?: string | null) {
  const itens = v.itens.map((i: any, n: number) => {
    const fx = fiscalItens[i.itemId] || {}, tipo = (i.itemTipo === 'APARELHO' ? 'APARELHO' : fx.tipo || 'OUTRO') as keyof ConfigFiscal['ncm'];
    const bruto = r2(i.precoUnit * i.qtd);
    // desconto do item + rateio do desconto geral, proporcional ao valor do item
    const rateio = v.descontoGeral ? r2((v.descontoGeral * (bruto - (i.desconto || 0))) / Math.max(0.01, v.subtotal - v.itens.reduce((s: number, x: any) => s + (x.desconto || 0), 0))) : 0;
    const item: Record<string, unknown> = {
      numero_item: n + 1, codigo_produto: i.codigo, descricao: (i.descricao + (i.imei ? ` IMEI ${i.imei}` : '')).slice(0, 120),
      codigo_ncm: (fx.ncm || cfg.ncm[tipo] || '').replace(/\D/g, ''), cfop: fx.cfop || cfg.cfopPadrao, unidade_comercial: 'UN', unidade_tributavel: 'UN',
      quantidade_comercial: i.qtd, quantidade_tributavel: i.qtd, valor_unitario_comercial: i.precoUnit, valor_unitario_tributavel: i.precoUnit,
      valor_bruto: bruto, valor_desconto: r2((i.desconto || 0) + rateio), icms_origem: cfg.origem ?? '0',
      pis_situacao_tributaria: cfg.pisCst || (cfg.regime === 'SIMPLES' ? '49' : '01'), cofins_situacao_tributaria: cfg.cofinsCst || (cfg.regime === 'SIMPLES' ? '49' : '01'),
    };
    if (fx.cest) item.cest = fx.cest;
    if (cfg.regime === 'SIMPLES') item.icms_situacao_tributaria = cfg.csosnPadrao || '102';
    else { item.icms_situacao_tributaria = cfg.cstIcmsPadrao || '00'; item.icms_modalidade_base_calculo = '3'; item.icms_base_calculo = r2(bruto - Number(item.valor_desconto)); item.icms_aliquota = cfg.aliquotaIcms || 0; item.icms_valor = r2(Number(item.icms_base_calculo) * (cfg.aliquotaIcms || 0) / 100); }
    return item;
  });
  // ajuste de centavos do rateio no último item, para o total bater com a venda
  const somaDesc = r2(itens.reduce((s: number, i: any) => s + i.valor_desconto, 0));
  if (itens.length && Math.abs(somaDesc - v.descontoTotal) >= 0.01) itens[itens.length - 1].valor_desconto = r2(itens[itens.length - 1].valor_desconto + v.descontoTotal - somaDesc);
  const pags = (v.pagamentos || []).map((p: any) => ({ forma_pagamento: FORMA[p.forma] || '99', valor_pagamento: p.valor, ...(['CREDITO', 'DEBITO'].includes(p.forma) ? { tipo_integracao: 2 } : {}), ...(FORMA[p.forma] === '99' ? { descricao_pagamento: p.forma === 'FINANCIAMENTO' ? `Financiamento ${p.parceiro || ''}`.trim() : 'Crédito de troca' } : {}) }));
  const troco = r2((v.pagamentos || []).reduce((s: number, p: any) => s + (p.troco || 0), 0));
  if (troco) { const d = pags.find((p: any) => p.forma_pagamento === '01'); if (d) d.valor_pagamento = r2(d.valor_pagamento + troco); }
  return {
    natureza_operacao: 'Venda ao consumidor', data_emissao: new Date().toISOString(), presenca_comprador: 1, consumidor_final: 1, modalidade_frete: 9, local_destino: 1,
    cnpj_emitente: cnpjEmitente.replace(/\D/g, ''), ...(cpfDestinatario ? { cpf_destinatario: cpfDestinatario.replace(/\D/g, '') } : {}),
    items: itens, formas_pagamento: pags, ...(troco ? { valor_troco: troco } : {}),
  };
}
export function validarNfce(n: any): string | null {
  for (const i of n.items) { if (!/^\d{8}$/.test(i.codigo_ncm)) return `Item ${i.numero_item}: NCM não configurado (8 dígitos).`; if (!/^\d{4}$/.test(i.cfop)) return `Item ${i.numero_item}: CFOP inválido.`; }
  if (!n.formas_pagamento.length) return 'Venda sem pagamento confirmado.';
  if (!/^\d{14}$/.test(n.cnpj_emitente)) return 'A loja não tem CNPJ de emitente configurado.';
  return null;
}
