/**
 * Conciliação financeira (item 27): cruza venda, protocolo, pagamento, caixa, banco, adquirente, taxas, parcelas e nota
 * fiscal. Os arquivos da adquirente (CSV) e do banco (OFX) são importados; a integração automática por API substitui a
 * importação quando contratada. Uma venda só fica CONCILIADA com todas as etapas obrigatórias confirmadas.
 */
import { db, erro, exigirEmpresa, exigirPermissao, CtxEmpresa, agora } from './contexto';
import { chamada } from './comum';
import { prepararAuditoria } from './lib/auditoria';
import { texto } from './lib/valida';
import { lerOfx, lerAdquirente, conciliar, PagamentoConc, VendaAdquirente, LinhaExtrato } from './lib/financeiro';

const col = (c: CtxEmpresa, n: string) => c.tenantRef.collection(n);
const DIA = 864e5;

export const importarArquivoConciliacao = chamada('importarArquivoConciliacao', async (req) => {
  const c = await exigirEmpresa(req), tipo = req.data?.tipo === 'BANCO' ? 'BANCO' : 'ADQUIRENTE', conteudo = String(req.data?.conteudo || ''), nome = texto(req.data?.nome, 120);
  exigirPermissao(c, 'financeiro.cadastrar');
  if (conteudo.length > 3_000_000) throw erro('invalid-argument', 'Arquivo grande demais (máximo 3 MB). Divida por período.');
  const linhas: any[] = tipo === 'BANCO' ? lerOfx(conteudo) : lerAdquirente(conteudo);
  if (!linhas.length) throw erro('invalid-argument', tipo === 'BANCO' ? 'Nenhum lançamento encontrado: envie o extrato em OFX.' : 'Nenhuma venda encontrada: o CSV precisa das colunas data, nsu, autorizacao, valor_bruto, taxa, valor_liquido, parcelas e bandeira.');
  const ref = col(c, 'importacoes').doc(), datas = linhas.map((l) => l.data);
  for (let i = 0; i < linhas.length; i += 400) {
    const b = db.batch();
    linhas.slice(i, i + 400).forEach((l, k) => b.set(ref.collection('linhas').doc(String(i + k).padStart(6, '0')), { ...l, tipo }));
    await b.commit();
  }
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.create(ref, { tipo, nome, linhas: linhas.length, de: Math.min(...datas), ate: Math.max(...datas), por: c.nome, uid: c.uid, em: agora() });
    a.registrar({ operacao: `Arquivo de conciliação importado (${tipo === 'BANCO' ? 'banco' : 'adquirente'})`, uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, depois: { nome, linhas: linhas.length } });
    a.fechar();
  });
  return { id: ref.id, linhas: linhas.length };
});

/** Executa o cruzamento do período e atualiza a situação de conciliação de cada venda. */
export const executarConciliacao = chamada('executarConciliacao', async (req) => {
  const c = await exigirEmpresa(req);
  exigirPermissao(c, 'financeiro.alterar');
  const de = Number(req.data?.de) || agora() - 30 * DIA, ate = Number(req.data?.ate) || agora();
  const vendas = (await col(c, 'vendas').where('pagaEm', '>=', de).where('pagaEm', '<=', ate).get()).docs;
  const imps = (await col(c, 'importacoes').where('ate', '>=', de - 3 * DIA).get()).docs.filter((i) => i.get('de') <= ate + 35 * DIA);
  const adq: VendaAdquirente[] = [], ext: LinhaExtrato[] = [];
  for (const i of imps) (await i.ref.collection('linhas').get()).docs.forEach((l) => (i.get('tipo') === 'BANCO' ? ext : adq).push(l.data() as any));
  const pagamentos: PagamentoConc[] = [];
  for (const v of vendas) for (const p of v.get('pagamentos') || []) if (['DEBITO', 'CREDITO', 'PIX'].includes(p.forma) && !p.conciliadoManual) pagamentos.push({ chave: `${v.id}#${p.id}`, forma: p.forma, valor: p.valor, em: p.em, nsu: p.nsu, autorizacao: p.autorizacao, txid: p.txid });
  const r = conciliar(pagamentos, adq, ext), porChave = Object.fromEntries(r.resultados.map((x) => [x.chave, x]));
  const fiscalAtivo = Boolean((await c.tenantRef.get()).get('config.fiscal.habilitado'));
  const caixasFechados = new Set((await col(c, 'caixas').where('status', '==', 'FECHADO').where('fechadoEm', '>=', de - DIA).get()).docs.map((x) => x.id));
  const recebFin = new Set((await col(c, 'titulos').where('origem', '==', 'FINANCIAMENTO').where('status', '==', 'RECEBIDO').get()).docs.map((t) => `${t.get('vendaId')}#${t.get('pagamentoId')}`));
  let conciliadas = 0, pendentes = 0;
  for (let i = 0; i < vendas.length; i += 200) {
    const b = db.batch();
    for (const v of vendas.slice(i, i + 200)) {
      const etapas: Record<string, string> = { venda: v.get('status') === 'PAGA' || String(v.get('status')).startsWith('DEVOLVIDA') ? 'OK' : 'PENDENTE' };
      const pags = (v.get('pagamentos') || []).map((p: any) => {
        const k = `${v.id}#${p.id}`, x = porChave[k];
        let sit = p.conciliadoManual ? 'CONCILIADO' : 'PENDENTE', det = '';
        if (p.forma === 'DINHEIRO') sit = caixasFechados.has(p.caixaId) ? 'CONCILIADO' : 'PENDENTE', det = sit === 'PENDENTE' ? 'Caixa ainda não fechado' : '';
        else if (p.forma === 'FINANCIAMENTO') sit = recebFin.has(k) ? 'CONCILIADO' : 'PENDENTE', det = sit === 'PENDENTE' ? 'Repasse do parceiro não recebido' : '';
        else if (p.forma === 'CREDITO_TROCA' || p.forma === 'CASHBACK') sit = 'CONCILIADO';
        else if (x && !p.conciliadoManual) { sit = x.situacao; det = x.detalhe || ''; }
        return { ...p, conciliado: sit === 'CONCILIADO', conciliacao: { situacao: sit, detalhe: det || null, origem: x?.origem || null, taxaReal: x?.taxa ?? null, liquidoReal: x?.liquido ?? null, em: agora() } };
      });
      etapas.pagamentos = pags.every((p: any) => p.conciliado) ? 'OK' : 'PENDENTE';
      etapas.caixa = pags.filter((p: any) => p.caixaId).every((p: any) => caixasFechados.has(p.caixaId)) ? 'OK' : 'PENDENTE';
      etapas.notaFiscal = !fiscalAtivo ? 'NAO_APLICAVEL' : v.get('notaFiscal.status') === 'AUTORIZADA' ? 'OK' : 'PENDENTE';
      const ok = Object.values(etapas).every((e) => e === 'OK' || e === 'NAO_APLICAVEL');
      ok ? conciliadas++ : pendentes++;
      b.update(v.ref, { pagamentos: pags, conciliacao: { situacao: ok ? 'CONCILIADA' : 'PENDENTE', etapas, em: agora() } });
    }
    await b.commit();
  }
  const ref = col(c, 'conciliacoes').doc();
  await db.runTransaction(async (tx) => {
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.create(ref, { de, ate, vendas: vendas.length, conciliadas, pendentes, resultados: r.resultados.slice(0, 2000), duplicados: r.duplicados, semVenda: r.semVenda.slice(0, 500), arquivos: imps.map((i) => i.get('nome')), por: c.nome, em: agora() });
    a.registrar({ operacao: 'Conciliação executada', uid: c.uid, nome: c.nome, papel: c.papel, alvo: ref.id, depois: { vendas: vendas.length, conciliadas, pendentes, duplicados: r.duplicados.length, semVenda: r.semVenda.length } });
    a.fechar();
  });
  return { id: ref.id, vendas: vendas.length, conciliadas, pendentes, duplicados: r.duplicados, semVenda: r.semVenda.length };
});

/** Confirmação humana de uma sugestão (PIX achado só por valor e data) ou baixa manual justificada. */
export const confirmarConciliacao = chamada('confirmarConciliacao', async (req) => {
  const c = await exigirEmpresa(req), just = texto(req.data?.justificativa, 300);
  exigirPermissao(c, 'financeiro.aprovar');
  if (just.length < 5) throw erro('invalid-argument', 'Informe a justificativa (ex.: conferido no extrato do dia).');
  await db.runTransaction(async (tx) => {
    const ref = col(c, 'vendas').doc(String(req.data?.vendaId || '')), v = await tx.get(ref);
    if (!v.exists) throw erro('not-found', 'Venda não encontrada.');
    const pags = (v.get('pagamentos') || []).map((p: any) => p.id === String(req.data?.pagamentoId) ? { ...p, conciliado: true, conciliadoManual: { por: c.nome, uid: c.uid, em: agora(), justificativa: just } } : p);
    const a = await prepararAuditoria(db, tx, `tenants/${c.tid}`);
    tx.update(ref, { pagamentos: pags });
    a.registrar({ operacao: 'Pagamento conciliado manualmente', uid: c.uid, nome: c.nome, papel: c.papel, loja: v.get('lojaId'), alvo: v.get('protocolo'), protocolo: v.get('protocolo'), motivo: just });
    a.fechar();
  });
  return { ok: true };
});
