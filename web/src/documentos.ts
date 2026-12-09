import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';

const brl = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dt = (ms?: number | null) => (ms ? new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const FORMA: Record<string, string> = { DINHEIRO: 'Dinheiro', PIX: 'PIX', DEBITO: 'Débito', CREDITO: 'Crédito', FINANCIAMENTO: 'Financeira', CREDITO_TROCA: 'Crédito de troca' };

/** Marca DATACON desenhada no PDF (vetor, sem imagem). */
export function marcaDatacon(pdf: jsPDF, x: number, y: number, t = 11, clara = false) {
  pdf.setFillColor(29, 78, 216); pdf.roundedRect(x, y, t, t, t * .22, t * .22, 'F');
  pdf.setDrawColor(255); pdf.setLineWidth(t * .075);
  const a = x + t * .28, b = y + t * .25, h = t * .5;
  pdf.line(a, b, a, b + h); pdf.line(a, b, a + t * .2, b); pdf.line(a, b + h, a + t * .2, b + h);
  pdf.circle(a + t * .2, b + h / 2, h / 2, 'S'); pdf.setFillColor(255, 255, 255); pdf.circle(x + t / 2, y + t / 2, t * .07, 'F');
  pdf.setFillColor(29, 78, 216); pdf.rect(a - t * .06, b - t * .06, t * .17, h + t * .12, 'F'); pdf.line(a, b, a, b + h);
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(t * 1.25); pdf.setTextColor(clara ? 255 : 11, clara ? 255 : 31, clara ? 255 : 58); pdf.text('DATACON', x + t + 2.5, y + t * .72); pdf.setTextColor(0);
}
/** QR Code desenhado no PDF (sem precisar de imagem). */
export function qrNoPdf(pdf: jsPDF, texto: string, x: number, y: number, tam: number) {
  const q: any = QRCode.create(texto, { errorCorrectionLevel: 'M' }), n = q.modules.size, c = tam / n;
  pdf.setFillColor(0, 0, 0); for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.modules.get(r, k)) pdf.rect(x + k * c, y + r * c, c + .02, c + .02, 'F');
}

/** Orçamento, pedido ou comprovante de venda em PDF (A4), no estilo de nota: emitente, cliente, itens, totais, pagamento e QR do protocolo. */
export function pdfOrdem(v: any, empresa: string) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' }), W = 210, m = 12, L = W - m * 2;
  const titulo = v.tipo === 'ORCAMENTO' ? 'ORÇAMENTO' : v.status === 'PAGA' ? 'COMPROVANTE DE VENDA' : v.status === 'CANCELADA' ? 'VENDA CANCELADA' : 'PEDIDO DE VENDA';
  // faixa do topo
  pdf.setFillColor(11, 31, 58); pdf.rect(0, 0, W, 30, 'F');
  marcaDatacon(pdf, m, 9.5, 11, true);
  pdf.setTextColor(200, 215, 240); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.text('Gestão empresarial', m + 13.5, 24);
  pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(13); pdf.text(titulo, W - m, 14, { align: 'right' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.text(`Nº ${v.protocolo}`, W - m, 20, { align: 'right' }); pdf.text(`Emissão ${dt(v.criadoEm)}`, W - m, 25, { align: 'right' }); pdf.setTextColor(0);
  let y = 36;
  const caixa = (x: number, yy: number, w: number, h: number, rot: string) => { pdf.setDrawColor(200, 208, 222); pdf.setLineWidth(.3); pdf.roundedRect(x, yy, w, h, 1.5, 1.5); pdf.setFillColor(244, 246, 250); pdf.roundedRect(x, yy, w, 5.5, 1.5, 1.5, 'F'); pdf.rect(x, yy + 3, w, 2.5, 'F'); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7); pdf.setTextColor(91, 101, 119); pdf.text(rot.toUpperCase(), x + 2.5, yy + 3.9); pdf.setTextColor(0); };
  // emitente e cliente
  caixa(m, y, L / 2 - 2, 24, 'Emitente'); caixa(m + L / 2 + 2, y, L / 2 - 2, 24, 'Cliente');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10.5); pdf.text(pdf.splitTextToSize(empresa, L / 2 - 8)[0], m + 3, y + 11);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5); pdf.text(`Loja: ${v.lojaNome || '—'}`, m + 3, y + 16); pdf.text(`Vendedor: ${v.vendedorNome || '—'}`, m + 3, y + 20.5);
  const cx = m + L / 2 + 5;
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10.5); pdf.text(pdf.splitTextToSize(v.clienteNome || 'Consumidor não identificado', L / 2 - 8)[0], cx, y + 11);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5); pdf.text(v.clienteCpfMasc ? `CPF ${v.clienteCpfMasc}` : 'CPF não informado', cx, y + 16);
  if (v.validadeEm && v.tipo === 'ORCAMENTO') pdf.text(`Válido até ${dt(v.validadeEm).slice(0, 10)}`, cx, y + 20.5); else if (v.comanda) pdf.text(`Comanda ${v.comanda.numero}${v.comanda.mesa ? ' · mesa ' + v.comanda.mesa : ''}`, cx, y + 20.5);
  y += 29;
  // itens
  const col = { cod: m + 2, desc: m + 26, qtd: 128, un: 152, desc2: 172, tot: W - m - 2 };
  pdf.setFillColor(11, 31, 58); pdf.roundedRect(m, y, L, 7, 1.2, 1.2, 'F'); pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
  pdf.text('CÓDIGO', col.cod, y + 4.7); pdf.text('DESCRIÇÃO DO PRODUTO', col.desc, y + 4.7); pdf.text('QTD', col.qtd, y + 4.7, { align: 'right' }); pdf.text('VL. UNIT.', col.un, y + 4.7, { align: 'right' }); pdf.text('DESC.', col.desc2, y + 4.7, { align: 'right' }); pdf.text('VL. TOTAL', col.tot, y + 4.7, { align: 'right' });
  pdf.setTextColor(0); y += 11; pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.8);
  v.itens.forEach((i: any, n: number) => {
    if (y > 250) { pdf.addPage(); y = 18; }
    const d = pdf.splitTextToSize(i.descricao || '', 92), alt = 4.4 * d.length + (i.imei ? 4 : 0) + 2;
    if (n % 2) { pdf.setFillColor(248, 250, 253); pdf.rect(m, y - 4, L, alt, 'F'); }
    pdf.setFont('courier', 'normal'); pdf.text(String(i.codigo || ''), col.cod, y); pdf.setFont('helvetica', 'normal');
    pdf.text(d, col.desc, y); pdf.text(`${i.qtd}${i.unidade && i.unidade !== 'UN' ? ' ' + i.unidade : ''}`, col.qtd, y, { align: 'right' }); pdf.text(brl(i.precoUnit), col.un, y, { align: 'right' });
    pdf.text(i.desconto ? brl(i.desconto) : '—', col.desc2, y, { align: 'right' }); pdf.setFont('helvetica', 'bold'); pdf.text(brl(i.total), col.tot, y, { align: 'right' }); pdf.setFont('helvetica', 'normal');
    y += 4.4 * d.length;
    if (i.imei) { pdf.setFontSize(7.5); pdf.setTextColor(91, 101, 119); pdf.text(`IMEI ${i.imei}${i.imei2 ? ' / ' + i.imei2 : ''}${i.serial ? ' · Serial ' + i.serial : ''}`, col.desc, y); pdf.setTextColor(0); pdf.setFontSize(8.8); y += 4; }
    y += 2;
  });
  pdf.setDrawColor(200, 208, 222); pdf.line(m, y, W - m, y); y += 5;
  // pagamento (esquerda) e totais (direita)
  const yTot = y, wTot = 70, xTot = W - m - wTot;
  caixa(xTot, y, wTot, v.descontoTotal ? 30 : 24, 'Totais');
  const tot = (t: string, val: string, yy: number, b = false) => { pdf.setFont('helvetica', b ? 'bold' : 'normal'); pdf.setFontSize(b ? 11 : 8.8); pdf.text(t, xTot + 3, yy); pdf.text(val, W - m - 3, yy, { align: 'right' }); };
  let ty = y + 11; tot('Subtotal', brl(v.subtotal), ty); ty += 5;
  if (v.descontoTotal) { tot(`Descontos (${String(v.descontoPct).replace('.', ',')}%)`, '- ' + brl(v.descontoTotal), ty); ty += 6; }
  pdf.setFillColor(238, 243, 255); pdf.rect(xTot + .3, ty - 4.2, wTot - .6, 7, 'F'); tot('TOTAL', brl(v.total), ty + 1, true);
  const pags = v.pagamentos?.length ? v.pagamentos : v.pagamentosPrevistos || [];
  caixa(m, y, L - wTot - 4, Math.max(24, 10 + pags.length * 4.6), v.pagamentos?.length ? 'Pagamento confirmado' : 'Forma de pagamento');
  let py = y + 11; pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.8);
  if (!pags.length) pdf.text('A combinar no caixa', m + 3, py);
  for (const p of pags) { pdf.text(`${FORMA[p.forma] || p.forma}${p.parcelas > 1 ? ` em ${p.parcelas}x de ${brl(p.valor / p.parcelas)}` : ''}${p.parceiro ? ' · ' + p.parceiro : ''}`, m + 3, py); pdf.text(brl(p.valor), m + L - wTot - 7, py, { align: 'right' }); py += 4.6; }
  y = Math.max(yTot + (v.descontoTotal ? 30 : 24), py) + 7;
  // QR e observações
  qrNoPdf(pdf, `DATACON|${v.protocolo}|${v.total}`, m, y, 24);
  pdf.setFontSize(8); pdf.setTextColor(91, 101, 119);
  const obs = v.tipo === 'ORCAMENTO' ? 'Orçamento sujeito à disponibilidade do estoque na data da compra. Preços válidos até a data indicada.'
    : 'A venda só é concluída após a confirmação do pagamento. Garantia conforme o Código de Defesa do Consumidor e a política da loja. Guarde este documento: o QR Code identifica a venda.';
  pdf.text(pdf.splitTextToSize(obs, L - 30), m + 28, y + 4);
  pdf.text(`Protocolo ${v.protocolo}`, m + 28, y + 16); pdf.text('Documento auxiliar de venda, sem valor fiscal. A nota fiscal, quando emitida, é entregue à parte.', m + 28, y + 20);
  pdf.setTextColor(0);
  pdf.setDrawColor(200, 208, 222); pdf.line(m, 284, W - m, 284); pdf.setFontSize(7.5); pdf.setTextColor(120);
  pdf.text(`Emitido pelo DATACON · ${v.protocolo}`, m, 289); pdf.text(new Date().toLocaleString('pt-BR'), W - m, 289, { align: 'right' }); pdf.setTextColor(0);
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

export const TEXTO_GARANTIA_PADRAO = 'A {loja} garante os produtos descritos acima contra defeitos de fabricação pelos prazos indicados em cada item, contados da data da compra: garantia da loja e garantia do fabricante. A garantia não cobre danos causados por queda, impacto, contato com líquidos ou umidade, oxidação, mau uso, instalação de programas não oficiais, violação do lacre ou reparo feito por terceiros. Para acionar a garantia, apresente este certificado, o comprovante da compra e o produto com os seus acessórios. A garantia legal do Código de Defesa do Consumidor é respeitada em qualquer caso.';
const somaDias = (ms: number, d: number) => new Date(ms + d * 864e5).toLocaleDateString('pt-BR');

/** Certificado de garantia da venda, com a logo e o texto definidos pela loja, e os prazos da loja e do fabricante por item. */
export function pdfGuiaGarantia(v: any, empresa: string, g: any = {}) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' }), W = 210, m = 14, L = W - m * 2, compra = v.pagoEm || v.criadoEm;
  const dias = (i: any) => i.itemTipo === 'APARELHO' ? [Number(g.diasLojaAparelho ?? 90), Number(g.diasFabricanteAparelho ?? 365)] : [Number(g.diasLojaAcessorio ?? 90), Number(g.diasFabricanteAcessorio ?? 0)];
  // moldura
  pdf.setDrawColor(29, 78, 216); pdf.setLineWidth(.8); pdf.roundedRect(7, 7, W - 14, 283, 3, 3); pdf.setLineWidth(.2); pdf.roundedRect(9, 9, W - 18, 279, 2.5, 2.5);
  let y = 20;
  if (g.logo) { try { const p = pdf.getImageProperties(g.logo), h = 22, w = Math.min(60, (p.width / p.height) * h); pdf.addImage(g.logo, m + 2, y - 4, w, h); } catch { /* logo inválida */ } }
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15); pdf.text(empresa, W - m - 2, y + 2, { align: 'right' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(91, 101, 119); pdf.text(v.lojaNome || '', W - m - 2, y + 8, { align: 'right' }); pdf.setTextColor(0);
  y += 26;
  pdf.setFillColor(11, 31, 58); pdf.roundedRect(m, y, L, 13, 2, 2, 'F'); pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14);
  pdf.text(String(g.titulo || 'Certificado de garantia').toUpperCase(), W / 2, y + 8.6, { align: 'center' }); pdf.setTextColor(0); y += 20;
  const campo = (r: string, val: string, x: number, w: number) => { pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(91, 101, 119); pdf.text(r.toUpperCase(), x, y); pdf.setTextColor(0); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10); pdf.text(pdf.splitTextToSize(val || '—', w)[0], x, y + 5); };
  campo('Cliente', v.clienteNome || 'Consumidor', m, 80); campo('CPF', v.clienteCpfMasc || '—', m + 86, 40); campo('Data da compra', new Date(compra).toLocaleDateString('pt-BR'), m + 130, 50); y += 12;
  campo('Venda', v.protocolo, m, 80); campo('Vendedor', v.vendedorNome || '—', m + 86, 40); campo('Nota fiscal', v.notaFiscal?.numero ? `NFC-e ${v.notaFiscal.numero}` : '—', m + 130, 50); y += 14;
  // itens
  pdf.setFillColor(238, 243, 255); pdf.rect(m, y, L, 8, 'F'); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
  pdf.text('PRODUTO', m + 2, y + 5.3); pdf.text('GARANTIA DA LOJA', 128, y + 5.3, { align: 'center' }); pdf.text('GARANTIA DO FABRICANTE', 172, y + 5.3, { align: 'center' }); y += 13;
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9);
  for (const i of v.itens || []) {
    if (i.semEstoque) continue;
    const [dl, df] = dias(i), d = pdf.splitTextToSize(`${i.qtd > 1 ? i.qtd + 'x ' : ''}${i.descricao}`, 88);
    pdf.setFont('helvetica', 'bold'); pdf.text(d, m + 2, y); pdf.setFont('helvetica', 'normal');
    pdf.text(dl ? `${dl} dias · até ${somaDias(compra, dl)}` : 'Sem garantia da loja', 128, y, { align: 'center' });
    pdf.text(df ? `${df} dias · até ${somaDias(compra, df)}` : 'Conforme o fabricante', 172, y, { align: 'center' });
    y += 4.5 * d.length;
    if (i.imei) { pdf.setFontSize(7.8); pdf.setTextColor(91, 101, 119); pdf.text(`IMEI ${i.imei}${i.serial ? ' · Serial ' + i.serial : ''} · ${i.codigo}`, m + 2, y); pdf.setTextColor(0); pdf.setFontSize(9); y += 4; }
    pdf.setDrawColor(226, 232, 240); pdf.line(m, y, W - m, y); y += 5;
  }
  y += 3;
  // termos
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10); pdf.text('Condições da garantia', m, y); y += 5.5;
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9);
  const txt = String(g.texto || TEXTO_GARANTIA_PADRAO).replace(/\{loja\}/g, empresa).replace(/\{cliente\}/g, v.clienteNome || 'o cliente');
  for (const par of txt.split(/\n+/)) { const t = pdf.splitTextToSize(par, L); pdf.text(t, m, y); y += 4.3 * t.length + 2.5; }
  // assinaturas
  y = Math.max(y + 18, 248);
  pdf.setDrawColor(120, 120, 120); pdf.line(m + 4, y, m + 78, y); pdf.line(W - m - 78, y, W - m - 4, y); pdf.setFontSize(8.5);
  pdf.text(empresa, m + 41, y + 4.5, { align: 'center' }); pdf.text(v.clienteNome || 'Cliente', W - m - 41, y + 4.5, { align: 'center' });
  if (g.rodape) { pdf.setFontSize(8); pdf.setTextColor(91, 101, 119); pdf.text(pdf.splitTextToSize(g.rodape, L), W / 2, y + 12, { align: 'center' }); pdf.setTextColor(0); }
  qrNoPdf(pdf, `DATACON|GARANTIA|${v.protocolo}`, W - m - 20, 262, 18);
  pdf.setFontSize(7.5); pdf.setTextColor(120); pdf.text(`Emitido pelo DATACON em ${new Date().toLocaleString('pt-BR')} · venda ${v.protocolo}`, m, 283); pdf.setTextColor(0);
  return pdf;
}

/** Romaneio da transferência entre lojas: vai junto com a mercadoria; a loja de destino confere no sistema. */
export function pdfTransferencia(t: any, empresa: string) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' }), W = 210, m = 12, L = W - m * 2;
  pdf.setFillColor(11, 31, 58); pdf.rect(0, 0, W, 30, 'F'); marcaDatacon(pdf, m, 9.5, 11, true);
  pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(13); pdf.text('ROMANEIO DE TRANSFERÊNCIA', W - m, 14, { align: 'right' });
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.text(`Nº ${t.protocolo} · ${empresa}`, W - m, 20, { align: 'right' }); pdf.text(`Solicitada em ${dt(t.criadoEm)}`, W - m, 25, { align: 'right' }); pdf.setTextColor(0);
  let y = 38;
  const bloco = (x: number, rot: string, nome: string, extra: string) => { pdf.setDrawColor(200, 208, 222); pdf.roundedRect(x, y, L / 2 - 3, 20, 1.5, 1.5); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7); pdf.setTextColor(91, 101, 119); pdf.text(rot, x + 3, y + 5); pdf.setTextColor(0); pdf.setFontSize(11); pdf.text(nome || '—', x + 3, y + 11.5); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5); pdf.text(extra, x + 3, y + 16.5); };
  bloco(m, 'ORIGEM (ENVIA)', t.origemNome, `Solicitado por ${t.solicitadoPorNome || '—'}`); bloco(m + L / 2 + 3, 'DESTINO (RECEBE)', t.destinoNome, 'Conferir no sistema ao receber');
  y += 27;
  pdf.setFillColor(11, 31, 58); pdf.roundedRect(m, y, L, 7, 1.2, 1.2, 'F'); pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
  pdf.text('CÓDIGO', m + 2, y + 4.7); pdf.text('PRODUTO', m + 30, y + 4.7); pdf.text('IMEI / QTD', 152, y + 4.7); pdf.text('CONFERIDO', W - m - 2, y + 4.7, { align: 'right' }); pdf.setTextColor(0); y += 11;
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.8);
  const linhas: [string, string, string][] = [
    ...(t.separados || []).map((x: any) => [x.codigo, x.descricao || '', x.imei || ''] as [string, string, string]),
    ...(t.linhas || []).filter((l: any) => l.tipo === 'ACESSORIO').map((l: any) => [l.codigo, l.descricao || '', `${l.qtd} un.`] as [string, string, string]),
    ...(!(t.separados || []).length ? (t.linhas || []).filter((l: any) => l.tipo !== 'ACESSORIO').map((l: any) => [l.codigo || 'MODELO', l.tipo === 'MODELO' ? `${l.marca} ${l.modelo} ${l.capacidade || ''} ${l.cor || ''}` : l.descricao, l.tipo === 'MODELO' ? `${l.qtd} un.` : l.imei || ''] as [string, string, string]) : []),
  ];
  linhas.forEach((r, n) => { if (y > 240) { pdf.addPage(); y = 18; } if (n % 2) { pdf.setFillColor(248, 250, 253); pdf.rect(m, y - 4, L, 6.5, 'F'); }
    pdf.setFont('courier', 'normal'); pdf.text(r[0], m + 2, y); pdf.setFont('helvetica', 'normal'); pdf.text(pdf.splitTextToSize(r[1], 88)[0], m + 30, y); pdf.text(r[2], 152, y);
    pdf.setDrawColor(150, 150, 150); pdf.rect(W - m - 8, y - 3.2, 4, 4); y += 6.5; });
  y += 4; pdf.setFont('helvetica', 'bold'); pdf.text(`Total: ${linhas.length} linha(s)`, m, y); y += 8;
  if (t.etapas?.length) { pdf.setFontSize(9); pdf.text('Histórico', m, y); y += 5; pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.2);
    for (const e of t.etapas) { pdf.text(`${dt(e.em)} · ${e.nome} · ${e.por}${e.obs ? ' · ' + e.obs : ''}`, m, y); y += 4.4; } y += 4; }
  y = Math.max(y + 14, 245);
  pdf.setDrawColor(120, 120, 120); pdf.line(m + 2, y, m + 80, y); pdf.line(W - m - 80, y, W - m - 2, y); pdf.setFontSize(8.5);
  pdf.text('Enviado por (nome e data)', m + 41, y + 4.5, { align: 'center' }); pdf.text('Recebido por (nome e data)', W - m - 41, y + 4.5, { align: 'center' });
  qrNoPdf(pdf, `DATACON|TRANSFERENCIA|${t.protocolo}`, W / 2 - 9, y - 12, 18);
  pdf.setFontSize(7.5); pdf.setTextColor(120); pdf.text('A loja de destino confere cada item no DATACON (Transferências > abrir a transferência > Conferência do recebimento). Diferenças ficam registradas.', W / 2, 283, { align: 'center' }); pdf.setTextColor(0);
  return pdf;
}

/**
 * Conversa completa de um atendimento do SOLUTION, em PDF com a marca DATACON.
 * Com senha: o arquivo só abre com a matrícula de quem abriu o chamado.
 */
export function pdfConversa(c: any, senha?: string) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', ...(senha ? { encryption: { userPassword: senha, ownerPassword: senha + '#DC' + Date.now().toString(36), userPermissions: ['print', 'copy'] } } : {}) } as any);
  const W = 210, H = 297, m = 14, L = W - m * 2, prot = /^\d{10}$/.test(c.protocolo || '') ? `${c.protocolo.slice(0, 4)}.${c.protocolo.slice(4)}` : c.protocolo || 'sem protocolo';
  const cab = (primeira: boolean) => {
    pdf.setFillColor(11, 31, 58); pdf.rect(0, 0, W, primeira ? 32 : 16, 'F'); marcaDatacon(pdf, m, primeira ? 10 : 4, primeira ? 11 : 8, true);
    pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(primeira ? 13 : 9);
    pdf.text(primeira ? 'CONVERSA DO ATENDIMENTO' : `Atendimento ${prot}`, W - m, primeira ? 14 : 9.5, { align: 'right' });
    if (primeira) { pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.text(`SOLUTION · Protocolo ${prot}`, W - m, 20, { align: 'right' }); pdf.text(`Emitido em ${dt(Date.now())}`, W - m, 25, { align: 'right' }); }
    pdf.setTextColor(0);
  };
  cab(true);
  let y = 40;
  // ficha do atendimento
  pdf.setDrawColor(210, 216, 228); pdf.setFillColor(248, 250, 253); pdf.roundedRect(m, y, L, 30, 2, 2, 'FD');
  const kv = (x: number, yy: number, k: string, v: string) => { pdf.setFont('helvetica', 'bold'); pdf.setFontSize(6.8); pdf.setTextColor(100, 110, 128); pdf.text(k.toUpperCase(), x, yy); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(15, 23, 42); pdf.text(pdf.splitTextToSize(v || '—', 58)[0], x, yy + 4.4); };
  kv(m + 4, y + 6, 'Solicitante', `${c.nome} (${c.papel})`); kv(m + 66, y + 6, 'Empresa', `${c.empresa}${c.empresaCodigo ? ` · cód. ${c.empresaCodigo}` : ''}`); kv(m + 128, y + 6, 'Loja', c.loja);
  kv(m + 4, y + 18, 'Assunto', c.assunto); kv(m + 66, y + 18, 'Aberto em', dt(c.criadoEm)); kv(m + 128, y + 18, c.concluidoEm ? 'Concluído em' : 'Situação', c.concluidoEm ? dt(c.concluidoEm) : c.status);
  y += 38;
  if (c.atendente || c.ordem || c.avaliacao) { pdf.setFontSize(8.5); pdf.setTextColor(90, 100, 118); pdf.text([c.atendente ? `Atendente: ${c.atendente}` : '', c.ordem ? `Ordem: ${c.ordem}` : '', c.avaliacao?.nota ? `Avaliação: ${c.avaliacao.nota} de 5` : ''].filter(Boolean).join('   ·   '), m, y); pdf.setTextColor(0); y += 7; }
  // mensagens em balões
  const NOME: Record<string, string> = { user: c.nome, bot: 'Assistente DATACON', atendente: 'Suporte DATACON' };
  for (const x of c.msgs || []) {
    const eu = x.de === 'user', larg = L * 0.74, txt = pdf.splitTextToSize(String(x.t || '') + (x.arquivo ? `\n[anexo: ${x.arquivo}]` : ''), larg - 8);
    pdf.setFontSize(9); const alt = txt.length * 4.2 + 11;
    if (y + alt > H - 18) { pdf.addPage(); cab(false); y = 24; }
    const bx = eu ? m : W - m - larg;
    if (eu) { pdf.setFillColor(241, 245, 249); pdf.setDrawColor(226, 232, 240); } else if (x.de === 'bot') { pdf.setFillColor(245, 243, 255); pdf.setDrawColor(221, 214, 254); } else { pdf.setFillColor(29, 78, 216); pdf.setDrawColor(29, 78, 216); }
    pdf.roundedRect(bx, y, larg, alt, 2.5, 2.5, 'FD');
    const claro = !eu && x.de !== 'bot';
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(claro ? 255 : 71, claro ? 255 : 85, claro ? 255 : 105);
    pdf.text(`${NOME[x.de] || x.por || ''}${x.de === 'atendente' && x.por ? ` · ${x.por}` : ''}`, bx + 4, y + 5);
    pdf.setFont('helvetica', 'normal'); pdf.text(dt(x.em), bx + larg - 4, y + 5, { align: 'right' });
    pdf.setFontSize(9); pdf.setTextColor(claro ? 255 : 15, claro ? 255 : 23, claro ? 255 : 42); pdf.text(txt, bx + 4, y + 10);
    pdf.setTextColor(0); y += alt + 4;
  }
  // rodapé em todas as páginas
  const n = pdf.getNumberOfPages();
  for (let i = 1; i <= n; i++) { pdf.setPage(i); pdf.setDrawColor(226, 232, 240); pdf.line(m, H - 12, W - m, H - 12); pdf.setFontSize(7.5); pdf.setTextColor(110, 118, 135);
    pdf.text(`DATACON SOLUTION · Atendimento ${prot} · documento confidencial (LGPD)${senha ? ' · protegido por senha' : ''}`, m, H - 7.5); pdf.text(`${i} / ${n}`, W - m, H - 7.5, { align: 'right' }); }
  return pdf;
}
