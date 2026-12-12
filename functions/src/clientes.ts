/**
 * CRM de clientes (item 35) com proteção LGPD: CPF, telefone, e-mail, nascimento e endereço ficam cifrados com a chave
 * da empresa; a busca por CPF usa um código de busca. Cada consulta aos dados completos fica registrada.
 */
import { db, erro, exigirEmpresa, exigirPermissao, CtxEmpresa, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { cifrar, decifrar, hashBusca } from './lib/cifra';
import { cpfMascarado } from './lib/vendas';
import { saldoValido } from './lib/fidelidade';
import { cpfValido, emailValido, soDigitos, texto, UFS } from './lib/valida';
import { termosBusca } from './lib/estoque';
import { chaveDaEmpresa } from './chaves';
import { pode } from './lib/perms';

const col = (c: CtxEmpresa, n: string) => c.tenantRef.collection(n);

function dadosPessoais(d: any) {
  const p = {
    cpf: soDigitos(d.cpf), telefone: soDigitos(d.telefone), email: String(d.email || '').trim().toLowerCase(), nascimento: texto(d.nascimento, 10),
    endereco: { logradouro: texto(d.logradouro, 150), numero: texto(d.numero, 20), complemento: texto(d.complemento, 80), bairro: texto(d.bairro, 80), cidade: texto(d.cidade, 80), uf: texto(d.uf, 2).toUpperCase(), cep: soDigitos(d.cep) },
    // contato e dados para contrato (como no DataSys); tudo cifrado junto com os demais dados pessoais
    celular: soDigitos(d.celular), telComercial: soDigitos(d.telComercial), contato: texto(d.contato, 80),
    rg: texto(d.rg, 20), rgExpedicao: texto(d.rgExpedicao, 10), rgUf: texto(d.rgUf, 2).toUpperCase(), rgOrgao: texto(d.rgOrgao, 20),
    sexo: ['MASCULINO', 'FEMININO', 'OUTRO', ''].includes(String(d.sexo || '')) ? String(d.sexo || '') : '',
    estadoCivil: ['SOLTEIRO', 'CASADO', 'DIVORCIADO', 'VIUVO', 'UNIAO_ESTAVEL', ''].includes(String(d.estadoCivil || '')) ? String(d.estadoCivil || '') : '',
  };
  if (!cpfValido(p.cpf)) throw erro('invalid-argument', 'CPF inválido.');
  if (p.telefone && p.telefone.length < 10) throw erro('invalid-argument', 'Telefone inválido (com DDD).');
  if (p.celular && p.celular.length < 10) throw erro('invalid-argument', 'Celular inválido (com DDD).');
  if (p.rgExpedicao && !/^\d{4}-\d{2}-\d{2}$/.test(p.rgExpedicao)) throw erro('invalid-argument', 'Data de expedição do RG inválida.');
  if (p.email && !emailValido(p.email)) throw erro('invalid-argument', 'E-mail inválido.');
  if (p.nascimento && !/^\d{4}-\d{2}-\d{2}$/.test(p.nascimento)) throw erro('invalid-argument', 'Data de nascimento inválida.');
  if (p.endereco.uf && !UFS.includes(p.endereco.uf)) throw erro('invalid-argument', 'UF inválida.');
  return p;
}

export const salvarCliente = chamada('salvarCliente', async (req) => {
  const c = await exigirEmpresa(req), d = req.data || {}, novo = !d.id;
  exigirPermissao(c, novo ? 'clientes.cadastrar' : 'clientes.alterar');
  const nome = texto(d.nome, 120);
  if (nome.split(' ').length < 2) throw erro('invalid-argument', 'Informe o nome completo do cliente.');
  const p = dadosPessoais(d), k = await chaveDaEmpresa(c.tid), h = hashBusca(k, p.cpf);
  const publico = {
    nome, busca: termosBusca(nome), cpfHash: h, cpfMasc: cpfMascarado(p.cpf), telefoneFinal: (p.telefone || p.celular).slice(-4), dados: cifrar(k, p),
    preferencias: texto(d.preferencias, 300), consentimento: { marketing: d.consentimentoMarketing === true, em: agora(), por: c.uid }, atualizadoEm: agora(),
  };
  const ref = novo ? col(c, 'clientes').doc() : col(c, 'clientes').doc(String(d.id));
  await db.runTransaction(async (tx) => {
    const [ant, ix] = await Promise.all([tx.get(ref), tx.get(col(c, 'indices').doc('cli_' + h))]);
    if (!novo && (!ant.exists || ant.get('anonimizado'))) throw erro('not-found', 'Cliente não encontrado.');
    if (ix.exists && ix.get('id') !== ref.id) throw erro('already-exists', 'Já existe cliente com este CPF.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    if (!novo && ant.get('cpfHash') !== h) tx.delete(col(c, 'indices').doc('cli_' + ant.get('cpfHash')));
    tx.set(col(c, 'indices').doc('cli_' + h), { tipo: 'CLIENTE', id: ref.id });
    tx.set(ref, novo ? { ...publico, criadoEm: agora(), criadoPor: c.uid, lojaOrigemId: d.lojaId || null, compras: 0, ultimaCompraEm: null, anonimizado: false } : publico, { merge: true });
    // a auditoria registra o fato, sem copiar os dados pessoais
    a.registrar({ operacao: novo ? 'Cliente cadastrado' : 'Cadastro de cliente alterado', uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, antes: ant.exists ? { nome: ant.get('nome') } : null, depois: { nome, cpf: publico.cpfMasc } });
    a.fechar();
  });
  return { id: ref.id, cpfMasc: publico.cpfMasc };
});

export const buscarClientePorCpf = chamada('buscarClientePorCpf', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'clientes.ver');
  const cpf = soDigitos(req.data?.cpf);
  if (!cpfValido(cpf)) throw erro('invalid-argument', 'CPF inválido.');
  const ix = await col(c, 'indices').doc('cli_' + hashBusca(await chaveDaEmpresa(c.tid), cpf)).get();
  if (!ix.exists) return { cliente: null };
  const cl = await col(c, 'clientes').doc(String(ix.get('id'))).get();
  return { cliente: cl.exists && !cl.get('anonimizado') ? { id: cl.id, nome: cl.get('nome'), cpfMasc: cl.get('cpfMasc'), compras: cl.get('compras') || 0, cashback: saldoValido(cl.data(), agora()) } : null };
});

/** Dados completos do cliente, com registro de quem consultou e para quê (LGPD: controle de acesso e finalidade). */
export const verCliente = chamada('verCliente', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'clientes.ver');
  const ref = col(c, 'clientes').doc(String(req.data?.id || '')), cl = await ref.get();
  if (!cl.exists || cl.get('anonimizado')) throw erro('not-found', 'Cliente não encontrado.');
  const finalidade = ['ATENDIMENTO', 'VENDA', 'GARANTIA', 'COBRANCA', 'CADASTRO'].includes(req.data?.finalidade) ? req.data.finalidade : 'ATENDIMENTO';
  const dados = decifrar(await chaveDaEmpresa(c.tid), cl.get('dados'));
  await col(c, 'acessosClientes').add({ clienteId: cl.id, uid: c.uid, nome: c.nome, papel: c.papel, finalidade, em: agora() });
  return { id: cl.id, nome: cl.get('nome'), ...dados, preferencias: cl.get('preferencias') || '', consentimento: cl.get('consentimento'), compras: cl.get('compras') || 0, ultimaCompraEm: cl.get('ultimaCompraEm'), criadoEm: cl.get('criadoEm'), cashback: saldoValido(cl.data(), agora()), cashbackVenceEm: saldoValido(cl.data(), agora()) > 0 ? cl.get('fidelidadeExpiraEm') : null };
});

/** Anonimização a pedido do titular ou por fim do prazo de guarda: os dados pessoais são apagados; as vendas permanecem. */
export const anonimizarCliente = chamada('anonimizarCliente', async (req) => {
  const c = await exigirEmpresa(req), motivo = texto(req.data?.motivo, 300);
  exigirPermissao(c, 'clientes.excluir');
  if (motivo.length < 5) throw erro('invalid-argument', 'Informe o motivo (ex.: pedido do titular, protocolo nº...).');
  const ref = col(c, 'clientes').doc(String(req.data?.id || ''));
  const vendas = await col(c, 'vendas').where('clienteId', '==', ref.id).limit(400).get();
  const k = await chaveDaEmpresa(c.tid);
  await db.runTransaction(async (tx) => {
    const cl = await tx.get(ref);
    if (!cl.exists || cl.get('anonimizado')) throw erro('not-found', 'Cliente não encontrado.');
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.delete(col(c, 'indices').doc('cli_' + cl.get('cpfHash')));
    tx.set(ref, { nome: 'Cliente anonimizado', busca: '', cpfHash: null, cpfMasc: '', telefoneFinal: '', dados: cifrar(k, {}), preferencias: '', anonimizado: true, anonimizadoEm: agora(), anonimizadoPor: c.uid, motivoAnonimizacao: motivo }, { merge: true });
    vendas.docs.forEach((v) => tx.update(v.ref, { clienteNome: 'Cliente anonimizado', clienteCpfMasc: '' }));
    a.registrar({ operacao: 'Cliente anonimizado (LGPD)', uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, motivo, depois: { vendasPreservadas: vendas.size } });
    a.fechar();
  });
  return { ok: true };
});

/** Histórico de compras do cliente, limitado ao que o usuário pode ver (vendedor: só as próprias vendas). */
export const historicoCliente = chamada('historicoCliente', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'clientes.ver');
  const cid = String(req.data?.id || '');
  const s = await col(c, 'vendas').where('clienteId', '==', cid).orderBy('criadoEm', 'desc').limit(200).get();
  // garantias (aparelhos comprados) e assistências: só para quem vê garantias, nas lojas no alcance
  const vg = pode(c.papel, 'garantias.ver', c.overrides);
  const visiveis = s.docs.filter((d) => (c.escopo === 'todas' || c.lojas.includes(d.get('lojaId'))) && (c.escopo !== 'proprio' || d.get('vendedorUid') === c.uid));
  const apIds = vg ? visiveis.filter((d) => ['PAGA', 'DEVOLVIDA_PARCIAL'].includes(d.get('status'))).flatMap((d) => (d.get('itens') || []).filter((i: any) => i.itemTipo === 'APARELHO').map((i: any) => i.itemId)).slice(0, 100) : [];
  const aps = apIds.length ? await db.getAll(...apIds.map((i) => col(c, 'aparelhos').doc(i))) : [];
  const garantias = aps.filter((a) => a.exists && a.get('status') === 'VENDIDO' && a.get('venda')?.clienteId === cid)
    .map((a) => ({ aparelhoId: a.id, codigo: a.get('codigo'), imei: a.get('imei'), descricao: `${a.get('marca')} ${a.get('modelo')}`, protocolo: a.get('venda')?.protocolo, garantiaAte: a.get('garantiaAte') || null, emGarantia: (a.get('garantiaAte') || 0) >= Date.now() }));
  const assistencias = vg ? (await col(c, 'assistencias').where('cliente.id', '==', cid).orderBy('criadoEm', 'desc').limit(50).get()).docs
    .filter((a) => c.escopo === 'todas' || c.lojas.includes(a.get('lojaId'))).map((a) => ({ id: a.id, codigo: a.get('codigo'), status: a.get('status'), aparelho: a.get('aparelho')?.descricao, defeito: a.get('defeito'), criadoEm: a.get('criadoEm') })) : [];
  return { garantias, assistencias, itens: s.docs.filter((d) => (c.escopo === 'todas' || c.lojas.includes(d.get('lojaId'))) && (c.escopo !== 'proprio' || d.get('vendedorUid') === c.uid))
    .map((d) => ({ id: d.id, protocolo: d.get('protocolo'), status: d.get('status'), tipo: d.get('tipo'), total: d.get('total'), criadoEm: d.get('criadoEm'), lojaNome: d.get('lojaNome'), vendedorNome: d.get('vendedorNome'), itens: (d.get('itens') || []).map((i: any) => ({ codigo: i.codigo, descricao: i.descricao, imei: i.imei || null, qtd: i.qtd })) })) };
});
