/**
 * Mais ferramentas da equipe técnica (Admin Master), a partir do chamado técnico (13/12/2026):
 * - destravar o login (trava de 15 minutos por senha errada, tentativas do autenticador e do caixa);
 * - acesso da pessoa: o que o perfil dela vê e faz no sistema (sem dados da empresa);
 * - sessões: último acesso e derrubar todas as sessões;
 * - reenviar o link de cadastro (cadastro que ainda não foi ativado) e resetar o sistema de alguém da equipe SOLUTION;
 * - fechar um caixa que ficou aberto por problema no fechamento (com o valor esperado; a empresa confere);
 * - destravar uma ordem parada em "aguardando" ou um aparelho (IMEI) preso em reserva;
 * - conferência da nota fiscal (configuração e notas rejeitadas, sem emitir nada);
 * - linha do tempo da pessoa, pela auditoria (só o nome da operação e a hora);
 * - copiloto de mensagens com IA (a equipe técnica revisa e aperta Enviar).
 * Regra do SaaS: nada aqui mostra clientes, valores, vendas ou estoque além do mínimo para achar o problema.
 * Toda ação que muda algo pede motivo e fica na auditoria (da empresa e da plataforma).
 */
import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { db, auth, erro, agora, exigirPlataforma } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria, colecaoAuditoria } from './lib/auditoria';
import { texto, soDigitos } from './lib/valida';
import { MODULOS, ACOES, pode, ESCOPO, NOME_PAPEL, PapelEmpresa, Chave } from './lib/perms';
import { REFS } from './plataforma';
import { destravarEntrada, travaEntrada } from './matriculas';
import { reenviarAtivacaoPlataforma } from './usuarios';
import { caixasAbertosTecnico, fecharCaixaTecnico } from './caixa';
import { destravarVendaTecnica } from './vendas';
import { explicarRejeicao } from './lib/rejeicaoNfce';

const CH = db.collection('suporteChamados');
const TEC = db.collection('chamadosTecnicos');
const EQUIPE = db.collection('plataforma').doc('equipe').collection('usuarios');
const T = (tid: string) => db.collection('tenants').doc(tid);
const ROT_ACAO: Record<string, string> = { ver: 'ver', cadastrar: 'cadastrar', alterar: 'alterar', excluir: 'excluir', aprovar: 'aprovar', transferir: 'transferir', receber: 'receber', relatorios: 'relatórios', cancelar: 'cancelar' };
const quando = (v: unknown) => { if (!v) return null; const n = Number(v), d = new Date(Number.isFinite(n) && n > 1e11 ? n : String(v)); return isNaN(d.getTime()) ? null : d.getTime(); };

/** Admin Master + chamado técnico (+ o atendimento ligado, quando a ferramenta é sobre a pessoa). */
async function contexto(req: any, precisaPessoa = true) {
  const p = await exigirPlataforma(req, ['OWNER']);
  const t = await TEC.doc(String(req.data?.tecnicoId || '')).get();
  if (!t.exists) throw erro('not-found', 'Chamado técnico não encontrado.');
  const ch = t.get('chamadoId') ? await CH.doc(String(t.get('chamadoId'))).get() : null;
  if (precisaPessoa && !ch?.exists) throw erro('failed-precondition', 'Este chamado técnico não está ligado a um atendimento.');
  const tid = String(ch?.get('tid') || t.get('tid') || ''), uid = String(ch?.get('uid') || '');
  if (precisaPessoa && !tid) throw erro('failed-precondition', 'Não achei a empresa deste chamado técnico.');
  return { p, t, ch, tid, uid };
}
const exigirMotivo = (m: unknown) => { const x = texto(m, 200); if (x.length < 5) throw erro('invalid-argument', 'Escreva o motivo (pelo menos 5 letras): fica na auditoria.'); return x; };

/** Registra na auditoria da plataforma e da empresa, e deixa uma linha no chamado técnico. */
async function registrar(c: Awaited<ReturnType<typeof contexto>>, operacao: string, alvo: string, motivo: string, linhaChamado?: string) {
  await db.runTransaction(async (tx) => {
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aT = c.tid ? await prepararAuditoria(db, tx, `tenants/${c.tid}`) : null;
    aP.registrar({ operacao, uid: c.p.uid, nome: c.p.nome, papel: 'OWNER', alvo, motivo: `${motivo} · ${c.t.get('numero') || c.t.id}` });
    aT?.registrar({ operacao, uid: c.p.uid, nome: `${c.p.nome} (equipe técnica DATACON)`, papel: 'PLATAFORMA', alvo, motivo });
    tx.update(c.t.ref, { msgs: FieldValue.arrayUnion({ de: 'sistema', t: linhaChamado || `${operacao}: ${alvo}. Motivo: ${motivo}.`, em: agora(), por: 'Sistema' }), atualizadoEm: agora() });
    aP.fechar(); aT?.fechar();
  });
}

// ------------------------------------------------------------------------------------------------ leitura
export const ferramentaTecnico = chamada('ferramentaTecnico', async (req) => {
  const parte = String(req.data?.parte || '');
  if (parte === 'solution') {
    await exigirPlataforma(req, ['OWNER']);
    const q = await EQUIPE.where('papel', '==', 'SUPORTE').limit(100).get();
    return { equipe: q.docs.map((d) => ({ uid: d.id, nome: d.get('nome') || '', matricula: d.get('matricula') || '', ativo: d.get('ativo') === true, presenca: d.get('presenca') || 'offline', resetEm: d.get('resetSistemaEm') || null })).sort((a, b) => a.nome.localeCompare(b.nome)) };
  }
  const c = await contexto(req, parte !== 'fiscal' && parte !== 'caixas' && parte !== 'reenvio');
  if (!c.tid) throw erro('failed-precondition', 'Não achei a empresa deste chamado técnico.');
  if (parte === 'pessoa') {
    const [m, u, seg, t, emp] = await Promise.all([T(c.tid).collection('membros').doc(c.uid).get(), auth.getUser(c.uid).catch(() => null), db.collection('segredos2fa').doc(c.uid).get(), T(c.tid).get(), REFS.EMPRESAS.doc(c.tid).get().catch(() => null)]);
    if (!m.exists) throw erro('not-found', 'A pessoa não está mais nesta empresa.');
    const papel = String(m.get('papel')) as PapelEmpresa, overrides = (t.get('permissoes') || {}) as any;
    const lojasIds: string[] = m.get('lojas') || [], lojas = lojasIds.length ? (await db.getAll(...lojasIds.slice(0, 30).map((l) => T(c.tid).collection('lojas').doc(l)))).map((l) => String(l.get('nome') || l.id)) : [];
    const modulos = Object.entries(MODULOS).map(([k, nome]) => ({ nome, acoes: ACOES.filter((a) => pode(papel, `${k}.${a}` as Chave, overrides)).map((a) => ROT_ACAO[a]) })).filter((x) => x.acoes.length);
    const trava = await travaEntrada({ matricula: m.get('matricula') || '', cpf: soDigitos(m.get('cpf') || ''), cnpj: papel === 'ADMIN' ? soDigitos(emp?.get('cnpj') || t.get('cnpj') || '') : '' });
    return {
      pessoa: { nome: m.get('nome') || '', papel: NOME_PAPEL[papel] || papel, matricula: m.get('matricula') || '', situacao: m.get('suspensoPlataforma') ? 'Suspensa pela plataforma' : m.get('status') === 'ATIVO' ? 'Ativa' : String(m.get('status') || ''), lojas, escopo: ESCOPO[papel] === 'todas' ? 'Todas as lojas' : ESCOPO[papel] === 'lojas' ? 'Só as lojas dela' : 'Só o que é dela' },
      acesso: modulos,
      conta: { desativada: !!u?.disabled, ultimoLogin: quando(u?.metadata.lastSignInTime), ultimaAtividade: quando(u?.metadata.lastRefreshTime), sessoesValidasDesde: quando(u?.tokensValidAfterTime), loginPor: !u?.email || String(u.email).endsWith('@cpf.datacon.app') ? 'CPF ou matrícula' : 'e-mail, CPF ou matrícula' },
      autenticador: { ativo: seg.get('ativo') === true, falhas: Number(seg.get('falhas')) || 0, bloqueadoAte: Number(seg.get('bloqueadoAte')) > agora() ? Number(seg.get('bloqueadoAte')) : 0 },
      trava,
    };
  }
  if (parte === 'linha') {
    const nome = String(c.ch?.get('nome') || ''), q = await colecaoAuditoria(db, `tenants/${c.tid}`).orderBy('seq', 'desc').limit(600).get();
    const itens = q.docs.map((d) => d.data()).filter((r: any) => r.uid === c.uid || (nome && r.alvo === nome)).slice(0, 80)
      .map((r: any) => ({ em: r.em, operacao: String(r.operacao || ''), quem: r.uid === c.uid ? 'A própria pessoa' : String(r.nome || ''), sobre: r.uid !== c.uid }));
    return { itens, olhados: q.size };
  }
  if (parte === 'reenvio') {
    const [ms, cvs] = await Promise.all([T(c.tid).collection('membros').limit(300).get(), T(c.tid).collection('convites').where('status', '==', 'AGUARDANDO_ATIVACAO').limit(100).get()]);
    const ordem: Record<string, number> = { ADMIN: 0, GERENTE: 1, VENDEDOR: 2, CAIXA: 3 };
    return {
      tid: c.tid,
      membros: ms.docs.filter((d) => !d.get('removido')).map((d) => ({ uid: d.id, nome: d.get('nome') || '', papel: NOME_PAPEL[d.get('papel') as PapelEmpresa] || d.get('papel'), codPapel: d.get('papel'), matricula: d.get('matricula') || '', ativo: d.get('status') === 'ATIVO', temEmail: !!String(d.get('email') || '').trim(), doAtendimento: d.id === c.uid }))
        .sort((a, b) => (ordem[a.codPapel] ?? 9) - (ordem[b.codPapel] ?? 9) || a.nome.localeCompare(b.nome)),
      convites: cvs.docs.map((d) => ({ id: d.id, nome: d.get('nome') || '', papel: NOME_PAPEL[d.get('papel') as PapelEmpresa] || d.get('papel'), temEmail: !!d.get('email'), expira: Number(d.get('ativacaoExpira')) || null })),
    };
  }
  if (parte === 'caixas') return { caixas: await caixasAbertosTecnico(c.tid) };
  if (parte === 'fiscal') {
    const [t, meta, emp, lojas, rej] = await Promise.all([T(c.tid).get(), T(c.tid).collection('meta').doc('fiscal').get(), REFS.EMPRESAS.doc(c.tid).get().catch(() => null), T(c.tid).collection('lojas').limit(50).get(),
      T(c.tid).collection('vendas').where('notaFiscal.status', '==', 'REJEITADA').limit(40).get().catch(() => null)]);
    const cfg = meta.get('cfg') || null, ncm = cfg?.ncm || {}, ativas = lojas.docs.filter((l) => l.get('situacao') === 'ATIVA'), cnpjEmp = soDigitos(emp?.get('cnpj') || '');
    const itens: { ok: boolean; titulo: string; detalhe: string }[] = [];
    const hab = !!t.get('config.fiscal.habilitado'), amb = String(meta.get('ambiente') || t.get('config.fiscal.ambiente') || 'homologacao');
    itens.push({ ok: hab, titulo: 'Emissão de NFC-e', detalhe: hab ? `Ligada, ambiente de ${amb === 'producao' ? 'PRODUÇÃO (notas valem de verdade)' : 'homologação (teste)'}.` : 'Desligada nesta empresa.' });
    itens.push({ ok: !!meta.get('token'), titulo: 'Conta no provedor fiscal', detalhe: meta.get('token') ? 'Token da Focus NFe informado.' : 'Falta o token da Focus NFe em Configurações > Nota fiscal.' });
    itens.push({ ok: !!cfg, titulo: 'Configuração salva', detalhe: cfg ? `Regime ${cfg.regime === 'NORMAL' ? 'normal' : 'Simples Nacional'}, CFOP ${cfg.cfopPadrao}.` : 'O administrador abre Configurações > Nota fiscal e toca em Salvar.' });
    const faltaNcm = ['APARELHO', 'CAPA', 'PELICULA', 'OUTRO'].filter((k) => String(ncm[k] || '').length !== 8);
    itens.push({ ok: !faltaNcm.length, titulo: 'NCM padrão', detalhe: faltaNcm.length ? `Falta o NCM (8 números) de: ${faltaNcm.map((k) => ({ APARELHO: 'aparelhos', CAPA: 'capas', PELICULA: 'películas', OUTRO: 'outros' } as any)[k]).join(', ')}. Sem ele, só passa o produto que tem NCM no cadastro.` : 'Aparelhos, capas, películas e outros com NCM.' });
    for (const l of ativas) {
      const cl = soDigitos(l.get('cnpj') || ''), usa = !cl && ativas.length === 1 && cnpjEmp.length === 14;
      itens.push({ ok: cl.length === 14 || usa, titulo: `CNPJ da loja ${l.get('nome')}`, detalhe: cl.length === 14 ? 'Cadastrado.' : usa ? 'Sem CNPJ na loja: usa o CNPJ da empresa (uma loja ativa só).' : 'Sem CNPJ: cadastre em Lojas > Alterar.' });
    }
    itens.push({ ok: true, titulo: 'Inscrição estadual', detalhe: 'Fica no cadastro da empresa na Focus NFe, junto com o certificado A1 e o CSC: o DATACON não guarda. Se a SEFAZ recusar a IE, a correção é lá.' });
    const rejeitadas = (rej?.docs || []).map((d) => ({ protocolo: d.get('protocolo'), loja: d.get('lojaNome') || '', em: Number(d.get('notaFiscal.atualizadaEm') || d.get('atualizadoEm')) || 0, mensagem: String(d.get('notaFiscal.mensagem') || 'Sem mensagem da SEFAZ'), tentativas: Number(d.get('notaFiscal.tentativas')) || 1 }))
      .sort((a, b) => b.em - a.em).slice(0, 20).map((r) => ({ ...r, explicacao: explicarRejeicao(r.mensagem) }));
    return { itens, rejeitadas, ambiente: amb };
  }
  throw erro('invalid-argument', 'Parte inválida.');
});

// ------------------------------------------------------------------------------------------------ ações (pedem motivo)
export const acaoFerramentaTecnico = chamada('acaoFerramentaTecnico', async (req) => {
  const d = req.data || {}, acao = String(d.acao || '');
  if (acao === 'resetSolution') {
    const c = await contexto(req, false), motivo = exigirMotivo(d.motivo), uid = String(d.uid || '');
    const u = await EQUIPE.doc(uid).get();
    if (!u.exists || u.get('papel') !== 'SUPORTE') throw erro('not-found', 'Pessoa da equipe SOLUTION não encontrada.');
    await auth.revokeRefreshTokens(uid).catch(() => null);
    const au = await auth.getUser(uid).catch(() => null), cl = (au?.customClaims || {}) as any;
    if (cl.mfa || cl.mfas) { const { mfa, mfas, ...resto } = cl; await auth.setCustomUserClaims(uid, resto).catch(() => null); }
    const mat = String(u.get('matricula') || '');
    await Promise.all([
      db.collection('segredos2fa').doc(uid).update({ falhas: 0, bloqueadoAte: 0 }).catch(() => null),
      destravarEntrada({ matricula: mat }),
      u.ref.update({ resetSistemaEm: agora(), resetSistemaPor: `${c.p.nome} (equipe técnica)`, presenca: 'offline' }),
    ]);
    await registrar({ ...c, tid: '' }, 'Equipe técnica resetou o sistema de atendente SOLUTION', `${u.get('nome')} (${mat || 'sem matrícula'})`, motivo,
      `Sistema do SOLUTION de ${u.get('nome')} resetado: aparelhos desconectados, travas de senha e do autenticador zeradas. Motivo: ${motivo}.`);
    return { ok: true, nome: u.get('nome') };
  }
  const c = await contexto(req, !['reenviarConvite', 'fecharCaixa', 'destravarVenda'].includes(acao) || !!d.daPessoa);
  if (!c.tid) throw erro('failed-precondition', 'Não achei a empresa deste chamado técnico.');
  if (acao === 'destravarVenda' && !d.executar) return destravarVendaTecnica(c.tid, { protocolo: d.protocolo ? String(d.protocolo) : undefined, imei: d.imei ? String(d.imei) : undefined }, { uid: c.p.uid, nome: c.p.nome, papel: 'OWNER' }, '', false);
  const motivo = exigirMotivo(d.motivo);
  if (acao === 'destravarLogin') {
    const [m, emp, t] = await Promise.all([T(c.tid).collection('membros').doc(c.uid).get(), REFS.EMPRESAS.doc(c.tid).get().catch(() => null), T(c.tid).get()]);
    if (!m.exists) throw erro('not-found', 'A pessoa não está mais nesta empresa.');
    const cpf = soDigitos(m.get('cpf') || ''), papel = String(m.get('papel'));
    const travas = await destravarEntrada({ matricula: m.get('matricula') || '', cpf, cnpj: papel === 'ADMIN' ? soDigitos(emp?.get('cnpj') || t.get('cnpj') || '') : '' });
    await Promise.all([
      db.collection('segredos2fa').doc(c.uid).update({ falhas: 0, bloqueadoAte: 0 }).catch(() => null),
      cpf ? T(c.tid).collection('tentativasCaixa').doc(createHash('sha256').update(cpf).digest('hex')).delete().catch(() => null) : null,
    ]);
    await registrar(c, 'Equipe técnica destravou o login', String(m.get('nome')), motivo, `Login de ${m.get('nome')} destravado (trava de senha errada, tentativas do autenticador e do caixa). Motivo: ${motivo}.`);
    await c.ch!.ref.update({ msgs: FieldValue.arrayUnion({ de: 'atendente', auto: true, t: 'Destravamos o seu acesso. Pode entrar de novo com o seu login e a sua senha.', em: agora(), por: 'Equipe técnica DATACON' }), naoLidoUsuario: true, atualizadoEm: agora() }).catch(() => null);
    return { ok: true, travas };
  }
  if (acao === 'derrubarSessoes') {
    const m = await T(c.tid).collection('membros').doc(c.uid).get();
    if (!m.exists) throw erro('not-found', 'A pessoa não está mais nesta empresa.');
    await auth.revokeRefreshTokens(c.uid);
    await registrar(c, 'Equipe técnica derrubou todas as sessões', String(m.get('nome')), motivo, `Todas as sessões de ${m.get('nome')} foram derrubadas: os aparelhos pedem login de novo. Motivo: ${motivo}.`);
    await db.runTransaction(async (tx) => { notificar(tx, c.tid, c.uid, 'SEGURANCA', 'A equipe técnica desconectou o seu acesso de todos os aparelhos. Entre de novo com o seu login e a sua senha.', c.uid); });
    return { ok: true };
  }
  if (acao === 'reenviarConvite') {
    const r = await reenviarAtivacaoPlataforma(c.tid, String(d.conviteId || ''), { uid: c.p.uid, nome: c.p.nome }, motivo);
    await registrar({ ...c, tid: '' }, 'Equipe técnica reenviou o link de cadastro', r.nome, motivo, `Link de cadastro de ${r.nome} reenviado${r.emailEnviado ? ` para ${r.email}` : ' (o e-mail não saiu)'}. Motivo: ${motivo}.`);
    return r;
  }
  if (acao === 'fecharCaixa') {
    const r = await fecharCaixaTecnico(c.tid, String(d.caixaId || ''), { uid: c.p.uid, nome: c.p.nome }, motivo);
    await registrar({ ...c, tid: '' }, 'Equipe técnica fechou caixa que ficou aberto', `${r.codigo} (${r.loja}, ${r.operador})`, motivo, `Caixa ${r.codigo} (${r.loja}, ${r.operador}) fechado pela equipe técnica com o valor esperado. O administrador da empresa foi avisado para conferir. Motivo: ${motivo}.`);
    return r;
  }
  if (acao === 'destravarVenda') {
    const r: any = await destravarVendaTecnica(c.tid, { protocolo: d.protocolo ? String(d.protocolo) : undefined, imei: d.imei ? String(d.imei) : undefined }, { uid: c.p.uid, nome: c.p.nome, papel: 'OWNER' }, motivo, true);
    if (r.feito) await registrar({ ...c, tid: '' }, 'Equipe técnica destravou ordem ou aparelho', r.protocolo || `IMEI ${r.imei}`, motivo, `${r.protocolo ? `Ordem ${r.protocolo}` : `Aparelho ${r.codigo} (IMEI final ${String(r.imei).slice(-4)})`}: ${r.explicacao} Motivo: ${motivo}.`);
    return r;
  }
  throw erro('invalid-argument', 'Ação inválida.');
});

// ------------------------------------------------------------------------------------------------ copiloto de mensagens
const SIS_COPILOTO = `Você é o copiloto de mensagens da equipe técnica do DATACON (sistema para lojas de celular). Escreva a mensagem que a equipe técnica vai mandar.
Regras: português do Brasil, simples e educado, sem emojis, sem markdown (nada de #, ** ou tabelas). Use passos numerados (1., 2., 3.) quando houver o que fazer.
Formato: comece com "Causa provável:" em uma linha; depois "O que fazer:" com os passos; termine com "Para o cliente:" e uma mensagem curta para a pessoa da loja.
Nunca invente funções do sistema; se não souber, diga o que precisa ser conferido. Nunca peça senha, código do autenticador ou número de cartão. No máximo 1200 caracteres.`;
export const copilotoTecnico = chamada('copilotoTecnico', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const d = req.data || {}, t = await TEC.doc(String(d.id || '')).get();
  if (!t.exists) throw erro('not-found', 'Chamado técnico não encontrado.');
  const { modeloPlataforma, chat, textoLimpoIA } = await import('./ia');
  const m = await modeloPlataforma().catch(() => null);
  if (!m) return { texto: '', aviso: 'Provedor de IA não configurado (Admin Master > Provedor de IA).' };
  const PEDIDOS: Record<string, string> = {
    sugerir: 'Escreva a mensagem de solução para este chamado.',
    curto: 'Reescreva o rascunho bem mais curto, mantendo os passos essenciais.',
    simples: 'Reescreva o rascunho com palavras mais simples, para alguém que não entende de tecnologia.',
    passos: 'Reescreva o rascunho como passo a passo numerado, um passo por linha.',
    cliente: 'Escreva só a mensagem curta e gentil para a pessoa da loja, sem termos técnicos.',
    formal: 'Reescreva o rascunho em tom mais formal e cordial.',
    imagens: 'Reescreva o rascunho indicando, nos passos, que as imagens anexadas mostram onde tocar (ex.: "veja a imagem 1").',
  };
  const tipo = String(d.pedido || 'sugerir'), livre = texto(d.instrucao, 300), rascunho = String(d.rascunho || '').slice(0, 3000).trim();
  const pedido = livre ? `Faça isto: ${livre}` : PEDIDOS[tipo] || PEDIDOS.sugerir;
  const conversa = (t.get('msgs') || []).slice(-20).map((x: any) => `${x.de === 'tecnico' ? 'EQUIPE TÉCNICA' : x.de === 'sistema' ? 'SISTEMA' : 'ATENDENTE'}: ${String(x.t || '').slice(0, 800)}`).join('\n');
  const dg = t.get('diagnostico'), diag = dg ? `\nRobô de diagnóstico: ${dg.resumo}\n${(dg.itens || []).filter((i: any) => i.status !== 'ok').map((i: any) => `- ${i.titulo}: ${i.detalhe}`).join('\n')}` : '';
  try {
    const r = await chat(m, SIS_COPILOTO, `${pedido}\n\nAssunto: ${t.get('assunto') || ''}${diag}\nImagens anexadas pela equipe técnica: ${Math.max(0, Math.min(6, Number(d.imagens) || 0))}\n\nConversa do chamado técnico:\n${conversa}${rascunho ? `\n\nRascunho atual:\n${rascunho}` : ''}`, false, 900);
    return { texto: (textoLimpoIA ? textoLimpoIA(r) : String(r)).replace(/\*\*/g, '').trim().slice(0, 3500) };
  } catch (e: any) { return { texto: '', aviso: `A IA não respondeu agora (${String(e?.message || e).slice(0, 80)}).` }; }
});
