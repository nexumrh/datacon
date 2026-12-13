/**
 * Ferramentas técnicas do SOLUTION e da equipe técnica (Admin Master):
 * - Robô de diagnóstico: confere conta, acesso, autenticador, empresa, lojas, caixa e erros recentes da pessoa do atendimento,
 *   aponta o que está errado e corrige o que tem correção automática (o resultado fica no chamado para a equipe técnica e a IA).
 * - Ações por e-mail (Admin Master): redefinir senha, links de acesso e pedido de evidências, em e-mails elegantes.
 */
import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { db, auth, erro, agora, exigirPlataforma } from './contexto';
import { chamada, notificar, APP_URL, esquecerManutencao } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto, emailValido } from './lib/valida';
import { atendente } from './centralSuporte';
import { enviarEmail, emailSuporte } from './email';
import { garantirMatriculaMembro } from './matriculas';

const CH = db.collection('suporteChamados');
const TEC = db.collection('chamadosTecnicos');
const T = (tid: string) => db.collection('tenants').doc(tid);
const HORA = 3600e3;
const NOME_PAPEL: Record<string, string> = { ADMIN: 'Administrador', GERENTE: 'Gerente', VENDEDOR: 'Vendedor', CAIXA: 'Caixa', FINANCEIRO: 'Financeiro', SUPORTE_INT: 'Suporte interno' };
const PORTAL: Record<string, string> = { ADMIN: 'administrador', FINANCEIRO: 'administrador', SUPORTE_INT: 'administrador', GERENTE: 'gerente-datacon', VENDEDOR: 'vendedor-datacon', CAIXA: 'datacon-caixa' };
const RAIZ = () => { try { return new URL(APP_URL.value()).origin + '/'; } catch { return 'https://nexumrh.github.io/'; } };
const sha = (x: string) => createHash('sha256').update(x).digest('hex');
const protFmt = (p: string) => (/^\d{10}$/.test(p || '') ? `${p.slice(0, 4)}.${p.slice(4)}` : p || '');

/** Data do login (o Admin SDK manda texto; o servidor compatível manda milissegundos). */
const quando = (v: unknown) => { if (!v) return 'nunca entrou'; const n = Number(v), d = new Date(Number.isFinite(n) && n > 1e11 ? n : String(v)); return isNaN(d.getTime()) ? 'não informado' : d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
type Item = { id: string; status: 'ok' | 'alerta' | 'erro'; titulo: string; detalhe: string; correcao?: string; rotuloCorrecao?: string };

async function alvo(chamadoId: string) {
  const ch = await CH.doc(String(chamadoId || '')).get();
  if (!ch.exists) throw erro('not-found', 'Atendimento não encontrado.');
  return { ch, tid: String(ch.get('tid')), uid: String(ch.get('uid')) };
}

/** Confere tudo o que costuma impedir a pessoa de usar o sistema. */
async function diagnosticar(tid: string, uid: string): Promise<{ itens: Item[]; resumo: string }> {
  const itens: Item[] = [], add = (i: Item) => itens.push(i);
  const [u, m, t, seg, erros] = await Promise.all([
    auth.getUser(uid).catch(() => null), T(tid).collection('membros').doc(uid).get(), T(tid).get(), db.collection('segredos2fa').doc(uid).get(),
    db.collection('plataforma').doc('tecnico').collection('erros').where('uid', '==', uid).limit(40).get().catch(() => null),
  ]);
  // conta
  if (!u) add({ id: 'conta', status: 'erro', titulo: 'Conta de acesso', detalhe: 'A conta de login não existe. O administrador precisa cadastrar a pessoa de novo.' });
  else {
    add(u.disabled ? { id: 'conta', status: 'erro', titulo: 'Conta de acesso', detalhe: 'A conta está desativada: a pessoa não consegue entrar.', correcao: 'reativarConta', rotuloCorrecao: 'Reativar a conta' }
      : { id: 'conta', status: 'ok', titulo: 'Conta de acesso', detalhe: `Ativa. Último acesso: ${quando(u.metadata.lastSignInTime || u.metadata.lastRefreshTime)}.` });
    const cl = (u.customClaims || {}) as any;
    if (cl.plat) add({ id: 'claims', status: 'ok', titulo: 'Empresa no acesso', detalhe: 'Conta da plataforma (Admin Master ou SOLUTION).' });
    else if (cl.tid && cl.tid !== tid) add({ id: 'claims', status: 'alerta', titulo: 'Empresa no acesso', detalhe: 'O login está ligado a outra empresa. Na próxima entrada ela escolhe a empresa, ou corrija agora.', correcao: 'revalidarAcesso', rotuloCorrecao: 'Ligar o acesso a esta empresa' });
    else add({ id: 'claims', status: 'ok', titulo: 'Empresa no acesso', detalhe: cl.tid ? 'Login ligado a esta empresa.' : 'A empresa é escolhida na entrada.' });
    if (!u.email || String(u.email).endsWith('@cpf.datacon.app')) add({ id: 'email', status: 'alerta', titulo: 'E-mail', detalhe: 'Login pelo CPF: o link de senha nova e o QR Code vão para o e-mail do cadastro na empresa. Sem e-mail no cadastro, o administrador da empresa cadastra antes.' });
  }
  // vínculo com a empresa
  if (!m.exists) add({ id: 'membro', status: 'erro', titulo: 'Cadastro na empresa', detalhe: 'A pessoa não está mais na equipe desta empresa. Só o administrador cadastra de novo.' });
  else {
    const st = String(m.get('status'));
    add(st === 'ATIVO' && !m.get('suspensoPlataforma') ? { id: 'membro', status: 'ok', titulo: 'Cadastro na empresa', detalhe: `${NOME_PAPEL[m.get('papel')] || m.get('papel')} · ativo.` }
      : { id: 'membro', status: 'erro', titulo: 'Cadastro na empresa', detalhe: m.get('suspensoPlataforma') ? 'Suspenso pelo suporte (bloqueio da plataforma). Libere em Empresas e bloqueios.' : `Situação: ${st}. Quem desbloqueia é o administrador da empresa.` });
    if (!m.get('matricula')) add({ id: 'matricula', status: 'alerta', titulo: 'Matrícula', detalhe: 'Sem matrícula: a pessoa não entra pelo número da matrícula.', correcao: 'matricula', rotuloCorrecao: 'Gerar a matrícula' });
    else add({ id: 'matricula', status: 'ok', titulo: 'Matrícula', detalhe: String(m.get('matricula')) });
    // lojas
    const ids: string[] = m.get('lojas') || [], todas = ['ADMIN', 'FINANCEIRO', 'SUPORTE_INT'].includes(m.get('papel'));
    if (!todas) {
      const ls = await Promise.all(ids.slice(0, 20).map((id) => T(tid).collection('lojas').doc(id).get()));
      const ativas = ls.filter((l) => l.exists && l.get('situacao') === 'ATIVA' && !l.get('suspensaPlataforma'));
      add(!ids.length ? { id: 'lojas', status: 'erro', titulo: 'Lojas liberadas', detalhe: 'Nenhuma loja liberada para a pessoa. O administrador precisa marcar a loja no cadastro dela.' }
        : !ativas.length ? { id: 'lojas', status: 'erro', titulo: 'Lojas liberadas', detalhe: 'As lojas da pessoa estão desativadas ou bloqueadas.' }
        : { id: 'lojas', status: 'ok', titulo: 'Lojas liberadas', detalhe: ativas.map((l) => l.get('nome')).join(', ') });
    }
    // caixa: tentativas erradas e caixa esquecido aberto
    const cpf = String(m.get('cpf') || '').replace(/\D/g, '');
    if (cpf) {
      const tn = await T(tid).collection('tentativasCaixa').doc(sha(cpf)).get();
      if ((Number(tn.get('erros')) || 0) >= 5 && agora() - (Number(tn.get('em')) || 0) < 15 * 60e3) add({ id: 'caixaTentativas', status: 'erro', titulo: 'Entrada no caixa', detalhe: 'Bloqueada por muitas senhas erradas (15 minutos).', correcao: 'desbloquearCaixa', rotuloCorrecao: 'Desbloquear agora' });
      else if (Number(tn.get('erros')) > 0) add({ id: 'caixaTentativas', status: 'alerta', titulo: 'Entrada no caixa', detalhe: `${tn.get('erros')} senha(s) errada(s) recentes.`, correcao: 'desbloquearCaixa', rotuloCorrecao: 'Zerar as tentativas' });
    }
    const cxs = await T(tid).collection('caixas').where('operadorUid', '==', uid).where('status', '==', 'ABERTO').limit(5).get().catch(() => null);
    const velhos = (cxs?.docs || []).filter((c) => agora() - (Number(c.get('abertoEm')) || 0) > 14 * HORA);
    if (velhos.length) add({ id: 'caixaAberto', status: 'alerta', titulo: 'Caixa esquecido aberto', detalhe: `${velhos.map((c) => `${c.get('codigo')} (${c.get('lojaNome')})`).join(', ')} aberto há mais de 14 horas. O gerente fecha pelo DATACON Gestor ou pelo caixa.` });
  }
  // autenticador
  if (seg.exists && seg.get('ativo')) {
    const bloq = Number(seg.get('bloqueadoAte')) > agora(), pend = seg.get('pendente');
    add(bloq ? { id: 'autenticador', status: 'erro', titulo: 'Google Autenticador', detalhe: 'Bloqueado por códigos errados. Confira se a hora do celular está automática.', correcao: 'desbloquearAutenticador', rotuloCorrecao: 'Desbloquear' }
      : Number(seg.get('falhas')) > 0 ? { id: 'autenticador', status: 'alerta', titulo: 'Google Autenticador', detalhe: `${seg.get('falhas')} código(s) errado(s). Hora do celular errada é a causa mais comum.`, correcao: 'desbloquearAutenticador', rotuloCorrecao: 'Zerar os erros' }
      : { id: 'autenticador', status: 'ok', titulo: 'Google Autenticador', detalhe: pend && Number(pend.expira) > agora() ? 'Ativo, com QR Code novo enviado aguardando o primeiro uso.' : 'Ativo e sem erros.' });
  }
  // empresa
  if (!t.exists) add({ id: 'empresa', status: 'erro', titulo: 'Empresa', detalhe: 'Empresa não encontrada.' });
  else {
    add(t.get('situacao') === 'ATIVA' ? { id: 'empresa', status: 'ok', titulo: 'Empresa', detalhe: `${t.get('nome')} · ativa.` } : { id: 'empresa', status: 'erro', titulo: 'Empresa', detalhe: `${t.get('nome')} · ${t.get('situacao')}: ninguém da empresa usa o sistema até regularizar.` });
    if (t.get('bloqueioVendas')?.ativo) add({ id: 'vendas', status: 'erro', titulo: 'Vendas da empresa', detalhe: `Vendas bloqueadas pela plataforma${t.get('bloqueioVendas').motivo ? ` (${t.get('bloqueioVendas').motivo})` : ''}. Geralmente é mensalidade em atraso.` });
  }
  // erros recentes do sistema com esta pessoa
  const recentes = (erros?.docs || []).map((d) => ({ id: d.id, ...(d.data() as any) })).filter((x) => !x.resolvido && agora() - (Number(x.em) || 0) < 48 * HORA).sort((a, b) => b.em - a.em);
  if (recentes.length) {
    const por = new Map<string, number>(); recentes.forEach((x) => por.set(x.funcao, (por.get(x.funcao) || 0) + 1));
    const passageiro = recentes.every((x) => /contention|ABORTED|409|DEADLINE|timeout|ETIMEDOUT|UNAVAILABLE|503/i.test(String(x.mensagem || '')));
    add({ id: 'erros', status: passageiro ? 'alerta' : recentes.length >= 3 ? 'erro' : 'alerta', titulo: 'Erros do sistema (48 h)',
      detalhe: `${[...por.entries()].map(([f, n]) => `${f}: ${n}x`).join(' · ')}. Último às ${quando(recentes[0].em)}: ${explicarErro(String(recentes[0].mensagem || ''))}`,
      correcao: 'resolverErros', rotuloCorrecao: 'Marcar como resolvido' });
  } else add({ id: 'erros', status: 'ok', titulo: 'Erros do sistema (48 h)', detalhe: 'Nenhum erro do servidor registrado para esta pessoa.' });
  const nErro = itens.filter((i) => i.status === 'erro').length, nAl = itens.filter((i) => i.status === 'alerta').length;
  return { itens, resumo: nErro ? `${nErro} problema(s) e ${nAl} alerta(s) encontrados.` : nAl ? `Sem problemas graves; ${nAl} alerta(s).` : 'Tudo certo com a conta e o acesso desta pessoa.' };
}

async function salvarDiagnostico(ch: FirebaseFirestore.DocumentSnapshot, d: { itens: Item[]; resumo: string }, por: string) {
  const diag = { em: agora(), por, resumo: d.resumo, itens: d.itens };
  await ch.ref.update({ diagnostico: diag }).catch(() => null);
  if (ch.get('tecnicoId')) await TEC.doc(String(ch.get('tecnicoId'))).update({ diagnostico: diag }).catch(() => null);
  return diag;
}

/** Robô de diagnóstico (SOLUTION e Admin Master). */
export const diagnosticarUsuario = chamada('diagnosticarUsuario', async (req) => {
  const a = await atendente(req), { ch, tid, uid } = await alvo(req.data?.chamadoId);
  const d = await diagnosticar(tid, uid);
  return salvarDiagnostico(ch, d, a.nome);
});

/** Corrige o que o robô encontrou e roda o diagnóstico de novo. */
export const corrigirDiagnostico = chamada('corrigirDiagnostico', async (req) => {
  const a = await atendente(req), { ch, tid, uid } = await alvo(req.data?.chamadoId), acoes: string[] = Array.isArray(req.data?.acoes) ? req.data.acoes.slice(0, 10) : [];
  const feitas: string[] = [];
  const m = await T(tid).collection('membros').doc(uid).get();
  for (const x of acoes) {
    if (x === 'desbloquearCaixa' && m.get('cpf')) { await T(tid).collection('tentativasCaixa').doc(sha(String(m.get('cpf')).replace(/\D/g, ''))).delete().catch(() => null); feitas.push('Entrada no caixa desbloqueada'); }
    if (x === 'resolverErros') { const er = await db.collection('plataforma').doc('tecnico').collection('erros').where('uid', '==', uid).limit(100).get(); const b = db.batch(); er.docs.filter((d) => !d.get('resolvido')).forEach((d) => b.update(d.ref, { resolvido: true, resolvidoEm: agora() })); await b.commit(); feitas.push('Erros marcados como resolvidos'); }
    if (x === 'desbloquearAutenticador') { await db.collection('segredos2fa').doc(uid).update({ falhas: 0, bloqueadoAte: 0 }).catch(() => null); feitas.push('Autenticador desbloqueado'); }
    if (x === 'matricula' && m.exists) { await garantirMatriculaMembro(tid, uid).catch(() => null); feitas.push('Matrícula gerada'); }
    if (x === 'revalidarAcesso' && m.exists && m.get('status') === 'ATIVO') { const u = await auth.getUser(uid); await auth.setCustomUserClaims(uid, { ...(u.customClaims || {}), tid }); feitas.push('Acesso ligado a esta empresa'); }
    if (x === 'reativarConta' && m.exists && m.get('status') === 'ATIVO' && !m.get('suspensoPlataforma')) { await auth.updateUser(uid, { disabled: false }); feitas.push('Conta reativada'); }
  }
  if (feitas.length) await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    aT.registrar({ operacao: 'Correção automática do robô do SOLUTION', uid: a.uid, nome: `${a.nome} (SOLUTION)`, papel: 'PLATAFORMA', alvo: String(m.get('nome') || uid), motivo: `${feitas.join(' · ')} · atendimento ${protFmt(ch.get('protocolo'))}` });
    aT.fechar();
  });
  const d = await diagnosticar(tid, uid);
  return { ...(await salvarDiagnostico(ch, d, a.nome)), feitas };
});

/**
 * Ações por e-mail da equipe técnica (Admin Master): redefinir senha, links de acesso e pedido de evidências.
 * Senha nova: só para o e-mail do cadastro. Links e pedido de prints: o e-mail que a pessoa informou no atendimento (ou o do cadastro).
 */
export const acaoTecnicaEmail = chamada('acaoTecnicaEmail', async (req) => {
  const a = await atendente(req), d = req.data || {}, tipo = String(d.tipo || '');
  if (a.papel !== 'OWNER' && tipo !== 'evidencias') throw erro('permission-denied', 'Só a equipe técnica (Admin Master) faz esta ação.');
  if (tipo !== 'evidencias') { // senha, QR e links: só a equipe técnica, de dentro de um chamado técnico (o SOLUTION não envia)
    const tc = d.tecnicoId ? await db.collection('chamadosTecnicos').doc(String(d.tecnicoId)).get() : null;
    if (!tc?.exists || tc.get('chamadoId') !== String(d.chamadoId || '')) throw erro('permission-denied', 'Senha nova, QR Code e links de acesso só a equipe técnica envia, pelo chamado técnico. Abra um chamado técnico.');
  }
  const { ch, tid, uid } = await alvo(d.chamadoId);
  const [u, m] = await Promise.all([auth.getUser(uid).catch(() => null), T(tid).collection('membros').doc(uid).get()]);
  if (!u || !m.exists) throw erro('failed-precondition', 'A pessoa não tem mais acesso a esta empresa.');
  const cad = String(u.email || '').endsWith('@cpf.datacon.app') ? '' : String(u.email || '');
  // Fase 3 (regra do SaaS): o link de senha nova vai só para o e-mail do cadastro, nunca para um e-mail digitado no atendimento.
  const cadastrado = String(m.get('email') || '').trim().toLowerCase() || cad.toLowerCase();
  const informado = String(d.email || '').trim().toLowerCase();
  if (tipo === 'senha') {
    if (!cadastrado) throw erro('failed-precondition', 'A pessoa não tem e-mail cadastrado. O administrador da empresa gera o link de ativação na tela de usuários.');
    if (informado && informado !== cadastrado) throw erro('permission-denied', `O link de senha nova só vai para o e-mail do cadastro (${cadastrado.replace(/^(.).*(@.*)$/, '$1***$2')}). Se o e-mail mudou, o administrador da empresa atualiza o cadastro primeiro.`);
  }
  const email = tipo === 'senha' ? cadastrado : (informado || cad);
  if (!emailValido(email)) throw erro('invalid-argument', 'Informe o e-mail que a pessoa passou no atendimento.');
  const nome = String(m.get('nome') || u.displayName || ''), primeiro = nome.split(' ')[0], papel = String(m.get('papel')), prot = protFmt(ch.get('protocolo'));
  const portal = `${RAIZ()}${PORTAL[papel] || 'administrador'}/`, mat = String(m.get('matricula') || '');
  let assunto = '', corpo = '', chat = '';
  if (tipo === 'senha') {
    if (!u.email) throw erro('failed-precondition', 'Conta sem login por e-mail ou CPF.');
    const link = await auth.generatePasswordResetLink(u.email, { url: `${portal}entrar` });
    assunto = 'DATACON · Criar uma senha nova';
    corpo = emailSuporte({ ola: `Olá, ${primeiro}!`, texto: [`Recebemos o seu pedido no atendimento ${prot}. Use o botão abaixo para criar uma senha nova no DATACON.`], botao: { texto: 'Criar senha nova', url: link },
      passos: ['Toque em "Criar senha nova" e escolha uma senha com pelo menos 8 caracteres.', `Entre no DATACON com ${mat ? `a sua matrícula ${mat}` : 'o seu login'} e a senha nova.`, 'Se usar o Google Autenticador, digite o código de 6 números quando pedir.'],
      nota: 'O link vale por pouco tempo e só pode ser usado uma vez. Se você não pediu, ignore este e-mail: a sua senha atual continua valendo.', assinatura: `Equipe técnica DATACON · ${a.nome}` });
    chat = `Enviei para ${email} o link para criar uma senha nova. Abra o e-mail, toque em "Criar senha nova" e depois entre de novo no sistema.`;
  } else if (tipo === 'links') {
    const linhas = [`Portal ${NOME_PAPEL[papel] || ''}: ${portal}`, ...(['ADMIN', 'GERENTE'].includes(papel) ? [`DATACON Gestor (celular): ${portal}gestor`] : []), ...(['ADMIN', 'GERENTE', 'CAIXA'].includes(papel) ? [`DATACON CAIXA: ${RAIZ()}datacon-caixa/`] : [])];
    assunto = 'DATACON · Seus links de acesso';
    corpo = emailSuporte({ ola: `Olá, ${primeiro}!`, texto: ['Aqui estão os endereços certos para você entrar no DATACON. Salve nos favoritos ou adicione à tela inicial do celular.'], destaque: mat ? `Sua matrícula: ${mat}` : undefined, passos: linhas, botao: { texto: 'Abrir o meu portal', url: portal },
      nota: 'Entre sempre pelos endereços acima. A senha é a mesma em todos.', assinatura: `Equipe técnica DATACON · ${a.nome}` });
    chat = `Enviei para ${email} os seus links de acesso ao DATACON${mat ? ` e a sua matrícula (${mat})` : ''}.`;
  } else if (tipo === 'evidencias') {
    assunto = `DATACON · Precisamos de prints do problema (atendimento ${prot})`;
    const pedido = texto(d.mensagem, 400);
    corpo = emailSuporte({ ola: `Olá, ${primeiro}!`, texto: ['Para encontrarmos a causa do problema mais rápido, precisamos ver o que aparece na sua tela.', ...(pedido ? [pedido] : [])],
      passos: ['No computador: aperte a tecla Print Screen (ou Windows + Shift + S) na tela com o erro. No celular: aperte ligar + diminuir volume.', 'Se o erro mostrar um código ou mensagem, garanta que ele aparece no print.', `Abra o chat do SOLUTION no sistema (botão redondo no canto), entre no atendimento ${prot} e toque no clipe para anexar os prints. Se não conseguir entrar, responda este e-mail com os prints.`],
      nota: 'Não mande prints com CPF ou telefone de clientes.', assinatura: `Equipe técnica DATACON · ${a.nome}` });
    chat = `Para resolver mais rápido, mandei para ${email} como tirar e enviar os prints do problema. Pode anexar aqui no chat pelo clipe.`;
  } else throw erro('invalid-argument', 'Ação inválida.');
  const r = await enviarEmail(email, assunto, corpo, `tecnico-${tipo}`);
  if (!r.ok) throw erro('failed-precondition', r.erro || 'Não foi possível enviar o e-mail agora.');
  await ch.ref.update({ msgs: FieldValue.arrayUnion({ de: 'atendente', auto: true, t: chat, em: agora(), por: 'Equipe técnica DATACON' }), naoLidoUsuario: true, atualizadoEm: agora() }).catch(() => null);
  if (ch.get('tecnicoId')) await TEC.doc(String(ch.get('tecnicoId'))).update({ msgs: FieldValue.arrayUnion({ de: 'tecnico', t: `E-mail enviado para ${email}: ${assunto.replace('DATACON · ', '')}.`, em: agora(), por: a.nome }), atualizadoEm: agora() }).catch(() => null);
  await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    aT.registrar({ operacao: `Equipe técnica enviou por e-mail: ${assunto.replace('DATACON · ', '')}`, uid: a.uid, nome: `${a.nome} (${a.papel === 'OWNER' ? 'Admin Master' : 'SOLUTION'})`, papel: 'PLATAFORMA', alvo: nome, motivo: `Para ${email} · atendimento ${prot}` });
    if (tipo === 'senha') notificar(tx, tid, uid, 'SEGURANCA', 'A equipe técnica enviou para o seu e-mail um link para criar uma senha nova.', uid);
    aT.fechar();
  });
  return { ok: true, email: email.replace(/^(.).*(@.*)$/, '$1***$2') };
});

/** Diagnóstico para a IA da equipe técnica (sem registrar em nome de ninguém). */
export async function diagnosticoParaIA(ch: FirebaseFirestore.DocumentSnapshot) {
  const d = await diagnosticar(String(ch.get('tid')), String(ch.get('uid')));
  return { em: agora(), por: 'Robô (automático)', resumo: d.resumo, itens: d.itens };
}

/** Erro do servidor em português simples (a mensagem técnica fica no painel de erros). */
function explicarErro(m: string) {
  if (/contention|ABORTED|409/i.test(m)) return 'duas operações gravaram a mesma informação ao mesmo tempo. Passageiro: o servidor já tenta de novo sozinho.';
  if (/permission|PERMISSION_DENIED|403/i.test(m)) return 'falta de permissão no banco de dados.';
  if (/index/i.test(m)) return 'falta um índice no banco de dados.';
  if (/DEADLINE|timeout|ETIMEDOUT|UNAVAILABLE|503/i.test(m)) return 'demora ou queda momentânea de um serviço. Passageiro.';
  if (/quota|RESOURCE_EXHAUSTED|429/i.test(m)) return 'limite de uso atingido no momento.';
  return m.slice(0, 160);
}

// ------------------------------------------------------------------------------------------------ modelos de resposta do técnico
const MODELOS = db.collection('plataforma').doc('tecnico').collection('modelos');
export const salvarModeloTecnico = chamada('salvarModeloTecnico', async (req) => {
  const a = await atendente(req), d = req.data || {};
  if (a.papel !== 'OWNER') throw erro('permission-denied', 'Só a equipe técnica (Admin Master).');
  if (d.excluir && d.id) { await MODELOS.doc(String(d.id)).delete(); return { ok: true }; }
  const titulo = texto(d.titulo, 80), corpo = String(d.texto || '').slice(0, 3000).trim();
  if (titulo.length < 3 || corpo.length < 10) throw erro('invalid-argument', 'Escreva o título e o texto do modelo.');
  const ref = d.id ? MODELOS.doc(String(d.id)) : MODELOS.doc();
  await ref.set({ titulo, texto: corpo, categoria: texto(d.categoria, 30), atualizadoEm: agora(), por: a.nome, usos: FieldValue.increment(0) }, { merge: true });
  return { id: ref.id };
});

// ------------------------------------------------------------------------------------------------ solução vira artigo da base
/** Ao resolver, a equipe técnica transforma a solução em artigo da base de conhecimento (a IA organiza; o assistente passa a usar). */
export const artigoDaSolucao = chamada('artigoDaSolucao', async (req) => {
  const a = await atendente(req); if (a.papel !== 'OWNER') throw erro('permission-denied', 'Só a equipe técnica (Admin Master).');
  const t = await TEC.doc(String(req.data?.id || '')).get(); if (!t.exists) throw erro('not-found', 'Chamado técnico não encontrado.');
  const resp = [...(t.get('msgs') || [])].reverse().find((x: any) => x.de === 'tecnico');
  if (!resp) throw erro('failed-precondition', 'Responda o chamado antes de criar o artigo.');
  let titulo = String(req.data?.titulo || t.get('assunto') || 'Solução da equipe técnica').slice(0, 100), passos: string[] = [], palavras: string[] = [];
  try {
    const { modeloPlataforma, chat } = await import('./ia');
    const m = await modeloPlataforma();
    if (m) {
      const conv = (t.get('msgs') || []).slice(-20).map((x: any) => `${x.de === 'tecnico' ? 'EQUIPE TÉCNICA' : 'ATENDENTE'}: ${String(x.t || '').slice(0, 900)}`).join('\n');
      const j = JSON.parse(String(await chat(m, 'Transforme a solução deste chamado técnico do sistema DATACON (lojas de celular) em um artigo curto de base de conhecimento para lojistas. Responda só JSON: {"titulo":"pergunta ou problema como o lojista falaria (até 80 caracteres)","passos":["passo curto",...],"palavras":["palavra-chave",...]}. De 3 a 7 passos, português do Brasil, sem nomes de pessoas, empresas, CPF ou números de ordem; 5 a 12 palavras-chave em minúsculas.', `Assunto: ${t.get('assunto')}\n\n${conv}`, true, 1200)).replace(/^```json|```$/g, '').trim());
      if (j?.titulo) titulo = texto(j.titulo, 100); if (Array.isArray(j?.passos)) passos = j.passos.map((x: any) => texto(x, 500)).filter(Boolean).slice(0, 10); if (Array.isArray(j?.palavras)) palavras = j.palavras.map((x: any) => texto(x, 40).toLowerCase()).filter(Boolean).slice(0, 20);
    }
  } catch { /* sem IA: usa a resposta como está */ }
  if (!passos.length) passos = String(resp.t).split('\n').map((x) => x.replace(/^\s*(\d+[.)]|[-*])\s*/, '').replace(/\*\*/g, '').trim()).filter((x) => x.length > 3).slice(0, 10);
  const ref = await db.collection('baseConhecimento').add({ titulo, resumo: '', passos: passos.map((x) => ({ texto: x, imagem: null })), texto: passos.map((x, i) => `${i + 1}. ${x}`).join('\n'), categoria: 'FUNCIONALIDADE', ativo: true, publico: true,
    palavras, origem: `tec:${t.id}`, criadoEm: agora(), criadoPor: `${a.nome} (equipe técnica)`, atualizadoEm: agora(), atualizadoPor: a.nome, usos: 0, util: 0, naoUtil: 0 });
  await t.ref.update({ artigoId: ref.id, msgs: FieldValue.arrayUnion({ de: 'sistema', t: `Solução publicada na base de conhecimento: "${titulo}". O assistente do chat já pode usar.`, em: agora(), por: 'Sistema' }) });
  return { id: ref.id, titulo };
});

// ------------------------------------------------------------------------------------------------ manutenção geral
/** Admin Master liga ou desliga a manutenção de todos os sistemas das empresas (portais, Gestor e caixa). Admin Master e SOLUTION continuam. */
export const definirManutencao = chamada('definirManutencao', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), d = req.data || {}, ativo = !!d.ativo, ref = db.collection('statusSistema').doc('manutencao');
  const ant = await ref.get(), hist = (ant.get('historico') || []).slice(-19);
  const reg = { ativo, mensagem: ativo ? String(d.mensagem || '').slice(0, 400) : '', previsao: ativo ? String(d.previsao || '').slice(0, 40) : '', em: agora(), por: p.nome || 'Admin Master',
    ...(ativo ? { inicio: agora() } : { inicio: ant.get('inicio') || null, fim: agora() }) };
  await ref.set({ ...reg, historico: [...hist, { ativo, em: agora(), por: reg.por, mensagem: reg.mensagem }] });
  esquecerManutencao();
  return { ok: true, ativo };
});
