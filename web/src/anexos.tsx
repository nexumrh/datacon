/** Arquivos do chat do Suporte DATACON (usuário e equipe): ler do computador, baixar e o "cartão" do arquivo. */
import { useState } from 'react';
import { FileText, Download } from 'lucide-react';
import { api } from './fb';
import { useToast } from './ui';

export const ACEITA = '.pdf,.jpg,.jpeg,.png,.webp,.gif,.doc,.docx,.xlsx,.pptx,.zip,.txt,.csv,.xml,.log';
export const tam = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export async function lerArquivo(f: File): Promise<{ nome: string; base64: string }> {
  if (f.size > 5 * 1024 * 1024) throw new Error('O arquivo precisa ter até 5 MB.');
  const b64 = await new Promise<string>((ok, nok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => nok(new Error('Não foi possível ler o arquivo.')); r.readAsDataURL(f); });
  return { nome: f.name, base64: b64 };
}
export async function baixarArquivo(dados: Record<string, unknown>) {
  const r: any = await api('baixarAnexoSuporte', dados);
  const bin = atob(r.base64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([u8], { type: r.tipo })), a = document.createElement('a');
  if (/^image\/|pdf$/.test(r.tipo)) window.open(url, '_blank', 'noopener'); else { a.href = url; a.download = r.nome; document.body.appendChild(a); a.click(); a.remove(); }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export function ChipArquivo({ a, baixar }: { a: { nome: string; tamanho: number; tipo: string }; baixar: () => Promise<void> }) {
  const toast = useToast(), [oc, setOc] = useState(false);
  return <button type="button" className="cs-arq" disabled={oc} onClick={async () => { setOc(true); try { await baixar(); } catch (e: any) { toast(e?.message || 'Erro ao baixar', true); } finally { setOc(false); } }}>
    <FileText size={18} /><span><b>{a.nome}</b><small>{oc ? 'Baixando…' : `${tam(a.tamanho)} · clique para abrir`}</small></span><Download size={16} /></button>;
}
