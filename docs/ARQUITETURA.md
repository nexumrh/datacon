# DATACON — Arquitetura

Especificação oficial: Comando Master Definitivo — DATACON SaaS (12 partes, 50 itens).

## Tecnologias
- **Firebase Authentication (Identity Platform)**: e-mail e senha (administrador e plataforma), CPF e senha (gerente,
  vendedor e demais perfis), verificação em duas etapas por aplicativo autenticador (TOTP), obrigatória para a plataforma.
- **Cloud Firestore**: banco. **Cloud Functions (Node 20, TypeScript, região southamerica-east1)**: toda escrita sensível.
- **Firebase Storage**: documentos (a partir das etapas que guardam arquivos). **Firebase Hosting**: aplicação.
- **React + TypeScript + Vite**: uma só aplicação para web e mobile (as permissões são idênticas por construção).
- Dois projetos: `datacon-homolog` (testes) e `datacon-prod` (produção).

## Isolamento multiempresa (item 4)
- Cada empresa tem um `tenant_id` sequencial (`TENANT-0001`), criado pelo servidor na aprovação.
- Todos os dados da empresa ficam em `tenants/{tenantId}/...`.
- O tenant ativo vem **somente** da identidade: a marca `tid` é gravada pelo servidor (`selecionarEmpresa`) depois de
  conferir que a pessoa é membro ATIVO de uma empresa ATIVA. Nenhuma função aceita tenant enviado pelo navegador.
- As regras conferem, a cada leitura: marca `tid`, empresa ATIVA e membro ATIVO. Suspensão e bloqueio valem na hora.
- Contas da plataforma (marca `plat`) não têm nenhuma regra de leitura em `tenants/`, e não podem receber `tid`.

## Banco de dados
```
plataforma/registro/empresas/{tid}       identificação, situação, plano, assinatura, contagem de lojas e usuários
plataforma/registro/solicitacoes/{id}    pedidos de cadastro de empresas
plataforma/registro/planos/{id}          planos do SaaS
plataforma/registro/cnpjs/{cnpj}         índice anti-duplicidade (somente servidor)
plataforma/equipe/usuarios/{uid}         proprietário e suporte; /delegacoes: acessos autorizados pelas empresas
plataforma/config                        configuração; /aprovacoesUsuarios: liberação de usuários (opcional)
plataforma/auditoria/registros/{seq}     auditoria SaaS (imutável, encadeada)
plataforma/tecnico/erros, acessos        logs técnicos e de segurança (sem dados de empresa)
tenants/{tid}                            nome, situação, configuração, permissões (overrides)
tenants/{tid}/lojas, membros, convites, cpfs, auditoria, acessosDelegados, notificacoes, meta
contas/{uid}                             empresas da pessoa (lida só pela própria pessoa)
ativacoes/{hash}, cpfs/{cpf}             somente servidor
```

## Perfis e permissões (itens 8 e 9)
Perfis da empresa: ADMIN, GERENTE, VENDEDOR, CAIXA, FINANCEIRO, SUPORTE_INT. Perfis da plataforma: OWNER, SUPORTE.
A matriz `módulo.ação` (`functions/src/lib/perms.ts`) é a mesma no servidor e na tela; as regras do Firestore espelham
as leituras. O administrador ajusta a matriz por perfil, exceto travas fixas: vendedor nunca cancela ordem nem exclui
protocolo; gerente só com autorização específica; ninguém altera ou apaga auditoria.

## Fluxos da Etapa 1
1. Empresa cria a conta (e-mail confirmado) e solicita acesso → pendente.
2. Proprietário (com duas etapas) analisa só os dados de identificação → aprova (cria `TENANT-xxxx`) ou reprova.
3. Administrador configura a empresa e cadastra lojas (`LOJ-001`...) e gerentes.
4. Gerente cadastra vendedores das lojas dele → aprovação do administrador (configurável) → liberação da plataforma
   (opcional) → link de ativação (72 h) → a pessoa confirma o CPF e cria a senha.
5. Login por CPF e senha; quem está em mais de uma empresa escolhe a empresa.

## Estoque (Etapa 2)
- `aparelhos/{id}`: uma unidade por registro (código APA, IMEI, IMEI 2, serial, loja, situação). A quantidade de um modelo
  é a contagem das unidades. Situações: disponível, reservado, vendido, em transferência, danificado, perdido,
  extraviado, assistência, devolvido ao fornecedor; as transições permitidas estão em `lib/estoque.ts`.
- `acessorios/{id}`: catálogo de capas (CAP), películas (PEL) e outros (ACE). `saldos/{loja_produto}`: quantidade por loja.
- `custos/{id}`: custo separado do produto, lido só por quem tem `custos.ver` (financeiro e administrador).
- `indices/imei_*, serial_*, ean_*, forn_*`: impedem duplicidade dentro da empresa (somente servidor).
- `movimentacoes/{id}`: toda entrada, saída, perda, ajuste e correção, com saldo ou situação antes e depois, responsável
  e motivo. É o histórico individual de cada aparelho e de cada produto.
- `etiquetas/{id}`: registro das impressões (reimpressão).

## Inventário, transferências e relatórios (Etapa 3)
- `inventarios/{id}` + `itens/{itemId}`: fotografia do estoque registrado na abertura e a contagem de cada item.
  Divergências calculadas por `lib/analise.ts`. Ajustes (`ajustarPeloInventario`) exigem `estoque.aprovar`.
- `transferencias/{id}`: protocolo TRF, linhas pedidas (modelo e quantidade, aparelho específico ou acessório),
  aparelhos separados, `etapas` (linha do tempo com responsável e horário) e divergências do recebimento.
  Aparelho: DISPONIVEL → RESERVADO → EM_TRANSFERENCIA → DISPONIVEL no destino. Acessório: `reservado` no saldo da
  origem; sai do saldo no envio; entra no destino na conferência.
- `relatorioEstoque`: relatórios calculados no servidor, limitados às lojas do usuário; custo só com `custos.ver`.
- `alertasIdadeEstoque`: tarefa diária que avisa a equipe da loja quando aparelhos completam 30, 60 e 90 dias.
- Notificações com `para: 'LOJA'` chegam à equipe da loja e aos administradores.

## Vendas e clientes (Etapa 4)
- `vendas/{id}`: a ordem (orçamento ou venda) com protocolo VEN, loja, vendedor, gerente, cliente (nome e CPF mascarado),
  itens com IMEI e serial, preços do cadastro, descontos, pagamentos previstos e confirmados, devoluções, estornos e
  `historico`. Situações em `lib/vendas.ts`. Nunca é apagada: cancelada, perdida ou excluída administrativamente fica com
  o histórico.
- Reserva: aparelhos ficam RESERVADO e acessórios somam em `reservado` no saldo; `expirarVendas` libera orçamentos e
  reservas vencidos. Baixa definitiva (VENDIDO, saldo menor e movimentação VENDA) só em `confirmarPagamento` quitado.
- `clientes/{id}`: nome e CPF mascarado abertos; CPF, telefone, e-mail, nascimento e endereço em `dados` (AES-256-GCM com
  a chave da empresa, guardada cifrada pelo Cloud KMS em `meta/chave`); `cpfHash` (HMAC) para busca. `verCliente` abre os
  dados e grava em `acessosClientes` (quem, quando, finalidade).
- Cancelamento administrativo: `consultarOrdemAdministrativa` e `cancelamentoAdministrativo` (proprietário, com duas
  etapas) localizam a ordem pelo índice do protocolo e devolvem só protocolo, tipo, situação, data e loja.

## Caixa, financeiro, conciliação e NFC-e (Etapa 5)
- `caixas/{id}` (sessão por operador e loja) e `lancamentosCaixa/{id}` (recebimento, sangria, suprimento, estorno).
  `confirmarPagamento` exige o caixa aberto do operador na loja da venda e grava o lançamento na mesma transação.
- `titulos/{id}`: contas a pagar e a receber (manuais, recorrentes, parceladas) e recebíveis gerados pelas vendas no cartão
  e no financiamento (`lib/financeiro.ts: recebiveis`).
- `importacoes/{id}/linhas` (CSV da adquirente, OFX do banco) e `conciliacoes/{id}`; cada venda recebe `conciliacao`
  com as etapas (venda, pagamentos, caixa, nota fiscal). Só fica CONCILIADA com todas confirmadas.
- NFC-e: `meta/fiscal` guarda a configuração e o token do provedor (cifrado com a chave da empresa); `emitirNfce` monta
  a nota (`lib/nfce.ts`) e chama a API da Focus NFe; o resultado fica em `vendas.notaFiscal`.

## Acesso excepcional do suporte (item 7)
A empresa autoriza um atendente por módulos e prazo (1 a 72 h). O atendente consulta só pela função `consultaDelegada`,
que confere a autorização a cada chamada e registra nas duas auditorias. Expira sozinho (tarefa a cada 15 min) e pode
ser revogado a qualquer momento.

## Auditoria imutável (item 43)
Dois ambientes: plataforma e empresa. Cada registro tem `seq`, `prevHash` e `hash = SHA-256(prevHash | conteúdo)`.
Gravação só no servidor, na mesma transação da operação. As regras negam alteração e exclusão a todos. "Verificar
integridade" recalcula a cadeia e aponta o registro alterado, removido ou forjado.

## Limite conhecido: acesso ao Console do Firebase
Quem administra o projeto no Google Cloud consegue abrir o banco pelo Console; nenhuma regra impede isso. Medidas:
conta de infraestrutura separada, registro de acesso a dados (Cloud Audit Logs) e, na etapa de clientes, criptografia
dos dados pessoais com chave no Cloud KMS (cada abertura registrada). Ver PENDENCIAS.md.

## Etapa 6 — compras e administração empresarial
- `pedidosCompra/{id}`: código PC-000001, linhas (APARELHO ou ACESSORIO) com `recebido`, condição de pagamento, `recebimentos[]` (nota, itens, aparelhos criados, divergências) e `historico[]`. Situações: SOLICITADO → APROVADO/REPROVADO → ENVIADO → RECEBIDO_PARCIAL/RECEBIDO; CANCELADO antes do recebimento.
- Gravação só pelas Functions (`criarPedidoCompra`, `aprovarPedidoCompra`, `enviarPedidoCompra`, `cancelarPedidoCompra`, `receberPedidoCompra`). Leitura: `compras.ver` (administrador, gerente e financeiro por padrão) restrita às lojas autorizadas.
- O recebimento usa a mesma rotina da entrada manual (`prepararEntrada`), então IMEI duplicado, código, etiqueta, custo e auditoria seguem as mesmas regras. As contas a pagar saem com `origem: COMPRA` e ficam fora das despesas do resultado (já estão no custo das mercadorias).
- `painelEmpresarial` calcula tudo no servidor a partir de vendas, custos, devoluções e títulos; nada é guardado pronto, então o número sempre bate com a origem.

## Etapa 7 — comissões, metas, campanhas, ranking e Minhas Metas
- `comissaoRegras/{id}` (só o administrador lê), `comissoes/{vendaId}_{uid}` (tipo VENDA), `{vendaId}_{uid}_ajN` (AJUSTE),
  `bonus_{metaId}` (BONUS_META) e `premio_{campanhaId}_{uid}` (PREMIO_CAMPANHA). Gravação só pelo servidor.
- Os gatilhos `comissaoPorVenda` e `comissaoPorRecebivel` recalculam a comissão da venda numa transação idempotente
  (`lib/comissoes.ts`: itens válidos, regra mais específica, campanhas, situação e transição). Aprovada/Paga são manuais.
- `metas/{mes}_{TIPO}_{id}`: indicadores e faixas. O realizado é calculado no servidor (`painelMetas`) a partir das vendas
  válidas pagas no mês; o fechamento grava o resultado congelado (`fechamento.progresso`).
- `campanhas/{id}`: leitura por quem tem `campanhas.ver`; resultado e ranking calculados no servidor por escopo de lojas.
- Minhas Metas: `meta/integracaoMetas` (endereço e segredo cifrado com a chave da empresa) e `integracoesAtivas/{tid}`
  (só o indicador, para a rotina horária achar as empresas). Corpo JSON assinado com HMAC-SHA256 de `ts.corpo`
  (cabeçalhos `X-Datacon-Ts` e `X-Datacon-Assinatura`); o servidor da NexumCell recusa assinatura errada ou fora de 5 min.

## Etapa 8 — garantias, suporte, notificações e documentos
- Garantia: o próprio aparelho vendido (`status VENDIDO`, `garantiaAte`, `venda`). `assistencias/{id}` (AST-00001) com etapas,
  histórico, laudo e `prazoLegal` (30 dias). O aparelho recebe `assistenciaAberta` enquanto houver uma aberta.
- `suporteChamados/{id}` fica FORA das empresas, com `tid`: a empresa lê os seus (quem abriu, ou `suporte.alterar`),
  a plataforma lê todos. O chamado só tem o que a pessoa escreveu, nome, papel, empresa e loja.
  A assistente é a base `lib/ajuda.ts` (palavras-chave sobre textos escritos à mão). Integração com o CRM: `plataforma/integracaoCrm`
  (segredo cifrado com a chave da plataforma, envelope KMS em `plataforma/chave`), chamadas assinadas HMAC e rotina de 2 minutos.
- Notificações: `preferencias/{uid}` (silenciados; críticos não), `meta/webhookAvisos` (segredo cifrado com a chave da empresa),
  gatilho em cada notificação nova para o envio externo.
- Documentos: metadados em `documentos/{id}`; arquivo em Storage `tenants/{tid}/documentos/{id}.{ext}`, regras do Storage negam tudo;
  envio e download pelas funções (tipo pelo conteúdo, até 6 MB, SHA-256 conferido no download, auditoria).

## Etapa 9 — DATACON Intelligence e prevenção de fraudes
- `lib/intel.ts`: pergunta → intenção + período (regras, fuso de Brasília). `ia.ts`: uma consulta fixa por intenção em `c.tenantRef`,
  com a permissão (tabela PERM) e o escopo do usuário. Não há parâmetro de empresa, coleção ou filtro livre: o teste 11 é garantido
  pela forma do código, e conferido no roteiro de homologação.
- Modelo externo: `plataforma/ia` (chave cifrada com a chave da plataforma) + `config.ia.externa` da empresa. Recebe só a pergunta e
  os fatos agregados (sem dados de clientes); a redação só é aceita se todo valor em R$ estiver na resposta-base.
- `alertasFraude/{chave}` (dedupe pela chave), aviso crítico ATIVIDADE_SUSPEITA ao administrador. Origem: ganchos de recusa em
  `chamada` (`aoRecusar`) e a rotina `analiseFraudes` (30 min, janela de 2 h; acessos e cancelamentos em 24 h/7 dias).
  Regras puras em `lib/fraude.ts`. Nenhum detector altera ou bloqueia operação.

## Etapa 10 — mobile, contingência e recuperação
- Mobile = o mesmo app React como PWA (manifest, ícones, `sw.js` que guarda só o aplicativo; Firestore e funções não passam por ele).
- Contingência: cache local do Firestore (leitura sem internet) + fila em IndexedDB (`web/src/contingencia.ts`) para
  criarVenda, registrarContagem e abrirChamado. Cada item leva `_idem`; o `chamada` do servidor guarda
  `tenants/{tid}/idempotencia/{uid}_{chave}` (TTL 30 dias) e devolve o resultado guardado em reenvios.
- Manutenção: `manutencao.ts` (exportação semanal, verificação diária de integridade, minhas atividades); registros técnicos em
  `plataforma/tecnico/{backups,integridade,testesRestauracao}` (só leitura do proprietário, sem dados de empresa).
