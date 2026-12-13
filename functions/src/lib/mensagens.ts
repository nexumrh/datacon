/** Mensagens prontas para os clientes do DATACON (usadas pelo site e pelo servidor, que envia por e-mail sozinho). */
export type Modelo = 'cadastro' | 'recebido' | 'aprovada' | 'reprovada' | 'sistema' | 'caixa';
/** acesso: como chega o acesso de quem contratou pelo site (sem conta criada antes). A senha provisória só vai no e-mail, nunca para a plataforma. */
export type Destino = { nome?: string; empresa?: string; telefone?: string; email?: string; motivo?: string; matricula?: string; acesso?: 'SITE' | 'PROVISORIA' | 'SENHA_ATUAL' | 'ENVIADO'; senhaProvisoria?: string };
export type Links = { cadastro: string; sistema: string; caixa: string };

export function linksDe(sistema: string, caixa?: string): Links {
  const s = sistema.replace(/\/?$/, '/');
  return { sistema: s, cadastro: s + 'cadastro', caixa: (caixa || s.replace(/datacon\/$/, 'datacon-caixa/')).replace(/\/?$/, '/') };
}

/** Linha de como entrar no e-mail de aprovação. */
function linhaAcesso(d: Destino): string {
  const mat = d.matricula ? `Sua matrícula: ${d.matricula} (para entrar, digite só os números ${d.matricula.slice(1)}) ou o seu e-mail${d.email ? ' ' + d.email : ''}.` : `Entre com o seu e-mail${d.email ? ' (' + d.email + ')' : ''}.`;
  if (d.acesso === 'PROVISORIA' && d.senhaProvisoria) return `${mat}\nSenha provisória: ${d.senhaProvisoria}\nEla vale só para o primeiro acesso: o sistema pede para você criar a sua senha.`;
  if (d.acesso === 'SENHA_ATUAL') return `${mat}\nUse a senha que você já usa no DATACON.`;
  if (d.acesso === 'ENVIADO') return `${mat}\nA senha provisória foi enviada para o seu e-mail. Se não encontrar, olhe a caixa de spam ou toque em "Esqueci a senha" na tela de entrada.`;
  return d.matricula ? `Sua matrícula: ${d.matricula}. Para entrar, digite só os números (${d.matricula.slice(1)}) ou o seu e-mail, e a senha que você criou no cadastro.` : `Entre com o seu e-mail${d.email ? ' (' + d.email + ')' : ''} e a senha que você criou no cadastro.`;
}

export function mensagem(m: Modelo, L: Links, d: Destino = {}): { assunto: string; texto: string } {
  const ola = `Olá${d.nome ? ', ' + d.nome.split(' ')[0] : ''}!`, emp = d.empresa ? ' da ' + d.empresa : ' da sua empresa';
  if (m === 'cadastro') return { assunto: 'Cadastro da sua empresa no DATACON', texto:
`${ola}

Segue o link para cadastrar a sua empresa no DATACON, o sistema de gestão da revenda (vendas, estoque, caixa, comissões e metas):
${L.cadastro}

Como fazer:
1. Abra o link e preencha os dados da empresa e do responsável (ele será o administrador do sistema).
2. Confirme o e-mail pelo link que chega na sua caixa de entrada.
3. Assim que aprovarmos o cadastro, você recebe a confirmação e já pode entrar.

Qualquer dúvida, é só responder esta mensagem.
Equipe DATACON` };
  if (m === 'recebido') return { assunto: 'Recebemos o cadastro da sua empresa no DATACON', texto:
`${ola}

Recebemos o pedido de cadastro${emp} no DATACON. A nossa equipe vai conferir os dados e você recebe a resposta por e-mail.

${d.acesso === 'SITE' ? `Assim que o cadastro for aprovado, você recebe neste e-mail o endereço do sistema, a sua matrícula e uma senha provisória.
No primeiro acesso você cria a sua senha e informa o endereço, as lojas e a equipe.` : `Assim que o cadastro for aprovado, você entra em:
${L.sistema}
com este e-mail e a senha que você criou.`}

Equipe DATACON` };
  if (m === 'aprovada') return { assunto: `Cadastro aprovado${d.empresa ? ' - ' + d.empresa : ''}: acesso ao DATACON`, texto:
`${ola}

O cadastro${emp} no DATACON foi aprovado. Seja bem-vindo(a)!

Sistema (administrador, gerentes e vendedores):
${L.sistema}
${linhaAcesso(d)}

Portal do caixa:
${L.caixa}

${d.acesso && d.acesso !== 'SITE' ? `No primeiro acesso, o sistema pede a senha nova, o seu nome, o endereço da empresa, quantas lojas e quantos funcionários. A equipe (nome, CPF, telefone e e-mail) você cadastra na mesma tela ou depois, em "Gerentes e vendedores". Cada pessoa recebe o próprio acesso por e-mail.` : `Primeiros passos:
1. Cadastre as suas lojas (menu Lojas).
2. Em "Gerentes e vendedores", cadastre a equipe: o sistema gera o link de acesso de cada pessoa para enviar pelo WhatsApp.
3. Gerentes, vendedores e caixas entram com CPF e a senha criada pelo link.`}

Dica: no celular, abra o link e toque em "Adicionar à tela inicial" para usar como aplicativo.

Equipe DATACON` };
  if (m === 'reprovada') return { assunto: 'Cadastro da sua empresa no DATACON', texto:
`${ola}

Analisamos o pedido de cadastro${emp} no DATACON e, por enquanto, ele não pôde ser aprovado.

Motivo: ${d.motivo || 'dados incompletos ou divergentes.'}

Você pode corrigir os dados e enviar um novo cadastro pelo link:
${L.cadastro}

Se tiver dúvidas, é só responder esta mensagem.
Equipe DATACON` };
  if (m === 'caixa') return { assunto: 'Acesso ao portal do caixa DATACON', texto:
`${ola}

Este é o endereço do portal do caixa DATACON:
${L.caixa}

Entre com o seu CPF e a senha. No primeiro acesso, escolha a loja deste caixa: ela fica guardada no aparelho.

Equipe DATACON` };
  return { assunto: 'Acesso ao DATACON', texto:
`${ola}

Este é o endereço do DATACON:
${L.sistema}

Administrador entra com o e-mail; gerente e vendedor, com o CPF. Use a senha criada pelo link de acesso.
No celular, toque em "Adicionar à tela inicial" para usar como aplicativo.

Equipe DATACON` };
}
