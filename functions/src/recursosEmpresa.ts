/**
 * ADMIN MASTER > Minhas Metas e treinamento por empresa (pedido dela, 14/12): "muitas empresas podem não ser a favor
 * do Minhas Metas". O Admin Master escolhe a empresa e liga ou desliga, sem prazo, o Minhas Metas e o treinamento,
 * sempre com motivo e registro na auditoria da plataforma e na da empresa. Desligar não apaga nada.
 *   Minhas Metas desligado: o menu some do DATACON da empresa, ninguém entra no app, nada é calculado nem enviado,
 *   e nenhum login é liberado nem e-mail sai.
 *   Treinamento desligado: sem trava de venda nem de caixa, e o menu Treinamento some do portal da empresa.
 * A mesma tela manda o link do Minhas Metas e o do treinamento para quem a empresa tiver (mmLinkEnviar e treinamentoLinkEnviar).
 */
import { db, erro, exigirPlataforma, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { emailValido, DOMINIO_CPF } from './lib/valida';
import { CAMPO_RECURSO, NOME_RECURSO, desligado, validarPedidoRecurso } from './lib/recursos';
import { CURSO_PAPEL, EstadoTreino, pendentes, cursoDoPapel } from './lib/treinamento';

const T = (tid: string) => db.collection('tenants').doc(tid);
const tidOk = (tid: string) => /^[A-Za-z0-9_-]{3,60}$/.test(tid);
const emailReal = (e: unknown) => { const x = String(e || '').toLowerCase().trim(); return emailValido(x) && !x.endsWith('@' + DOMINIO_CPF) ? x : ''; };
const NOME_SITUACAO: Record<string, string> = { APROVADO: 'Liberado', PENDENTE: 'Aguardando liberação', RECUSADO: 'Recusado', BLOQUEADO: 'Bloqueado' };

/** Estado da empresa e a equipe ativa com a situação de cada um no Minhas Metas e no treinamento. */
export const recursosEmpresa = chamada('recursosEmpresa', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const tid = String(req.data?.tid || '').trim();
  if (!tidOk(tid)) throw erro('invalid-argument', 'Escolha a empresa.');
  const [t, ms, logins, cfg] = await Promise.all([
    T(tid).get(), T(tid).collection('membros').where('status', '==', 'ATIVO').limit(500).get(),
    db.collection('metasLogins').where('tid', '==', tid).get(), db.collection('plataforma').doc('treinamento').get(),
  ]);
  if (!t.exists) throw erro('not-found', 'Empresa não encontrada.');
  const porUid = new Map(logins.docs.map((d) => [String(d.get('uid')), d]));
  const liberadoAte = Number(t.get('treinamentoLiberado.ate')) || 0;
  return {
    tid, nome: String(t.get('nome') || tid), situacao: String(t.get('situacao') || ''), teste: tid.startsWith('DEMO-'),
    minhasMetas: { ligado: !desligado(t, 'MINHAS_METAS'), desligado: desligado(t, 'MINHAS_METAS') },
    treinamento: { ligado: !desligado(t, 'TREINAMENTO'), desligado: desligado(t, 'TREINAMENTO'), obrigatorioGeral: cfg.get('obrigatorio') !== false, liberadoAte: liberadoAte > agora() ? liberadoAte : null },
    pessoas: ms.docs.filter((d) => !d.get('removido') && d.get('origem') !== 'ADMIN_MASTER_TESTE').map((d) => {
      const papel = String(d.get('papel') || ''), l = porUid.get(d.id), curso = cursoDoPapel(papel);
      const faltam = curso ? pendentes((d.get('treinamento') || {}) as EstadoTreino, CURSO_PAPEL[curso]) : [];
      const sit = l ? String(l.get('situacao') || 'PENDENTE') : '';
      return {
        id: d.id, nome: String(d.get('nome') || ''), papel, email: emailReal(d.get('email')) || null,
        metas: ['ADMIN', 'GERENTE', 'VENDEDOR'].includes(papel), metasSituacao: sit ? NOME_SITUACAO[sit] || sit : 'Ainda sem acesso', metasCodigo: sit || 'NENHUM',
        senhaCriada: !!l && sit === 'APROVADO' && l.get('senhaPadrao') !== true, matricula: l?.id || String(d.get('matricula') || '') || null,
        curso, treinoConcluido: !!curso && faltam.length === 0,
      };
    }).sort((a, b) => ['ADMIN', 'GERENTE', 'VENDEDOR', 'CAIXA'].indexOf(a.papel) - ['ADMIN', 'GERENTE', 'VENDEDOR', 'CAIXA'].indexOf(b.papel) || a.nome.localeCompare(b.nome)),
  };
});

/** Empresas com o Minhas Metas ou o treinamento desligado (para a lista da tela). */
export const recursosLista = chamada('recursosLista', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const [a, b] = await Promise.all([
    db.collection('tenants').where('mmDesligado.em', '>', 0).limit(300).get().catch(() => null),
    db.collection('tenants').where('treinoDesligado.em', '>', 0).limit(300).get().catch(() => null),
  ]);
  const mapa = new Map<string, { tid: string; nome: string; minhasMetas: ReturnType<typeof desligado>; treinamento: ReturnType<typeof desligado> }>();
  for (const d of [...(a?.docs || []), ...(b?.docs || [])]) mapa.set(d.id, { tid: d.id, nome: String(d.get('nome') || d.id), minhasMetas: desligado(d, 'MINHAS_METAS'), treinamento: desligado(d, 'TREINAMENTO') });
  return { empresas: [...mapa.values()].sort((x, y) => x.nome.localeCompare(y.nome)) };
});

/** Liga ou desliga o Minhas Metas ou o treinamento de UMA empresa, sem prazo, com motivo e auditoria (só o Admin Master). */
export const recursoDefinir = chamada('recursoDefinir', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']);
  const tid = String(req.data?.tid || '').trim();
  if (!tidOk(tid)) throw erro('invalid-argument', 'Escolha a empresa.');
  const v = validarPedidoRecurso(req.data);
  if ('erro' in v) throw erro('invalid-argument', v.erro);
  const campo = CAMPO_RECURSO[v.recurso], nome = NOME_RECURSO[v.recurso];
  const r = await db.runTransaction(async (tx) => {
    const t = await tx.get(T(tid));
    if (!t.exists) throw erro('not-found', 'Empresa não encontrada.');
    const antes = desligado(t, v.recurso);
    if (v.ligado && !antes) return { mudou: false };
    if (!v.ligado && antes) return { mudou: false };
    const aP = await prepararAuditoria(db, tx, 'plataforma'), aE = await prepararAuditoria(db, tx, `tenants/${tid}`);
    tx.update(T(tid), { [campo]: v.ligado ? null : { motivo: v.motivo, por: p.nome, porUid: p.uid, em: agora() } });
    const operacao = `${nome} ${v.ligado ? 'ligado' : 'desligado'} para a empresa`;
    aP.registrar({ operacao, uid: p.uid, nome: p.nome, papel: p.papel, alvo: tid, motivo: v.motivo, antes: { ligado: !antes }, depois: { ligado: v.ligado, empresa: String(t.get('nome') || tid) } });
    aE.registrar({ operacao: `${operacao} pelo Admin Master`, uid: p.uid, nome: p.nome, papel: 'ADMIN_MASTER', alvo: tid, motivo: v.motivo, antes: { ligado: !antes }, depois: { ligado: v.ligado } });
    aP.fechar(); aE.fechar();
    return { mudou: true };
  });
  return { ok: true, ...r, ligado: v.ligado };
});
