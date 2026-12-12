/**
 * SOLUTION — recursos extras da central de atendimento:
 * - Procurar chamado: por protocolo, número da ordem (VEN-…), chamado técnico (TEC-…), código da empresa, nome ou assunto.
 * - Ordem no atendimento: o suporte consulta a ordem (venda/orçamento) pelo número e liga ao chamado. Consulta auditada.
 * - Abrir chamado pelo suporte: o atendente abre o atendimento para uma pessoa da empresa (com ou sem número de ordem),
 *   o sistema gera o protocolo e envia para a pessoa (aviso no sistema + e-mail pela Brevo).
 * - Prioridade do chamado, cópia da conversa por e-mail e encaminhamento da resposta da equipe técnica por e-mail.
 */
import { garantirIdEmpresa } from './idEmpresa';
import { db, erro, agora } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto, soDigitos, codigoEmpresa } from './lib/valida';
import { enviarEmail, emailLigado, emailSuporte } from './email';
import { atendente, PRAZO_TECNICO } from './centralSuporte';
import { assinatura } from './suporteMais';

const CH = db.collection('suporteChamados');
const TEC = db.collection('chamadosTecnicos');
const T = (tid: string) => db.collection('tenants').doc(tid);
const MAX_MSGS = 300;
const protFmt = (p: string) => (/^\d{10}$/.test(p || '') ? `${p.slice(0, 4)}.${p.slice(4)}` : p || '(sem protocolo)');
const primeiro = (n: string) => String(n || '').trim().split(/\s+/)[0] || '';
const PRIORIDADES = ['BAIXA', 'NORMAL', 'ALTA', 'URGENTE'];
const ST_VENDA: Record<string, string> = { ORCAMENTO: 'Orçamento', DESCONTO_PENDENTE: 'Desconto pendente', AGUARDANDO_PAGAMENTO: 'Aguardando pagamento', PARCIAL: 'Pagamento parcial', PAGA: 'Paga', CANCELADA: 'Cancelada', PERDIDA: 'Perdida', DEVOLVIDA: 'Devolvida' };

/** "123", "VEN123", "ven-000123" → "VEN-000123". */
export const normOrdem = (x: unknown): string => { const m = String(x || '').toUpperCase().match(/(?:VEN[\s-]*)?(\d{1,6})\b/); return m ? `VEN-${m[1].padStart(6, '0')}` : ''; };
/** Código da empresa (1001) → TENANT-0001. */
const tidDoCodigo = (c: string) => { const n = Number(soDigitos(c)); return n > 1000 ? `TENANT-${String(n - 1000).padStart(4, '0')}` : ''; };
const protDigitos = (q: string) => { const d = soDigitos(q); return d.length === 10 && /^\d{4}[.\s-]?\d{6}$/.test(q.trim()) ? d : ''; };

const resumo = (x: FirebaseFirestore.DocumentSnapshot) => ({
  id: x.id, protocolo: x.get('protocolo'), nome: x.get('nome'), papel: x.get('papel'), empresaNome: x.get('empresaNome'), empresaCodigo: x.get('empresaCodigo') || codigoEmpresa(x.get('tid')),
  lojaNome: x.get('lojaNome') || null, assunto: x.get('assunto'), categoria: x.get('categoria'), status: x.get('status'), prioridade: x.get('prioridade') || 'NORMAL', criadoEm: x.get('criadoEm'), atualizadoEm: x.get('atualizadoEm'),
  atendente: x.get('atendente')?.nome || null, ordemProtocolo: x.get('ordemProtocolo') || null, tecnicoNumero: x.get('tecnicoNumero') || null, nota: x.get('avaliacao')?.nota || null, motivo: x.get('motivoConclusao') || null,
});

// ================================================================================================= procurar chamado
export const procurarChamados = chamada('procurarChamados', async (req) => {
  await atendente(req);
  const q = texto(req.data?.q, 80).trim();
  if (q.length < 2) throw erro('invalid-argument', 'Digite pelo menos 2 letras ou números.');
  const vistos = new Map<string, FirebaseFirestore.DocumentSnapshot>(), add = (s: FirebaseFirestore.QuerySnapshot) => s.docs.forEach((d) => vistos.set(d.id, d));
  const dig = soDigitos(q), prot = protDigitos(q), tecs: any[] = [];
  if (prot) add(await CH.where('protocolo', '==', prot).limit(5).get());
  else if (/^tec/i.test(q) && dig) {
    const num = `TEC-${dig.padStart(5, '0')}`, t = await TEC.where('numero', '==', num).limit(1).get();
    t.docs.forEach((x) => tecs.push({ id: x.id, numero: x.get('numero'), assunto: x.get('assunto'), status: x.get('status'), protocolo: x.get('protocolo') || null, chamadoId: x.get('chamadoId') || null }));
    for (const x of t.docs) if (x.get('chamadoId')) { const c = await CH.doc(x.get('chamadoId')).get(); if (c.exists) vistos.set(c.id, c); }
  } else if (/^ven/i.test(q) || (/^\d{1,6}$/.test(q) && !/^\d{4,5}$/.test(q))) add(await CH.where('ordemProtocolo', '==', normOrdem(q)).limit(50).get());
  else if (/^\d{4,5}$/.test(q)) { add(await CH.where('empresaCodigo', '==', q).limit(100).get()); add(await CH.where('ordemProtocolo', '==', normOrdem(q)).limit(20).get()); }
  // nome da pessoa, empresa, loja, assunto (nos 800 chamados mais recentes)
  if (!vistos.size && !tecs.length) {
    const k = q.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const r = await CH.orderBy('atualizadoEm', 'desc').limit(800).select('protocolo', 'nome', 'papel', 'empresaNome', 'empresaCodigo', 'tid', 'lojaNome', 'assunto', 'categoria', 'status', 'prioridade', 'criadoEm', 'atualizadoEm', 'atendente', 'ordemProtocolo', 'tecnicoNumero', 'avaliacao', 'motivoConclusao', 'etiquetas').get();
    r.docs.filter((d) => `${d.get('nome')} ${d.get('empresaNome')} ${d.get('lojaNome') || ''} ${d.get('assunto')} ${d.get('atendente')?.nome || ''} ${(d.get('etiquetas') || []).join(' ')}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(k)).slice(0, 100).forEach((d) => vistos.set(d.id, d));
  }
  return { itens: [...vistos.values()].map(resumo).sort((a, b) => b.atualizadoEm - a.atualizadoEm), tecnicos: tecs };
});

// ================================================================================================= ordem no atendimento
async function lerOrdem(tid: string, protocolo: string) {
  const ix = await T(tid).collection('indices').doc('prot_' + protocolo).get();
  const v = ix.exists ? await T(tid).collection('vendas').doc(String(ix.get('id'))).get() : null;
  if (!v?.exists) throw erro('not-found', `A ordem ${protocolo} não foi encontrada na empresa ${codigoEmpresa(tid)}.`);
  return v;
}
const dadosOrdem = (v: FirebaseFirestore.DocumentSnapshot) => ({
  id: v.id, protocolo: v.get('protocolo'), tipo: v.get('tipo'), status: v.get('status'), statusNome: ST_VENDA[v.get('status')] || v.get('status'), lojaId: v.get('lojaId'), lojaNome: v.get('lojaNome') || '',
  vendedorUid: v.get('vendedorUid') || null, vendedorNome: v.get('vendedorNome') || '', gerenteNome: v.get('gerenteNome') || '',
  // cliente: só o primeiro nome e o CPF mascarado (LGPD)
  cliente: v.get('clienteNome') ? `${primeiro(v.get('clienteNome'))}${v.get('clienteCpfMasc') ? ` · CPF ${v.get('clienteCpfMasc')}` : ''}` : '',
  itens: (v.get('itens') || []).map((i: any) => ({ descricao: i.descricao, codigo: i.codigo, imei: i.imei || null, qtd: i.qtd, total: i.total })),
  subtotal: v.get('subtotal') || 0, descontoTotal: v.get('descontoTotal') || 0, total: v.get('total') || 0, valorPago: v.get('valorPago') || 0,
  pagamentos: (v.get('pagamentos') || []).map((p: any) => ({ forma: p.forma, valor: p.valor, parcelas: p.parcelas || 1, em: p.em, por: p.confirmadoPor || '', tipo: p.tipoConfirmacao || '' })),
  criadoEm: v.get('criadoEm'), pagaEm: v.get('pagaEm') || null, canceladaEm: v.get('canceladaEm') || null,
  historico: (v.get('historico') || []).slice(-12).map((h: any) => ({ evento: h.evento, em: h.em, por: h.por, obs: h.obs || null })),
});

/** Consulta a ordem pelo número (do chamado ou de uma empresa). Com "vincular", liga a ordem ao chamado. Auditado. */
export const ordemSuporte = chamada('ordemSuporte', async (req) => {
  const a = await atendente(req), d = req.data || {};
  const ch = d.id ? await CH.doc(String(d.id)).get() : null;
  if (ch && !ch.exists) throw erro('not-found', 'Chamado não encontrado.');
  // Fase 3 (regra do SaaS): ordem completa só dentro de um atendimento aberto.
  if (ch && ch.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'Este atendimento já foi concluído. Para consultar a ordem, abra um atendimento novo.');
  const tid = ch ? String(ch.get('tid')) : tidDoCodigo(String(d.codigo || ''));
  const protocolo = normOrdem(d.protocolo || ch?.get('ordemProtocolo'));
  if (!tid) throw erro('invalid-argument', 'Informe o código da empresa.');
  if (!protocolo) throw erro('invalid-argument', 'Informe o número da ordem (ex.: VEN-000123).');
  const v = await lerOrdem(tid, protocolo);
  const outros = await CH.where('ordemProtocolo', '==', protocolo).limit(20).get();
  await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    aT.registrar({ operacao: 'SOLUTION consultou uma ordem', uid: a.uid, nome: `${a.nome} (SOLUTION)`, papel: 'PLATAFORMA', alvo: protocolo, protocolo, motivo: ch ? `Atendimento ${protFmt(ch.get('protocolo'))}` : 'Atendimento do SOLUTION' });
    if (ch && d.vincular) tx.update(ch.ref, { ordemProtocolo: protocolo, ordemId: v.id });
    aT.fechar();
  });
  // sem atendimento (tela de abrir chamado): só o necessário para abrir o chamado, sem valores, itens nem cliente
  const ordem = ch ? dadosOrdem(v) : { id: v.id, protocolo: v.get('protocolo'), status: v.get('status'), statusNome: ST_VENDA[v.get('status')] || v.get('status'), lojaNome: v.get('lojaNome') || '', vendedorUid: v.get('vendedorUid') || null, vendedorNome: v.get('vendedorNome') || '' };
  return { ordem, empresaCodigo: codigoEmpresa(tid), chamados: ch ? outros.docs.filter((x) => x.get('tid') === tid && x.id !== ch.id).map(resumo) : [] };
});

// ================================================================================================= abrir chamado pelo suporte
const textoEmailProtocolo = (nome: string, protocolo: string, assunto: string, ordem: string, msg: string, atendenteNome: string) =>
  `Olá, ${primeiro(nome)}!\n\nO SOLUTION abriu um atendimento para você.\n\nProtocolo: ${protFmt(protocolo)}\nAssunto: ${assunto}${ordem ? `\nOrdem: ${ordem}` : ''}\nAtendente: ${primeiro(atendenteNome)}\n\nMensagem:\n${msg}\n\nPara responder, entre no DATACON e toque no botão de atendimento (o balão no canto da tela): a conversa já está aberta lá.\n\nSOLUTION`;

export const abrirChamadoSuporte = chamada('abrirChamadoSuporte', async (req) => {
  const a = await atendente(req), d = req.data || {};
  const tid = String(d.tid || '') || tidDoCodigo(String(d.codigo || '')), uid = String(d.uid || ''), assunto = texto(d.assunto, 120), msg = texto(d.texto, 4000);
  if (!tid || !uid) throw erro('invalid-argument', 'Escolha a empresa e a pessoa.');
  if (assunto.length < 3 || msg.length < 3) throw erro('invalid-argument', 'Escreva o assunto e a mensagem.');
  const [t, m] = await Promise.all([T(tid).get(), T(tid).collection('membros').doc(uid).get()]);
  if (!t.exists || !m.exists) throw erro('not-found', 'Pessoa não encontrada nesta empresa.');
  const ordem = d.ordem ? normOrdem(d.ordem) : '', v = ordem ? await lerOrdem(tid, ordem) : null;
  const ano = new Date(agora() - 3 * 3600e3).getUTCFullYear(), ref = CH.doc(), cont = db.collection('plataforma').doc('contadores');
  const nome = String(m.get('nome') || ''), email = String(m.get('email') || '');
  const protocolo = await db.runTransaction(async (tx) => {
    const k = await tx.get(cont), n = (Number(k.get(`suporte_${ano}`)) || 0) + 1, p = `${ano}${String(n).padStart(6, '0')}`;
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    tx.set(cont, { [`suporte_${ano}`]: n }, { merge: true });
    const msgs = [
      { de: 'atendente', t: `Olá, ${primeiro(nome)}! Aqui é ${primeiro(a.nome)}, do SOLUTION. Abri este atendimento para você (protocolo ${protFmt(p)})${ordem ? `, sobre a ordem ${ordem}` : ''}.`, em: agora(), por: assinatura(a), auto: true },
      { de: 'atendente', t: msg, em: agora() + 1, por: assinatura(a) },
    ];
    tx.create(ref, { protocolo: p, tid, empresaCodigo: codigoEmpresa(tid), empresaNome: t.get('nome') || '', origemChat: true, abertoPeloSuporte: true, lojaId: v?.get('lojaId') || null, lojaNome: v?.get('lojaNome') || null,
      uid, nome, papel: m.get('papel') || '', categoria: d.categoria || 'OUTRO', assunto, referencia: ordem || null, ordemProtocolo: ordem || null, ordemId: v?.id || null,
      prioridade: PRIORIDADES.includes(d.prioridade) ? d.prioridade : 'NORMAL', status: 'HUMANO', msgs, criadoEm: agora(), atualizadoEm: agora(), encaminhadoEm: agora(), assumidoEm: agora(), primeiraRespostaEm: agora(), respondidoEm: agora(),
      atendente: { uid: a.uid, nome: a.nome, matricula: a.matricula, em: agora() }, naoLidoEquipe: false, naoLidoUsuario: true, prazoRespostaMin: 48 * 60 });
    notificar(tx, tid, uid, 'CHAMADO_RESPONDIDO', `O SOLUTION abriu o atendimento ${protFmt(p)} para você: ${assunto}. Responda pelo chat.`, ref.id);
    aP.registrar({ operacao: 'Chamado aberto pelo suporte', uid: a.uid, nome: a.nome, papel: a.papel, alvo: p, depois: { empresa: t.get('nome'), pessoa: nome, assunto, ordem: ordem || null } });
    aT.registrar({ operacao: 'SOLUTION abriu um atendimento', uid: a.uid, nome: `${a.nome} (SOLUTION)`, papel: 'PLATAFORMA', alvo: uid, protocolo: ordem || undefined, motivo: `Protocolo ${protFmt(p)}: ${assunto}` });
    aP.fechar(); aT.fechar();
    return p;
  });
  let emailEnviado = false, emailErro: string | null = null;
  if (d.enviarEmail !== false) {
    if (!email) emailErro = 'A pessoa não tem e-mail cadastrado (o aviso foi só no sistema).';
    else if (!emailLigado()) emailErro = 'E-mail automático desligado (Brevo não configurado).';
    else { const r = await enviarEmail(email, `SOLUTION · protocolo ${protFmt(protocolo)}`, textoEmailProtocolo(nome, protocolo, assunto, ordem, msg, a.nome), 'suporte-protocolo'); emailEnviado = r.ok; emailErro = r.ok ? null : r.erro || 'Falha no envio'; }
  }
  return { id: ref.id, protocolo, emailEnviado, emailErro, email: email || null };
});

// ================================================================================================= prioridade
export const prioridadeChamado = chamada('prioridadeChamado', async (req) => {
  const a = await atendente(req), d = req.data || {}, p = String(d.prioridade || '');
  if (!PRIORIDADES.includes(p)) throw erro('invalid-argument', 'Prioridade inválida.');
  const ref = CH.doc(String(d.id || '')), nRef = ref.collection('interno').doc('notas');
  await db.runTransaction(async (tx) => {
    const [s, n] = await Promise.all([tx.get(ref), tx.get(nRef)]); if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
    if ((s.get('prioridade') || 'NORMAL') === p) return;
    tx.update(ref, { prioridade: p });
    tx.set(nRef, { itens: [...(n.get('itens') || []), { t: `Prioridade alterada de ${s.get('prioridade') || 'NORMAL'} para ${p}`, em: agora(), por: assinatura(a), uid: a.uid, acao: true }].slice(-200) });
  });
  return { ok: true };
});

// ================================================================================================= cópia da conversa por e-mail
async function emailDaPessoa(ch: FirebaseFirestore.DocumentSnapshot) {
  const m = await T(ch.get('tid')).collection('membros').doc(ch.get('uid')).get();
  return String(m.get('email') || '');
}
export const enviarTranscricao = chamada('enviarTranscricao', async (req) => {
  const a = await atendente(req), s = await CH.doc(String(req.data?.id || '')).get();
  if (!s.exists) throw erro('not-found', 'Chamado não encontrado.');
  const email = await emailDaPessoa(s);
  if (!email) throw erro('failed-precondition', 'A pessoa não tem e-mail cadastrado.');
  if (!emailLigado()) throw erro('failed-precondition', 'E-mail automático desligado (Brevo não configurado).');
  const dt = (ms: number) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ').replace(/^(\d{4})-(\d\d)-(\d\d)/, '$3/$2/$1');
  const linhas = (s.get('msgs') || []).filter((m: any) => m.de !== 'interno').map((m: any) => `[${dt(Number(m.em))}] ${m.de === 'user' ? s.get('nome') : m.de === 'bot' ? 'Assistente DATACON' : String(m.por || 'SOLUTION').replace(/ · .*$/, ' (SOLUTION)')}:\n${m.t}${m.arquivo ? ` [arquivo: ${m.arquivo.nome}]` : ''}`);
  const corpo = `Olá, ${primeiro(s.get('nome'))}!\n\nSegue a cópia do seu atendimento no SOLUTION.\n\nProtocolo: ${protFmt(s.get('protocolo'))}\nAssunto: ${s.get('assunto')}${s.get('ordemProtocolo') ? `\nOrdem: ${s.get('ordemProtocolo')}` : ''}\nAberto em: ${dt(s.get('criadoEm'))}\nSituação: ${s.get('status') === 'CONCLUIDO' ? 'Concluído' : 'Em atendimento'}\n\n────────────────────────\n${linhas.join('\n\n')}\n────────────────────────\n\nSOLUTION`;
  const r = await enviarEmail(email, `Cópia do atendimento ${protFmt(s.get('protocolo'))} · SOLUTION`, corpo.slice(0, 90000), 'suporte-transcricao');
  if (!r.ok) throw erro('failed-precondition', `Não foi possível enviar o e-mail: ${r.erro || 'falha'}`);
  const nRef = s.ref.collection('interno').doc('notas');
  await db.runTransaction(async (tx) => { const n = await tx.get(nRef); tx.set(nRef, { itens: [...(n.get('itens') || []), { t: `Cópia da conversa enviada por e-mail para ${email}`, em: agora(), por: assinatura(a), uid: a.uid, acao: true }].slice(-200) }); tx.update(s.ref, { transcricaoEnviadaEm: agora() }); });
  return { ok: true, email };
});

// ================================================================================================= resposta da equipe técnica → pessoa
/** O suporte encaminha a resposta da equipe técnica para quem abriu o atendimento: e-mail (Brevo), aviso no sistema e, se o chat ainda estiver aberto, mensagem no chat. */
export const encaminharRespostaTecnico = chamada('encaminharRespostaTecnico', async (req) => {
  const a = await atendente(req), d = req.data || {}, ref = TEC.doc(String(d.id || '')), msg = texto(d.texto, 4000);
  if (msg.length < 3) throw erro('invalid-argument', 'Escreva a resposta para a pessoa.');
  // sem marcas de formatação (tabelas, títulos, negrito) no chat e no e-mail
  const msgLimpa = msg.replace(/^\s*\|?\s*-{3,}.*$/gm, '').replace(/^\s*\|(.+)\|\s*$/gm, (_x, l) => l.split('|').map((y: string) => y.trim()).filter(Boolean).join(' · ')).replace(/^#{1,6}\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^>\s?/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  const t = await ref.get(); if (!t.exists) throw erro('not-found', 'Chamado técnico não encontrado.');
  if (a.papel !== 'OWNER' && t.get('criadoPor')?.uid !== a.uid) throw erro('permission-denied', 'Quem encaminha é o atendente que abriu o chamado técnico (ou o Admin Master).');
  return encaminharTec(a, ref, msg, msgLimpa, t);
});

/** Encaminha a resposta técnica para a pessoa do atendimento (e-mail + chat + aviso). Usado também ao concluir. */
export async function encaminharTec(a: any, ref: FirebaseFirestore.DocumentReference, msg: string, msgLimpa: string, t: FirebaseFirestore.DocumentSnapshot) {
  if (!t.get('chamadoId')) throw erro('failed-precondition', 'Este chamado técnico não está ligado a um atendimento.');
  const ch = await CH.doc(t.get('chamadoId')).get(); if (!ch.exists) throw erro('not-found', 'Atendimento não encontrado.');
  const email = await emailDaPessoa(ch), prot = protFmt(ch.get('protocolo'));
  let emailEnviado = false, emailErro: string | null = null;
  if (!email) emailErro = 'A pessoa não tem e-mail cadastrado: a resposta foi só pelo sistema.';
  else if (!emailLigado()) emailErro = 'E-mail automático desligado (Brevo não configurado): a resposta foi só pelo sistema.';
  else {
    const linhas = msgLimpa.split('\n').map((x) => x.trim()).filter(Boolean), passos = linhas.filter((x) => /^\d+[.)]\s/.test(x)).map((x) => x.replace(/^\d+[.)]\s*/, '')), resto = linhas.filter((x) => !/^\d+[.)]\s/.test(x));
    const corpo = emailSuporte({ ola: `Olá, ${primeiro(ch.get('nome'))}!`, texto: [`Temos a resposta da equipe técnica para o seu atendimento ${prot}${ch.get('assunto') ? ` (${ch.get('assunto')})` : ''}.`, ...resto], passos, nota: 'Se ainda precisar de ajuda, abra o chat do SOLUTION no sistema e informe o protocolo.', assinatura: `Equipe técnica DATACON · ${a.nome}` });
    const r = await enviarEmail(email, `Resposta do seu atendimento ${prot} · SOLUTION`, corpo, 'suporte-resposta-tecnica'); emailEnviado = r.ok; emailErro = r.ok ? null : r.erro || 'Falha no envio';
  }
  const nRef = ch.ref.collection('interno').doc('notas');
  await db.runTransaction(async (tx) => {
    const [c2, n, t2] = await Promise.all([tx.get(ch.ref), tx.get(nRef), tx.get(ref)]);
    const aberto = c2.get('status') !== 'CONCLUIDO';
    if (aberto) tx.update(ch.ref, { naoLidoUsuario: true, atualizadoEm: agora(), msgs: [...(c2.get('msgs') || []), { de: 'atendente', t: `Resposta da equipe técnica:\n${msgLimpa}`, em: agora(), por: assinatura(a) }].slice(-MAX_MSGS) });
    tx.set(nRef, { itens: [...(n.get('itens') || []), { t: `Resposta da equipe técnica (${t2.get('numero')}) encaminhada${emailEnviado ? ` por e-mail para ${email}` : ' pelo sistema'}${aberto ? ' e no chat' : ''}.`, em: agora(), por: assinatura(a), uid: a.uid, acao: true }].slice(-200) });
    tx.update(ref, { encaminhado: { em: agora(), por: a.nome, email: emailEnviado ? email : null, texto: msg }, atualizadoEm: agora(),
      msgs: [...(t2.get('msgs') || []), { de: 'suporte', t: `Resposta encaminhada para ${ch.get('nome')}${emailEnviado ? ` por e-mail (${email})` : ' pelo sistema'}:\n${msg}`, em: agora(), por: assinatura(a), uid: a.uid }].slice(-MAX_MSGS) });
    notificar(tx, ch.get('tid'), ch.get('uid'), 'CHAMADO_RESPONDIDO', `Resposta do atendimento ${prot}: ${msg.slice(0, 160)}${msg.length > 160 ? '…' : ''}`, ch.id);
  });
  return { ok: true, emailEnviado, emailErro, email: email || null, prazoEstourado: agora() > (Number(t.get('prazoEm')) || Infinity) && !t.get('respondidoTecnicoEm') ? PRAZO_TECNICO : null };
}

// ================================================================================================= mensalidade: só para administrador e gerente
/** O suporte manda a cobrança da mensalidade só para quem responde pela empresa (administrador ou gerente). */
export const enviarCobrancaPessoa = chamada('enviarCobrancaPessoa', async (req) => {
  const a = await atendente(req), d = req.data || {}, tid = String(d.tid || ''), uid = String(d.uid || '');
  const m = await T(tid).collection('membros').doc(uid).get();
  if (!m.exists) throw erro('not-found', 'Pessoa não encontrada nesta empresa.');
  if (!['ADMIN', 'GERENTE'].includes(String(m.get('papel')))) throw erro('permission-denied', 'Assuntos de mensalidade só podem ser tratados com o administrador ou o gerente da empresa.');
  const { financeiroEmpresa } = await import('./suporteMais');
  const f: any = await financeiroEmpresa(tid), abertas = (f?.abertas || []) as any[];
  if (!abertas.length) throw erro('failed-precondition', 'A empresa não tem mensalidade em aberto.');
  const email = String(m.get('email') || ''), nome = String(m.get('nome') || '');
  const brl = (v: number) => `R$ ${Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
  const dt = (ms: number) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('/');
  const total = abertas.reduce((s, x) => s + (Number(x.valor) || 0), 0);
  const corpo = `Olá, ${primeiro(nome)}!\n\nConsta em aberto na ${String((await T(tid).get()).get('nome') || 'sua empresa')} (código ${codigoEmpresa(tid)}):\n\n${abertas.map((x) => `• ${x.descricao}: ${brl(x.valor)}, vencimento ${dt(x.vencimento)}${x.diasAtraso ? ` (${x.diasAtraso} dia(s) de atraso)` : ''}`).join('\n')}\n\nTotal: ${brl(total)}\n\nAssim que o pagamento for confirmado, a baixa é feita na hora. Dúvidas: chat do SOLUTION, dentro do sistema.\n\n${primeiro(a.nome)} · SOLUTION`;
  let ok = false, motivo: string | null = null;
  if (!email) motivo = 'A pessoa não tem e-mail cadastrado: o aviso foi só no sistema.';
  else if (!emailLigado()) motivo = 'E-mail automático desligado (Brevo não configurado): o aviso foi só no sistema.';
  else { const r = await enviarEmail(email, 'Mensalidade do DATACON em aberto', corpo, 'suporte-cobranca'); ok = r.ok; motivo = r.ok ? null : r.erro || 'Falha no envio'; }
  await db.runTransaction(async (tx) => {
    const aT = await prepararAuditoria(db, tx, `tenants/${tid}`);
    notificar(tx, tid, uid, 'SITUACAO_EMPRESA', `Mensalidade do DATACON em aberto: ${brl(total)}. Regularize para evitar bloqueios.`);
    aT.registrar({ operacao: 'SOLUTION enviou a cobrança da mensalidade', uid: a.uid, nome: `${a.nome} (SOLUTION)`, papel: 'PLATAFORMA', alvo: uid, motivo: `${abertas.length} mensalidade(s), ${brl(total)}` });
    aT.fechar();
  });
  return { ok: true, emailEnviado: ok, email: email || null, aviso: motivo, texto: corpo, telefone: soDigitos(m.get('telefone') || '') };
});

// ================================================================================================= empresas (lista para o suporte)
/** Todas as empresas com a situação, vendas, plano, lojas e mensalidade em atraso (para filtrar e agir). */
export const listarEmpresasSuporte = chamada('listarEmpresasSuporte', async (req) => {
  await atendente(req);
  const P = db.collection('plataforma');
  const [es, cobs] = await Promise.all([P.doc('registro').collection('empresas').limit(1000).get(), db.collection('cobrancas').where('situacao', '==', 'ABERTA').limit(2000).get()]);
  const atraso = new Map<string, { valor: number; dias: number; qtd: number }>();
  for (const c of cobs.docs) {
    if (Number(c.get('vencimento')) >= agora()) continue;
    const x = atraso.get(c.get('tid')) || { valor: 0, dias: 0, qtd: 0 };
    x.valor += Number(c.get('valor')) || 0; x.qtd++; x.dias = Math.max(x.dias, Math.floor((agora() - Number(c.get('vencimento'))) / 864e5)); atraso.set(c.get('tid'), x);
  }
  const ts = await Promise.all(es.docs.map((e) => T(e.id).get()));
  const itens = es.docs.map((e, i) => { const t = ts[i]; if (!t.exists) return null; const at = atraso.get(e.id);
    return { tid: e.id, idEmpresa: t.get('idEmpresa') || e.get('idEmpresa') || '', codigo: t.get('codigo') || codigoEmpresa(e.id), nome: String(t.get('nome') || e.get('nomeFantasia') || ''), razaoSocial: e.get('razaoSocial') || '', cnpj: e.get('cnpj') || '', cidade: [e.get('cidade'), e.get('uf')].filter(Boolean).join('/'),
      situacao: t.get('situacao') || 'ATIVA', situacaoMotivo: e.get('situacaoMotivo') || '', vendasBloqueadas: !!t.get('bloqueioVendas')?.ativo, bloqueioMotivo: t.get('bloqueioVendas')?.motivo || '',
      plano: e.get('plano') || null, assinatura: e.get('assinatura')?.situacao || null, valorMensal: Number(e.get('assinatura')?.valor) || 0, responsavel: e.get('responsavelNome') || '', telefone: soDigitos(e.get('responsavelTelefone') || ''),
      emAtraso: at ? Math.round(at.valor * 100) / 100 : 0, diasAtraso: at?.dias || 0, qtdAtraso: at?.qtd || 0, criadoEm: e.get('criadoEm') || null,
      email: e.get('responsavelEmail') || '', qtdLojas: Number(e.get('qtdLojas')) || 0, qtdUsuarios: Number(e.get('qtdUsuarios')) || 0, demo: e.get('demo') === true, bloqueioCodigo: e.get('bloqueioCodigo') || '',
      nexumPay: !!e.get('nexumPayMatricula'), nexumPayMatricula: e.get('nexumPayMatricula') || '', nexumPayUltimoPagamento: e.get('nexumPayUltimoPagamento') || null, diaVencimento: Number(e.get('assinatura')?.diaVencimento) || null };
  }).filter(Boolean);
  // empresas antigas sem ID de identificação: gera agora (uma vez)
  for (const x of itens as any[]) if (x && !x.idEmpresa) x.idEmpresa = await garantirIdEmpresa(x.tid).catch(() => '');
  return { itens: (itens as any[]).filter(Boolean).sort((a, b) => String(a.codigo).localeCompare(String(b.codigo))) };
});
