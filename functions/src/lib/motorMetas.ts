// @ts-nocheck
/* Motor do Minhas Metas: o MESMO texto do app (nexumrh/metas) e do servidor da NexumCell. Não mude aqui sem mudar nos três. */
export const MOTOR_METAS: any = (function () {
  var PADRAO = {
    LOJA: [{ id: "aparelhos_rs", nome: "Aparelhos", tipo: "rs", fonte: "sis_rs" }, { id: "aparelhos", nome: "Aparelhos (qtd)", tipo: "qtd", fonte: "sis_qtd" }, { id: "peliculas", nome: "Películas", tipo: "qtd", fonte: "manual" }, { id: "capas", nome: "Capas", tipo: "qtd", fonte: "manual" }, { id: "acessorios", nome: "Acessórios", tipo: "rs", fonte: "manual" }, { id: "seguros", nome: "Seguros", tipo: "rs", fonte: "manual" }],
    DC: [{ id: "aparelhos_rs", nome: "Aparelhos", tipo: "rs", fonte: "dc_aparelho" }, { id: "aparelhos", nome: "Aparelhos (qtd)", tipo: "qtd", fonte: "dc_aparelho" }, { id: "seguros", nome: "Seguros", tipo: "rs", fonte: "dc_seguro" }, { id: "peliculas", nome: "Películas", tipo: "qtd", fonte: "dc_pelicula" }, { id: "capas", nome: "Capas", tipo: "qtd", fonte: "dc_capa" }, { id: "acessorios", nome: "Outros acessórios", tipo: "rs", fonte: "dc_acessorio" }],
    NEXUM: [{ id: "vendas_int", nome: "Vendas internas", tipo: "qtd", fonte: "manual" }, { id: "cobranca", nome: "Cobrança recuperada", tipo: "rs", fonte: "manual" }, { id: "atend", nome: "Atendimentos resolvidos", tipo: "qtd", fonte: "manual" }, { id: "preanal", nome: "Pré-análises convertidas", tipo: "qtd", fonte: "manual" }]
  };
  // campo do envio (auto) que cada fonte usa; sis_conv e sat_media sao taxas e tem conta propria
  // 13/12: vendas do DATACON por produto, contadas na baixa do caixa; o tipo da categoria (R$ ou unidades) escolhe o campo
  var DCP = { dc_aparelho: "ap", dc_seguro: "seg", dc_capa: "cap", dc_pelicula: "pel", dc_acessorio: "acs", dc_tudo: "tot" };
  var dcCampo = function (cat) { return DCP[cat.fonte] ? DCP[cat.fonte] + (cat.tipo === "rs" ? "Rs" : "Qtd") : ""; };
  var CAMPO = { sat_bons: "satBons", atend_qtd: "atendidos", sis_qtd: "aparelhos", sis_rs: "faturamento", sis_capas: "capas", sis_pel: "peliculas", sis_acess: "acessorios", sis_fat: "fatTotal" };
  var ehDc = function (e) { return /^dc[A-Z0-9]+_./.test(String(e || "")); };
  var ehMedia = function (cat) { return cat.fonte === "sat_media"; };
  var ehTaxa = function (cat) { return cat.fonte === "sis_conv"; };
  function categorias(plano, planoAnt, escopo) {
    var c = plano && plano.categorias && plano.categorias.length ? plano.categorias : planoAnt && planoAnt.categorias && planoAnt.categorias.length ? planoAnt.categorias : escopo === "nexum" ? PADRAO.NEXUM : ehDc(escopo) ? PADRAO.DC : PADRAO.LOJA;
    return c.map(function (x) { var o = { bonus: [] }; for (var k in x) o[k] = x[k]; return o; });
  }
  // sabado vale 1, 0,5 ou 0; "pas" sao os dias uteis ate hoje (hojeISO no formato AAAA-MM-DD, hora de Brasilia)
  function diasUteis(m, sab, hojeISO) {
    var p = m.split("-").map(Number), y = p[0], mm = p[1], n = new Date(y, mm, 0).getDate(), ini = m + "-01", fim = m + "-" + String(n).padStart(2, "0"), tot = 0, pas = 0;
    for (var d = 1; d <= n; d++) { var w = new Date(y, mm - 1, d).getDay(), v = w === 0 ? 0 : w === 6 ? sab : 1, iso = m + "-" + String(d).padStart(2, "0"); tot += v; if (iso <= hojeISO) pas += v; }
    var diaAt = hojeISO < ini ? 0 : hojeISO > fim ? n : +hojeISO.slice(8, 10);
    return { tot: tot, pas: Math.min(pas, tot), n: n, dia: diaAt };
  }
  function conversao(a) { var v = +(a && a.vendas) || 0, p = +(a && a.perdidas) || 0; return v + p ? v / (v + p) * 100 : 0; }
  // valor de uma pessoa numa fonte automatica; null quando a categoria nao tem fonte automatica (lancamento a mao)
  function valorFonte(cat, a) {
    if (cat.fonte === "sat_media") return +(a && a.satMedia) || 0;
    if (cat.fonte === "sis_conv") return conversao(a);
    if (DCP[cat.fonte]) return +(a && a[dcCampo(cat)]) || 0;
    var k = CAMPO[cat.fonte];
    return k ? +(a && a[k]) || 0 : null;
  }
  function bonusFaixa(cat, p) { var v = 0; (cat.bonus || []).forEach(function (f) { if (p >= +f.pct && +f.valor > v) v = +f.valor; }); return v; }
  // ctx = { escopo, plano, planoAnt, pessoas: [{cpf, cargo}], metas, du, lanc, lancAnt }
  function ehGer(ctx, cpf) { if (ctx.escopo === "nexum") return false; var p = ctx.pessoas.find(function (x) { return x.cpf === cpf; }); return !!p && p.cargo === "GERENTE"; }
  function equipe(ctx) { return ctx.pessoas.filter(function (p) { return p.cargo !== "GERENTE"; }).map(function (p) { return p.cpf; }); }
  function metaP(ctx, cpf, id) { return +(ctx.metas[cpf] && ctx.metas[cpf][id]) || 0; }
  function metaDe(ctx, cpf, id) { return ehGer(ctx, cpf) ? equipe(ctx).reduce(function (s, c) { return s + metaP(ctx, c, id); }, 0) : metaP(ctx, cpf, id); }
  function realizP(ctx, cpf, cat, ant) {
    var pl = (ant ? ctx.planoAnt : ctx.plano) || {}, au = pl.auto && pl.auto[cpf];
    // mes anterior das vendas do DATACON: o mesmo periodo (do dia 1 ate o mesmo ponto do mes), enviado junto como autoAnt
    if (ant && DCP[cat.fonte] && ctx.plano && ctx.plano.autoAnt && ctx.plano.autoAnt[cpf]) au = ctx.plano.autoAnt[cpf];
    var v = valorFonte(cat, au);
    if (v !== null) return v;
    return ((ant ? ctx.lancAnt : ctx.lanc) || []).filter(function (x) { return x.cpf === cpf && x.cat === cat.id; }).reduce(function (s, x) { return s + (cat.tipo === "rs" ? +x.valor || 0 : +x.qtd || 0); }, 0);
  }
  function realiz(ctx, cpf, cat, ant) { return ehGer(ctx, cpf) ? equipe(ctx).reduce(function (s, c) { return s + realizP(ctx, c, cat, ant); }, 0) + realizP(ctx, cpf, cat, ant) : realizP(ctx, cpf, cat, ant); }
  function media(l) { var v = l.filter(function (x) { return x > 0; }); return v.length ? v.reduce(function (s, x) { return s + x; }, 0) / v.length : 0; }
  function indicadorMedia(ctx, cat, cpfs) {
    var real = media(cpfs.map(function (c) { return realizP(ctx, c, cat); })), meta = media(cpfs.map(function (c) { return metaP(ctx, c, cat.id); })), ant = media(cpfs.map(function (c) { return realizP(ctx, c, cat, true); }));
    var at = meta ? real / meta * 100 : 0;
    return { cat: cat, real: real, meta: meta, ant: ant, tend: real, at: at, tp: at, mom: ant ? (real - ant) / ant * 100 : null, gap: Math.max(0, meta - real), nec: 0, qtd: 0 };
  }
  // conversao de um grupo: soma das vendas sobre a soma de vendas e orcamentos perdidos (nao a media das taxas)
  function indicadorTaxa(ctx, cat, cpfs) {
    var grupo = function (ant) {
      var pl = (ant ? ctx.planoAnt : ctx.plano) || {}, au = pl.auto || {}, lista = cpfs.length === 1 && ehGer(ctx, cpfs[0]) ? equipe(ctx).concat(cpfs) : cpfs, v = 0, p = 0;
      lista.forEach(function (c) { var a = au[c] || {}; v += +a.vendas || 0; p += +a.perdidas || 0; });
      return conversao({ vendas: v, perdidas: p });
    };
    var real = grupo(false), ant = grupo(true), meta = cpfs.length === 1 && !ehGer(ctx, cpfs[0]) ? metaP(ctx, cpfs[0], cat.id) : media((cpfs.length === 1 ? equipe(ctx) : cpfs).map(function (c) { return metaP(ctx, c, cat.id); }));
    var at = meta ? real / meta * 100 : 0;
    return { cat: cat, real: real, meta: meta, ant: ant, tend: real, at: at, tp: at, mom: ant ? (real - ant) / ant * 100 : null, gap: Math.max(0, meta - real), nec: 0, qtd: 0 };
  }
  function indicador(ctx, cat, cpfs) {
    if (ehMedia(cat)) return indicadorMedia(ctx, cat, cpfs);
    if (ehTaxa(cat)) return indicadorTaxa(ctx, cat, cpfs);
    var um = cpfs.length === 1, du = ctx.du;
    var real = um ? realiz(ctx, cpfs[0], cat) : cpfs.reduce(function (s, c) { return s + realizP(ctx, c, cat); }, 0);
    var meta = um ? metaDe(ctx, cpfs[0], cat.id) : cpfs.filter(function (c) { return !ehGer(ctx, c); }).reduce(function (s, c) { return s + metaP(ctx, c, cat.id); }, 0);
    var ant = um ? realiz(ctx, cpfs[0], cat, true) : cpfs.reduce(function (s, c) { return s + realizP(ctx, c, cat, true); }, 0);
    var tend = du.pas > 0 ? real / du.pas * du.tot : 0, at = meta ? real / meta * 100 : 0, tp = meta ? tend / meta * 100 : 0, mom = ant ? (real - ant) / ant * 100 : null, gap = Math.max(0, meta - real), rest = Math.max(0, du.tot - du.pas);
    var qtd = cpfs.reduce(function (s, c) { return s + (ctx.lanc || []).filter(function (x) { return x.cpf === c && x.cat === cat.id; }).length; }, 0);
    return { cat: cat, real: real, meta: meta, ant: ant, tend: tend, at: at, tp: tp, mom: mom, gap: gap, nec: rest ? gap / rest : gap, qtd: qtd };
  }
  // resultado de uma pessoa: bonus por faixa (atual e projetado), bonus extra de quem bate todas, pontos do ranking
  function resultadoPessoa(ctx, cats, cpf, extra) {
    var ind = cats.map(function (c) { return indicador(ctx, c, [cpf]); });
    var bAt = ind.reduce(function (s, x) { return s + bonusFaixa(x.cat, x.at); }, 0), bPr = ind.reduce(function (s, x) { return s + bonusFaixa(x.cat, x.tp); }, 0);
    var comMeta = ind.filter(function (x) { return x.meta > 0; }), ex = +(extra && extra.valor) || 0;
    var todasAt = comMeta.length > 0 && comMeta.every(function (x) { return x.at >= 100; }), todasPr = comMeta.length > 0 && comMeta.every(function (x) { return x.tp >= 100; });
    var pontos = comMeta.length ? comMeta.reduce(function (s, x) { return s + Math.min(150, x.at); }, 0) / comMeta.length : 0;
    return { cpf: cpf, ind: ind, bAt: bAt, bPr: bPr, exAt: todasAt ? ex : 0, exPr: todasPr ? ex : 0, nAt: comMeta.filter(function (x) { return x.at >= 100; }).length, nPr: comMeta.filter(function (x) { return x.tp >= 100; }).length, nTot: comMeta.length, pontos: Math.round(pontos * 10) / 10 };
  }
  // ranking pelo percentual atingido de verdade (media das categorias com meta, cada uma limitada a 150%); desempate pelo bonus atual e pelo nome
  function ranking(lista) {
    var l = lista.slice().sort(function (a, b) { return b.pontos - a.pontos || (b.bAt + b.exAt) - (a.bAt + a.exAt) || String(a.nome || "").localeCompare(String(b.nome || "")); });
    var pos = 0, ult = null;
    l.forEach(function (x, i) { var k = x.pontos + "|" + (x.bAt + x.exAt); if (k !== ult) { pos = i + 1; ult = k; } x.posicao = pos; });
    return l;
  }
  // alertas do mes em andamento: tendencia abaixo de 80% ou a necessidade diaria passou do dobro do ritmo de hoje
  function alertas(ctx, r) {
    var du = ctx.du, out = [];
    if (!(du.pas >= Math.max(3, du.tot * 0.25)) || du.pas >= du.tot) return out;
    r.ind.forEach(function (x) {
      if (!(x.meta > 0) || ehMedia(x.cat) || ehTaxa(x.cat) || x.at >= 100) return;
      var ritmo = du.pas > 0 ? x.real / du.pas : 0;
      if (x.tp < 80) out.push({ tipo: "TENDENCIA", categoria: x.cat.nome, catId: x.cat.id, tendenciaPct: Math.round(x.tp), porDia: x.nec });
      else if (x.nec > 2 * ritmo && x.gap > 0) out.push({ tipo: "RITMO", categoria: x.cat.nome, catId: x.cat.id, tendenciaPct: Math.round(x.tp), porDia: x.nec, ritmo: ritmo });
    });
    return out;
  }
  return { PADRAO: PADRAO, CAMPO: CAMPO, DCP: DCP, dcCampo: dcCampo, ehDc: ehDc, ehMedia: ehMedia, ehTaxa: ehTaxa, categorias: categorias, diasUteis: diasUteis, conversao: conversao, valorFonte: valorFonte, bonusFaixa: bonusFaixa, ehGer: ehGer, equipe: equipe, metaP: metaP, metaDe: metaDe, realizP: realizP, realiz: realiz, indicador: indicador, resultadoPessoa: resultadoPessoa, ranking: ranking, alertas: alertas };
})();
