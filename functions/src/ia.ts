/**
 * DATACON Intelligence (item 38).
 *
 * Segurança por construção:
 * - só roda com exigirEmpresa: conta da plataforma (proprietário/suporte) é recusada antes de qualquer consulta;
 * - cada intenção é uma consulta fixa em c.tenantRef (a empresa do token), com a permissão e o escopo de lojas de quem
 *   pergunta — nenhuma consulta recebe empresa, coleção ou filtro livre vindos da pergunta;
 * - só leitura: pedidos de cancelar, excluir, bloquear, pagar etc. são recusados (a IA explica onde fazer).
 *
 * Modelo de linguagem externo é OPCIONAL e duplamente autorizado: a plataforma configura o provedor e cada empresa
 * decide se aceita. Ele só (1) classifica a pergunta entre as intenções acima quando as regras não entendem e
 * (2) reescreve a resposta a partir dos números já calculados — nunca acessa o banco e nunca recebe dados de clientes.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, erro, exigirEmpresa, exigirPermissao, exigirPlataforma, agora, REGIAO, CtxEmpresa } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';
import { pode, Chave } from './lib/perms';
import { cifrar, decifrar } from './lib/cifra';
import { chaveDaPlataforma } from './chaves';
import { interpretar, periodoDe, anterior, Intencao, INTENCOES, SUGESTOES, fmt, Periodo } from './lib/intel';
import { itensValidos, VALIDAS, ABERTAS, diasDoMes, limitesMes, Indicadores, zerados, somarVenda } from './lib/comissoes';
import { variacao, previsaoLinear } from './lib/gestao';
import { calcularPainel } from './gestao';

const DIA = 864e5;
const NOME_FORMA: Record<string, string> = { DINHEIRO: 'Dinheiro', PIX: 'PIX', DEBITO: 'Cartão de débito', CREDITO: 'Cartão de crédito', FINANCIAMENTO: 'Financeiras' };
const r2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;
type Resp = { texto: string; tabela?: { colunas: string[]; linhas: (string | number)[][] }; fatos?: any };

/** Permissão exigida por intenção (além de intelligence.ver). */
const PERM: Partial<Record<Intencao, Chave[]>> = {
  VENDAS_LOJA: ['vendas.ver'], VENDAS_VENDEDOR: ['vendas.ver'], PRODUTOS: ['vendas.ver'], RESUMO: ['vendas.ver'], PREVISAO: ['vendas.ver'],
  METAS: ['metas.ver'], PARADOS: ['estoque.ver'], REPOSICAO: ['estoque.ver'], DIVERGENCIAS: ['estoque.ver'],
  RECEBIDO: ['caixa.ver', 'financeiro.ver'], LUCRO: ['administracao.ver'], PENDENTES: ['protocolos.ver'], ANOMALIAS: ['auditoria.ver'],
};
const temAlguma = (c: CtxEmpresa, l: Chave[]) => l.some((k) => pode(c.papel, k, c.overrides));

// ----------------------------------------------------------------------------------------------- consultas fixas

/** Vendas válidas pagas no período, já no escopo de quem pergunta (todas, lojas autorizadas ou só as próprias). */
async function vendas(c: CtxEmpresa, de: number, ate: number) {
  const s = await c.tenantRef.collection('vendas').where('pagaEm', '>=', de).where('pagaEm', '<=', ate).get();
  return s.docs.map((d) => d.data() as any).filter((v) => VALIDAS.includes(v.status) && (c.escopo === 'todas' || c.lojas.includes(v.lojaId)) && (c.escopo !== 'proprio' || v.vendedorUid === c.uid));
}
const total = (vs: any[]) => r2(vs.reduce((s, v) => s + itensValidos(v).reduce((a, i) => a + i.valor, 0), 0));
const qtdAparelhos = (vs: any[]) => vs.reduce((s, v) => s + itensValidos(v).filter((i) => i.categoria === 'APARELHO').reduce((a, i) => a + i.qtd, 0), 0);
function agrupa(vs: any[], chave: (v: any) => [string, string]) {
  const m: Record<string, { nome: string; total: number; vendas: number; aparelhos: number }> = {};
  for (const v of vs) { const [k, n] = chave(v); m[k] ??= { nome: n, total: 0, vendas: 0, aparelhos: 0 }; m[k].vendas++; m[k].total = r2(m[k].total + total([v])); m[k].aparelhos += qtdAparelhos([v]); }
  return Object.values(m).sort((a, b) => b.total - a.total);
}
const escopoTxt = (c: CtxEmpresa) => (c.escopo === 'todas' ? '' : c.escopo === 'lojas' ? ' (nas suas lojas)' : ' (nas suas vendas)');

async function responder(c: CtxEmpresa, i: Intencao, pergunta: string): Promise<Resp> {
  const t = agora();
  switch (i) {
    case 'AJUDA': return { texto: `Pergunte, por exemplo:\n${SUGESTOES.map((x) => `• ${x}`).join('\n')}\nEu só consulto; não cancelo, não excluo, não bloqueio e não mexo no financeiro.` };
    case 'ACAO_PROIBIDA': return { texto: 'Eu só consulto informações. Cancelar vendas, excluir protocolos, bloquear usuários, aprovar ou mexer no financeiro precisa ser feito por uma pessoa autorizada, na tela do próprio módulo, e fica registrado na auditoria.' };
    case 'OUTRA_EMPRESA': return { texto: `Eu só tenho acesso aos dados da ${c.empresaNome}, e somente ao que o seu perfil permite. Não consulto nem comparo informações de outras empresas.` };

    case 'VENDAS_LOJA': case 'VENDAS_VENDEDOR': case 'PRODUTOS': {
      const p = periodoDe(pergunta, t, /hoje|ontem/.test(pergunta.toLowerCase()) || i === 'VENDAS_LOJA' ? 'HOJE' : 'MES'), vs = await vendas(c, p.de, p.ate);
      if (!vs.length) return { texto: `Nenhuma venda paga ${p.rotulo}${escopoTxt(c)}.` };
      if (i === 'PRODUTOS') {
        const m: Record<string, { qtd: number; total: number }> = {};
        vs.forEach((v) => itensValidos(v).forEach((it) => { const k = it.categoria === 'APARELHO' ? it.descricao.replace(/\s+\d{3,4}\s?GB.*$/i, '').trim() : it.descricao; m[k] ??= { qtd: 0, total: 0 }; m[k].qtd += it.qtd; m[k].total = r2(m[k].total + it.valor); }));
        const l = Object.entries(m).sort((a, b) => b[1].qtd - a[1].qtd).slice(0, 10);
        return { texto: `Mais vendidos ${p.rotulo}${escopoTxt(c)}: ${l.slice(0, 3).map(([n, x]) => `${n} (${x.qtd})`).join(', ')}.`, tabela: { colunas: ['Produto', 'Quantidade', 'Valor'], linhas: l.map(([n, x]) => [n, x.qtd, fmt.brl(x.total)]) }, fatos: { periodo: p.rotulo, produtos: l.map(([n, x]) => ({ produto: n, ...x })) } };
      }
      const g = i === 'VENDAS_LOJA' ? agrupa(vs, (v) => [v.lojaId, v.lojaNome]) : agrupa(vs, (v) => [v.vendedorUid, v.vendedorNome]);
      const top = g[0];
      return { texto: `${i === 'VENDAS_LOJA' ? 'A loja que mais vendeu' : 'Quem mais vendeu'} ${p.rotulo}${escopoTxt(c)} foi ${top.nome}: ${fmt.brl(top.total)} em ${top.vendas} venda(s) e ${top.aparelhos} aparelho(s).${g.length > 1 ? ` Em seguida: ${g.slice(1, 3).map((x) => `${x.nome} (${fmt.brl(x.total)})`).join(', ')}.` : ''}`,
        tabela: { colunas: [i === 'VENDAS_LOJA' ? 'Loja' : 'Vendedor', 'Faturamento', 'Vendas', 'Aparelhos'], linhas: g.slice(0, 15).map((x) => [x.nome, fmt.brl(x.total), x.vendas, x.aparelhos]) }, fatos: { periodo: p.rotulo, ranking: g.slice(0, 10) } };
    }

    case 'RESUMO': {
      const p = periodoDe(pergunta, t, 'HOJE'), a = anterior(p), [v1, v0] = await Promise.all([vendas(c, p.de, p.ate), vendas(c, a.de, a.ate)]);
      const f1 = total(v1), f0 = total(v0), ap1 = qtdAparelhos(v1), ap0 = qtdAparelhos(v0), tk = v1.length ? r2(f1 / v1.length) : 0;
      const top = agrupa(v1, (v) => [v.vendedorUid, v.vendedorNome])[0];
      return { texto: `${p.rotulo[0].toUpperCase() + p.rotulo.slice(1)}${escopoTxt(c)}: ${v1.length} venda(s), ${fmt.brl(f1)} (${fmt.var(variacao(f1, f0))} contra o período anterior de mesma duração), ${ap1} aparelho(s) (${fmt.var(variacao(ap1, ap0))}), ticket médio ${fmt.brl(tk)}.${top ? ` Destaque: ${top.nome} com ${fmt.brl(top.total)}.` : ''}`,
        tabela: { colunas: ['Indicador', p.rotulo, 'Período anterior', 'Variação'], linhas: [['Vendas', v1.length, v0.length, fmt.var(variacao(v1.length, v0.length))], ['Faturamento', fmt.brl(f1), fmt.brl(f0), fmt.var(variacao(f1, f0))], ['Aparelhos', ap1, ap0, fmt.var(variacao(ap1, ap0))]] },
        fatos: { periodo: p.rotulo, vendas: v1.length, faturamento: f1, faturamentoAnterior: f0, aparelhos: ap1, aparelhosAnterior: ap0, ticketMedio: tk } };
    }

    case 'PREVISAO': {
      if (pode(c.papel, 'administracao.ver', c.overrides)) {
        const r: any = await calcularPainel(c, { de: t - 30 * DIA, ate: t }), ev = r.crescimento.evolucao, prev = r.crescimento.previsaoProximoMes;
        const mes = new Date(t - 3 * 3600e3).toISOString().slice(0, 7), dm = diasDoMes(mes, t), feito = ev.find((x: any) => x.mes === mes)?.faturamento || 0, ritmo = dm.passados ? r2((feito / dm.passados) * dm.total) : 0;
        return { texto: `No ritmo atual, o mês deve fechar em cerca de ${fmt.brl(ritmo)} (${fmt.brl(feito)} em ${dm.passados} de ${dm.total} dias).${prev ? ` Pela tendência dos últimos meses, a previsão para o próximo mês é ${fmt.brl(prev.proximo)} (faixa provável de ${fmt.brl(prev.faixa[0])} a ${fmt.brl(prev.faixa[1])}).` : ' Ainda não há 3 meses de histórico para projetar o próximo mês.'} É uma estimativa estatística, não uma garantia.`, fatos: { ritmoMes: ritmo, feitoMes: feito, previsaoProximoMes: prev?.proximo ?? null } };
      }
      const mes = new Date(t - 3 * 3600e3).toISOString().slice(0, 7), { de } = limitesMes(mes), dm = diasDoMes(mes, t), vs = await vendas(c, de, t), f = total(vs), ritmo = dm.passados ? r2((f / dm.passados) * dm.total) : 0;
      const meses: number[] = [];
      for (let k = 3; k >= 1; k--) { const d = new Date(t - 3 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - k); const l = limitesMes(d.toISOString().slice(0, 7)); meses.push(total(await vendas(c, l.de, l.ate))); }
      const prev = previsaoLinear([...meses, ritmo]);
      return { texto: `No ritmo atual${escopoTxt(c)}, o mês deve fechar em cerca de ${fmt.brl(ritmo)} (${fmt.brl(f)} em ${dm.passados} de ${dm.total} dias).${prev ? ` Pela tendência, o próximo mês fica perto de ${fmt.brl(prev.proximo)}.` : ''} É uma estimativa, não uma garantia.`, fatos: { ritmoMes: ritmo, previsao: prev?.proximo ?? null } };
    }

    case 'METAS': return { texto: 'As metas e o bônus ficam no app Minhas Metas da NexumCell: o gerente define as metas de cada loja e as vendas pagas do DATACON entram lá sozinhas de hora em hora. Para ver quem está na frente agora, pergunte “Qual vendedor vendeu mais no mês?”.' };
    case 'PARADOS': {
      const dias = Number(pergunta.match(/(\d{2,3}) dias/)?.[1]) || 60, lim = t - dias * DIA;
      const s = await c.tenantRef.collection('aparelhos').where('status', '==', 'DISPONIVEL').get();
      const l = s.docs.map((d) => d.data() as any).filter((a) => (c.escopo === 'todas' || c.lojas.includes(a.lojaId)) && (a.entradaEm || a.criadoEm || t) <= lim)
        .sort((a, b) => (a.entradaEm || a.criadoEm) - (b.entradaEm || b.criadoEm));
      if (!l.length) return { texto: `Nenhum aparelho disponível há mais de ${dias} dias${escopoTxt(c)}.` };
      const valor = r2(l.reduce((s2, a) => s2 + (Number(a.preco) || 0), 0));
      return { texto: `${l.length} aparelho(s) disponível(is) há mais de ${dias} dias${escopoTxt(c)}, somando ${fmt.brl(valor)} a preço de venda. Os mais antigos: ${l.slice(0, 3).map((a) => `${a.codigo} ${a.marca} ${a.modelo} (${Math.floor((t - (a.entradaEm || a.criadoEm)) / DIA)} dias)`).join('; ')}. Vale considerar campanha ou transferência para outra loja.`,
        tabela: { colunas: ['Código', 'Aparelho', 'Loja', 'Dias em estoque', 'Preço'], linhas: l.slice(0, 50).map((a) => [a.codigo, `${a.marca} ${a.modelo} ${a.capacidade || ''}`.trim(), a.lojaNome || '', Math.floor((t - (a.entradaEm || a.criadoEm)) / DIA), fmt.brl(a.preco)]) }, fatos: { quantidade: l.length, dias, valor } };
    }

    case 'REPOSICAO': {
      const [ac, sd, mv] = await Promise.all([c.tenantRef.collection('acessorios').where('ativo', '==', true).get(), c.tenantRef.collection('saldos').get(),
        c.tenantRef.collection('movimentacoes').where('em', '>=', t - 30 * DIA).get()]);
      const vendido: Record<string, number> = {};
      mv.docs.forEach((m) => { if (m.get('tipo') === 'VENDA' && m.get('itemTipo') === 'ACESSORIO') { const k = `${m.get('lojaId')}_${m.get('itemId')}`; vendido[k] = (vendido[k] || 0) + Math.abs(Number(m.get('qtd')) || 0); } });
      const prod = Object.fromEntries(ac.docs.map((d) => [d.id, d.data() as any]));
      const l = sd.docs.map((d) => d.data() as any).filter((x) => prod[x.acessorioId] && (c.escopo === 'todas' || c.lojas.includes(x.lojaId))).map((x) => {
        const p = prod[x.acessorioId], min = Number(p.estoqueMinimo) || 0, v30 = vendido[`${x.lojaId}_${x.acessorioId}`] || 0, q = Number(x.qtd) || 0;
        const sugestao = Math.max(0, Math.max(min * 2, v30) - q);
        return { codigo: p.codigo, produto: p.descricao || `${p.tipoProduto || ''} ${p.modeloCompativel || ''}`.trim(), lojaId: x.lojaId, saldo: q, minimo: min, vendidos30: v30, sugestao, urgente: q <= min };
      }).filter((x) => (x.urgente && (x.minimo > 0 || x.vendidos30 > 0)) || (x.vendidos30 > 0 && x.saldo < x.vendidos30 / 3)).sort((a, b) => Number(b.urgente) - Number(a.urgente) || b.vendidos30 - a.vendidos30);
      const lojas = Object.fromEntries((await c.tenantRef.collection('lojas').get()).docs.map((d) => [d.id, d.get('nome')]));
      if (!l.length) return { texto: `Nenhum acessório abaixo do mínimo ou acabando pelo ritmo de vendas${escopoTxt(c)}.` };
      return { texto: `${l.length} item(ns) para repor${escopoTxt(c)}. Prioridade: ${l.slice(0, 3).map((x) => `${x.codigo} ${x.produto} em ${lojas[x.lojaId] || x.lojaId} (saldo ${x.saldo}, vendeu ${x.vendidos30} em 30 dias, sugerido ${x.sugestao})`).join('; ')}. A sugestão cobre o maior entre duas vezes o estoque mínimo e as vendas dos últimos 30 dias.`,
        tabela: { colunas: ['Código', 'Produto', 'Loja', 'Saldo', 'Mínimo', 'Vendidos 30 dias', 'Sugestão'], linhas: l.slice(0, 50).map((x) => [x.codigo, x.produto, lojas[x.lojaId] || x.lojaId, x.saldo, x.minimo, x.vendidos30, x.sugestao]) }, fatos: { itens: l.length } };
    }

    case 'DIVERGENCIAS': {
      const [inv, tr] = await Promise.all([c.tenantRef.collection('inventarios').where('finalizadoEm', '>=', t - 30 * DIA).get(), c.tenantRef.collection('transferencias').where('recebidoEm', '>=', t - 30 * DIA).get()]);
      const li = inv.docs.map((d) => d.data() as any).filter((x) => c.escopo === 'todas' || c.lojas.includes(x.lojaId)).filter((x) => { const r = x.resumo || {}; return (r.FALTANTE || 0) + (r.EXCEDENTE || 0) + (r.NAO_ESPERADO || 0) + (r.DANIFICADO || 0) > 0; });
      const lt = tr.docs.map((d) => d.data() as any).filter((x) => (x.divergencias || []).length && (c.escopo === 'todas' || c.lojas.includes(x.origemId) || c.lojas.includes(x.destinoId)));
      if (!li.length && !lt.length) return { texto: `Nenhuma divergência de estoque nos últimos 30 dias${escopoTxt(c)} (inventários e transferências).` };
      return { texto: `Nos últimos 30 dias${escopoTxt(c)}: ${li.length} inventário(s) com diferença e ${lt.length} transferência(s) recebida(s) com divergência.${li[0] ? ` Ex.: inventário ${li[0].codigo} com ${li[0].resumo.FALTANTE || 0} faltante(s) e ${li[0].resumo.EXCEDENTE || 0} excedente(s).` : ''}${lt[0] ? ` Transferência ${lt[0].protocolo}: ${lt[0].divergencias.slice(0, 2).join('; ')}.` : ''}`,
        tabela: { colunas: ['Origem', 'Registro', 'Detalhe'], linhas: [...li.map((x) => ['Inventário', x.codigo, `faltantes ${x.resumo.FALTANTE || 0}, excedentes ${x.resumo.EXCEDENTE || 0}, não esperados ${x.resumo.NAO_ESPERADO || 0}`]), ...lt.map((x) => ['Transferência', x.protocolo, x.divergencias.join('; ')])] }, fatos: { inventarios: li.length, transferencias: lt.length } };
    }

    case 'PENDENTES': {
      const s = await c.tenantRef.collection('vendas').where('status', 'in', ABERTAS).get();
      const l = s.docs.map((d) => d.data() as any).filter((v) => (c.escopo === 'todas' || c.lojas.includes(v.lojaId)) && (c.escopo !== 'proprio' || v.vendedorUid === c.uid)).sort((a, b) => a.criadoEm - b.criadoEm);
      const ROT: Record<string, string> = { AGUARDANDO_PAGAMENTO: 'aguardando pagamento', DESCONTO_PENDENTE: 'desconto para autorizar', RESERVA_VENCIDA: 'reserva vencida' };
      if (!l.length) return { texto: `Nenhum protocolo pendente${escopoTxt(c)}.` };
      const porSit: Record<string, number> = {}; l.forEach((v) => { porSit[v.status] = (porSit[v.status] || 0) + 1; });
      return { texto: `${l.length} protocolo(s) pendente(s)${escopoTxt(c)}: ${Object.entries(porSit).map(([k, n]) => `${n} ${ROT[k] || k}`).join(', ')}. O mais antigo é ${l[0].protocolo}, de ${new Date(l[0].criadoEm - 3 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('/')} (${fmt.brl(l[0].total)}).`,
        tabela: { colunas: ['Protocolo', 'Situação', 'Loja', 'Vendedor', 'Valor', 'Aberto há'], linhas: l.slice(0, 50).map((v) => [v.protocolo, ROT[v.status] || v.status, v.lojaNome, v.vendedorNome, fmt.brl(v.total), `${Math.floor((t - v.criadoEm) / 3600e3)} h`]) }, fatos: { quantidade: l.length, porSituacao: porSit } };
    }

    case 'RECEBIDO': {
      const p = periodoDe(pergunta, t, 'HOJE'), linhas: (string | number)[][] = []; let caixa = 0, titulos = 0;
      if (pode(c.papel, 'caixa.ver', c.overrides)) {
        const s = await c.tenantRef.collection('lancamentosCaixa').where('em', '>=', p.de).where('em', '<=', p.ate).get();
        const porForma: Record<string, number> = {};
        s.docs.map((d) => d.data() as any).filter((x) => x.tipo === 'RECEBIMENTO' && (c.escopo === 'todas' || c.lojas.includes(x.lojaId))).forEach((x) => { porForma[x.forma] = r2((porForma[x.forma] || 0) + (Number(x.valor) || 0) - (Number(x.troco) || 0)); });
        caixa = r2(Object.values(porForma).reduce((a, b) => a + b, 0)); Object.entries(porForma).sort((x, y) => y[1] - x[1]).forEach(([f, v]) => linhas.push([NOME_FORMA[f] || f, fmt.brl(v)]));
        const fin: Record<string, number> = {}; s.docs.map((d) => d.data() as any).filter((x) => x.tipo === 'RECEBIMENTO' && x.forma === 'FINANCIAMENTO' && (c.escopo === 'todas' || c.lojas.includes(x.lojaId))).forEach((x) => { const k = x.parceiro || 'Financeira não informada'; fin[k] = r2((fin[k] || 0) + (Number(x.valor) || 0)); });
        Object.entries(fin).sort((x, y) => y[1] - x[1]).forEach(([f, v]) => linhas.push([`   Financeira ${f}`, fmt.brl(v)]));
      }
      if (pode(c.papel, 'financeiro.ver', c.overrides)) {
        const s = await c.tenantRef.collection('titulos').where('pagoEm', '>=', p.de).where('pagoEm', '<=', p.ate).get();
        s.docs.map((d) => d.data() as any).filter((x) => x.tipo === 'RECEBER' && (c.escopo === 'todas' || !x.lojaId || c.lojas.includes(x.lojaId))).forEach((x) => { titulos = r2(titulos + (Number(x.valorPago) || 0)); });
        linhas.push(['Contas a receber baixadas (cartão, parceiros)', fmt.brl(titulos)]);
      }
      return { texto: `Recebido ${p.rotulo}${escopoTxt(c)}: ${pode(c.papel, 'caixa.ver', c.overrides) ? `${fmt.brl(caixa)} nos caixas` : ''}${pode(c.papel, 'caixa.ver', c.overrides) && pode(c.papel, 'financeiro.ver', c.overrides) ? ' e ' : ''}${pode(c.papel, 'financeiro.ver', c.overrides) ? `${fmt.brl(titulos)} em contas a receber baixadas` : ''}. Venda no cartão entra no caixa pelo valor da venda; o que a adquirente deposita aparece nas contas a receber baixadas.`, tabela: { colunas: ['Origem', 'Valor'], linhas }, fatos: { periodo: p.rotulo, caixa, titulos } };
    }

    case 'LUCRO': {
      const p = periodoDe(pergunta, t, 'MES'), r: any = await calcularPainel(c, { de: p.de, ate: p.ate }), R = r.resultado;
      return { texto: `Resultado estimado ${p.rotulo}: faturamento líquido ${fmt.brl(R.faturamentoLiquido)}, custo das mercadorias ${fmt.brl(R.cmv)}, despesas ${fmt.brl(R.despesas)}, taxas de cartão ${fmt.brl(R.taxasCartao)}, lucro estimado ${fmt.brl(R.lucroEstimado)} (margem ${fmt.pct(R.margemLiquidaPct ?? (R.faturamentoLiquido ? (R.lucroEstimado / R.faturamentoLiquido) * 100 : 0))}).${r.indicadores.itensSemCusto ? ` Atenção: ${r.indicadores.itensSemCusto} item(ns) vendido(s) sem custo cadastrado deixam o lucro maior do que o real.` : ''}`,
        tabela: { colunas: ['Linha', 'Valor'], linhas: [['Faturamento bruto', fmt.brl(R.faturamentoBruto)], ['Devoluções', fmt.brl(R.devolucoes)], ['Faturamento líquido', fmt.brl(R.faturamentoLiquido)], ['Custo das mercadorias', fmt.brl(R.cmv)], ['Margem bruta', fmt.brl(R.margemBruta)], ['Despesas', fmt.brl(R.despesas)], ['Taxas de cartão', fmt.brl(R.taxasCartao)], ['Lucro estimado', fmt.brl(R.lucroEstimado)]] }, fatos: { periodo: p.rotulo, ...R } };
    }

    case 'ANOMALIAS': {
      const s = await c.tenantRef.collection('alertasFraude').where('status', 'in', ['ABERTO', 'EM_ANALISE']).orderBy('criadoEm', 'desc').limit(50).get();
      if (!s.size) return { texto: 'Nenhum alerta de atividade suspeita em aberto. A análise automática roda a cada 30 minutos.' };
      const l = s.docs.map((d) => d.data() as any), altos = l.filter((x) => x.gravidade === 'ALTA').length;
      return { texto: `${l.length} alerta(s) para análise (${altos} de gravidade alta). Mais recente: ${l[0].titulo}. Os alertas não bloqueiam nada sozinhos: abra Prevenção de fraudes para analisar.`,
        tabela: { colunas: ['Alerta', 'Gravidade', 'Detalhe', 'Quando'], linhas: l.map((x) => [x.titulo, x.gravidade, x.detalhe, new Date(x.criadoEm - 3 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')]) }, fatos: { abertos: l.length, altos } };
    }
  }
}

// ----------------------------------------------------------------------------------------------- modelo externo (opcional)

const CFG = db.collection('plataforma').doc('ia');
export async function modelo() {
  const s = await CFG.get();
  if (!s.get('ativo') || !s.get('chave')) return null;
  return { url: String(s.get('url')), modelo: String(s.get('modelo')), chave: decifrar<string>(await chaveDaPlataforma(), s.get('chave')) };
}
/** Modelos de reserva (Groq) quando o configurado foi desativado pelo provedor. */
const RESERVA = ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant', 'meta-llama/llama-4-scout-17b-16e-instruct', 'qwen/qwen3-32b'];
/** Tira o markdown que o modelo costuma mandar (linhas de ====, **negrito**, ## títulos, crases). Respostas em JSON passam como estão. */
export function textoLimpoIA(t: string) {
  const s = String(t || '');
  if (/^\s*(\{|\[|```)/.test(s)) return s;
  return s.replace(/\r/g, '').split('\n').filter((l) => !/^\s*(?:[=\-_*#~]\s*){3,}$/.test(l))
    .map((l) => l.replace(/^\s{0,3}#{1,6}\s+/, '').replace(/^(\s*)[*+]\s+/, '$1- ').replace(/^\s*>\s?/, '')).join('\n')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/__([^_\n]+)__/g, '$1')
    .replace(/(^|[\s(])\*([^*\s][^*\n]*?)\*(?=$|[\s).,;:!?])/gm, '$1$2')
    .replace(/`([^`\n]+)`/g, '$1').replace(/\*\*|={3,}|`{3}/g, '')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
async function chamarModelo(m: { url: string; modelo: string; chave: string }, modeloNome: string, sistema: string, usuario: string, json: boolean, maxTokens = 600) {
  const r = await fetch(m.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${m.chave}` }, signal: AbortSignal.timeout(maxTokens > 600 ? 40000 : 20000),
    body: JSON.stringify({ model: modeloNome, temperature: 0.1, max_tokens: maxTokens, ...(/gpt-oss/.test(modeloNome) ? { reasoning_effort: 'low' } : {}), ...(json ? { response_format: { type: 'json_object' } } : {}), messages: [{ role: 'system', content: sistema }, { role: 'user', content: usuario }] }) });
  if (!r.ok) { const corpo = await r.text().catch(() => ''); const e: any = new Error(`HTTP ${r.status}${corpo ? `: ${corpo.slice(0, 160)}` : ''}`); e.status = r.status; e.corpo = corpo; throw e; }
  const j: any = await r.json(), bruto = String(j.choices?.[0]?.message?.content || ''), txt = json ? bruto : textoLimpoIA(bruto);
  // cortou no limite: termina na última frase completa em vez de deixar a resposta pela metade
  if (j.choices?.[0]?.finish_reason === 'length' && !json) { const k = Math.max(txt.lastIndexOf('.\n'), txt.lastIndexOf('. '), txt.lastIndexOf('.')); return k > txt.length * 0.5 ? txt.slice(0, k + 1) : txt; }
  return txt;
}
/** Provedor da plataforma para uso interno (suporte): vale com a chave salva, mesmo sem oferecer às empresas. */
export async function modeloPlataforma() {
  const s = await CFG.get();
  if (!s.get('chave') || !s.get('url')) return null;
  return { url: String(s.get('url')), modelo: String(s.get('modelo') || 'llama-3.3-70b-versatile'), chave: decifrar<string>(await chaveDaPlataforma(), s.get('chave')) };
}
export async function chat(m: { url: string; modelo: string; chave: string }, sistema: string, usuario: string, json = false, maxTokens = 600) {
  try { return await chamarModelo(m, m.modelo, sistema, usuario, json, maxTokens); }
  catch (e: any) {
    // modelo desativado/inexistente: tenta os de reserva do mesmo provedor
    if (!((e?.status === 400 || e?.status === 404) && /model/i.test(String(e?.corpo || '')))) throw e;
    for (const alt of RESERVA.filter((x) => x !== m.modelo)) { try { return await chamarModelo(m, alt, sistema, usuario, json, maxTokens); } catch { /* próximo */ } }
    throw e;
  }
}
const LISTA = (Object.keys(INTENCOES) as Intencao[]).map((k) => `${k}: ${INTENCOES[k]}`).join('\n');

// ----------------------------------------------------------------------------------------------- funções

export const perguntarIA = chamada('perguntarIA', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'intelligence.ver');
  const pergunta = texto(req.data?.pergunta, 500);
  if (!pergunta) throw erro('invalid-argument', 'Escreva a pergunta.');
  const hora = new Date().toISOString().slice(0, 13), uso = c.tenantRef.collection('iaUso').doc(c.uid);
  const u = await uso.get(), n = u.get('h') === hora ? (Number(u.get('n')) || 0) + 1 : 1;
  if (n > 60) throw erro('resource-exhausted', 'Muitas perguntas nesta hora. Tente de novo em alguns minutos.');
  await uso.set({ h: hora, n });
  const empresa = await c.tenantRef.get(), externa = empresa.get('config.ia.externa') === true;
  const m = externa ? await modelo().catch(() => null) : null;
  let intencao = interpretar(pergunta), via = 'regras';
  if (!intencao && m) {
    try { const j = JSON.parse(await chat(m, `Classifique a pergunta do usuário de um sistema de gestão de lojas de celulares em UMA destas intenções e responda só JSON {"intencao":"CODIGO"} ou {"intencao":null}:\n${LISTA}`, pergunta, true)); if (j.intencao in INTENCOES) { intencao = j.intencao; via = 'modelo'; } } catch { /* segue sem o modelo */ }
  }
  if (!intencao) {
    await c.tenantRef.collection('iaConsultas').add({ uid: c.uid, pergunta, intencao: null, em: agora() });
    return { intencao: null, texto: `Não entendi a pergunta. Tente, por exemplo:\n${SUGESTOES.slice(0, 6).map((x) => `• ${x}`).join('\n')}`, sugestoes: SUGESTOES };
  }
  const exige = PERM[intencao];
  if (exige && !temAlguma(c, exige)) {
    await c.tenantRef.collection('iaConsultas').add({ uid: c.uid, pergunta, intencao, negado: true, em: agora() });
    return { intencao, titulo: INTENCOES[intencao], texto: 'O seu perfil não tem acesso a essa informação. Eu respondo apenas com o que você já pode ver no sistema.' };
  }
  const r = await responder(c, intencao, pergunta);
  let textoFinal = r.texto, redigido = false;
  if (m && r.fatos && !['ACAO_PROIBIDA', 'OUTRA_EMPRESA', 'AJUDA'].includes(intencao)) {
    try {
      const t = await chat(m, 'Você é a DATACON Intelligence. Reescreva a resposta em português do Brasil, clara e curta (até 6 linhas), sem emojis. Use SOMENTE os números e nomes da resposta-base e dos fatos; não invente nada, não arredonde de forma diferente e não acrescente recomendações financeiras. Se algo não estiver nos fatos, não mencione.', `Pergunta: ${pergunta}\nResposta-base: ${r.texto}\nFatos: ${JSON.stringify(r.fatos).slice(0, 6000)}`);
      // proteção contra número inventado: todo valor em reais do texto novo precisa existir na resposta-base
      const vals = (s: string) => (s.match(/R\$\s?[\d.]+,\d{2}/g) || []).map((x) => x.replace(/\s/g, ''));
      if (t.trim() && vals(t).every((v) => vals(r.texto).includes(v))) { textoFinal = t.trim(); redigido = true; }
    } catch { /* fica a resposta-base */ }
  }
  await c.tenantRef.collection('iaConsultas').add({ uid: c.uid, pergunta, intencao, via, redigido, em: agora() });
  return { intencao, titulo: INTENCOES[intencao], texto: textoFinal, tabela: r.tabela || null, fonte: redigido ? 'DATACON + modelo de linguagem' : 'DATACON' };
});

/** A empresa decide se aceita o modelo de linguagem externo (a plataforma só oferece). */
export const salvarConfigIA = chamada('salvarConfigIA', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'configuracoes.alterar');
  const externa = req.data?.externa === true;
  await db.runTransaction(async (tx) => {
    await tx.get(c.tenantRef);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(c.tenantRef, { 'config.ia.externa': externa });
    a.registrar({ operacao: externa ? 'IA: modelo de linguagem externo autorizado' : 'IA: modelo de linguagem externo desligado', uid: c.uid, nome: c.nome, papel: c.papel, depois: { externa } });
    a.fechar();
  });
  return { externa };
});

export const statusIA = chamada('statusIA', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'intelligence.ver');
  const [s, t] = await Promise.all([CFG.get(), c.tenantRef.get()]);
  return { modeloDisponivel: !!(s.get('ativo') && s.get('chave')), provedor: s.get('ativo') ? s.get('nomeProvedor') || null : null, externaAutorizada: t.get('config.ia.externa') === true, sugestoes: SUGESTOES };
});

export const salvarProvedorIA = chamada('salvarProvedorIA', async (req) => {
  const p = await exigirPlataforma(req, ['OWNER']), d = req.data || {}, ativo = d.ativo === true;
  const url = String(d.url || 'https://api.groq.com/openai/v1/chat/completions').trim(), mod = texto(d.modelo, 80) || 'llama-3.3-70b-versatile', chave = String(d.chave || '');
  if (ativo && !/^https:\/\/[^\s/]+\.[^\s]+$/.test(url)) throw erro('invalid-argument', 'Endereço https do provedor (compatível com chat/completions).');
  const ant = await CFG.get();
  if (ativo && !chave && !ant.get('chave')) throw erro('invalid-argument', 'Informe a chave de API do provedor.');
  const k = chave ? await chaveDaPlataforma() : null;
  await db.runTransaction(async (tx) => {
    await tx.get(CFG);
    const aP = await prepararAuditoria(db, tx, 'plataforma');
    tx.set(CFG, { ativo, url, modelo: mod, nomeProvedor: texto(d.nomeProvedor, 60) || new URL(url).hostname, ...(k ? { chave: cifrar(k, chave) } : {}), atualizadoEm: agora(), atualizadoPor: p.nome }, { merge: true });
    aP.registrar({ operacao: ativo ? 'Provedor de IA configurado' : 'Provedor de IA desligado', uid: p.uid, nome: p.nome, papel: p.papel, alvo: url, depois: { ativo, modelo: mod, chaveTrocada: !!chave } });
    aP.fechar();
  });
  return { ok: true };
});

export const statusProvedorIA = chamada('statusProvedorIA', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const s = await CFG.get();
  const aut = await db.collection('tenants').where('config.ia.externa', '==', true).get().then((x) => x.size).catch(() => null);
  return { ativo: !!s.get('ativo'), url: s.get('url') || 'https://api.groq.com/openai/v1/chat/completions', modelo: s.get('modelo') || 'llama-3.3-70b-versatile', nomeProvedor: s.get('nomeProvedor') || '', temChave: !!s.get('chave'),
    atualizadoEm: s.get('atualizadoEm') || null, atualizadoPor: s.get('atualizadoPor') || null, ultimoTeste: s.get('ultimoTeste') || null, empresasAutorizadas: aut };
});

/** Relatório automático: resumo de ontem para o administrador de cada empresa, todo dia às 7h40. */
export const resumoDiario = onSchedule({ schedule: '40 7 * * *', region: REGIAO, timeZone: 'America/Sao_Paulo' }, async () => {
  const ts = await db.collection('tenants').where('situacao', '==', 'ATIVA').get(), t = agora(), p = periodoDe('ontem', t), a = anterior(p);
  for (const e of ts.docs) {
    try {
      const vs = async (de: number, ate: number) => (await e.ref.collection('vendas').where('pagaEm', '>=', de).where('pagaEm', '<=', ate).get()).docs.map((d) => d.data()).filter((v: any) => VALIDAS.includes(v.status));
      const [v1, v0, pend, al] = await Promise.all([vs(p.de, p.ate), vs(a.de, a.ate), e.ref.collection('vendas').where('status', 'in', ABERTAS).get(), e.ref.collection('alertasFraude').where('status', '==', 'ABERTO').get()]);
      if (!v1.length && !pend.size && !al.size) continue;
      const f1 = total(v1), f0 = total(v0), lojas: Record<string, { n: string; v: number }> = {};
      v1.forEach((v: any) => { lojas[v.lojaId] ??= { n: v.lojaNome, v: 0 }; lojas[v.lojaId].v = r2(lojas[v.lojaId].v + total([v])); });
      const top = Object.values(lojas).sort((x, y) => y.v - x.v)[0];
      const ind: Indicadores = v1.reduce((acc: Indicadores, v: any) => somarVenda(acc, v), zerados());
      await e.ref.collection('notificacoes').add({ para: 'ADMIN', tipo: 'RESUMO_DIARIO', lojaId: null, ref: null, lida: false, em: agora(),
        texto: `Resumo de ontem: ${v1.length} venda(s), ${fmt.brl(f1)} (${fmt.var(variacao(f1, f0))} contra anteontem), ${ind.aparelhos} aparelho(s) e ${ind.capas + ind.peliculas + ind.acessorios} acessório(s).${top ? ` Loja destaque: ${top.n} (${fmt.brl(top.v)}).` : ''}${pend.size ? ` ${pend.size} protocolo(s) pendente(s).` : ''}${al.size ? ` ${al.size} alerta(s) de atividade suspeita para analisar.` : ''}` });
    } catch (err) { console.error('resumoDiario', e.id, err); }
  }
});

export type { Periodo };

// ------------------------------------------------------------------ painel do DATACON Intelligence: números do dia e avisos
export const painelIntelligence = chamada('painelIntelligence', async (req) => {
  const c = await exigirEmpresa(req); exigirPermissao(c, 'intelligence.ver');
  const t = agora(), hoje = periodoDe('hoje', t, 'HOJE'), ontem = periodoDe('ontem', t, 'HOJE'), mes = periodoDe('mes', t, 'MES');
  const minhaLoja = (l: string) => c.escopo === 'todas' || c.lojas.includes(l);
  const pv = pode(c.papel, 'vendas.ver', c.overrides);
  const [vh, vo, vm] = pv ? await Promise.all([vendas(c, hoje.de, hoje.ate), vendas(c, ontem.de, ontem.ate), vendas(c, mes.de, mes.ate)]) : [[], [], []];
  const fatH = total(vh), fatO = total(vo), fatM = total(vm);
  const dm = new Date(t - 3 * 3600e3), diasMes = new Date(Date.UTC(dm.getUTCFullYear(), dm.getUTCMonth() + 1, 0)).getUTCDate(), diaHoje = dm.getUTCDate();
  const previsao = diaHoje > 0 ? r2((fatM / diaHoje) * diasMes) : 0;
  const cards: any[] = [], avisos: { tipo: string; texto: string; pergunta?: string }[] = [];
  if (pv) {
    cards.push({ rotulo: 'Faturamento hoje', valor: fmt.brl(fatH), extra: fatO ? `${fatH >= fatO ? '+' : ''}${Math.round(((fatH - fatO) / fatO) * 100)}% vs. ontem` : `${vh.length} venda(s)`, pergunta: 'Como foram as vendas hoje?' });
    cards.push({ rotulo: 'Aparelhos hoje', valor: String(qtdAparelhos(vh)), extra: `${qtdAparelhos(vo)} ontem`, pergunta: 'Quais os produtos mais vendidos hoje?' });
    cards.push({ rotulo: 'Faturamento do mês', valor: fmt.brl(fatM), extra: `previsão ${fmt.brl(previsao)}`, pergunta: 'Qual a previsão de vendas do mês?' });
    const lojasH = agrupa(vh, (v) => [v.lojaId, v.lojaNome]);
    if (lojasH[0]) avisos.push({ tipo: 'ok', texto: `${lojasH[0].nome} lidera hoje com ${fmt.brl(lojasH[0].total)}.`, pergunta: 'Qual loja vendeu mais hoje?' });
    const vend = agrupa(vm, (v) => [v.vendedorUid, v.vendedorNome]);
    if (vend[0]) avisos.push({ tipo: 'info', texto: `${vend[0].nome} é o destaque do mês: ${vend[0].aparelhos} aparelho(s) e ${fmt.brl(vend[0].total)}.`, pergunta: 'Qual vendedor vendeu mais no mês?' });
    if (fatO > 0 && fatH < fatO * 0.6 && dm.getUTCHours() >= 16) avisos.push({ tipo: 'alerta', texto: `O faturamento de hoje está ${Math.round((1 - fatH / fatO) * 100)}% abaixo do de ontem.`, pergunta: 'Compare hoje com ontem' });
  }
  if (pode(c.papel, 'caixa.ver', c.overrides)) {
    const l = (await c.tenantRef.collection('lancamentosCaixa').where('em', '>=', hoje.de).where('em', '<=', hoje.ate).get()).docs.map((d) => d.data() as any).filter((x) => x.tipo === 'RECEBIMENTO' && minhaLoja(x.lojaId));
    const rec = r2(l.reduce((a, x) => a + (Number(x.valor) || 0), 0)), fin = l.filter((x) => x.forma === 'FINANCIAMENTO');
    cards.push({ rotulo: 'Recebido hoje', valor: fmt.brl(rec), extra: fin.length ? `${fin.length} por financeira` : `${l.length} recebimento(s)`, pergunta: 'Quanto foi recebido hoje por forma de pagamento?' });
  }
  if (pode(c.papel, 'protocolos.ver', c.overrides)) {
    const pend = (await c.tenantRef.collection('vendas').where('status', 'in', ['AGUARDANDO_PAGAMENTO', 'DESCONTO_PENDENTE']).get()).docs.map((d) => d.data() as any).filter((v) => minhaLoja(v.lojaId) && (c.escopo !== 'proprio' || v.vendedorUid === c.uid));
    cards.push({ rotulo: 'Aguardando o caixa', valor: String(pend.length), extra: fmt.brl(pend.reduce((a, v) => a + (Number(v.total) || 0), 0)), pergunta: 'Quais protocolos estão pendentes?' });
    const desc = pend.filter((v) => v.status === 'DESCONTO_PENDENTE').length;
    if (desc) avisos.push({ tipo: 'alerta', texto: `${desc} venda(s) esperando autorização de desconto.`, pergunta: 'Quais protocolos estão pendentes?' });
    const velhas = pend.filter((v) => t - (v.criadoEm || t) > 2 * 3600e3).length;
    if (velhas) avisos.push({ tipo: 'alerta', texto: `${velhas} venda(s) esperando o caixa há mais de 2 horas.`, pergunta: 'Quais protocolos estão pendentes?' });
  }
  if (pode(c.papel, 'estoque.ver', c.overrides)) {
    const ap = (await c.tenantRef.collection('aparelhos').where('status', '==', 'DISPONIVEL').limit(5000).get()).docs.map((d) => d.data() as any).filter((a) => minhaLoja(a.lojaId));
    const parados = ap.filter((a) => t - (a.entradaEm || t) > 60 * DIA);
    cards.push({ rotulo: 'Aparelhos em estoque', valor: String(ap.length), extra: `${parados.length} parado(s) há +60 dias`, pergunta: 'Quais aparelhos estão parados?' });
    if (parados.length) avisos.push({ tipo: 'alerta', texto: `${parados.length} aparelho(s) parados há mais de 60 dias (${fmt.brl(parados.reduce((a, x) => a + (Number(x.preco) || 0), 0))} em preço de venda).`, pergunta: 'Quais aparelhos estão parados?' });
    const [acs, sds] = await Promise.all([c.tenantRef.collection('acessorios').where('ativo', '==', true).get(), c.tenantRef.collection('saldos').get()]);
    const saldo: Record<string, number> = {}; sds.docs.forEach((d) => { if (minhaLoja(d.get('lojaId'))) saldo[d.get('acessorioId')] = (saldo[d.get('acessorioId')] || 0) + (Number(d.get('qtd')) || 0); });
    const baixos = acs.docs.filter((a) => (saldo[a.id] || 0) <= (Number(a.get('estoqueMinimo')) || 0)).length;
    if (baixos) avisos.push({ tipo: 'alerta', texto: `${baixos} capa(s), película(s) ou acessório(s) com estoque baixo ou esgotado.`, pergunta: 'Quais produtos precisam de reposição?' });
  }
  if (pode(c.papel, 'auditoria.ver', c.overrides)) {
    const al = (await c.tenantRef.collection('alertasFraude').where('status', 'in', ['ABERTO', 'EM_ANALISE']).get()).size;
    if (al) avisos.push({ tipo: 'alerta', texto: `${al} alerta(s) de prevenção de fraudes para analisar.`, pergunta: 'Existe alguma atividade suspeita?' });
  }
  if (!avisos.length) avisos.push({ tipo: 'ok', texto: 'Nenhum ponto de atenção agora.' });
  return { em: t, cards, avisos };
});

/** Teste do provedor: manda uma pergunta curta e mede o tempo. Usa a chave digitada ou a já salva. */
export const testarProvedorIA = chamada('testarProvedorIA', async (req) => {
  await exigirPlataforma(req, ['OWNER']);
  const d = req.data || {}, salvo = await CFG.get();
  const url = String(d.url || salvo.get('url') || '').trim(), modelo = texto(d.modelo, 80) || salvo.get('modelo') || '';
  const chave = String(d.chave || '') || (salvo.get('chave') ? decifrar<string>(await chaveDaPlataforma(), salvo.get('chave')) : '');
  if (!/^https:\/\//.test(url) || !modelo || !chave) throw erro('invalid-argument', 'Informe o endereço, o modelo e a chave para testar.');
  const ini = Date.now();
  try {
    const r = await chat({ url, modelo, chave }, 'Responda só com a palavra OK.', 'Teste de conexão do DATACON.');
    const res = { ok: true, ms: Date.now() - ini, resposta: r.slice(0, 60), em: agora() };
    await CFG.set({ ultimoTeste: res }, { merge: true }); return res;
  } catch (e: any) {
    const m = String(e?.message || e), msg = /401|403/.test(m) ? 'Chave de API recusada pelo provedor.' : /404/.test(m) ? 'Endereço ou modelo não encontrado no provedor.' : /429/.test(m) ? 'Limite de uso do provedor atingido. Tente mais tarde.' : e?.name === 'TimeoutError' ? 'O provedor não respondeu em 20 segundos.' : m;
    const res = { ok: false, ms: Date.now() - ini, erro: msg, em: agora() };
    await CFG.set({ ultimoTeste: res }, { merge: true }); return res;
  }
});
