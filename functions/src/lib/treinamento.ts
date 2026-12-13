/**
 * Treinamento obrigatório do DATACON (regras puras, sem banco).
 * Cada papel faz um curso formado por módulos. A venda só é liberada no servidor quando todos os módulos do curso
 * do papel estão aprovados. Os módulos ficam guardados um a um, então quem muda de papel aproveita o que já fez.
 */
import { MODULOS, ModuloTreino } from './treinamentoConteudo';

export const NOTA_MINIMA_TREINO = 70;
/** Tempo mínimo por tela (ms): impede passar todas as telas de uma vez sem ver. */
export const MS_MINIMO_POR_PASSO = 3000;

/** Curso de cada papel da empresa (ordem de estudo). Papéis fora daqui não vendem e não têm trava. */
export const CURSO_PAPEL: Record<string, string[]> = {
  VENDEDOR: ['vendedor', 'caixa'],
  GERENTE: ['gerente', 'caixa', 'vendedor'],
  ADMIN: ['admin', 'gerente', 'vendedor', 'caixa'],
  CAIXA: ['caixa'],
};

/** Cursos por link (equipe da plataforma): liberados pelo Admin Master com código e senha. */
export const CURSO_LINK: Record<string, { nome: string; modulos: string[] }> = {
  SOLUTION: { nome: 'SOLUTION (central de suporte)', modulos: ['solution'] },
  TECNICO: { nome: 'Suporte técnico', modulos: ['tecnico', 'solution'] },
  MASTER: { nome: 'Admin Master completo', modulos: ['master', 'tecnico', 'solution'] },
  // equipe das empresas (pedido de 13/12 16:22): o mesmo curso do portal, enviado por link; o que a pessoa concluir
  // pelo link também libera as vendas dela no sistema
  VENDEDOR: { nome: 'Vendedor', modulos: CURSO_PAPEL.VENDEDOR },
  GERENTE: { nome: 'Gerente', modulos: CURSO_PAPEL.GERENTE },
  ADMIN: { nome: 'Administrador da empresa', modulos: CURSO_PAPEL.ADMIN },
  CAIXA: { nome: 'Operador de caixa', modulos: CURSO_PAPEL.CAIXA },
};

/** Cursos da equipe da plataforma (os outros são do papel da pessoa na empresa). */
export const CURSOS_EQUIPE = ['SOLUTION', 'TECNICO', 'MASTER'];

/** Curso do link de um membro da empresa: o do papel dele (FINANCEIRO e suporte interno não têm). */
export const cursoDoPapel = (papel: string): string | null => (CURSO_PAPEL[papel] ? papel : null);

/** Endereço do link já com o código (a pessoa só digita a senha). */
export function enderecoLink(base: string, codigo: string): string {
  return base.replace(/\/?$/, '/') + '?codigo=' + encodeURIComponent(codigo);
}

export const MODULOS_EMPRESA = new Set(['vendedor', 'caixa', 'gerente', 'admin']);

export interface EstadoTreino {
  vistos?: Record<string, Record<string, number>>;
  modulos?: Record<string, { nota: number; aprovado: boolean; em: number; versao?: number; tentativas?: number }>;
}

export const moduloPorId = (id: string): ModuloTreino | undefined => MODULOS.find((m) => m.id === id);

/** Módulo sem as respostas certas (o que vai para o navegador). */
export function moduloPublico(m: ModuloTreino) {
  return { id: m.id, titulo: m.titulo, descricao: m.descricao, vitrine: m.vitrine, versao: m.versao, passos: m.passos, quiz: m.quiz.map((q) => ({ p: q.p, o: q.o })) };
}

export function pendentes(estado: EstadoTreino | undefined, modulos: string[]): string[] {
  return modulos.filter((id) => !estado?.modulos?.[id]?.aprovado);
}

/** Corrige o questionário. respostas[i] = índice da opção escolhida na pergunta i. */
export function corrigir(m: ModuloTreino, respostas: unknown) {
  const r = Array.isArray(respostas) ? respostas : [];
  const erradas: number[] = [];
  m.quiz.forEach((q, i) => { if (Number(r[i]) !== q.c) erradas.push(i); });
  const total = m.quiz.length || 1;
  const nota = Math.round(((total - erradas.length) / total) * 100);
  return { nota, aprovado: nota >= NOTA_MINIMA_TREINO, erradas };
}

/** Confere se todas as telas do módulo foram vistas, com tempo mínimo entre a primeira e a conclusão. */
export function telasVistas(m: ModuloTreino, vistos: Record<string, number> | undefined, agoraMs: number) {
  const v = vistos || {};
  const faltam = m.passos.filter((p) => !v[p.id]).map((p) => p.titulo);
  if (faltam.length) return { ok: false, motivo: `Veja todas as telas antes da prova. Faltam ${faltam.length}: ${faltam.slice(0, 3).join(', ')}${faltam.length > 3 ? '…' : ''}.` };
  const primeiro = Math.min(...m.passos.map((p) => Number(v[p.id]) || agoraMs));
  const minimo = m.passos.length * MS_MINIMO_POR_PASSO;
  if (agoraMs - primeiro < minimo) return { ok: false, motivo: 'As telas foram passadas rápido demais. Ouça a explicação de cada tela e tente de novo.' };
  return { ok: true, motivo: '' };
}

/** Senha do link: 10 caracteres sem letras parecidas (0/O, 1/l/I). */
export function senhaLink(bytes: Uint8Array): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(bytes.slice(0, 10), (b) => A[b % A.length]).join('');
}
export function codigoLink(bytes: Uint8Array): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return 'TR-' + Array.from(bytes.slice(0, 8), (b) => A[b % A.length]).join('');
}
