/**
 * Montagem da NFC-e (modelo 65) no formato da API do provedor Focus NFe (v2). Os dados tributários (NCM, CFOP,
 * situação tributária) vêm da configuração fiscal da empresa e do cadastro do produto: confirmar com o contador.
 */
import { r2 } from './vendas';
import { cnpjValido, soDigitos } from './valida';

export interface ConfigFiscal {
  regime: 'SIMPLES' | 'NORMAL'; cfopPadrao: string; csosnPadrao?: string; cstIcmsPadrao?: string; aliquotaIcms?: number;
  pisCst?: string; cofinsCst?: string; ncm: { APARELHO: string; CAPA: string; PELICULA: string; OUTRO: string }; origem?: string;
}
const FORMA: Record<string, string> = { DINHEIRO: '01', CREDITO: '03', DEBITO: '04', PIX: '17', FINANCIAMENTO: '99', CREDITO_TROCA: '99', CASHBACK: '05' };

export function montarNfce(v: any, cnpjEmitente: string, cfg: ConfigFiscal, fiscalItens: Record<string, { ncm?: string; cfop?: string; cest?: string; tipo?: string }>, cpfDestinatario?: string | null) {
  const itens = v.itens.map((i: any, n: number) => {
    const fx = fiscalItens[i.itemId] || {}, t0 = i.itemTipo === 'APARELHO' ? 'APARELHO' : fx.tipo || 'OUTRO', tipo = (['APARELHO', 'CAPA', 'PELICULA'].includes(t0) ? t0 : 'OUTRO') as keyof ConfigFiscal['ncm'];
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
  // 13/12: o CNPJ vem primeiro (é o que mais falta) e cada mensagem diz onde o administrador corrige
  if (!/^\d{14}$/.test(n.cnpj_emitente)) return 'A loja da venda não tem CNPJ cadastrado. O administrador da empresa preenche no menu Lojas: abra a loja, toque em Alterar e informe o CNPJ.';
  for (const i of n.items) {
    const nome = String(i.descricao || '').replace(/ IMEI \d+$/, '').slice(0, 40);
    if (!/^\d{8}$/.test(i.codigo_ncm)) return `Item ${i.numero_item} (${nome}): falta o NCM. O administrador preenche em Configurações > Nota fiscal, no NCM do tipo do produto (aparelhos, capas, películas ou outros acessórios).`;
    if (!/^\d{4}$/.test(i.cfop)) return `Item ${i.numero_item} (${nome}): CFOP inválido. Confira o CFOP padrão em Configurações > Nota fiscal.`;
  }
  if (!n.formas_pagamento.length) return 'Venda sem pagamento confirmado.';
  return null;
}

export const fmtCnpj = (c: string) => soDigitos(c).replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
/**
 * 13/12: qual CNPJ emite a nota. Vale o CNPJ da loja; sem ele, o CNPJ da empresa (o do cadastro na contratação) quando a
 * empresa tem uma loja ativa só, porque então a loja é a própria empresa. Com várias lojas, cada filial tem o próprio CNPJ:
 * o sistema não escolhe por ela e diz qual loja precisa do CNPJ e onde preencher, já mostrando o CNPJ da empresa para a matriz.
 */
export function cnpjEmitenteDe(loja: { nome?: string; cnpj?: string | null }, lojasAtivas: number, cnpjEmpresa?: string | null): { cnpj: string | null; origem: 'LOJA' | 'EMPRESA' | null; problema: string | null } {
  const daLoja = soDigitos(loja.cnpj), daEmpresa = soDigitos(cnpjEmpresa), nome = String(loja.nome || 'da venda').slice(0, 60);
  if (cnpjValido(daLoja)) return { cnpj: daLoja, origem: 'LOJA', problema: null };
  if (cnpjValido(daEmpresa) && lojasAtivas <= 1) return { cnpj: daEmpresa, origem: 'EMPRESA', problema: null };
  const onde = `O administrador da empresa preenche no menu Lojas: abra a loja ${nome}, toque em Alterar e informe o CNPJ.`;
  if (daLoja) return { cnpj: null, origem: null, problema: `O CNPJ cadastrado na loja ${nome} não é válido. ${onde}` };
  return { cnpj: null, origem: null, problema: `A loja ${nome} não tem CNPJ cadastrado e a empresa tem mais de uma loja, então cada loja emite com o próprio CNPJ. ${onde}${cnpjValido(daEmpresa) ? ` Se esta loja for a matriz, use o CNPJ da empresa: ${fmtCnpj(daEmpresa)}.` : ''}` };
}
