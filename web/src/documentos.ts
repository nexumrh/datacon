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

/** Termo de entrada na assistência (via do cliente e da loja) ou comprovante de entrega, conforme a situação. */
export function pdfAssistencia(a: any, empresa: string, tipo: 'ENTRADA' | 'ENTREGA') {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' }), W = 210, m = 16;
  let y = 18;
  const campo = (r: string, v: string) => { pdf.setFont('helvetica', 'bold'); pdf.text(r, m, y); pdf.setFont('helvetica', 'normal'); const t = pdf.splitTextToSize(v || '—', W - m * 2 - 42); pdf.text(t, m + 42, y); y += 4.8 * t.length + 1; };
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15); pdf.text(empresa, m, y);
  pdf.setFontSize(11); pdf.text(tipo === 'ENTRADA' ? 'TERMO DE ENTRADA NA ASSISTÊNCIA' : 'COMPROVANTE DE ENTREGA', W - m, y, { align: 'right' }); y += 6;
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9);
  pdf.text(a.lojaNome || '', m, y); pdf.text(`Nº ${a.codigo}`, W - m, y, { align: 'right' }); y += 4.5;
  pdf.text(`Aberta em ${dt(a.criadoEm)} por ${a.criadoPor}`, m, y); y += 8;
  pdf.setFontSize(10);
  campo('Cliente', `${a.cliente?.nome || 'Não identificado'}${a.cliente?.cpfMasc ? ' · CPF ' + a.cliente.cpfMasc : ''}${a.contato ? ' · contato ' + a.contato : ''}`);
  campo('Aparelho', a.aparelho?.descricao); campo('IMEI', a.aparelho?.imei); campo('Código', a.aparelho?.codigo);
  campo('Venda', a.venda ? `${a.venda.protocolo} em ${dt(a.venda.em).slice(0, 10)}${a.venda.notaFiscal?.numero ? ` · NFC-e ${a.venda.notaFiscal.numero}` : ''}` : '—');
  campo('Garantia', a.emGarantia ? `Em garantia até ${dt(a.garantiaAte).slice(0, 10)}` : `Fora da garantia${a.garantiaAte ? ` (venceu em ${dt(a.garantiaAte).slice(0, 10)})` : ''}`);
  campo('Defeito relatado', a.defeito); campo('Estado do aparelho', a.estado); campo('Acessórios entregues', (a.acessorios || []).join(', ') || 'Nenhum');
  if (tipo === 'ENTREGA') { campo('Situação', a.status === 'TROCA' ? 'Resolvido com troca do aparelho' : a.status === 'RECUSADA' ? 'Reparo recusado' : 'Reparo concluído'); campo('Laudo', a.laudo || '—'); }
  y += 4; pdf.setFontSize(8.5); pdf.setTextColor(70);
  const aviso = tipo === 'ENTRADA'
    ? `Prazo para a solução: até 30 dias a partir desta data (Código de Defesa do Consumidor, art. 18, §1º). Passado o prazo sem solução, o consumidor pode exigir a troca do produto, a devolução do valor pago ou o abatimento proporcional. O aparelho deve ser retirado com este termo. Faça cópia de segurança dos seus dados: a loja não se responsabiliza por dados, contas e senhas do aparelho.`
    : 'Declaro que recebi o aparelho descrito acima, conferi o funcionamento e os acessórios devolvidos.';
  const t = pdf.splitTextToSize(aviso, W - m * 2); pdf.text(t, m, y); y += 4 * t.length + 16; pdf.setTextColor(0); pdf.setFontSize(9);
  pdf.line(m, y, m + 75, y); pdf.line(W - m - 75, y, W - m, y); y += 4;
  pdf.text('Assinatura do cliente', m, y); pdf.text('Assinatura da loja', W - m - 75, y);
  pdf.setFontSize(8); pdf.setTextColor(90); pdf.text(`DATACON · ${a.codigo}`, W / 2, 290, { align: 'center' });
  return pdf;
}
