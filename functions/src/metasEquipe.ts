/**
 * 13/12: MINHAS METAS NO PAINEL DO ADMINISTRADOR DA EMPRESA (pedido dela).
 * O administrador vê a equipe (dono, gerentes e vendedores ativos) com a situação de cada um no Minhas Metas
 * e manda o cadastro para o Admin Master aceitar. O Admin Master aprova (vai o link de criar senha por e-mail)
 * ou recusa com motivo, e o administrador da empresa é avisado no sino.
 * Padrão: a aprovação é do Admin Master. Só se o Admin Master tiver ligado a "aprovação automática" no portal dele
 * o pedido é liberado na hora.
 * O login continua em metasLogins/{matrícula} (o mesmo do envio automático da equipe), sem duplicar cadastro.
 */
import { db, erro, agora, exigirEmpresa } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto, emailValido, DOMINIO_CPF } from './lib/valida';
import { ehMatricula, garantirMatriculaMembro } from './matriculas';
import { aprovacaoAutomatica, liberar } from './metasLogins';
import { ligarMetasLocal } from './comissoes';
import { metasDesligadasEm } from './lib/recursos';

const LOG = db.collection('metasLogins');
const PAPEIS = ['ADMIN', 'GERENTE', 'VENDEDOR'];
const T = (tid: string) => db.collection('tenants').doc(tid);

/** Só o administrador (dono) da empresa cuida de quem entra no Minhas Metas. */
async function admin(req: any) {
  const c = await exigirEmpresa(req);
  if (c.papel !== 'ADMIN') throw erro('permission-denied', 'Só o administrador da empresa cadastra a equipe no Minhas Metas.');
  if (metasDesligadasEm(await T(c.tid).get())) throw erro('failed-precondition', 'O Minhas Metas está desligado para a sua empresa. Para usar, fale com o suporte DATACON.');
  return c;
}
const emailReal = (e: unknown) => { const x = String(e || '').toLowerCase().trim(); return emailValido(x) && !x.endsWith('@' + DOMINIO_CPF) ? x : ''; };

/** Equipe da empresa e a situação de cada um no Minhas Metas. */
export const mmEquipe = chamada('mmEquipe', async (req) => {
  const c = await admin(req);
  const [membros, lojas, logins, integ] = await Promise.all([
    T(c.tid).collection('membros').get(),
    T(c.tid).collection('lojas').get(),
    LOG.where('tid', '==', c.tid).get(),
    T(c.tid).collection('meta').doc('integracaoMetas').get(),
  ]);
  const nomeLoja = new Map(lojas.docs.map((d) => [d.id, String(d.get('nome') || d.id)]));
  const porUid = new Map(logins.docs.map((d) => [String(d.get('uid')), d]));
  const equipe = membros.docs
    .filter((m) => PAPEIS.includes(String(m.get('papel'))) && m.get('status') === 'ATIVO' && !m.get('removido') && m.get('origem') !== 'ADMIN_MASTER_TESTE')
    .map((m) => {
      const l = porUid.get(m.id);
      return {
        uid: m.id, nome: String(m.get('nome') || ''), papel: String(m.get('papel')), matricula: String(l?.id || m.get('matricula') || ''),
        email: emailReal(m.get('email')), lojas: ((m.get('lojas') as string[]) || []).map((id) => nomeLoja.get(id) || id),
        situacao: l ? String(l.get('situacao') || 'PENDENTE') : 'NAO_ENVIADO',
        pedidoEm: l?.get('pedidoEm') || null, pedidoPor: l?.get('pedidoPor') || null, aprovadoEm: l?.get('aprovadoEm') || null,
        motivoRecusa: l?.get('motivoRecusa') || null, senhaCriada: l ? l.get('senhaPadrao') !== true && l.get('situacao') === 'APROVADO' : false,
        ultimoAcesso: l?.get('ultimoAcesso') || null,
      };
    })
    .sort((a, b) => PAPEIS.indexOf(a.papel) - PAPEIS.indexOf(b.papel) || a.nome.localeCompare(b.nome));
  return { equipe, auto: await aprovacaoAutomatica(), envioLigado: integ.get('usarPlataforma') === true || integ.get('ativo') === true };
});

/** Manda o cadastro de quem foi escolhido para o Admin Master aceitar (ou libera na hora, se a aprovação automática estiver ligada). */
export const mmPedirAcesso = chamada('mmPedirAcesso', async (req) => {
  const c = await admin(req);
  const uids = [...new Set((Array.isArray(req.data?.uids) ? req.data.uids : []).map((x: unknown) => String(x || '')).filter((x: string) => /^[\w-]{1,128}$/.test(x)))].slice(0, 100) as string[];
  if (!uids.length) throw erro('invalid-argument', 'Escolha ao menos uma pessoa.');
  const auto = await aprovacaoAutomatica();
  let enviados = 0, liberados = 0; const falhas: string[] = [], nomes: string[] = [];
  for (const uid of uids) {
    const m = await T(c.tid).collection('membros').doc(uid).get();
    const nome = String(m.get('nome') || 'Pessoa');
    if (!m.exists || m.get('status') !== 'ATIVO' || m.get('removido')) { falhas.push(`${nome}: não está ativa na empresa`); continue; }
    if (!PAPEIS.includes(String(m.get('papel')))) { falhas.push(`${nome}: só dono, gerente e vendedor entram no Minhas Metas`); continue; }
    const email = emailReal(m.get('email'));
    if (!email) { falhas.push(`${nome}: sem e-mail no cadastro (o link de criar a senha vai por e-mail). Coloque o e-mail em Gerentes e vendedores`); continue; }
    const atual = (await LOG.where('tid', '==', c.tid).where('uid', '==', uid).limit(1).get()).docs[0];
    let mat = atual ? atual.id : String(m.get('matricula') || '');
    if (!ehMatricula(mat)) mat = await garantirMatriculaMembro(c.tid, uid).catch(() => '');
    if (!ehMatricula(mat)) { falhas.push(`${nome}: não foi possível criar a matrícula`); continue; }
    const ref = LOG.doc(mat), s = atual || await ref.get();
    if (s.exists && String(s.get('uid')) !== uid) { falhas.push(`${nome}: a matrícula ${mat} é de outra pessoa; fale com o suporte`); continue; }
    const sit = s.exists ? String(s.get('situacao') || 'PENDENTE') : '';
    if (sit === 'APROVADO') { falhas.push(`${nome}: já está liberado`); continue; }
    if (sit === 'BLOQUEADO') { falhas.push(`${nome}: bloqueado pelo Admin Master; fale com o suporte`); continue; }
    const dados = {
      matricula: mat, uid, tid: c.tid, empresaNome: texto(c.empresaNome, 80), nome: texto(nome, 80), email, cpf: String(m.get('cpf') || '').replace(/\D/g, ''),
      papel: String(m.get('papel')), origem: 'MEMBRO', situacao: 'PENDENTE', pedidoPor: texto(c.nome, 80), pedidoPorUid: c.uid, pedidoEm: agora(),
      motivoRecusa: null, atualizadoEm: agora(),
    };
    if (s.exists) await ref.set(dados, { merge: true }); else await ref.set({ ...dados, criadoEm: agora() });
    enviados++; nomes.push(nome);
    if (auto) { await liberar(mat, { uid: 'automatico', nome: 'Aprovação automática' }, true).then(() => { liberados++; }).catch(() => null); }
  }
  // 13/12: o primeiro envio já liga o Minhas Metas da empresa (sem a marcação da autorização)
  if (enviados) await ligarMetasLocal(c.tid).catch(() => null);
  if (enviados) await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    a.registrar({ operacao: auto ? 'Minhas Metas: equipe cadastrada (aprovação automática)' : 'Minhas Metas: equipe enviada ao Admin Master', uid: c.uid, nome: c.nome, papel: c.papel, alvo: nomes.join(', ').slice(0, 300), depois: { quantidade: enviados, liberados } });
    a.fechar();
  });
  return { enviados, liberados, auto, falhas };
});
