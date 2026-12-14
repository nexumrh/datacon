/**
 * 14/12 (pedido dela): o Admin Master liga ou desliga, empresa por empresa e sem prazo, o Minhas Metas e o treinamento.
 * O estado fica no próprio documento da empresa (tenants/{tid}), que só o servidor grava e a equipe da empresa só lê:
 *   mmDesligado    { motivo, por, porUid, em } ou ausente/null: Minhas Metas ligado
 *   treinoDesligado { motivo, por, porUid, em } ou ausente/null: treinamento ligado
 * Desligar não apaga nada: metas, logins e o andamento do treinamento ficam guardados e voltam iguais ao ligar de novo.
 */
export type Recurso = 'MINHAS_METAS' | 'TREINAMENTO';
export const RECURSOS: Recurso[] = ['MINHAS_METAS', 'TREINAMENTO'];
export const CAMPO_RECURSO: Record<Recurso, 'mmDesligado' | 'treinoDesligado'> = { MINHAS_METAS: 'mmDesligado', TREINAMENTO: 'treinoDesligado' };
export const NOME_RECURSO: Record<Recurso, string> = { MINHAS_METAS: 'Minhas Metas', TREINAMENTO: 'Treinamento' };

export interface Desligado { motivo: string; por: string; porUid?: string; em: number }
type Leitor = { get(c: string): any } | null | undefined;

/** Desligado pelo Admin Master (o documento guarda o motivo, quem e quando). */
export function desligado(t: Leitor, r: Recurso): Desligado | null {
  const v = t?.get(CAMPO_RECURSO[r]);
  return v && typeof v === 'object' && Number(v.em) > 0 ? { motivo: String(v.motivo || ''), por: String(v.por || ''), porUid: v.porUid ? String(v.porUid) : undefined, em: Number(v.em) } : null;
}
export const metasDesligadasEm = (t: Leitor) => desligado(t, 'MINHAS_METAS') !== null;
export const treinoDesligadoEm = (t: Leitor) => desligado(t, 'TREINAMENTO') !== null;

/** Pedido do Admin Master: recurso conhecido, ligar ou desligar, e o motivo (de 3 a 300 letras) nos dois sentidos. */
export function validarPedidoRecurso(d: any): { recurso: Recurso; ligado: boolean; motivo: string } | { erro: string } {
  const recurso = String(d?.recurso || '') as Recurso;
  if (!RECURSOS.includes(recurso)) return { erro: 'Escolha Minhas Metas ou Treinamento.' };
  if (typeof d?.ligado !== 'boolean') return { erro: 'Diga se é para ligar ou desligar.' };
  const motivo = String(d?.motivo ?? '').trim().replace(/\s+/g, ' ').slice(0, 300);
  if (motivo.length < 3) return { erro: d.ligado ? 'Escreva o motivo para ligar de novo.' : 'Escreva o motivo para desligar.' };
  return { recurso, ligado: d.ligado, motivo };
}

export const MSG_METAS_DESLIGADO = 'O Minhas Metas está desligado para a sua empresa. Fale com o administrador da empresa ou com o suporte DATACON.';

/** Texto do Minhas Metas para copiar e mandar pelo WhatsApp (o mesmo conteúdo do e-mail). */
export function mensagemMetas(p: { nome: string; empresaNome?: string | null; matricula: string; url: string; link?: string | null; diasLink?: number }) {
  const primeiro = String(p.nome || '').trim().split(' ')[0] || 'Olá';
  const linhas = [`${primeiro}, o seu acesso ao Minhas Metas${p.empresaNome ? ` (${p.empresaNome})` : ''} está liberado.`];
  if (p.link) linhas.push(`Crie a sua senha por este link (vale ${p.diasLink || 7} dias e funciona uma vez só): ${p.link}`);
  else linhas.push(`Endereço: ${p.url}`);
  linhas.push(`Login: ${p.matricula} (a mesma matrícula do DATACON).`);
  linhas.push(p.link ? 'Depois de criar a senha, entre com o login e a senha que você criou.' : 'Entre com a sua senha do Minhas Metas ou a mesma do DATACON.');
  return linhas.join('\n');
}
