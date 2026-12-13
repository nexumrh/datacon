import { FieldValue } from 'firebase-admin/firestore';
/**
 * CENTRAL DO SOLUTION (portal suporte-datacon): o CRM da equipe de suporte da plataforma.
 *
 * - Atendimento: assumir o chamado (saudação automática com o nome e a matrícula do atendente), responder com
 *   arquivos, notas internas (só a equipe vê), transferir para um colega, chamar um colega para ajudar na mesma
 *   conversa (sem transferir) e concluir.
 * - Ficha da pessoa: nome completo, matrícula, CPF, telefone, e-mail, perfil, empresa e loja. Cada abertura da ficha
 *   fica na auditoria da plataforma e da empresa (LGPD: acesso registrado, com finalidade de atendimento).
 * - Ações: bloquear vendas da empresa, suspender loja, suspender usuário (vendedor, gerente ou administrador) e
 *   suspender a empresa (ex.: falta de pagamento). Sempre com motivo, auditoria e aviso ao administrador da empresa.
 *   O que a plataforma suspende a empresa não reativa sozinha.
 * - Equipe técnica: o atendente abre um chamado técnico (dúvida que não sabe responder) para o Admin Master, que
 *   responde pelo modal de chamados técnicos.
 * - Equipe: o Admin Master cadastra o atendente (matrícula SUP-0001…), o sistema gera uma senha provisória e manda o
 *   login por e-mail (e o texto pronto para o WhatsApp). No primeiro acesso a pessoa troca a senha e ativa o
 *   Google Authenticator: sem o código do autenticador nada abre.
 *
 * Arquivos: até 5 MB (PDF, imagens, planilhas e documentos do Office, TXT/CSV, XML), guardados no armazenamento do
 * servidor em suporte/{chamado}/… e baixados só por quem pode ver o chamado.
 */
import { garantirIdEmpresa, tidPorIdEmpresa } from './idEmpresa';
import { normIdEmpresa } from './lib/idEmpresa';
import { MOTIVOS_BLOQUEIO, codigoBloqueio } from './lib/bloqueio';
import { randomBytes, randomInt } from 'node:crypto';
import { getStorage } from 'firebase-admin/storage';
import { db, auth, erro, exigirEmpresa, exigirPlataforma, agora, CtxPlataforma } from './contexto';
import { chamada, notificar, APP_URL } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto, soDigitos, emailValido, codigoEmpresa } from './lib/valida';
import { pode } from './lib/perms';
import { enviarEmail, emailLigado } from './email';
import { garantirMatriculaSuporte, garantirMatriculaMembro } from './matriculas';
import { saudacao, assinatura, rodarMotor, configSuporte, financeiroEmpresa, reservarProtocolo } from './suporteMais';

const CH = db.collection('suporteChamados');
const TEC = db.collection('chamadosTecnicos');
const P = db.collection('plataforma');
const EQUIPE = P.doc('equipe').collection('usuarios');
const EMPRESAS = P.doc('registro').collection('empresas');
const CONTADORES = P.doc('contadores');
const T = (tid: string) => db.collection('tenants').doc(tid);
const MAX_MSGS = 300, MAX_ARQ = 5 * 1024 * 1024;
export const PRAZO_TECNICO = 72 * 3600e3; // a equipe técnica (Admin Master) responde em até 72 h
const PAPEL: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor', CAIXA: 'Caixa', FINANCEIRO: 'Financeiro', SUPORTE_INT: 'Suporte interno' };
const protFmt = (p: string) => (/^\d{10}$/.test(p || '') ? `${p.slice(0, 4)}.${p.slice(4)}` : p || '(sem protocolo)');
const primeiro = (n: string) => String(n || '').trim().split(/\s+/)[0] || '';
// fase 7 (LGPD): a equipe do SOLUTION vê o CPF mascarado; para atender basta conferir parte do número
const fmtCpf = (c: string) => { const d = soDigitos(c); return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : d ? '***' : ''; };
const urlSuporte = () => { try { return new URL(APP_URL.value()).origin + '/suporte-datacon/'; } catch { return 'https://nexumrh.github.io/suporte-datacon/'; } };

// ================================================================================================= arquivos
export type Arquivo = { id: string; nome: string; tipo: string; tamanho: number };
function tipoArquivo(b: Buffer, nome: string): string | null {
  const ext = (nome.split('.').pop() || '').toLowerCase();
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (b.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif';
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) { // Office (docx, xlsx, pptx) e zip
    return ({ docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', zip: 'application/zip' } as Record<string, string>)[ext] || null;
  }
  const ini = b.subarray(0, 400).toString('utf8');
  if (/[\x00-\x08\x0e-\x1f]/.test(ini.replace(/^﻿/, ''))) return null;
  if (ext === 'xml' || ini.trimStart().startsWith('<?xml')) return 'application/xml';
  if (ext === 'csv') return 'text/csv';
  if (ext === 'txt' || ext === 'log') return 'text/plain';
  return null;
}
/** Guarda o arquivo enviado no chat (base64) e devolve o que vai na mensagem. */
export async function salvarAnexo(pasta: string, anexo: any, uid: string): Promise<Arquivo> {
  const nome = texto(anexo?.nome, 120).replace(/[\\/:*?"<>|]/g, '_') || 'arquivo';
  const b64 = String(anexo?.base64 || '').replace(/^data:[^,]*,/, '');
  if (!/^[A-Za-z0-9+/=\s]+$/.test(b64)) throw erro('invalid-argument', 'Arquivo inválido.');
  const bytes = Buffer.from(b64, 'base64');
  if (!bytes.length) throw erro('invalid-argument', 'Arquivo vazio.');
  if (bytes.length > MAX_ARQ) throw erro('invalid-argument', 'O arquivo precisa ter até 5 MB.');
  const tipo = tipoArquivo(bytes, nome);
  if (!tipo) throw erro('invalid-argument', 'Formato não aceito. Envie PDF, imagem (JPG, PNG, WEBP, GIF), Word, Excel, PowerPoint, ZIP, TXT, CSV ou XML.');
  const id = `${agora().toString(36)}${randomBytes(5).toString('hex')}`;
  await getStorage().bucket().file(`${pasta}/${id}`).save(bytes, { contentType: tipo, resumable: false, metadata: { metadata: { nome, enviadoPor: uid } } });
  return { id, nome, tipo, tamanho: bytes.length };
}
const achaArquivo = (msgs: any[], id: string) => (msgs || []).find((m) => m?.arquivo?.id === id)?.arquivo as Arquivo | undefined;

/** Download de arquivo do chat: equipe da plataforma, ou a pessoa da empresa que pode ver o chamado. */
export const baixarAnexoSuporte = chamada('baixarAnexoSuporte', async (req) => {
  const d = req.data || {}, arqId = String(d.arquivo || '');
  if (d.tecnico) {
    await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
    const s = await TEC.doc(String(d.tecnico)).get(); if (!s.exists) throw erro('not-found', 'Chamado técnico não encontrado.');
    const a = achaArquivo(s.get('msgs'), arqId); if (!a) throw erro('not-found', 'Arquivo não encontrado.');
    const [b] = await getStorage().bucket().file(`tecnico/${s.id}/${a.id}`).download();
    return { ...a, base64: b.toString('base64') };
  }
  const s = await CH.doc(String(d.id || '')).get(); if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
  if (req.auth?.token.plat) await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  else {
    const c = await exigirEmpresa(req);
    if (s.get('tid') !== c.tid || (s.get('uid') !== c.uid && !pode(c.papel, 'suporte.alterar', c.overrides))) throw erro('permission-denied', 'Este chamado é de outra pessoa.');
  }
  const a = achaArquivo(s.get('msgs'), arqId); if (!a) throw erro('not-found', 'Arquivo não encontrado.');
  const [b] = await getStorage().bucket().file(`suporte/${s.id}/${a.id}`).download();
  return { ...a, base64: b.toString('base64') };
});

// ================================================================================================= equipe (contexto)
export async function atendente(req: any): Promise<CtxPlataforma & { matricula: string }> {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const u = await EQUIPE.doc(p.uid).get();
  return { ...p, matricula: String(u.get('matricula') || (p.papel === 'OWNER' ? 'ADM' : 'SUP')) };
}
/** Atendente assume o chamado: a saudação dele vai automaticamente para a pessoa. */
export const assumirChamado = chamada('assumirChamado', async (req) => {
  const a = await atendente(req), ref = CH.doc(String(req.data?.id || ''));
  const form = (await configSuporte()).formularioAuto ? await ref.get().then((x) => (x.exists && !x.get('identificacao') ? montarFormulario(x) : null)).catch(() => null) : null;
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
    const atual = s.get('atendente');
    if (atual?.uid === a.uid) return;
    if (atual?.uid && a.papel !== 'OWNER' && !req.data?.forcar) throw erro('failed-precondition', `Este chamado já está com ${atual.nome} (matrícula ${atual.matricula}). Peça a transferência.`);
    const novo = s.get('protocolo') ? null : await reservarProtocolo(tx), prot = s.get('protocolo') || novo!.p;
    const aP = await prepararAuditoria(db, tx, 'plataforma');
    novo?.gravar();
    const msg = { de: 'atendente', t: saudacao(s.get('nome'), a, prot), em: agora(), por: assinatura(a), auto: true };
    const extraForm = form ? [{ de: 'atendente', t: 'Para agilizar o seu atendimento, confira e complete os dados abaixo e toque em Enviar.', em: agora() + 1, por: assinatura(a), formulario: { ...form, campos: form.campos.map((c: any) => (c.k === 'protocolo' ? { ...c, v: protFmt(prot) } : c)) } }] : [];
    tx.update(ref, { protocolo: prot, atendente: { uid: a.uid, nome: a.nome, matricula: a.matricula, em: agora() }, status: 'HUMANO', naoLidoEquipe: false, naoLidoUsuario: true, atualizadoEm: agora(),
      ...(s.get('status') !== 'HUMANO' ? { encaminhadoEm: s.get('encaminhadoEm') || agora(), concluidoEm: null } : {}), assumidoEm: s.get('assumidoEm') || agora(), msgs: [...(s.get('msgs') || []), msg, ...extraForm].slice(-MAX_MSGS) });
    notificar(tx, s.get('tid'), s.get('uid'), 'CHAMADO_RESPONDIDO', `${primeiro(a.nome)} (SOLUTION) assumiu o seu atendimento. Protocolo ${protFmt(prot)}.`, ref.id);
    aP.registrar({ operacao: atual?.uid ? 'Chamado assumido (estava com outro atendente)' : 'Chamado assumido', uid: a.uid, nome: a.nome, papel: a.papel, alvo: prot, antes: atual ? { atendente: atual.nome } : null });
    aP.fechar();
  });
  return { ok: true };
});

/** Resposta da equipe (com arquivo opcional). Se ninguém assumiu, quem responde assume (com a saudação antes). */
export const responderChamadoPlataforma = chamada('responderChamadoPlataforma', async (req) => {
  const a = await atendente(req), d = req.data || {}, ref = CH.doc(String(d.id || '')), t = texto(d.texto, 4000);
  if (!t && !d.anexo && !d.concluir) throw erro('invalid-argument', 'Escreva a resposta.');
  const motivo = texto(d.motivo, 60);
  if (d.concluir && motivo && !(await configSuporte()).motivos.includes(motivo)) throw erro('invalid-argument', 'Motivo inválido.');
  if (d.concluir && !motivo && a.papel !== 'OWNER') throw erro('invalid-argument', 'Escolha o motivo do atendimento para concluir.');
  const arquivo = d.anexo ? await salvarAnexo(`suporte/${ref.id}`, d.anexo, a.uid) : null;
  const prazo = (await configSuporte()).encerrarSemRespostaMin;
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
    const atual = s.get('atendente');
    const ajuda = ((s.get('ajudantesUids') || []) as string[]).includes(a.uid);
    if (atual?.uid && atual.uid !== a.uid && a.papel !== 'OWNER' && !ajuda) throw erro('failed-precondition', `Este chamado está com ${atual.nome}. Peça a transferência para responder.`);
    if (d.concluir && ajuda && atual?.uid && atual.uid !== a.uid && a.papel !== 'OWNER') throw erro('failed-precondition', `Quem conclui é ${atual.nome}, que está com o chamado. Você está ajudando na conversa.`);
    if (s.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'Este atendimento já foi encerrado. A pessoa precisa iniciar um novo chat.');
    const novo = s.get('protocolo') ? null : await reservarProtocolo(tx), prot = s.get('protocolo') || novo!.p;
    const aP = await prepararAuditoria(db, tx, 'plataforma');
    novo?.gravar();
    const msgs: any[] = [];
    if (!atual?.uid && (t || arquivo)) msgs.push({ de: 'atendente', t: saudacao(s.get('nome'), a, prot), em: agora(), por: assinatura(a), auto: true });
    else if (novo && (t || arquivo)) msgs.push({ de: 'atendente', t: `O número do seu protocolo é ${protFmt(prot)}.`, em: agora(), por: assinatura(a), auto: true });
    if (t || arquivo) msgs.push({ de: 'atendente', t: t || `Arquivo: ${arquivo!.nome}`, em: agora() + 1, por: assinatura(a), ...(arquivo ? { arquivo } : {}), ...(/^[A-Za-z0-9]{10,40}$/.test(String(d.artigo || '')) ? { artigo: String(d.artigo) } : {}) });
    tx.update(ref, { protocolo: prot, msgs: [...(s.get('msgs') || []), ...msgs].slice(-MAX_MSGS), naoLidoEquipe: false, atualizadoEm: agora(), ...(msgs.length ? { naoLidoUsuario: true, respondidoEm: agora(), prazoRespostaMin: prazo } : {}),
      ...(!atual?.uid && msgs.length ? { atendente: { uid: a.uid, nome: a.nome, matricula: a.matricula, em: agora() }, assumidoEm: agora() } : {}),
      ...(!s.get('primeiraRespostaEm') && msgs.length ? { primeiraRespostaEm: agora() } : {}),
      ...(d.concluir ? { status: 'CONCLUIDO', concluidoEm: agora(), concluidoPor: assinatura(a), concluidoUid: a.uid, motivoConclusao: motivo || 'Não informado' } : { status: s.get('status') === 'BOT' || s.get('status') === 'CONCLUIDO' ? 'HUMANO' : s.get('status') }) });
    notificar(tx, s.get('tid'), s.get('uid'), 'CHAMADO_RESPONDIDO', `Atendimento ${protFmt(prot)} ${d.concluir && !t && !arquivo ? 'concluído' : 'respondido'} pelo SOLUTION.${d.concluir ? ' Avalie o atendimento.' : ''}`, ref.id);
    aP.registrar({ operacao: d.concluir ? 'Chamado respondido e concluído' : 'Chamado respondido', uid: a.uid, nome: a.nome, papel: a.papel, alvo: prot, depois: { empresa: s.get('empresaNome'), arquivo: arquivo?.nome || null } });
    aP.fechar();
  });
  return { ok: true };
});

export const marcarChamadoLidoPlataforma = chamada('marcarChamadoLidoPlataforma', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  await CH.doc(String(req.data?.id || '')).update({ naoLidoEquipe: false });
  return { ok: true };
});

/** Nota interna: só a equipe vê (fica em suporteChamados/{id}/interno/notas, que as regras liberam só à plataforma). */
export const notaInternaChamado = chamada('notaInternaChamado', async (req) => {
  const a = await atendente(req), d = req.data || {}, t = texto(d.texto, 2000), ref = CH.doc(String(d.id || ''));
  if (!t) throw erro('invalid-argument', 'Escreva a nota.');
  const nRef = ref.collection('interno').doc('notas');
  await db.runTransaction(async (tx) => {
    const [s, n] = await Promise.all([tx.get(ref), tx.get(nRef)]); if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
    tx.set(nRef, { itens: [...(n.get('itens') || []), { t, em: agora(), por: assinatura(a), uid: a.uid }].slice(-200) });
    tx.update(ref, { temNotas: true });
  });
  return { ok: true };
});

/** Transfere o chamado para outro atendente (aviso na conversa, sem expor a nota). */
export const transferirChamado = chamada('transferirChamado', async (req) => {
  const a = await atendente(req), d = req.data || {}, ref = CH.doc(String(d.id || '')), para = String(d.uid || '');
  const u = await EQUIPE.doc(para).get();
  if (!u.exists || u.get('ativo') !== true) throw erro('invalid-argument', 'Escolha um atendente ativo.');
  const dest = { uid: para, nome: String(u.get('nome') || ''), matricula: String(u.get('matricula') || (u.get('papel') === 'OWNER' ? 'ADM' : 'SUP')) };
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
    const atual = s.get('atendente');
    if (atual?.uid && atual.uid !== a.uid && a.papel !== 'OWNER') throw erro('failed-precondition', 'Só quem está com o chamado (ou o Admin Master) transfere.');
    const aP = await prepararAuditoria(db, tx, 'plataforma');
    const msg = { de: 'atendente', t: `Seu atendimento foi transferido para ${primeiro(dest.nome) || dest.nome}, do SOLUTION, que continua daqui.`, em: agora(), por: 'SOLUTION', auto: true };
    tx.update(ref, { atendente: { ...dest, em: agora() }, status: 'HUMANO', naoLidoEquipe: true, naoLidoUsuario: true, atualizadoEm: agora(), transferidoPor: a.nome, ajudantes: ((s.get('ajudantes') || []) as any[]).filter((x) => x.uid !== para), ajudantesUids: ((s.get('ajudantesUids') || []) as string[]).filter((x) => x !== para), msgs: [...(s.get('msgs') || []), msg].slice(-MAX_MSGS) });
    aP.registrar({ operacao: 'Chamado transferido', uid: a.uid, nome: a.nome, papel: a.papel, alvo: s.get('protocolo'), antes: { atendente: atual?.nome || null }, depois: { atendente: dest.nome }, motivo: texto(d.motivo, 200) || undefined });
    aP.fechar();
  });
  return { ok: true };
});

/** Chama um colega para ajudar na mesma conversa, sem transferir: o colega responde junto e quem está com o chamado continua responsável. */
export const chamarColegaChamado = chamada('chamarColegaChamado', async (req) => {
  const a = await atendente(req), d = req.data || {}, ref = CH.doc(String(d.id || '')), para = String(d.uid || '');
  if (!para || para === a.uid) throw erro('invalid-argument', 'Escolha outro colega.');
  const u = await EQUIPE.doc(para).get();
  if (!u.exists || u.get('ativo') !== true) throw erro('invalid-argument', 'Escolha um atendente ativo.');
  const col = { uid: para, nome: String(u.get('nome') || ''), matricula: String(u.get('matricula') || (u.get('papel') === 'OWNER' ? 'ADM' : 'SUP')) };
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
    if (s.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'Este atendimento já foi encerrado.');
    const atual = s.get('atendente');
    if (!atual?.uid) throw erro('failed-precondition', 'Assuma o chamado antes de chamar um colega.');
    if (atual.uid !== a.uid && a.papel !== 'OWNER') throw erro('failed-precondition', 'Só quem está com o chamado (ou o Admin Master) chama um colega.');
    if (atual.uid === para) throw erro('invalid-argument', 'Esse colega já está com o chamado.');
    const lista = (s.get('ajudantes') || []) as any[];
    if (lista.some((x) => x.uid === para)) return;
    if (lista.length >= 3) throw erro('failed-precondition', 'No máximo 3 colegas ajudando no mesmo atendimento.');
    const aP = await prepararAuditoria(db, tx, 'plataforma');
    const msg = { de: 'atendente', t: `${primeiro(col.nome) || col.nome}, do SOLUTION, entrou na conversa para ajudar no seu atendimento.`, em: agora(), por: 'SOLUTION', auto: true };
    tx.update(ref, { ajudantes: [...lista, { ...col, em: agora(), por: a.nome }], ajudantesUids: [...lista.map((x) => x.uid), para], naoLidoEquipe: true, naoLidoUsuario: true, atualizadoEm: agora(), msgs: [...(s.get('msgs') || []), msg].slice(-MAX_MSGS) });
    tx.set(P.doc('equipe').collection('chat').doc(), { uid: a.uid, nome: a.nome, matricula: a.matricula, papel: a.papel, t: `Chamei ${col.nome} para ajudar no atendimento ${protFmt(s.get('protocolo'))} (${s.get('empresaNome') || ''}). A conversa já aparece em Meus atendimentos para quem foi chamado.`, em: agora(), tipo: 'msg', chamadoId: ref.id });
    aP.registrar({ operacao: 'Colega chamado para ajudar no atendimento', uid: a.uid, nome: a.nome, papel: a.papel, alvo: s.get('protocolo'), depois: { colega: col.nome } });
    aP.fechar();
  });
  return { ok: true };
});
/** O colega sai da conversa (ou quem está com o chamado tira o colega). */
export const sairAjudaChamado = chamada('sairAjudaChamado', async (req) => {
  const a = await atendente(req), d = req.data || {}, ref = CH.doc(String(d.id || '')), quem = String(d.uid || a.uid);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
    const lista = (s.get('ajudantes') || []) as any[], alvo = lista.find((x) => x.uid === quem);
    if (!alvo) return;
    if (quem !== a.uid && s.get('atendente')?.uid !== a.uid && a.papel !== 'OWNER') throw erro('permission-denied', 'Só o próprio colega ou quem está com o chamado tira alguém da conversa.');
    const resto = lista.filter((x) => x.uid !== quem);
    const aP = await prepararAuditoria(db, tx, 'plataforma');
    tx.update(ref, { ajudantes: resto, ajudantesUids: resto.map((x) => x.uid), atualizadoEm: agora() });
    aP.registrar({ operacao: 'Colega saiu do atendimento', uid: a.uid, nome: a.nome, papel: a.papel, alvo: s.get('protocolo'), antes: { colega: alvo.nome } });
    aP.fechar();
  });
  return { ok: true };
});

/** Lista da equipe para transferir e ver quem está disponível. */
export const listarEquipeSuporte = chamada('listarEquipeSuporte', async (req) => {
  await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const s = await EQUIPE.where('ativo', '==', true).get();
  return { itens: s.docs.map((x) => ({ uid: x.id, nome: x.get('nome'), matricula: x.get('matricula') || (x.get('papel') === 'OWNER' ? 'ADM' : ''), papel: x.get('papel'), presenca: x.get('presenca') || 'offline', presencaEm: x.get('presencaEm') || 0 })).sort((a, b) => String(a.nome).localeCompare(b.nome)) };
});

export const presencaSuporte = chamada('presencaSuporte', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']), st = String(req.data?.status || '');
  if (!['disponivel', 'pausa', 'offline'].includes(st)) throw erro('invalid-argument', 'Status inválido.');
  await EQUIPE.doc(p.uid).update({ presenca: st, presencaEm: agora() });
  // o portal manda a presença a cada minuto: aproveita para distribuir a fila e conferir os prazos
  const motor = await rodarMotor().catch(() => null);
  return { ok: true, motor };
});

// ================================================================================================= ficha da pessoa
/** Matrícula dos usuários da empresa: código da empresa + sequência (1001-0001), criada na primeira consulta. */
async function garantirMatriculas(tid: string, uids: string[]) {
  for (const u of uids) await garantirMatriculaMembro(tid, u).catch(() => null);
}
const pessoa = (m: FirebaseFirestore.DocumentSnapshot, ultimoAcesso: number | null = null) => ({
  uid: m.id, nome: String(m.get('nome') || ''), matricula: m.get('matricula') || '', cpf: fmtCpf(m.get('cpf') || ''), telefone: soDigitos(m.get('telefone') || ''), email: m.get('email') || '',
  papel: m.get('papel'), papelNome: PAPEL[m.get('papel')] || m.get('papel'), status: m.get('status'), lojas: m.get('lojas') || [], suspensoPlataforma: !!m.get('suspensoPlataforma'),
  suspensaoMotivo: m.get('suspensoPlataforma') ? m.get('bloqueioMotivo') || '' : '', bloqueioCodigo: m.get('suspensoPlataforma') ? m.get('bloqueioCodigo') || '' : '', criadoEm: m.get('criadoEm') || null, ultimoAcesso,
});
async function dadosEmpresa(tid: string) {
  const [t, e, l, fin] = await Promise.all([T(tid).get(), EMPRESAS.doc(tid).get(), T(tid).collection('lojas').get(), financeiroEmpresa(tid).catch(() => null)]);
  return {
    tid, nome: String(t.get('nome') || e.get('nomeFantasia') || ''), codigo: t.get('codigo') || codigoEmpresa(tid), idEmpresa: t.get('idEmpresa') || (await garantirIdEmpresa(tid).catch(() => '')), razaoSocial: e.get('razaoSocial') || '', cnpj: e.get('cnpj') || '',
    cidade: [e.get('cidade'), e.get('uf')].filter(Boolean).join('/'), situacao: t.get('situacao') || 'ATIVA', situacaoMotivo: e.get('situacaoMotivo') || '', bloqueioCodigo: e.get('bloqueioCodigo') || '', demo: e.get('demo') === true, criadoEm: e.get('criadoEm') || null,
    plano: e.get('plano') || null, assinatura: e.get('assinatura')?.situacao || null, responsavel: { nome: e.get('responsavelNome') || '', email: e.get('responsavelEmail') || '', telefone: soDigitos(e.get('responsavelTelefone') || '') },
    bloqueioVendas: t.get('bloqueioVendas')?.ativo ? t.get('bloqueioVendas') : null, financeiro: fin, valorMensal: Number(e.get('assinatura')?.valor) || 0, diaVencimento: e.get('assinatura')?.diaVencimento || null,
    lojas: l.docs.map((x) => ({ id: x.id, nome: x.get('nome'), codigo: x.get('codigo'), situacao: x.get('situacao'), suspensaPlataforma: !!x.get('suspensaPlataforma'), suspensaoMotivo: x.get('suspensaPlataforma') ? x.get('situacaoMotivo') || '' : '', bloqueioCodigo: x.get('suspensaPlataforma') ? x.get('bloqueioCodigo') || '' : '' })).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo))),
  };
}

/** Ficha do chamado: quem abriu, empresa, loja e histórico. Cada consulta fica na auditoria (plataforma e empresa). */
export const fichaChamado = chamada('fichaChamado', async (req) => {
  const a = await atendente(req), s = await CH.doc(String(req.data?.id || '')).get();
  if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
  const tid = s.get('tid'), uid = s.get('uid');
  await garantirMatriculas(tid, [uid]);
  const [m, u, emp, hist] = await Promise.all([T(tid).collection('membros').doc(uid).get(), auth.getUser(uid).catch(() => null), dadosEmpresa(tid), CH.where('uid', '==', uid).orderBy('criadoEm', 'desc').limit(8).get()]);
  await db.runTransaction(async (tx) => {
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    aP.registrar({ operacao: 'Ficha do usuário consultada no atendimento', uid: a.uid, nome: a.nome, papel: a.papel, alvo: s.get('protocolo'), motivo: 'Atendimento do SOLUTION' });
    aT.registrar({ operacao: 'SOLUTION consultou a ficha do usuário', uid: a.uid, nome: `${a.nome} (SOLUTION, ${a.matricula})`, papel: 'PLATAFORMA', alvo: uid, motivo: `Atendimento ${protFmt(s.get('protocolo'))}` });
    aP.fechar(); aT.fechar();
  });
  return {
    usuario: m.exists ? { ...pessoa(m, u ? Date.parse(u.metadata.lastSignInTime || '') || null : null), contaBloqueada: !!u?.disabled } : { uid, nome: s.get('nome'), papel: s.get('papel'), papelNome: PAPEL[s.get('papel')] || s.get('papel'), removido: true },
    empresa: emp, loja: s.get('lojaId') ? emp.lojas.find((l) => l.id === s.get('lojaId')) || null : null,
    historico: hist.docs.filter((h) => h.id !== s.id).map((h) => ({ id: h.id, protocolo: h.get('protocolo'), assunto: h.get('assunto'), status: h.get('status'), criadoEm: h.get('criadoEm'), nota: h.get('avaliacao')?.nota || null })),
  };
});

/** Pessoas da empresa (para suspender quem precisa, ex.: administrador de empresa inadimplente). Auditado. */
export const membrosEmpresaSuporte = chamada('membrosEmpresaSuporte', async (req) => {
  const a = await atendente(req), tid = String(req.data?.tid || '');
  const ms = await T(tid).collection('membros').get();
  if (!ms.size) throw erro('not-found', 'Empresa sem usuários ou não encontrada.');
  await garantirMatriculas(tid, ms.docs.map((x) => x.id));
  const ms2 = await T(tid).collection('membros').get();
  await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    aT.registrar({ operacao: 'SOLUTION consultou a lista de usuários', uid: a.uid, nome: `${a.nome} (SOLUTION, ${a.matricula})`, papel: 'PLATAFORMA', alvo: tid, motivo: 'Atendimento do SOLUTION' });
    aT.fechar();
  });
  const ordem = ['ADMIN', 'FINANCEIRO', 'SUPORTE_INT', 'GERENTE', 'VENDEDOR', 'CAIXA'];
  return { itens: ms2.docs.map((x) => pessoa(x)).sort((x, y) => ordem.indexOf(x.papel) - ordem.indexOf(y.papel) || x.nome.localeCompare(y.nome)) };
});

/** Busca empresa pelo código (1001), CNPJ ou nome, para agir sem precisar de um chamado aberto. */
export const buscarEmpresaSuporte = chamada('buscarEmpresaSuporte', async (req) => {
  await atendente(req);
  const q = texto(req.data?.q, 80), dig = soDigitos(q);
  let tids: string[] = [];
  if (req.data?.tid) tids = [String(req.data.tid).slice(0, 60)];
  else if (normIdEmpresa(q)) { const x = await tidPorIdEmpresa(normIdEmpresa(q)); tids = x ? [x] : []; }
  else if (/^\d{4,5}$/.test(dig) && dig.length === q.replace(/\s/g, '').length) tids = [`TENANT-${String(Number(dig) - 1000).padStart(4, '0')}`];
  else if (dig.length === 14) tids = (await EMPRESAS.where('cnpj', '==', dig).limit(3).get()).docs.map((d) => d.id);
  else if (q.length >= 2) { const all = await EMPRESAS.limit(500).get(); const k = q.toLowerCase(); tids = all.docs.filter((d) => `${d.get('nomeFantasia')} ${d.get('razaoSocial')}`.toLowerCase().includes(k)).slice(0, 10).map((d) => d.id); }
  const out = [];
  for (const tid of tids) { const t = await T(tid).get(); if (t.exists) out.push(await dadosEmpresa(tid)); }
  return { itens: out };
});

// ================================================================================================= ações administrativas
const MOTIVOS: Record<string, string> = Object.fromEntries(Object.entries(MOTIVOS_BLOQUEIO).map(([k, v]) => [k, v.nome]));

/**
 * acao: VENDAS (bloquear/liberar vendas da empresa), LOJA (suspender/reativar), USUARIO (suspender/reativar) ou
 * EMPRESA (suspender/reativar o ambiente inteiro). ativar=true desfaz. Motivo obrigatório; aviso ao administrador.
 */
export const acaoSuporte = chamada('acaoSuporte', async (req) => {
  const a = await atendente(req), d = req.data || {}, acao = String(d.acao || ''), tid = String(d.tid || ''), ativar = d.ativar === true;
  const cat = d.categoria in MOTIVOS ? d.categoria : 'OUTRO', obs = texto(d.motivo, 300), motivo = `${MOTIVOS[cat]}${obs ? ': ' + obs : ''}`;
  if (!ativar && obs.length < 3 && cat === 'OUTRO') throw erro('invalid-argument', 'Escreva o motivo.');
  if (!['VENDAS', 'LOJA', 'USUARIO', 'EMPRESA'].includes(acao)) throw erro('invalid-argument', 'Ação inválida.');
  const tRef = T(tid), quem = `${a.nome} (SOLUTION, ${a.matricula})`;
  let revogar: string | null = null, resumo = '';
  await db.runTransaction(async (tx) => {
    const t = await tx.get(tRef); if (!t.exists) throw erro('not-found', 'Empresa não encontrada.');
    const lRef = acao === 'LOJA' ? tRef.collection('lojas').doc(String(d.lojaId || '')) : null, mRef = acao === 'USUARIO' ? tRef.collection('membros').doc(String(d.uid || '')) : null;
    const eRef = acao === 'EMPRESA' ? EMPRESAS.doc(tid) : null;
    const [l, m, e] = await Promise.all([lRef ? tx.get(lRef) : null, mRef ? tx.get(mRef) : null, eRef ? tx.get(eRef) : null]);
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    const reg = (op: string, alvo: string) => { aP.registrar({ operacao: op, uid: a.uid, nome: a.nome, papel: a.papel, alvo, motivo }); aT.registrar({ operacao: op, uid: a.uid, nome: quem, papel: 'PLATAFORMA', alvo, motivo }); resumo = op; };
    if (acao === 'VENDAS') {
      tx.update(tRef, { bloqueioVendas: ativar ? null : { ativo: true, motivo, categoria: cat, codigo: codigoBloqueio('V', cat), em: agora(), por: quem } });
      reg(ativar ? 'Vendas da empresa liberadas pelo SOLUTION' : 'Vendas da empresa bloqueadas pelo SOLUTION', tid);
      notificar(tx, tid, 'ADMIN', 'SITUACAO_EMPRESA', ativar ? 'As vendas da sua empresa foram liberadas pelo SOLUTION.' : `As vendas da sua empresa foram bloqueadas pelo SOLUTION. Motivo: ${motivo}. Fale com o SOLUTION.`);
    } else if (acao === 'LOJA') {
      if (!l?.exists) throw erro('not-found', 'Loja não encontrada.');
      if (!ativar) tx.update(lRef!, { situacao: 'INATIVA', suspensaPlataforma: true, situacaoMotivo: motivo, bloqueioCategoria: cat, bloqueioCodigo: codigoBloqueio('L', cat), situacaoEm: agora(), situacaoAntesSuspensao: l.get('situacao') });
      else { if (!l.get('suspensaPlataforma')) throw erro('failed-precondition', 'Esta loja não foi suspensa pela plataforma.'); tx.update(lRef!, { situacao: l.get('situacaoAntesSuspensao') || 'ATIVA', suspensaPlataforma: false, situacaoMotivo: `Reativada pelo SOLUTION`, situacaoEm: agora() }); }
      reg(ativar ? `Loja ${l.get('nome')} reativada pelo SOLUTION` : `Loja ${l.get('nome')} suspensa pelo SOLUTION`, l.id);
      notificar(tx, tid, 'ADMIN', 'SITUACAO_EMPRESA', ativar ? `A loja ${l.get('nome')} foi reativada pelo SOLUTION.` : `A loja ${l.get('nome')} foi suspensa pelo SOLUTION. Motivo: ${motivo}.`, undefined, l.id);
    } else if (acao === 'USUARIO') {
      if (!m?.exists) throw erro('not-found', 'Usuário não encontrado.');
      if (!ativar) { tx.update(mRef!, { status: 'BLOQUEADO', suspensoPlataforma: true, bloqueioMotivo: motivo, bloqueioCategoria: cat, bloqueioCodigo: codigoBloqueio('U', cat), bloqueioEm: agora(), bloqueioPor: quem, statusAntesSuspensao: m.get('status') }); revogar = m.id; }
      else { if (!m.get('suspensoPlataforma')) throw erro('failed-precondition', 'Este usuário não foi suspenso pela plataforma.'); tx.update(mRef!, { status: m.get('statusAntesSuspensao') === 'BLOQUEADO' ? 'BLOQUEADO' : 'ATIVO', suspensoPlataforma: false, bloqueioMotivo: null, bloqueioEm: agora(), bloqueioPor: quem }); }
      reg(ativar ? `Usuário ${m.get('nome')} reativado pelo SOLUTION` : `Usuário ${m.get('nome')} (${PAPEL[m.get('papel')] || m.get('papel')}) suspenso pelo SOLUTION`, m.id);
      notificar(tx, tid, 'ADMIN', 'SITUACAO_EMPRESA', ativar ? `${m.get('nome')} foi reativado pelo SOLUTION.` : `${m.get('nome')} foi suspenso pelo SOLUTION. Motivo: ${motivo}.`);
    } else {
      if (!e?.exists) throw erro('not-found', 'Empresa não encontrada.');
      const situacao = ativar ? 'ATIVA' : 'SUSPENSA';
      if (t.get('situacao') === situacao) throw erro('failed-precondition', `A empresa já está ${ativar ? 'ativa' : 'suspensa'}.`);
      tx.update(eRef!, { situacao, situacaoMotivo: motivo, situacaoEm: agora(), situacaoAuto: false, bloqueioCategoria: ativar ? null : cat, bloqueioCodigo: ativar ? null : codigoBloqueio('E', cat) });
      tx.update(tRef, { situacao, bloqueio: ativar ? null : { categoria: cat, codigo: codigoBloqueio('E', cat), motivo, em: agora() } });
      reg(ativar ? 'Ambiente da empresa reativado pelo SOLUTION' : 'Ambiente da empresa suspenso pelo SOLUTION', tid);
      notificar(tx, tid, 'ADMIN', 'SITUACAO_EMPRESA', ativar ? 'O ambiente da sua empresa foi reativado.' : `O ambiente da sua empresa foi suspenso. Motivo: ${motivo}. Fale com o SOLUTION.`);
    }
    aP.fechar(); aT.fechar();
  });
  if (revogar) await auth.revokeRefreshTokens(revogar).catch(() => null);
  // registra na conversa (nota interna) quando a ação partiu de um chamado
  if (d.chamado) {
    const nRef = CH.doc(String(d.chamado)).collection('interno').doc('notas');
    await db.runTransaction(async (tx) => { const n = await tx.get(nRef); tx.set(nRef, { itens: [...(n.get('itens') || []), { t: `${resumo}. Motivo: ${motivo}`, em: agora(), por: assinatura(a), uid: a.uid, acao: true }].slice(-200) }); }).catch(() => null);
  }
  return { ok: true, resumo };
});

// ================================================================================================= equipe técnica
/** O atendente abre um chamado técnico (dúvida que não sabe responder) para o Admin Master. */
export const abrirChamadoTecnico = chamada('abrirChamadoTecnico', async (req) => {
  const a = await atendente(req), d = req.data || {}, assunto = [texto(d.tipo, 60), texto(d.assunto, 140)].filter(Boolean).join(' · '), t = texto(d.texto, 4000), prioridade = ['BAIXA', 'NORMAL', 'ALTA', 'URGENTE'].includes(d.prioridade) ? d.prioridade : 'NORMAL';
  if (assunto.length < 3 || (!t && !d.anexo)) throw erro('invalid-argument', 'Escreva o assunto e a dúvida.');
  // pedido de QR Code novo do autenticador: o e-mail é o que a pessoa informou ao SOLUTION no atendimento
  const emailQr = d.pedido === 'QR_AUTENTICADOR' ? String(d.emailQr || '').trim().toLowerCase() : '';
  if (d.pedido === 'QR_AUTENTICADOR' && (!emailValido(emailQr) || !d.chamado)) throw erro('invalid-argument', 'Informe o e-mail que a pessoa passou no atendimento.');
  const ref = TEC.doc();
  const arquivo = d.anexo ? await salvarAnexo(`tecnico/${ref.id}`, d.anexo, a.uid) : null;
  const ch = d.chamado ? await CH.doc(String(d.chamado)).get() : null, prazoTec = ((await configSuporte()).prazoTecnicoHoras || 72) * 3600e3;
  const numero = await db.runTransaction(async (tx) => {
    const k = await tx.get(CONTADORES), n = (Number(k.get('tecnico')) || 0) + 1, num = `TEC-${String(n).padStart(5, '0')}`;
    tx.set(CONTADORES, { tecnico: n }, { merge: true });
    tx.create(ref, { numero: num, assunto, prioridade, status: 'ABERTO', prazoEm: agora() + prazoTec, avisarPessoa: d.avisarPessoa !== false, criadoPor: { uid: a.uid, nome: a.nome, matricula: a.matricula }, criadoEm: agora(), atualizadoEm: agora(), naoLidoTecnico: true, naoLidoSuporte: false,
      ...(emailQr ? { pedidoQr: { email: emailQr, pedidoPor: a.nome, em: agora() } } : {}),
      chamadoId: ch?.exists ? ch.id : null, protocolo: ch?.exists ? ch.get('protocolo') : null, empresaNome: ch?.exists ? ch.get('empresaNome') : null, empresaCodigo: ch?.exists ? ch.get('empresaCodigo') || codigoEmpresa(ch.get('tid')) : null,
      msgs: [{ de: 'suporte', t: t || `Arquivo: ${arquivo!.nome}`, em: agora(), por: assinatura(a), uid: a.uid, ...(arquivo ? { arquivo } : {}) }, { de: 'sistema', t: `Chamado técnico ${num} recebido. Prioridade ${prioridade.toLowerCase()}. A equipe técnica responde em até ${Math.round(prazoTec / 3600e3)} horas (até ${new Date(agora() + prazoTec - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ').replace(/^(\d{4})-(\d\d)-(\d\d)/, '$3/$2/$1')}). Você recebe a resposta aqui e por e-mail.`, em: agora() + 1, por: 'Sistema' }] });
    return num;
  });
  if (ch?.exists) {
    const nRef = ch.ref.collection('interno').doc('notas');
    await db.runTransaction(async (tx) => {
      const [n, c2] = await Promise.all([tx.get(nRef), tx.get(ch.ref)]);
      tx.set(nRef, { itens: [...(n.get('itens') || []), { t: `Chamado técnico ${numero} aberto para a equipe técnica: ${assunto}`, em: agora(), por: assinatura(a), uid: a.uid, tecnico: ref.id }].slice(-200) });
      const up: any = { tecnicoId: ref.id, tecnicoNumero: numero, tecnicoPrazoEm: agora() + prazoTec };
      // avisa a pessoa no chat (aviso automático: não conta para o encerramento por falta de resposta)
      if (d.avisarPessoa !== false && c2.get('status') !== 'CONCLUIDO') Object.assign(up, { naoLidoUsuario: true, atualizadoEm: agora(), msgs: [...(c2.get('msgs') || []), { de: 'atendente', t: `Encaminhei a sua dúvida para a nossa equipe técnica. O prazo de resposta é de até ${Math.round(prazoTec / 3600e3)} horas e a resposta chega no seu e-mail cadastrado (protocolo ${protFmt(c2.get('protocolo'))}). Você também é avisado aqui no sistema.`, em: agora(), por: assinatura(a), auto: true }].slice(-MAX_MSGS) });
      tx.update(ch.ref, up);
    }).catch(() => null);
  }
  return { id: ref.id, numero };
});

/** Resposta no chamado técnico: o Admin Master responde como equipe técnica; o suporte complementa. Ao concluir, guarda a causa raiz e se repete um chamado anterior. */
export const responderChamadoTecnico = chamada('responderChamadoTecnico', async (req) => {
  const a = await atendente(req), d = req.data || {}, ref = TEC.doc(String(d.id || '')), t = texto(d.texto, 4000);
  if (!t && !d.anexo && !d.concluir) throw erro('invalid-argument', 'Escreva a resposta.');
  { const s0 = await ref.get(); if (s0.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'Este chamado técnico foi concluído. Para outra dúvida, abra um novo chamado técnico.'); }
  const arquivo = d.anexo ? await salvarAnexo(`tecnico/${ref.id}`, d.anexo, a.uid) : null;
  const tecnico = a.papel === 'OWNER' && !d.comoSuporte; // no portal SOLUTION o Admin Master fala como suporte, não como equipe técnica
  // ao concluir: causa raiz (lista fixa + detalhe) e, se for o caso, qual chamado anterior este repete
  const CAUSAS = ['Erro do sistema', 'Configuração da empresa', 'Uso ou treinamento', 'Integração externa', 'Dúvida de regra do sistema', 'Pedido de melhoria', 'Não identificada', 'Outro'];
  if (d.concluir && d.causa && !CAUSAS.includes(String(d.causa.tipo || ''))) throw erro('invalid-argument', 'Escolha a causa na lista.');
  const causa = d.concluir && d.causa ? { tipo: String(d.causa.tipo), texto: texto(d.causa.texto, 300), por: a.nome, em: agora() } : null;
  const repeteRef = d.concluir && d.repeteDe && String(d.repeteDe) !== ref.id ? TEC.doc(String(d.repeteDe)) : null;
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); if (!s.exists) throw erro('not-found', 'Chamado técnico não encontrado.');
    if (s.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'Este chamado técnico foi concluído. Para outra dúvida, abra um novo chamado técnico.');
    const o = repeteRef ? await tx.get(repeteRef) : null; if (repeteRef && !o?.exists) throw erro('not-found', 'O chamado técnico repetido não foi encontrado.');
    const msgs = t || arquivo ? [{ de: tecnico ? 'tecnico' : 'suporte', t: t || `Arquivo: ${arquivo!.nome}`, em: agora(), por: tecnico ? `${a.nome} · Equipe técnica` : assinatura(a), uid: a.uid, ...(arquivo ? { arquivo } : {}) }] : [];
    if (tecnico && msgs.length && !s.get('respondidoTecnicoEm')) msgs.push({ de: 'sistema', t: 'A equipe técnica respondeu. Atendente: confira e encaminhe a resposta para a pessoa (Encaminhar resposta por e-mail).', em: agora() + 1, por: 'Sistema' } as any);
    if (d.concluir) msgs.push({ de: 'sistema', t: `Chamado técnico concluído por ${a.nome}.${causa ? ` Causa: ${causa.tipo}${causa.texto ? ` (${causa.texto})` : ''}.` : ''}${o?.exists ? ` Repete o ${o.get('numero')}.` : ''} Ele não recebe mais mensagens: para outra dúvida, abra um novo chamado técnico.`, em: agora() + 2, por: 'Sistema' } as any);
    const status = d.concluir ? 'CONCLUIDO' : msgs.some((m: any) => m.de !== 'sistema') ? (tecnico ? 'RESPONDIDO' : 'ABERTO') : s.get('status');
    tx.update(ref, { msgs: [...(s.get('msgs') || []), ...msgs].slice(-MAX_MSGS), status, atualizadoEm: agora(), ...(d.concluir ? { concluidoEm: agora(), concluidoPor: a.nome } : {}), ...(causa ? { causa } : {}), ...(o?.exists ? { repeteDe: { id: o.id, numero: o.get('numero') } } : {}), ...(tecnico && msgs.length && !s.get('respondidoTecnicoEm') ? { respondidoTecnicoEm: agora(), noPrazo: agora() <= (Number(s.get('prazoEm')) || Infinity) } : {}),
      ...(msgs.length ? (tecnico ? { naoLidoSuporte: true, naoLidoTecnico: false } : { naoLidoTecnico: true, naoLidoSuporte: false }) : {}) });
    if (o?.exists) tx.update(o.ref, { repetidos: [...(o.get('repetidos') || []).filter((x: any) => x.id !== ref.id), { id: ref.id, numero: s.get('numero'), em: agora() }].slice(-50) });
  });
  if (!d.concluir) return { ok: true };
  // ao concluir: manda sozinho por e-mail a solução para a pessoa (se ainda não foi encaminhada) e o retorno para o atendente
  const auto: { pessoa?: string | null; atendente?: string | null; avisos: string[] } = { avisos: [] };
  const fim = await ref.get(), resp = [...(fim.get('msgs') || [])].reverse().find((m: any) => m.de === 'tecnico');
  if (resp && fim.get('chamadoId') && !fim.get('encaminhado')) {
    try {
      const bruto = String(resp.t || ''), pc = bruto.split(/para o cliente\s*:/i);
      const msg = (pc.length > 1 ? pc[pc.length - 1] : bruto).trim().slice(0, 4000), limpa = msg.replace(/^#{1,6}\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^>\s?/gm, '').trim();
      const { encaminharTec } = await import('./suporteExtra');
      const r: any = await encaminharTec(a, ref, msg, limpa, fim);
      auto.pessoa = r.emailEnviado ? r.email : null; if (r.emailErro) auto.avisos.push(r.emailErro);
    } catch (e: any) { auto.avisos.push(`Pessoa: ${e?.message || e}`); }
  }
  if (resp && tecnico && !fim.get('retornoEmailEm')) {
    try { const r = await retornoAtendente(ref, undefined, a.nome); auto.atendente = r.email; } catch (e: any) { auto.avisos.push(`Atendente: ${e?.message || e}`); }
  }
  return { ok: true, auto };
});

export const lerChamadoTecnico = chamada('lerChamadoTecnico', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  await TEC.doc(String(req.data?.id || '')).update(p.papel === 'OWNER' ? { naoLidoTecnico: false } : { naoLidoSuporte: false });
  return { ok: true };
});

// ================================================================================================= cadastro da equipe
function senhaProvisoria() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ', l = 'abcdefghijkmnopqrstuvwxyz', N = '23456789', S = '@#$%&*!';
  const todos = L + l + N + S, base = [L, l, N, S].map((g) => g[randomInt(g.length)]);
  while (base.length < 12) base.push(todos[randomInt(todos.length)]);
  for (let i = base.length - 1; i > 0; i--) { const j = randomInt(i + 1); [base[i], base[j]] = [base[j], base[i]]; }
  return base.join('');
}
const textoAcesso = (nome: string, matricula: string, email: string, senha: string, url: string) =>
  `Olá, ${primeiro(nome)}! Você foi cadastrado(a) na equipe do SOLUTION.\n\nMatrícula: ${matricula}\nPortal: ${url}\nLogin: a sua matrícula (só os números: ${String(matricula).replace(/^M/, '')}) ou o e-mail ${email}\nSenha provisória: ${senha}\n\nNo primeiro acesso:\n1. Entre com o login e a senha provisória.\n2. Crie a sua senha nova (a provisória deixa de valer).\n3. Ative a verificação em duas etapas com o Google Authenticator (baixe na loja do celular e leia o QR Code que aparece na tela).\n\nSem o código do Google Authenticator o portal não abre. Não compartilhe a sua senha com ninguém.`;

/**
 * Admin Master cadastra (ou reenvia o acesso de) um atendente: matrícula SUP-0001…, senha provisória, e-mail com o
 * login e o texto pronto para o WhatsApp. O atendente troca a senha e ativa o Google Authenticator no primeiro acesso.
 */
export const cadastrarAtendente = chamada('cadastrarAtendente', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), d = req.data || {};
  const reenviar = !!d.uid, nome = texto(d.nome, 120), email = String(d.email || '').trim().toLowerCase(), telefone = soDigitos(d.telefone), cpf = soDigitos(d.cpf);
  let uid = String(d.uid || ''), matricula = '', destino = { nome, email, telefone };
  if (reenviar) {
    const u = await EQUIPE.doc(uid).get();
    if (!u.exists || u.get('papel') !== 'SUPORTE') throw erro('not-found', 'Atendente não encontrado.');
    if (u.get('ativo') !== true) throw erro('failed-precondition', 'Reative o atendente antes de reenviar o acesso.');
    destino = { nome: u.get('nome'), email: u.get('email'), telefone: u.get('telefone') || '' }; matricula = u.get('matricula') || '';
  } else {
    if (nome.length < 5 || !nome.includes(' ')) throw erro('invalid-argument', 'Informe o nome completo.');
    if (!emailValido(email)) throw erro('invalid-argument', 'Informe um e-mail válido.');
    if (telefone.length < 10 || telefone.length > 13) throw erro('invalid-argument', 'Informe o WhatsApp com DDD.');
    let user;
    try { user = await auth.getUserByEmail(email); } catch { user = null; }
    if (user && (user.customClaims || {}).tid) throw erro('failed-precondition', 'Este e-mail já é de um usuário de empresa. Use outro e-mail para a equipe do suporte.');
    if (user && (user.customClaims || {}).plat === 'OWNER') throw erro('failed-precondition', 'Este e-mail é da conta do Admin Master.');
    if (!user) user = await auth.createUser({ email, displayName: nome, emailVerified: false, password: senhaProvisoria() });
    uid = user.uid;
    const cl = user.customClaims || {};
    await auth.setCustomUserClaims(uid, { ...(cl.exige2fa ? { exige2fa: true, mfa: cl.mfa, mfas: cl.mfas || [] } : {}), plat: 'SUPORTE' });
    matricula = await db.runTransaction(async (tx) => {
      const [k, ant] = await Promise.all([tx.get(CONTADORES), tx.get(EQUIPE.doc(uid))]);
      const mat = ant.get('matricula') || `SUP-${String((Number(k.get('matriculaSuporte')) || 0) + 1).padStart(4, '0')}`;
      const aP = await prepararAuditoria(db, tx, 'plataforma');
      if (!ant.get('matricula')) tx.set(CONTADORES, { matriculaSuporte: (Number(k.get('matriculaSuporte')) || 0) + 1 }, { merge: true });
      tx.set(EQUIPE.doc(uid), { nome, email, telefone, cpf: cpf || null, matricula: mat, papel: 'SUPORTE', ativo: true, criadoEm: ant.get('criadoEm') || agora(), criadoPor: p.uid, presenca: 'offline' }, { merge: true });
      aP.registrar({ operacao: 'Atendente do suporte cadastrado', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: uid, depois: { nome, email, matricula: mat } });
      aP.fechar();
      return mat;
    });
  }
  matricula = await garantirMatriculaSuporte(uid);
  const senha = senhaProvisoria();
  await auth.updateUser(uid, { password: senha, displayName: destino.nome });
  await auth.revokeRefreshTokens(uid);
  await EQUIPE.doc(uid).update({ trocarSenha: true, acessoEnviadoEm: agora() });
  const url = urlSuporte(), msg = textoAcesso(destino.nome, matricula, destino.email, senha, url);
  const r = emailLigado() ? await enviarEmail(destino.email, 'Seu acesso ao SOLUTION', msg, 'acesso-suporte') : { ok: false, erro: 'E-mail automático desligado (Brevo não configurado).' };
  return { uid, matricula, login: destino.email, senha, url, telefone: destino.telefone, mensagem: msg, emailEnviado: r.ok, emailErro: r.ok ? null : r.erro || null };
});

/** Ativa/desativa o atendente (desativado sai na hora de todos os aparelhos). */
export const ativarAtendente = chamada('ativarAtendente', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), uid = String(req.data?.uid || ''), ativo = req.data?.ativo === true;
  if (uid === p.uid) throw erro('failed-precondition', 'Você não pode desativar o próprio acesso.');
  await db.runTransaction(async (tx) => {
    const u = await tx.get(EQUIPE.doc(uid));
    if (!u.exists || u.get('papel') === 'OWNER') throw erro('failed-precondition', 'Só a equipe de suporte pode ser alterada aqui.');
    const a = await prepararAuditoria(db, tx, 'plataforma');
    tx.update(EQUIPE.doc(uid), { ativo, ...(ativo ? {} : { presenca: 'offline' }) });
    a.registrar({ operacao: ativo ? 'Acesso de suporte reativado' : 'Acesso de suporte desativado', uid: p.uid, nome: p.nome, papel: 'OWNER', alvo: uid });
    a.fechar();
  });
  if (!ativo) await auth.revokeRefreshTokens(uid);
  return { ok: true };
});

/** Depois que o atendente cria a senha nova no primeiro acesso. */
export const senhaTrocadaSuporte = chamada('senhaTrocadaSuporte', async (req) => {
  const uid = req.auth?.uid; if (!uid || !req.auth?.token.plat) throw erro('permission-denied', 'Só para a equipe da plataforma.');
  await EQUIPE.doc(uid).update({ trocarSenha: false, senhaTrocadaEm: agora() });
  return { ok: true };
});

// ================================================================================================= formulário de identificação
/** Monta a bolha de perguntas (empresa, e-mail, matrícula, protocolo, motivo, data e ordem) já preenchida com o que se sabe. */
export async function montarFormulario(s: FirebaseFirestore.DocumentSnapshot) {
  const tid = String(s.get('tid')), uid = String(s.get('uid'));
  const [e, mat] = await Promise.all([EMPRESAS.doc(tid).get(), garantirMatriculaMembro(tid, uid).catch(() => '')]);
  const hoje = new Date(agora() - 3 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('/');
  return { respondido: false, campos: [
    { k: 'empresa', rot: 'Nome da empresa', v: String(s.get('empresaNome') || ''), obrig: true },
    { k: 'email', rot: 'E-mail da empresa', v: String(e.get('responsavelEmail') || ''), obrig: true },
    { k: 'matricula', rot: 'Matrícula', v: String(mat || ''), obrig: false },
    { k: 'protocolo', rot: 'Protocolo do atendimento', v: protFmt(s.get('protocolo')), obrig: false, fixo: true },
    { k: 'motivo', rot: 'Motivo do atendimento', v: '', obrig: true },
    { k: 'data', rot: 'Data', v: hoje, obrig: false, fixo: true },
    { k: 'ordem', rot: 'Número da ordem', v: String(s.get('ordemProtocolo') || ''), obrig: false, dica: 'VEN-000123 (se for sobre uma venda)' },
  ] };
}
export const enviarFormularioChamado = chamada('enviarFormularioChamado', async (req) => {
  const a = await atendente(req), ref = CH.doc(String(req.data?.id || ''));
  const s0 = await ref.get(); if (!s0.exists) throw erro('not-found', 'Chamado não encontrado.');
  if (s0.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'Este atendimento já foi encerrado.');
  const form = await montarFormulario(s0);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    tx.update(ref, { naoLidoUsuario: true, atualizadoEm: agora(), msgs: [...(s.get('msgs') || []), { de: 'atendente', t: 'Para agilizar o seu atendimento, confira e complete os dados abaixo e toque em Enviar.', em: agora(), por: assinatura(a), formulario: form }].slice(-MAX_MSGS) });
  });
  return { ok: true };
});

// ================================================================================================= equipe técnica: IA e retorno por e-mail
/** O que o DATACON realmente faz (a IA só pode orientar com base nisto). */
const FATOS_DATACON = [
  'Login (um campo só): administrador entra com o CNPJ da empresa, o e-mail, o CPF ou a matrícula; gerente, vendedor e caixa com o CPF ou a matrícula (M + 7 números). A loja só é perguntada depois da senha, quando a pessoa tem mais de uma. Senha esquecida: o administrador toca em Esqueci a senha com o CNPJ ou o e-mail e recebe o link no e-mail; gerente, vendedor e caixa tocam em Esqueci a senha com o CPF ou a matrícula, o administrador é avisado e gera o Link de nova senha em Gerentes e vendedores.',
  'Google Autenticador: se a pessoa perdeu o celular ou o aplicativo, o atendente do SOLUTION pergunta no chat o e-mail onde ela quer receber e usa "Pedir QR Code novo" na ficha; o pedido chega à equipe técnica com esse e-mail e o Admin Master toca em "Enviar QR Code". Vai um link por e-mail, válido por 24 horas; o código antigo vale até o novo ser usado. Não existem códigos de backup. Nunca sugira outro e-mail: use o que o SOLUTION mandou.',
  'Resetar o sistema da pessoa (SOLUTION e Admin Master, na ficha do atendimento): desconecta todos os aparelhos, limpa os dados guardados no navegador/app, destrava tentativas erradas de senha do caixa e do autenticador. A pessoa entra de novo com login e senha.',
  'Cancelamento de venda: só o SOLUTION faz, a pedido do gerente ou do administrador da loja; estorno sempre em dinheiro, descontado do caixa da loja. Ordem sem pagamento em 1 hora é cancelada sozinha.',
  'Cadastro de lojas, gerentes e vendedores: só o administrador da empresa.',
  'DATACON CAIXA: entrada rápida com matrícula e senha do caixa da loja, ou login completo. Fechamento em 4 passos; diferença exige justificativa.',
  'DATACON Gestor: app do celular do administrador e do gerente (vendas do dia, abrir e fechar caixa, chat com o SOLUTION).',
  'Robô de diagnóstico (ficha do atendimento e chamado técnico): confere conta, empresa, lojas, matrícula, autenticador, entrada do caixa, caixa esquecido e erros do servidor das últimas 48 horas, e corrige com um toque (desbloquear caixa/autenticador, gerar matrícula, religar acesso, reativar conta).',
  'Ferramentas por e-mail da equipe técnica: criar senha nova, links de acesso com a matrícula, pedir prints (evidências) e QR Code novo do autenticador, sempre para o e-mail que a pessoa informou no atendimento.',
  '"Receber" no DATACON CAIXA é receber o PAGAMENTO das vendas (não existe recebimento de mercadoria no caixa; entrada de produtos é no Estoque). Venda que não aparece no caixa para receber: 1) o vendedor precisa ter finalizado a venda (fica "Aguardando pagamento"); 2) o caixa precisa estar aberto na MESMA loja da venda; 3) venda sem pagamento em 1 hora é cancelada sozinha e some; 4) venda com desconto acima do limite fica "Desconto pendente" até o gerente autorizar; 5) busque pelo número da ordem (VEN-…) ou nome do cliente e toque em Atualizar.',
];
const SIS_TECNICO = `Você ajuda o Admin Master (equipe técnica do DATACON) a responder um chamado que o atendente do SOLUTION não soube resolver.
Fatos do sistema (use só estes; não invente funções, telas, códigos de backup ou prazos):
- ${FATOS_DATACON.join('\n- ')}
Formato OBRIGATÓRIO, em português do Brasil, texto simples (sem tabelas, sem títulos com #, sem negrito, sem linhas ---), entre 80 e 160 palavras, SEMPRE completo (nunca pare no meio), cada parte em linhas separadas:
Causa provável: uma frase.
O que fazer:
1. passo curto
2. passo curto
(de 3 a 5 passos, cada um em uma linha)
Para o cliente: uma ou duas frases educadas e completas que o atendente pode mandar.
Entenda primeiro o que a pessoa quis dizer; se for ambíguo, escolha a leitura mais comum no dia a dia de uma loja.
Se faltar informação, troque os passos por uma única pergunta objetiva do que precisa ser verificado.
Use o resultado do robô quando houver: aponte a causa e a correção dele.`;
/** Tira markdown pesado da resposta da IA (tabelas, títulos, negrito, separadores) e limita o tamanho. */
function textoLimpo(t: string) {
  return String(t || '').replace(/^\s*\|?\s*-{3,}.*$/gm, '').replace(/^\s*\|(.+)\|\s*$/gm, (_m, l) => l.split('|').map((x: string) => x.trim()).filter(Boolean).join(' · '))
    .replace(/^#{1,6}\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*[-*_]{3,}\s*$/gm, '').replace(/^>\s?/gm, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 1800);
}
/** Sugestão de resposta da IA para o Admin Master no chamado técnico (sem IA: aviso). */
export const iaTecnico = chamada('iaTecnico', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const t = await TEC.doc(String(req.data?.id || '')).get(); if (!t.exists) throw erro('not-found', 'Chamado técnico não encontrado.');
  const { modeloPlataforma, chat } = await import('./ia');
  const m = await modeloPlataforma().catch(() => null);
  if (!m) return { texto: '', aviso: 'Provedor de IA não configurado (Admin Master → Provedor de IA).' };
  const conversa = (t.get('msgs') || []).slice(-30).map((x: any) => `${x.de === 'tecnico' ? 'EQUIPE TÉCNICA' : x.de === 'sistema' ? 'SISTEMA' : 'ATENDENTE'}: ${String(x.t || '').slice(0, 1200)}`).join('\n');
  // mais contexto: a conversa original com a pessoa, o robô de diagnóstico (roda se ainda não rodou), artigos da base e casos parecidos já resolvidos
  let original = '', baseTxt = '', casos = '';
  const ch = t.get('chamadoId') ? await CH.doc(String(t.get('chamadoId'))).get().catch(() => null) : null;
  if (ch?.exists) {
    original = `\n\nAtendimento original (${PAPEL[ch.get('papel')] || ch.get('papel')}, ${ch.get('empresaNome')}${ch.get('lojaNome') ? `, ${ch.get('lojaNome')}` : ''}):\n` + (ch.get('msgs') || []).filter((x: any) => !x.aviso && x.de !== 'interno').slice(-16).map((x: any) => `${x.de === 'user' ? 'PESSOA' : x.de === 'bot' ? 'ASSISTENTE' : 'ATENDENTE'}: ${String(x.t || '').slice(0, 500)}`).join('\n');
    if (!t.get('diagnostico')) { try { const { diagnosticoParaIA } = await import('./tecnicoFerramentas'); const d = await diagnosticoParaIA(ch); if (d) await t.ref.update({ diagnostico: d }).catch(() => null); (t as any)._dg = d; } catch { /* sem robô */ } }
  }
  const chave = `${t.get('assunto')} ${(t.get('msgs') || [])[0]?.t || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w: string) => w.length >= 5);
  if (chave.length) {
    const [kb, ant] = await Promise.all([db.collection('baseConhecimento').where('ativo', '==', true).limit(150).get().catch(() => null), TEC.where('status', '==', 'CONCLUIDO').limit(60).get().catch(() => null)]);
    const nota = (txt: string) => chave.reduce((a: number, w: string) => a + (txt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(w) ? 1 : 0), 0);
    baseTxt = (kb?.docs || []).map((d) => ({ d, n: nota(`${d.get('titulo')} ${(d.get('palavras') || []).join(' ')}`) })).filter((x) => x.n >= 1).sort((a, b) => b.n - a.n).slice(0, 2).map((x) => `- ${x.d.get('titulo')}: ${String(x.d.get('texto') || '').slice(0, 600)}`).join('\n');
    casos = (ant?.docs || []).filter((d) => d.id !== t.id).map((d) => ({ d, n: nota(String(d.get('assunto') || '')) })).filter((x) => x.n >= 1).sort((a, b) => b.n - a.n).slice(0, 2).map((x) => { const r = [...(x.d.get('msgs') || [])].reverse().find((y: any) => y.de === 'tecnico'); return r ? `- ${x.d.get('assunto')}: ${String(r.t).slice(0, 400)}` : ''; }).filter(Boolean).join('\n');
  }
  try {
    const dg = t.get('diagnostico') || (t as any)._dg, diag = dg ? `\n\nRobô de diagnóstico (${new Date(dg.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}): ${dg.resumo}\n${(dg.itens || []).filter((i: any) => i.status !== 'ok').map((i: any) => `- ${i.titulo}: ${i.detalhe}`).join('\n') || '- tudo certo'}` : '\n\n(O robô de diagnóstico ainda não rodou: se for problema de acesso, sugira rodar o robô na ficha.)';
    const r = (await chat(m, SIS_TECNICO, `Assunto: ${t.get('assunto')}${diag}${original}\n\nConversa do chamado técnico:\n${conversa}${baseTxt ? `\n\nArtigos da base de conhecimento:\n${baseTxt}` : ''}${casos ? `\n\nCasos parecidos já resolvidos pela equipe técnica:\n${casos}` : ''}`, false, 1800)).trim();
    return { texto: textoLimpo(r) };
  } catch (e: any) { return { texto: '', aviso: `A IA não respondeu (${String(e?.message || e).slice(0, 80)}).` }; }
});
/** Admin Master manda a resposta do chamado técnico por e-mail para o atendente que abriu (e, se pedir, para a empresa). */
export const emailRetornoTecnico = chamada('emailRetornoTecnico', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), d = req.data || {}, ref = TEC.doc(String(d.id || ''));
  return retornoAtendente(ref, d.texto, p.nome);
});
/** E-mail de retorno ao atendente que abriu o chamado técnico (também automático ao concluir). */
async function retornoAtendente(ref: FirebaseFirestore.DocumentReference, txt?: string, quem = 'Equipe') {
  const d = { texto: txt }, p = { nome: quem };
  const t = await ref.get(); if (!t.exists) throw erro('not-found', 'Chamado técnico não encontrado.');
  const resp = String(d.texto || [...(t.get('msgs') || [])].reverse().find((m: any) => m.de === 'tecnico')?.t || '').trim();
  if (resp.length < 3) throw erro('failed-precondition', 'Responda o chamado antes de mandar o retorno.');
  if (!emailLigado()) throw erro('failed-precondition', 'E-mail automático desligado (Brevo não configurado).');
  const u = await EQUIPE.doc(String(t.get('criadoPor')?.uid || '')).get(), email = String(u.get('email') || '');
  if (!email) throw erro('failed-precondition', 'O atendente não tem e-mail cadastrado.');
  const r = await enviarEmail(email, `Retorno do chamado técnico ${t.get('numero')} · ${t.get('assunto')}`, `Olá, ${primeiro(u.get('nome'))}!\n\nA equipe técnica respondeu o chamado ${t.get('numero')}${t.get('protocolo') ? ` (atendimento ${protFmt(t.get('protocolo'))}, ${t.get('empresaNome') || ''})` : ''}:\n\n${resp}\n\n${t.get('chamadoId') ? 'Encaminhe a resposta para a pessoa pelo portal do suporte (Equipe técnica → Encaminhar resposta por e-mail).' : ''}\n\n${primeiro(p.nome)} · Equipe técnica DATACON`, 'retorno-tecnico');
  if (!r.ok) throw erro('failed-precondition', `Não foi possível enviar: ${r.erro || 'falha'}`);
  await ref.update({ retornoEmailEm: agora(), msgs: [...(t.get('msgs') || []), { de: 'sistema', t: `Retorno enviado por e-mail para ${email}.`, em: agora(), por: 'Sistema' }].slice(-MAX_MSGS) });
  return { ok: true, email };
}

// ======================= conversa completa em PDF (protegido pela matrícula) e envio por e-mail =======================
/** Dados da conversa para o PDF. A senha do PDF é a matrícula de quem abriu o chamado. */
export const conversaChamado = chamada('conversaChamado', async (req) => {
  const a = await atendente(req), s = await CH.doc(String(req.data?.id || '')).get();
  if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
  const tid = s.get('tid'), uid = s.get('uid');
  await garantirMatriculas(tid, [uid]).catch(() => null);
  const m = await T(tid).collection('membros').doc(uid).get();
  await db.runTransaction(async (tx) => {
    const aP = await prepararAuditoria(db, tx, 'plataforma');
    aP.registrar({ operacao: 'Conversa do atendimento exportada em PDF', uid: a.uid, nome: a.nome, papel: a.papel, alvo: s.get('protocolo') || s.id, motivo: 'Atendimento do SOLUTION' });
    aP.fechar();
  });
  return { id: s.id, protocolo: s.get('protocolo') || null, assunto: s.get('assunto') || '', categoria: s.get('categoria') || '', status: s.get('status'), criadoEm: s.get('criadoEm'), concluidoEm: s.get('concluidoEm') || null,
    empresa: s.get('empresaNome'), empresaCodigo: s.get('empresaCodigo') || '', loja: s.get('lojaNome') || '', nome: s.get('nome'), papel: PAPEL[s.get('papel')] || s.get('papel'),
    matricula: String(m.get('matricula') || ''), email: String(m.get('email') || ''), atendente: s.get('atendente')?.nome || '', avaliacao: s.get('avaliacao') || null, ordem: s.get('ordemProtocolo') || null,
    msgs: (s.get('msgs') || []).filter((x: any) => x.de !== 'interno').map((x: any) => ({ de: x.de, t: String(x.t || ''), em: x.em, por: x.por || '', arquivo: x.arquivo?.nome || null })) };
});

export const enviarConversaEmail = chamada('enviarConversaEmail', async (req) => {
  const a = await atendente(req), para = String(req.data?.email || '').trim().toLowerCase(), pdf = String(req.data?.pdf || '');
  if (!emailValido(para)) throw erro('invalid-argument', 'Informe um e-mail válido.');
  if (!/^[A-Za-z0-9+/=]+$/.test(pdf) || pdf.length > 7_000_000 || !Buffer.from(pdf.slice(0, 12), 'base64').toString('latin1').startsWith('%PDF')) throw erro('invalid-argument', 'PDF inválido.');
  const s = await CH.doc(String(req.data?.id || '')).get();
  if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
  const prot = protFmt(s.get('protocolo')) || s.id;
  const corpo = `<div style="font-family:Arial,sans-serif;color:#0F172A;max-width:560px"><div style="background:#0B1F3A;color:#fff;padding:18px 22px;border-radius:10px 10px 0 0"><b style="font-size:18px;letter-spacing:.04em">DATACON</b><div style="opacity:.8;font-size:13px">SOLUTION · Central de atendimento</div></div>
<div style="border:1px solid #E3E8F0;border-top:0;padding:20px 22px;border-radius:0 0 10px 10px"><p>Olá,</p><p>Segue em anexo a conversa completa do atendimento <b>${prot}</b> (${String(s.get('assunto') || '').replace(/[<>]/g, '')}).</p>
<p>O arquivo é protegido: <b>a senha para abrir é a matrícula de ${String(s.get('nome') || '').replace(/[<>]/g, '')}</b> no DATACON (a mesma mostrada no topo do sistema, por exemplo M1234567).</p>
<p style="color:#5B6577;font-size:12px">Enviado por ${a.nome} (${a.matricula}). Se você não esperava este e-mail, apague-o.</p></div></div>`;
  const r = await enviarEmail(para, `DATACON SOLUTION · Atendimento ${prot}`, corpo, 'solution-conversa', [{ nome: `atendimento-${prot.replace(/[^\w.-]/g, '')}.pdf`, base64: pdf }]);
  if (!r.ok) throw erro('failed-precondition', r.erro || 'Não foi possível enviar o e-mail agora.');
  await db.runTransaction(async (tx) => {
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${s.get('tid')}`);
    aP.registrar({ operacao: 'Conversa do atendimento enviada por e-mail', uid: a.uid, nome: a.nome, papel: a.papel, alvo: prot, motivo: `Para ${para}` });
    aT.registrar({ operacao: 'SOLUTION enviou a conversa do atendimento por e-mail (PDF com senha)', uid: a.uid, nome: `${a.nome} (SOLUTION, ${a.matricula})`, papel: 'PLATAFORMA', alvo: prot, motivo: `Para ${para}` });
    aP.fechar(); aT.fechar();
  });
  return { ok: true };
});

// ======================= chat interno da equipe SOLUTION (também aparece no Admin Master) =======================
export const enviarChatEquipe = chamada('enviarChatEquipe', async (req) => {
  const a = await atendente(req), t = texto(req.data?.texto, 1000);
  if (!t) throw erro('invalid-argument', 'Escreva a mensagem.');
  await db.collection('plataforma').doc('equipe').collection('chat').add({ uid: a.uid, nome: a.nome, matricula: a.matricula, papel: a.papel, t, em: agora(), tipo: req.data?.tipo === 'turno' ? 'turno' : 'msg' });
  return { ok: true };
});

// ======================= resetar o sistema de uma pessoa (gerente, vendedor ou caixa) =======================
/**
 * "Voltar a funcionar": desconecta todos os aparelhos da pessoa, manda o sistema dela limpar os dados guardados
 * (navegador, app e caixa) e destrava as tentativas erradas do caixa e do autenticador. Só SOLUTION e Admin Master,
 * sempre a partir de um atendimento (fica no chamado e na auditoria da empresa).
 */
export const resetarSistemaUsuario = chamada('resetarSistemaUsuario', async (req) => {
  const a = await atendente(req), d = req.data || {}, motivo = texto(d.motivo, 200);
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo do reset.');
  const ref = CH.doc(String(d.chamadoId || '')), ch = await ref.get(); if (!ch.exists) throw erro('not-found', 'Chamado não encontrado.');
  const tid = String(ch.get('tid')), uid = String(ch.get('uid')), mRef = T(tid).collection('membros').doc(uid), m = await mRef.get();
  if (!m.exists) throw erro('not-found', 'A pessoa não está mais nesta empresa.');
  const papel = String(m.get('papel'));
  if (!['GERENTE', 'VENDEDOR', 'CAIXA'].includes(papel)) throw erro('failed-precondition', 'O reset é para gerente, vendedor e caixa. O administrador da empresa resolve pelo próprio acesso.');
  await auth.revokeRefreshTokens(uid).catch(() => null);
  const u = await auth.getUser(uid).catch(() => null), cl = (u?.customClaims || {}) as any;
  if (cl.mfa || cl.mfas) { const { mfa, mfas, ...resto } = cl; await auth.setCustomUserClaims(uid, resto).catch(() => null); }
  const cpf = String(m.get('cpf') || '').replace(/\D/g, '');
  const { createHash } = await import('node:crypto');
  await Promise.all([
    cpf ? T(tid).collection('tentativasCaixa').doc(createHash('sha256').update(cpf).digest('hex')).delete().catch(() => null) : null,
    db.collection('segredos2fa').doc(uid).update({ falhas: 0, bloqueadoAte: 0 }).catch(() => null),
    mRef.update({ resetSistemaEm: agora(), resetSistemaPor: `${a.nome} (SOLUTION)` }),
  ]);
  await db.runTransaction(async (tx) => {
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    aP.registrar({ operacao: 'Reset do sistema de um usuário', uid: a.uid, nome: a.nome, papel: a.papel, alvo: `${m.get('nome')} (${ch.get('empresaNome')})`, motivo });
    aT.registrar({ operacao: 'SOLUTION resetou o sistema do usuário', uid: a.uid, nome: `${a.nome} (SOLUTION, ${a.matricula})`, papel: 'PLATAFORMA', alvo: String(m.get('nome')), motivo: `${motivo} · atendimento ${ch.get('protocolo') || ch.id}` });
    notificar(tx, tid, 'ADMIN', 'SEGURANCA', `O SOLUTION resetou o sistema de ${m.get('nome')} (${motivo}). A pessoa entra de novo com o login e a senha.`, uid);
    tx.update(ref, { msgs: FieldValue.arrayUnion({ de: 'atendente', auto: true, t: 'Fiz o reset do seu sistema: os aparelhos foram desconectados e os dados guardados foram limpos. Entre de novo com o seu login e a sua senha.', em: agora(), por: a.nome }), atualizadoEm: agora(), naoLidoUsuario: true });
    aP.fechar(); aT.fechar();
  });
  return { ok: true, nome: m.get('nome') };
});
