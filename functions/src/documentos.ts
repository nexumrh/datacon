/**
 * Documentos digitais (item 41): notas fiscais, comprovantes, documentos de fornecedores, pedidos de compra, termos,
 * transferências e documentos administrativos. Os arquivos ficam no Firebase Storage em tenants/{tid}/documentos/{id};
 * o navegador nunca acessa o Storage direto (regras negam tudo): envio e download passam pelo servidor, que confere
 * empresa, permissão, loja e categoria, guarda o SHA-256 do arquivo e registra cada download na auditoria.
 */
import { createHash } from 'node:crypto';
import { getStorage } from 'firebase-admin/storage';
import { db, erro, exigirEmpresa, exigirPermissao, exigirLoja, agora, CtxEmpresa } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';

export const CATEGORIAS_DOC: Record<string, string> = {
  NOTA_FISCAL: 'Nota fiscal', COMPROVANTE: 'Comprovante', FORNECEDOR: 'Documento de fornecedor', PEDIDO_COMPRA: 'Pedido de compra',
  TERMO: 'Termo', TRANSFERENCIA: 'Transferência', ASSISTENCIA: 'Assistência técnica', ADMINISTRATIVO: 'Documento administrativo',
};
const VINCULOS: Record<string, string> = { VENDA: 'vendas', PEDIDO_COMPRA: 'pedidosCompra', TRANSFERENCIA: 'transferencias', FORNECEDOR: 'fornecedores', ASSISTENCIA: 'assistencias' };
export const MAX_BYTES = 6 * 1024 * 1024;

/** Tipo real do arquivo pelos primeiros bytes (não confia na extensão nem no que o navegador diz). */
export function tipoReal(b: Buffer): string | null {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  const ini = b.subarray(0, 200).toString('utf8').replace(/^﻿/, '').trimStart();
  if (ini.startsWith('<?xml') || /^<(nfeProc|NFe|CFe|procEventoNFe)\b/.test(ini)) return 'application/xml';
  return null;
}
const EXT: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/xml': 'xml' };

/** Documento administrativo é só de administrador e financeiro; o resto segue a loja. */
function podeVerDoc(c: CtxEmpresa, d: FirebaseFirestore.DocumentData) {
  if (['ADMIN', 'FINANCEIRO'].includes(c.papel)) return true;
  if (d.categoria === 'ADMINISTRATIVO') return false;
  if (c.escopo === 'todas') return true;
  return !!d.lojaId && c.lojas.includes(d.lojaId);
}

export const enviarDocumento = chamada('enviarDocumento', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  exigirPermissao(c, 'documentos.cadastrar');
  const categoria = d.categoria in CATEGORIAS_DOC ? d.categoria : null;
  if (!categoria) throw erro('invalid-argument', 'Escolha a categoria do documento.');
  if (categoria === 'ADMINISTRATIVO' && !['ADMIN', 'FINANCEIRO'].includes(c.papel)) throw erro('permission-denied', 'Documento administrativo é enviado pelo administrador ou financeiro.');
  const nome = texto(d.nome, 120).replace(/[\\/:*?"<>|]/g, '_');
  if (!nome) throw erro('invalid-argument', 'Dê um nome ao documento.');
  const b64 = String(d.base64 || '');
  if (!/^[A-Za-z0-9+/=\s]+$/.test(b64)) throw erro('invalid-argument', 'Arquivo inválido.');
  const bytes = Buffer.from(b64, 'base64');
  if (!bytes.length || bytes.length > MAX_BYTES) throw erro('invalid-argument', 'O arquivo precisa ter até 6 MB.');
  const mime = tipoReal(bytes);
  if (!mime) throw erro('invalid-argument', 'Formato não aceito. Envie PDF, JPG, PNG, WEBP ou XML de nota fiscal.');
  let lojaId: string | null = d.lojaId ? String(d.lojaId) : null;
  let vinculo: any = null;
  if (d.vinculo?.tipo) {
    const col = VINCULOS[d.vinculo.tipo]; if (!col) throw erro('invalid-argument', 'Vínculo inválido.');
    const v = await c.tenantRef.collection(col).doc(String(d.vinculo.id || '')).get();
    if (!v.exists) throw erro('not-found', 'O registro ligado ao documento não existe.');
    const lv = v.get('lojaId') || v.get('origemId') || null;
    if (lv) { exigirLoja(c, lv); lojaId = lojaId || lv; }
    vinculo = { tipo: d.vinculo.tipo, id: v.id, rotulo: v.get('protocolo') || v.get('codigo') || v.get('nome') || v.id };
  }
  if (categoria === 'ADMINISTRATIVO') lojaId = null; // documento administrativo é da empresa, não de uma loja
  else if (lojaId) exigirLoja(c, lojaId);
  if (categoria !== 'ADMINISTRATIVO' && !lojaId && c.escopo !== 'todas') throw erro('invalid-argument', 'Escolha a loja do documento.');
  const ref = c.tenantRef.collection('documentos').doc(), caminho = `tenants/${c.tid}/documentos/${ref.id}.${EXT[mime]}`;
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  await getStorage().bucket().file(caminho).save(bytes, { contentType: mime, resumable: false, metadata: { metadata: { tid: c.tid, enviadoPor: c.uid, sha256 } } });
  try {
    await db.runTransaction(async (tx) => {
      const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
      tx.create(ref, { categoria, nome, descricao: texto(d.descricao, 300) || null, mime, tamanho: bytes.length, sha256, caminho, vinculo, lojaId, status: 'ATIVO', enviadoPor: c.nome, enviadoUid: c.uid, enviadoEm: agora() });
      a.registrar({ operacao: 'Documento enviado', uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: `${CATEGORIAS_DOC[categoria]}: ${nome}`, depois: { sha256, tamanho: bytes.length, vinculo: vinculo?.rotulo || null } });
      a.fechar();
    });
  } catch (e) { await getStorage().bucket().file(caminho).delete().catch(() => null); throw e; }
  return { id: ref.id, sha256 };
});

export const baixarDocumento = chamada('baixarDocumento', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'documentos.ver');
  const ref = c.tenantRef.collection('documentos').doc(String(req.data?.id || '')), s = await ref.get();
  if (!s.exists || s.get('status') !== 'ATIVO') throw erro('not-found', 'Documento não encontrado.');
  if (!podeVerDoc(c, s.data()!)) throw erro('permission-denied', 'Você não tem acesso a este documento.');
  const [bytes] = await getStorage().bucket().file(s.get('caminho')).download();
  if (createHash('sha256').update(bytes).digest('hex') !== s.get('sha256')) throw erro('failed-precondition', 'O arquivo guardado não confere com o original (SHA-256). Avise o administrador.');
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    a.registrar({ operacao: 'Documento baixado', uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get('lojaId'), alvo: `${CATEGORIAS_DOC[s.get('categoria')]}: ${s.get('nome')}` });
    a.fechar();
  });
  return { nome: `${s.get('nome')}.${EXT[s.get('mime')] || 'bin'}`, mime: s.get('mime'), base64: bytes.toString('base64') };
});

export const excluirDocumento = chamada('excluirDocumento', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}; exigirPermissao(c, 'documentos.alterar');
  const motivo = texto(d.motivo, 300); if (!motivo) throw erro('invalid-argument', 'Informe o motivo.');
  const ref = c.tenantRef.collection('documentos').doc(String(d.id || ''));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists || s.get('status') !== 'ATIVO') throw erro('not-found', 'Documento não encontrado.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    // o arquivo continua guardado (retenção e auditoria); some das listas e do download
    tx.update(ref, { status: 'EXCLUIDO', excluidoPor: c.nome, excluidoEm: agora(), motivoExclusao: motivo });
    a.registrar({ operacao: 'Documento excluído', uid: c.uid, nome: c.nome, papel: c.papel, loja: s.get('lojaId'), alvo: `${CATEGORIAS_DOC[s.get('categoria')]}: ${s.get('nome')}`, motivo });
    a.fechar();
  });
  return { ok: true };
});
