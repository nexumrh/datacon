import { jsPDF } from 'jspdf';

const brl = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dt = (ms?: number | null) => (ms ? new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const FORMA: Record<string, string> = { DINHEIRO: 'Dinheiro', PIX: 'PIX', DEBITO: 'Débito', CREDITO: 'Crédito', FINANCIAMENTO: 'Financiamento', CREDITO_TROCA: 'Crédito de troca' };

/** Orçamento ou pedido de venda em PDF (A4), com protocolo, itens, IMEIs, descontos e pagamento. */
export function pdfOrdem(v: any, empresa: string) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' }), W = 210, m = 16;
  let y = 18;
  const linha = () => { pdf.setDrawColor(220); pdf.line(m, y, W - m, y); y += 5; };
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15); pdf.text(empresa, m, y);
  pdf.setFontSize(11); pdf.text(v.tipo === 'ORCAMENTO' ? 'ORÇAMENTO' : 'PEDIDO DE VENDA', W - m, y, { align: 'right' }); y += 6;
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9);
  pdf.text(`${v.lojaNome}`, m, y); pdf.text(`Protocolo ${v.protocolo}`, W - m, y, { align: 'right' }); y += 4.5;
  pdf.text(`Emitido em ${dt(v.criadoEm)} · Vendedor: ${v.vendedorNome}`, m, y); if (v.validadeEm && v.tipo === 'ORCAMENTO') pdf.text(`Válido até ${dt(v.validadeEm).slice(0, 10)}`, W - m, y, { align: 'right' }); y += 6; linha();
  pdf.setFont('helvetica', 'bold'); pdf.text('Cliente', m, y); pdf.setFont('helvetica', 'normal'); pdf.text(`${v.clienteNome || 'Não identificado'}${v.clienteCpfMasc ? ' · CPF ' + v.clienteCpfMasc : ''}`, m + 18, y); y += 6; linha();
  pdf.setFont('helvetica', 'bold'); pdf.text('Código', m, y); pdf.text('Produto', m + 24, y); pdf.text('Qtd', 118, y); pdf.text('Unitário', 150, y, { align: 'right' }); pdf.text('Desconto', 172, y, { align: 'right' }); pdf.text('Total', W - m, y, { align: 'right' }); y += 5;
  pdf.setFont('helvetica', 'normal');
  for (const i of v.itens) {
    if (y > 260) { pdf.addPage(); y = 20; }
    pdf.text(i.codigo, m, y); const d = pdf.splitTextToSize(i.descricao, 74); pdf.text(d, m + 24, y);
    pdf.text(String(i.qtd), 118, y); pdf.text(brl(i.precoUnit), 150, y, { align: 'right' }); pdf.text(i.desconto ? brl(i.desconto) : '—', 172, y, { align: 'right' }); pdf.text(brl(i.total), W - m, y, { align: 'right' });
    y += 4.5 * d.length;
    if (i.imei) { pdf.setFontSize(8); pdf.setTextColor(90); pdf.text(`IMEI ${i.imei}${i.imei2 ? ' / ' + i.imei2 : ''}${i.serial ? ' · Serial ' + i.serial : ''}`, m + 24, y); pdf.setTextColor(0); pdf.setFontSize(9); y += 4.5; }
  }
  y += 2; linha();
  const tot = (t: string, val: string, b = false) => { pdf.setFont('helvetica', b ? 'bold' : 'normal'); pdf.text(t, 150, y, { align: 'right' }); pdf.text(val, W - m, y, { align: 'right' }); y += 5; };
  tot('Subtotal', brl(v.subtotal)); if (v.descontoTotal) tot(`Descontos (${String(v.descontoPct).replace('.', ',')}%)`, '- ' + brl(v.descontoTotal)); tot('Total', brl(v.total), true);
  y += 2; pdf.setFont('helvetica', 'bold'); pdf.text(v.pagamentos?.length ? 'Pagamentos confirmados' : 'Condição de pagamento', m, y); y += 5; pdf.setFont('helvetica', 'normal');
  for (const p of (v.pagamentos?.length ? v.pagamentos : v.pagamentosPrevistos || [])) { pdf.text(`${FORMA[p.forma] || p.forma}${p.parcelas > 1 ? ` em ${p.parcelas}x de ${brl(p.valor / p.parcelas)}` : ''}${p.parceiro ? ' · ' + p.parceiro : ''}: ${brl(p.valor)}${p.em ? ' · ' + dt(p.em) : ''}`, m, y); y += 4.5; }
  y += 6; pdf.setFontSize(8); pdf.setTextColor(90);
  pdf.text(pdf.splitTextToSize(v.tipo === 'ORCAMENTO' ? 'Orçamento sujeito à disponibilidade do estoque na data da compra. Preços válidos até a data indicada.' : 'A venda só é concluída após a confirmação do pagamento. Garantia conforme o Código de Defesa do Consumidor e a política da loja. Guarde este documento.', W - 2 * m), m, y);
  pdf.text(`DATACON · ${v.protocolo}`, W / 2, 290, { align: 'center' });
  return pdf;
}
