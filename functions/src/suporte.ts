/**
 * SOLUTION (itens 7 e 37). Fluxo: o usuário abre o chamado → o sistema gera o protocolo → a assistente responde
 * pela base de ajuda → se não resolver, vai para o atendimento humano no portal SOLUTION (centralSuporte.ts)
 * → o atendente assume (saudação automática com nome e matrícula) e responde → o usuário é notificado.
 *
 * Privacidade: o chamado leva só o que a pessoa escreveu, o nome dela, o papel, a empresa e a loja. Nenhum dado de
 * cliente, venda ou financeiro é anexado. A plataforma lê os chamados, nunca os dados da empresa.
 * Os chamados ficam em suporteChamados/{id} (fora das empresas) com o tid: a empresa vê os dela, a plataforma vê todos.
 */
import { garantirIdEmpresa } from './idEmpresa';
import { db, erro, exigirEmpresa, exigirPermissao, agora, CtxEmpresa } from './contexto';
import { chamada, notificar } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';
import { pode } from './lib/perms';
import { respostaAutomatica, CATEGORIAS_SUPORTE, ARTIGOS } from './lib/ajuda';
import { codigoEmpresa } from './lib/valida';
import { salvarAnexo, Arquivo } from './centralSuporte';
import { artigosDaBase, avisoForaDoHorario, respostaIAChat, configSuporte } from './suporteMais';
import { normOrdem } from './suporteExtra';
import { STATUS_VENDA } from './lib/vendas';
const ordemNoTexto = (t: string) => { const m = String(t || '').match(/\bVEN[\s-]?\d{1,6}\b/i); return m ? normOrdem(m[0]) : ''; };

const CH = db.collection('suporteChamados');
const brlB = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataB = (ms?: number) => (ms ? new Date(ms).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
const PROXIMO: Record<string, string> = {
  ORCAMENTO: 'É um orçamento: para virar venda, abra em Ordens e protocolos e toque em "Converter em venda".',
  DESCONTO_PENDENTE: 'O desconto está aguardando a autorização do gerente ou do administrador. Sem pagamento em até 1 hora, a ordem é cancelada sozinha.',
  AGUARDANDO_PAGAMENTO: 'O cliente paga no caixa da loja. Sem pagamento em até 1 hora, a ordem é cancelada sozinha e os produtos voltam ao estoque.',
  PAGA: 'Venda concluída. O comprovante e a guia de garantia podem ser gerados de novo em Ordens e protocolos.',
  CANCELADA: 'A ordem foi cancelada e os produtos voltaram ao estoque.',
  DEVOLVIDA: 'Os produtos voltaram ao estoque e o valor foi devolvido ao cliente.',
};
/** O assistente responde a situação da ordem, respeitando o que o perfil da pessoa pode ver. */
async function situacaoOrdemBot(c: CtxEmpresa, prot: string): Promise<{ t: string; ok: boolean }> {
  const ix = await db.collection('tenants').doc(c.tid).collection('indices').doc('prot_' + prot).get();
  if (!ix.exists) return { ok: false, t: `Não encontrei a ordem ${prot} na ${c.empresaNome}. Confira o número no comprovante ou em Ordens e protocolos e me mande de novo.` };
  const v: any = (await db.collection('tenants').doc(c.tid).collection('vendas').doc(String(ix.get('id'))).get()).data();
  if (!v) return { ok: false, t: `Não encontrei a ordem ${prot}.` };
  if (c.escopo === 'proprio' && v.vendedorUid !== c.uid) return { ok: false, t: `A ordem ${prot} é de outro vendedor, então não posso mostrar os detalhes para você. Peça ao seu gerente.` };
  if (c.escopo === 'lojas' && !(c.lojas || []).includes(v.lojaId)) return { ok: false, t: `A ordem ${prot} é de uma loja que não é sua.` };
  const pago = (v.pagamentos || []).reduce((a: number, p: any) => a + (Number(p.valor) || 0), 0);
  const itens = (v.itens || []).slice(0, 6).map((i: any) => `• ${i.qtd > 1 ? `${i.qtd}x ` : ''}${i.descricao} (${brlB(i.total)})`).join('\n');
  const venc = ['AGUARDANDO_PAGAMENTO', 'DESCONTO_PENDENTE'].includes(v.status) && v.reservaAte ? `\nPrazo para pagar: até ${dataB(v.reservaAte)}` : '';
  return { ok: true, t: `Ordem ${v.protocolo}\nSituação: ${STATUS_VENDA[v.status]?.rotulo || v.status}\nLoja: ${v.lojaNome || '—'} · vendedor ${v.vendedorNome || '—'}\nCriada em ${dataB(v.criadoEm)}\nTotal: ${brlB(v.total)}${pago ? ` · pago ${brlB(pago)}` : ''}${venc}${itens ? `\n\nItens:\n${itens}` : ''}\n\n${PROXIMO[v.status] || ''}${v.canceladaPeloSolution ? '\nCancelada pelo SOLUTION.' : ''}`.trim() };
}
/** Sinais de cliente em risco: irritação, ameaça de cancelar, Procon, urgência com prejuízo. */
const SINAIS_RISCO: [RegExp, string][] = [
  [/cancel\w* (o |meu )?(contrato|plano|sistema|assinatura)|vou (sair|trocar de sistema)|nao quero mais o sistema/, 'Falou em cancelar o sistema'],
  [/procon|advogad|processar|reclame ?aqui|justica/, 'Falou em Procon, Reclame Aqui ou justiça'],
  [/absurd|pessim|horrivel|ridicul|vergonh|palhacada|incompeten|descaso|lixo de sistema/, 'Está irritado(a)'],
  [/perdendo (venda|cliente|dinheiro)|loja parada|nao consigo vender|prejuizo/, 'Diz que está perdendo vendas'],
  [/ja (falei|pedi|abri) (varias|mil|muitas)|de novo esse|toda vez|ninguem resolve|ninguem responde/, 'Problema que se repete'],
];
export function sinaisDeRisco(t: string): string[] {
  const x = String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return SINAIS_RISCO.filter(([r]) => r.test(x)).map(([, m]) => m);
}
const BOTOES_ORDEM: Botao[] = [{ id: 'ordem', t: 'Consultar outra ordem' }, { id: 'cancelar', t: 'Preciso cancelar esta ordem' }, { id: 'resolvido', t: 'Resolveu' }];
const MAX_MSGS = 300;
type Botao = { id: string; t: string };
type Msg = { de: 'user' | 'bot' | 'atendente' | 'interno'; t: string; em: number; por: string; botoes?: Botao[]; arquivo?: Arquivo; auto?: boolean; artigo?: string; ia?: boolean };
// o botão "Passo a passo com imagens" só aparece quando o artigo da base tem imagens (sem imagem o texto já está na mensagem)
const comArtigo = (ids: string[], base: { id: string; imagens?: number }[] = []) => { const k = ids?.[0]; return k?.startsWith('kb_') && (base.find((x) => x.id === k)?.imagens || 0) > 0 ? { artigo: k.slice(3) } : {}; };

// ---------------------------------------------------------------------------- chat (igual ao da NexumCell e do NEXUM RH)
// O assistente responde primeiro, pelos assuntos do menu e pela base de ajuda; o atendente humano entra só em último caso.
/** Cancelamento de ordem só é pedido pelo gerente ou pelo administrador da loja. */
const podeCancelar = (papel: string) => ['ADMIN', 'GERENTE'].includes(papel);
const menuPara = (papel: string) => MENU_CHAT.filter((b) => b.id !== 'cancelar' || podeCancelar(papel));
const botoesOrdem = (papel: string) => BOTOES_ORDEM.filter((b) => b.id !== 'cancelar' || podeCancelar(papel));
const MENU_CHAT: Botao[] = [
  { id: 'ordem', t: 'Consultar ordem' }, { id: 'venda', t: 'Fazer uma venda' }, { id: 'caixa', t: 'Caixa e pagamento' }, { id: 'estoque', t: 'Estoque e IMEI' }, { id: 'cliente', t: 'Cadastro de cliente' },
  { id: 'acesso', t: 'Acesso e senha' }, { id: 'metas', t: 'Minhas Metas e comissões' }, { id: 'troca', t: 'Troca e devolução' }, { id: 'cancelar', t: 'Cancelar uma venda' },
  { id: 'erro', t: 'Erro no sistema' }, { id: 'outro', t: 'Outro assunto' },
];
const OPCOES: Record<string, { categoria: string; artigo?: string; pede?: string }> = {
  ordem: { categoria: 'FUNCIONALIDADE', pede: 'Me passe o número da ordem (está no comprovante e em Ordens e protocolos). Pode ser VEN-000123 ou só o número, por exemplo 123.' },
  venda: { categoria: 'FUNCIONALIDADE', artigo: 'venda' }, caixa: { categoria: 'FUNCIONALIDADE', artigo: 'caixa' }, estoque: { categoria: 'FUNCIONALIDADE', artigo: 'estoque' },
  cliente: { categoria: 'CADASTRO', pede: 'Qual é a dúvida sobre o cadastro do cliente? (Não escreva CPF nem telefone do cliente aqui.)' }, acesso: { categoria: 'LOGIN', artigo: 'login' },
  metas: { categoria: 'FUNCIONALIDADE', artigo: 'metas' }, troca: { categoria: 'FUNCIONALIDADE', artigo: 'devolucao' }, cancelar: { categoria: 'CANCELAMENTO', artigo: 'cancelamento' },
  erro: { categoria: 'PROBLEMA', pede: 'Descreva o erro: em qual tela aconteceu, o que você tocou e a mensagem que apareceu.' },
  outro: { categoria: 'OUTRO', pede: 'Pode escrever a sua dúvida (ex.: “como faço uma venda?”, “como abro o caixa?”).' },
};
const BOTOES_AJUDA: Botao[] = [{ id: 'resolvido', t: 'Resolveu' }, { id: 'menu', t: 'Outro assunto' }];
const FRASE_HUMANO = 'Sua solicitação precisa de detalhamentos mais precisos, então vou chamar um atendente.';
const ASSISTENTE = 'VIVI';
let PRAZO_RET = 72;
const msgHumano = (_protocolo?: string | null, fora?: string | null): Msg => ({ de: 'bot', t: `${FRASE_HUMANO}\n\nO atendente vai te passar o número do protocolo assim que assumir. Ele responde por aqui, mesmo se você fechar e abrir o chat. O prazo de retorno é de até ${PRAZO_RET} horas (normalmente bem antes).${fora ? `\n\n${fora}` : ''}`, em: agora() + 1, por: ASSISTENTE });
const pedeHumano = (t: string) => { const x = String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); return /(falar|chamar|quero|preciso).{0,15}(atendente|humano|pessoa|suporte)/.test(x) || (x.trim().split(/\s+/).length <= 8 && /\b(atendente|humano)\b/.test(x)); };
// sem botão de atendente (20/12/2026): o atendente entra quando a VIVI não entende ou na 3ª vez que a pessoa pede
const ROTULO_ATENDENTE = 'Falar com um atendente', PEDIDOS_ATENDENTE = 3;
const contaPedidos = (msgs: Msg[]) => msgs.filter((m) => m.de === 'user' && (m.t === ROTULO_ATENDENTE || pedeHumano(m.t))).length;
const msgPedido = (n: number, papel: string): Msg => ({ de: 'bot', t: n === 1 ? 'Eu resolvo quase tudo por aqui, na hora. Me conte em uma frase o que aconteceu (ou mande uma foto da tela pelo clipe), ou escolha o assunto:' : 'Ainda quero tentar te ajudar. Escreva com um pouco mais de detalhe o que aparece na tela. Se mesmo assim preferir falar com uma pessoa, escreva "atendente" mais uma vez.', em: agora() + 1, por: ASSISTENTE, botoes: n === 1 ? menuPara(papel) : [{ id: 'menu', t: 'Outro assunto' }] });

const ehDono = (c: CtxEmpresa, ch: FirebaseFirestore.DocumentSnapshot) => ch.get('uid') === c.uid;
/** Quem pode mexer no chamado dentro da empresa: quem abriu, ou o suporte interno/administrador (suporte.alterar). */
function exigirChamado(c: CtxEmpresa, ch: FirebaseFirestore.DocumentSnapshot) {
  if (!ch.exists || ch.get('tid') !== c.tid) throw erro('not-found', 'Chamado não encontrado.');
  if (!ehDono(c, ch) && !pode(c.papel, 'suporte.alterar', c.overrides)) throw erro('permission-denied', 'Este chamado é de outra pessoa.');
}

// ------------------------------------------------------------------------------------------------ usuário

export const abrirChamado = chamada('abrirChamado', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {};
  PRAZO_RET = (await configSuporte()).prazoRetornoHoras || 72;
  exigirPermissao(c, 'suporte.cadastrar');
  const inicio = d.inicio === true;
  const categoria = d.categoria in CATEGORIAS_SUPORTE ? d.categoria : 'OUTRO', assunto = inicio ? 'Atendimento pelo chat' : texto(d.assunto, 120), msg = inicio ? '' : texto(d.mensagem, 4000);
  if (!assunto || (!msg && !inicio)) throw erro('invalid-argument', 'Escreva o assunto e a mensagem.');
  const histUser = await CH.where('uid', '==', c.uid).orderBy('criadoEm', 'desc').limit(12).get().catch(() => null);
  const motivosRisco = [...(histUser?.docs.some((h) => (h.get('avaliacao')?.nota || 5) <= 2 && (h.get('criadoEm') || 0) > agora() - 60 * 864e5) ? ['Deu nota baixa em atendimento recente'] : []),
    ...((histUser?.docs.filter((h) => (h.get('criadoEm') || 0) > agora() - 7 * 864e5).length || 0) >= 4 ? ['Muitos chamados nos últimos 7 dias'] : []), ...sinaisDeRisco(`${assunto} ${msg}`)];
  // mesmo índice da lista (uid + criadoEm decrescente): os 10 últimos chamados, contando os da última hora
  if ((await CH.where('uid', '==', c.uid).orderBy('criadoEm', 'desc').limit(50).get()).docs.filter((x) => Number(x.get('criadoEm')) >= agora() - 3600e3).length >= ((await configSuporte()).maxChamadosHora || 10)) throw erro('resource-exhausted', 'Você já abriu muitos chamados na última hora. Continue nos que estão abertos.');
  let lojaId: string | null = null, lojaNome: string | null = null;
  if (d.lojaId) { if (c.escopo !== 'todas' && !c.lojas.includes(String(d.lojaId))) throw erro('permission-denied', 'Loja não autorizada.'); const l = await c.tenantRef.collection('lojas').doc(String(d.lojaId)).get(); if (l.exists) { lojaId = l.id; lojaNome = l.get('nome'); } }
  // respostas automáticas primeiro; cancelamento e problema técnico vão direto para a equipe
  const direto = !inicio && (categoria === 'CANCELAMENTO' || d.atendente === true);
  const base = direto || inicio ? [] : await artigosDaBase();
  const auto = direto || inicio ? null : respostaAutomatica(`${assunto} ${msg}`, base);
  const ref = CH.doc();
  const msgs: Msg[] = inicio ? [] : [{ de: 'user', t: msg, em: agora(), por: c.nome }];
  if (auto) msgs.push({ de: 'bot', t: auto.texto, em: agora() + 1, por: ASSISTENTE, botoes: BOTOES_AJUDA, ...comArtigo(auto.artigos, base) });
  else if (!direto && !inicio) msgs.push({ de: 'bot', t: 'Não encontrei uma resposta pronta para isso. Estou passando para a equipe do SOLUTION.', em: agora() + 1, por: ASSISTENTE });
  const humano = !auto && !inicio;
  const fora = humano ? await avisoForaDoHorario() : null;
  if (fora) msgs.push({ de: 'bot', t: fora, em: agora() + 2, por: ASSISTENTE });
  if (humano) msgs.push({ de: 'bot', t: 'O atendente vai te passar o número do protocolo assim que assumir o atendimento.', em: agora() + 3, por: ASSISTENTE });
  await db.runTransaction(async (tx) => {
    const p = null;
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (inicio) msgs.push({ de: 'bot', t: `Olá, ${c.nome.split(' ')[0]}! Seja bem-vindo(a) ao atendimento do DATACON.\n\nComo posso ajudar? Escolha um assunto abaixo ou escreva a sua dúvida. Se for sobre uma venda, informe o número da ordem (ex.: VEN-000123).`, em: agora(), por: ASSISTENTE, botoes: menuPara(c.papel) });
    tx.create(ref, { ...(motivosRisco.length ? { risco: { nivel: 'ALTO', motivos: motivosRisco, em: agora() }, prioridade: 'ALTA' } : {}), protocolo: p, tid: c.tid, empresaCodigo: codigoEmpresa(c.tid), empresaId: c.empresaId || (await garantirIdEmpresa(c.tid).catch(() => '')), empresaNome: c.empresaNome, origemChat: inicio, lojaId, lojaNome, uid: c.uid, nome: c.nome, papel: c.papel, categoria, assunto,
      referencia: texto(d.referencia, 40) || null, ordemProtocolo: ordemNoTexto(`${d.referencia || ''} ${assunto} ${msg}`) || null, status: humano ? 'HUMANO' : 'BOT', msgs, artigos: auto?.artigos || [], criadoEm: agora(), atualizadoEm: agora(),
      ...(humano ? { encaminhadoEm: agora(), naoLidoEquipe: true } : {}), naoLidoUsuario: false });
    if (categoria === 'CANCELAMENTO') notificar(tx, c.tid, 'ADMIN', 'CANCELAMENTO_SOLICITADO', `${c.nome} abriu uma solicitação de cancelamento no SOLUTION${d.referencia ? ` (ref. ${texto(d.referencia, 40)})` : ''}.`, ref.id);
    if (!inicio) a.registrar({ operacao: 'Chamado aberto no SOLUTION', uid: c.uid, nome: c.nome, papel: c.papel, loja: lojaId, alvo: assunto, depois: { categoria, assunto } });
    a.fechar();
  });
  return { id: ref.id, protocolo: null, status: humano ? 'HUMANO' : 'BOT' };
});

/** Botões do chat: assunto do menu, "outro assunto" e "falar com um atendente". */
export const opcaoChamado = chamada('opcaoChamado', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, opcao = String(d.opcao || ''), ref = CH.doc(String(d.id || ''));
  exigirPermissao(c, 'suporte.cadastrar');
  const rotulo = MENU_CHAT.find((b) => b.id === opcao)?.t || (opcao === 'menu' ? 'Outro assunto' : opcao === 'atendente' ? ROTULO_ATENDENTE : '');
  const fora = opcao === 'atendente' ? await avisoForaDoHorario() : null;
  const kb = OPCOES[opcao]?.artigo ? (await artigosDaBase()).find((x) => x.substitui === OPCOES[opcao].artigo) : null;
  if (!rotulo) throw erro('invalid-argument', 'Opção inválida.');
  const r = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); exigirChamado(c, s);
    if (!ehDono(c, s)) throw erro('permission-denied', 'Este chamado é de outra pessoa.');
    if (s.get('status') !== 'BOT') throw erro('failed-precondition', 'O chamado já está com um atendente ou foi concluído.');
    const msgs: Msg[] = [{ de: 'user', t: rotulo, em: agora(), por: c.nome }], up: any = { atualizadoEm: agora() };
    if (opcao === 'atendente') {
      const n = contaPedidos([...(s.get('msgs') || []), ...msgs]);
      if (n >= PEDIDOS_ATENDENTE) { msgs.push(msgHumano(null, fora)); Object.assign(up, { status: 'HUMANO', encaminhadoEm: agora(), naoLidoEquipe: true }); }
      else msgs.push(msgPedido(n, c.papel));
    }
    else if (opcao === 'cancelar' && !podeCancelar(c.papel)) {
      msgs.push({ de: 'bot', t: 'O cancelamento de uma venda só pode ser pedido pelo gerente ou pelo administrador da loja. Peça ao seu gerente para chamar o SOLUTION com o número da ordem e o motivo.', em: agora() + 1, por: ASSISTENTE, botoes: [{ id: 'ordem', t: 'Consultar uma ordem' }, { id: 'menu', t: 'Outro assunto' }] });
    }
    else if (opcao === 'cancelar') {
      // cancelamento de ordem (aberta ou já paga) é feito só pelo SOLUTION: vai direto para um atendente
      msgs.push({ de: 'bot', t: `Cancelamento de ordem é feito pela equipe do SOLUTION.${s.get('ordemProtocolo') ? ` Já deixei a ordem ${s.get('ordemProtocolo')} separada para o atendente.` : ' Escreva aqui o número da ordem e o motivo (por exemplo: desistência do cliente).'}\n\nSe a venda já foi paga, os produtos voltam ao estoque e o valor é devolvido ao cliente em dinheiro, saindo do caixa da loja.`, em: agora() + 1, por: ASSISTENTE }, msgHumano(null, fora));
      Object.assign(up, { status: 'HUMANO', encaminhadoEm: agora(), naoLidoEquipe: true, categoria: 'CANCELAMENTO', prioridade: 'ALTA', ...(s.get('assunto') === 'Atendimento pelo chat' ? { assunto: 'Cancelar uma venda' } : {}) });
      notificar(tx, c.tid, 'ADMIN', 'CANCELAMENTO_SOLICITADO', `${c.nome} pediu o cancelamento de uma ordem ao SOLUTION${s.get('ordemProtocolo') ? ` (${s.get('ordemProtocolo')})` : ''}.`, ref.id);
    }
    else if (opcao === 'menu') msgs.push({ de: 'bot', t: 'Certo! Sobre o que você quer falar?', em: agora() + 1, por: ASSISTENTE, botoes: menuPara(c.papel) });
    else {
      const o = OPCOES[opcao], art = kb || (o.artigo ? ARTIGOS.find((x) => x.id === o.artigo) : null);
      Object.assign(up, { categoria: o.categoria, aguardaOrdem: opcao === 'ordem', ...(s.get('assunto') === 'Atendimento pelo chat' ? { assunto: rotulo } : {}) });
      msgs.push(art ? { de: 'bot', t: `${art.titulo}\n${art.texto}\n\nIsso resolveu?`, em: agora() + 1, por: ASSISTENTE, botoes: BOTOES_AJUDA, ...(kb && (kb.imagens || 0) > 0 ? { artigo: kb.id.slice(3) } : {}) }
        : { de: 'bot', t: o.pede || 'Pode escrever.', em: agora() + 1, por: ASSISTENTE, botoes: [{ id: 'menu', t: 'Outro assunto' }] });
      if (o.categoria === 'CANCELAMENTO') notificar(tx, c.tid, 'ADMIN', 'CANCELAMENTO_SOLICITADO', `${c.nome} pediu ajuda para cancelar uma venda pelo chat do SOLUTION.`, ref.id);
    }
    tx.update(ref, { ...up, msgs: [...(s.get('msgs') || []), ...msgs].slice(-MAX_MSGS) });
    return up.status === 'HUMANO';
  });
  return { ok: r };
});

export const mensagemChamado = chamada('mensagemChamado', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, t = texto(d.texto, 4000);
  exigirPermissao(c, 'suporte.cadastrar');
  if (!t && !d.anexo) throw erro('invalid-argument', 'Escreva a mensagem.');
  const ref = CH.doc(String(d.id || ''));
  { const s0 = await ref.get(); exigirChamado(c, s0); if (s0.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'Este atendimento foi encerrado. Para continuar, inicie um novo chat.'); }
  const arquivo = d.anexo ? await salvarAnexo(`suporte/${ref.id}`, d.anexo, c.uid) : null;
  const base = await artigosDaBase(), fora = await avisoForaDoHorario();
  // ainda com o assistente e sem artigo que sirva: a IA tenta responder antes de chamar o atendente
  const s1 = await ref.get();
  const protBot = s1.get('status') === 'BOT' && ehDono(c, s1) && t && !arquivo ? (ordemNoTexto(t) || (s1.get('aguardaOrdem') && /\d/.test(t) ? normOrdem(t) : '')) : '';
  const ordemBot = protBot ? await situacaoOrdemBot(c, protBot) : null;
  const viaIA = !ordemBot && s1.get('status') === 'BOT' && ehDono(c, s1) && t && !arquivo && !pedeHumano(t) && !respostaAutomatica(t, base) ? await respostaIAChat(t) : null;
  const r = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); exigirChamado(c, s);
    if (s.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'Este atendimento foi encerrado. Para continuar, inicie um novo chat.');
    const interno = !ehDono(c, s); // suporte interno da empresa respondendo um colega
    const msgs: Msg[] = [{ de: interno ? 'interno' : 'user', t: t || (arquivo ? `Arquivo: ${arquivo.nome}` : ''), em: agora(), por: interno ? `${c.nome} (suporte interno)` : c.nome, ...(arquivo ? { arquivo } : {}) }];
    let status = s.get('status');
    if (status === 'BOT' && !interno && ordemBot) msgs.push({ de: 'bot', t: ordemBot.t, em: agora() + 1, por: ASSISTENTE, botoes: botoesOrdem(c.papel) });
    else if (status === 'BOT' && !interno && !arquivo && pedeHumano(t) && contaPedidos([...(s.get('msgs') || []), ...msgs]) < PEDIDOS_ATENDENTE) msgs.push(msgPedido(contaPedidos([...(s.get('msgs') || []), ...msgs]), c.papel));
    else if (status === 'BOT' && !interno) {
      const auto = arquivo || pedeHumano(t) ? null : respostaAutomatica(t, base);
      msgs.push(auto ? { de: 'bot', t: auto.texto, em: agora() + 1, por: ASSISTENTE, botoes: BOTOES_AJUDA, ...comArtigo(auto.artigos, base) } : viaIA ? { de: 'bot', t: `${viaIA}\n\nIsso resolveu?`, em: agora() + 1, por: ASSISTENTE, botoes: BOTOES_AJUDA, ia: true } as Msg : msgHumano(null, fora));
      if (!auto && !viaIA) status = 'HUMANO';
    }
    const ord = !interno && !s.get('ordemProtocolo') ? ordemNoTexto(t) : '';
    const sinais = !interno ? sinaisDeRisco(t) : [], riscoAnt = s.get('risco')?.motivos || [];
    const risco = sinais.some((x) => !riscoAnt.includes(x)) ? { nivel: 'ALTO', motivos: [...new Set([...riscoAnt, ...sinais])].slice(0, 6), em: agora() } : null;
    tx.update(ref, { ...(risco ? { risco, ...(['BAIXA', 'NORMAL', undefined, null].includes(s.get('prioridade')) ? { prioridade: 'ALTA' } : {}) } : {}), msgs: [...(s.get('msgs') || []), ...msgs].slice(-MAX_MSGS), status, atualizadoEm: agora(), ...(ordemBot ? { aguardaOrdem: false, ...(ordemBot.ok ? { ordemProtocolo: protBot, referencia: s.get('referencia') || protBot } : {}) } : {}), ...(ord ? { ordemProtocolo: ord, referencia: s.get('referencia') || ord } : {}), ...(status === 'HUMANO' ? { naoLidoEquipe: !interno || s.get('naoLidoEquipe') } : {}),
      ...(status === 'HUMANO' && s.get('status') !== 'HUMANO' ? { encaminhadoEm: agora(), concluidoEm: null } : {}),
      ...(interno ? { naoLidoUsuario: true } : {}) });
    if (interno) notificar(tx, c.tid, s.get('uid'), 'CHAMADO_RESPONDIDO', `Atendimento${s.get('protocolo') ? ` ${s.get('protocolo')}` : ''} respondido pelo suporte interno da empresa.`, ref.id);
    return { status };
  });
  return { status: r.status };
});

export const pedirAtendente = chamada('pedirAtendente', async (req) => {
  const c = await exigirEmpresa(req), ref = CH.doc(String(req.data?.id || ''));
  exigirPermissao(c, 'suporte.cadastrar');
  const fora = await avisoForaDoHorario();
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); exigirChamado(c, s);
    if (s.get('status') !== 'BOT') throw erro('failed-precondition', 'O chamado já está com a equipe ou foi concluído.');
    tx.update(ref, { status: 'HUMANO', encaminhadoEm: agora(), naoLidoEquipe: true, atualizadoEm: agora(), msgs: [...(s.get('msgs') || []), { de: 'bot', t: `Certo. Passei o seu chamado para a equipe do SOLUTION. Você recebe uma notificação quando responderem.${fora ? `\n\n${fora}` : ''}`, em: agora(), por: 'VIVI' }].slice(-MAX_MSGS) });
  });
  return { ok: true };
});

export const concluirChamado = chamada('concluirChamado', async (req) => {
  const c = await exigirEmpresa(req), ref = CH.doc(String(req.data?.id || ''));
  exigirPermissao(c, 'suporte.cadastrar');
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); exigirChamado(c, s);
    if (s.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'Chamado já concluído.');
    tx.update(ref, { status: 'CONCLUIDO', concluidoEm: agora(), concluidoPor: c.nome, resolvidoPelaAssistente: s.get('status') === 'BOT', atualizadoEm: agora() });
  });
  return { ok: true };
});

export const avaliarChamado = chamada('avaliarChamado', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, ref = CH.doc(String(d.id || '')), nota = Math.round(Number(d.nota));
  if (!(nota >= 1 && nota <= 5)) throw erro('invalid-argument', 'Escolha uma nota de 1 a 5.');
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.get('tid') !== c.tid || !ehDono(c, s)) throw erro('permission-denied', 'Só quem abriu avalia o chamado.');
    if (s.get('status') !== 'CONCLUIDO') throw erro('failed-precondition', 'A avaliação abre quando o chamado for concluído.');
    if (s.get('avaliacao')) throw erro('already-exists', 'Chamado já avaliado.');
    const avaliacao = { nota, resolvido: d.resolvido === undefined ? null : !!d.resolvido, comentario: texto(d.comentario, 500), motivo: texto(d.motivo, 60) || null, em: agora() };
    tx.update(ref, { avaliacao, ...(nota <= 2 ? { alertaNotaBaixa: true } : {}) });
  });
  return { ok: true };
});

/** Marca como lidas as respostas do chamado aberto na tela. */
export const atualizarChamado = chamada('atualizarChamado', async (req) => {
  const c = await exigirEmpresa(req), s = await CH.doc(String(req.data?.id || '')).get();
  exigirChamado(c, s);
  if (ehDono(c, s) && s.get('naoLidoUsuario')) await s.ref.update({ naoLidoUsuario: false });
  return { ok: true };
});

// As funções da equipe (assumir, responder, notas, ações, equipe técnica) ficam em centralSuporte.ts.

/** Formulário de identificação (bolha de perguntas) respondido pela pessoa no chat. */
export const responderFormularioChamado = chamada('responderFormularioChamado', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, ref = CH.doc(String(d.id || ''));
  const v: Record<string, string> = {}; for (const [k, x] of Object.entries(d.valores || {})) v[texto(k, 30)] = texto(x, 200);
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref); exigirChamado(c, s);
    if (!ehDono(c, s)) throw erro('permission-denied', 'Só quem abriu responde o formulário.');
    if (s.get('status') === 'CONCLUIDO') throw erro('failed-precondition', 'Este atendimento foi encerrado. Para continuar, inicie um novo chat.');
    const ms: any[] = [...(s.get('msgs') || [])], i = ms.map((m) => !!m.formulario && !m.formulario.respondido).lastIndexOf(true);
    if (i < 0) throw erro('failed-precondition', 'Não há formulário para responder.');
    const campos: any[] = ms[i].formulario.campos || [];
    for (const f of campos) if (f.obrig && !String(v[f.k] ?? f.v ?? '').trim()) throw erro('invalid-argument', `Preencha: ${f.rot}.`);
    const valores = Object.fromEntries(campos.map((f) => [f.k, String(v[f.k] ?? f.v ?? '').trim()]));
    ms[i] = { ...ms[i], formulario: { ...ms[i].formulario, respondido: true, respondidoEm: agora(), valores } };
    ms.push({ de: 'user', t: campos.map((f) => `${f.rot}: ${valores[f.k] || '—'}`).join('\n'), em: agora(), por: c.nome, formularioResposta: true });
    const ord = ordemNoTexto(valores.ordem || '');
    tx.update(ref, { msgs: ms.slice(-MAX_MSGS), identificacao: valores, atualizadoEm: agora(), naoLidoEquipe: true, ...(ord && !s.get('ordemProtocolo') ? { ordemProtocolo: ord } : {}) });
  });
  return { ok: true };
});
