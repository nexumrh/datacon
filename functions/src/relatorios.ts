/**
 * Relatórios e idade do estoque (item 24) e alertas de 30, 60 e 90 dias (item 40). Calculados no servidor, sempre
 * limitados às lojas do usuário. Valores de custo só aparecem para quem tem permissão de custos.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, erro, exigirEmpresa, exigirPermissao, CtxEmpresa, agora, REGIAO } from './contexto';
import { chamada } from './comum';
import { pode } from './lib/perms';
import { diasDesde, faixaIdade, marcoAlerta, STATUS_FISICOS, sugestaoReposicao, divergencia, DIA, disponivel } from './lib/analise';

const col = (c: CtxEmpresa, n: string) => c.tenantRef.collection(n);
const TIPOS = ['ATUAL', 'IDADE', 'VENDIDOS', 'NAO_VENDIDOS', 'PERDIDOS', 'EXTRAVIADOS', 'DANIFICADOS', 'SEM_ENTRADA', 'BAIXO', 'ESGOTADO', 'DIVERGENCIAS', 'SEM_MOVIMENTACAO', 'REPOSICAO'];

async function lojasAlvo(c: CtxEmpresa, lojaId: string) {
  const todas = (await col(c, 'lojas').get()).docs.map((d) => ({ id: d.id, nome: String(d.get('nome')) }));
  const minhas = c.escopo === 'todas' ? todas : todas.filter((l) => c.lojas.includes(l.id));
  if (lojaId) { if (!minhas.some((l) => l.id === lojaId)) throw erro('permission-denied', 'Loja fora do seu acesso.'); return minhas.filter((l) => l.id === lojaId); }
  return minhas;
}
async function aparelhosDe(c: CtxEmpresa, lojas: string[], status: string[]) {
  const out: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  for (const l of lojas) out.push(...(await col(c, 'aparelhos').where('lojaId', '==', l).where('status', 'in', status).limit(5000).get()).docs);
  return out;
}

export const relatorioEstoque = chamada('relatorioEstoque', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'relatorios.ver'); exigirPermissao(c, 'estoque.ver');
  const tipo = String(req.data?.tipo || ''), lojaId = String(req.data?.lojaId || ''), diasSem = Math.max(7, Math.min(365, Number(req.data?.dias) || 60));
  if (!TIPOS.includes(tipo)) throw erro('invalid-argument', 'Relatório inválido.');
  const lojas = await lojasAlvo(c, lojaId), ids = lojas.map((l) => l.id), nome = Object.fromEntries(lojas.map((l) => [l.id, l.nome]));
  const verCusto = pode(c.papel, 'custos.ver', c.overrides);
  const ap = (d: FirebaseFirestore.QueryDocumentSnapshot) => ({ codigo: d.get('codigo'), aparelho: `${d.get('marca')} ${d.get('modelo')} ${d.get('capacidade') || ''} ${d.get('cor') || ''}`.trim(), imei: d.get('imei'), serial: d.get('serial') || '', loja: nome[d.get('lojaId')] || d.get('lojaNome'), situacao: d.get('status'), preco: d.get('preco'), entrada: d.get('entradaEm'), dias: diasDesde(d.get('entradaEm')), ultimaMovimentacao: d.get('ultimaMovEm') });
  const custos = async (idsItens: string[]) => { if (!verCusto || !idsItens.length) return {} as Record<string, number>; const m: Record<string, number> = {}; for (let i = 0; i < idsItens.length; i += 300) (await db.getAll(...idsItens.slice(i, i + 300).map((x) => col(c, 'custos').doc(x)))).forEach((s) => { if (s.exists) m[s.id] = s.get('custo'); }); return m; };

  if (['ATUAL', 'IDADE', 'NAO_VENDIDOS', 'VENDIDOS', 'PERDIDOS', 'EXTRAVIADOS', 'DANIFICADOS'].includes(tipo)) {
    const st = { ATUAL: [...STATUS_FISICOS, 'ASSISTENCIA', 'EM_TRANSFERENCIA'], IDADE: ['DISPONIVEL'], NAO_VENDIDOS: ['DISPONIVEL', 'RESERVADO'], VENDIDOS: ['VENDIDO'], PERDIDOS: ['PERDIDO'], EXTRAVIADOS: ['EXTRAVIADO'], DANIFICADOS: ['DANIFICADO'] }[tipo]!;
    const docs = await aparelhosDe(c, ids, st), cs = await custos(docs.map((d) => d.id));
    const linhas = docs.map((d) => ({ ...ap(d), faixa: faixaIdade(diasDesde(d.get('entradaEm'))), ...(verCusto ? { custo: cs[d.id] ?? null } : {}) })).sort((a, b) => b.dias - a.dias);
    const porFaixa = { RECENTE: 0, INTERMEDIARIO: 0, ANTIGO: 0, PARADO: 0 } as Record<string, number>; linhas.forEach((l) => porFaixa[l.faixa]++);
    let acessorios: any[] = [];
    if (tipo === 'ATUAL') {
      const sd: FirebaseFirestore.QueryDocumentSnapshot[] = [];
      for (const l of ids) sd.push(...(await col(c, 'saldos').where('lojaId', '==', l).get()).docs.filter((x) => (x.get('qtd') || 0) > 0));
      const prods = sd.length ? await db.getAll(...[...new Set(sd.map((x) => String(x.get('acessorioId'))))].map((x) => col(c, 'acessorios').doc(x))) : [];
      const pm = Object.fromEntries(prods.map((p) => [p.id, p])), csa = await custos([...new Set(sd.map((x) => String(x.get('acessorioId'))))]);
      acessorios = sd.map((x) => { const p = pm[x.get('acessorioId')]; return { codigo: x.get('codigo'), produto: p?.get('descricao') || `${p?.get('tipoProduto') || ''} ${p?.get('modeloCompativel') || ''}`.trim(), tipo: x.get('tipo'), loja: nome[x.get('lojaId')], quantidade: x.get('qtd'), reservado: x.get('reservado') || 0, preco: p?.get('preco') ?? null, ...(verCusto ? { custo: csa[x.get('acessorioId')] ?? null } : {}) }; });
    }
    const valorVenda = linhas.reduce((s, l) => s + (l.preco || 0), 0) + acessorios.reduce((s, a) => s + (a.preco || 0) * a.quantidade, 0);
    const valorCusto = verCusto ? linhas.reduce((s, l: any) => s + (l.custo || 0), 0) + acessorios.reduce((s, a) => s + (a.custo || 0) * a.quantidade, 0) : null;
    return { tipo, aparelhos: linhas, acessorios, resumo: { aparelhos: linhas.length, unidadesAcessorios: acessorios.reduce((s, a) => s + a.quantidade, 0), valorVenda, valorCusto, porFaixa } };
  }
  if (tipo === 'BAIXO' || tipo === 'ESGOTADO') {
    const prods = (await col(c, 'acessorios').where('ativo', '==', true).get()).docs;
    const linhas: any[] = [];
    for (const l of ids) {
      const sd = Object.fromEntries((await col(c, 'saldos').where('lojaId', '==', l).get()).docs.map((x) => [x.get('acessorioId'), x]));
      for (const p of prods) {
        const s = sd[p.id], q = s ? Number(s.get('qtd')) || 0 : 0, min = Number(p.get('estoqueMinimo')) || 0;
        if (!s && !min) continue; // produto que nunca teve saldo nem mínimo nesta loja
        if (tipo === 'ESGOTADO' ? q === 0 : q > 0 && q <= min) linhas.push({ codigo: p.get('codigo'), produto: p.get('descricao') || `${p.get('tipoProduto') || ''} ${p.get('modeloCompativel') || ''}`.trim(), tipo: p.get('tipo'), loja: nome[l], quantidade: q, disponivel: s ? disponivel(q, s.get('reservado')) : 0, minimo: min });
      }
    }
    return { tipo, acessorios: linhas, resumo: { itens: linhas.length } };
  }
  if (tipo === 'DIVERGENCIAS' || tipo === 'SEM_ENTRADA') {
    const linhas: any[] = [];
    for (const l of ids) {
      const inv = await col(c, 'inventarios').where('lojaId', '==', l).where('status', '==', 'FINALIZADO').orderBy('finalizadoEm', 'desc').limit(10).get();
      for (const i of inv.docs) for (const it of (await i.ref.collection('itens').get()).docs) {
        const x = it.data() as any, dv = divergencia(x);
        if (tipo === 'SEM_ENTRADA' ? x.semCadastro : dv !== 'OK') linhas.push({ origem: `Inventário ${i.get('codigo')}`, data: i.get('finalizadoEm'), loja: nome[l], codigo: x.codigo, item: x.descricao, divergencia: dv, esperado: x.esperado, contado: x.contado, ajustado: x.ajuste ? `${x.ajuste.acao} por ${x.ajuste.por}` : 'Pendente' });
      }
      if (tipo === 'DIVERGENCIAS') {
        const tr = await col(c, 'transferencias').where('destinoId', '==', l).where('status', '==', 'RECEBIDA').orderBy('recebidoEm', 'desc').limit(50).get();
        tr.docs.filter((t) => (t.get('divergencias') || []).length).forEach((t) => (t.get('divergencias') as string[]).forEach((dv) => linhas.push({ origem: `Transferência ${t.get('protocolo')}`, data: t.get('recebidoEm'), loja: nome[l], codigo: '', item: dv, divergencia: 'TRANSFERENCIA', esperado: null, contado: null, ajustado: '' })));
      }
    }
    return { tipo, divergencias: linhas.sort((a, b) => b.data - a.data), resumo: { itens: linhas.length } };
  }
  if (tipo === 'SEM_MOVIMENTACAO') {
    const limite = agora() - diasSem * DIA;
    const docs = (await aparelhosDe(c, ids, ['DISPONIVEL', 'DANIFICADO'])).filter((d) => (d.get('ultimaMovEm') || d.get('entradaEm')) < limite);
    const acs: any[] = [];
    for (const l of ids) (await col(c, 'saldos').where('lojaId', '==', l).get()).docs.filter((x) => (x.get('qtd') || 0) > 0 && (x.get('atualizadoEm') || 0) < limite).forEach((x) => acs.push({ codigo: x.get('codigo'), tipo: x.get('tipo'), loja: nome[l], quantidade: x.get('qtd'), ultimaMovimentacao: x.get('atualizadoEm') }));
    return { tipo, dias: diasSem, aparelhos: docs.map(ap).sort((a, b) => a.ultimaMovimentacao - b.ultimaMovimentacao), acessorios: acs, resumo: { aparelhos: docs.length, acessorios: acs.length } };
  }
  // REPOSICAO: pelo histórico de vendas (movimentações do tipo VENDA, geradas pelo módulo de vendas).
  const periodo = Math.max(7, Math.min(180, Number(req.data?.periodo) || 30)), cobertura = Math.max(7, Math.min(120, Number(req.data?.cobertura) || 15)), desde = agora() - periodo * DIA;
  const vendas: Record<string, { loja: string; item: string; codigo: string; tipo: string; vendidos: number; chave: string }> = {};
  for (const l of ids) {
    const mv = await col(c, 'movimentacoes').where('lojaId', '==', l).where('tipo', '==', 'VENDA').where('em', '>=', desde).get();
    for (const m of mv.docs) {
      const ehAp = m.get('itemTipo') === 'APARELHO', chave = `${l}|${ehAp ? m.get('descricao') : m.get('itemId')}`;
      vendas[chave] ??= { loja: l, item: m.get('descricao'), codigo: ehAp ? '' : m.get('codigo'), tipo: m.get('itemTipo'), vendidos: 0, chave: ehAp ? m.get('descricao') : m.get('itemId') };
      vendas[chave].vendidos += Math.abs(Number(m.get('qtd')) || 1);
    }
  }
  const linhas = [];
  for (const v of Object.values(vendas)) {
    let saldo = 0;
    if (v.tipo === 'APARELHO') saldo = (await col(c, 'aparelhos').where('lojaId', '==', v.loja).where('status', '==', 'DISPONIVEL').get()).docs.filter((d) => `${d.get('marca')} ${d.get('modelo')}` === v.chave).length;
    else { const s = await col(c, 'saldos').doc(`${v.loja}_${v.chave}`).get(); saldo = s.exists ? disponivel(s.get('qtd'), s.get('reservado')) : 0; }
    const r = sugestaoReposicao(v.vendidos, periodo, saldo, cobertura);
    linhas.push({ loja: nome[v.loja], item: v.item, codigo: v.codigo, vendidosNoPeriodo: v.vendidos, mediaPorDia: r.mediaDia, saldoAtual: saldo, necessarioParaCobertura: r.necessario, sugestaoDeCompra: r.sugerido });
  }
  return { tipo, periodo, cobertura, reposicao: linhas.sort((a, b) => b.sugestaoDeCompra - a.sugestaoDeCompra), resumo: { itens: linhas.length, semVendas: !linhas.length } };
});

/** Alertas diários de idade do estoque: avisa quando aparelhos completam 30, 60 e 90 dias (uma vez por marco). */
export const alertasIdadeEstoque = onSchedule({ schedule: '10 7 * * *', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  const tenants = await db.collection('tenants').where('situacao', '==', 'ATIVA').get();
  for (const t of tenants.docs) {
    const aps = await t.ref.collection('aparelhos').where('status', '==', 'DISPONIVEL').get();
    const novos: Record<string, Record<number, string[]>> = {};
    let lote = db.batch(), n = 0;
    for (const a of aps.docs) {
      const m = marcoAlerta(diasDesde(a.get('entradaEm')));
      if (m && m > (Number(a.get('alertaIdade')) || 0)) {
        ((novos[a.get('lojaId')] ??= {})[m] ??= []).push(a.get('codigo'));
        lote.update(a.ref, { alertaIdade: m }); if (++n % 400 === 0) { await lote.commit(); lote = db.batch(); }
      }
    }
    for (const [lojaId, marcos] of Object.entries(novos)) for (const [m, cods] of Object.entries(marcos)) {
      lote.create(t.ref.collection('notificacoes').doc(), { para: 'LOJA', lojaId, tipo: Number(m) >= 90 ? 'PRODUTO_PARADO' : 'IDADE_ESTOQUE', texto: `${cods.length} aparelho(s) completaram ${m} dias em estoque: ${cods.slice(0, 8).join(', ')}${cods.length > 8 ? '…' : ''}.`, ref: null, lida: false, em: agora() });
      if (++n % 400 === 0) { await lote.commit(); lote = db.batch(); }
    }
    await lote.commit();
  }
});
