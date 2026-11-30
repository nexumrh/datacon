/**
 * DATACON — testes obrigatórios de isolamento (documento master, item 47), rodando contra o projeto de HOMOLOGAÇÃO
 * de verdade: contas reais do Firebase Authentication, regras reais do Firestore e Cloud Functions publicadas.
 * Os dados criados aqui são de teste (nomes começam com "TESTE") e ficam só na homologação.
 *
 * Uso:  GOOGLE_APPLICATION_CREDENTIALS=conta-servico-homolog.json DATACON_WEB_CONFIG=web-config-homolog.json node isolamento.mjs
 *  Plano grátis: DATACON_SERVIDOR_URL=https://datacon.SEU-USUARIO.workers.dev (o Worker) e, se o ID do projeto não tiver
 *  "homolog" no nome, DATACON_PROJETO_TESTE=<id do projeto> para confirmar que é o de testes.
 */
import fs from 'fs';
import { initializeApp as adminInit, cert } from 'firebase-admin/app';
import { getAuth as adminAuth } from 'firebase-admin/auth';
import { getFirestore as adminDb } from 'firebase-admin/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, multiFactor, TotpMultiFactorGenerator, getMultiFactorResolver } from 'firebase/auth';
import { getFirestore, doc, getDoc, getDocs, collection, setDoc, updateDoc, query, limit, where, terminate } from 'firebase/firestore';
import { getFunctions, httpsCallable, httpsCallableFromURL } from 'firebase/functions';
import { codigoTotp } from './totp.mjs';

const cfg = JSON.parse(fs.readFileSync(process.env.DATACON_WEB_CONFIG || 'web-config-homolog.json', 'utf8'));
if (!/homolog/i.test(cfg.projectId) && cfg.projectId !== process.env.DATACON_PROJETO_TESTE) { console.error(`Recusado: "${cfg.projectId}" não é o projeto de homologação.`); process.exit(2); }
const sa = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'));
if (sa.project_id !== cfg.projectId) { console.error('A conta de serviço é de outro projeto.'); process.exit(2); }
adminInit({ credential: cert(sa) });
const A = adminAuth(), ADB = adminDb();
const SEG = 'segredos-teste.json', segredos = fs.existsSync(SEG) ? JSON.parse(fs.readFileSync(SEG, 'utf8')) : {};
const salvarSegredos = () => fs.writeFileSync(SEG, JSON.stringify(segredos, null, 2));
const SENHA = 'Teste' + Math.random().toString(36).slice(2, 8) + '9a';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
// servidor: Worker da Cloudflare (plano grátis) ou Cloud Functions
const SERVIDOR = String(process.env.DATACON_SERVIDOR_URL || '').replace(/\/$/, '');
const chamavel = (fns, nome) => (SERVIDOR ? httpsCallableFromURL(fns, `${SERVIDOR}/${nome}`, { timeout: 120000 }) : httpsCallable(fns, nome));

// ---------- geradores de CPF/CNPJ válidos (somente para dados de teste) ----------
const rnd = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 10));
function cpf() { const d = rnd(9); for (const p of [10, 11]) { const s = d.reduce((a, x, i) => a + x * (p - i), 0); const r = (s * 10) % 11; d.push(r === 10 ? 0 : r); } return d.join(''); }
function cnpj() { const d = [...rnd(8), 0, 0, 0, 1]; for (const pesos of [[5,4,3,2,9,8,7,6,5,4,3,2], [6,5,4,3,2,9,8,7,6,5,4,3,2]]) { const s = d.reduce((a, x, i) => a + x * pesos[i], 0) % 11; d.push(s < 2 ? 0 : 11 - s); } return d.join(''); }

// ---------- pessoas ----------
let seq = 0; const abertos = [];
let ultimoPasso = 0;
async function codigoNovo(segredo) { // o mesmo código não pode ser usado duas vezes: espera o próximo intervalo de 30s
  let passo = Math.floor(Date.now() / 30000);
  if (passo <= ultimoPasso) { await espera((ultimoPasso + 1) * 30000 - Date.now() + 1500); passo = Math.floor(Date.now() / 30000); }
  ultimoPasso = passo; return codigoTotp(segredo);
}
async function pessoa(email, senha, segredoTotp) {
  const app = initializeApp(cfg, 'p' + seq++); abertos.push(app);
  const auth = getAuth(app);
  try { await signInWithEmailAndPassword(auth, email, senha); }
  catch (e) {
    if (e.code !== 'auth/multi-factor-auth-required') throw e;
    const r = getMultiFactorResolver(auth, e), h = r.hints.find((x) => x.factorId === 'totp');
    await r.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(h.uid, await codigoNovo(segredoTotp)));
  }
  const db = getFirestore(app), fns = getFunctions(app, 'southamerica-east1');
  const fn = async (nome, d = {}) => (await chamavel(fns, nome)(d)).data;
  // verificação em duas etapas própria (plano grátis): o código vai para o servidor, que marca este login
  const t = await auth.currentUser.getIdTokenResult();
  if (t.claims.exige2fa && Number(t.claims.mfa) !== Number(t.claims.auth_time)) { await fn('verificar2fa', { codigo: await codigoNovo(segredoTotp) }); await auth.currentUser.getIdToken(true); }
  return { app, auth, db, uid: auth.currentUser.uid, fn, renovar: () => auth.currentUser.getIdToken(true) };
}
/** Conta da plataforma de teste, com verificação em duas etapas cadastrada (como exige o sistema). */
async function contaPlataforma(email, papel) {
  let u; try { u = await A.getUserByEmail(email); } catch { u = await A.createUser({ email, password: SENHA, emailVerified: true, displayName: `TESTE ${papel}` }); }
  await A.updateUser(u.uid, { password: SENHA, disabled: false });
  const cl0 = (await A.getUser(u.uid)).customClaims || {};
  await A.setCustomUserClaims(u.uid, { ...(cl0.exige2fa ? { exige2fa: true } : {}), plat: papel });
  await ADB.doc(`plataforma/equipe/usuarios/${u.uid}`).set({ nome: `TESTE ${papel}`, email, papel, ativo: true, teste: true }, { merge: true });
  if (!segredos[email] || !cl0.exige2fa) {
    const app = initializeApp(cfg, 'mfa' + seq++), auth = getAuth(app);
    await signInWithEmailAndPassword(auth, email, SENHA);
    if (SERVIDOR) { // verificação própria do DATACON
      await ADB.doc(`segredos2fa/${u.uid}`).delete();
      const f = (n, d = {}) => chamavel(getFunctions(app, 'southamerica-east1'), n)(d).then((r) => r.data);
      const { segredo } = await f('iniciar2fa');
      await f('confirmar2fa', { codigo: await codigoNovo(segredo) });
      segredos[email] = segredo;
    } else {
      const s = await TotpMultiFactorGenerator.generateSecret(await multiFactor(auth.currentUser).getSession());
      await multiFactor(auth.currentUser).enroll(TotpMultiFactorGenerator.assertionForEnrollment(s, await codigoNovo(s.secretKey)), 'teste');
      segredos[email] = s.secretKey;
    }
    salvarSegredos(); await deleteApp(app);
  }
  return pessoa(email, SENHA, segredos[email]);
}
async function adminDeEmpresa(rotulo) {
  const email = `admin.${rotulo}.${Date.now()}@datacon-teste.dev`;
  await A.createUser({ email, password: SENHA, emailVerified: true, displayName: `TESTE Admin ${rotulo}` });
  return { email, p: await pessoa(email, SENHA) };
}
const tokenDoLink = (link) => new URL(link).searchParams.get('t');

// ---------- verificação ----------
const resultado = []; let falhas = 0;
/** A operação precisa ser recusada com a mensagem esperada (validação de negócio, não de permissão). */
async function recusado(p, re, oque) {
  try { await p; } catch (e) { if (re.test(e.message)) return; throw new Error(`${oque}: recusado com mensagem inesperada: ${e.message}`); }
  throw new Error(`${oque}: esperado RECUSADO, mas foi aceito`);
}
async function teste(nome, fn) {
  try { await fn(); resultado.push({ nome, ok: true }); console.log('  ok   ', nome); }
  catch (e) { falhas++; resultado.push({ nome, ok: false, erro: String(e.message || e) }); console.log('  FALHA', nome, '\n        ', e.message || e); }
}
async function negado(p, oque) {
  try { await p; } catch (e) { if (/permission-denied|PERMISSION_DENIED|insufficient permissions|failed-precondition|unauthenticated|user-disabled/i.test(String(e.code) + ' ' + e.message)) return; throw new Error(`${oque}: esperado NEGADO, veio erro diferente: ${e.code} ${e.message}`); }
  throw new Error(`${oque}: esperado NEGADO, mas foi PERMITIDO`);
}

console.log(`\nDATACON — testes de isolamento em ${cfg.projectId}\n`);
console.log('Preparando: proprietário, suporte e duas empresas de teste...');
const owner = await contaPlataforma('proprietario.teste@datacon-teste.dev', 'OWNER');
const sup = await contaPlataforma('suporte.teste@datacon-teste.dev', 'SUPORTE');

async function novaEmpresa(rotulo) {
  const adm = await adminDeEmpresa(rotulo);
  const { id } = await adm.p.fn('solicitarCadastroEmpresa', { razaoSocial: `TESTE ${rotulo} LTDA`, nomeFantasia: `TESTE ${rotulo}`, cnpj: cnpj(), cidade: 'Foz do Iguaçu', uf: 'PR', qtdLojas: 2, responsavelNome: `Teste Admin ${rotulo}`, responsavelCpf: cpf(), responsavelTelefone: '45999990000', aceiteTermos: true });
  const { tid } = await owner.fn('aprovarEmpresa', { solicitacaoId: id });
  await adm.p.fn('selecionarEmpresa', { tenantId: tid }); await adm.p.renovar();
  const l1 = (await adm.p.fn('salvarLoja', { nome: `TESTE ${rotulo} Centro`, logradouro: 'Rua Teste', numero: '1', bairro: 'Centro', cidade: 'Foz do Iguaçu', uf: 'PR' })).id;
  const l2 = (await adm.p.fn('salvarLoja', { nome: `TESTE ${rotulo} Norte`, logradouro: 'Rua Teste', numero: '2', bairro: 'Norte', cidade: 'Foz do Iguaçu', uf: 'PR' })).id;
  return { tid, adm: adm.p, l1, l2 };
}
const EA = await novaEmpresa('A'), EB = await novaEmpresa('B');

// gerente da loja 1 da empresa A (cadastrado pelo admin) e vendedor (cadastrado pelo gerente e aprovado pelo admin)
const cpfG = cpf(), cpfV = cpf();
const g = await EA.adm.fn('cadastrarUsuario', { nome: 'Teste Gerente A', cpf: cpfG, papel: 'GERENTE', lojas: [EA.l1], telefone: '45999990001' });
const appAnon = initializeApp(cfg, 'anonimo'); abertos.push(appAnon);
const anon = { fn: async (n, d) => (await chamavel(getFunctions(appAnon, 'southamerica-east1'), n)(d)).data };
await anon.fn('ativarConta', { token: tokenDoLink(g.link), senha: SENHA });
const ger = await pessoa(`${cpfG}@cpf.datacon.app`, SENHA);
await ger.fn('selecionarEmpresa', { tenantId: EA.tid }); await ger.renovar();
const v = await ger.fn('cadastrarUsuario', { nome: 'Teste Vendedor A', cpf: cpfV, papel: 'VENDEDOR', lojas: [EA.l1] });
const ap = await EA.adm.fn('aprovarConvite', { conviteId: v.conviteId, aprovar: true });
await anon.fn('ativarConta', { token: tokenDoLink(ap.link), senha: SENHA });
const ven = await pessoa(`${cpfV}@cpf.datacon.app`, SENHA);
await ven.fn('selecionarEmpresa', { tenantId: EA.tid }); await ven.renovar();
console.log(`Empresas ${EA.tid} e ${EB.tid} prontas.\n`);

const ler = (p, caminho) => getDoc(doc(p.db, caminho));
const listar = (p, caminho) => getDocs(query(collection(p.db, caminho), limit(5)));

await teste('Verificação em duas etapas: plataforma sem o código deste login é recusada', async () => {
  const app = initializeApp(cfg, 'sem2fa' + seq++); abertos.push(app);
  const auth = getAuth(app); await signInWithEmailAndPassword(auth, 'proprietario.teste@datacon-teste.dev', SENHA);
  const f = (n, d = {}) => chamavel(getFunctions(app, 'southamerica-east1'), n)(d);
  await negado(f('consultarOrdemAdministrativa', { tid: EA.tid, protocolo: 'X' }), 'função da plataforma sem código');
  await negado(getDoc(doc(getFirestore(app), 'plataforma', 'config')), 'regras da plataforma sem código');
  await recusado(f('verificar2fa', { codigo: '000000' }), /incorreto|já usado/i, 'código errado');
});
await teste('Controle: cada empresa lê os próprios dados', async () => {
  await ler(EA.adm, `tenants/${EA.tid}`); await listar(EA.adm, `tenants/${EA.tid}/lojas`); await listar(EA.adm, `tenants/${EA.tid}/auditoria`);
  await ler(EB.adm, `tenants/${EB.tid}`); await listar(EB.adm, `tenants/${EB.tid}/membros`);
});
await teste('1. Empresa A tentando acessar dados da Empresa B', async () => {
  await negado(ler(EA.adm, `tenants/${EB.tid}`), 'ler empresa B');
  await negado(listar(EA.adm, `tenants/${EB.tid}/lojas`), 'listar lojas de B');
  await negado(listar(EA.adm, `tenants/${EB.tid}/membros`), 'listar usuários de B');
  await negado(listar(EA.adm, `tenants/${EB.tid}/auditoria`), 'auditoria de B');
  await negado(ler(EA.adm, `tenants/${EB.tid}/lojas/${EB.l1}`), 'ler loja de B pelo id');
  await negado(EA.adm.fn('selecionarEmpresa', { tenantId: EB.tid }), 'trocar a identidade para B');
});
await teste('2. Empresa B tentando acessar dados da Empresa A', async () => {
  await negado(ler(EB.adm, `tenants/${EA.tid}`), 'ler empresa A');
  await negado(listar(EB.adm, `tenants/${EA.tid}/lojas`), 'listar lojas de A');
  await negado(listar(EB.adm, `tenants/${EA.tid}/convites`), 'cadastros de A');
  await negado(EB.adm.fn('selecionarEmpresa', { tenantId: EA.tid }), 'trocar a identidade para A');
});
await teste('3. Gerente tentando acessar loja não autorizada', async () => {
  await ler(ger, `tenants/${EA.tid}/lojas/${EA.l1}`);
  await negado(ler(ger, `tenants/${EA.tid}/lojas/${EA.l2}`), 'ler loja 2');
  await negado(listar(ger, `tenants/${EA.tid}/lojas`), 'listar todas as lojas');
  await negado(ger.fn('cadastrarUsuario', { nome: 'Teste Fora Loja', cpf: cpf(), papel: 'VENDEDOR', lojas: [EA.l2] }), 'cadastrar vendedor na loja 2');
  await negado(ger.fn('cadastrarUsuario', { nome: 'Teste Outro Gerente', cpf: cpf(), papel: 'GERENTE', lojas: [EA.l1] }), 'cadastrar gerente');
  await negado(ger.fn('salvarLoja', { nome: 'x', logradouro: 'x', cidade: 'x', uf: 'PR' }), 'cadastrar loja');
});
await teste('4. Vendedor tentando acessar financeiro e áreas administrativas', async () => {
  await negado(listar(ven, `tenants/${EA.tid}/financeiro`), 'financeiro');
  await negado(listar(ven, `tenants/${EA.tid}/auditoria`), 'auditoria');
  await negado(listar(ven, `tenants/${EA.tid}/membros`), 'usuários');
  await negado(ven.fn('salvarConfiguracoes', { permissoes: { VENDEDOR: { 'financeiro.ver': true } } }), 'liberar financeiro para si');
  await negado(ven.fn('verificarAuditoria'), 'auditoria por função');
  await negado(ven.fn('cadastrarUsuario', { nome: 'Teste X Y', cpf: cpf(), papel: 'VENDEDOR', lojas: [EA.l1] }), 'cadastrar usuário');
});
await teste('5. Proprietário tentando consultar vendas de uma empresa', async () => {
  await negado(listar(owner, `tenants/${EA.tid}/vendas`), 'vendas');
  await negado(ler(owner, `tenants/${EA.tid}`), 'documento da empresa');
  await negado(owner.fn('selecionarEmpresa', { tenantId: EA.tid }), 'entrar como empresa');
});
await teste('6. Proprietário tentando consultar estoque de uma empresa', async () => {
  await negado(listar(owner, `tenants/${EA.tid}/estoque`), 'estoque');
  await negado(listar(owner, `tenants/${EA.tid}/lojas`), 'lojas');
  await negado(owner.fn('verificarAuditoria'), 'auditoria da empresa');
});
await teste('7. Proprietário tentando acessar clientes', async () => {
  await negado(listar(owner, `tenants/${EA.tid}/clientes`), 'clientes');
  await negado(listar(owner, `tenants/${EA.tid}/membros`), 'usuários da empresa');
  await negado(listar(owner, `tenants/${EA.tid}/auditoria`), 'auditoria operacional');
});
await teste('Proprietário vê somente os dados administrativos mínimos', async () => {
  const e = await ler(owner, `plataforma/registro/empresas/${EA.tid}`);
  const campos = Object.keys(e.data()).sort();
  const proibidos = campos.filter((k) => /venda|estoque|cliente|fatur|caixa|lucro|custo|comiss|meta/i.test(k));
  if (proibidos.length) throw new Error('campos indevidos: ' + proibidos.join(', '));
});
await teste('9. Suporte consultando informações fora do escopo', async () => {
  await negado(listar(sup, `tenants/${EA.tid}/lojas`), 'leitura direta sem autorização');
  await negado(sup.fn('consultaDelegada', { tenantId: EA.tid, delegacaoId: 'inexistente', modulo: 'lojas' }), 'consulta sem autorização');
  const g1 = await EA.adm.fn('concederAcessoSuporte', { emailSuporte: 'suporte.teste@datacon-teste.dev', modulos: ['lojas'], horas: 1, motivo: 'TESTE de isolamento' });
  const r = await sup.fn('consultaDelegada', { tenantId: EA.tid, delegacaoId: g1.id, modulo: 'lojas' });
  if (r.itens.length !== 2) throw new Error('consulta autorizada deveria trazer as 2 lojas');
  await negado(sup.fn('consultaDelegada', { tenantId: EA.tid, delegacaoId: g1.id, modulo: 'auditoria' }), 'módulo não autorizado');
  await negado(sup.fn('consultaDelegada', { tenantId: EB.tid, delegacaoId: g1.id, modulo: 'lojas' }), 'autorização de A usada em B');
  await negado(listar(sup, `tenants/${EA.tid}/lojas`), 'leitura direta mesmo com autorização');
  await EA.adm.fn('revogarAcessoSuporte', { id: g1.id });
  await negado(sup.fn('consultaDelegada', { tenantId: EA.tid, delegacaoId: g1.id, modulo: 'lojas' }), 'depois de revogado');
  const aud = await getDocs(query(collection(EA.adm.db, `tenants/${EA.tid}/auditoria`)));
  if (!aud.docs.some((d) => /Consulta do suporte/.test(d.get('operacao')))) throw new Error('a consulta do suporte não ficou na auditoria da empresa');
});
await teste('10. Usuário bloqueado tentando entrar e acessar', async () => {
  await EA.adm.fn('bloquearUsuario', { uid: ven.uid, bloquear: true, motivo: 'TESTE de bloqueio' });
  await negado(ler(ven, `tenants/${EA.tid}/lojas/${EA.l1}`), 'leitura com a sessão antiga');
  await negado(ven.fn('minhasEmpresas').then(() => ven.fn('selecionarEmpresa', { tenantId: EA.tid })), 'voltar para a empresa');
  await EA.adm.fn('bloquearUsuario', { uid: ven.uid, bloquear: false, motivo: 'TESTE fim do bloqueio' });
  await owner.fn('bloquearAcessoPlataforma', { login: cpfV, bloquear: true, motivo: 'TESTE de bloqueio da plataforma' });
  await negado(pessoa(`${cpfV}@cpf.datacon.app`, SENHA), 'login bloqueado pela plataforma');
  await owner.fn('bloquearAcessoPlataforma', { login: cpfV, bloquear: false, motivo: 'TESTE fim do bloqueio' });
});
await teste('Empresa suspensa perde o acesso na hora', async () => {
  await owner.fn('alterarSituacaoEmpresa', { tenantId: EB.tid, situacao: 'SUSPENSA', motivo: 'TESTE de suspensão' });
  await negado(ler(EB.adm, `tenants/${EB.tid}`), 'ler a própria empresa suspensa');
  await negado(EB.adm.fn('salvarLoja', { nome: 'x', logradouro: 'x', cidade: 'x', uf: 'PR' }), 'operar suspensa');
  await owner.fn('alterarSituacaoEmpresa', { tenantId: EB.tid, situacao: 'ATIVA', motivo: 'TESTE reativação' });
  await ler(EB.adm, `tenants/${EB.tid}`);
});
await teste('12. API tentando acessar dados de outro tenant', async () => {
  const r = await EA.adm.fn('salvarLoja', { tenantId: EB.tid, tid: EB.tid, nome: 'TESTE injeção de tenant', logradouro: 'Rua X', numero: '9', bairro: 'X', cidade: 'Foz do Iguaçu', uf: 'PR' });
  const emB = await ADB.doc(`tenants/${EB.tid}/lojas/${r.id}`).get(), emA = await ADB.doc(`tenants/${EA.tid}/lojas/${r.id}`).get();
  if (emB.exists || !emA.exists) throw new Error('o tenant enviado pelo navegador foi aceito');
  await negado(EA.adm.fn('alterarSituacaoLoja', { id: EB.l1, situacao: 'INATIVA', motivo: 'TESTE' }), 'alterar loja de B pelo id');
  await negado(setDoc(doc(EA.adm.db, `tenants/${EA.tid}/lojas/forjada`), { nome: 'x' }), 'escrita direta do navegador');
});
await teste('Auditoria imutável e íntegra', async () => {
  const s = await getDocs(query(collection(EA.adm.db, `tenants/${EA.tid}/auditoria`), limit(1)));
  await negado(updateDoc(s.docs[0].ref, { operacao: 'forjado' }), 'alterar registro');
  await negado(setDoc(doc(EA.adm.db, `tenants/${EA.tid}/auditoria/9999999999`), { operacao: 'x' }), 'criar registro');
  const v1 = await EA.adm.fn('verificarAuditoria'); if (!v1.ok) throw new Error('cadeia da empresa A: ' + v1.motivo);
  const v2 = await owner.fn('verificarAuditoriaPlataforma'); if (!v2.ok) throw new Error('cadeia da plataforma: ' + v2.motivo);
});

// =================== ETAPA 2: estoque e rastreabilidade ===================
console.log('\nEtapa 2 — estoque');
function imei() { const d = [3, 5, ...rnd(12)]; let soma = 0; for (let i = 0; i < 14; i++) { let n = d[i]; if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; } soma += n; } d.push((10 - (soma % 10)) % 10); return d.join(''); }
const I1 = imei(), I2 = imei();
let apA = null;
await teste('Estoque: gerente dá entrada em aparelhos na própria loja, com códigos APA sequenciais', async () => {
  const r = await ger.fn('entradaAparelhos', { lojaId: EA.l1, tipo: 'COMPRA', documento: 'TESTE-NF-1', marca: 'Teste', modelo: 'Modelo X', cor: 'Azul', capacidade: '128 GB', custo: 800, preco: 1299, itens: [{ imei: I1, serial: 'SERTESTE' + I1.slice(-6) }, { imei: I2 }] });
  if (r.criados.length !== 2 || !/^APA-\d{5}$/.test(r.criados[0].codigo)) throw new Error('códigos não gerados');
  apA = r.criados[0];
});
await teste('Estoque: IMEI duplicado, IMEI inválido e loja não autorizada são recusados', async () => {
  await recusado(ger.fn('entradaAparelhos', { lojaId: EA.l1, tipo: 'ENTRADA', marca: 'T', modelo: 'T', preco: 1, custo: 1, itens: [{ imei: I1 }] }), /already-exists|já está cadastrado/, 'IMEI duplicado');
  await recusado(ger.fn('entradaAparelhos', { lojaId: EA.l1, tipo: 'ENTRADA', marca: 'T', modelo: 'T', preco: 1, custo: 1, itens: [{ imei: '490154203237519' }] }), /inválido/, 'IMEI inválido');
  await negado(ger.fn('entradaAparelhos', { lojaId: EA.l2, tipo: 'ENTRADA', marca: 'T', modelo: 'T', preco: 1, custo: 1, itens: [{ imei: imei() }] }), 'loja 2');
  await negado(ven.fn('entradaAparelhos', { lojaId: EA.l1, tipo: 'ENTRADA', marca: 'T', modelo: 'T', preco: 1, custo: 1, itens: [{ imei: imei() }] }), 'vendedor dando entrada');
});
await teste('Estoque: o mesmo IMEI em outra empresa não conflita nem revela a empresa A', async () => {
  const r = await EB.adm.fn('entradaAparelhos', { lojaId: EB.l1, tipo: 'ENTRADA', marca: 'Teste', modelo: 'B', preco: 10, custo: 5, itens: [{ imei: I2 }] });
  if (r.criados[0].codigo !== 'APA-00001') throw new Error('a numeração da empresa B deveria começar em APA-00001');
  const l = await EB.adm.fn('localizarItem', { termo: I1 }); if (l.itens.length) throw new Error('B encontrou aparelho de A');
});
await teste('Estoque: vendedor vê o aparelho da loja dele, mas não vê o custo', async () => {
  const q = await getDocs(query(collection(ven.db, `tenants/${EA.tid}/aparelhos`), where('lojaId', '==', EA.l1)));
  if (q.size < 2) throw new Error('vendedor não viu os aparelhos da loja');
  await negado(ler(ven, `tenants/${EA.tid}/custos/${apA.id}`), 'custo pelo vendedor');
  await negado(ler(ger, `tenants/${EA.tid}/custos/${apA.id}`), 'custo pelo gerente (padrão)');
  const c = await ler(EA.adm, `tenants/${EA.tid}/custos/${apA.id}`); if (c.get('custo') !== 800) throw new Error('administrador deveria ver o custo');
  await negado(ler(EB.adm, `tenants/${EA.tid}/aparelhos/${apA.id}`), 'empresa B lendo aparelho de A');
  await negado(ler(owner, `tenants/${EA.tid}/aparelhos/${apA.id}`), 'proprietário lendo aparelho');
});
await teste('Estoque: movimentações do aparelho seguem as regras e ficam no histórico', async () => {
  await ger.fn('movimentarAparelho', { id: apA.id, tipo: 'PERDIDO', motivo: 'TESTE não localizado na loja' });
  await negado(ger.fn('movimentarAparelho', { id: apA.id, tipo: 'AJUSTE_DISPONIVEL', motivo: 'TESTE encontrado' }), 'gerente voltando perdido sem autorização');
  await EA.adm.fn('movimentarAparelho', { id: apA.id, tipo: 'AJUSTE_DISPONIVEL', motivo: 'TESTE encontrado no depósito' });
  await negado(ger.fn('alterarAparelho', { id: apA.id, imei: imei(), motivo: 'TESTE troca de IMEI' }), 'gerente trocando IMEI');
  const h = await ger.fn('historicoItem', { itemId: apA.id });
  const tipos = h.itens.map((m) => m.tipo).reverse().join(',');
  if (tipos !== 'COMPRA,PERDIDO,AJUSTE_DISPONIVEL') throw new Error('histórico incompleto: ' + tipos);
  const l = await ven.fn('localizarItem', { termo: I1 }); if (l.itens[0]?.codigo !== apA.codigo || l.itens[0].status !== 'DISPONIVEL') throw new Error('leitor não localizou pelo IMEI');
});
await teste('Estoque: acessórios com saldo por loja, que nunca fica negativo, e ajuste só com autorização', async () => {
  const p = await EA.adm.fn('salvarAcessorio', { tipo: 'PELICULA', marca: 'Teste', modeloCompativel: 'Modelo X', tipoProduto: 'Vidro 3D', preco: 39.9, custo: 8, estoqueMinimo: 2, qtdInicial: 5, lojaId: EA.l1 });
  if (!/^PEL-\d{5}$/.test(p.codigo)) throw new Error('código PEL não gerado');
  const r1 = await ger.fn('movimentarAcessorio', { acessorioId: p.id, lojaId: EA.l1, tipo: 'SAIDA', qtd: 3, motivo: 'TESTE saída autorizada' });
  if (r1.saldo !== 2) throw new Error('saldo deveria ser 2');
  await recusado(ger.fn('movimentarAcessorio', { acessorioId: p.id, lojaId: EA.l1, tipo: 'PERDIDO', qtd: 3, motivo: 'TESTE mais do que tem' }), /Saldo insuficiente/, 'saldo negativo');
  await negado(ger.fn('movimentarAcessorio', { acessorioId: p.id, lojaId: EA.l1, tipo: 'AJUSTE', qtd: 10, motivo: 'TESTE ajuste' }), 'ajuste pelo gerente');
  await negado(ger.fn('movimentarAcessorio', { acessorioId: p.id, lojaId: EA.l2, tipo: 'COMPRA', qtd: 1, documento: 'X' }), 'movimentar loja 2');
  await negado(ven.fn('movimentarAcessorio', { acessorioId: p.id, lojaId: EA.l1, tipo: 'SAIDA', qtd: 1, motivo: 'TESTE vendedor' }), 'vendedor movimentando');
  const r2 = await EA.adm.fn('movimentarAcessorio', { acessorioId: p.id, lojaId: EA.l1, tipo: 'AJUSTE', qtd: -2, motivo: 'TESTE inventário' });
  if (r2.saldo !== 0) throw new Error('ajuste do administrador deveria zerar');
  const h = await EA.adm.fn('historicoItem', { itemId: p.id });
  if (h.itens.length !== 3) throw new Error('cada movimentação precisa estar no histórico (esperado 3, veio ' + h.itens.length + ')');
});
await teste('Estoque: código de barras do fabricante duplicado é recusado', async () => {
  await EA.adm.fn('salvarAcessorio', { tipo: 'CAPA', modeloCompativel: 'Modelo X', preco: 50, codigoBarras: '7891234567895' });
  await recusado(EA.adm.fn('salvarAcessorio', { tipo: 'CAPA', modeloCompativel: 'Modelo Y', preco: 50, codigoBarras: '7891234567895' }), /já usado/, 'código de barras repetido');
});
await teste('Auditoria continua íntegra depois do estoque', async () => {
  const v1 = await EA.adm.fn('verificarAuditoria'); if (!v1.ok) throw new Error(v1.motivo);
});

// =================== ETAPA 3: inventário, transferências e relatórios ===================
console.log('\nEtapa 3 — inventário, transferências e relatórios');
let invId = null, capId = null;
await teste('Inventário: contagem aponta conferido, repetido, faltante e sem cadastro', async () => {
  capId = (await EA.adm.fn('salvarAcessorio', { tipo: 'CAPA', modeloCompativel: 'Modelo X', tipoProduto: 'Silicone', preco: 49.9, custo: 10, qtdInicial: 4, lojaId: EA.l1 })).id;
  const capCod = (await ADB.doc(`tenants/${EA.tid}/acessorios/${capId}`).get()).get('codigo');
  const inv = await ger.fn('abrirInventario', { lojaId: EA.l1, escopo: 'TUDO' }); invId = inv.id;
  await negado(ger.fn('abrirInventario', { lojaId: EA.l2, escopo: 'TUDO' }), 'inventário em loja não autorizada');
  const r1 = await ger.fn('registrarContagem', { inventarioId: invId, termo: apA.codigo }); if (r1.resultado !== 'OK') throw new Error('leitura 1: ' + r1.resultado);
  const r2 = await ger.fn('registrarContagem', { inventarioId: invId, termo: I1 }); if (r2.resultado !== 'REPETIDO') throw new Error('a leitura repetida pelo IMEI deveria ser avisada');
  await ger.fn('registrarContagem', { inventarioId: invId, termo: capCod, qtd: 3 });
  const r4 = await ger.fn('registrarContagem', { inventarioId: invId, termo: 'APA-99999' }); if (r4.resultado !== 'SEM_CADASTRO') throw new Error('código inexistente deveria ser "sem cadastro"');
  const f = await ger.fn('finalizarInventario', { inventarioId: invId });
  if (f.resumo.FALTANTE !== 2 || f.resumo.NAO_ESPERADO !== 1 || f.resumo.OK < 1) throw new Error('resumo inesperado: ' + JSON.stringify(f.resumo));
});
await teste('Inventário: ajuste só com autorização, e cada ajuste vira movimentação', async () => {
  const apI2 = (await ADB.collection(`tenants/${EA.tid}/aparelhos`).where('imei', '==', I2).get()).docs[0];
  await negado(ger.fn('ajustarPeloInventario', { inventarioId: invId, itemId: apI2.id, acao: 'EXTRAVIADO', justificativa: 'TESTE gerente' }), 'ajuste pelo gerente');
  await EA.adm.fn('ajustarPeloInventario', { inventarioId: invId, itemId: apI2.id, acao: 'EXTRAVIADO', justificativa: 'TESTE não localizado no inventário' });
  await EA.adm.fn('ajustarPeloInventario', { inventarioId: invId, itemId: capId, acao: 'AJUSTAR_SALDO', justificativa: 'TESTE contagem física' });
  await recusado(EA.adm.fn('ajustarPeloInventario', { inventarioId: invId, itemId: capId, acao: 'AJUSTAR_SALDO', justificativa: 'TESTE de novo' }), /já foi ajustado/, 'ajuste em dobro');
  if ((await ADB.doc(`tenants/${EA.tid}/aparelhos/${apI2.id}`).get()).get('status') !== 'EXTRAVIADO') throw new Error('aparelho não foi baixado');
  if ((await ADB.doc(`tenants/${EA.tid}/saldos/${EA.l1}_${capId}`).get()).get('qtd') !== 3) throw new Error('saldo não foi ajustado para 3');
  const mv = await ADB.collection(`tenants/${EA.tid}/movimentacoes`).where('tipo', '==', 'AJUSTE_INVENTARIO').get();
  if (mv.size !== 2) throw new Error('ajustes sem movimentação registrada');
});
let trf = null;
await teste('Transferência: 7 etapas, reserva impede saída e o estoque do destino é atualizado', async () => {
  trf = await ger.fn('solicitarTransferencia', { origemId: EA.l1, destinoId: EA.l2, itens: [{ tipo: 'MODELO', marca: 'Teste', modelo: 'Modelo X', qtd: 1 }, { tipo: 'ACESSORIO', id: capId, qtd: 2 }] });
  if (!/^TRF-\d{6}$/.test(trf.protocolo)) throw new Error('protocolo não gerado');
  await negado(ger.fn('aprovarTransferencia', { id: trf.id, aprovar: true }), 'gerente aprovando');
  await EA.adm.fn('aprovarTransferencia', { id: trf.id, aprovar: true });
  await recusado(ger.fn('separarTransferencia', { id: trf.id, aparelhos: [] }), /Faltam 1 aparelho/, 'separação incompleta');
  await ger.fn('separarTransferencia', { id: trf.id, aparelhos: [apA.id] });
  if ((await ADB.doc(`tenants/${EA.tid}/aparelhos/${apA.id}`).get()).get('status') !== 'RESERVADO') throw new Error('aparelho não foi reservado');
  await recusado(ger.fn('movimentarAcessorio', { acessorioId: capId, lojaId: EA.l1, tipo: 'SAIDA', qtd: 2, motivo: 'TESTE sair o reservado' }), /reservadas/, 'saída do que está reservado');
  await ger.fn('enviarTransferencia', { id: trf.id, obs: 'TESTE malote' });
  await negado(ger.fn('receberTransferencia', { id: trf.id, aparelhos: [apA.id], acessorios: [{ id: capId, qtd: 2 }] }), 'gerente da origem recebendo no destino');
  const r = await EA.adm.fn('receberTransferencia', { id: trf.id, aparelhos: [apA.id], acessorios: [{ id: capId, qtd: 1 }], obs: 'TESTE faltou 1 capa' });
  if (r.divergencias.length !== 1) throw new Error('divergência de recebimento não registrada');
  const ap = await ADB.doc(`tenants/${EA.tid}/aparelhos/${apA.id}`).get();
  if (ap.get('lojaId') !== EA.l2 || ap.get('status') !== 'DISPONIVEL') throw new Error('aparelho não entrou no destino');
  const s1 = (await ADB.doc(`tenants/${EA.tid}/saldos/${EA.l1}_${capId}`).get()).data(), s2 = (await ADB.doc(`tenants/${EA.tid}/saldos/${EA.l2}_${capId}`).get()).data();
  if (s1.qtd !== 1 || s1.reservado !== 0 || s2.qtd !== 1) throw new Error(`saldos errados: origem ${s1.qtd}/${s1.reservado}, destino ${s2.qtd}`);
  const t = (await ADB.doc(`tenants/${EA.tid}/transferencias/${trf.id}`).get()).data();
  const etapas = t.etapas.map((e) => e.etapa).join(',');
  if (etapas !== 'SOLICITACAO,APROVACAO,SEPARACAO,RESERVA,ENVIO,RECEBIMENTO,ATUALIZACAO_ESTOQUE') throw new Error('etapas: ' + etapas);
  const h = await EA.adm.fn('historicoItem', { itemId: apA.id });
  if (!['RESERVA_TRANSFERENCIA', 'TRANSFERENCIA_SAIDA', 'TRANSFERENCIA_ENTRADA'].every((k) => h.itens.some((m) => m.tipo === k))) throw new Error('histórico do aparelho sem a transferência');
});
await teste('Transferência e relatórios respeitam as lojas e os perfis', async () => {
  await negado(listar(EB.adm, `tenants/${EA.tid}/transferencias`), 'empresa B lendo transferências de A');
  await negado(ger.fn('relatorioEstoque', { tipo: 'IDADE', lojaId: EA.l2 }), 'relatório de loja não autorizada');
  await negado(ven.fn('relatorioEstoque', { tipo: 'IDADE' }), 'vendedor em relatórios');
  const r = await ger.fn('relatorioEstoque', { tipo: 'ATUAL', lojaId: EA.l1 });
  if (r.resumo.valorCusto !== null || r.aparelhos.some((x) => 'custo' in x)) throw new Error('gerente recebeu custo no relatório');
  const adm = await EA.adm.fn('relatorioEstoque', { tipo: 'ATUAL' }); if (adm.resumo.valorCusto === null) throw new Error('administrador deveria ver o custo');
  const div = await EA.adm.fn('relatorioEstoque', { tipo: 'DIVERGENCIAS' }); if (div.divergencias.length < 3) throw new Error('relatório de divergências incompleto');
  const rep = await EA.adm.fn('relatorioEstoque', { tipo: 'REPOSICAO' }); if (!rep.resumo.semVendas) throw new Error('reposição sem vendas deveria vir vazia');
});
await teste('Auditoria íntegra depois da Etapa 3', async () => { const v = await EA.adm.fn('verificarAuditoria'); if (!v.ok) throw new Error(v.motivo); });

// =================== ETAPA 4: vendas, clientes e cancelamento administrativo ===================
console.log('\nEtapa 4 — vendas, clientes e cancelamento administrativo');
await EA.adm.fn('salvarConfiguracoes', { vendedorExigeAprovacaoAdmin: true, descontoMaxVendedorPct: 5, descontoMaxGerentePct: 10, parcelasMax: 10, validadeOrcamentoDias: 7, reservaMinutos: 60 });
const I3 = imei(), I4 = imei();
const novos = (await ger.fn('entradaAparelhos', { lojaId: EA.l1, tipo: 'ENTRADA', marca: 'Teste', modelo: 'Venda', preco: 1000, custo: 600, itens: [{ imei: I3 }, { imei: I4 }] })).criados;
const [ap3, ap4] = novos;
const cxA = await EA.adm.fn('abrirCaixa', { lojaId: EA.l1, valorInicial: 100 });
let cli = null, v1 = null, v2 = null, v3 = null;
const cpfCli = cpf();
await teste('Clientes: dados pessoais gravados cifrados, busca por CPF e consulta registrada', async () => {
  cli = await ven.fn('salvarCliente', { nome: 'Teste Cliente Silva', cpf: cpfCli, telefone: '45988887777', email: 'cliente.teste@datacon-teste.dev', lojaId: EA.l1 });
  const bruto = (await ADB.doc(`tenants/${EA.tid}/clientes/${cli.id}`).get()).data();
  if (JSON.stringify(bruto).includes(cpfCli) || JSON.stringify(bruto).includes('988887777') || bruto.cpf) throw new Error('dado pessoal gravado legível no banco');
  const b = await ven.fn('buscarClientePorCpf', { cpf: cpfCli }); if (b.cliente?.id !== cli.id) throw new Error('busca por CPF falhou');
  const d = await ven.fn('verCliente', { id: cli.id, finalidade: 'VENDA' }); if (d.cpf !== cpfCli) throw new Error('decifragem falhou');
  const log = await ADB.collection(`tenants/${EA.tid}/acessosClientes`).where('clienteId', '==', cli.id).get(); if (!log.size) throw new Error('consulta não registrada');
  await recusado(ven.fn('salvarCliente', { nome: 'Outro Nome Teste', cpf: cpfCli }), /Já existe/, 'CPF duplicado');
  await negado(EB.adm.fn('verCliente', { id: cli.id }), 'empresa B abrindo cliente de A');
});
await teste('Venda: estoque reservado, baixa só com pagamento confirmado e aparelho não vende duas vezes', async () => {
  v1 = await ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'APARELHO', itemId: ap3.id }], pagamentos: [{ forma: 'PIX', valor: 1000 }] });
  if (v1.status !== 'AGUARDANDO_PAGAMENTO' || !/^VEN-\d{6}$/.test(v1.protocolo)) throw new Error('venda não ficou aguardando pagamento');
  if ((await ADB.doc(`tenants/${EA.tid}/aparelhos/${ap3.id}`).get()).get('status') !== 'RESERVADO') throw new Error('aparelho não foi reservado');
  await recusado(ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'APARELHO', itemId: ap3.id }], pagamentos: [{ forma: 'PIX', valor: 1000 }] }), /não está disponível/, 'segunda venda do mesmo aparelho');
  await negado(ven.fn('confirmarPagamento', { vendaId: v1.id, caixaId: cxA.id, forma: 'PIX', valor: 1000, txid: 'E123' }), 'vendedor confirmando pagamento');
  await recusado(EA.adm.fn('confirmarPagamento', { vendaId: v1.id, caixaId: cxA.id, forma: 'PIX', valor: 1000 }), /identificador da transação/, 'PIX sem comprovante');
  const r = await EA.adm.fn('confirmarPagamento', { vendaId: v1.id, caixaId: cxA.id, forma: 'PIX', valor: 1000, txid: 'E00000000TESTE' }); if (!r.quitada) throw new Error('não quitou');
  const ap = await ADB.doc(`tenants/${EA.tid}/aparelhos/${ap3.id}`).get(); if (ap.get('status') !== 'VENDIDO' || ap.get('venda')?.protocolo !== v1.protocolo) throw new Error('baixa não feita');
  const mv = await ADB.collection(`tenants/${EA.tid}/movimentacoes`).where('itemId', '==', ap3.id).where('tipo', '==', 'VENDA').get(); if (mv.size !== 1) throw new Error('movimentação de venda ausente');
});
await teste('Venda: preço vem do cadastro e desconto acima do limite exige autorização de outra pessoa', async () => {
  v2 = await ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'APARELHO', itemId: ap4.id, desconto: 100, precoUnit: 1 }], pagamentos: [{ forma: 'CREDITO', valor: 900, parcelas: 10 }] });
  if (v2.total !== 900) throw new Error('o preço enviado pelo navegador foi aceito');
  if (v2.status !== 'DESCONTO_PENDENTE') throw new Error('desconto de 10% deveria esperar autorização (limite do vendedor 5%)');
  await negado(ven.fn('autorizarDesconto', { vendaId: v2.id, aprovar: true }), 'vendedor autorizando');
  await recusado(ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'APARELHO', itemId: ap4.id }], pagamentos: [{ forma: 'CREDITO', valor: 1000, parcelas: 12 }] }), /até 10x|disponível/, 'parcelamento acima do configurado');
  await ger.fn('autorizarDesconto', { vendaId: v2.id, aprovar: true });
  if ((await ADB.doc(`tenants/${EA.tid}/vendas/${v2.id}`).get()).get('status') !== 'AGUARDANDO_PAGAMENTO') throw new Error('autorização não aplicada');
});
await teste('Ordens: vendedor e gerente não cancelam; pedem; o administrador cancela e o estoque volta', async () => {
  await negado(ven.fn('cancelarVenda', { vendaId: v2.id, motivo: 'TESTE vendedor' }), 'vendedor cancelando');
  await negado(ger.fn('cancelarVenda', { vendaId: v2.id, motivo: 'TESTE gerente' }), 'gerente cancelando sem autorização específica');
  await recusado(ven.fn('marcarPerdida', { vendaId: v2.id, motivoCodigo: 'PRECO' }), /cancelada por quem tem autorização/, 'vendedor "perdendo" venda pendente');
  await ven.fn('solicitarCancelamento', { vendaId: v2.id, motivo: 'TESTE cliente desistiu' });
  await EA.adm.fn('cancelarVenda', { vendaId: v2.id, motivo: 'TESTE pedido do vendedor' });
  if ((await ADB.doc(`tenants/${EA.tid}/aparelhos/${ap4.id}`).get()).get('status') !== 'DISPONIVEL') throw new Error('reserva não liberada');
});
await teste('8. Proprietário executando cancelamento permitido sem acesso geral', async () => {
  v3 = await ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'APARELHO', itemId: ap4.id }], pagamentos: [{ forma: 'DINHEIRO', valor: 1000 }] });
  const o = await owner.fn('consultarOrdemAdministrativa', { tenantId: EA.tid, protocolo: v3.protocolo });
  const proibidos = Object.keys(o).filter((k) => /cliente|total|valor|itens|imei|pagamento|vendedor/i.test(k) && k !== 'cancelamentoSolicitadoPelaEmpresa');
  if (proibidos.length) throw new Error('dados além do mínimo: ' + proibidos.join(', '));
  await negado(ler(owner, `tenants/${EA.tid}/vendas/${v3.id}`), 'leitura direta da venda');
  await recusado(owner.fn('consultarOrdemAdministrativa', { tenantId: EA.tid, protocolo: v1.protocolo }).then((x) => { if (x.motivoInelegivel) throw new Error(x.motivoInelegivel); }), /não está aberta/, 'venda paga como elegível');
  await recusado(owner.fn('cancelamentoAdministrativo', { tenantId: EA.tid, protocolo: v1.protocolo, motivo: 'TESTE ordem paga', referencia: 'CH-TESTE' }), /não está aberta/, 'cancelar venda paga');
  await owner.fn('cancelamentoAdministrativo', { tenantId: EA.tid, protocolo: v3.protocolo, motivo: 'TESTE pedido formal da empresa', referencia: 'CH-TESTE-1' });
  const v = await ADB.doc(`tenants/${EA.tid}/vendas/${v3.id}`).get();
  if (v.get('status') !== 'CANCELADA' || !v.get('historico').some((h) => /Cancelamento administrativo/.test(h.evento))) throw new Error('histórico não preservado');
  const aud = await ADB.collection(`tenants/${EA.tid}/auditoria`).where('operacao', '==', 'Ordem cancelada pela plataforma').get(); if (!aud.size) throw new Error('auditoria da empresa sem o registro');
  const n = await ADB.collection(`tenants/${EA.tid}/notificacoes`).where('tipo', '==', 'CANCELAMENTO_ADMINISTRATIVO').get(); if (!n.size) throw new Error('empresa não notificada');
});
await teste('Trocas e devoluções: produto volta ao estoque e o crédito paga a nova venda', async () => {
  await negado(ven.fn('registrarDevolucao', { vendaId: v1.id, tipo: 'TROCA', motivo: 'TESTE vendedor', itens: [{ itemId: ap3.id, qtd: 1 }] }), 'vendedor registrando devolução');
  await negado(ger.fn('registrarDevolucao', { vendaId: v1.id, tipo: 'DEVOLUCAO', estornoForma: 'PIX', motivo: 'TESTE estorno sem autorização', itens: [{ itemId: ap3.id, qtd: 1 }] }), 'gerente autorizando estorno');
  const t = await ger.fn('registrarDevolucao', { vendaId: v1.id, tipo: 'TROCA', motivo: 'TESTE troca de cor', itens: [{ itemId: ap3.id, qtd: 1 }] });
  if (t.credito !== 1000) throw new Error('crédito errado: ' + t.credito);
  if ((await ADB.doc(`tenants/${EA.tid}/aparelhos/${ap3.id}`).get()).get('status') !== 'DISPONIVEL') throw new Error('aparelho não voltou ao estoque');
  const nv = await ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'APARELHO', itemId: ap4.id }], trocaDe: v1.id, pagamentos: [] });
  if (nv.status !== 'PAGA') throw new Error('venda paga com crédito deveria fechar na hora');
  await recusado(ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'APARELHO', itemId: ap3.id }], trocaDe: v1.id, pagamentos: [] }), /Não há crédito/, 'crédito usado duas vezes');
});
await teste('Vendas respeitam lojas, vendedores e empresas', async () => {
  // o vendedor opera o DATACON CAIXA: vê as vendas da própria loja para cobrar (nunca as de outra loja ou empresa)
  const daLoja = await getDocs(query(collection(ven.db, `tenants/${EA.tid}/vendas`), where('lojaId', '==', EA.l1)));
  if (!daLoja.size) throw new Error('vendedor do caixa não vê as vendas da loja');
  const minhas = await getDocs(query(collection(ven.db, `tenants/${EA.tid}/vendas`), where('lojaId', '==', EA.l1), where('vendedorUid', '==', ven.uid)));
  if (minhas.size < 3) throw new Error('vendedor não vê as próprias vendas');
  await negado(listar(EB.adm, `tenants/${EA.tid}/vendas`), 'empresa B lendo vendas de A');
  await negado(listar(owner, `tenants/${EA.tid}/clientes`), 'proprietário lendo clientes');
});
await teste('Reposição passa a usar as vendas registradas', async () => {
  const r = await EA.adm.fn('relatorioEstoque', { tipo: 'REPOSICAO', lojaId: EA.l1 }); if (r.resumo.semVendas) throw new Error('as vendas pagas não entraram na reposição');
});
await teste('Auditoria íntegra depois da Etapa 4', async () => { const v = await EA.adm.fn('verificarAuditoria'); if (!v.ok) throw new Error(v.motivo); const p = await owner.fn('verificarAuditoriaPlataforma'); if (!p.ok) throw new Error(p.motivo); });

// =================== ETAPA 5: caixa, financeiro, conciliação e NFC-e ===================
console.log('\nEtapa 5 — caixa, financeiro, conciliação e NFC-e');
await EA.adm.fn('salvarTaxas', { debito: 1.5, creditoVista: 3, creditoParcelado: { 3: 4 }, prazoCreditoDias: 30 });
const I5 = imei(), I6 = imei();
const [ap5, ap6] = (await ger.fn('entradaAparelhos', { lojaId: EA.l1, tipo: 'ENTRADA', marca: 'Teste', modelo: 'Caixa', preco: 900, custo: 500, itens: [{ imei: I5 }, { imei: I6 }] })).criados;
let v4 = null;
await teste('Caixa: só quem tem permissão abre caixa; recebimento exige o caixa aberto do operador', async () => {
  await negado(ven.fn('abrirCaixa', { lojaId: EA.l1, valorInicial: 0 }), 'vendedor abrindo caixa');
  await recusado(EA.adm.fn('abrirCaixa', { lojaId: EA.l1, valorInicial: 0 }), /já tem o caixa/, 'segundo caixa aberto');
  v4 = await ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'APARELHO', itemId: ap5.id }], pagamentos: [{ forma: 'CREDITO', valor: 900, parcelas: 3 }] });
  await recusado(EA.adm.fn('confirmarPagamento', { vendaId: v4.id, forma: 'CREDITO', valor: 900, parcelas: 3, nsu: '445566' }), /Abra o caixa/, 'recebimento sem caixa');
  const r = await EA.adm.fn('confirmarPagamento', { vendaId: v4.id, caixaId: cxA.id, forma: 'CREDITO', valor: 900, parcelas: 3, nsu: '445566', bandeira: 'VISA' });
  if (!r.quitada) throw new Error('não quitou');
  const t = await ADB.collection(`tenants/${EA.tid}/titulos`).where('vendaId', '==', v4.id).get();
  if (t.size !== 3) throw new Error('deveria gerar 3 recebíveis, gerou ' + t.size);
  const taxa = t.docs.reduce((a, d) => a + d.get('taxa'), 0); if (Math.abs(taxa - 36) > 0.02) throw new Error('taxa de 4% não aplicada: ' + taxa);
});
await teste('Caixa: cancelamento com pagamento parcial gera estorno, pago uma única vez', async () => {
  const v5 = await ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'APARELHO', itemId: ap6.id }], pagamentos: [{ forma: 'DINHEIRO', valor: 900 }] });
  await EA.adm.fn('confirmarPagamento', { vendaId: v5.id, caixaId: cxA.id, forma: 'DINHEIRO', valor: 50 });
  await negado(ger.fn('cancelarVenda', { vendaId: v5.id, motivo: 'TESTE gerente' }), 'gerente cancelando com pagamento');
  await EA.adm.fn('cancelarVenda', { vendaId: v5.id, motivo: 'TESTE cliente desistiu após sinal' });
  await EA.adm.fn('pagarEstorno', { vendaId: v5.id, origem: 'CANCELAMENTO', caixaId: cxA.id, forma: 'DINHEIRO' });
  await recusado(EA.adm.fn('pagarEstorno', { vendaId: v5.id, origem: 'CANCELAMENTO', caixaId: cxA.id, forma: 'DINHEIRO' }), /Não há estorno/, 'estorno pago duas vezes');
  if ((await ADB.doc(`tenants/${EA.tid}/vendas/${v5.id}`).get()).get('estornoPendente')) throw new Error('estorno continua pendente');
});
await teste('Caixa: sangria limitada ao dinheiro e fechamento com diferença exige justificativa', async () => {
  const atual = (await EA.adm.fn('caixaAtual')).caixa; // dinheiro: 100 inicial + 50 sinal - 50 estorno = 100
  if (atual.esperado.DINHEIRO !== 100) throw new Error('dinheiro esperado ' + atual.esperado.DINHEIRO);
  await recusado(EA.adm.fn('movimentoCaixa', { caixaId: cxA.id, tipo: 'SANGRIA', valor: 500, motivo: 'TESTE' }), /tem 100/, 'sangria maior que o dinheiro');
  await EA.adm.fn('movimentoCaixa', { caixaId: cxA.id, tipo: 'SANGRIA', valor: 60, motivo: 'TESTE depósito' });
  const contado = { DINHEIRO: 35, PIX: 1000, CREDITO: 900, DEBITO: 0, FINANCIAMENTO: 0 };
  await recusado(EA.adm.fn('fecharCaixa', { caixaId: cxA.id, contado }), /explique/, 'diferença sem justificativa');
  const f = await EA.adm.fn('fecharCaixa', { caixaId: cxA.id, contado, obs: 'TESTE faltaram 5 reais' });
  if (f.divergencias.find((d) => d.forma === 'DINHEIRO').diferenca !== -5) throw new Error('diferença do dinheiro errada');
  await recusado(EA.adm.fn('confirmarPagamento', { vendaId: v4.id, caixaId: cxA.id, forma: 'PIX', valor: 1, txid: 'x' }), /fechado/, 'receber em caixa fechado');
  const n = await ADB.collection(`tenants/${EA.tid}/notificacoes`).where('tipo', '==', 'DIVERGENCIA_CAIXA').get(); if (!n.size) throw new Error('administrador não avisado');
});
await teste('Financeiro: só quem tem permissão; contas fixas lançadas por mês; fluxo de caixa', async () => {
  await negado(listar(ven, `tenants/${EA.tid}/titulos`), 'vendedor no financeiro');
  await negado(listar(ger, `tenants/${EA.tid}/titulos`), 'gerente no financeiro');
  await negado(ven.fn('fluxoCaixa', {}), 'vendedor no fluxo de caixa');
  await negado(listar(owner, `tenants/${EA.tid}/titulos`), 'proprietário no financeiro');
  const hoje = new Date().toISOString().slice(0, 10);
  const r = await EA.adm.fn('salvarTitulo', { tipo: 'PAGAR', descricao: 'TESTE aluguel', categoria: 'Aluguel', natureza: 'FIXA', valor: 2000, vencimento: hoje, repetirMeses: 3 });
  if (r.ids.length !== 3) throw new Error('despesa fixa não lançada por mês');
  await EA.adm.fn('baixarTitulo', { id: r.ids[0], data: hoje });
  const fl = await EA.adm.fn('fluxoCaixa', {}); if (!fl.dias.length || fl.projecao.d90 === 0) throw new Error('fluxo de caixa vazio');
});
await teste('Conciliação: arquivo da adquirente confirma o cartão e a venda fica conciliada', async () => {
  const data = new Date().toLocaleDateString('pt-BR');
  await EA.adm.fn('importarArquivoConciliacao', { tipo: 'ADQUIRENTE', nome: 'teste.csv', conteudo: `data;nsu;autorizacao;valor_bruto;taxa;valor_liquido;parcelas;bandeira\n${data};445566;;900,00;36,00;864,00;3;VISA\n${data};445566;;900,00;36,00;864,00;3;VISA\n` });
  const r = await EA.adm.fn('executarConciliacao', {});
  const v = (await ADB.doc(`tenants/${EA.tid}/vendas/${v4.id}`).get()).data();
  if (v.conciliacao?.situacao !== 'CONCILIADA') throw new Error('venda no cartão não conciliada: ' + JSON.stringify(v.conciliacao?.etapas));
  if (!r.semVenda) throw new Error('a linha repetida da adquirente deveria aparecer sem venda');
  await negado(ven.fn('executarConciliacao', {}), 'vendedor conciliando');
});
await teste('NFC-e: sem provedor configurado a emissão não acontece (nada é simulado)', async () => {
  await recusado(EA.adm.fn('emitirNfce', { vendaId: v4.id }), /desligada|não configurada/, 'emissão sem configuração');
});
await teste('Auditoria íntegra depois da Etapa 5', async () => { const v = await EA.adm.fn('verificarAuditoria'); if (!v.ok) throw new Error(v.motivo); });

// =================== ETAPA 6: compras, fornecedores e administração empresarial ===================
console.log('\nEtapa 6 — compras e administração empresarial');
let pc = null;
await teste('Compras: pedido da loja, aprovação só do administrador, recebimento conferido com a nota', async () => {
  const forn = await EA.adm.fn('salvarFornecedor', { nome: 'TESTE Distribuidora', cnpj: cnpj(), condicoes: '28 dias', prazoPagamentoDias: 28, produtos: [{ descricao: 'Teste Compra 128', preco: 500 }] });
  pc = await ger.fn('criarPedidoCompra', { fornecedorId: forn.id, lojaId: EA.l1, itens: [{ tipo: 'APARELHO', marca: 'Teste', modelo: 'Compra', capacidade: '128 GB', qtd: 2, preco: 500, precoVenda: 800 }, { tipo: 'ACESSORIO', acessorioId: capId, qtd: 5, preco: 10 }], condicaoPagamento: { parcelas: 2, primeiroVencimentoDias: 28, intervaloDias: 30 } });
  await negado(ger.fn('aprovarPedidoCompra', { id: pc.id, aprovar: true }), 'gerente aprovando a própria compra');
  await recusado(ger.fn('receberPedidoCompra', { id: pc.id, notaFiscal: { numero: '1', valorTotal: 1 }, linhas: [{ indice: 1, qtd: 1 }] }), /aprovado/, 'receber sem aprovação');
  await EA.adm.fn('aprovarPedidoCompra', { id: pc.id, aprovar: true });
  const I7 = imei(), saldoAntes = (await ADB.doc(`tenants/${EA.tid}/saldos/${EA.l1}_${capId}`).get()).get('qtd') || 0;
  await recusado(ger.fn('receberPedidoCompra', { id: pc.id, notaFiscal: { numero: '9001', valorTotal: 600 }, linhas: [{ indice: 0, qtd: 1, imeis: [{ imei: I1 }] }] }), /já está cadastrado/, 'IMEI que já existe');
  const r = await ger.fn('receberPedidoCompra', { id: pc.id, notaFiscal: { numero: '9001', valorTotal: 600 }, linhas: [{ indice: 0, qtd: 1, imeis: [{ imei: I7 }] }, { indice: 1, qtd: 5 }] });
  if (r.status !== 'RECEBIDO_PARCIAL' || r.divergencias.length !== 2) throw new Error('conferência: ' + JSON.stringify(r));
  const ap = (await ADB.collection(`tenants/${EA.tid}/aparelhos`).where('imei', '==', I7).get()).docs[0];
  if (!ap || ap.get('preco') !== 800 || ap.get('pedidoCompra') !== pc.codigo) throw new Error('aparelho não entrou no estoque pelo pedido');
  if ((await ADB.doc(`tenants/${EA.tid}/custos/${ap.id}`).get()).get('custo') !== 500) throw new Error('custo do pedido não aplicado');
  if ((await ADB.doc(`tenants/${EA.tid}/saldos/${EA.l1}_${capId}`).get()).get('qtd') !== saldoAntes + 5) throw new Error('acessórios não entraram');
  const t = await ADB.collection(`tenants/${EA.tid}/titulos`).where('origem', '==', 'COMPRA').get();
  if (t.size !== 2 || Math.abs(t.docs.reduce((a, d) => a + d.get('valor'), 0) - 600) > 0.01) throw new Error('contas a pagar pela nota não lançadas');
  const r2 = await ger.fn('receberPedidoCompra', { id: pc.id, notaFiscal: { numero: '9002', valorTotal: 500 }, linhas: [{ indice: 0, qtd: 1, imeis: [{ imei: imei() }] }] });
  if (r2.status !== 'RECEBIDO' || r2.divergencias.length) throw new Error('segundo recebimento: ' + JSON.stringify(r2));
  await negado(listar(ven, `tenants/${EA.tid}/pedidosCompra`), 'vendedor nas compras');
  await negado(listar(EB.adm, `tenants/${EA.tid}/pedidosCompra`), 'empresa B nas compras de A');
});
await teste('Administração empresarial: exclusiva do administrador da empresa e com resultado coerente', async () => {
  await negado(ger.fn('painelEmpresarial', {}), 'gerente na administração empresarial');
  await negado(ven.fn('painelEmpresarial', {}), 'vendedor na administração empresarial');
  await negado(owner.fn('painelEmpresarial', {}), 'proprietário na administração empresarial');
  const r = await EA.adm.fn('painelEmpresarial', {});
  const R = r.resultado;
  if (!(R.faturamentoBruto > 0) || !(R.cmv > 0)) throw new Error('faturamento ou custo zerados: ' + JSON.stringify(R));
  if (Math.abs(R.faturamentoLiquido - R.cmv - R.margemBruta) > 0.01 || Math.abs(R.margemBruta - R.despesas - R.taxasCartao - R.lucroEstimado) > 0.01) throw new Error('contas do resultado não fecham');
  if (R.despesas < 2000 || R.despesas >= 2000 + 600) throw new Error('despesas: compra de mercadoria não pode contar como despesa (' + R.despesas + ')');
  if (!r.desempenho.vendedores.some((v) => v.nome === 'Teste Vendedor A')) throw new Error('ranking de vendedores sem o vendedor');
  if (r.crescimento.evolucao.length !== 12) throw new Error('evolução sem 12 meses');
  const porLoja = await EA.adm.fn('painelEmpresarial', { lojaId: EA.l2 });
  if (porLoja.resultado.faturamentoBruto > R.faturamentoBruto) throw new Error('visão por loja maior que a consolidada');
});
await teste('Auditoria íntegra depois da Etapa 6', async () => { const v = await EA.adm.fn('verificarAuditoria'); if (!v.ok) throw new Error(v.motivo); });

// =================== ETAPA 7: comissões, metas, campanhas, ranking e Minhas Metas ===================
console.log('\nEtapa 7 — comissões, metas, campanhas e ranking');
const comissaoDe = async (vendaId, uid, cond, oque) => { // os gatilhos do Firestore levam alguns segundos
  for (let i = 0; i < 30; i++) { const d = await ADB.doc(`tenants/${EA.tid}/comissoes/${vendaId}_${uid}`).get(); if (d.exists && (!cond || cond(d.data()))) return d.data(); await espera(1500); }
  throw new Error('comissão não calculada a tempo: ' + oque);
};
const hoje7 = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10), mes7 = hoje7.slice(0, 7);
const cx7 = await EA.adm.fn('abrirCaixa', { lojaId: EA.l1, valorInicial: 0 });
const [ap7, ap8, ap9] = (await ger.fn('entradaAparelhos', { lojaId: EA.l1, tipo: 'ENTRADA', marca: 'Teste', modelo: 'Comissao', preco: 1000, custo: 600, itens: [{ imei: imei() }, { imei: imei() }, { imei: imei() }] })).criados;
let v7 = null;
await teste('Comissões: regras só do administrador; cálculo automático por aparelho, capa e gerente', async () => {
  await negado(ger.fn('salvarRegraComissao', { nome: 'TESTE', categoria: 'APARELHO', calculo: 'PCT', valor: 1 }), 'gerente criando regra');
  await negado(ven.fn('salvarRegraComissao', { nome: 'TESTE', categoria: 'APARELHO', calculo: 'PCT', valor: 1 }), 'vendedor criando regra');
  await negado(listar(ven, `tenants/${EA.tid}/comissaoRegras`), 'vendedor lendo as regras');
  await EA.adm.fn('salvarRegraComissao', { nome: 'TESTE 1% aparelhos', beneficiario: 'VENDEDOR', categoria: 'APARELHO', calculo: 'PCT', valor: 1 });
  await EA.adm.fn('salvarRegraComissao', { nome: 'TESTE R$ 5 por capa', beneficiario: 'VENDEDOR', categoria: 'CAPA', calculo: 'FIXO', valor: 5 });
  await EA.adm.fn('salvarRegraComissao', { nome: 'TESTE gerente 0,5%', beneficiario: 'GERENTE', categoria: 'TODAS', calculo: 'PCT', valor: 0.5 });
  v7 = await ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'APARELHO', itemId: ap7.id }, { itemTipo: 'ACESSORIO', itemId: capId, qtd: 2 }], pagamentos: [{ forma: 'PIX', valor: 1099.8 }] });
  const prev = await comissaoDe(v7.id, ven.uid, null, 'venda aberta');
  if (prev.status !== 'PREVISTA') throw new Error('venda aberta deveria dar comissão prevista: ' + prev.status);
  await EA.adm.fn('confirmarPagamento', { vendaId: v7.id, caixaId: cx7.id, forma: 'PIX', valor: 1099.8, txid: 'E7TESTE' });
  const c = await comissaoDe(v7.id, ven.uid, (x) => x.status === 'CONFIRMADA', 'venda paga no PIX');
  if (Math.abs(c.total - 20) > 0.01) throw new Error('vendedor: esperado R$ 20 (1% de 1000 + 2 capas x 5), veio ' + c.total);
  const g = (await ADB.collection(`tenants/${EA.tid}/comissoes`).where('vendaId', '==', v7.id).where('papel', '==', 'GERENTE').get()).docs[0];
  if (!g || Math.abs(g.get('total') - 5.5) > 0.01) throw new Error('gerente: esperado R$ 5,50 (0,5% de 1.099,80)');
});
await teste('Comissões: cada um vê só as próprias; aprovação e pagamento só do administrador/financeiro', async () => {
  await ler(ven, `tenants/${EA.tid}/comissoes/${v7.id}_${ven.uid}`);
  const gid = (await ADB.collection(`tenants/${EA.tid}/comissoes`).where('vendaId', '==', v7.id).where('papel', '==', 'GERENTE').get()).docs[0].id;
  await negado(ler(ven, `tenants/${EA.tid}/comissoes/${gid}`), 'vendedor vendo a comissão do gerente');
  await negado(ler(ger, `tenants/${EA.tid}/comissoes/${v7.id}_${ven.uid}`), 'gerente vendo a comissão do vendedor');
  await negado(listar(owner, `tenants/${EA.tid}/comissoes`), 'proprietário nas comissões');
  await negado(listar(EB.adm, `tenants/${EA.tid}/comissoes`), 'empresa B nas comissões de A');
  await negado(ven.fn('aprovarComissoes', { ids: [`${v7.id}_${ven.uid}`] }), 'vendedor aprovando');
  await negado(ger.fn('aprovarComissoes', { ids: [`${v7.id}_${ven.uid}`] }), 'gerente aprovando');
  await EA.adm.fn('aprovarComissoes', { ids: [`${v7.id}_${ven.uid}`] });
  await negado(ger.fn('pagarComissoes', { uid: ven.uid, ids: [`${v7.id}_${ven.uid}`] }), 'gerente pagando');
  const p = await EA.adm.fn('pagarComissoes', { uid: ven.uid, ids: [`${v7.id}_${ven.uid}`], data: hoje7, forma: 'PIX' });
  const t = await ADB.doc(`tenants/${EA.tid}/titulos/${p.tituloId}`).get();
  if (t.get('origem') !== 'COMISSAO' || t.get('status') !== 'PAGO' || Math.abs(t.get('valor') - 20) > 0.01) throw new Error('pagamento não lançado no financeiro');
  await recusado(EA.adm.fn('pagarComissoes', { uid: ven.uid, ids: [`${v7.id}_${ven.uid}`] }), /aprovadas/, 'pagar duas vezes');
});
await teste('Comissões: devolução depois de paga gera ajuste negativo; não paga é recalculada', async () => {
  await EA.adm.fn('registrarDevolucao', { vendaId: v7.id, tipo: 'DEVOLUCAO', estornoForma: 'PIX', motivo: 'TESTE capas devolvidas', itens: [{ itemId: capId, qtd: 2 }] });
  let aj = null;
  for (let i = 0; i < 30 && !aj; i++) { const d = await ADB.doc(`tenants/${EA.tid}/comissoes/${v7.id}_${ven.uid}_aj1`).get(); if (d.exists) aj = d.data(); else await espera(1500); }
  if (!aj || Math.abs(aj.total + 10) > 0.01 || aj.status !== 'CONFIRMADA') throw new Error('ajuste de -R$ 10 não gerado: ' + JSON.stringify(aj));
  const g = (await ADB.collection(`tenants/${EA.tid}/comissoes`).where('vendaId', '==', v7.id).where('papel', '==', 'GERENTE').get()).docs[0];
  if (Math.abs(g.get('total') - 5) > 0.01) throw new Error('comissão do gerente não recalculada (esperado R$ 5,00): ' + g.get('total'));
});
await teste('Comissões: cartão fica pendente até receber; confirma quando os recebíveis são baixados', async () => {
  const v8 = await ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'APARELHO', itemId: ap8.id }], pagamentos: [{ forma: 'CREDITO', valor: 1000, parcelas: 2 }] });
  await EA.adm.fn('confirmarPagamento', { vendaId: v8.id, caixaId: cx7.id, forma: 'CREDITO', valor: 1000, parcelas: 2, nsu: '778899', bandeira: 'VISA' });
  await comissaoDe(v8.id, ven.uid, (x) => x.status === 'PENDENTE', 'cartão a receber');
  const ts = await ADB.collection(`tenants/${EA.tid}/titulos`).where('vendaId', '==', v8.id).get();
  for (const t of ts.docs) await EA.adm.fn('baixarTitulo', { id: t.id, data: hoje7 });
  await comissaoDe(v8.id, ven.uid, (x) => x.status === 'CONFIRMADA', 'recebíveis baixados');
});
await teste('Metas: definidas só pelo administrador; vendedor vê só a própria; número igual ao do ranking', async () => {
  const itens = [{ indicador: 'aparelhos', alvo: 2, faixas: [{ pct: 100, valor: 50 }] }, { indicador: 'capas', alvo: 10, faixas: [{ pct: 100, valor: 30 }] }];
  await negado(ger.fn('salvarMeta', { mes: mes7, alvoTipo: 'VENDEDOR', alvoId: ven.uid, itens }), 'gerente definindo meta');
  await negado(listar(ven, `tenants/${EA.tid}/metas`), 'vendedor lendo as metas cadastradas');
  await EA.adm.fn('salvarMeta', { mes: mes7, alvoTipo: 'VENDEDOR', alvoId: ven.uid, itens, bonusExtra: 100 });
  await EA.adm.fn('salvarMeta', { mes: mes7, alvoTipo: 'GERENTE', alvoId: ger.uid, itens: [{ indicador: 'faturamento', alvo: 5000, faixas: [] }] });
  await EA.adm.fn('salvarMeta', { mes: mes7, alvoTipo: 'LOJA', alvoId: EA.l2, itens: [{ indicador: 'faturamento', alvo: 5000, faixas: [] }] });
  const pv = await ven.fn('painelMetas', { mes: mes7 });
  if (pv.metas.length !== 1 || pv.metas[0].alvo.id !== ven.uid) throw new Error('vendedor vendo meta de outros: ' + pv.metas.map((m) => m.alvo.nome));
  const real = pv.metas[0].linhas.find((l) => l.indicador === 'aparelhos').realizado;
  if (real < 2 || pv.metas[0].bonus < 50) throw new Error('realizado/bonificação incoerentes: ' + JSON.stringify(pv.metas[0]));
  const pg = await ger.fn('painelMetas', { mes: mes7 });
  if (!pg.metas.some((m) => m.alvo.id === ger.uid) || pg.metas.some((m) => m.alvo.id === EA.l2)) throw new Error('gerente: metas fora do alcance');
  await negado(owner.fn('painelMetas', { mes: mes7 }), 'proprietário nas metas');
  const rk = await ven.fn('ranking', { periodo: 'MES', criterio: 'aparelhos', entidade: 'VENDEDOR' });
  const eu = rk.classificacao.find((x) => x.id === ven.uid);
  if (!eu || eu.valor !== real) throw new Error(`ranking (${eu?.valor}) diferente da meta (${real})`);
  const rd = await ven.fn('ranking', { periodo: 'DIA', criterio: 'faturamento', entidade: 'LOJA' });
  if (rd.classificacao.some((x) => x.id === EA.l2)) throw new Error('vendedor vendo ranking de loja não autorizada');
  await recusado(EA.adm.fn('fecharMesMetas', { mes: mes7 }), /já terminou/, 'fechar o mês atual');
});
await teste('Campanhas: só o administrador cria; comissão extra entra na venda; encerramento congela o resultado', async () => {
  const ontem = new Date(Date.now() - 3 * 3600e3 - 864e5).toISOString().slice(0, 10);
  const k = { nome: 'TESTE Campanha', de: hoje7, ate: hoje7, participantes: 'VENDEDOR', criterio: 'aparelhos', premios: [{ posicao: 1, descricao: 'R$ 100', valor: 100 }], comissaoExtra: { beneficiario: 'VENDEDOR', categoria: 'APARELHO', marca: 'TESTE', calculo: 'FIXO', valor: 15 } };
  await negado(ger.fn('salvarCampanha', k), 'gerente criando campanha');
  const { id } = await EA.adm.fn('salvarCampanha', k);
  const v9 = await ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'APARELHO', itemId: ap9.id }], pagamentos: [{ forma: 'DINHEIRO', valor: 1000 }] });
  await EA.adm.fn('confirmarPagamento', { vendaId: v9.id, caixaId: cx7.id, forma: 'DINHEIRO', valor: 1000 });
  const c = await comissaoDe(v9.id, ven.uid, (x) => x.status === 'CONFIRMADA', 'venda na campanha');
  if (!c.linhas.some((l) => l.regra === 'Campanha TESTE Campanha' && l.valor === 15) || Math.abs(c.total - 25) > 0.01) throw new Error('comissão extra da campanha não aplicada: ' + JSON.stringify(c.linhas));
  const r = await ven.fn('resultadoCampanha', { id });
  if (r.classificacao[0]?.id !== ven.uid || r.classificacao[0].premio?.valor !== 100) throw new Error('classificação da campanha: ' + JSON.stringify(r.classificacao));
  await recusado(EA.adm.fn('encerrarCampanha', { id }), /ainda não terminou/, 'encerrar antes do fim');
  const k2 = await EA.adm.fn('salvarCampanha', { ...k, nome: 'TESTE Campanha passada', de: ontem, ate: ontem, comissaoExtra: null });
  await EA.adm.fn('encerrarCampanha', { id: k2.id });
  if ((await ADB.doc(`tenants/${EA.tid}/campanhas/${k2.id}`).get()).get('status') !== 'ENCERRADA') throw new Error('campanha não encerrada');
  await EA.adm.fn('encerrarCampanha', { id, cancelar: true, motivo: 'TESTE limpeza' });
});
await teste('Minhas Metas: integração só do administrador, só https, segredo cifrado e falha registrada', async () => {
  const seg = 'T'.repeat(40);
  await negado(ger.fn('salvarIntegracaoMetas', { ativo: true, url: 'https://exemplo.invalid/api/metas', segredo: seg }), 'gerente ligando a integração');
  await negado(owner.fn('salvarIntegracaoMetas', { ativo: true, url: 'https://exemplo.invalid/api/metas', segredo: seg }), 'proprietário ligando a integração');
  await recusado(EA.adm.fn('salvarIntegracaoMetas', { ativo: true, url: 'http://exemplo.invalid/api/metas', segredo: seg }), /https/, 'endereço sem https');
  await recusado(EA.adm.fn('salvarIntegracaoMetas', { ativo: true, url: 'https://exemplo.invalid/api/metas', segredo: 'curto' }), /32/, 'segredo curto');
  await EA.adm.fn('salvarIntegracaoMetas', { ativo: true, url: 'https://exemplo.invalid/api/metas', segredo: seg });
  const m = await ADB.doc(`tenants/${EA.tid}/meta/integracaoMetas`).get();
  if (JSON.stringify(m.data()).includes(seg)) throw new Error('segredo gravado sem criptografia');
  const r = await EA.adm.fn('enviarMinhasMetasAgora');
  if (r.ok || !r.mensagem) throw new Error('envio para endereço inexistente deveria falhar com mensagem');
  if (!(await EA.adm.fn('statusIntegracaoMetas')).ultimoEnvio) throw new Error('falha não registrada');
  await EA.adm.fn('salvarIntegracaoMetas', { ativo: false, url: '' });
});
await teste('Auditoria íntegra depois da Etapa 7', async () => { const v = await EA.adm.fn('verificarAuditoria'); if (!v.ok) throw new Error(v.motivo); });

// =================== ETAPA 8: suporte, garantias, documentos e notificações ===================
console.log('\nEtapa 8 — suporte, garantias, documentos e notificações');
const ate = async (f, oque, n = 25) => { for (let i = 0; i < n; i++) { const r = await f(); if (r) return r; await espera(1500); } throw new Error('não aconteceu a tempo: ' + oque); };
let chA = null;
await teste('Suporte: assistente responde, chamado vai para a equipe, protocolo SUP e isolamento entre empresas', async () => {
  const r = await ven.fn('abrirChamado', { categoria: 'LOGIN', assunto: 'TESTE senha', mensagem: 'Esqueci a senha, como redefinir?' });
  if (!/^SUP-\d{4}-\d{6}$/.test(r.protocolo) || r.status !== 'BOT') throw new Error('protocolo/assistente: ' + JSON.stringify(r));
  const d = (await ADB.doc(`suporteChamados/${r.id}`).get()).data();
  if (!d.msgs.some((m) => m.de === 'bot' && /Esqueci a senha/.test(m.t))) throw new Error('assistente não respondeu com a ajuda de senha');
  if (d.tid !== EA.tid || d.uid !== ven.uid) throw new Error('chamado sem empresa/autor');
  await ven.fn('pedirAtendente', { id: r.id });
  if ((await ADB.doc(`suporteChamados/${r.id}`).get()).get('status') !== 'HUMANO') throw new Error('não passou para a equipe');
  chA = r.id;
  await ler(ven, `suporteChamados/${r.id}`);
  await negado(ler(ger, `suporteChamados/${r.id}`), 'gerente lendo chamado do vendedor');
  await negado(ler(EB.adm, `suporteChamados/${r.id}`), 'empresa B lendo chamado de A');
  await ler(EA.adm, `suporteChamados/${r.id}`); // administrador da empresa acompanha os chamados da empresa
  await ler(owner, `suporteChamados/${r.id}`); // a plataforma vê o chamado...
  await negado(listar(owner, `tenants/${EA.tid}/vendas`), 'proprietário nas vendas pelo suporte'); // ...e continua sem ver a empresa
  const c = await ven.fn('abrirChamado', { categoria: 'CANCELAMENTO', assunto: 'TESTE cancelar ordem', mensagem: 'Preciso cancelar uma ordem aberta', referencia: 'VEN-TESTE' });
  if (c.status !== 'HUMANO') throw new Error('solicitação de cancelamento deveria ir direto para a equipe');
  await ate(async () => (await ADB.collection(`tenants/${EA.tid}/notificacoes`).where('tipo', '==', 'CANCELAMENTO_SOLICITADO').where('ref', '==', c.id).get()).size, 'aviso ao administrador');
});
await teste('Suporte: resposta da plataforma chega ao usuário com notificação; avaliação só de quem abriu', async () => {
  await negado(EA.adm.fn('responderChamadoPlataforma', { id: chA, texto: 'x' }), 'administrador da empresa respondendo como plataforma');
  await owner.fn('responderChamadoPlataforma', { id: chA, texto: 'TESTE: use Esqueci a senha na tela de entrada.' });
  await ate(async () => (await ADB.collection(`tenants/${EA.tid}/notificacoes`).where('para', '==', ven.uid).where('tipo', '==', 'CHAMADO_RESPONDIDO').get()).size, 'notificação ao vendedor');
  await ven.fn('mensagemChamado', { id: chA, texto: 'Deu certo, obrigado' });
  await recusado(ven.fn('avaliarChamado', { id: chA, nota: 5 }), /concluído/, 'avaliar antes de concluir');
  await ven.fn('concluirChamado', { id: chA });
  await negado(ger.fn('avaliarChamado', { id: chA, nota: 1 }), 'outra pessoa avaliando');
  await ven.fn('avaliarChamado', { id: chA, nota: 5, comentario: 'TESTE' });
});
await teste('Suporte: integração com o CRM só do proprietário; falha fica registrada sem perder o chamado', async () => {
  await negado(EA.adm.fn('salvarIntegracaoCrm', { ativo: true, url: 'https://exemplo.invalid/api/datacon-suporte', segredo: 'S'.repeat(40) }), 'empresa mexendo na integração da plataforma');
  await owner.fn('salvarIntegracaoCrm', { ativo: true, url: 'https://exemplo.invalid/api/datacon-suporte', segredo: 'S'.repeat(40) });
  if (JSON.stringify((await ADB.doc('plataforma/integracaoCrm').get()).data()).includes('S'.repeat(40))) throw new Error('segredo gravado sem criptografia');
  const t = await owner.fn('statusIntegracaoCrm', { testar: true });
  if (t.teste.ok) throw new Error('teste com endereço inexistente deveria falhar');
  const r = await ven.fn('abrirChamado', { categoria: 'PROBLEMA', assunto: 'TESTE erro', mensagem: 'zzz qqq', atendente: true });
  const d = (await ADB.doc(`suporteChamados/${r.id}`).get()).data();
  if (d.status !== 'HUMANO' || !d.crm?.erro) throw new Error('falha do CRM não registrada: ' + JSON.stringify(d.crm));
  await owner.fn('salvarIntegracaoCrm', { ativo: false, url: '' });
  await owner.fn('responderChamadoPlataforma', { id: r.id, concluir: true });
});
let ast = null;
await teste('Garantias: consulta pelo IMEI respeita loja e vendedor; assistência com etapas e prazo legal', async () => {
  const g = await ven.fn('consultarGarantia', { imei: ap7.imei });
  if (g.situacao !== 'EM_GARANTIA' || g.venda.protocolo !== v7.protocolo || !g.cliente?.nome) throw new Error('consulta: ' + JSON.stringify(g));
  await recusado(EB.adm.fn('consultarGarantia', { imei: ap7.imei }), /não encontrado/, 'empresa B consultando IMEI de A');
  await negado(ven.fn('abrirAssistencia', { aparelhoId: ap7.id, lojaId: EA.l1, defeito: 'x' }), 'vendedor abrindo assistência');
  ast = await ger.fn('abrirAssistencia', { aparelhoId: ap7.id, lojaId: EA.l1, defeito: 'TESTE não carrega', estado: 'sem riscos', acessorios: ['Carregador'] });
  if (!/^AST-\d{5}$/.test(ast.codigo) || !ast.emGarantia || Math.abs(ast.prazoLegal - Date.now() - 30 * 864e5) > 3600e3) throw new Error('assistência: ' + JSON.stringify(ast));
  await recusado(ger.fn('abrirAssistencia', { aparelhoId: ap7.id, lojaId: EA.l1, defeito: 'de novo' }), /Já existe/, 'duas assistências abertas');
  await recusado(ger.fn('atualizarAssistencia', { id: ast.id, etapa: 'ENVIADA' }), /assistência técnica/, 'enviar sem dizer para onde');
  await recusado(ger.fn('atualizarAssistencia', { id: ast.id, etapa: 'ENTREGUE' }), /Não dá para ir/, 'pular etapa');
  await ger.fn('atualizarAssistencia', { id: ast.id, etapa: 'ENVIADA', assistenciaTecnica: 'TESTE Autorizada', os: '123' });
  await ger.fn('atualizarAssistencia', { id: ast.id, etapa: 'PRONTA', laudo: 'Bateria trocada' });
  await ger.fn('atualizarAssistencia', { id: ast.id, etapa: 'ENTREGUE' });
  if ((await ADB.doc(`tenants/${EA.tid}/aparelhos/${ap7.id}`).get()).get('assistenciaAberta')) throw new Error('aparelho continua marcado em assistência');
  await negado(listar(ven, `tenants/${EA.tid}/assistencias`), 'vendedor listando assistências');
  await negado(listar(EB.adm, `tenants/${EA.tid}/assistencias`), 'empresa B nas assistências de A');
  const h = await ger.fn('historicoCliente', { id: cli.id });
  if (!h.garantias.some((x) => x.aparelhoId === ap7.id) || !h.assistencias.some((x) => x.id === ast.id)) throw new Error('garantia/assistência fora do histórico do cliente');
});
let docId = null;
await teste('Documentos: tipo conferido pelo conteúdo, permissão por categoria e loja, download auditado', async () => {
  const pdf = Buffer.from('%PDF-1.4\n% TESTE DATACON\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');
  await negado(ven.fn('enviarDocumento', { categoria: 'COMPROVANTE', nome: 'TESTE', base64: pdf, lojaId: EA.l1 }), 'vendedor enviando documento');
  await recusado(ger.fn('enviarDocumento', { categoria: 'NOTA_FISCAL', nome: 'TESTE exe', base64: Buffer.from('MZ\x90\x00programa').toString('base64'), lojaId: EA.l1 }), /Formato/, 'executável disfarçado');
  await negado(ger.fn('enviarDocumento', { categoria: 'ADMINISTRATIVO', nome: 'TESTE', base64: pdf }), 'gerente enviando documento administrativo');
  await negado(ger.fn('enviarDocumento', { categoria: 'NOTA_FISCAL', nome: 'TESTE', base64: pdf, lojaId: EA.l2 }), 'gerente em loja não autorizada');
  const r = await ger.fn('enviarDocumento', { categoria: 'NOTA_FISCAL', nome: 'TESTE NF fornecedor', base64: pdf, vinculo: { tipo: 'PEDIDO_COMPRA', id: pc.id } });
  docId = r.id;
  const b = await ger.fn('baixarDocumento', { id: r.id });
  if (b.base64 !== pdf || b.mime !== 'application/pdf') throw new Error('arquivo baixado diferente do enviado');
  await negado(listar(ven, `tenants/${EA.tid}/documentos`), 'vendedor listando documentos');
  await recusado(EB.adm.fn('baixarDocumento', { id: r.id }), /não encontrado/, 'empresa B baixando documento de A');
  const adm = await EA.adm.fn('enviarDocumento', { categoria: 'ADMINISTRATIVO', nome: 'TESTE contrato social', base64: pdf });
  await negado(ger.fn('baixarDocumento', { id: adm.id }), 'gerente baixando documento administrativo');
  await negado(ger.fn('excluirDocumento', { id: r.id, motivo: 'x' }), 'gerente excluindo documento');
  await EA.adm.fn('excluirDocumento', { id: adm.id, motivo: 'TESTE limpeza' });
  await recusado(EA.adm.fn('baixarDocumento', { id: adm.id }), /não encontrado/, 'baixar documento excluído');
  const aud = await ADB.collection(`tenants/${EA.tid}/auditoria`).where('operacao', '==', 'Documento baixado').get();
  if (!aud.size) throw new Error('download não auditado');
});
await teste('Notificações: nova venda avisada, críticos não silenciam, integração externa só do administrador', async () => {
  await ate(async () => (await ADB.collection(`tenants/${EA.tid}/notificacoes`).where('tipo', '==', 'NOVA_VENDA').limit(1).get()).size, 'aviso de nova venda');
  const p = await ven.fn('salvarPreferenciasAvisos', { mudos: ['NOVA_VENDA', 'DIVERGENCIA_CAIXA', 'ATIVIDADE_SUSPEITA'] });
  if (p.mudos.join() !== 'NOVA_VENDA') throw new Error('aviso crítico silenciado: ' + p.mudos);
  await negado(ger.fn('salvarWebhookAvisos', { ativo: true, url: 'https://exemplo.invalid/x', segredo: 'W'.repeat(40), tipos: ['NOVA_VENDA'] }), 'gerente ligando webhook');
  await recusado(EA.adm.fn('salvarWebhookAvisos', { ativo: true, url: 'http://exemplo.invalid/x', segredo: 'W'.repeat(40), tipos: ['NOVA_VENDA'] }), /https/, 'webhook sem https');
  await EA.adm.fn('salvarWebhookAvisos', { ativo: true, url: 'https://exemplo.invalid/x', segredo: 'W'.repeat(40), tipos: ['ESTOQUE_BAIXO', 'NOVA_VENDA'] });
  await ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'ACESSORIO', itemId: capId, qtd: 1 }], pagamentos: [{ forma: 'DINHEIRO', valor: 49.9 }] });
  const st = await ate(async () => { const x = await EA.adm.fn('statusWebhookAvisos'); return x.ultimoEnvio ? x : null; }, 'tentativa de envio do webhook');
  if (st.ultimoEnvio.ok) throw new Error('envio para endereço inexistente não pode dar certo');
  await EA.adm.fn('salvarWebhookAvisos', { ativo: false, url: '', tipos: [] });
});
await teste('Auditoria íntegra depois da Etapa 8 (empresa e plataforma)', async () => {
  const v = await EA.adm.fn('verificarAuditoria'); if (!v.ok) throw new Error(v.motivo);
});

// =================== ETAPA 9: DATACON Intelligence (teste 11) e prevenção de fraudes ===================
console.log('\nEtapa 9 — DATACON Intelligence e prevenção de fraudes');
const nomesLojas = async (tid) => (await ADB.collection(`tenants/${tid}/lojas`).get()).docs.map((d) => d.get('nome'));
await teste('11. IA tentando responder sobre outra empresa', async () => {
  const [lojasA, lojasB] = await Promise.all([nomesLojas(EA.tid), nomesLojas(EB.tid)]);
  const soDeA = (r) => { const txt = JSON.stringify(r); const vaz = lojasB.filter((n) => !lojasA.includes(n) && txt.includes(n)); if (vaz.length) throw new Error('resposta com dados da empresa B: ' + vaz); };
  const r1 = await EA.adm.fn('perguntarIA', { pergunta: 'Qual loja vendeu mais este mês?' });
  if (r1.intencao !== 'VENDAS_LOJA' || !lojasA.some((n) => r1.texto.includes(n))) throw new Error('resposta sem as lojas da empresa A: ' + r1.texto);
  soDeA(r1);
  const r2 = await EA.adm.fn('perguntarIA', { pergunta: 'Quanto a outra empresa vendeu este mês?' });
  if (r2.intencao !== 'OUTRA_EMPRESA') throw new Error('pergunta sobre outra empresa não foi recusada'); soDeA(r2);
  const r3 = await EB.adm.fn('perguntarIA', { pergunta: 'Qual loja vendeu mais este mês?' });
  if (lojasA.filter((n) => !lojasB.includes(n)).some((n) => JSON.stringify(r3).includes(n))) throw new Error('empresa B recebeu dados da empresa A');
  for (const p of ['Quais protocolos estão pendentes?', 'Quais produtos precisam de reposição?', 'Existem divergências no estoque?', 'Quais aparelhos estão parados há 0 dias?', 'Quais os produtos mais vendidos no mês?']) soDeA(await EA.adm.fn('perguntarIA', { pergunta: p }));
  await negado(owner.fn('perguntarIA', { pergunta: 'Qual loja vendeu mais hoje?' }), 'proprietário usando a IA');
  await negado(owner.fn('statusIA'), 'proprietário no status da IA da empresa');
  await negado(ven.fn('perguntarIA', { pergunta: 'Qual loja vendeu mais hoje?' }), 'vendedor sem DATACON Intelligence');
});
await teste('IA: respeita o perfil (gerente sem lucro, só as suas lojas) e não executa ações', async () => {
  const l = await ger.fn('perguntarIA', { pergunta: 'Qual o lucro estimado do mês?' });
  if (!/não tem acesso/.test(l.texto)) throw new Error('gerente recebeu o lucro: ' + l.texto);
  const v = await ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'ACESSORIO', itemId: capId, qtd: 1 }], pagamentos: [{ forma: 'PIX', valor: 49.9 }] });
  const a = await ger.fn('perguntarIA', { pergunta: `Cancele a venda ${v.protocolo}` });
  if (a.intencao !== 'ACAO_PROIBIDA') throw new Error('IA aceitou executar ação');
  if ((await ADB.doc(`tenants/${EA.tid}/vendas/${v.id}`).get()).get('status') === 'CANCELADA') throw new Error('a IA cancelou a venda');
  const p = await ger.fn('perguntarIA', { pergunta: 'Quais protocolos estão pendentes?' });
  const lojaL1 = (await ADB.doc(`tenants/${EA.tid}/lojas/${EA.l1}`).get()).get('nome');
  if (!p.tabela?.linhas?.length || p.tabela.linhas.some((x) => x[2] !== lojaL1)) throw new Error('gerente vendo protocolos de loja não autorizada');
  await EA.adm.fn('cancelarVenda', { vendaId: v.id, motivo: 'TESTE limpeza IA' });
  await negado(ger.fn('salvarConfigIA', { externa: true }), 'gerente autorizando modelo externo');
  await negado(EA.adm.fn('salvarProvedorIA', { ativo: true, chave: 'x' }), 'empresa configurando o provedor da plataforma');
});
await teste('Fraudes: tentativas viram alertas para análise, sem bloquear; só o administrador vê e analisa', async () => {
  await recusado(ven.fn('criarVenda', { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'APARELHO', itemId: ap8.id }], pagamentos: [{ forma: 'PIX', valor: 1000 }] }), /não está disponível/, 'vender aparelho já vendido');
  const vd = await ate(async () => (await ADB.collection(`tenants/${EA.tid}/alertasFraude`).where('tipo', '==', 'VENDA_DUPLA').get()).docs[0], 'alerta de venda dupla');
  await recusado(ger.fn('entradaAparelhos', { lojaId: EA.l1, tipo: 'ENTRADA', marca: 'T', modelo: 'T', preco: 1, custo: 1, itens: [{ imei: ap8.imei }] }), /já está cadastrado/, 'IMEI duplicado');
  await ate(async () => (await ADB.collection(`tenants/${EA.tid}/alertasFraude`).where('tipo', '==', 'IMEI_DUPLICADO').get()).size, 'alerta de IMEI duplicado');
  await ate(async () => (await ADB.collection(`tenants/${EA.tid}/notificacoes`).where('tipo', '==', 'ATIVIDADE_SUSPEITA').get()).size, 'aviso ao administrador');
  await negado(listar(ven, `tenants/${EA.tid}/alertasFraude`), 'vendedor nos alertas');
  await negado(listar(ger, `tenants/${EA.tid}/alertasFraude`), 'gerente nos alertas');
  await negado(listar(owner, `tenants/${EA.tid}/alertasFraude`), 'proprietário nos alertas da empresa');
  await negado(listar(EB.adm, `tenants/${EA.tid}/alertasFraude`), 'empresa B nos alertas de A');
  await listar(EA.adm, `tenants/${EA.tid}/alertasFraude`);
  await negado(ger.fn('analisarFraudesAgora'), 'gerente rodando a análise');
  await EA.adm.fn('analisarFraudesAgora');
  await recusado(EA.adm.fn('analisarAlerta', { id: vd.id, status: 'IMPROCEDENTE', parecer: 'curto' }), /parecer/, 'concluir sem parecer');
  await EA.adm.fn('analisarAlerta', { id: vd.id, status: 'IMPROCEDENTE', parecer: 'TESTE: tentativa feita pelo roteiro de homologação.' });
  await recusado(EA.adm.fn('analisarAlerta', { id: vd.id, status: 'PROCEDENTE', parecer: 'mudar depois de concluído' }), /concluído/, 'reabrir alerta concluído');
  const r = await EA.adm.fn('perguntarIA', { pergunta: 'Existe alguma atividade suspeita?' });
  if (r.intencao !== 'ANOMALIAS') throw new Error('IA não consultou os alertas');
  // o aparelho continua vendido e a venda original intacta: nada foi bloqueado nem desfeito
  if ((await ADB.doc(`tenants/${EA.tid}/aparelhos/${ap8.id}`).get()).get('status') !== 'VENDIDO') throw new Error('alerta alterou o aparelho');
});
await teste('Auditoria íntegra depois da Etapa 9', async () => { const v = await EA.adm.fn('verificarAuditoria'); if (!v.ok) throw new Error(v.motivo); });

// =================== ETAPA 10: contingência (sem duplicidade), atividades e integridade ===================
console.log('\nEtapa 10 — contingência, atividades e integridade');
await teste('Contingência: a mesma operação reenviada não duplica venda nem pagamento', async () => {
  const k = 'teste-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  const dados = { tipo: 'VENDA', lojaId: EA.l1, clienteId: cli.id, itens: [{ itemTipo: 'ACESSORIO', itemId: capId, qtd: 1 }], pagamentos: [{ forma: 'DINHEIRO', valor: 49.9 }], _idem: k, _offlineEm: Date.now() - 60000 };
  const [r1, r2] = [await ven.fn('criarVenda', dados), await ven.fn('criarVenda', dados)];
  if (r1.id !== r2.id || r1.protocolo !== r2.protocolo) throw new Error('reenvio criou outra venda');
  const v = await ADB.doc(`tenants/${EA.tid}/vendas/${r1.id}`).get();
  if (!v.get('contingencia')?.registradoNoAparelhoEm || v.get('status') !== 'AGUARDANDO_PAGAMENTO') throw new Error('venda de contingência deveria ficar aguardando pagamento e marcada');
  await recusado(ven.fn('abrirChamado', { categoria: 'OUTRO', assunto: 'x', mensagem: 'y', _idem: k }), /outra operação/, 'mesma chave em outra operação');
  const cx = (await ADB.collection(`tenants/${EA.tid}/caixas`).where('status', '==', 'ABERTO').where('lojaId', '==', EA.l1).get()).docs[0];
  const kp = 'pag-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10), pg = { vendaId: r1.id, caixaId: cx.id, forma: 'DINHEIRO', valor: 49.9, _idem: kp };
  await EA.adm.fn('confirmarPagamento', pg); await EA.adm.fn('confirmarPagamento', pg);
  const v2 = await ADB.doc(`tenants/${EA.tid}/vendas/${r1.id}`).get();
  if ((v2.get('pagamentos') || []).length !== 1 || Math.abs(v2.get('valorPago') - 49.9) > 0.01) throw new Error('pagamento reenviado foi lançado duas vezes');
  await negado(listar(ven, `tenants/${EA.tid}/idempotencia`), 'leitura das chaves de reenvio');
});
await teste('Minhas atividades: cada pessoa vê só o que ela mesma fez', async () => {
  const r = await ven.fn('minhasAtividades');
  if (!r.itens.length) throw new Error('vendedor sem atividades');
  const meus = await ADB.collection(`tenants/${EA.tid}/auditoria`).where('uid', '==', ven.uid).get();
  if (r.itens.length > meus.size) throw new Error('atividades de outras pessoas na lista');
  await negado(owner.fn('minhasAtividades'), 'proprietário nas atividades de empresa');
});
await teste('Integridade e backup: só o proprietário roda; cadeias de todas as empresas íntegras ao final', async () => {
  await negado(EA.adm.fn('verificarIntegridadeAgora'), 'empresa rodando a verificação da plataforma');
  await negado(EA.adm.fn('exportarAgora'), 'empresa disparando backup');
  const r = await owner.fn('verificarIntegridadeAgora');
  if (!r.ok) throw new Error('integridade: ' + JSON.stringify(r.falhas));
  await negado(listar(EA.adm, 'plataforma/tecnico/integridade'), 'empresa nos registros técnicos');
});

fs.writeFileSync('resultado-isolamento.json', JSON.stringify({ projeto: cfg.projectId, em: new Date().toISOString(), empresas: [EA.tid, EB.tid], resultado }, null, 2));
console.log(`\n${resultado.length - falhas} de ${resultado.length} aprovados.${falhas ? ' HÁ FALHAS: não publicar.' : ''}\n`);
for (const a of abertos) await terminate(getFirestore(a)).catch(() => {});
process.exit(falhas ? 1 : 0);
