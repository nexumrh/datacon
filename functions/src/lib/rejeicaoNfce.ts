/** Motivos de rejeição mais comuns da SEFAZ em português simples. */
export function explicarRejeicao(m: string) {
  const x = m.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/ncm/.test(x)) return 'NCM do produto inválido ou faltando: corrija o NCM no cadastro do produto ou o NCM padrão em Configurações > Nota fiscal.';
  if (/inscricao estadual|\bie\b/.test(x)) return 'Inscrição estadual do emitente: confira o cadastro da empresa na Focus NFe.';
  if (/cnpj/.test(x)) return 'CNPJ do emitente: confira o CNPJ da loja (Lojas > Alterar) e o cadastro na Focus NFe.';
  if (/certificado/.test(x)) return 'Certificado digital A1 vencido ou não enviado: a empresa atualiza na Focus NFe.';
  if (/csc|token/.test(x)) return 'CSC (código de segurança do contribuinte) errado ou faltando: a empresa confere na Focus NFe.';
  if (/cfop/.test(x)) return 'CFOP inválido para a operação: confira o CFOP padrão em Configurações > Nota fiscal.';
  if (/duplicidade/.test(x)) return 'A SEFAZ já recebeu esta nota (duplicidade): consulte a nota antes de emitir de novo.';
  if (/cpf/.test(x)) return 'CPF do consumidor inválido: emita de novo sem CPF ou com o CPF certo.';
  if (/valor|total|soma/.test(x)) return 'Diferença nos valores da nota: confira descontos e itens da venda.';
  return 'Leia a mensagem da SEFAZ: ela diz o campo recusado.';
}
