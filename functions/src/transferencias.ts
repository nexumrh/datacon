/**
 * Transferências entre lojas (item 23): solicitação → aprovação → separação → reserva → envio → confirmação de
 * recebimento → atualização do estoque. Registra origem, destino, produtos, quantidades, IMEIs, responsáveis e protocolo.
 */
import { FieldValue } from 'firebase-admin/firestore';
import { db, erro, exigirEmpresa, exigirPermissao, CtxEmpresa, agora } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { pode } from './lib/perms';
import { codigo, texto } from './lib/valida';
import { podeIr, disponivel, NOME_ETAPA } from './lib/analise';

const col = (c: CtxEmpresa, n: string) => c.tenantRef.collection(n);
const MAX = 50;
const naLoja = (c: CtxEmpresa, lojaId: string) => c.escopo === 'todas' || c.lojas.includes(lojaId);
const etapa = (c: CtxEmpresa, e: string, obs?: string | null) => ({ etapa: e, nome: NOME_ETAPA[e], em: agora(), uid: c.uid, por: c.nome, obs: obs || null });

async function carregar(c: CtxEmpresa, tx: FirebaseFirestore.Transaction, id: string) {
  const ref = col(c, 'transferencias').doc(id), t = await tx.get(ref);
  if (!t.exists) throw erro('not-found', 'Transferência não encontrada.');
  return { ref, t, d: t.data() as any };
}
function mudar(d: any, para: string) { if (!podeIr(d.status, para)) throw erro('failed-precondition', `A transferência está "${d.status}" e não pode ir para "${para}".`); }

export const solicitarTransferencia = chamada('solicitarTransferencia', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'transferencias.cadastrar');
  const origemId = String(d.origemId || ''), destinoId = String(d.destinoId || ''), obs = texto(d.obs, 300);
  if (!origemId || origemId === destinoId) throw erro('invalid-argument', 'Escolha lojas de origem e destino diferentes.');
  if (!naLoja(c, origemId) && !naLoja(c, destinoId)) throw erro('permission-denied', 'A origem ou o destino precisa ser uma das suas lojas.');
  const [lo, ld] = await db.getAll(col(c, 'lojas').doc(origemId), col(c, 'lojas').doc(destinoId));
  if (!lo.exists || !ld.exists || lo.get('situacao') !== 'ATIVA' || ld.get('situacao') !== 'ATIVA') throw erro('invalid-argument', 'Loja inválida ou inativa.');
  const linhas: any[] = [];
  for (const i of (Array.isArray(d.itens) ? d.itens : []).slice(0, MAX)) {
    if (i?.tipo === 'MODELO') { const q = Math.floor(Number(i.qtd)); if (!(q >= 1 && q <= MAX) || !texto(i.modelo, 80)) throw erro('invalid-argument', 'Modelo e quantidade de aparelhos inválidos.'); linhas.push({ tipo: 'MODELO', marca: texto(i.marca, 40), modelo: texto(i.modelo, 80), capacidade: texto(i.capacidade, 20), cor: texto(i.cor, 40), qtd: q }); }
    else if (i?.tipo === 'APARELHO') { const ap = await col(c, 'aparelhos').doc(String(i.id)).get(); if (!ap.exists || ap.get('lojaId') !== origemId) throw erro('invalid-argument', 'Aparelho não está na loja de origem.'); linhas.push({ tipo: 'APARELHO', id: ap.id, codigo: ap.get('codigo'), imei: ap.get('imei'), descricao: `${ap.get('marca')} ${ap.get('modelo')}`, qtd: 1 }); }
    else if (i?.tipo === 'ACESSORIO') { const q = Math.floor(Number(i.qtd)), ac = await col(c, 'acessorios').doc(String(i.id)).get(); if (!ac.exists || !(q >= 1)) throw erro('invalid-argument', 'Produto ou quantidade inválidos.'); linhas.push({ tipo: 'ACESSORIO', id: ac.id, codigo: ac.get('codigo'), descricao: ac.get('descricao') || `${ac.get('tipoProduto') || ''} ${ac.get('modeloCompativel') || ''}`.trim(), qtd: q }); }
    else throw erro('invalid-argument', 'Item inválido.');
  }
  if (!linhas.length) throw erro('invalid-argument', 'Informe os itens da transferência.');
  const ref = col(c, 'transferencias').doc();
  return db.runTransaction(async (tx) => {
    const ct = await tx.get(col(c, 'meta').doc('contadores')), a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const n = (Number(ct.get('TRF')) || 0) + 1, protocolo = codigo('TRF', n, 6);
    tx.set(col(c, 'meta').doc('contadores'), { TRF: n }, { merge: true });
    tx.create(ref, { protocolo, origemId, origemNome: lo.get('nome'), destinoId, destinoNome: ld.get('nome'), lojas: [origemId, destinoId], linhas, status: 'SOLICITADA', obs, solicitadoPor: c.uid, solicitadoPorNome: c.nome, criadoEm: agora(), atualizadoEm: agora(), etapas: [etapa(c, 'SOLICITACAO', obs)] });
    notificar(tx, c.tid, 'ADMIN', 'TRANSFERENCIA', `Transferência ${protocolo} solicitada: ${lo.get('nome')} → ${ld.get('nome')}. Aguardando aprovação.`, ref.id);
    a.registrar({ operacao: 'Transferência solicitada', uid: c.uid, nome: c.nome, papel: c.papel, loja: origemId, alvo: protocolo, protocolo, depois: { origem: lo.get('nome'), destino: ld.get('nome'), linhas } });
    a.fechar();
    return { id: ref.id, protocolo };
  });
});

export const aprovarTransferencia = chamada('aprovarTransferencia', async (req) => {
  const c = await exigirEmpresa(req), aprovar = req.data?.aprovar === true, motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, 'transferencias.aprovar');
  if (!aprovar && motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo da recusa.');
  await db.runTransaction(async (tx) => {
    const { ref, d } = await carregar(c, tx, String(req.data?.id || '')); mudar(d, aprovar ? 'APROVADA' : 'RECUSADA');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { status: aprovar ? 'APROVADA' : 'RECUSADA', aprovadoPor: c.uid, aprovadoPorNome: c.nome, atualizadoEm: agora(), etapas: FieldValue.arrayUnion(etapa(c, aprovar ? 'APROVACAO' : 'RECUSA', motivo)) });
    notificar(tx, c.tid, 'LOJA', 'TRANSFERENCIA', `Transferência ${d.protocolo} ${aprovar ? 'aprovada: separe os itens' : 'recusada'}.`, ref.id, d.origemId);
    notificar(tx, c.tid, d.solicitadoPor, 'TRANSFERENCIA', `Transferência ${d.protocolo} ${aprovar ? 'aprovada' : 'recusada' + (motivo ? ': ' + motivo : '')}.`, ref.id);
    a.registrar({ operacao: aprovar ? 'Transferência aprovada' : 'Transferência recusada', uid: c.uid, nome: c.nome, papel: c.papel, loja: d.origemId, alvo: d.protocolo, protocolo: d.protocolo, motivo: motivo || null, autorizacao: c.uid });
    a.fechar();
  });
  return { ok: true };
});

/** Separação (escolha dos IMEIs e quantidades) e reserva na loja de origem, na mesma operação. */
export const separarTransferencia = chamada('separarTransferencia', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'transferencias.transferir');
  const apIds: string[] = [...new Set<string>((Array.isArray(d.aparelhos) ? d.aparelhos : []).map(String))].slice(0, MAX);
  await db.runTransaction(async (tx) => {
    const { ref, d: t } = await carregar(c, tx, String(d.id || '')); mudar(t, 'SEPARADA');
    if (!naLoja(c, t.origemId)) throw erro('permission-denied', 'A separação é feita pela loja de origem.');
    const aps = apIds.length ? await tx.getAll(...apIds.map((id) => col(c, 'aparelhos').doc(id))) : [];
    for (const ap of aps) {
      if (!ap.exists || ap.get('lojaId') !== t.origemId) throw erro('invalid-argument', `Aparelho ${ap.get?.('codigo') || ''} não está na loja de origem.`);
      if (ap.get('status') !== 'DISPONIVEL') throw erro('failed-precondition', `${ap.get('codigo')} está ${ap.get('status')}, não disponível.`);
    }
    // confere o pedido: aparelhos específicos e quantidades por modelo
    const usados = new Set<string>();
    for (const l of t.linhas.filter((x: any) => x.tipo === 'APARELHO')) { if (!apIds.includes(l.id)) throw erro('failed-precondition', `Falta separar ${l.codigo}.`); usados.add(l.id); }
    for (const l of t.linhas.filter((x: any) => x.tipo === 'MODELO')) {
      const ok = aps.filter((ap) => !usados.has(ap.id) && ap.get('modelo').toLowerCase() === l.modelo.toLowerCase() && (!l.marca || ap.get('marca').toLowerCase() === l.marca.toLowerCase()) && (!l.capacidade || (ap.get('capacidade') || '').toLowerCase() === l.capacidade.toLowerCase()) && (!l.cor || (ap.get('cor') || '').toLowerCase() === l.cor.toLowerCase())).slice(0, l.qtd);
      if (ok.length < l.qtd) throw erro('failed-precondition', `Faltam ${l.qtd - ok.length} aparelho(s) ${l.marca} ${l.modelo} ${l.capacidade} ${l.cor}`.trim() + '.');
      ok.forEach((ap) => usados.add(ap.id));
    }
    if (usados.size !== aps.length) throw erro('failed-precondition', 'Há aparelhos separados que não fazem parte do pedido.');
    const acs = t.linhas.filter((x: any) => x.tipo === 'ACESSORIO');
    const sds = acs.length ? await tx.getAll(...acs.map((l: any) => col(c, 'saldos').doc(`${t.origemId}_${l.id}`))) : [];
    acs.forEach((l: any, i: number) => { const s = sds[i], disp = s.exists ? disponivel(s.get('qtd'), s.get('reservado')) : 0; if (disp < l.qtd) throw erro('failed-precondition', `${l.codigo}: a origem tem ${disp} disponível(is), pedido ${l.qtd}.`); });
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const separados = aps.map((ap) => ({ id: ap.id, codigo: ap.get('codigo'), imei: ap.get('imei'), descricao: `${ap.get('marca')} ${ap.get('modelo')} ${ap.get('capacidade') || ''} ${ap.get('cor') || ''}`.trim() }));
    for (const ap of aps) {
      tx.update(ap.ref, { status: 'RESERVADO', reserva: { tipo: 'TRANSFERENCIA', id: ref.id, protocolo: t.protocolo }, ultimaMovEm: agora() });
      tx.create(col(c, 'movimentacoes').doc(), { tipo: 'RESERVA_TRANSFERENCIA', itemTipo: 'APARELHO', itemId: ap.id, codigo: ap.get('codigo'), imei: ap.get('imei'), descricao: `${ap.get('marca')} ${ap.get('modelo')}`, lojaId: t.origemId, lojaDestinoId: t.destinoId, qtd: 0, statusAntes: 'DISPONIVEL', statusDepois: 'RESERVADO', protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
    }
    acs.forEach((l: any, i: number) => tx.update(sds[i].ref, { reservado: (Number(sds[i].get('reservado')) || 0) + l.qtd, atualizadoEm: agora() }));
    tx.update(ref, { status: 'SEPARADA', separados, separadoPor: c.uid, separadoPorNome: c.nome, atualizadoEm: agora(), etapas: FieldValue.arrayUnion(etapa(c, 'SEPARACAO', `${separados.length} aparelho(s), ${acs.reduce((s: number, l: any) => s + l.qtd, 0)} acessório(s)`), { ...etapa(c, 'RESERVA'), em: agora() + 1 }) });
    a.registrar({ operacao: 'Transferência separada e reservada', uid: c.uid, nome: c.nome, papel: c.papel, loja: t.origemId, alvo: t.protocolo, protocolo: t.protocolo, depois: { aparelhos: separados.map((x) => `${x.codigo} ${x.imei}`), acessorios: acs.map((l: any) => `${l.codigo} x${l.qtd}`) } });
    a.fechar();
  });
  return { ok: true };
});

export const enviarTransferencia = chamada('enviarTransferencia', async (req) => {
  const c = await exigirEmpresa(req), obs = texto(req.data?.obs, 300);
  exigirPermissao(c, 'transferencias.transferir');
  await db.runTransaction(async (tx) => {
    const { ref, d: t } = await carregar(c, tx, String(req.data?.id || '')); mudar(t, 'EM_TRANSITO');
    if (!naLoja(c, t.origemId)) throw erro('permission-denied', 'O envio é feito pela loja de origem.');
    const aps = t.separados.length ? await tx.getAll(...t.separados.map((x: any) => col(c, 'aparelhos').doc(x.id))) : [];
    const acs = t.linhas.filter((x: any) => x.tipo === 'ACESSORIO');
    const sds = acs.length ? await tx.getAll(...acs.map((l: any) => col(c, 'saldos').doc(`${t.origemId}_${l.id}`))) : [];
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    for (const ap of aps) {
      if (ap.get('status') !== 'RESERVADO' || ap.get('reserva')?.id !== ref.id) throw erro('failed-precondition', `${ap.get('codigo')} não está reservado para esta transferência.`);
      tx.update(ap.ref, { status: 'EM_TRANSFERENCIA', lojaDestinoId: t.destinoId, ultimaMovEm: agora() });
      tx.create(col(c, 'movimentacoes').doc(), { tipo: 'TRANSFERENCIA_SAIDA', itemTipo: 'APARELHO', itemId: ap.id, codigo: ap.get('codigo'), imei: ap.get('imei'), descricao: `${ap.get('marca')} ${ap.get('modelo')}`, lojaId: t.origemId, lojaDestinoId: t.destinoId, qtd: -1, statusAntes: 'RESERVADO', statusDepois: 'EM_TRANSFERENCIA', protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
    }
    acs.forEach((l: any, i: number) => {
      const s = sds[i], antes = Number(s.get('qtd')) || 0, depois = antes - l.qtd;
      if (depois < 0 || (Number(s.get('reservado')) || 0) < l.qtd) throw erro('failed-precondition', `${l.codigo}: reserva inconsistente.`);
      tx.update(s.ref, { qtd: depois, reservado: (Number(s.get('reservado')) || 0) - l.qtd, atualizadoEm: agora() });
      tx.create(col(c, 'movimentacoes').doc(), { tipo: 'TRANSFERENCIA_SAIDA', itemTipo: 'ACESSORIO', itemId: l.id, codigo: l.codigo, descricao: l.descricao, lojaId: t.origemId, lojaDestinoId: t.destinoId, qtd: -l.qtd, saldoAntes: antes, saldoDepois: depois, protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
    });
    tx.update(ref, { status: 'EM_TRANSITO', enviadoPor: c.uid, enviadoPorNome: c.nome, enviadoEm: agora(), atualizadoEm: agora(), etapas: FieldValue.arrayUnion(etapa(c, 'ENVIO', obs)) });
    notificar(tx, c.tid, 'LOJA', 'TRANSFERENCIA', `Transferência ${t.protocolo} enviada por ${t.origemNome}. Confirme o recebimento ao chegar.`, ref.id, t.destinoId);
    a.registrar({ operacao: 'Transferência enviada', uid: c.uid, nome: c.nome, papel: c.papel, loja: t.origemId, alvo: t.protocolo, protocolo: t.protocolo, motivo: obs || null });
    a.fechar();
  });
  return { ok: true };
});

/** Confirmação de recebimento (conferindo IMEIs e quantidades) e atualização do estoque do destino. */
export const receberTransferencia = chamada('receberTransferencia', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, obs = texto(d.obs, 300);
  exigirPermissao(c, 'transferencias.transferir');
  const recebidosAp = new Set<string>((Array.isArray(d.aparelhos) ? d.aparelhos : []).map(String));
  const recebidosAc: Record<string, number> = Object.fromEntries((Array.isArray(d.acessorios) ? d.acessorios : []).map((x: any) => [String(x.id), Math.max(0, Math.floor(Number(x.qtd) || 0))]));
  return db.runTransaction(async (tx) => {
    const { ref, d: t } = await carregar(c, tx, String(d.id || '')); mudar(t, 'RECEBIDA');
    if (!naLoja(c, t.destinoId)) throw erro('permission-denied', 'O recebimento é confirmado pela loja de destino.');
    const lj = await tx.get(col(c, 'lojas').doc(t.destinoId));
    const aps = t.separados.length ? await tx.getAll(...t.separados.map((x: any) => col(c, 'aparelhos').doc(x.id))) : [];
    const acs = t.linhas.filter((x: any) => x.tipo === 'ACESSORIO');
    const sds = acs.length ? await tx.getAll(...acs.map((l: any) => col(c, 'saldos').doc(`${t.destinoId}_${l.id}`))) : [];
    for (const k of recebidosAp) if (!t.separados.some((x: any) => x.id === k)) throw erro('invalid-argument', 'Aparelho recebido não faz parte desta transferência.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    const divergencias: string[] = [];
    for (const ap of aps) {
      if (recebidosAp.has(ap.id)) {
        tx.update(ap.ref, { status: 'DISPONIVEL', lojaId: t.destinoId, lojaNome: lj.get('nome'), lojaDestinoId: FieldValue.delete(), reserva: FieldValue.delete(), ultimaMovEm: agora() });
        tx.create(col(c, 'movimentacoes').doc(), { tipo: 'TRANSFERENCIA_ENTRADA', itemTipo: 'APARELHO', itemId: ap.id, codigo: ap.get('codigo'), imei: ap.get('imei'), descricao: `${ap.get('marca')} ${ap.get('modelo')}`, lojaId: t.destinoId, lojaOrigemId: t.origemId, qtd: 1, statusAntes: 'EM_TRANSFERENCIA', statusDepois: 'DISPONIVEL', protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
      } else {
        divergencias.push(`${ap.get('codigo')} (IMEI ${ap.get('imei')}) não chegou`);
        tx.create(col(c, 'movimentacoes').doc(), { tipo: 'TRANSFERENCIA_DIVERGENCIA', itemTipo: 'APARELHO', itemId: ap.id, codigo: ap.get('codigo'), imei: ap.get('imei'), descricao: `${ap.get('marca')} ${ap.get('modelo')}`, lojaId: t.destinoId, lojaOrigemId: t.origemId, qtd: 0, statusAntes: 'EM_TRANSFERENCIA', statusDepois: 'EM_TRANSFERENCIA', motivo: 'Não recebido na conferência', protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
      }
    }
    acs.forEach((l: any, i: number) => {
      const rec = Math.min(l.qtd, recebidosAc[l.id] ?? 0), s = sds[i], antes = s.exists ? Number(s.get('qtd')) || 0 : 0;
      if (rec > 0) {
        tx.set(s.ref, { lojaId: t.destinoId, acessorioId: l.id, codigo: l.codigo, tipo: s.exists ? s.get('tipo') : null, qtd: antes + rec, atualizadoEm: agora() }, { merge: true });
        tx.create(col(c, 'movimentacoes').doc(), { tipo: 'TRANSFERENCIA_ENTRADA', itemTipo: 'ACESSORIO', itemId: l.id, codigo: l.codigo, descricao: l.descricao, lojaId: t.destinoId, lojaOrigemId: t.origemId, qtd: rec, saldoAntes: antes, saldoDepois: antes + rec, protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
      }
      if (rec < l.qtd) {
        divergencias.push(`${l.codigo}: enviados ${l.qtd}, recebidos ${rec}`);
        tx.create(col(c, 'movimentacoes').doc(), { tipo: 'TRANSFERENCIA_DIVERGENCIA', itemTipo: 'ACESSORIO', itemId: l.id, codigo: l.codigo, descricao: l.descricao, lojaId: t.destinoId, lojaOrigemId: t.origemId, qtd: 0, saldoAntes: antes + rec, saldoDepois: antes + rec, motivo: `${l.qtd - rec} unidade(s) não recebida(s)`, protocolo: t.protocolo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
      }
    });
    tx.update(ref, { status: 'RECEBIDA', recebidoPor: c.uid, recebidoPorNome: c.nome, recebidoEm: agora(), divergencias, atualizadoEm: agora(), etapas: FieldValue.arrayUnion(etapa(c, 'RECEBIMENTO', obs || (divergencias.length ? `${divergencias.length} divergência(s)` : 'Tudo conferido')), { ...etapa(c, 'ATUALIZACAO_ESTOQUE'), em: agora() + 1 }) });
    if (divergencias.length) notificar(tx, c.tid, 'ADMIN', 'DIVERGENCIA_ESTOQUE', `Transferência ${t.protocolo} recebida com divergência: ${divergencias.join('; ')}.`, ref.id);
    a.registrar({ operacao: divergencias.length ? 'Transferência recebida com divergência' : 'Transferência recebida', uid: c.uid, nome: c.nome, papel: c.papel, loja: t.destinoId, alvo: t.protocolo, protocolo: t.protocolo, motivo: obs || null, depois: { divergencias } });
    a.fechar();
    return { divergencias };
  });
});

/** Cancelamento antes do envio: libera as reservas. Depois do envio, a transferência precisa ser recebida. */
export const cancelarTransferencia = chamada('cancelarTransferencia', async (req) => {
  const c = await exigirEmpresa(req), motivo = texto(req.data?.motivo, 300);
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo.');
  await db.runTransaction(async (tx) => {
    const { ref, d: t } = await carregar(c, tx, String(req.data?.id || '')); mudar(t, 'CANCELADA');
    if (t.solicitadoPor !== c.uid && !pode(c.papel, 'transferencias.aprovar', c.overrides)) throw erro('permission-denied', 'Só quem solicitou ou quem aprova pode cancelar.');
    const aps = t.status === 'SEPARADA' && t.separados?.length ? await tx.getAll(...t.separados.map((x: any) => col(c, 'aparelhos').doc(x.id))) : [];
    const acs = t.status === 'SEPARADA' ? t.linhas.filter((x: any) => x.tipo === 'ACESSORIO') : [];
    const sds = acs.length ? await tx.getAll(...acs.map((l: any) => col(c, 'saldos').doc(`${t.origemId}_${l.id}`))) : [];
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    for (const ap of aps) if (ap.get('reserva')?.id === ref.id) {
      tx.update(ap.ref, { status: 'DISPONIVEL', reserva: FieldValue.delete(), ultimaMovEm: agora() });
      tx.create(col(c, 'movimentacoes').doc(), { tipo: 'RESERVA_LIBERADA', itemTipo: 'APARELHO', itemId: ap.id, codigo: ap.get('codigo'), imei: ap.get('imei'), descricao: `${ap.get('marca')} ${ap.get('modelo')}`, lojaId: t.origemId, qtd: 0, statusAntes: 'RESERVADO', statusDepois: 'DISPONIVEL', protocolo: t.protocolo, motivo, uid: c.uid, nome: c.nome, papel: c.papel, em: agora() });
    }
    acs.forEach((l: any, i: number) => tx.update(sds[i].ref, { reservado: Math.max(0, (Number(sds[i].get('reservado')) || 0) - l.qtd), atualizadoEm: agora() }));
    tx.update(ref, { status: 'CANCELADA', canceladoPor: c.uid, atualizadoEm: agora(), etapas: FieldValue.arrayUnion(etapa(c, 'CANCELAMENTO', motivo)) });
    a.registrar({ operacao: 'Transferência cancelada', uid: c.uid, nome: c.nome, papel: c.papel, loja: t.origemId, alvo: t.protocolo, protocolo: t.protocolo, motivo });
    a.fechar();
  });
  return { ok: true };
});
