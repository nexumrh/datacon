/**
 * Backup e recuperação (item 44) e monitoramento.
 * - Backups automáticos: (1) backup gerenciado diário do Firestore com retenção de 14 dias e recuperação pontual (PITR,
 *   7 dias) — ligados pelo scripts/backup-config.sh; (2) exportação semanal completa para o bucket de backup (esta função),
 *   que guarda cópias por mais tempo e serve de base para o teste de restauração.
 * - Monitoramento de integridade: todo dia confere a cadeia da auditoria de cada empresa e da plataforma e uma amostra
 *   dos documentos guardados (SHA-256). Problema = aviso crítico ao administrador da empresa e registro técnico.
 * - Registros técnicos ficam em plataforma/tecnico/{backups|integridade}: só tid e resultado, nenhum dado de negócio.
 */
import { createHash } from 'node:crypto';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineString } from 'firebase-functions/params';
import { v1 } from '@google-cloud/firestore';
import { getStorage } from 'firebase-admin/storage';
import { db, exigirEmpresa, exigirPlataforma, agora, REGIAO } from './contexto';
import { chamada } from './comum';
import { verificar } from './seguranca';

export const BACKUP_BUCKET = defineString('BACKUP_BUCKET', { default: '', description: 'Bucket para a exportação semanal (ex.: datacon-prod-backups). Vazio = exportação desligada.' });
const TEC = db.collection('plataforma').doc('tecnico');
const hoje = () => new Date(agora() - 3 * 3600e3).toISOString().slice(0, 10);

/** Exporta o banco inteiro para gs://BACKUP_BUCKET/firestore/AAAA-MM-DD (domingo, 3h). */
export async function exportarBanco() {
  const bucket = BACKUP_BUCKET.value();
  if (!bucket) { await TEC.collection('backups').doc(hoje()).set({ em: agora(), ok: false, mensagem: 'BACKUP_BUCKET não configurado: exportação semanal desligada (os backups gerenciados diários continuam).' }); return null; }
  const cliente = new v1.FirestoreAdminClient(), projeto = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT || '';
  const destino = `gs://${bucket}/firestore/${hoje()}`;
  try {
    const [op] = await cliente.exportDocuments({ name: cliente.databasePath(projeto, '(default)'), outputUriPrefix: destino, collectionIds: [] });
    await TEC.collection('backups').doc(hoje()).set({ em: agora(), ok: true, destino, operacao: op.name || null, mensagem: 'Exportação iniciada (o Firestore conclui em segundo plano).' });
    return destino;
  } catch (e: any) {
    await TEC.collection('backups').doc(hoje()).set({ em: agora(), ok: false, destino, mensagem: String(e?.message || e).slice(0, 300) });
    throw e;
  }
}
export const exportacaoSemanal = onSchedule({ schedule: '0 3 * * 0', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => { await exportarBanco(); });

export const exportarAgora = chamada('exportarAgora', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  return { destino: await exportarBanco() };
});

/** Confere a integridade: cadeia de auditoria (plataforma e empresas) e amostra de documentos guardados. */
export async function verificarIntegridade() {
  const res: { escopo: string; ok: boolean; motivo?: string; total?: number }[] = [];
  const p = await verificar('plataforma'); res.push({ escopo: 'plataforma', ok: p.ok, motivo: p.ok ? undefined : p.motivo, total: p.total });
  for (const t of (await db.collection('tenants').get()).docs) {
    const r = await verificar(`tenants/${t.id}`);
    let docsOk = true, motivoDoc = '';
    const amostra = (await t.ref.collection('documentos').where('status', '==', 'ATIVO').orderBy('enviadoEm', 'desc').limit(3).get()).docs;
    for (const d of amostra) {
      try { const [b] = await getStorage().bucket().file(d.get('caminho')).download(); if (createHash('sha256').update(b).digest('hex') !== d.get('sha256')) { docsOk = false; motivoDoc = `documento ${d.id} diferente do original`; } }
      catch { docsOk = false; motivoDoc = `documento ${d.id} não encontrado no Storage`; }
    }
    const ok = r.ok && docsOk, motivo = !r.ok ? `auditoria: ${r.motivo}` : motivoDoc || undefined;
    res.push({ escopo: t.id, ok, motivo, total: r.total });
    if (!ok) await t.ref.collection('notificacoes').add({ para: 'ADMIN', tipo: 'ATIVIDADE_SUSPEITA', texto: `Verificação de integridade encontrou um problema (${motivo}). O suporte DATACON foi avisado.`, ref: null, lojaId: null, lida: false, em: agora() });
  }
  await TEC.collection('integridade').doc(hoje()).set({ em: agora(), ok: res.every((x) => x.ok), escopos: res.length, falhas: res.filter((x) => !x.ok).map((x) => ({ escopo: x.escopo, motivo: x.motivo || null })) });
  return res;
}
export const verificacaoIntegridade = onSchedule({ schedule: '30 4 * * *', region: REGIAO, timeZone: 'America/Sao_Paulo', timeoutSeconds: 540 }, async () => { await verificarIntegridade(); });

export const verificarIntegridadeAgora = chamada('verificarIntegridadeAgora', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const r = await verificarIntegridade();
  return { ok: r.every((x) => x.ok), escopos: r.length, falhas: r.filter((x) => !x.ok) };
});

/** Histórico de atividades da própria pessoa (versão mobile e web): só os registros feitos por ela, na empresa atual. */
export const minhasAtividades = chamada('minhasAtividades', async (req) => {
  const c = await exigirEmpresa(req);
  const s = await c.tenantRef.collection('auditoria').where('uid', '==', c.uid).orderBy('seq', 'desc').limit(100).get();
  return { itens: s.docs.map((d) => ({ em: d.get('em'), operacao: d.get('operacao'), alvo: d.get('alvo') || null, protocolo: d.get('protocolo') || null, motivo: d.get('motivo') || null })) };
});

/**
 * Plano grátis: a expiração automática (TTL) do Firestore exige faturamento. Esta rotina apaga, uma vez por dia,
 * os registros de repetição de pedido (idempotência) vencidos (30 dias). Até 400 por dia, para poupar a cota de gravações.
 */
export const limparIdempotencia = onSchedule({ schedule: '50 4 * * *', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  const velhos = await db.collectionGroup('idempotencia').where('expira', '<', new Date()).limit(400).get();
  const b = db.batch(); velhos.docs.forEach((d) => b.delete(d.ref)); if (velhos.size) await b.commit();
  // LGPD / Marco Civil (art. 15): registros de acesso da plataforma ficam 6 meses; depois de 190 dias são apagados.
  const acessosVelhos = await db.collection('plataforma').doc('tecnico').collection('acessos').where('em', '<', Date.now() - GUARDA_ACESSOS_DIAS * 864e5).limit(400).get();
  if (acessosVelhos.size) { const b2 = db.batch(); acessosVelhos.docs.forEach((d) => b2.delete(d.ref)); await b2.commit(); }
});
const GUARDA_ACESSOS_DIAS = 190;
