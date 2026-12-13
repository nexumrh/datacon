/**
 * Respostas prontas a mais do SOLUTION (13/12/2026), por categoria. Entram pelo botão "Carregar modelos" e pelo
 * aprendizado diário, sem repetir as que já existem (mesmo atalho ou título). Variáveis: {nome} {atendente}
 * {protocolo} {empresa} {codigoEmpresa} {ordem} {loja} {perfil} {assunto} {prazo} {data} {hora}.
 */
export type ModeloResposta = { titulo: string; atalho: string; texto: string; categoria?: string; etiquetas?: string[]; concluir?: boolean; motivo?: string };

export const CATEGORIAS_RESPOSTA = ['Atendimento', 'Acesso e senha', 'Autenticador', 'Matrícula e cadastro', 'Caixa', 'Nota fiscal', 'Vendas e ordens', 'Estoque e IMEI', 'Minhas Metas', 'Campanhas', 'Lojas e empresa', 'Impressão', 'Sistema lento', 'Mensalidade'] as const;

export const MODELOS_EXTRA: ModeloResposta[] = [
  // Acesso e senha
  { categoria: 'Acesso e senha', titulo: 'Login destravado', atalho: 'destravado', texto: '{nome}, liberamos o seu acesso. Pode entrar de novo agora com a sua matrícula ou o seu CPF e a sua senha. Se não lembrar a senha, use "Esqueci a senha" na tela de entrada.', etiquetas: ['Acesso'] },
  { categoria: 'Acesso e senha', titulo: 'Entrar com matrícula ou CPF', atalho: 'entrar', texto: 'Na tela de entrada, {nome}, você pode usar a sua matrícula ou o seu CPF (só números) e a sua senha de 6 números. O administrador da empresa entra com o CNPJ.', etiquetas: ['Acesso'] },
  { categoria: 'Acesso e senha', titulo: 'Administrador entra com o CNPJ', atalho: 'cnpj', texto: 'O administrador da empresa entra com o CNPJ (só números) e a senha. Na primeira entrada ele troca a senha provisória que chegou no e-mail da contratação.', etiquetas: ['Acesso'] },
  { categoria: 'Acesso e senha', titulo: 'Senha provisória', atalho: 'provisoria', texto: 'A senha provisória chega no e-mail cadastrado, {nome}. Na primeira entrada o sistema pede para você criar a sua senha. Confira também a caixa de spam.', etiquetas: ['Acesso'] },
  { categoria: 'Acesso e senha', titulo: 'Link de senha vencido', atalho: 'linkvencido', texto: 'O link para criar a senha vale por pouco tempo e só uma vez, {nome}. Já pedimos um link novo: ele chega no e-mail do seu cadastro. Use sempre o link mais novo.', etiquetas: ['Acesso'] },
  { categoria: 'Acesso e senha', titulo: 'E-mail não chegou', atalho: 'naochegou', texto: '{nome}, confira a caixa de spam e as abas Promoções e Atualizações. O e-mail sai em nome do DATACON. Se não estiver lá, me confirme o e-mail do seu cadastro (sem precisar mandar senha).', etiquetas: ['Acesso'] },
  { categoria: 'Acesso e senha', titulo: 'Desconectado de todos os aparelhos', atalho: 'desconectado', texto: '{nome}, desconectamos o seu acesso de todos os aparelhos por segurança. Entre de novo só no aparelho que você usa. Se acha que alguém sabe a sua senha, troque a senha depois de entrar.', etiquetas: ['Acesso'] },
  { categoria: 'Acesso e senha', titulo: 'Nunca passar a senha', atalho: 'naosenha', texto: '{nome}, por segurança nunca mande a sua senha nem o código do autenticador no chat, nem para nós. A equipe DATACON nunca pede esses dados.', etiquetas: ['Acesso'] },
  { categoria: 'Acesso e senha', titulo: 'Trocar o e-mail do cadastro', atalho: 'trocaremail', texto: '{nome}, para trocar o e-mail do cadastro mandamos um link único para o e-mail novo. Ele vale por 24 horas e só funciona uma vez. Abra o link e confirme a troca.', etiquetas: ['Acesso'] },
  // Autenticador
  { categoria: 'Autenticador', titulo: 'Código do autenticador não aceita', atalho: 'codigoerrado', texto: 'O código muda a cada 30 segundos, {nome}. Use o código que está na tela na hora e confira se a data e a hora do celular estão no automático (Configurações do celular > Data e hora). Depois tente de novo.', etiquetas: ['Acesso'] },
  { categoria: 'Autenticador', titulo: 'Trocou de celular', atalho: 'novocelular', texto: '{nome}, quem troca de celular precisa de um QR Code novo do Google Authenticator. É só pedir aqui no chat: eu peço o QR Code e o link chega no e-mail que você informar. O link vale por 24 horas.', etiquetas: ['Acesso'] },
  { categoria: 'Autenticador', titulo: 'Como ler o QR Code', atalho: 'lerqr', texto: 'Abra o Google Authenticator, toque no + e em "Ler código QR". Aponte a câmera para o QR Code do e-mail (aberto no computador ou em outro aparelho). Depois digite o código de 6 números que aparecer.', etiquetas: ['Acesso'] },
  // Matrícula e cadastro
  { categoria: 'Matrícula e cadastro', titulo: 'Onde ver a matrícula', atalho: 'matricula', texto: '{nome}, a sua matrícula chega no e-mail do cadastro junto com o link para criar a senha. O administrador da empresa também vê a matrícula em Gerentes e vendedores.', etiquetas: ['Acesso'] },
  { categoria: 'Matrícula e cadastro', titulo: 'Cadastro aguardando ativação', atalho: 'ativacao', texto: 'O seu cadastro está aguardando ativação, {nome}. Abra o link que chegou no seu e-mail para criar a senha. Se o link venceu, avise que mandamos outro.', etiquetas: ['Acesso'] },
  { categoria: 'Matrícula e cadastro', titulo: 'Contratar pelo site', atalho: 'contratar', texto: 'Para contratar o DATACON pelo site basta informar o CNPJ, o nome da empresa, o telefone e o e-mail. A senha provisória chega nesse e-mail e o administrador entra com o CNPJ.' },
  // Caixa
  { categoria: 'Caixa', titulo: 'Caixa ficou aberto', atalho: 'caixaaberto', texto: '{nome}, o caixa que tinha ficado aberto foi fechado pela equipe técnica com o valor que o sistema esperava. O administrador da empresa confere o dinheiro e registra a diferença, se houver. Você já pode abrir um caixa novo.', etiquetas: ['Caixa'] },
  { categoria: 'Caixa', titulo: 'Diferença no fechamento', atalho: 'quebra', texto: 'Quando o valor contado é diferente do esperado, o sistema pede a observação e avisa o administrador, {nome}. Confira sangrias, suprimentos, estornos e o troco do dia antes de fechar.', etiquetas: ['Caixa'] },
  { categoria: 'Caixa', titulo: 'Caixa em outra loja', atalho: 'caixaloja', texto: 'O caixa recebe só as vendas da mesma loja, {nome}. Confira a loja no topo da tela do caixa. Se estiver errada, feche e abra o caixa na loja da venda.', etiquetas: ['Caixa'] },
  { categoria: 'Caixa', titulo: 'Pagamento em mais de uma forma', atalho: 'variasformas', texto: 'Dá para receber a mesma venda em mais de uma forma (por exemplo, parte em dinheiro e parte no cartão), {nome}. Informe cada valor na sua forma até fechar o total da venda.', etiquetas: ['Caixa'] },
  // Nota fiscal
  { categoria: 'Nota fiscal', titulo: 'Nota recusada: NCM', atalho: 'ncm', texto: 'A SEFAZ recusou a nota por causa do NCM, {nome}. Em Configurações → Nota fiscal, preencha o NCM padrão (8 números) de aparelhos, capas, películas e outros, ou corrija o NCM no cadastro do produto. Depois emita a nota de novo pelo caixa.', etiquetas: ['Fiscal'] },
  { categoria: 'Nota fiscal', titulo: 'Nota recusada: CNPJ', atalho: 'notacnpj', texto: 'A nota foi recusada pelo CNPJ do emitente, {nome}. Confira o CNPJ da loja no menu Lojas (abra a loja e toque em Alterar). Com várias lojas, cada uma precisa do seu CNPJ. Depois emita de novo pelo caixa.', etiquetas: ['Fiscal'] },
  { categoria: 'Nota fiscal', titulo: 'Nota recusada: inscrição estadual', atalho: 'notaie', texto: 'A SEFAZ recusou a inscrição estadual, {nome}. A inscrição fica no cadastro da empresa no provedor fiscal (Focus NFe), junto com o certificado. Corrija lá e emita a nota de novo pelo caixa.', etiquetas: ['Fiscal'] },
  { categoria: 'Nota fiscal', titulo: 'Nota recusada: CSC ou certificado', atalho: 'notacsc', texto: 'A nota foi recusada pelo CSC (código de segurança do contribuinte) ou pelo certificado digital A1, {nome}. A empresa confere e atualiza os dois no provedor fiscal (Focus NFe). Depois é só emitir de novo pelo caixa.', etiquetas: ['Fiscal'] },
  { categoria: 'Nota fiscal', titulo: 'Nota em duplicidade', atalho: 'duplicidade', texto: 'A SEFAZ avisou duplicidade: a nota dessa venda já foi recebida, {nome}. Não emita de novo. Confira a nota já emitida na ordem antes de qualquer coisa.', etiquetas: ['Fiscal'] },
  { categoria: 'Nota fiscal', titulo: 'Nota com CPF do cliente', atalho: 'notacpf', texto: 'Se a SEFAZ recusar o CPF do consumidor, {nome}, confira os números ou emita a nota sem CPF. O CPF na nota é opcional para o cliente.', etiquetas: ['Fiscal'] },
  // Vendas e ordens
  { categoria: 'Vendas e ordens', titulo: 'Ordem destravada', atalho: 'ordemok', texto: '{nome}, a ordem {ordem} passou do prazo e foi destravada: os produtos voltaram ao estoque. Se o cliente ainda quer comprar, faça a venda de novo e receba no caixa logo em seguida.', etiquetas: ['Vendas'] },
  { categoria: 'Vendas e ordens', titulo: 'Cancelar pelo suporte técnico', atalho: 'cancelartec', texto: '{nome}, o pedido de cancelamento foi enviado para a equipe técnica. Ela confere, cancela e avisa o vendedor. Você recebe a resposta aqui e no e-mail.', etiquetas: ['Vendas'] },
  { categoria: 'Vendas e ordens', titulo: 'Venda sem pagamento cancelada', atalho: 'semopagamento', texto: 'Por segurança, a venda que fica muito tempo sem pagamento é cancelada sozinha e os produtos voltam ao estoque, {nome}. É só lançar a venda de novo e receber no caixa em seguida.', etiquetas: ['Vendas'] },
  // Estoque e IMEI
  { categoria: 'Estoque e IMEI', titulo: 'Aparelho liberado da reserva', atalho: 'liberado', texto: '{nome}, o aparelho estava preso numa reserva que não valia mais. Já está disponível no estoque: busque pelo IMEI e faça a venda normalmente.', etiquetas: ['Estoque'] },
  { categoria: 'Estoque e IMEI', titulo: 'Onde está o aparelho', atalho: 'ondeesta', texto: 'Procure pelo IMEI em Estoque de aparelhos, {nome}: aparece a loja e a situação do aparelho. Se ele estiver em outra loja, faça a transferência entre lojas.', etiquetas: ['Estoque'] },
  // Minhas Metas
  { categoria: 'Minhas Metas', titulo: 'Como entrar no Minhas Metas', atalho: 'entrarmetas', texto: '{nome}, no Minhas Metas você entra com a sua matrícula ou o seu CPF e a sua senha. O seu acesso é liberado depois que o administrador da empresa envia a equipe e o acesso é aprovado.', etiquetas: ['Metas'] },
  { categoria: 'Minhas Metas', titulo: 'Venda não entrou na meta', atalho: 'naoentrou', texto: 'Só entram na meta as vendas do DATACON que o caixa já deu baixa como recebidas, {nome}. Serviços como pós, controle e fibra não contam. Se a venda já foi recebida, aguarde a próxima atualização.', etiquetas: ['Metas'] },
  { categoria: 'Minhas Metas', titulo: 'Quem define as metas', atalho: 'quemdefine', texto: 'Quem define as metas, os bônus e as campanhas é o administrador da empresa, {nome}. A meta do gerente é a soma das metas dos vendedores da loja dele.', etiquetas: ['Metas'] },
  { categoria: 'Minhas Metas', titulo: 'Liberar a equipe no Minhas Metas', atalho: 'liberarequipe', texto: 'O administrador da empresa abre o menu Minhas Metas, seleciona as pessoas que já estão cadastradas e envia. Depois de aprovado, cada pessoa entra com a matrícula ou o CPF. Cada pessoa precisa de um e-mail real no cadastro.', etiquetas: ['Metas'] },
  // Campanhas
  { categoria: 'Campanhas', titulo: 'Campanha a cada quantidade', atalho: 'campanha', texto: 'Na campanha a cada quantidade, o vendedor ganha o prêmio a cada número de vendas (por exemplo, a cada 3 celulares). No Minhas Metas ele vê quanto já ganhou e quanto falta para o próximo. O pagamento é feito pela empresa.', etiquetas: ['Metas'] },
  { categoria: 'Campanhas', titulo: 'Aviso da campanha', atalho: 'avisocampanha', texto: 'Quando a empresa cria uma campanha, o aviso com a imagem aparece no Minhas Metas até a pessoa tocar em Entendido, {nome}.', etiquetas: ['Metas'] },
  // Lojas e empresa
  { categoria: 'Lojas e empresa', titulo: 'Cadastrar loja', atalho: 'novaloja', texto: 'O administrador cadastra a loja no menu Lojas, com nome, endereço (pelo CEP) e CNPJ. Para alterar depois, abra a loja e toque em Alterar.' },
  { categoria: 'Lojas e empresa', titulo: 'Liberar loja para a pessoa', atalho: 'lojapessoa', texto: 'Para a pessoa ver uma loja, o administrador marca essa loja no cadastro dela em Gerentes e vendedores, {nome}. Depois ela sai e entra de novo.' },
  { categoria: 'Lojas e empresa', titulo: 'Perfil sem permissão', atalho: 'permissao', texto: 'O seu perfil não tem permissão para essa tela, {nome}. Quem libera é o administrador da sua empresa, nas permissões dos perfis. Depois de liberar, saia e entre de novo.' },
  // Impressão
  { categoria: 'Impressão', titulo: 'Comprovante não imprime', atalho: 'imprimir', texto: 'Na janela de impressão, {nome}, escolha a impressora certa, deixe a escala em 100% e o tamanho do papel da sua impressora. Se a impressora não aparecer, confira se está ligada e instalada no computador.' },
  // Sistema lento
  { categoria: 'Sistema lento', titulo: 'Sistema lento', atalho: 'lento', texto: '{nome}, para eu entender: a lentidão é em todas as telas ou só em uma? Acontece em outro aparelho ou outra internet? Me diga também o horário que começou.' },
  { categoria: 'Sistema lento', titulo: 'Versão nova do sistema', atalho: 'versaonova', texto: 'Publicamos uma melhoria, {nome}. Aperte Ctrl + F5 no computador, ou feche e abra o aplicativo no celular, para carregar a versão nova.' },
  // Atendimento
  { categoria: 'Atendimento', titulo: 'Resposta da equipe técnica', atalho: 'respostatec', texto: '{nome}, a equipe técnica respondeu o seu caso (protocolo {protocolo}). A solução também foi para o seu e-mail cadastrado. Pode testar e me contar se resolveu?' },
  { categoria: 'Atendimento', titulo: 'Seguir passo a passo', atalho: 'passoapasso', texto: 'Vou te mandar o passo a passo com as imagens de onde tocar, {nome}. Faça um passo de cada vez e me avise em qual parou, se travar.' },
];

/** Categoria das respostas antigas (sem o campo categoria), pelo atalho. */
export const CATEGORIA_POR_ATALHO: Record<string, string> = {
  detalhes: 'Atendimento', print: 'Atendimento', ordem: 'Vendas e ordens', loja: 'Atendimento', imei: 'Estoque e IMEI', verificando: 'Atendimento', aguarde: 'Atendimento', conseguiu: 'Atendimento', mais: 'Atendimento',
  f5: 'Sistema lento', cache: 'Sistema lento', internet: 'Sistema lento', instalar: 'Sistema lento',
  senha: 'Acesso e senha', esqueci: 'Acesso e senha', bloqueado: 'Acesso e senha', aprovacao: 'Matrícula e cadastro', '2fa': 'Autenticador', usuario: 'Matrícula e cadastro', suspenso: 'Acesso e senha', empresa: 'Lojas e empresa',
  venda: 'Vendas e ordens', orcamento: 'Vendas e ordens', desconto: 'Vendas e ordens', reservado: 'Estoque e IMEI', cancelar: 'Vendas e ordens', troca: 'Vendas e ordens', garantia: 'Vendas e ordens', cliente: 'Vendas e ordens', vendasbloq: 'Vendas e ordens',
  caixa: 'Caixa', abrircaixa: 'Caixa', sangria: 'Caixa', pagamento: 'Caixa', maquininha: 'Caixa', caixafechado: 'Caixa',
  entrada: 'Estoque e IMEI', imeidup: 'Estoque e IMEI', acessorios: 'Estoque e IMEI', transferencia: 'Estoque e IMEI', inventario: 'Estoque e IMEI', etiqueta: 'Impressão', leitor: 'Impressão',
  nota: 'Nota fiscal', metas: 'Minhas Metas', relatorio: 'Lojas e empresa', mensalidade: 'Mensalidade', pago: 'Mensalidade',
  tecnica: 'Atendimento', instabilidade: 'Sistema lento', corrigido: 'Sistema lento', escopo: 'Atendimento', admin: 'Atendimento', resolvido: 'Atendimento', senhaok: 'Acesso e senha', caixaok: 'Caixa', semresposta: 'Atendimento',
  ola: 'Atendimento', obrigado: 'Atendimento', desculpa: 'Atendimento', transferir: 'Atendimento', amanha: 'Atendimento', horario: 'Atendimento', confirmar: 'Atendimento',
  cancelapaga: 'Vendas e ordens', canceladaok: 'Vendas e ordens', estornocaixa: 'Caixa', comprovante: 'Impressão', guiagarantia: 'Vendas e ordens', naoaparece: 'Caixa', romaneio: 'Estoque e IMEI', outraloja: 'Estoque e IMEI', novoacessorio: 'Estoque e IMEI',
  soadmin: 'Matrícula e cadastro', email: 'Matrícula e cadastro', sininho: 'Atendimento', pdfemail: 'Atendimento', avaliar: 'Atendimento', liberadook: 'Acesso e senha', qrcode: 'Autenticador', qrpedido: 'Autenticador', tecnicaok: 'Atendimento',
};

/** Põe a categoria em cada modelo (as antigas pelo atalho). */
export function comCategoria(lista: ModeloResposta[]): ModeloResposta[] {
  return lista.map((m) => ({ ...m, categoria: m.categoria || CATEGORIA_POR_ATALHO[m.atalho] || 'Atendimento' }));
}
