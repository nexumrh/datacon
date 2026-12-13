/**
 * Respostas automáticas do SOLUTION (item 37): base de ajuda sobre o próprio sistema.
 * É uma busca por palavras-chave sobre textos escritos à mão — não inventa nada. Se nenhuma resposta servir,
 * o chamado vai para o atendimento humano.
 */
export interface Artigo { id: string; titulo: string; palavras: string[]; texto: string; substitui?: string | null; imagens?: number }

export const ARTIGOS: Artigo[] = [
  { id: 'login', titulo: 'Não consigo entrar', palavras: ['entrar', 'login', 'logar', 'acesso', 'acessar', 'senha incorreta', 'nao entra', 'bloqueado'],
    texto: '1. Confira se está usando o CPF (só números) ou o e-mail cadastrado.\n2. Use "Esqueci a senha" na tela de entrada para receber o link no e-mail.\n3. Se aparecer "acesso bloqueado" ou "aguardando aprovação", quem libera é o administrador da sua empresa.\n4. Depois de várias tentativas erradas o acesso fica bloqueado por alguns minutos.' },
  { id: 'senha', titulo: 'Esqueci ou quero trocar a senha', palavras: ['senha', 'esqueci', 'trocar senha', 'redefinir', 'nova senha'],
    texto: '1. Na tela de entrada, digite o seu login (administrador: CNPJ da empresa ou e-mail; equipe: CPF ou matrícula) e toque em "Esqueci a senha".\n2. Administrador: abra o link que chega no seu e-mail (vale por 1 hora) e crie a nova senha de 6 números.\n3. Gerente, vendedor e caixa: o administrador da empresa é avisado e gera o seu Link de nova senha em Gerentes e vendedores.\n4. Já dentro do sistema, a troca fica em Segurança.' },
  { id: 'doisfatores', titulo: 'Verificação em duas etapas', palavras: ['duas etapas', '2fa', 'autenticador', 'codigo', 'totp', 'google authenticator'],
    texto: '1. Em Segurança, toque em "Ativar agora" e leia o QR code com o app autenticador.\n2. Digite o código de 6 dígitos para confirmar.\n3. Se perdeu o celular com o autenticador, o administrador da empresa pede a redefinição pelo suporte.' },
  { id: 'cadastro-empresa', titulo: 'Cadastro da empresa', palavras: ['cadastro da empresa', 'cnpj', 'aprovacao da empresa', 'cadastrar empresa', 'empresa pendente'],
    texto: '1. O cadastro da empresa é feito em "Cadastrar minha empresa", na tela de entrada, com o CNPJ e os dados do responsável.\n2. A equipe DATACON analisa e aprova; você recebe a resposta no e-mail.\n3. Depois de aprovada, o administrador cria as lojas e convida gerentes e vendedores.' },
  { id: 'usuarios', titulo: 'Cadastrar gerente ou vendedor', palavras: ['cadastrar vendedor', 'cadastrar gerente', 'novo usuario', 'funcionario', 'convidar', 'aprovar usuario', 'liberar acesso'],
    texto: '1. Em Gerentes e vendedores, toque em "Cadastrar usuário".\n2. Informe nome, CPF, e-mail, papel e lojas.\n3. O cadastro pode ficar aguardando a aprovação do administrador da empresa e a liberação da plataforma DATACON.\n4. Depois de liberada, a pessoa recebe o link para criar a senha.' },
  { id: 'venda', titulo: 'Fazer uma venda', palavras: ['venda', 'vender', 'nova venda', 'ordem', 'pedido', 'orcamento', 'protocolo'],
    texto: '1. Em Vendas, comece a venda e escolha a loja.\n2. Leia o código ou o IMEI do aparelho e dos acessórios.\n3. Escolha o cliente (obrigatório para venda) e as formas de pagamento.\n4. A venda fica aguardando pagamento até o caixa confirmar; o aparelho fica reservado.\n5. Desconto acima do limite precisa de autorização do gerente ou administrador.' },
  { id: 'pagamento', titulo: 'Confirmar pagamento no caixa', palavras: ['pagamento', 'pagar', 'receber', 'pix', 'cartao', 'dinheiro', 'confirmar pagamento', 'nsu', 'txid'],
    texto: '1. O caixa da loja precisa estar aberto por quem vai receber.\n2. Em DATACON CAIXA, abra a venda e escolha a forma.\n3. PIX pede o identificador da transação; cartão pede NSU e bandeira.\n4. Ao quitar, o estoque baixa e a garantia começa a contar.' },
  { id: 'caixa', titulo: 'Abrir e fechar o caixa', palavras: ['caixa', 'abrir caixa', 'fechar caixa', 'sangria', 'suprimento', 'diferenca de caixa'],
    texto: '1. Abra o caixa no início do dia informando o valor em dinheiro.\n2. Sangria e suprimento ficam em Movimentos.\n3. No fechamento, conte o dinheiro e informe os valores; diferença exige justificativa e avisa o administrador.' },
  { id: 'estoque', titulo: 'Entrada de aparelhos e IMEI', palavras: ['estoque', 'entrada', 'imei', 'cadastrar aparelho', 'imei duplicado', 'imei invalido', 'serial'],
    texto: '1. Em Estoque de aparelhos, use "Entrada de aparelhos" e leia o IMEI de cada um.\n2. IMEI inválido ou já cadastrado é recusado.\n3. Cada aparelho ganha código e etiqueta com QR code.\n4. Compras pelo módulo Compras dão entrada sozinhas no recebimento.' },
  { id: 'acessorios', titulo: 'Capas, películas e acessórios', palavras: ['capa', 'pelicula', 'acessorio', 'saldo', 'estoque minimo'],
    texto: '1. Em Estoque de capas, Estoque de películas ou Outros acessórios, cadastre o produto com o estoque mínimo.\n2. A entrada soma no saldo da loja.\n3. Quando o saldo chega no mínimo, a loja é avisada.' },
  { id: 'transferencia', titulo: 'Transferir entre lojas', palavras: ['transferencia', 'transferir', 'outra loja', 'enviar para loja'],
    texto: '1. Em Transferências, escolha origem, destino e os itens.\n2. A loja de destino confere item por item no recebimento.\n3. Falta ou sobra fica registrada como divergência.' },
  { id: 'inventario', titulo: 'Inventário', palavras: ['inventario', 'contagem', 'conferencia', 'divergencia de estoque'],
    texto: '1. Em Inventário, abra a contagem da loja.\n2. Leia todos os aparelhos e conte os acessórios.\n3. Ao finalizar a contagem, as diferenças aparecem; o ajuste do estoque é feito por quem tem permissão e fica na auditoria.' },
  { id: 'etiquetas', titulo: 'Etiquetas e leitor', palavras: ['etiqueta', 'imprimir etiqueta', 'qr code', 'codigo de barras', 'leitor', 'camera'],
    texto: '1. Em Etiquetas, escolha os itens e gere o PDF para imprimir.\n2. O Leitor QR Code usa a câmera do celular; leitor USB funciona como teclado nos campos de código.\n3. Permita o uso da câmera no navegador quando for pedido.' },
  { id: 'devolucao', titulo: 'Troca, devolução e estorno', palavras: ['troca', 'devolucao', 'devolver', 'estorno', 'reembolso', 'arrependimento'],
    texto: '1. Abra a venda e escolha "Troca ou devolução".\n2. Troca gera crédito para uma nova venda.\n3. Devolução com estorno precisa de autorização do administrador; o estorno é pago pelo caixa.' },
  { id: 'cancelamento', titulo: 'Cancelar uma venda', palavras: ['cancelar venda', 'cancelamento', 'cancelar ordem', 'cancelar pedido'],
    texto: '1. O cancelamento de ordens (abertas ou já pagas) é feito só pelo SOLUTION: no chat, toque em "Cancelar uma venda" e informe o número da ordem e o motivo.\n2. Venda já paga: os produtos voltam ao estoque e o valor é devolvido ao cliente em dinheiro, saindo do caixa da loja automaticamente.\n3. Ordem sem pagamento em até 1 hora é cancelada sozinha e os produtos voltam ao estoque.' },
  { id: 'garantia', titulo: 'Garantia e assistência', palavras: ['garantia', 'assistencia', 'defeito', 'conserto', 'reparo', 'tecnica'],
    texto: '1. Em Garantias, consulte pelo IMEI ou protocolo da venda.\n2. "Abrir assistência" registra o defeito, o estado e os acessórios entregues, e gera o termo para o cliente assinar.\n3. Acompanhe as etapas até a entrega; o sistema avisa quando o prazo de 30 dias se aproxima.' },
  { id: 'financeiro', titulo: 'Contas a pagar e receber', palavras: ['financeiro', 'conta a pagar', 'conta a receber', 'boleto', 'despesa', 'titulo', 'vencimento'],
    texto: '1. Em Financeiro, lance as contas com vencimento e categoria.\n2. As vendas no cartão geram as contas a receber sozinhas, com a taxa configurada.\n3. Dê baixa quando pagar ou receber.' },
  { id: 'conciliacao', titulo: 'Conciliação', palavras: ['conciliacao', 'extrato', 'ofx', 'adquirente', 'maquininha', 'csv'],
    texto: '1. Em Conciliação, importe o arquivo da adquirente (CSV) ou o extrato do banco (OFX).\n2. O sistema casa com as contas a receber pelo valor e data.\n3. O que não casar fica para conferência manual.' },
  { id: 'nota', titulo: 'Nota fiscal (NFC-e)', palavras: ['nota fiscal', 'nfce', 'nfc-e', 'nota', 'cupom', 'sefaz', 'rejeicao', 'cnpj de emitente', 'cnpj da loja'],
    texto: '1. O administrador configura o provedor fiscal e os NCMs em Configurações > Nota fiscal.\n2. O CNPJ de cada loja fica no menu Lojas (abra a loja e toque em Alterar). Com uma loja só, a nota usa o CNPJ da empresa.\n3. Depois do pagamento, emita a nota na venda. A mensagem de erro ou da SEFAZ diz o que corrigir; corrija e emita de novo.' },
  { id: 'compras', titulo: 'Pedidos de compra', palavras: ['compra', 'pedido de compra', 'fornecedor', 'receber mercadoria', 'nota do fornecedor'],
    texto: '1. Em Compras, a loja faz o pedido e o administrador aprova.\n2. No recebimento, informe a nota e os IMEIs; o sistema compara pedido, nota e quantidade.\n3. O estoque e as contas a pagar entram sozinhos.' },
  { id: 'metas', titulo: 'Metas, comissões e ranking', palavras: ['meta', 'comissao', 'ranking', 'campanha', 'bonificacao', 'bonus'],
    texto: '1. As metas e o bônus ficam no app Minhas Metas (menu Minhas Metas → Abrir o Minhas Metas). No primeiro acesso, abra o link que chega no seu e-mail e crie a sua senha; depois entre com a matrícula, o CPF ou o e-mail.\n2. O gerente da loja define as metas lá; as vendas pagas do DATACON entram sozinhas de hora em hora.\n3. A comissão é calculada sozinha a cada venda e fica confirmada quando a venda está paga e recebida.\n4. Em Ranking você acompanha o dia, a semana e o mês.' },
  { id: 'relatorios', titulo: 'Relatórios', palavras: ['relatorio', 'exportar', 'planilha', 'excel', 'pdf'],
    texto: '1. Em Relatórios de estoque, escolha o tipo e a loja; os números da empresa ficam em Administração empresarial (só administrador).\n2. As listas podem ser exportadas em planilha (CSV).\n3. Você só vê as lojas e os dados que o seu perfil permite.' },
  { id: 'documentos', titulo: 'Documentos e anexos', palavras: ['documento', 'anexo', 'anexar', 'comprovante', 'arquivo', 'upload'],
    texto: '1. Em Documentos, escolha a categoria e envie PDF ou imagem de até 6 MB.\n2. Você pode ligar o documento a uma venda, pedido, transferência ou fornecedor.\n3. Só quem tem permissão consegue ver e baixar.' },
  { id: 'lento', titulo: 'Sistema lento ou com erro', palavras: ['lento', 'travando', 'erro', 'nao carrega', 'tela branca', 'bug', 'problema tecnico', 'caiu'],
    texto: '1. Atualize a página (Ctrl+F5 no computador).\n2. Confira a internet da loja.\n3. Se o erro continuar, mande aqui o que estava fazendo e a mensagem que apareceu: vamos passar para o atendimento.' },
];

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Artigos que respondem à pergunta, do mais para o menos provável. Expressão de 2+ palavras vale mais. */
export function buscarAjuda(pergunta: string, max = 3, extras: Artigo[] = []): { artigo: Artigo; pontos: number }[] {
  const q = ` ${norm(pergunta)} `;
  const sub = new Set(extras.map((e) => e.substitui).filter(Boolean));
  return [...extras, ...ARTIGOS.filter((a) => !sub.has(a.id))].map((a) => ({ artigo: a, pontos: a.palavras.reduce((p, w) => p + (q.includes(` ${norm(w)} `) || (w.length > 5 && q.includes(norm(w))) ? (w.includes(' ') ? 3 : 2) : 0), 0) + (q.includes(norm(a.titulo)) ? 3 : 0) }))
    .filter((x) => x.pontos >= 2).sort((a, b) => b.pontos - a.pontos).slice(0, max);
}

/** Mensagem da assistente para a primeira pergunta (ou nenhuma, se nada servir). */
export function respostaAutomatica(pergunta: string, extras: Artigo[] = []): { texto: string; artigos: string[] } | null {
  const r = buscarAjuda(pergunta, 3, extras);
  if (!r.length) return null;
  const [p, ...outros] = r;
  return { artigos: r.map((x) => x.artigo.id),
    texto: `${p.artigo.titulo}\n${p.artigo.texto}${outros.length ? `\n\nTalvez ajude também: ${outros.map((x) => x.artigo.titulo).join('; ')}.` : ''}\n\nIsso resolveu? Se não, toque em "Falar com um atendente".` };
}

export const CATEGORIAS_SUPORTE: Record<string, string> = {
  LOGIN: 'Login e acesso', CADASTRO: 'Cadastro', FUNCIONALIDADE: 'Dúvida sobre o sistema', PROBLEMA: 'Problema técnico', CANCELAMENTO: 'Solicitação de cancelamento', OUTRO: 'Outro assunto',
};
