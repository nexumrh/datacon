import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { code128B } from '@nucleo/code128';

export interface Etiqueta { codigo: string; nome: string; modelo?: string; imei?: string; loja?: string; preco?: string; qtd: number }
export const FORMATOS: Record<string, { rotulo: string; w: number; h: number; folha?: { cols: number; linhas: number; mx: number; my: number; gx: number; gy: number } }> = {
  '50x30': { rotulo: 'Etiqueta 50 × 30 mm (impressora térmica)', w: 50, h: 30 },
  '40x25': { rotulo: 'Etiqueta 40 × 25 mm (impressora térmica)', w: 40, h: 25 },
  A4_3x10: { rotulo: 'Folha A4, 3 × 10 (63,5 × 25,4 mm)', w: 63.5, h: 25.4, folha: { cols: 3, linhas: 10, mx: 7.2, my: 21.5, gx: 2.5, gy: 0 } },
};

/** Gera o PDF das etiquetas: nome, código, código de barras (Code 128), QR Code, modelo e loja (item 18). */
export async function pdfEtiquetas(lista: Etiqueta[], formato: string): Promise<jsPDF> {
  const f = FORMATOS[formato] || FORMATOS['50x30'];
  const pdf = f.folha ? new jsPDF({ unit: 'mm', format: 'a4' }) : new jsPDF({ unit: 'mm', format: [f.w, f.h], orientation: f.w > f.h ? 'landscape' : 'portrait' });
  const todas = lista.flatMap((e) => Array.from({ length: e.qtd }, () => e));
  const qrs: Record<string, string> = {};
  for (const e of lista) qrs[e.codigo] = await QRCode.toDataURL(e.codigo, { margin: 0, width: 160, errorCorrectionLevel: 'M' });
  todas.forEach((e, i) => {
    let x = 0, y = 0;
    if (f.folha) {
      const porFolha = f.folha.cols * f.folha.linhas, k = i % porFolha;
      if (i && k === 0) pdf.addPage();
      x = f.folha.mx + (k % f.folha.cols) * (f.w + f.folha.gx); y = f.folha.my + Math.floor(k / f.folha.cols) * (f.h + f.folha.gy);
    } else if (i) pdf.addPage([f.w, f.h], f.w > f.h ? 'landscape' : 'portrait');
    const m = 1.8, bh = Math.min(5, f.h * 0.17), by = y + f.h - m - bh - 2.6, qr = Math.min(by - y - m - 0.8, f.w * 0.36), txtW = f.w - qr - 3 * m;
    const pequena = f.h < 26, tNome = pequena ? 6.5 : 7.5, tDet = pequena ? 5.2 : 5.8;
    let ty = y + m + tNome * 0.35;
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(tNome);
    for (const l of pdf.splitTextToSize(e.nome, txtW).slice(0, 2)) { pdf.text(l, x + m, ty); ty += tNome * 0.4; }
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(tDet);
    const det = [e.modelo, e.imei && `IMEI ${e.imei}`, e.loja].filter(Boolean) as string[];
    for (const l of det) { if (ty > by - (e.preco ? 3.6 : 0.8)) break; pdf.text(pdf.splitTextToSize(l, txtW)[0], x + m, ty); ty += tDet * 0.42; }
    if (e.preco) { pdf.setFont('helvetica', 'bold'); pdf.setFontSize(pequena ? 7 : 8); pdf.text(e.preco, x + m, by - 1); }
    pdf.addImage(qrs[e.codigo], 'PNG', x + f.w - m - qr, y + m, qr, qr);
    const { larguras, modulos } = code128B(e.codigo), bw = f.w - 2 * m, mod = bw / (modulos + 20);
    let bx = x + m + 10 * mod;
    pdf.setFillColor(0, 0, 0);
    larguras.forEach((w, j) => { if (j % 2 === 0) pdf.rect(bx, by, w * mod, bh, 'F'); bx += w * mod; });
    pdf.setFont('courier', 'bold'); pdf.setFontSize(7); pdf.text(e.codigo, x + f.w / 2, y + f.h - m - 0.4, { align: 'center' });
  });
  return pdf;
}
