/**
 * Primeiro acesso de quem contratou pelo site de vendas: o administrador (dono) informa o nome, o endereço,
 * quantas lojas e quantos funcionários. As lojas são criadas aqui, de uma vez. A senha nova ele cria no
 * próprio aparelho (Firebase) antes de chamar esta função; a equipe é cadastrada depois com cadastrarUsuario.
 */
import { db, erro, exigirEmpresa, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { codigo } from './lib/valida';
import { validarPrimeiroAcesso } from './lib/contratacao';
import { REFS } from './plataforma';

export const concluirPrimeiroAcesso = chamada('concluirPrimeiroAcesso', async (req) => {
  const c = await exigirEmpresa(req);
  if (c.papel !== 'ADMIN') throw erro('permission-denied', 'Só o administrador da empresa faz o primeiro acesso.');
  const ok = validarPrimeiroAcesso(req.data);
  if (!ok.ok) throw erro('invalid-argument', ok.msg);
  const v = ok.v, mRef = c.tenantRef.collection('membros').doc(c.uid), L = c.tenantRef.collection('lojas');
  const novas = v.lojas.map(() => L.doc());
  return db.runTransaction(async (tx) => {
    const cont = c.tenantRef.collection('meta').doc('contadores');
    const [m, ct, emp, ix] = await Promise.all([tx.get(mRef), tx.get(cont), tx.get(REFS.EMPRESAS.doc(c.tid)), v.cpf ? tx.get(c.tenantRef.collection('cpfs').doc(v.cpf)) : Promise.resolve(null)]);
    if (m.get('primeiroAcesso') !== true) {
      const ls = await L.orderBy('codigo').limit(50).get();
      return { ok: true, jaConcluido: true, lojas: ls.docs.map((d) => ({ id: d.id, nome: d.get('nome') })) };
    }
    if (ix?.exists && ix.get('uid') !== c.uid) throw erro('already-exists', 'Este CPF já está cadastrado nesta empresa.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    // se o Admin Master já definiu o limite de lojas do plano, cria só até o limite
    const lim = Number(emp.get('limiteLojas')) || 0, ja = Number(emp.get('qtdLojas')) || 0;
    if (lim && ja + v.lojas.length > lim) v.lojas = v.lojas.slice(0, Math.max(0, lim - ja));
    let n = Number(ct.get('loja')) || 0;
    const end = { logradouro: v.endereco.logradouro, numero: v.endereco.numero, bairro: v.endereco.bairro, cidade: v.endereco.cidade, uf: v.endereco.uf, cep: v.endereco.cep };
    const lojas = v.lojas.map((nome, i) => {
      n += 1;
      tx.create(novas[i], { nome, cnpj: null, endereco: end, telefone: v.telefone || '', responsavel: v.nome, atualizadoEm: agora(), codigo: codigo('LOJ', n, 3), situacao: 'ATIVA', criadoEm: agora(), criadoPor: c.uid, origem: 'PRIMEIRO_ACESSO' });
      return { id: novas[i].id, nome };
    });
    tx.set(cont, { loja: n }, { merge: true });
    tx.update(mRef, { nome: v.nome, cpf: v.cpf || null, ...(v.telefone ? { telefone: v.telefone } : {}), primeiroAcesso: false, trocarSenha: false, primeiroAcessoEm: agora() });
    if (v.cpf && !ix?.exists) tx.create(c.tenantRef.collection('cpfs').doc(v.cpf), { uid: c.uid });
    tx.update(c.tenantRef, { endereco: end, cadastroInicial: { qtdLojas: v.qtdLojas, qtdFuncionarios: v.qtdFuncionarios, em: agora() } });
    // registro da plataforma: só identificação (cidade/UF e nome do responsável), nada comercial
    if (emp.exists) tx.update(REFS.EMPRESAS.doc(c.tid), { qtdLojas: (Number(emp.get('qtdLojas')) || 0) + lojas.length, responsavelNome: v.nome, cidade: v.endereco.cidade, uf: v.endereco.uf });
    tx.set(db.collection('contas').doc(c.uid), { nome: v.nome, ...(v.cpf ? { cpf: v.cpf } : {}) }, { merge: true });
    a.registrar({ operacao: 'Primeiro acesso do administrador concluído', uid: c.uid, nome: v.nome, papel: c.papel, alvo: c.uid, depois: { lojas: lojas.map((l) => l.nome), qtdLojas: v.qtdLojas, qtdFuncionarios: v.qtdFuncionarios } });
    a.fechar();
    return { ok: true, jaConcluido: false, lojas, faltamLojas: Math.max(0, v.qtdLojas - lojas.length) };
  });
});
