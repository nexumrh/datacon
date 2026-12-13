import { PERFIL } from './perfil.js';
const H = Date.now(), MIN = 60e3, HORA = 3600e3, DIA = 864e5;
export const COLECOES = {};
export const DOCS = {};
export const API = {};
// --- empresa e equipe ---
const lojas = [
  { id: 'L1', nome: 'Loja Centro', codigo: 'L01', situacao: 'ATIVA', cidade: 'Foz do Iguaçu', uf: 'PR', cnpj: '12345678000190', telefone: '45999990000', endereco: 'Av. Brasil, 1200 - Centro' },
  { id: 'L2', nome: 'Loja Shopping', codigo: 'L02', situacao: 'ATIVA', cidade: 'Foz do Iguaçu', uf: 'PR', telefone: '45999991111', endereco: 'Av. das Cataratas, 3570 - Shopping' },
];
const membros = [
  { id: 'u-demo', nome: PERFIL.nome, papel: PERFIL.papel || 'ADMIN', lojas: ['L1', 'L2'], status: 'ATIVO', cpf: '12345678909', email: 'demo@exemplo.com.br', matricula: '1001', criadoEm: H - 90 * DIA },
  { id: 'u2', nome: 'Carlos Lima', papel: 'GERENTE', lojas: ['L1'], status: 'ATIVO', email: 'carlos@exemplo.com.br', matricula: '1002', criadoEm: H - 80 * DIA, treinamento: { concluidoEm: H - 2 * DIA } },
  { id: 'u3', nome: 'Ana Souza', papel: 'VENDEDOR', lojas: ['L1'], status: 'ATIVO', email: 'ana@exemplo.com.br', matricula: '1003', criadoEm: H - 60 * DIA, treinamento: { concluidoEm: H - DIA } },
  { id: 'u4', nome: 'Pedro Martins', papel: 'VENDEDOR', lojas: ['L2'], status: 'ATIVO', email: 'pedro@exemplo.com.br', matricula: '1004', criadoEm: H - 30 * DIA },
  { id: 'u5', nome: 'Bruno Costa', papel: 'CAIXA', lojas: ['L1'], status: 'ATIVO', email: 'bruno@exemplo.com.br', matricula: '1005', criadoEm: H - 20 * DIA },
];
COLECOES['tenants/*/lojas'] = lojas;
for (const m of membros) if (m.id !== 'u-demo' && m.nome === PERFIL.nome) m.nome = 'Lucas Ferreira';
COLECOES['tenants/*/membros'] = membros;
DOCS['tenants/*'] = { nome: 'Loja Exemplo Celulares', codigo: '1001', situacao: 'ATIVA', idEmpresa: 'DC-1001', config: { ramo: 'CELULARES', parcelasMax: 12, garantiaDias: 90, descontoMaxVendedor: 5, descontoMaxGerente: 10 }, permissoes: {} };
DOCS['tenants/*/membros/*'] = (c) => { const m = membros.find((x) => x.id === c[3]); if (!m) return null; const { id, ...x } = m; return x; };
API.minhaMatricula = { matricula: '1001' };
API.minhasLojas = { lojas: lojas.map(({ id, nome, codigo }) => ({ id, lojaId: id, tenantId: 'EMP-1', empresa: 'Loja Exemplo Celulares', nome, codigo })) };
API.lojasDaEmpresa = { lojas };
// --- não mostrar a pesquisa de satisfação nem bloqueios na demonstração ---
DOCS['nps/*'] = { nota: 9 };
API.meuBloqueio = { bloqueado: false };
API.status2fa = { ativo: true, metodo: 'TOTP' };
API.minhasEmpresas = { empresas: [{ tid: 'EMP-1', nome: 'Loja Exemplo Celulares', papel: PERFIL.papel || 'ADMIN', codigo: '1001' }] };
API.minhasAtividades = { itens: [] };
// --- estoque ---
const apar = [
  ['Apple', 'iPhone 15', '128 GB', 'Preto', 5299], ['Samsung', 'Galaxy S24', '256 GB', 'Cinza', 4499], ['Motorola', 'Moto G84', '256 GB', 'Azul', 1599],
  ['Xiaomi', 'Redmi Note 13', '256 GB', 'Verde', 1399], ['Samsung', 'Galaxy A55', '128 GB', 'Azul', 2199], ['Apple', 'iPhone 13', '128 GB', 'Branco', 3699],
];
const aparelhos = apar.map(([marca, modelo, capacidade, cor, preco], i) => ({ id: 'ap' + i, codigo: 'APA-00012' + i, marca, modelo, capacidade, cor, preco, imei: '35' + String(1234567890123 + i * 7919).slice(0, 13), lojaId: i % 3 === 2 ? 'L2' : 'L1', lojaNome: i % 3 === 2 ? 'Loja Shopping' : 'Loja Centro', status: i === 4 ? 'RESERVADO' : 'DISPONIVEL', entradaEm: H - (10 + i * 6) * DIA, ultimaMovEm: H - i * DIA, fornecedorNome: 'Distribuidora Sul', documentoEntrada: 'NF 4521' }));
COLECOES['tenants/*/aparelhos'] = aparelhos;
const aces = [['CAPA', 'Capa silicone', 'iPhone 15', 'Preta', 79.9, 14], ['PELICULA', 'Película 3D', 'Galaxy S24', '', 49.9, 22], ['OUTRO', 'Fone Bluetooth JBL', '', 'Preto', 249.9, 3], ['OUTRO', 'Carregador turbo 33W', '', 'Branco', 119.9, 0], ['CAPA', 'Capa anti-impacto', 'Moto G84', 'Transparente', 59.9, 9]];
const acessorios = aces.map(([tipo, descricao, modeloCompativel, cor, preco, q], i) => ({ id: 'ac' + i, codigo: 'ACE-00004' + i, tipo, descricao: modeloCompativel ? `${descricao} ${modeloCompativel}` : descricao, tipoProduto: descricao, modeloCompativel, cor, preco, categoria: tipo === 'OUTRO' ? 'Áudio e energia' : '', estoqueMinimo: 4, situacao: 'ATIVO', ativo: true, q }));
COLECOES['tenants/*/acessorios'] = acessorios.map(({ q, ...a }) => a);
COLECOES['tenants/*/saldos'] = acessorios.flatMap((a) => [{ id: 'L1_' + a.id, lojaId: 'L1', acessorioId: a.id, codigo: a.codigo, tipo: a.tipo, qtd: a.q, atualizadoEm: H - DIA }, { id: 'L2_' + a.id, lojaId: 'L2', acessorioId: a.id, codigo: a.codigo, tipo: a.tipo, qtd: Math.max(0, a.q - 2), atualizadoEm: H - DIA }]);
// --- clientes ---
const clientes = [['Joana Pereira', '***.456.789-**', 3], ['Marcos Oliveira', '***.222.333-**', 1], ['Fernanda Ribeiro', '***.987.654-**', 5], ['Rafael Gomes', '***.111.555-**', 2]].map(([nome, cpfMasc, compras], i) => ({ id: 'cl' + i, nome, cpfMasc, compras, telefoneFinal: '43' + i + '1', ultimaCompraEm: H - (i + 1) * 9 * DIA, criadoEm: H - 120 * DIA }));
COLECOES['tenants/*/clientes'] = clientes;
// --- vendas ---
const vend = (i, st, ap, ac, cli, quem, min) => {
  const a = aparelhos[ap], x = acessorios[ac];
  const itens = [{ itemTipo: 'APARELHO', itemId: a.id, codigo: a.codigo, marca: a.marca.toUpperCase(), descricao: `${a.marca} ${a.modelo} ${a.capacidade} ${a.cor}`, imei: a.imei, qtd: 1, precoUnit: a.preco, desconto: 0, total: a.preco },
    { itemTipo: 'ACESSORIO', itemId: x.id, codigo: x.codigo, descricao: x.descricao, qtd: 1, precoUnit: x.preco, desconto: 0, total: x.preco }];
  const total = Math.round((a.preco + x.preco) * 100) / 100, pago = st === 'PAGA';
  return { id: 'v' + i, protocolo: 'VEN-00031' + i, tipo: st === 'ORCAMENTO' ? 'ORCAMENTO' : 'VENDA', status: st, lojaId: 'L1', lojaNome: 'Loja Centro', vendedorUid: quem[0], vendedorNome: quem[1], vendedorPapel: 'VENDEDOR', gerenteUid: 'u2', gerenteNome: 'Carlos Lima',
    clienteId: clientes[cli].id, clienteNome: clientes[cli].nome, clienteCpfMasc: clientes[cli].cpfMasc, itens, subtotal: total, descontoTotal: 0, descontoPct: 0, total, descontoGeral: 0, descontoAutorizado: st !== 'DESCONTO_PENDENTE',
    pagamentosPrevistos: [{ forma: 'PIX', valor: total, parcelas: 1 }], pagamentos: pago ? [{ id: 'p1', forma: 'PIX', valor: total, parcelas: 1, confirmadoPor: 'Bruno Costa', em: H - min * MIN + 5 * MIN }] : [], valorPago: pago ? total : 0,
    reservado: st === 'AGUARDANDO_PAGAMENTO', reservaAte: H + 40 * MIN, validadeEm: st === 'ORCAMENTO' ? H + 6 * DIA : null, criadoEm: H - min * MIN, atualizadoEm: H - min * MIN, pagaEm: pago ? H - min * MIN + 5 * MIN : null,
    historico: [{ evento: st === 'ORCAMENTO' ? 'Orçamento emitido' : 'Venda registrada', em: H - min * MIN, uid: quem[0], por: quem[1], obs: null }], devolucoes: [] };
};
const ana = ['u3', 'Ana Souza'], pedro = ['u4', 'Pedro Martins'];
const meu = ['u-demo', PERFIL.nome];
COLECOES['tenants/*/vendas'] = [vend(1, 'AGUARDANDO_PAGAMENTO', 0, 0, 0, meu, 12), vend(2, 'PAGA', 2, 4, 1, meu, 95), vend(3, 'ORCAMENTO', 1, 1, 2, meu, 180), vend(4, 'DESCONTO_PENDENTE', 3, 2, 3, pedro, 30), vend(5, 'PAGA', 5, 0, 2, pedro, 60 * 26)];
// --- notificações, campanhas, transferências, movimentações ---
COLECOES['tenants/*/notificacoes'] = [
  { id: 'n1', para: 'LOJA', tipo: 'DESCONTO', texto: 'Pedro Martins pediu autorização de desconto de 8% na venda VEN-000314.', lida: false, em: H - 30 * MIN, lojaId: 'L1' },
  { id: 'n2', para: 'u-demo', tipo: 'VENDA', texto: 'O caixa confirmou o pagamento da venda VEN-000312.', lida: false, em: H - 90 * MIN },
  { id: 'n3', para: 'u-demo', tipo: 'TRANSFERENCIA', texto: 'Transferência TRF-000021 chegou na Loja Centro.', lida: true, em: H - DIA },
];
COLECOES['tenants/*/campanhas'] = [{ id: 'cp1', nome: 'Dezembro premiado', descricao: 'A cada 3 celulares vendidos, R$ 100 de prêmio.', de: H - 12 * DIA, ate: H + 18 * DIA, dataDe: new Date(H - 12 * DIA).toISOString().slice(0, 10), dataAte: new Date(H + 18 * DIA).toISOString().slice(0, 10), status: 'ATIVA', criterio: 'QTD_APARELHOS', premios: [{ posicao: 1, valor: 500, descricao: 'R$ 500 no Pix' }, { posicao: 2, valor: 300, descricao: 'R$ 300 no Pix' }], lojas: [], criadoEm: H - 13 * DIA }];
COLECOES['tenants/*/transferencias'] = [{ id: 't1', protocolo: 'TRF-000021', origemId: 'L2', origemNome: 'Loja Shopping', destinoId: 'L1', destinoNome: 'Loja Centro', status: 'EM_TRANSITO', linhas: [{ tipo: 'APARELHO', id: 'ap2', rotulo: 'APA-000122 · Motorola Moto G84 (Loja Shopping)' }], divergencias: [], atualizadoEm: H - 3 * HORA, criadoEm: H - 3 * HORA, criadoPorNome: 'Carlos Lima' }];
COLECOES['tenants/*/movimentacoes'] = aparelhos.slice(0, 4).map((a, i) => ({ id: 'm' + i, tipo: i === 1 ? 'VENDA' : 'ENTRADA', itemTipo: 'APARELHO', itemId: a.id, codigo: a.codigo, imei: a.imei, descricao: `${a.marca} ${a.modelo}`, lojaId: a.lojaId, qtd: 1, statusAntes: i === 1 ? 'RESERVADO' : null, statusDepois: i === 1 ? 'VENDIDO' : 'DISPONIVEL', documento: 'NF 4521', em: H - (i + 1) * 5 * HORA, porNome: 'Carlos Lima' }));
// --- caixa ---
API.caixaAtual = PERFIL.portal === 'caixa' ? { caixa: { id: 'cx1', lojaId: 'L1', lojaNome: 'Loja Centro', abertoEm: H - 4 * HORA, valorInicial: 150, operadorUid: 'u-demo', operadorNome: PERFIL.nome, status: 'ABERTO' } } : { caixa: null };
API.ranking = (d) => ({ criterio: d.criterio || 'aparelhos', periodo: d.periodo || 'MES', de: Date.now() - 12 * 864e5, ate: Date.now(), classificacao: [{ id: 'u3', nome: 'Ana Souza', posicao: 1, valor: d.criterio === 'faturamento' ? 48210.5 : 14 }, { id: 'u4', nome: 'Pedro Martins', posicao: 2, valor: d.criterio === 'faturamento' ? 30120 : 9 }, { id: 'u5', nome: 'Lucas Ferreira', posicao: 3, valor: d.criterio === 'faturamento' ? 21400 : 6 }, { id: 'u6', nome: 'Carla Dias', posicao: 4, valor: d.criterio === 'faturamento' ? 9800 : 3 }] });
API.statusPremiacaoRanking = { config: { ativo: true, criterio: 'aparelhos', entidade: 'VENDEDOR', premios: [{ posicao: 1, valor: 300, descricao: '' }, { posicao: 2, valor: 150, descricao: '' }, { posicao: 3, valor: 0, descricao: 'Folga no sábado' }] }, podeEditar: true, historico: [], mesAnterior: '2026-11' };
// --- plataforma ---
COLECOES['plataforma/*/empresas'] = [{ id: 'EMP-1', nome: 'Loja Exemplo Celulares', codigo: '1001', idEmpresa: 'DC-1001', situacao: 'ATIVA', plano: 'Profissional', cnpj: '12345678000190', criadoEm: H - 200 * DIA, ramo: 'CELULARES' }, { id: 'EMP-2', nome: 'Moda Bela Roupas', codigo: '1002', idEmpresa: 'DC-1002', situacao: 'ATIVA', plano: 'Essencial', criadoEm: H - 60 * DIA, ramo: 'ROUPAS' }];
COLECOES['plataforma/*/solicitacoes'] = [{ id: 's1', empresa: 'Cell Prime Acessórios', cnpj: '98765432000110', email: 'contato@cellprime.com.br', telefone: '45999998888', ramo: 'CELULARES', status: 'PENDENTE', criadoEm: H - 2 * HORA }];
COLECOES['plataforma/*/planos'] = [{ id: 'pl1', nome: 'Essencial', preco: 149.9, lojas: 1, usuarios: 5, ativo: true, noSite: true }, { id: 'pl2', nome: 'Profissional', preco: 299.9, lojas: 3, usuarios: 20, ativo: true, noSite: true }];
const chamado = (i, st, nome, assunto, min, extra = {}) => ({ id: 'ch' + i, protocolo: '2026121300' + i, status: st, nome, papel: 'VENDEDOR', empresaNome: 'Loja Exemplo Celulares', empresaCodigo: '1001', assunto, criadoEm: H - min * MIN, atualizadoEm: H - min * MIN + 60e3, pedidoAtendenteEm: H - min * MIN, msgs: [{ de: 'cliente', t: assunto, em: H - min * MIN }], ...extra });
COLECOES['suporteChamados'] = [chamado(1, 'HUMANO', 'Ana Souza', 'Não consigo enviar a venda para o caixa', 6), chamado(2, 'HUMANO', 'Carlos Lima', 'Como faço a transferência entre lojas?', 14),
  chamado(3, 'HUMANO', 'Bruno Costa', 'Troquei de e-mail e não recebo o código', 40, { atendente: { uid: 'u-demo', nome: PERFIL.nome }, atendenteUid: 'u-demo', atendenteNome: PERFIL.nome, email: 'bruno@exemplo.com.br',
    msgs: [{ de: 'cliente', t: 'Troquei de e-mail e não recebo o código de acesso.', em: H - 40 * MIN }, { de: 'atendente', t: 'Olá, Bruno! Sou ' + PERFIL.nome + ', do SOLUTION. Vou te ajudar.', em: H - 38 * MIN, nome: PERFIL.nome }] }),
  chamado(4, 'BOT', 'Paula Dias', 'Como imprimo a etiqueta?', 3), chamado(5, 'CONCLUIDO', 'Rafael Melo', 'Dúvida sobre a sangria', 300, { nota: 5 })];
COLECOES['respostasProntas'] = [{ id: 'r1', titulo: 'Saudação', texto: 'Olá! Sou do SOLUTION e vou te ajudar.', categoria: 'Atendimento' }, { id: 'r2', titulo: 'Senha: como trocar', texto: 'Em Minha conta, toque em Trocar senha.', categoria: 'Acesso e senha' }];
COLECOES['chamadosTecnicos'] = [{ id: 'tc1', numero: 'TEC-00018', assunto: 'Cliente não recebe o e-mail de troca de senha', status: 'ABERTO', prioridade: 'ALTA', chamadoId: 'ch3', protocolo: '20261213003', criadoEm: H - 3 * HORA, prazoEm: H + 69 * HORA, abertoPorNome: 'Júlia Ramos', empresaNome: 'Loja Exemplo Celulares', msgs: [{ de: 'atendente', t: 'A pessoa diz que o e-mail não chega. Já conferi o cadastro.', em: H - 3 * HORA }] }];
COLECOES['plataforma/*/usuarios'] = [{ id: 'u-demo', nome: PERFIL.nome, papel: PERFIL.plat || 'SUPORTE', ativo: true, presenca: 'DISPONIVEL', matricula: '9001' }, { id: 'sp2', nome: 'Júlia Ramos', papel: 'SUPORTE', ativo: true, presenca: 'DISPONIVEL', matricula: '9002' }];
COLECOES['baseConhecimento'] = [{ id: 'b1', titulo: 'Como fazer uma venda', categoria: 'Vendas', publicado: true, atualizadoEm: H - 5 * DIA, passos: [] }, { id: 'b2', titulo: 'Como abrir e fechar o caixa', categoria: 'Caixa', publicado: true, atualizadoEm: H - 7 * DIA, passos: [] }];
API.presencaSuporte = { status: 'DISPONIVEL' };

// treinamento: na vitrine ninguém está travado e o menu fica igual ao do sistema (sem o item Treinamento)
API.treinamentoStatus = { papel: PERFIL.papel, exigido: false, vendasLiberadas: true, empresaLiberada: false, liberadoAte: null, modulos: [] };
// pesquisa de satisfação já respondida: não abre por cima das telas do treinamento
DOCS['nps/*'] = { nota: 10 };

// Admin Master > Treinamentos (exemplo)
API.treinamentoPlataforma = { obrigatorio: true, motivo: null, alteradoEm: null, url: 'https://nexumrh.github.io/TREINAMENTO-DATACON/', emailLigado: true,
  cursos: [{ k: 'SOLUTION', nome: 'SOLUTION (central de suporte)', modulos: ['SOLUTION'], equipe: true }, { k: 'TECNICO', nome: 'Suporte técnico', modulos: ['Suporte técnico', 'SOLUTION'], equipe: true }, { k: 'MASTER', nome: 'Admin Master completo', modulos: ['Admin Master', 'Suporte técnico', 'SOLUTION'], equipe: true }, { k: 'VENDEDOR', nome: 'Vendedor', modulos: ['Vendedor', 'Caixa'], equipe: false }, { k: 'GERENTE', nome: 'Gerente', modulos: ['Gerente', 'Caixa', 'Vendedor'], equipe: false }],
  empresasLiberadas: [],
  links: [{ codigo: 'TR-EXEMPLO1', nome: 'Ana Souza', curso: 'VENDEDOR', cursoNome: 'Vendedor', criadoEm: H - DIA, expiraEm: H + 6 * DIA, revogado: false, ultimoAcesso: H - 3600e3, concluidos: 1, total: 2, concluidoEm: null, link: 'https://nexumrh.github.io/TREINAMENTO-DATACON/?codigo=TR-EXEMPLO1', email: 'ana@exemplo.com.br', empresaNome: 'Loja Exemplo', emailEm: H - DIA, emailErro: null }] };
API.treinamentoPessoas = (d) => d && d.tid ? { empresaNome: 'Loja Exemplo', pessoas: [{ id: 'u2', nome: 'Carlos Lima', email: 'carlos@exemplo.com.br', papel: 'GERENTE', curso: 'GERENTE', concluido: false }, { id: 'u3', nome: 'Ana Souza', email: 'ana@exemplo.com.br', papel: 'VENDEDOR', curso: 'VENDEDOR', concluido: false }] }
  : { pessoas: [{ id: 'p1', nome: 'Juliana Prado', email: 'juliana@exemplo.com.br', papel: 'SUPORTE', curso: 'SOLUTION' }, { id: 'p2', nome: 'Marcos Teixeira', email: 'marcos@exemplo.com.br', papel: 'SUPORTE', curso: 'SOLUTION' }] };
API.treinamentoLinkEnviar = (d) => ({ emailLigado: true, resultado: (d.ids || []).map((id, i) => ({ id, nome: id === 'u2' ? 'Carlos Lima' : id === 'u3' ? 'Ana Souza' : 'Juliana Prado', email: 'pessoa@exemplo.com.br', cursoNome: d.tid ? 'Vendedor' : 'SOLUTION (central de suporte)', codigo: 'TR-EXEMPL' + i, senha: 'Exemplo' + i + 'abc', link: 'https://nexumrh.github.io/TREINAMENTO-DATACON/?codigo=TR-EXEMPL' + i, expiraEm: H + 7 * DIA, emailOk: true, emailErro: null })) });
// ficha da pessoa no atendimento do SOLUTION (dados de exemplo)
API.fichaChamado = () => ({
  usuario: { nome: 'Bruno Costa', matricula: '2045', papelNome: 'Vendedor', cpf: '123.***.***-09', telefone: '11988887777', email: 'bruno@exemplo.com.br', status: 'ATIVO', ultimoAcesso: H - 2 * HORA },
  loja: { codigo: 'L01', nome: 'Loja Centro' }, historico: [],
  empresa: { tid: 'EMP-1', nome: 'Loja Exemplo Celulares', codigo: 'EMP-1', situacao: 'ATIVA', lojas: [], bloqueios: [] },
});
// equipe do Minhas Metas no portal do administrador (dados de exemplo)
API.mmEquipe = { auto: false, envioLigado: true, equipe: [
  { uid: 'u2', nome: 'Carlos Lima', papel: 'GERENTE', matricula: '1002', email: 'carlos@exemplo.com.br', lojas: ['Loja Centro'], situacao: 'APROVADO', pedidoEm: H - 2 * DIA, pedidoPor: 'Mariana Alves', aprovadoEm: H - DIA, motivoRecusa: null, senhaCriada: true, ultimoAcesso: H - 3 * HORA },
  { uid: 'u3', nome: 'Ana Souza', papel: 'VENDEDOR', matricula: '2044', email: 'ana@exemplo.com.br', lojas: ['Loja Centro'], situacao: 'PENDENTE', pedidoEm: H - 5 * HORA, pedidoPor: 'Mariana Alves', aprovadoEm: null, motivoRecusa: null, senhaCriada: false, ultimoAcesso: null },
  { uid: 'u4', nome: 'Bruno Costa', papel: 'VENDEDOR', matricula: '2045', email: 'bruno@exemplo.com.br', lojas: ['Loja Centro'], situacao: 'NAO_ENVIADO', pedidoEm: null, pedidoPor: null, aprovadoEm: null, motivoRecusa: null, senhaCriada: false, ultimoAcesso: null },
  { uid: 'u5', nome: 'Paula Reis', papel: 'VENDEDOR', matricula: '2046', email: 'paula@exemplo.com.br', lojas: ['Loja Shopping'], situacao: 'RECUSADO', pedidoEm: H - 3 * DIA, pedidoPor: 'Mariana Alves', aprovadoEm: null, motivoRecusa: 'E-mail de outra pessoa', senhaCriada: false, ultimoAcesso: null },
] };
