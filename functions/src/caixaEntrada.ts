import { normMatricula } from './matriculas';
/**
 * Entrada do DATACON CAIXA: CPF de quem está abrindo + loja + senha padrão do caixa (datacon123, ou a definida pelo
 * administrador). O servidor confere tudo e devolve um login do Firebase da própria pessoa (cada recebimento continua
 * no nome de quem abriu). Só para quem tem o caixa liberado na loja; quem usa o código do autenticador entra pelo
 * login normal. Cinco erros seguidos no mesmo CPF bloqueiam a entrada por 15 minutos.
 */
import { db, auth, erro, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { sha256 } from './lib/cadeia';
import { cpfValido, soDigitos, codigo } from './lib/valida';
import { pode, ESCOPO, PapelEmpresa } from './lib/perms';

export const SENHA_CAIXA_PADRAO = 'datacon123';
const T = (tid: string) => db.collection('tenants').doc(tid);
const ESPERA = 15 * 60e3, MAX_ERROS = 5;

/** Lojas ativas da empresa (só nome e código), para a tela de entrada do caixa. Pública: não traz outros dados. */
export const lojasDoCaixa = chamada('lojasDoCaixa', async (req) => {
  // o computador ainda não conhece a empresa: a pessoa digita o código da empresa (1001 = TENANT-0001)
  const cod = Number(String(req.data?.codigoEmpresa ?? '').replace(/\D/g, ''));
  const tid = cod > 1000 && cod < 1000 + 1e4 ? codigo('TENANT', cod - 1000, 4) : String(req.data?.tenantId || '').slice(0, 60);
  if (!tid) throw erro('invalid-argument', 'Digite o código da empresa.');
  const t = await T(tid).get();
  if (!t.exists || t.get('situacao') !== 'ATIVA') throw erro('not-found', 'Código da empresa não encontrado, ou a empresa está suspensa.');
  const l = await T(tid).collection('lojas').where('situacao', '==', 'ATIVA').get();
  return { tenantId: tid, empresa: String(t.get('nome') || ''), lojas: l.docs.map((d) => ({ lojaId: d.id, nome: String(d.get('nome') || ''), codigo: String(d.get('codigo') || '') })).sort((a, b) => a.codigo.localeCompare(b.codigo)) };
});

export const entrarCaixa = chamada('entrarCaixa', async (req) => {
  const d = req.data || {}, tid = String(d.tenantId || '').slice(0, 60), lojaId = String(d.lojaId || '').slice(0, 60), senha = String(d.senha || '');
  if (!tid || !lojaId) throw erro('invalid-argument', 'Escolha a loja.');
  // entrada pela matrícula (M + 7 números): vira o CPF da pessoa nesta empresa
  let cpf = soDigitos(d.cpf);
  const mat = normMatricula(d.matricula || (soDigitos(d.cpf).length <= 8 ? d.cpf : ''));
  if (mat) { const m = await db.collection('matriculas').doc(mat).get(); if (m.exists && m.get('tid') !== tid) { const u = await auth.getUser(String(m.get('uid'))).catch(() => null); if (u?.customClaims?.plat) throw erro('failed-precondition', 'Admin Master: toque em "Entrar com login completo" e entre com o seu e-mail e senha. O caixa abre na Empresa de teste.'); throw erro('permission-denied', 'Esta matrícula é de outra empresa. Toque em "Trocar a empresa" e escolha a empresa certa.'); }
  if (!m.exists) throw erro('permission-denied', 'Matrícula ou senha do caixa incorretas.'); const mb = await T(tid).collection('membros').doc(String(m.get('uid'))).get(); cpf = soDigitos(mb.get('cpf') || ''); }
  if (!cpfValido(cpf)) throw erro('invalid-argument', 'CPF inválido.');
  const tent = T(tid).collection('tentativasCaixa').doc(sha256(cpf)), tn = await tent.get();
  if ((Number(tn.get('erros')) || 0) >= MAX_ERROS && agora() - (Number(tn.get('em')) || 0) < ESPERA) throw erro('resource-exhausted', 'Muitas tentativas com este CPF. Aguarde 15 minutos.');
  const falhou = async (msg: string) => { const n = agora() - (Number(tn.get('em')) || 0) < ESPERA ? (Number(tn.get('erros')) || 0) + 1 : 1; await tent.set({ erros: n, em: agora() }); return erro('permission-denied', msg); };
  const [t, loja, ix] = await Promise.all([T(tid).get(), T(tid).collection('lojas').doc(lojaId).get(), T(tid).collection('cpfs').doc(cpf).get()]);
  if (!t.exists || t.get('situacao') !== 'ATIVA') throw erro('permission-denied', 'O ambiente desta empresa está suspenso.');
  if (!loja.exists || loja.get('situacao') !== 'ATIVA') throw erro('invalid-argument', 'Loja inválida ou inativa.');
  const hash = t.get('config.senhaCaixaHash');
  if (!(hash ? sha256(senha) === hash : senha === SENHA_CAIXA_PADRAO)) throw await falhou('CPF ou senha do caixa incorretos.');
  const uid = ix.exists ? String(ix.get('uid') || '') : '';
  if (!uid) throw await falhou(ix.exists ? 'Este CPF ainda não ativou o acesso: abra o link recebido por e-mail e crie a senha.' : 'CPF ou senha do caixa incorretos.');
  const m = await T(tid).collection('membros').doc(uid).get();
  if (!m.exists || m.get('status') !== 'ATIVO') throw await falhou('Acesso restrito ao sistema. Contate o gerente da loja.');
  const papel = String(m.get('papel')) as PapelEmpresa, ov = t.get('permissoes') || {};
  if (!pode(papel, 'caixa.ver', ov)) throw await falhou('O seu perfil não usa o caixa. Peça a liberação ao administrador.');
  if (ESCOPO[papel] !== 'todas' && !(m.get('lojas') || []).includes(lojaId)) throw await falhou('Você não trabalha nesta loja.');
  const u = await auth.getUser(uid), cl = u.customClaims || {};
  if (u.disabled) throw await falhou('Acesso bloqueado. Fale com o administrador da empresa.');
  if (cl.plat) throw await falhou('Contas da plataforma não operam caixa.');
  if (cl.exige2fa) throw erro('failed-precondition', 'Você usa o código do autenticador: entre pelo login completo ("Entrar com login completo").');
  await auth.setCustomUserClaims(uid, { tid });
  const token = await auth.createCustomToken(uid, { caixaLoja: lojaId });
  await tent.delete().catch(() => null);
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${tid}`);
    a.registrar({ operacao: 'Entrada no DATACON CAIXA (CPF e senha do caixa)', uid, nome: String(m.get('nome')), papel, loja: lojaId, alvo: String(loja.get('nome')) });
    a.fechar();
  });
  return { token, loja: { tenantId: tid, empresa: String(t.get('nome') || ''), lojaId, nome: String(loja.get('nome') || ''), codigo: String(loja.get('codigo') || '') } };
});
