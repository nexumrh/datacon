import { jsPDF } from 'jspdf';

const brl = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dt = (ms?: number | null) => (ms ? new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const FORMA: Record<string, string> = { DINHEIRO: 'Dinheiro', PIX: 'PIX', DEBITO: 'Débito', CREDITO: 'Crédito', FINANCIAMENTO: 'Financeira', CREDITO_TROCA: 'Crédito de troca' };

/** Orçamento ou pedido de venda em PDF (A4), com protocolo, itens, IMEIs, descontos e pagamento. */
export function pdfOrdem(v: any, empresa: string) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' }), W = 210, m = 16;
  let y = 18;
  const linha = () => { pdf.setDrawColor(220); pdf.line(m, y, W - m, y); y += 5; };
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15); pdf.text(empresa, m, y);
  pdf.setFontSize(11); pdf.text(v.tipo === 'ORCAMENTO' ? 'ORÇAMENTO' : v.status === 'PAGA' ? 'COMPROVANTE DE VENDA' : 'PEDIDO DE VENDA', W - m, y, { align: 'right' }); y += 6;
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

// ------------------------------------------------------------------ relatórios em PDF (imprimir ou salvar)
export type ColunaRel = { t: string; w: number; dir?: boolean };
/** Relatório em tabela (A4), com cabeçalho da empresa, filtros, linhas zebradas, resumo e numeração de páginas. */
export function pdfRelatorio(o: { empresa: string; titulo: string; sub?: string; colunas: ColunaRel[]; linhas: string[][]; resumo?: [string, string][]; deitado?: boolean; emitidoPor?: string }) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: o.deitado ? 'landscape' : 'portrait' });
  const W = o.deitado ? 297 : 210, H = o.deitado ? 210 : 297, m = 12, larg = W - 2 * m;
  const soma = o.colunas.reduce((s, c) => s + c.w, 0), xs: number[] = []; let acc = m;
  const ws = o.colunas.map((c) => (c.w / soma) * larg); ws.forEach((w) => { xs.push(acc); acc += w; });
  let y = 0;
  const cabecalho = (primeira: boolean) => {
    pdf.setFillColor(12, 27, 58); pdf.rect(0, 0, W, primeira ? 26 : 14, 'F'); pdf.setTextColor(255);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(primeira ? 14 : 10); pdf.text(o.titulo, m, primeira ? 11 : 9);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5); pdf.text(o.empresa, W - m, primeira ? 11 : 9, { align: 'right' });
    if (primeira) { if (o.sub) pdf.text(pdf.splitTextToSize(o.sub, larg - 60), m, 18); pdf.text(`Emitido em ${dt(Date.now())}${o.emitidoPor ? ' por ' + o.emitidoPor : ''}`, W - m, 18, { align: 'right' }); }
    pdf.setTextColor(0); y = primeira ? 33 : 21;
    if (primeira && o.resumo?.length) {
      const n = Math.min(o.resumo.length, o.deitado ? 6 : 4), bw = (larg - (n - 1) * 3) / n;
      o.resumo.forEach(([r, v], i) => { const bx = m + (i % n) * (bw + 3), by = y + Math.floor(i / n) * 17; pdf.setFillColor(240, 244, 250); pdf.roundedRect(bx, by, bw, 14, 2, 2, 'F'); pdf.setFontSize(7.5); pdf.setTextColor(90); pdf.text(r, bx + 3, by + 5); pdf.setTextColor(0); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10.5); pdf.text(v, bx + 3, by + 11); pdf.setFont('helvetica', 'normal'); });
      y += Math.ceil(o.resumo.length / n) * 17 + 3;
    }
    pdf.setFillColor(226, 232, 242); pdf.rect(m, y - 4.5, larg, 7, 'F'); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
    o.colunas.forEach((c, i) => pdf.text(c.t, c.dir ? xs[i] + ws[i] - 1.5 : xs[i] + 1.5, y, { align: c.dir ? 'right' : 'left' }));
    pdf.setFont('helvetica', 'normal'); y += 6;
  };
  cabecalho(true);
  if (!o.linhas.length) { pdf.setTextColor(120); pdf.text('Nenhum registro para os filtros escolhidos.', m, y + 2); pdf.setTextColor(0); }
  o.linhas.forEach((l, k) => {
    const partes = l.map((v, i) => pdf.splitTextToSize(String(v ?? ''), ws[i] - 3)), alt = Math.max(...partes.map((p) => p.length)) * 3.6 + 1.6;
    if (y + alt > H - 14) { pdf.addPage(); cabecalho(false); }
    if (k % 2) { pdf.setFillColor(248, 250, 253); pdf.rect(m, y - 3.6, larg, alt, 'F'); }
    partes.forEach((p, i) => pdf.text(p, o.colunas[i].dir ? xs[i] + ws[i] - 1.5 : xs[i] + 1.5, y, { align: o.colunas[i].dir ? 'right' : 'left' }));
    y += alt;
  });
  const n = pdf.getNumberOfPages();
  for (let i = 1; i <= n; i++) { pdf.setPage(i); pdf.setFontSize(7.5); pdf.setTextColor(120); pdf.text(`DATACON · ${o.titulo} · ${o.linhas.length} registro(s)`, m, H - 6); pdf.text(`Página ${i} de ${n}`, W - m, H - 6, { align: 'right' }); }
  return pdf;
}
/** Abre para imprimir ou baixa o PDF. */
export function entregarPdf(pdf: jsPDF, nome: string, modo: 'imprimir' | 'baixar') {
  if (modo === 'baixar') return pdf.save(`${nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '-').toLowerCase()}.pdf`);
  pdf.autoPrint(); window.open(URL.createObjectURL(pdf.output('blob')), '_blank');
}
