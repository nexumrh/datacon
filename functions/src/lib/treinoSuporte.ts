/**
 * Treinamento da equipe do SOLUTION (portal suporte-datacon). Mesmo conteúdo no navegador e no servidor
 * (o servidor corrige o teste). Nota mínima: 75%.
 */
export interface ModuloTreino { id: string; titulo: string; min: number; secoes: { t: string; texto: string }[]; quiz: { p: string; op: string[]; c: number }[] }
export const NOTA_MINIMA = 75;

export const MODULOS_SUPORTE: ModuloTreino[] = [
  {
    id: 'st1', titulo: '1. O portal do suporte e a fila', min: 6,
    secoes: [
      { t: 'Para que serve o portal', texto: 'O SOLUTION atende administradores, gerentes, vendedores e operadores de caixa de todas as empresas que usam o DATACON. Tudo chega pelo chat do sistema: primeiro o assistente responde pela base de conhecimento; quando ele não resolve, o chamado vem para a equipe.' },
      { t: 'As filas', texto: 'Caixa de entrada: chamados esperando um atendente, do mais antigo para o mais novo. Meus atendimentos: os que estão com você. Todos em atendimento: a visão da equipe inteira. Com o assistente: conversas que ainda não pediram atendente. Concluídos: o histórico.' },
      { t: 'Presença e distribuição', texto: 'No rodapé do menu fica a sua presença: Disponível, Em pausa ou Offline. Com a distribuição automática ligada, o chamado novo vai para quem está Disponível e tem menos atendimentos abertos. Vai almoçar ou sair? Troque para Em pausa ou Offline: assim ninguém fica esperando por você.' },
      { t: 'Prazos', texto: 'Cada chamado mostra há quanto tempo a pessoa espera. Amarelo: perto do prazo. Vermelho: prazo estourado. Se você estiver em pausa ou offline e o prazo estourar, o chamado passa sozinho para outra pessoa. Com o dobro do prazo sem resposta, também passa.' },
    ],
    quiz: [
      { p: 'Você vai almoçar. O que fazer?', op: ['Fechar o navegador', 'Trocar a presença para Em pausa', 'Deixar Disponível'], c: 1 },
      { p: 'Onde ficam os chamados esperando um atendente?', op: ['Caixa de entrada', 'Concluídos', 'Com o assistente'], c: 0 },
      { p: 'O chamado ficou vermelho. O que significa?', op: ['A pessoa está irritada', 'O prazo de resposta estourou', 'O chamado foi cancelado'], c: 1 },
      { p: 'Quem recebe o chamado novo na distribuição automática?', op: ['Sempre a mesma pessoa', 'Quem está Disponível e com menos atendimentos', 'Quem está offline'], c: 1 },
    ],
  },
  {
    id: 'st2', titulo: '2. Atendimento padrão DATACON', min: 8,
    secoes: [
      { t: 'Assumir e saudar', texto: 'Ao assumir (ou responder pela primeira vez), a saudação com o seu nome e a sua matrícula vai sozinha. Não repita a saudação: vá direto ao assunto, mostrando que leu o que a pessoa escreveu.' },
      { t: 'Tom', texto: 'Educado, direto e em frases curtas. Passo a passo numerado quando for instrução. Nunca peça a senha da pessoa. Nunca prometa prazo que não depende de você nem devolução de dinheiro. Se a pessoa estiver irritada, reconheça o problema antes de explicar.' },
      { t: 'Respostas prontas, macros e artigos', texto: 'Use as respostas prontas (digite / no campo para buscar pelo atalho) e os artigos da base. Macros fazem várias coisas de uma vez: mandam a mensagem, colocam etiquetas e podem concluir. Revise sempre antes de enviar.' },
      { t: 'Encerramento automático', texto: 'Depois que você responde, a pessoa tem alguns minutos (3, no padrão) para responder. Se não responder, o atendimento é encerrado sozinho com a pesquisa de satisfação, e ela precisa abrir um novo chat. Por isso, termine cada resposta com uma pergunta clara ("Deu certo?") e só mande a resposta quando ela estiver completa.' },
      { t: 'Concluir', texto: 'Ao concluir, escolha o motivo do atendimento. Ele mostra para a empresa o que mais gera chamado e o que precisa melhorar no sistema.' },
    ],
    quiz: [
      { p: 'A saudação com nome e matrícula:', op: ['Você digita toda vez', 'Vai sozinha quando você assume ou responde', 'Não existe'], c: 1 },
      { p: 'A pessoa pede para você entrar na conta dela e manda a senha. O que fazer?', op: ['Usar a senha', 'Não usar a senha e orientar a trocá-la; use o acesso autorizado quando precisar', 'Guardar a senha para depois'], c: 1 },
      { p: 'Para a conversa não ser encerrada antes da hora, você deve:', op: ['Mandar várias mensagens soltas', 'Mandar a resposta completa e terminar com uma pergunta clara', 'Não responder'], c: 1 },
      { p: 'Ao concluir o atendimento é obrigatório:', op: ['Escolher o motivo', 'Mandar print', 'Transferir'], c: 0 },
    ],
  },
  {
    id: 'st3', titulo: '3. Ficha, LGPD e ações administrativas', min: 7,
    secoes: [
      { t: 'A ficha', texto: 'À direita fica a ficha: nome completo, matrícula, perfil, CPF, telefone e e-mail de quem abriu o chamado, a empresa, a loja e as mensalidades. Cada vez que a ficha é aberta, fica registrado na auditoria da plataforma e da empresa. Use os dados só para o atendimento.' },
      { t: 'Dados de clientes das lojas', texto: 'Não peça CPF nem telefone de clientes da loja no chat. Para ver dados da empresa, use os Acessos autorizados, que a própria empresa libera por prazo.' },
      { t: 'Ações', texto: 'Bloquear vendas, suspender loja, suspender usuário e suspender empresa exigem motivo e avisam o administrador da empresa. Use para falta de pagamento, fraude ou pedido da empresa. O que o suporte suspende, a empresa não reativa sozinha.' },
      { t: 'Mensalidades', texto: 'A régua de cobrança avisa, bloqueia as vendas e suspende sozinha quando há atraso. Ao registrar o pagamento (Dar baixa), o que a régua bloqueou é liberado na hora. Use "Cobrar no WhatsApp" para mandar a mensagem pronta ao responsável.' },
    ],
    quiz: [
      { p: 'Quem vê que você abriu a ficha do usuário?', op: ['Ninguém', 'Fica registrado na auditoria da plataforma e da empresa', 'Só o usuário'], c: 1 },
      { p: 'A empresa pagou a mensalidade atrasada. O que fazer?', op: ['Dar baixa na cobrança: o bloqueio automático é liberado', 'Esperar o mês seguinte', 'Apagar a empresa'], c: 0 },
      { p: 'Para suspender um usuário é preciso:', op: ['Nada', 'Informar o motivo', 'A senha do usuário'], c: 1 },
      { p: 'Pode pedir o CPF de um cliente da loja no chat?', op: ['Sim, sempre', 'Não', 'Só se o cliente deixar'], c: 1 },
    ],
  },
  {
    id: 'st4', titulo: '4. Problemas comuns do DATACON', min: 8,
    secoes: [
      { t: 'Acesso', texto: 'Administrador entra com o CNPJ da empresa (ou e-mail, CPF, matrícula). Vendedor, gerente e caixa entram com o CPF ou a matrícula. Esqueceu a senha: o administrador da empresa gera o Link de nova senha em Gerentes e vendedores. Administrador: "Esqueci a senha" com o CNPJ ou o e-mail. Quem ativou o autenticador precisa do código. Acesso bloqueado: confira na ficha se foi a empresa ou o suporte.' },
      { t: 'Caixa', texto: 'O caixa abre com o CPF da pessoa e a senha do caixa (padrão datacon123, ou a definida pelo administrador). No primeiro acesso do computador pede o código da empresa (ex.: 1001). O caixa só recebe vendas: quem lança a venda é o vendedor. Comprovante ou NFC-e saem sozinhos depois do recebimento.' },
      { t: 'Venda', texto: '"Loja inválida": a pessoa não está ligada à loja ou a loja está inativa/suspensa. Desconto acima do limite pede autorização do gerente. Venda bloqueada: confira se as vendas da empresa estão bloqueadas (falta de pagamento).' },
      { t: 'Impressora e nota fiscal', texto: 'Etiqueta cortada: ajuste o tamanho do papel e a margem 0 nas preferências da impressora. NFC-e rejeitada: a mensagem da SEFAZ diz o motivo (normalmente cadastro do produto ou do cliente). Loja sem CNPJ: o administrador preenche o CNPJ no menu Lojas (Alterar); com uma loja só, vale o CNPJ da empresa. NCM faltando: Configurações > Nota fiscal. Erro de cadastro não se resolve com Ctrl+F5. Lentidão geral da SEFAZ: atualize o Status do sistema.' },
      { t: 'Minhas Metas', texto: 'As metas ficam no app Minhas Metas da NexumCell. No primeiro acesso a pessoa cria a senha pelo link que chega no e-mail (não existe senha padrão). As vendas pagas do DATACON vão para lá de hora em hora.' },
    ],
    quiz: [
      { p: 'Qual a senha padrão do caixa?', op: ['123456', 'datacon123', 'A senha do vendedor'], c: 1 },
      { p: 'Vendedor diz "Loja inválida" ao vender. Primeira coisa a conferir:', op: ['Se ele está ligado à loja e se a loja está ativa', 'A impressora', 'O Minhas Metas'], c: 0 },
      { p: 'O caixa lança produtos?', op: ['Sim', 'Não: só recebe as vendas lançadas pelos vendedores', 'Só aos sábados'], c: 1 },
      { p: 'Onde ficam as metas e comissões?', op: ['No app Minhas Metas', 'No caixa', 'Na nota fiscal'], c: 0 },
    ],
  },
  {
    id: 'st5', titulo: '5. Equipe técnica, problema geral e horário', min: 5,
    secoes: [
      { t: 'Equipe técnica', texto: 'Não sabe responder? Abra um chamado técnico pelo botão da chave inglesa na conversa. Ele vai para o Admin Master com o protocolo vinculado. Avise a pessoa que encaminhou e volte quando tiver a resposta.' },
      { t: 'Problema geral', texto: 'Quando chegam vários chamados parecidos em pouco tempo, aparece a faixa vermelha "Possível problema geral". Confira, atualize o Status do sistema e use "Responder todos": a mesma mensagem vai para todos os chamados do problema, e os novos recebem o aviso automaticamente.' },
      { t: 'Horário de atendimento', texto: 'Fora do horário, o chat avisa quando a equipe volta e mostra o contato do plantão para urgências (sistema parado). O assistente continua respondendo. Os prazos não contam fora do horário.' },
    ],
    quiz: [
      { p: 'Não sabe a resposta. O que fazer?', op: ['Inventar uma resposta', 'Abrir um chamado técnico e avisar a pessoa', 'Concluir sem responder'], c: 1 },
      { p: 'Apareceu "Possível problema geral". O que fazer primeiro?', op: ['Ignorar', 'Conferir, atualizar o Status do sistema e responder todos', 'Suspender as empresas'], c: 1 },
      { p: 'Fora do horário de atendimento:', op: ['O chat avisa quando a equipe volta e mostra o plantão', 'O chat fica fora do ar', 'Ninguém consegue abrir chamado'], c: 0 },
    ],
  },
];

export function corrigirModulo(id: string, respostas: number[]) {
  const m = MODULOS_SUPORTE.find((x) => x.id === id);
  if (!m) return null;
  const acertos = m.quiz.reduce((t, q, i) => t + (Number(respostas[i]) === q.c ? 1 : 0), 0);
  const nota = Math.round((acertos / m.quiz.length) * 100);
  return { nota, acertos, total: m.quiz.length, aprovado: nota >= NOTA_MINIMA };
}
