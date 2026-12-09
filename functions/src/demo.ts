/**
 * Empresa de teste do Admin Master.
 * A conta da plataforma continua SEM acesso às empresas clientes (LGPD). A única exceção é a empresa de teste
 * dela própria (tenants/DEMO-<uid>, marcada com demoDe = uid): serve para testar e demonstrar os portais
 * Administrador, Gerente, Vendedor e Caixa em qualquer ramo. O Master escolhe o perfil com que entra.
 */
import { db, auth, erro, exigirPlataforma, agora } from './contexto';
import { chamada } from './comum';
import { garantirIdEmpresa } from './idEmpresa';
import { prepararAuditoria } from './lib/auditoria';
import { ramoDe, RAMOS } from './lib/ramos';
import { codigo } from './lib/valida';

const EMPRESAS = db.collection('plataforma').doc('registro').collection('empresas');
const PAPEIS = ['ADMIN', 'GERENTE', 'VENDEDOR', 'CAIXA'] as const;
export const tidDemo = (uid: string) => `DEMO-${uid.replace(/[^A-Za-z0-9]/g, '').slice(0, 20)}`;

/** Cria (se preciso) a empresa de teste, ajusta o perfil e o ramo e coloca a empresa na identidade do Master. */
export const entrarEmpresaTeste = chamada('entrarEmpresaTeste', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const papel = String(req.data?.papel || 'ADMIN') as (typeof PAPEIS)[number];
  if (!PAPEIS.includes(papel)) throw erro('invalid-argument', 'Perfil inválido.');
  const ramo = req.data?.ramo ? ramoDe(req.data.ramo) : null;
  const tid = tidDemo(p.uid), T = db.collection('tenants').doc(tid);
  const email = (await auth.getUser(p.uid)).email || '';
  // já está na empresa de teste com este perfil (várias abas, Gestor e caixa chamam ao mesmo tempo): não mexe em nada
  const [t0, m0] = await Promise.all([T.get(), T.collection('membros').doc(p.uid).get()]);
  const jaPronto = t0.exists && t0.get('demoDe') === p.uid && m0.exists && m0.get('papel') === papel && m0.get('status') === 'ATIVO' && (m0.get('lojas') || []).length > 0 && (!ramo || ramoDe(t0.get('config')?.ramo) === ramo);
  if (!jaPronto) await db.runTransaction(async (tx) => {
    const [t, m, lj] = await Promise.all([tx.get(T), tx.get(T.collection('membros').doc(p.uid)), tx.get(T.collection('lojas'))]);
    const a = await prepararAuditoria(db, tx, `tenants/${tid}`);
    let lojas = lj.docs.filter((d) => d.get('situacao') === 'ATIVA').map((d) => d.id);
    if (!t.exists) {
      const r = ramo || 'CELULARES';
      tx.create(T, { nome: 'Empresa de teste', codigo: 'DEMO', situacao: 'ATIVA', demo: true, demoDe: p.uid, criadoEm: agora(), permissoes: {},
        config: { vendedorExigeAprovacaoAdmin: false, descontoMaxVendedorPct: 10, parcelasMax: 12, validadeOrcamentoDias: 7, reservaMinutos: 60, garantiaDias: 90, ramo: r, taxaServicoPct: r === 'RESTAURANTE' ? 10 : 0, taxaEntrega: 0, alertaValidadeDias: 60 } });
      const loja = T.collection('lojas').doc();
      tx.create(loja, { nome: 'Loja de teste', cnpj: null, endereco: { logradouro: 'Rua de Teste', numero: '1', bairro: 'Centro', cidade: 'Foz do Iguaçu', uf: 'PR', cep: '85851000' }, telefone: '', responsavel: p.nome, codigo: codigo('LOJ', 1, 3), situacao: 'ATIVA', criadoEm: agora(), criadoPor: p.uid, atualizadoEm: agora() });
      tx.set(T.collection('meta').doc('contadores'), { loja: 1 }, { merge: true });
      tx.create(EMPRESAS.doc(tid), { tenantId: tid, codigo: 'DEMO', razaoSocial: 'Empresa de teste (Admin Master)', nomeFantasia: 'Empresa de teste', cnpj: '', situacao: 'ATIVA', demo: true,
        plano: null, assinatura: { situacao: 'CORTESIA' }, limiteLojas: 5, limiteUsuarios: 20, qtdLojas: 1, qtdUsuarios: 1, adminUid: p.uid, responsavelNome: p.nome, responsavelEmail: email, criadoEm: agora() });
      lojas = [loja.id];
      a.registrar({ operacao: 'Empresa de teste criada', uid: p.uid, nome: p.nome, papel: 'PLATAFORMA', alvo: tid, depois: { ramo: RAMOS[r].nome } });
    } else {
      if (t.get('demoDe') !== p.uid) throw erro('permission-denied', 'Empresa de teste de outra conta.');
      if (ramo && ramoDe(t.get('config')?.ramo) !== ramo) {
        tx.update(T, { 'config.ramo': ramo, ...(ramo === 'RESTAURANTE' && !t.get('config')?.taxaServicoPct ? { 'config.taxaServicoPct': 10 } : {}) });
        a.registrar({ operacao: 'Ramo da empresa de teste alterado', uid: p.uid, nome: p.nome, papel: 'PLATAFORMA', alvo: tid, depois: { ramo: RAMOS[ramo].nome } });
      }
    }
    // o Master entra com o perfil escolhido, em todas as lojas da empresa de teste
    tx.set(T.collection('membros').doc(p.uid), { nome: `${p.nome || 'Admin Master'} (teste)`, email, papel, lojas, status: 'ATIVO', origem: 'ADMIN_MASTER_TESTE', ...(m.exists ? {} : { criadoEm: agora() }), atualizadoEm: agora() }, { merge: true });
    a.registrar({ operacao: 'Admin Master entrou na empresa de teste', uid: p.uid, nome: p.nome, papel: 'PLATAFORMA', alvo: tid, depois: { perfil: papel } });
    a.fechar();
  });
  await garantirIdEmpresa(tid).catch(() => null);
  const cl = (await auth.getUser(p.uid)).customClaims || {};
  if (cl.tid !== tid) await auth.setCustomUserClaims(p.uid, { ...cl, tid });
  return { tid, papel };
});

/** Tira a empresa de teste da identidade (volta a ser só conta da plataforma). */
export const sairEmpresaTeste = chamada('sairEmpresaTeste', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER', 'SUPORTE']);
  const { tid, ...resto } = (await auth.getUser(p.uid)).customClaims || {};
  if (tid) await auth.setCustomUserClaims(p.uid, resto);
  return { ok: true };
});
