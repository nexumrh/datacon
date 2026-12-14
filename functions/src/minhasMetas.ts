/**
 * 13/12: MINHAS METAS DENTRO DO DATACON. Antes, as vendas iam para o servidor da NexumCell e o app lia o Firebase da NexumCell.
 * Agora tudo fica aqui, dentro da empresa (tenants/{tid}/mm…), e o app fala só com o DATACON:
 *   mmEscopos (lojas), mmPessoas (equipe), mmPlano (categorias, metas, bônus e o realizado de cada mês), mmCampanhas,
 *   mmCampanhaImg (imagem da campanha), mmCampanhaVisto (quem já tocou em Entendido no aviso da campanha),
 *   mmFechamento (mês fechado e ajustes), mmDiario (foto do dia das vendas), mmAcesso (quem entra e em que lojas), mmEnvios.
 * As regras do Firestore negam leitura e escrita nessas coleções: só este servidor lê e grava (nada para colar nas regras).
 * Os nomes das lojas (escopos "dc{empresa}_{loja}") e as contas são os mesmos de antes, então os dados que já estavam
 * na NexumCell entram iguais (importarDaNexum copia uma vez, sem apagar nada de lá).
 * Regras dela que continuam: só venda do DATACON conta, só depois da baixa de recebido no caixa; cada categoria em R$ ou unidades
 * conforme a medida; a meta do gerente é a soma dos vendedores da loja dele; só o administrador (dono) define metas, bônus e campanhas.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { db, erro, agora } from './contexto';
import { chamada } from './comum';
import { codigoEmpresa } from './lib/valida';
import { MOTOR_METAS } from './lib/motorMetas';
import { tidDemo } from './demo';
import { destinoMetas, garantirMetasNoLogin } from './comissoes';
import { metasDesligadasEm, MSG_METAS_DESLIGADO } from './lib/recursos';

type Doc = Record<string, any>;
const T = (tid: string) => db.collection('tenants').doc(tid);
const C = (tid: string, n: string) => T(tid).collection(n);
const META = (tid: string) => C(tid, 'meta').doc('minhasMetas');
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const ID = /^[\w-]{1,200}$/;
export const hojeMm = () => new Date(agora() - 3 * 36e5).toISOString().slice(0, 10);

// mesmas contas do servidor da NexumCell (rota datacon-metas), para os nomes e os números saírem iguais
export const idSeguro = (s: unknown) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
const limpa = (s: unknown, n = 60) => String(s || '').replace(/[^\w\s.\-À-ÿ·]/g, '').trim().slice(0, n);
const soD = (s: unknown) => String(s || '').replace(/\D/g, '');
const n2 = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;
export const escopoDc = (empresaCodigo: unknown, lojaCodigo: unknown) => `dc${idSeguro(empresaCodigo)}_${idSeguro(lojaCodigo)}`;
/** Código da empresa no Minhas Metas: o mesmo que ia para a NexumCell (a Empresa de teste vai com o próprio DEMO-…). */
export const codigoMm = (tid: string, emp: { get(c: string): any }) => (tid.startsWith('DEMO-') ? tid : String(emp.get('codigo') || codigoEmpresa(tid)));

/** Realizado de uma loja por produto (ap aparelhos, seg seguros, cap capas, pel películas, acs outros acessórios, tot tudo), em Qtd e em R$. */
export function autoDeProdutos(x: any): Record<string, number> {
  const g = (k: string) => Number(x && x[k]) || 0, o: Doc = {};
  for (const p of ['ap', 'seg', 'cap', 'pel', 'acs', 'tot']) { o[p + 'Qtd'] = Math.max(0, Math.round(g(p + 'Qtd') * 100) / 100); o[p + 'Rs'] = n2(g(p + 'Rs')); }
  return { aparelhos: Math.round(o.apQtd), faturamento: o.apRs, capas: Math.round(o.capQtd), peliculas: Math.round(o.pelQtd), acessorios: n2(o.capRs + o.pelRs + o.acsRs + o.segRs), fatTotal: o.totRs, ...o };
}
const temVenda = (x: any) => !!x && (Number(x.totQtd) > 0 || Number(x.totRs) > 0);

const PRODUTOS_DC = ['ap', 'seg', 'cap', 'pel', 'acs', 'tot'];
export const FONTES_CAMPANHA: Record<string, string> = { sis_qtd: 'aparelhos', sis_rs: 'faturamento', sis_capas: 'capas', sis_pel: 'peliculas', sis_acess: 'acessorios', sis_fat: 'fatTotal' };
for (const p of PRODUTOS_DC) { FONTES_CAMPANHA[`dc_${p}_qtd`] = `${p}Qtd`; FONTES_CAMPANHA[`dc_${p}_rs`] = `${p}Rs`; }
const CAMPOS_FOTO = ['aparelhos', 'faturamento', 'capas', 'peliculas', 'acessorios', 'fatTotal', 'vendas', 'perdidas', ...PRODUTOS_DC.flatMap((p) => [`${p}Qtd`, `${p}Rs`])];

/** Grava em lotes de 400 (cada lote é uma chamada só ao Firestore). */
type Op = [FirebaseFirestore.DocumentReference, Doc, 'set' | 'merge' | 'update'];
async function gravar(ops: Op[]) {
  for (let i = 0; i < ops.length; i += 400) {
    const lt = db.batch();
    for (const [r, v, modo] of ops.slice(i, i + 400)) { if (modo === 'update') lt.update(r, v); else if (modo === 'merge') lt.set(r, v, { merge: true }); else lt.set(r, v); }
    await lt.commit();
  }
}

// =====================================================================================================================
// Gravação do realizado do mês (o mesmo que o servidor da NexumCell fazia ao receber o envio do DATACON)
// =====================================================================================================================

/**
 * Recebe o mesmo conteúdo que ia para a NexumCell (lojas, pessoas com as vendas loja a loja, donos) e grava na empresa.
 * Quatro leituras (marca do envio, equipe, planos do mês e acessos) e as gravações em lote.
 */
export async function gravarMetasLocal(tid: string, b: any) {
  const mes = String(b.mes || ''), cod = idSeguro(b.empresaCodigo), empresaNome = limpa(b.empresaNome, 80) || 'Empresa DATACON';
  if (!MES.test(mes)) throw new Error('Mês inválido.');
  if (!cod) throw new Error('Código da empresa não informado.');
  // envios fora de ordem (um mais velho chegando depois de um mais novo) não sobrescrevem dados novos
  const gerado = Number(b.enviadoEm) || agora(), marca = C(tid, 'mmEnvios').doc(mes);
  const velho = await db.runTransaction(async (tx) => {
    const ult = Number((await tx.get(marca)).get('ultimo')) || 0;
    if (ult > gerado) return true;
    tx.set(marca, { ultimo: gerado, em: agora() }, { merge: true });
    return false;
  });
  if (velho) return { gravados: 0, escopos: 0, ignorado: true, gerentesSemLoja: [] as string[] };
  const lojas = (Array.isArray(b.lojas) ? b.lojas : []).slice(0, 200).map((l: any) => ({ id: String(l.id || ''), codigo: idSeguro(l.codigo || l.id), nome: limpa(l.nome, 60) || 'Loja' })).filter((l: any) => l.id && l.codigo);
  if (!lojas.length) return { gravados: 0, escopos: 0, gerentesSemLoja: [] as string[] };
  const porId: Record<string, { id: string; codigo: string; nome: string }> = Object.fromEntries(lojas.map((l: any) => [l.id, l]));
  const em = agora(), auto: Record<string, Doc> = {}, autoAnt: Record<string, Doc> = {}, pessoasPorEscopo: Record<string, Doc[]> = {}, ops: Op[] = [];
  for (const l of lojas) {
    const esc = escopoDc(cod, l.codigo);
    auto[esc] = {}; autoAnt[esc] = {}; pessoasPorEscopo[esc] = [];
    ops.push([C(tid, 'mmEscopos').doc(esc), { escopo: esc, origem: 'DATACON', empresa: tid, empresaCodigo: cod, empresaNome, lojaId: l.id, lojaCodigo: l.codigo, lojaNome: l.nome, nome: `${empresaNome} · ${l.nome}`, ativo: true, atualizadoEm: em }, 'merge']);
  }
  let gravados = 0;
  const todosEscopos = lojas.map((l: any) => escopoDc(cod, l.codigo)), logins: Record<string, Doc> = {}, semLojaNomes: string[] = [];
  const donos = (Array.isArray(b.donos) ? b.donos : []).slice(0, 50).map((d: any) => ({ ...d, papel: 'ADMIN' }));
  for (const p of [...donos, ...(Array.isArray(b.pessoas) ? b.pessoas : []).slice(0, 2000)]) {
    const cpf = soD(p.cpf), dcUid = String(p.uid || '').replace(/[^\w-]/g, '').slice(0, 100);
    const cargo = p.papel === 'ADMIN' ? 'DONO' : p.papel === 'GERENTE' ? 'GERENTE' : 'VENDEDOR';
    // quem vendeu numa loja que não é a dele também entra nela, com o que vendeu ali
    const porLoja = p.porLoja && typeof p.porLoja === 'object' ? p.porLoja : null;
    // o gerente é gerente só das lojas do cadastro dele no DATACON; a meta dele é a soma dos vendedores dessas lojas.
    // Gerente sem loja no cadastro não vira gerente de todas: conta como vendedor só onde vendeu
    const lojasDele = (Array.isArray(p.lojas) ? p.lojas.map(String) : []).filter((id: string) => porId[id]);
    const semLoja = cargo === 'GERENTE' && !lojasDele.length;
    if (semLoja) semLojaNomes.push(limpa(p.nome, 80) || 'Gerente');
    const proprias = new Set<string>(semLoja ? [] : Array.isArray(p.lojas) && p.lojas.length ? p.lojas.map(String) : lojas.map((l: any) => l.id));
    const ids = [...new Set([...proprias, ...(porLoja && cargo !== 'DONO' ? Object.keys(porLoja).filter((id) => temVenda(porLoja[id])) : [])])].filter((id) => porId[id]);
    // o dono (ADMIN no DATACON) configura as metas de todas as lojas e não entra na equipe medida
    const escs = cargo === 'DONO' ? todosEscopos : ids.map((id) => escopoDc(cod, porId[id].codigo));
    // só entra no app quem o Admin Master liberou (aprovado); quem não foi liberado continua contando na equipe
    if (dcUid && (escs.length || semLoja) && p.aprovado !== false) logins[dcUid] = { papel: semLoja ? 'VENDEDOR' : cargo, escopos: escs, semLoja, nome: limpa(p.nome, 80), cpf: cpf.length === 11 ? cpf : '', matricula: limpa(p.matricula, 12) };
    if (cargo === 'DONO' || cpf.length !== 11) continue;
    const conv = p.vendasQtd !== undefined || p.perdidas !== undefined;
    ids.forEach((id, i) => {
      const esc = escopoDc(cod, porId[id].codigo);
      // numa loja que não é a dele, o gerente conta só as próprias vendas (como vendedor)
      pessoasPorEscopo[esc].push({ cpf, nome: limpa(p.nome, 80), cargo: proprias.has(id) ? cargo : 'VENDEDOR', dcUid });
      // a conversão (orçamentos) não é por loja: vai na primeira loja da pessoa
      const cv = conv ? { vendas: i === 0 ? Math.max(0, Math.round(Number(p.vendasQtd) || 0)) : 0, perdidas: i === 0 ? Math.max(0, Math.round(Number(p.perdidas) || 0)) : 0 } : {};
      if (porLoja) {
        auto[esc][cpf] = { ...autoDeProdutos(porLoja[id]), ...cv, em };
        if (p.anteriorPorLoja && typeof p.anteriorPorLoja === 'object') autoAnt[esc][cpf] = autoDeProdutos(p.anteriorPorLoja[id]);
      } else auto[esc][cpf] = i === 0
        ? { aparelhos: Math.round(Number(p.aparelhos) || 0), faturamento: n2(p.aparelhosValor), capas: Math.round(Number(p.capas) || 0), peliculas: Math.round(Number(p.peliculas) || 0), acessorios: n2(p.acessoriosValor), fatTotal: n2(p.faturamento), ...cv, em }
        : { aparelhos: 0, faturamento: 0, capas: 0, peliculas: 0, acessorios: 0, fatTotal: 0, ...cv, em };
    });
    gravados++;
  }
  const [psSnap, plSnap, acSnap] = await Promise.all([C(tid, 'mmPessoas').get(), C(tid, 'mmPlano').where('mes', '==', mes).get(), C(tid, 'mmAcesso').get()]);
  // quem entra no app e em que lojas
  for (const [dcUid, l] of Object.entries(logins)) ops.push([C(tid, 'mmAcesso').doc(dcUid), { ...l, gestor: l.papel !== 'VENDEDOR', escopo: l.escopos[0] || '', pessoaId: l.cpf && l.escopos[0] ? `${l.escopos[0]}_${l.cpf}` : '', ativo: true, atualizadoEm: em }, 'merge']);
  // envio completo: quem saiu do DATACON (ou teve o login tirado) perde o acesso
  if (b.completo === true) for (const d of acSnap.docs) if (!logins[d.id] && d.get('ativo') !== false) ops.push([d.ref, { ativo: false, escopos: [], escopo: '', atualizadoEm: em }, 'merge']);
  const atuais = new Map<string, Doc>(psSnap.docs.map((d) => [d.id, d.data() as Doc] as [string, Doc]));
  const planos = new Set(plSnap.docs.map((d) => d.id)), dia = hojeMm();
  for (const [esc, ps] of Object.entries(pessoasPorEscopo)) {
    const naLista = new Set(ps.map((p) => p.cpf));
    for (const p of ps) {
      const id = `${esc}_${p.cpf}`, ant = atuais.get(id), ref = C(tid, 'mmPessoas').doc(id);
      if (!ant) { const novo = { escopo: esc, cpf: p.cpf, nome: p.nome, cargo: p.cargo, ativo: true, origem: 'DATACON', ...(p.dcUid ? { dcUid: p.dcUid } : {}), criadoEm: em, atualizadoEm: em }; ops.push([ref, novo, 'set']); atuais.set(id, novo); }
      else if (ant.origem === 'DATACON' && (ant.nome !== p.nome || ant.cargo !== p.cargo || ant.ativo === false || (p.dcUid && ant.dcUid !== p.dcUid))) ops.push([ref, { nome: p.nome, cargo: p.cargo, ativo: true, ...(p.dcUid ? { dcUid: p.dcUid } : {}), atualizadoEm: em }, 'merge']);
    }
    if (b.completo === true) for (const [id, x] of atuais) if (x.escopo === esc && x.origem === 'DATACON' && x.ativo !== false && !naLista.has(x.cpf)) ops.push([C(tid, 'mmPessoas').doc(id), { ativo: false, atualizadoEm: em }, 'merge']);
    // o realizado troca inteiro (quem não vendeu mais some); as metas, as categorias e o bônus ficam como o dono deixou.
    // O mês anterior (mesmo período) só vem no envio completo; no envio da hora da baixa fica o último recebido
    const idPl = `${esc}_${mes}`, dados = { escopo: esc, mes, auto: auto[esc], ...(Object.keys(autoAnt[esc]).length ? { autoAnt: autoAnt[esc] } : {}), origem: 'DATACON', autoEm: em };
    ops.push([C(tid, 'mmPlano').doc(idPl), dados, planos.has(idPl) ? 'update' : 'set']);
    // foto do dia das vendas, base das campanhas e do aviso de dias sem venda
    if (mes === dia.slice(0, 7)) ops.push([C(tid, 'mmDiario').doc(`${esc}_${dia}`), { escopo: esc, mes, dia, auto: fotoDe(auto[esc]), em, expiraEm: new Date(em + 150 * 864e5) }, 'set']);
  }
  await gravar(ops);
  return { gravados, escopos: lojas.length, gerentesSemLoja: semLojaNomes.slice(0, 20) };
}
function fotoDe(auto: Doc) {
  const a: Doc = {};
  for (const [cpf, v] of Object.entries(auto || {})) { if (!/^\d{11}$/.test(cpf)) continue; a[cpf] = {}; for (const k of CAMPOS_FOTO) if (v && v[k] !== undefined) a[cpf][k] = Number(v[k]) || 0; }
  return a;
}

// =====================================================================================================================
// Cópia dos dados que já estavam no Minhas Metas da NexumCell (uma vez; nada é apagado lá e nada daqui é sobrescrito)
// =====================================================================================================================

const CAMPOS_PLANO = ['categorias', 'metas', 'extra', 'sabado', 'ranking', 'atualizadoEm', 'por'];
export async function importarDaNexum(tid: string, forcar = false) {
  const meta = await META(tid).get();
  if (!forcar && (meta.get('importadoEm') || (Number(meta.get('importTentativas')) || 0) >= 3)) return { ok: true, pulado: true };
  const dest = await destinoMetas(tid);
  if (!dest) { await META(tid).set({ importadoEm: agora(), importado: { semDestino: true } }, { merge: true }); return { ok: true, nada: true }; }
  try {
    const emp = await T(tid).get(), cod = idSeguro(codigoMm(tid, emp)), pre = `dc${cod}_`;
    const corpo = JSON.stringify({ origem: 'DATACON', acao: 'exportar', empresaCodigo: codigoMm(tid, emp) }), ts = String(agora()), idMsg = randomBytes(16).toString('hex');
    const r = await fetch(dest.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Datacon-Ts': ts, 'X-Datacon-Assinatura': createHmac('sha256', dest.segredo).update(`${ts}.${corpo}`).digest('hex'), 'X-Datacon-Versao': '2', 'X-Datacon-Id': idMsg, 'X-Datacon-Destino': 'datacon-metas', 'X-Datacon-Assinatura-V2': createHmac('sha256', dest.segredo).update(`v2.${ts}.${idMsg}.datacon-metas.${corpo}`).digest('hex') }, body: corpo, signal: AbortSignal.timeout(20000) });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || j.ok !== true) throw new Error(j.erro || `HTTP ${r.status}`);
    const cont = await gravarImportacao(tid, pre, j);
    await META(tid).set({ importadoEm: agora(), importado: cont, importErro: null }, { merge: true });
    return { ok: true, ...cont };
  } catch (e: any) {
    const msg = e?.name === 'TimeoutError' ? 'O servidor da NexumCell não respondeu.' : String(e?.message || e).slice(0, 200);
    await META(tid).set({ importErro: msg, importTentativas: (Number(meta.get('importTentativas')) || 0) + 1, importTentouEm: agora() }, { merge: true });
    return { ok: false, mensagem: msg };
  }
}
/** Grava o que veio da NexumCell: só o que ainda não existe aqui; num plano que já existe, só as metas e o bônus, se aqui ainda não foram definidos. */
export async function gravarImportacao(tid: string, pre: string, j: any) {
  const lista = (k: string) => (Array.isArray(j[k]) ? j[k] : []).filter((x: any) => x && ID.test(String(x.id || '')) && String(x.escopo || '').startsWith(pre)).slice(0, 5000);
  const [esc, pl, ps, cp, fc, dr] = await Promise.all(['mmEscopos', 'mmPlano', 'mmPessoas', 'mmCampanhas', 'mmFechamento', 'mmDiario'].map((c) => C(tid, c).get()));
  const tem = (s: FirebaseFirestore.QuerySnapshot) => new Map<string, Doc>(s.docs.map((d) => [d.id, d.data() as Doc] as [string, Doc]));
  const ops: Op[] = [], cont: Record<string, number> = {};
  const novos = (col: string, itens: any[], jaTem: Map<string, Doc>, ajustar = (x: Doc) => x) => {
    let n = 0;
    for (const { id, ...x } of itens) if (!jaTem.has(id)) { ops.push([C(tid, col).doc(id), ajustar({ ...x, importadoDaNexum: true }), 'set']); n++; }
    cont[col] = n;
  };
  novos('mmEscopos', lista('escopos'), tem(esc), (x) => ({ ...x, empresa: tid }));
  novos('mmPessoas', lista('pessoas'), tem(ps), (x) => { const { uid, vendedorUid, email, ...r } = x; void uid; void vendedorUid; void email; return r; });
  novos('mmCampanhas', lista('campanhas'), tem(cp));
  novos('mmFechamento', lista('fechamentos'), tem(fc));
  novos('mmDiario', lista('diario'), tem(dr), (x) => ({ ...x, expiraEm: new Date((Number(x.em) || agora()) + 150 * 864e5) }));
  const locais = tem(pl); let pn = 0, pm = 0;
  for (const { id, ...x } of lista('planos')) {
    const loc = locais.get(id);
    if (!loc) { ops.push([C(tid, 'mmPlano').doc(id), { ...x, importadoDaNexum: true }, 'set']); pn++; continue; }
    // as metas e o bônus que o dono já definiu aqui valem mais; o realizado é sempre o do DATACON
    if (Array.isArray(loc.categorias) && loc.categorias.length) continue;
    const conf: Doc = {}; for (const k of CAMPOS_PLANO) if (x[k] !== undefined) conf[k] = x[k];
    if (Object.keys(conf).length) { ops.push([C(tid, 'mmPlano').doc(id), { ...conf, importadoDaNexum: true }, 'update']); pm++; }
  }
  cont.mmPlano = pn; cont.mmPlanoMetas = pm;
  await gravar(ops);
  return cont;
}

// =====================================================================================================================
// Quem está usando o app (token do Minhas Metas, conta mm_, que não abre o DATACON)
// =====================================================================================================================

interface Quem { tid: string; uid: string; master: boolean; papel: 'DONO' | 'GERENTE' | 'VENDEDOR'; escopos: string[]; cpf: string; nome: string; semLoja: boolean; empresaNome: string }
export async function quemMm(req: any): Promise<Quem> {
  const t = req.auth?.token || {}, mmUid = String(req.auth?.uid || ''), de = String(t.metasDe || '');
  if (t.metasOk !== true || !/^[\w-]{1,100}$/.test(de) || mmUid !== 'mm_' + de) throw erro('unauthenticated', 'Entre de novo no Minhas Metas.');
  const master = t.metasMaster === true, tid = master ? tidDemo(de) : String(t.metasTid || '');
  if (!/^[\w-]{1,60}$/.test(tid)) throw erro('unauthenticated', 'Entre de novo no Minhas Metas.');
  const [emp, ac] = await Promise.all([T(tid).get(), C(tid, 'mmAcesso').doc(de).get()]);
  if (!emp.exists || (master && emp.get('demoDe') !== de)) throw erro('permission-denied', 'A empresa deste login não foi encontrada no DATACON. Fale com o administrador.');
  if (emp.get('situacao') !== 'ATIVA') throw erro('permission-denied', 'A empresa deste login não está ativa no DATACON. Fale com o administrador.');
  // 14/12: o Admin Master desligou o Minhas Metas desta empresa: ninguém entra nem vê os números (nada foi apagado)
  if (metasDesligadasEm(emp)) throw erro('permission-denied', MSG_METAS_DESLIGADO);
  const a: Doc = ac.exists ? (ac.data() as Doc) : {};
  if (ac.exists && a.ativo === false && !master) throw erro('permission-denied', 'O seu acesso ao Minhas Metas foi tirado no DATACON. Fale com o administrador da sua empresa.');
  let papel = (['DONO', 'GERENTE', 'VENDEDOR'].includes(a.papel) ? a.papel : 'VENDEDOR') as Quem['papel'], escopos: string[] = (Array.isArray(a.escopos) ? a.escopos : []).map(String).filter((x: string) => ID.test(x));
  // o Admin Master (na Empresa de teste) e o dono liberado entram como dono de todas as lojas, mesmo antes da lista de acessos chegar
  if (master || (!escopos.length && !a.semLoja && t.metasPapel === 'ADMIN')) {
    const todas = (await C(tid, 'mmEscopos').get()).docs.filter((d) => d.get('ativo') !== false).map((d) => d.id);
    if (master || todas.length) { papel = 'DONO'; escopos = todas; }
  }
  return { tid, uid: de, master, papel, escopos: escopos.slice(0, 200), cpf: /^\d{11}$/.test(String(a.cpf || '')) ? String(a.cpf) : '', nome: String(a.nome || (master ? 'Admin Master (teste)' : '')), semLoja: a.semLoja === true, empresaNome: String(emp.get('nome') || '') };
}
interface QuemNo extends Quem { gestor: boolean; adm: boolean; leitor: boolean }
/** Na loja (escopo): gestor (dono, ou o gerente daquela loja), adm (só o dono define metas, bônus e campanhas) e leitor (vê a equipe). */
async function quemNo(req: any, escopo: string): Promise<QuemNo> {
  if (!ID.test(String(escopo || ''))) throw erro('invalid-argument', 'Loja inválida.');
  const q = await quemMm(req);
  if (!q.escopos.includes(escopo)) throw erro('permission-denied', 'Você não está nas metas desta loja.');
  const p = q.cpf ? (await C(q.tid, 'mmPessoas').doc(`${escopo}_${q.cpf}`).get()).data() : null;
  const gerDaLoja = !!p && p.cargo === 'GERENTE' && p.ativo !== false;
  const gestor = q.papel === 'DONO' || (q.papel === 'GERENTE' && gerDaLoja), adm = q.papel === 'DONO';
  if (!gestor && !q.cpf) throw erro('permission-denied', 'Você não está nas metas desta loja.');
  return { ...q, nome: q.nome || String(p?.nome || '') || 'Gestor', gestor, adm, leitor: gestor || gerDaLoja };
}
const exigirGestor = (q: QuemNo) => { if (!q.gestor) throw erro('permission-denied', 'Só o dono ou o gerente da loja pode fazer isso.'); };
const exigirAdm = (q: QuemNo) => { if (!q.adm) throw erro('permission-denied', 'Só o administrador da loja define metas, bônus e campanhas.'); };

// =====================================================================================================================
// Ranking, campanhas, fechamento do mês com ajustes, conquistas e alertas (mesmas contas do servidor da NexumCell)
// =====================================================================================================================

const mesOk = (m: unknown) => MES.test(String(m || ''));
const diaOk = (d: unknown) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(String(d || '')) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d;
const r2 = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;
export function mesAnterior(m: string) { const [y, mm] = m.split('-').map(Number); return new Date(Date.UTC(y, mm - 2, 1)).toISOString().slice(0, 7); }
function ultimoDia(m: string) { const [y, mm] = m.split('-').map(Number); return m + '-' + String(new Date(Date.UTC(y, mm, 0)).getUTCDate()).padStart(2, '0'); }
const textoMm = (s: unknown, n: number) => String(s ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const doc = async (tid: string, col: string, id: string) => ((await C(tid, col).doc(id).get()).data() as Doc | undefined) || null;
const pessoasDe = async (tid: string, escopo: string) => (await C(tid, 'mmPessoas').where('escopo', '==', escopo).get()).docs.map((d) => d.data() as Doc);

async function contexto(tid: string, escopo: string, mes: string, hj: string) {
  const [pl, pa, ps] = await Promise.all([doc(tid, 'mmPlano', `${escopo}_${mes}`), doc(tid, 'mmPlano', `${escopo}_${mesAnterior(mes)}`), pessoasDe(tid, escopo)]);
  const plano = pl || {}, planoAnt = pa || {};
  const pessoas = ps.filter((p) => p.ativo !== false).sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
  const cats = MOTOR_METAS.categorias(plano, planoAnt, escopo), sab = plano.sabado ?? planoAnt.sabado ?? 0.5;
  const ctx = { escopo, plano, planoAnt, pessoas, metas: plano.metas || {}, du: MOTOR_METAS.diasUteis(mes, sab, hj), lanc: [], lancAnt: [] };
  return { ctx, cats, extra: plano.extra || planoAnt.extra || {}, plano, sab };
}
// resultado de cada pessoa e ranking (o gerente fica fora do ranking: o realizado dele é o total da loja)
function resultados(ctx: any, cats: any, extra: any) {
  const todos = ctx.pessoas.map((p: Doc) => {
    const r = MOTOR_METAS.resultadoPessoa(ctx, cats, p.cpf, extra), a = ctx.plano.auto?.[p.cpf] || {};
    return { ...r, nome: String(p.nome || ''), cargo: p.cargo || 'VENDEDOR', conversao: a.vendas !== undefined || a.perdidas !== undefined ? Math.round(MOTOR_METAS.conversao(a) * 10) / 10 : null };
  });
  const rank = MOTOR_METAS.ranking(todos.filter((x: any) => !MOTOR_METAS.ehGer(ctx, x.cpf)));
  return { todos, rank };
}
const linhaInd = (x: any) => ({ catId: x.cat.id, nome: x.cat.nome, tipo: x.cat.tipo, fonte: x.cat.fonte, real: r2(x.real), meta: r2(x.meta), at: Math.round(x.at * 10) / 10, tp: Math.round(x.tp * 10) / 10 });
const fotos = async (tid: string, escopo: string, mes: string) => (await C(tid, 'mmDiario').where('escopo', '==', escopo).get()).docs.map((d) => d.data() as Doc).filter((f) => f.mes === mes).sort((a, b) => (a.dia < b.dia ? -1 : 1));

async function acRanking(q: QuemNo, b: any) {
  const escopo = String(b.escopo), mes = String(b.mes || hojeMm().slice(0, 7));
  if (!mesOk(mes)) throw erro('invalid-argument', 'Mês inválido.');
  const fech = await doc(q.tid, 'mmFechamento', `${escopo}_${mes}`);
  let rank: any[], visibilidade: string;
  if (fech) {
    rank = (fech.pessoas || []).filter((p: any) => p.posicao).map((p: any) => ({ posicao: p.posicao, cpf: p.cpf, nome: p.nome, pontos: p.pontos, nAt: p.nAt, nTot: p.nTot, bonus: p.bonus + p.extra, conversao: p.conversao ?? null })).sort((a: any, c: any) => a.posicao - c.posicao);
    visibilidade = fech.ranking || 'posicao';
  } else {
    const { ctx, cats, extra, plano } = await contexto(q.tid, escopo, mes, hojeMm());
    rank = resultados(ctx, cats, extra).rank.map((x: any) => ({ posicao: x.posicao, cpf: x.cpf, nome: x.nome, pontos: x.pontos, nAt: x.nAt, nTot: x.nTot, bonus: r2(x.bAt + x.exAt), conversao: x.conversao }));
    visibilidade = plano.ranking === 'top3' ? 'top3' : 'posicao';
  }
  if (q.leitor) return { ok: true, fechado: !!fech, lista: rank.map(({ cpf, ...r }) => ({ ...r, final: String(cpf).slice(-2) })) };
  const meu = rank.find((x) => x.cpf === q.cpf);
  return { ok: true, fechado: !!fech, total: rank.length, eu: meu ? { posicao: meu.posicao, pontos: meu.pontos, nAt: meu.nAt, nTot: meu.nTot } : null, topo: visibilidade === 'top3' ? rank.filter((x) => x.posicao <= 3).map((x) => ({ posicao: x.posicao, nome: String(x.nome).split(' ')[0] })) : [] };
}

/**
 * 13/12 (pedido dela): como a campanha paga. ALVO (o de antes): prêmio único para quem bater o alvo.
 * CADA: a cada N vendidos (ou R$ N vendidos), paga R$ X; com limite opcional por vendedor. Fica à parte do bônus das metas.
 * Devolve quanto a pessoa já ganhou, quantos pagamentos completou e quanto falta para o próximo (0 quando bateu o alvo ou o limite).
 */
export function ganhoCampanha(c: Doc, valor: unknown) {
  const v = Math.max(0, Number(valor) || 0);
  if (c.tipoPremio === 'CADA') {
    const cada = Number(c.cada) || 0, pago = Number(c.valorCada) || 0, teto = Number(c.teto) || 0;
    if (!(cada > 0)) return { ganho: 0, pagamentos: 0, falta: 0, noLimite: false, atingiu: false };
    const pagamentos = Math.floor((v + 1e-9) / cada);
    let ganho = r2(pagamentos * pago), noLimite = false;
    if (teto > 0 && ganho >= teto) { ganho = r2(teto); noLimite = true; }
    const falta = noLimite ? 0 : r2(cada - (v - pagamentos * cada));
    return { ganho, pagamentos, falta: noLimite ? 0 : falta > 0 ? falta : r2(cada), noLimite, atingiu: pagamentos > 0 };
  }
  const alvo = Number(c.alvo) || 0, atingiu = alvo > 0 && v >= alvo;
  return { ganho: atingiu ? r2(Number(c.premio) || 0) : 0, pagamentos: atingiu ? 1 : 0, falta: Math.max(0, r2(alvo - v)), noLimite: false, atingiu };
}
const regraCampanha = (c: Doc) => ({ tipoPremio: c.tipoPremio === 'CADA' ? 'CADA' : 'ALVO', cada: Number(c.cada) || 0, valorCada: Number(c.valorCada) || 0, teto: Number(c.teto) || 0 });
function situacaoCampanha(c: Doc, hj: string) { return c.situacao === 'CANCELADA' ? 'CANCELADA' : hj < c.inicio ? 'AGENDADA' : hj > c.fim ? 'ENCERRADA' : 'EM_ANDAMENTO'; }
async function progressoCampanha(tid: string, ref: FirebaseFirestore.DocumentReference | null, c: Doc, hj: string) {
  const sit = situacaoCampanha(c, hj), campo = FONTES_CAMPANHA[c.fonte];
  if (sit === 'AGENDADA' || sit === 'CANCELADA') return { situacao: sit, valores: {} as Doc };
  if (sit === 'ENCERRADA' && c.resultado) return { situacao: sit, valores: (c.resultado.valores || {}) as Doc, semBase: !!c.resultado.semBase, semDados: !!c.resultado.semDados };
  const fs = await fotos(tid, c.escopo, c.mes);
  let base: Doc = {};
  if (String(c.inicio).slice(8) !== '01') { const fb = fs.filter((f) => f.dia < c.inicio).pop(); if (!fb) return { situacao: sit, valores: {} as Doc, semBase: true }; base = fb.auto || {}; }
  let atual: Doc;
  if (sit === 'ENCERRADA') { const ff = fs.filter((f) => f.dia <= c.fim).pop(); if (!ff) return { situacao: sit, valores: {} as Doc, semDados: true }; atual = ff.auto || {}; }
  else atual = (await doc(tid, 'mmPlano', `${c.escopo}_${c.mes}`))?.auto || {};
  const valores: Doc = {};
  for (const [cpf, a] of Object.entries(atual)) {
    const v = (Number((a as any)?.[campo]) || 0) - (Number(base[cpf]?.[campo]) || 0);
    valores[cpf] = c.fonte === 'sis_qtd' || c.fonte === 'sis_capas' || c.fonte === 'sis_pel' ? Math.max(0, Math.round(v)) : Math.max(0, r2(v));
  }
  if (sit === 'ENCERRADA' && ref) await ref.set({ resultado: { valores, calculadoEm: agora() } }, { merge: true });
  return { situacao: sit, valores };
}
const campanhasDe = async (tid: string, escopo: string) => (await C(tid, 'mmCampanhas').where('escopo', '==', escopo).get()).docs.map((d) => ({ id: d.id, ref: d.ref, ...(d.data() as Doc) }) as Doc);
async function acCampanhas(q: QuemNo, b: any) {
  const escopo = String(b.escopo), mes = String(b.mes || hojeMm().slice(0, 7)), hj = hojeMm();
  if (!mesOk(mes)) throw erro('invalid-argument', 'Mês inválido.');
  const lista = (await campanhasDe(q.tid, escopo)).filter((c) => c.mes === mes).sort((a, c) => (a.inicio < c.inicio ? -1 : 1));
  const pessoas = q.leitor ? (await pessoasDe(q.tid, escopo)).filter((p) => p.ativo !== false && p.cargo !== 'GERENTE') : [];
  const out = [];
  for (const c of lista) {
    const pr: any = await progressoCampanha(q.tid, c.ref, c, hj), base: Doc = { id: c.id, nome: c.nome, fonte: c.fonte, inicio: c.inicio, fim: c.fim, alvo: c.alvo, premio: c.premio, situacao: pr.situacao, semBase: !!pr.semBase, semDados: !!pr.semDados, motivoCancelamento: c.motivoCancelamento || '', temImagem: c.temImagem === true, ...regraCampanha(c) };
    const conta = !pr.semBase && !pr.semDados && pr.situacao !== 'AGENDADA' && pr.situacao !== 'CANCELADA';
    const daPessoa = (v: number) => { const g = ganhoCampanha(c, v); return conta ? g : { ...g, ganho: 0, pagamentos: 0, atingiu: false }; };
    if (q.leitor) {
      base.pessoas = pessoas.map((p) => { const v = Number(pr.valores[p.cpf]) || 0, g = daPessoa(v); return { nome: p.nome, valor: v, atingiu: g.atingiu, ganho: g.ganho, pagamentos: g.pagamentos, falta: g.falta, noLimite: g.noLimite }; }).sort((a, c2) => c2.valor - a.valor || String(a.nome).localeCompare(String(c2.nome)));
      base.totalGanho = r2(base.pessoas.reduce((s: number, p: Doc) => s + p.ganho, 0));
    } else { const v = Number(pr.valores[q.cpf]) || 0, g = daPessoa(v); base.eu = { valor: v, atingiu: g.atingiu, falta: g.falta, ganho: g.ganho, pagamentos: g.pagamentos, noLimite: g.noLimite }; }
    out.push(base);
  }
  return { ok: true, gestor: q.gestor, adm: q.adm, campanhas: out };
}
async function acCampanhaSalvar(q: QuemNo, b: any) {
  exigirAdm(q);
  const escopo = String(b.escopo), hj = hojeMm(), nome = textoMm(b.nome, 60), fonte = String(b.fonte || ''), inicio = String(b.inicio || ''), fim = String(b.fim || ''), alvo = Number(b.alvo), premio = Number(b.premio);
  if (nome.length < 3) throw erro('invalid-argument', 'Dê um nome para a campanha.');
  if (!FONTES_CAMPANHA[fonte]) throw erro('invalid-argument', 'Escolha o que a campanha conta.');
  if (!diaOk(inicio) || !diaOk(fim)) throw erro('invalid-argument', 'Datas inválidas.');
  if (inicio.slice(0, 7) !== fim.slice(0, 7)) throw erro('invalid-argument', 'A campanha precisa começar e terminar no mesmo mês.');
  if (fim < inicio) throw erro('invalid-argument', 'O fim precisa ser depois do início.');
  if (fim < hj) throw erro('invalid-argument', 'O fim da campanha já passou.');
  // o progresso é a diferença entre as vendas de agora e as do dia anterior ao início, guardadas uma vez por dia
  if (inicio < hj && inicio.slice(8) !== '01') throw erro('invalid-argument', 'A campanha começa hoje ou depois. Para contar desde o começo do mês, escolha o dia 1º.');
  if (inicio.slice(8) === '01' && inicio.slice(0, 7) < hj.slice(0, 7)) throw erro('invalid-argument', 'Esse mês já passou.');
  const tipoPremio = b.tipoPremio === 'CADA' ? 'CADA' : 'ALVO', cada = Number(b.cada), valorCada = Number(b.valorCada), teto = b.teto === undefined || b.teto === null || b.teto === '' ? 0 : Number(b.teto);
  if (tipoPremio === 'CADA') {
    if (!(cada > 0 && cada <= 1e7)) throw erro('invalid-argument', 'Informe a cada quanto vendido a campanha paga (maior que zero).');
    if (!(valorCada > 0 && valorCada <= 1e5)) throw erro('invalid-argument', 'Informe quanto a campanha paga a cada vez (maior que zero).');
    if (!(teto >= 0 && teto <= 1e6)) throw erro('invalid-argument', 'Limite por vendedor inválido.');
    if (teto > 0 && teto < valorCada) throw erro('invalid-argument', 'O limite por vendedor precisa ser pelo menos o valor de um pagamento.');
  } else {
    if (!(alvo > 0 && alvo <= 1e7)) throw erro('invalid-argument', 'Informe o alvo da campanha (maior que zero).');
    if (!(premio >= 0 && premio <= 1e5)) throw erro('invalid-argument', 'Prêmio inválido.');
  }
  if ((await campanhasDe(q.tid, escopo)).filter((c) => c.situacao !== 'CANCELADA' && c.fim >= hj).length >= 10) throw erro('failed-precondition', 'Já há 10 campanhas abertas nesta loja.');
  const ref = C(q.tid, 'mmCampanhas').doc(), unidade = fonte === 'sis_rs' || fonte === 'sis_acess' || fonte === 'sis_fat' || /_rs$/.test(fonte) ? 'rs' : 'qtd';
  const img = b.imagem ? imagemOk(b.imagem) : null;
  const arred = (x: number) => (unidade === 'rs' ? r2(x) : Math.round(x));
  if (tipoPremio === 'CADA' && !(arred(cada) > 0)) throw erro('invalid-argument', 'Para quantidade, a cada quanto precisa ser 1 ou mais.');
  // em CADA, alvo = a cada quanto (o app antigo mostra a barra até o próximo pagamento) e prêmio = o valor de cada pagamento
  const regra = tipoPremio === 'CADA' ? { tipoPremio, cada: arred(cada), valorCada: r2(valorCada), teto: r2(teto), alvo: arred(cada), premio: r2(valorCada) } : { tipoPremio, alvo: arred(alvo), premio: r2(premio) };
  await ref.set({ escopo, mes: inicio.slice(0, 7), nome, fonte, unidade, inicio, fim, ...regra, situacao: 'ATIVA', temImagem: !!img, criadoPor: { uid: q.uid, nome: q.nome }, criadoEm: agora() });
  if (img) await C(q.tid, 'mmCampanhaImg').doc(ref.id).set({ escopo, imagem: img, em: agora(), por: { uid: q.uid, nome: q.nome } });
  return { ok: true, id: ref.id };
}
// 13/12 (pedido dela): imagem da campanha (o banner que a equipe vê). Fica num documento à parte para a lista de campanhas continuar leve.
const IMG_MAX = 500000;
function imagemOk(x: unknown): string {
  const s = String(x || '');
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(s)) throw erro('invalid-argument', 'A imagem precisa ser JPG, PNG ou WEBP.');
  if (s.length > IMG_MAX) throw erro('invalid-argument', 'A imagem ficou grande demais. Escolha uma imagem menor.');
  return s;
}
async function campanhaDaLoja(q: QuemNo, b: any) {
  const ref = C(q.tid, 'mmCampanhas').doc(String(b.id || 'x').replace(/[^\w-]/g, '').slice(0, 60) || 'x'), c = (await ref.get()).data();
  if (!c || c.escopo !== String(b.escopo)) throw erro('not-found', 'Campanha não encontrada.');
  return { ref, c: c as Doc };
}
async function acCampanhaImagemSalvar(q: QuemNo, b: any) {
  exigirAdm(q);
  const { ref, c } = await campanhaDaLoja(q, b);
  if (c.situacao === 'CANCELADA') throw erro('failed-precondition', 'A campanha foi cancelada.');
  const iref = C(q.tid, 'mmCampanhaImg').doc(ref.id);
  if (b.imagem === null) { await iref.delete(); await ref.set({ temImagem: false }, { merge: true }); return { ok: true }; }
  await iref.set({ escopo: c.escopo, imagem: imagemOk(b.imagem), em: agora(), por: { uid: q.uid, nome: q.nome } });
  await ref.set({ temImagem: true }, { merge: true });
  return { ok: true };
}
async function acCampanhaImagem(q: QuemNo, b: any) {
  const { ref } = await campanhaDaLoja(q, b);
  const i = await doc(q.tid, 'mmCampanhaImg', ref.id);
  return { ok: true, imagem: i && i.escopo === String(b.escopo) ? String(i.imagem || '') : '' };
}
/** Campanhas em andamento ou que ainda vão começar, que esta pessoa ainda não marcou como "Entendido" (o aviso da entrada). */
async function acCampanhasNovas(q: QuemNo, b: any) {
  const escopo = String(b.escopo), hj = hojeMm();
  const abertas = (await campanhasDe(q.tid, escopo)).filter((c) => c.situacao !== 'CANCELADA' && c.fim >= hj).sort((a, c) => (a.inicio < c.inicio ? -1 : 1)).slice(0, 10);
  const out: Doc[] = [];
  for (const c of abertas) {
    if ((await C(q.tid, 'mmCampanhaVisto').doc(`${c.id}_${q.uid}`.slice(0, 200)).get()).exists) continue;
    const img = c.temImagem ? await doc(q.tid, 'mmCampanhaImg', c.id) : null;
    out.push({ id: c.id, nome: c.nome, fonte: c.fonte, inicio: c.inicio, fim: c.fim, alvo: c.alvo, premio: c.premio, ...regraCampanha(c), situacao: situacaoCampanha(c, hj), imagem: img ? String(img.imagem || '') : '' });
  }
  return { ok: true, campanhas: out };
}
async function acCampanhaVista(q: QuemNo, b: any) {
  const { ref } = await campanhaDaLoja(q, b);
  await C(q.tid, 'mmCampanhaVisto').doc(`${ref.id}_${q.uid}`.slice(0, 200)).set({ campanha: ref.id, uid: q.uid, escopo: String(b.escopo), em: agora() });
  return { ok: true };
}
async function acCampanhaCancelar(q: QuemNo, b: any) {
  exigirAdm(q);
  const ref = C(q.tid, 'mmCampanhas').doc(String(b.id || 'x').replace(/[^\w-]/g, '').slice(0, 60) || 'x'), c = (await ref.get()).data();
  if (!c || c.escopo !== String(b.escopo)) throw erro('not-found', 'Campanha não encontrada.');
  if (c.situacao === 'CANCELADA') throw erro('failed-precondition', 'A campanha já foi cancelada.');
  if (hojeMm() > c.fim) throw erro('failed-precondition', 'A campanha já terminou; o resultado fica no histórico.');
  const motivo = textoMm(b.motivo, 200);
  if (motivo.length < 10) throw erro('invalid-argument', 'Escreva o motivo do cancelamento (pelo menos 10 letras).');
  await ref.set({ situacao: 'CANCELADA', motivoCancelamento: motivo, canceladoPor: { uid: q.uid, nome: q.nome }, canceladoEm: agora() }, { merge: true });
  return { ok: true };
}

async function acFechar(q: QuemNo, b: any) {
  exigirGestor(q);
  const escopo = String(b.escopo), mes = String(b.mes || ''), hj = hojeMm();
  if (!mesOk(mes)) throw erro('invalid-argument', 'Mês inválido.');
  if (mes >= hj.slice(0, 7)) throw erro('failed-precondition', 'Só dá para fechar um mês que já terminou.');
  const ultimo = ultimoDia(mes), { ctx, cats, extra, plano, sab } = await contexto(q.tid, escopo, mes, ultimo);
  if (!ctx.pessoas.length) throw erro('failed-precondition', 'Esta loja não tem equipe nas metas.');
  const fimMs = new Date(ultimo + 'T23:59:59-03:00').getTime();
  if (!(Number(plano.autoEm) > fimMs) && b.confirmar !== true)
    return { ok: false, precisaConfirmar: true, aviso: plano.autoEm ? `As vendas deste mês foram atualizadas pela última vez em ${new Date(Number(plano.autoEm) - 3 * 36e5).toISOString().slice(0, 16).replace('T', ' às ')}, antes de o mês terminar. Feche assim mesmo só se tiver certeza.` : 'Nenhuma venda deste mês chegou do caixa. Feche assim mesmo só se tiver certeza.' };
  const { todos, rank } = resultados(ctx, cats, extra), pos: Doc = Object.fromEntries(rank.map((x: any) => [x.cpf, x.posicao]));
  const camps: Doc[] = [];
  for (const c of (await campanhasDe(q.tid, escopo)).filter((c2) => c2.mes === mes && c2.situacao !== 'CANCELADA')) {
    const pr: any = await progressoCampanha(q.tid, c.ref, c, hj);
    camps.push({ id: c.id, nome: c.nome, alvo: c.alvo, premio: c.premio, ...regraCampanha(c), semBase: !!pr.semBase, semDados: !!pr.semDados, valores: pr.valores });
  }
  const pessoas = todos.map((r: any) => {
    // o que cada campanha paga à pessoa (prêmio do alvo, ou a cada N vendidos); "premio" aqui é o valor ganho
    const ganhou = camps.filter((c) => !c.semBase && !c.semDados && r.cargo !== 'GERENTE').map((c) => { const g = ganhoCampanha(c, c.valores[r.cpf]); return { id: c.id, nome: c.nome, premio: g.ganho, pagamentos: g.pagamentos, tipoPremio: c.tipoPremio }; }).filter((c) => c.premio > 0);
    const bonus = r2(r.bAt), ex = r2(r.exAt), camp = r2(ganhou.reduce((s: number, c: Doc) => s + c.premio, 0));
    return { cpf: r.cpf, nome: r.nome, cargo: r.cargo, ind: r.ind.map(linhaInd), nAt: r.nAt, nTot: r.nTot, pontos: r.pontos, posicao: pos[r.cpf] || null, conversao: r.conversao, bonus, extra: ex, campanhas: ganhou, campanhasValor: camp, ajustes: 0, total: r2(bonus + ex + camp) };
  });
  const ref = C(q.tid, 'mmFechamento').doc(`${escopo}_${mes}`);
  const d = { escopo, mes, fechadoEm: agora(), fechadoPor: { uid: q.uid, nome: q.nome }, categorias: cats.map((c: any) => ({ id: c.id, nome: c.nome, tipo: c.tipo, fonte: c.fonte, bonus: c.bonus || [] })), extra: { valor: Number(extra.valor) || 0 }, sabado: sab, ranking: plano.ranking === 'top3' ? 'top3' : 'posicao', autoNoFechamento: plano.auto || {}, autoEm: Number(plano.autoEm) || null, campanhas: camps.map(({ valores, ...c }) => { void valores; return c; }), pessoas, ajustes: [], totalGeral: r2(pessoas.reduce((s: number, p: Doc) => s + p.total, 0)) };
  const ja = await db.runTransaction(async (tx) => { if ((await tx.get(ref)).exists) return true; tx.set(ref, d); return false; });
  if (ja) throw erro('already-exists', 'Este mês já foi fechado.');
  return { ok: true, pessoas: pessoas.length, totalGeral: d.totalGeral };
}
// o que mudou nas vendas depois do fechamento (cancelamento ou devolução tardia), para o dono decidir um ajuste
function mudancas(fech: Doc, autoAgora: Doc) {
  const out = [];
  for (const p of fech.pessoas || []) {
    const a = fech.autoNoFechamento?.[p.cpf] || {}, b = autoAgora?.[p.cpf] || {}, campos = [];
    for (const k of CAMPOS_FOTO) { const x = Number(a[k]) || 0, y = Number(b[k]) || 0; if (r2(x) !== r2(y)) campos.push({ campo: k, antes: r2(x), agora: r2(y) }); }
    if (campos.length) out.push({ nome: p.nome, final: String(p.cpf).slice(-2), campos });
  }
  return out;
}
async function acFechamento(q: QuemNo, b: any) {
  const escopo = String(b.escopo), mes = String(b.mes || '');
  if (!mesOk(mes)) throw erro('invalid-argument', 'Mês inválido.');
  const f = await doc(q.tid, 'mmFechamento', `${escopo}_${mes}`);
  if (!f) return { ok: true, fechado: false, podeFechar: q.gestor && mes < hojeMm().slice(0, 7) };
  const base = { ok: true, fechado: true, fechadoEm: f.fechadoEm, fechadoPor: f.fechadoPor?.nome || '', categorias: f.categorias };
  if (!q.leitor) {
    const p = (f.pessoas || []).find((x: any) => x.cpf === q.cpf);
    return { ...base, eu: p ? { ...p, cpf: undefined } : null, ajustes: (f.ajustes || []).filter((a: any) => a.cpf === q.cpf).map(({ cpf, ...a }: any) => { void cpf; return a; }) };
  }
  // a chave (CPF) vai só para quem pode registrar ajuste; o gerente da equipe vê o final do CPF, como no ranking
  const auto = (await doc(q.tid, 'mmPlano', `${escopo}_${mes}`))?.auto || {};
  return { ...base, gestor: q.gestor, adm: q.adm, pessoas: (f.pessoas || []).map(({ cpf, ...p }: any) => ({ ...p, final: String(cpf).slice(-2), chave: q.gestor ? cpf : undefined })), campanhas: f.campanhas || [], ajustes: (f.ajustes || []).map(({ cpf, ...a }: any) => ({ ...a, final: String(cpf).slice(-2), chave: q.gestor ? cpf : undefined })), totalGeral: f.totalGeral, mudancas: mudancas(f, auto) };
}
async function acAjuste(q: QuemNo, b: any) {
  exigirAdm(q);
  const escopo = String(b.escopo), mes = String(b.mes || '');
  if (!mesOk(mes)) throw erro('invalid-argument', 'Mês inválido.');
  const cpf = soD(b.chave), valor = r2(b.valor), motivo = textoMm(b.motivo, 300);
  if (!valor || Math.abs(valor) > 1e5) throw erro('invalid-argument', 'Informe o valor do ajuste (positivo para somar, negativo para descontar).');
  if (motivo.length < 10) throw erro('invalid-argument', 'Escreva o motivo do ajuste (pelo menos 10 letras). A pessoa vê esse motivo.');
  const ref = C(q.tid, 'mmFechamento').doc(`${escopo}_${mes}`), em = agora();
  const r = await db.runTransaction(async (tx) => {
    const f = (await tx.get(ref)).data() as Doc | undefined;
    if (!f) throw erro('failed-precondition', 'O mês ainda não foi fechado. Antes do fechamento, mude as metas ou o bônus em Metas e bônus.');
    const i = (f.pessoas || []).findIndex((p: any) => p.cpf === cpf);
    if (i < 0) throw erro('not-found', 'Pessoa não encontrada neste fechamento.');
    const p = f.pessoas[i], aj = { id: em.toString(36) + Math.random().toString(36).slice(2, 6), cpf, nome: p.nome, valor, motivo, por: { uid: q.uid, nome: q.nome }, em };
    const pessoas = f.pessoas.slice();
    pessoas[i] = { ...p, ajustes: r2((Number(p.ajustes) || 0) + valor), total: r2(p.total + valor) };
    tx.set(ref, { ajustes: [...(f.ajustes || []), aj], pessoas, totalGeral: r2((Number(f.totalGeral) || 0) + valor), atualizadoEm: em }, { merge: true });
    return pessoas[i];
  });
  return { ok: true, total: r.total };
}

const MEDALHAS: Record<string, [string, string]> = { TODAS: ['Todas as metas', 'Bateu todas as metas do mês'], SUPERMETA: ['Supermeta', 'Chegou a 120% ou mais em alguma categoria'], TOP1: ['Primeiro lugar', 'Terminou o mês em 1º no ranking'], SEQUENCIA: ['Três seguidos', 'Bateu todas as metas três meses seguidos'], CAMPANHA: ['Campanha', 'Ganhou prêmio de uma campanha'] };
export function conquistas(fechs: Doc[], cpf: string) {
  const meses = fechs.map((f) => ({ mes: f.mes, p: (f.pessoas || []).find((x: any) => x.cpf === cpf) })).filter((x) => x.p).sort((a, b) => (a.mes < b.mes ? -1 : 1));
  const vezes: Record<string, string[]> = { TODAS: [], SUPERMETA: [], TOP1: [], SEQUENCIA: [], CAMPANHA: [] };
  let seq = 0, prev = '';
  for (const { mes, p } of meses) {
    const todas = p.nTot > 0 && p.nAt === p.nTot;
    if (todas) vezes.TODAS.push(mes);
    if ((p.ind || []).some((x: any) => x.meta > 0 && x.at >= 120)) vezes.SUPERMETA.push(mes);
    if (p.posicao === 1) vezes.TOP1.push(mes);
    (p.campanhas || []).forEach(() => vezes.CAMPANHA.push(mes));
    seq = todas ? (prev && mesAnterior(mes) === prev && seq > 0 ? seq + 1 : 1) : 0;
    if (seq >= 3) vezes.SEQUENCIA.push(mes);
    prev = mes;
  }
  return { sequenciaAtual: seq, medalhas: Object.entries(MEDALHAS).map(([id, [nome, descricao]]) => ({ id, nome, descricao, vezes: vezes[id].length, ultimo: vezes[id][vezes[id].length - 1] || null })) };
}
async function acMedalhas(q: QuemNo, b: any) {
  const escopo = String(b.escopo);
  const fechs = (await C(q.tid, 'mmFechamento').where('escopo', '==', escopo).get()).docs.map((d) => d.data() as Doc).sort((a, c) => (a.mes < c.mes ? -1 : 1)).slice(-24);
  if (!q.leitor) return { ok: true, meses: fechs.length, ...conquistas(fechs, q.cpf) };
  const pessoas = (await pessoasDe(q.tid, escopo)).filter((p) => p.ativo !== false && p.cargo !== 'GERENTE');
  return { ok: true, meses: fechs.length, pessoas: pessoas.map((p) => ({ nome: p.nome, final: String(p.cpf).slice(-2), ...conquistas(fechs, p.cpf) })) };
}
function diasUteisAtras(hj: string, n: number, sab: number) {
  let d = new Date(hj + 'T12:00:00Z'), conta = 0;
  while (conta < n) { d = new Date(d.getTime() - 864e5); const w = d.getUTCDay(); if (w !== 0 && !(w === 6 && !(sab > 0))) conta++; }
  return d.toISOString().slice(0, 10);
}
async function acAlertas(q: QuemNo, b: any) {
  const escopo = String(b.escopo), hj = hojeMm(), mes = hj.slice(0, 7);
  const { ctx, cats, extra, sab } = await contexto(q.tid, escopo, mes, hj);
  const quem = q.leitor ? ctx.pessoas : ctx.pessoas.filter((p: Doc) => p.cpf === q.cpf);
  const fs = await fotos(q.tid, escopo, mes), tresAtras = diasUteisAtras(hj, 3, sab);
  const fAgora = fs.filter((f) => f.dia <= hj).pop(), fAntes = fs.filter((f) => f.dia <= tresAtras).pop();
  const out: Doc[] = [];
  for (const p of quem) {
    const r = MOTOR_METAS.resultadoPessoa(ctx, cats, p.cpf, extra), l = MOTOR_METAS.alertas(ctx, r).map((a: any) => ({ ...a, porDia: r2(a.porDia), ritmo: a.ritmo !== undefined ? r2(a.ritmo) : undefined }));
    if (p.cargo !== 'GERENTE' && fAgora && fAntes && fAgora.dia > fAntes.dia) {
      const x = fAgora.auto?.[p.cpf], y = fAntes.auto?.[p.cpf];
      if (x && y && (Number(x.aparelhos) || 0) === (Number(y.aparelhos) || 0) && (Number(x.fatTotal ?? x.faturamento) || 0) === (Number(y.fatTotal ?? y.faturamento) || 0)) l.push({ tipo: 'SEM_VENDA', desde: fAntes.dia });
    }
    if (l.length) out.push(q.leitor ? { nome: p.nome, final: String(p.cpf).slice(-2), alertas: l } : { alertas: l });
  }
  return { ok: true, mes, alertas: q.leitor ? out : out[0]?.alertas || [] };
}
/** O vendedor vê só os próprios números: o plano do mês (categorias, faixas de bônus) com as metas e as vendas só dele. */
async function acMeuPlano(q: QuemNo, b: any) {
  if (!q.cpf) throw erro('permission-denied', 'Você não está nas metas desta loja.');
  const escopo = String(b.escopo), meses = (Array.isArray(b.meses) ? b.meses : []).map(String).filter((m: string) => mesOk(m)).slice(0, 2);
  if (!meses.length) throw erro('invalid-argument', 'Mês inválido.');
  const planos: Doc = {};
  for (const mes of meses) {
    const d = await doc(q.tid, 'mmPlano', `${escopo}_${mes}`);
    if (!d) { planos[mes] = null; continue; }
    const pl: Doc = { escopo, mes };
    for (const k of ['categorias', 'extra', 'sabado', 'autoEm', 'origem']) if (d[k] !== undefined) pl[k] = d[k];
    if (d.metas && d.metas[q.cpf]) pl.metas = { [q.cpf]: d.metas[q.cpf] };
    if (d.auto && d.auto[q.cpf]) pl.auto = { [q.cpf]: d.auto[q.cpf] };
    if (d.autoAnt && d.autoAnt[q.cpf]) pl.autoAnt = { [q.cpf]: d.autoAnt[q.cpf] };
    planos[mes] = pl;
  }
  return { ok: true, planos };
}
async function acImportar(q: QuemNo) { exigirAdm(q); return importarDaNexum(q.tid, true); }

const ACOES: Record<string, (q: QuemNo, b: any) => Promise<any>> = { meuPlano: acMeuPlano, ranking: acRanking, campanhas: acCampanhas, campanhaSalvar: acCampanhaSalvar, campanhaCancelar: acCampanhaCancelar, campanhaImagemSalvar: acCampanhaImagemSalvar, campanhaImagem: acCampanhaImagem, campanhasNovas: acCampanhasNovas, campanhaVista: acCampanhaVista, fechar: acFechar, fechamento: acFechamento, ajuste: acAjuste, medalhas: acMedalhas, alertas: acAlertas, importarNexum: acImportar };

// =====================================================================================================================
// Funções chamadas pelo app Minhas Metas
// =====================================================================================================================

/** Entrada no app: quem é, em que lojas, e (na primeira vez da empresa) traz o que já estava no Minhas Metas da NexumCell. */
export const mmEntrar = chamada('mmEntrar', async (req) => {
  let q = await quemMm(req);
  if (!q.escopos.length && !q.semLoja) {
    // a empresa ainda não tem as lojas aqui: grava agora, sem esperar a rotina
    await garantirMetasNoLogin(q.tid, 0, true).catch(() => null);
    q = await quemMm(req);
  }
  if (q.semLoja && !q.escopos.length) throw erro('failed-precondition', 'Você está como gerente no DATACON, mas sem loja no seu cadastro. Peça ao administrador da empresa para escolher a sua loja no seu cadastro (Usuários) e entre de novo.');
  if (!q.escopos.length) throw erro('failed-precondition', 'O seu acesso ao Minhas Metas ainda não está liberado ou a sua loja ainda não tem metas. Tente de novo em alguns minutos ou fale com o administrador.');
  const importacao = await importarDaNexum(q.tid).catch(() => null);
  const nomes = new Map<string, Doc>((await C(q.tid, 'mmEscopos').get()).docs.map((d) => [d.id, d.data() as Doc] as [string, Doc]));
  return {
    ok: true, papel: q.papel, gestor: q.papel === 'DONO' || q.papel === 'GERENTE', nome: q.nome, cpf: q.cpf, empresaNome: q.empresaNome, master: q.master,
    escopos: q.escopos, escopo: q.escopos[0], pessoaId: q.cpf ? `${q.escopos[0]}_${q.cpf}` : '',
    lojas: q.escopos.map((id) => ({ id, nome: String(nomes.get(id)?.lojaNome || nomes.get(id)?.nome || id) })),
    importado: importacao && !(importacao as any).pulado ? importacao : undefined,
  };
});

/** Leitura e gravação dos dados que o app usa (no lugar de ler o Firebase direto). Cada uma confere o perfil e a loja. */
export const mmDados = chamada('mmDados', async (req) => {
  const d = req.data || {}, op = String(d.op || ''), col = String(d.col || ''), id = String(d.id || '');
  if (col === 'metasEscopos' && op === 'get') {
    const q = await quemMm(req);
    if (!q.escopos.includes(id)) throw erro('permission-denied', 'Você não está nas metas desta loja.');
    return { doc: await doc(q.tid, 'mmEscopos', id) };
  }
  if (col === 'metasPessoas' && op === 'get') {
    const m = /^(.+)_(\d{11})$/.exec(id); if (!m) throw erro('invalid-argument', 'Pessoa inválida.');
    const q = await quemNo(req, m[1]);
    if (!q.leitor && m[2] !== q.cpf) throw erro('permission-denied', 'Você vê só os seus números.');
    return { doc: await doc(q.tid, 'mmPessoas', id) };
  }
  if (col === 'metasPessoas' && op === 'list') {
    const q = await quemNo(req, String(d.escopo || ''));
    if (!q.leitor) throw erro('permission-denied', 'Só o dono ou o gerente da loja vê a equipe.');
    return { lista: (await pessoasDe(q.tid, String(d.escopo))).map((p) => ({ id: `${p.escopo}_${p.cpf}`, ...p })) };
  }
  if (col === 'metasPlano' && (op === 'get' || op === 'set')) {
    const m = /^(.+)_(\d{4}-\d{2})$/.exec(id); if (!m || !mesOk(m[2])) throw erro('invalid-argument', 'Plano inválido.');
    const q = await quemNo(req, m[1]);
    if (op === 'get') { if (!q.leitor) throw erro('permission-denied', 'Você vê só os seus números.'); return { doc: await doc(q.tid, 'mmPlano', id) }; }
    exigirAdm(q);
    if (await doc(q.tid, 'mmFechamento', id)) throw erro('failed-precondition', 'Este mês foi fechado. As metas não mudam mais; uma correção agora é um ajuste, na aba Fechamento.');
    return salvarPlano(q, m[1], m[2], d.dados || {});
  }
  throw erro('invalid-argument', 'Pedido inválido.');
});

/** Metas, categorias e bônus do mês (só o dono). O realizado (auto) nunca vem do app: só das vendas do DATACON. */
export async function salvarPlano(q: { tid: string; nome: string }, escopo: string, mes: string, x: any) {
  const cats = (Array.isArray(x.categorias) ? x.categorias : []).slice(0, 30).map((c: any) => ({
    id: String(c?.id || '').replace(/[^\w-]/g, '').slice(0, 40), nome: textoMm(c?.nome, 30), tipo: c?.tipo === 'rs' ? 'rs' : 'qtd', fonte: String(c?.fonte || '').replace(/[^\w-]/g, '').slice(0, 30),
    bonus: (Array.isArray(c?.bonus) ? c.bonus : []).slice(0, 5).map((f: any) => ({ pct: Math.max(0, Math.min(1000, Number(f?.pct) || 0)), valor: Math.max(0, Math.min(1e6, r2(f?.valor))) })).filter((f: any) => f.pct > 0 && f.valor > 0),
    cor: /^#[0-9a-fA-F]{3,8}$/.test(String(c?.cor || '')) ? String(c.cor) : undefined,
  })).map((c: Doc) => { if (c.cor === undefined) delete c.cor; return c; });
  if (cats.some((c: Doc) => !c.id || !c.nome)) throw erro('invalid-argument', 'Toda categoria precisa de nome.');
  const idsCat = new Set(cats.map((c: Doc) => c.id)), metas: Doc = {};
  for (const [cpf, v] of Object.entries(x.metas && typeof x.metas === 'object' ? x.metas : {})) {
    if (!/^\d{11}$/.test(cpf) || !v || typeof v !== 'object') continue;
    const m: Doc = {}; for (const [k, n] of Object.entries(v as Doc)) if (idsCat.has(k) || /^[\w-]{1,40}$/.test(k)) m[k] = n === null || n === '' ? null : Math.max(0, Math.min(1e8, Number(n) || 0));
    metas[cpf] = m;
  }
  const dados = { escopo, mes, categorias: cats, metas, extra: { valor: Math.max(0, Math.min(1e6, r2(x.extra?.valor))) }, sabado: [0, 0.5, 1].includes(Number(x.sabado)) ? Number(x.sabado) : 0.5, ranking: x.ranking === 'top3' ? 'top3' : 'posicao', atualizadoEm: agora(), por: textoMm(q.nome, 80) };
  const ref = C(q.tid, 'mmPlano').doc(`${escopo}_${mes}`);
  if ((await ref.get()).exists) await ref.update(dados); else await ref.set(dados);
  return { ok: true };
}

/** Ranking, campanhas, fechamento, ajuste, conquistas, alertas e o plano do vendedor (no lugar do servidor da NexumCell). */
export const mmAcao = chamada('mmAcao', async (req) => {
  const b = req.data || {}, acao = String(b.acao || '');
  if (!Object.prototype.hasOwnProperty.call(ACOES, acao)) throw erro('invalid-argument', 'Ação inválida.');
  const q = await quemNo(req, String(b.escopo || ''));
  return ACOES[acao](q, b);
});
