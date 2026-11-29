/** Regras puras da prevenção de fraudes (item 42) — testáveis sem banco. */
export const TIPOS_FRAUDE = {
  IMEI_DUPLICADO: 'IMEI duplicado', VENDA_DUPLA: 'Aparelho vendido duas vezes', PAGAMENTO_DIVERGENTE: 'Pagamento divergente',
  ALTERACAO_INCOMUM: 'Alteração incomum', CANCELAMENTOS_FREQUENTES: 'Cancelamentos frequentes', ACESSO_SUSPEITO: 'Acesso suspeito',
  DIVERGENCIA_ESTOQUE: 'Divergência de estoque', MOVIMENTACAO_ATIPICA: 'Movimentação atípica',
} as const;

const BR = 3 * 3600e3;
const hhmm = (ms: number) => new Date(ms - BR).toISOString().slice(11, 16);
const horaBR = (ms: number) => new Date(ms - BR).getUTCHours();

/** Operação feita entre 23h e 5h (horário de Brasília) por quem não é administrador: devolve a hora, senão null. */
export function regraHorario(r: { em: number; uid?: string; operacao?: string }, papel?: string): string | null {
  if (!r.uid || papel === 'ADMIN' || !papel) return null;
  if (/^(Chamado|Documento baixado)/.test(r.operacao || '')) return null;
  const h = horaBR(r.em);
  return h >= 23 || h < 5 ? hhmm(r.em) : null;
}

/** Venda paga cujo valor pago não confere com o total. */
export function pagamentoDivergente(v: { status?: string; total?: number; valorPago?: number }): string | null {
  if (v.status !== 'PAGA') return null;
  const t = Number(v.total) || 0, p = Number(v.valorPago) || 0;
  if (p < t - 0.01) return `Venda marcada como paga com R$ ${p.toFixed(2)} recebidos de R$ ${t.toFixed(2)}.`;
  if (p > t + 0.01) return `Valor recebido (R$ ${p.toFixed(2)}) maior que o total (R$ ${t.toFixed(2)}) sem troco registrado.`;
  return null;
}

/** Pessoas com 3+ cancelamentos em 7 dias e pelo menos 25% das vendas que abriram. */
export function cancelamentosFrequentes(canceladas: any[], criadas: any[]) {
  const m: Record<string, { uid: string; nome: string; canceladas: number; criadas: number; protocolos: string[] }> = {};
  for (const v of canceladas) { if (v.status !== 'CANCELADA' || v.tipo === 'ORCAMENTO' || !v.vendedorUid) continue; m[v.vendedorUid] ??= { uid: v.vendedorUid, nome: v.vendedorNome, canceladas: 0, criadas: 0, protocolos: [] }; m[v.vendedorUid].canceladas++; m[v.vendedorUid].protocolos.push(v.protocolo); }
  for (const v of criadas) if (v.tipo !== 'ORCAMENTO' && m[v.vendedorUid]) m[v.vendedorUid].criadas++;
  return Object.values(m).map((x) => ({ ...x, criadas: Math.max(x.criadas, x.canceladas), pct: Math.round((x.canceladas / Math.max(x.criadas, x.canceladas)) * 100) })).filter((x) => x.canceladas >= 3 && x.pct >= 25);
}

const PERDAS = ['PERDIDO', 'EXTRAVIADO', 'DANIFICADO', 'SAIDA', 'AJUSTE', 'AJUSTE_INVENTARIO'];
/** Perdas/ajustes repetidos pela mesma pessoa (3+ em 7 dias) ou ajuste grande de acessório (20+ unidades). */
export function movimentacoesAtipicas(mov: any[]) {
  const out: { titulo: string; detalhe: string; gravidade: 'MEDIA' | 'ALTA'; lojaId: string | null; uid: string | null; nome: string | null; chave: string }[] = [];
  const por: Record<string, any[]> = {};
  for (const m of mov) {
    if (!PERDAS.includes(m.tipo) || !m.uid) continue;
    (por[m.uid] ||= []).push(m);
    if (m.itemTipo === 'ACESSORIO' && Math.abs(Number(m.qtd) || 0) >= 20 && (Number(m.qtd) || 0) < 0)
      out.push({ titulo: `Baixa de ${Math.abs(m.qtd)} unidades de ${m.codigo}`, detalhe: `${m.nome}: ${m.tipo.toLowerCase()} de ${Math.abs(m.qtd)} un. Motivo: ${m.motivo || '—'}`, gravidade: 'MEDIA', lojaId: m.lojaId || null, uid: m.uid, nome: m.nome || null, chave: `movgrande_${m.id}` });
  }
  for (const [uid, l] of Object.entries(por)) {
    const ap = l.filter((m) => m.itemTipo === 'APARELHO' && ['PERDIDO', 'EXTRAVIADO', 'DANIFICADO', 'AJUSTE_INVENTARIO'].includes(m.tipo));
    if (l.length >= 3) {
      const sem = new Date(Math.min(...l.map((m) => m.em)) - BR).toISOString().slice(0, 10);
      out.push({ titulo: `${l[0].nome}: ${l.length} perdas/ajustes de estoque em 7 dias`, detalhe: `${ap.length} aparelho(s) (${ap.slice(0, 5).map((m) => m.codigo).join(', ') || '—'}) e ${l.length - ap.length} movimento(s) de acessórios.`, gravidade: ap.length >= 2 ? 'ALTA' : 'MEDIA', lojaId: l[0].lojaId || null, uid, nome: l[0].nome || null, chave: `movrep_${uid}_${sem}` });
    }
  }
  return out;
}

/** Acessos da conta nas últimas 24 h: muitos IPs diferentes, entrada de madrugada, conta bloqueada tentando entrar. */
export function acessosSuspeitos(acessos: { uid: string; em: number; ip?: string | null; recusado?: boolean }[], agora: number) {
  const por: Record<string, typeof acessos> = {};
  acessos.filter((a) => a.em >= agora - 864e5).forEach((a) => { (por[a.uid] ||= []).push(a); });
  const out: { uid: string; tipo: string; motivo: string; detalhe: string; gravidade: 'MEDIA' | 'ALTA' }[] = [];
  for (const [uid, l] of Object.entries(por)) {
    const ips = [...new Set(l.map((a) => a.ip).filter(Boolean))] as string[];
    if (ips.length >= 4) out.push({ uid, tipo: 'IPS', motivo: `entrou de ${ips.length} endereços de internet diferentes em 24 h`, detalhe: `Últimos: ${ips.slice(-4).map((ip) => ip.replace(/(\d+)\.(\d+)$/, 'x.x')).join(', ')}. Pode ser senha compartilhada ou conta usada por outra pessoa.`, gravidade: ips.length >= 6 ? 'ALTA' : 'MEDIA' });
    const mad = l.filter((a) => { const h = horaBR(a.em); return h >= 0 && h < 5; });
    if (mad.length) out.push({ uid, tipo: 'MADRUGADA', motivo: `entrou de madrugada (${hhmm(mad[0].em)})`, detalhe: `${mad.length} entrada(s) entre 0h e 5h.`, gravidade: 'MEDIA' });
    const rec = l.filter((a) => a.recusado);
    if (rec.length) out.push({ uid, tipo: 'BLOQUEADO', motivo: `conta bloqueada tentou entrar ${rec.length} vez(es)`, detalhe: `Última tentativa às ${hhmm(rec[rec.length - 1].em)}.`, gravidade: 'ALTA' });
  }
  return out;
}
