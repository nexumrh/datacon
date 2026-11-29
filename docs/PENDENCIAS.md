# DATACON — Pendências e dependências externas

Atualizado ao fim de cada etapa. Nada aqui é simulado no sistema: o que depende de terceiros fica desligado e indicado.

## Etapa 1 (fundação) — situação
| Item | Situação |
|---|---|
| Autenticação (CPF, e-mail, duas etapas) | Código pronto. Depende do projeto Firebase com Identity Platform e TOTP ligados |
| Cadastro e aprovação de empresas, suspensão, planos e assinaturas | Código pronto. Testes reais na homologação pendentes |
| Lojas, usuários, aprovação, ativação, bloqueio, troca de empresa | Código pronto. Testes reais na homologação pendentes |
| Matriz de permissões, regras, auditoria encadeada | Pronto; núcleo com 12 testes unitários aprovados |
| Acesso delegado do suporte com expiração | Código pronto. Testes reais pendentes |
| Testes de isolamento 1–7, 9, 10, 12 | Escritos (`tests/isolamento.mjs`); rodam assim que o projeto de homologação existir |
| Teste 8 (cancelamento administrativo) | Etapa 4 (vendas) |
| Teste 11 (IA) | Etapa 9 (DATACON Intelligence) |

## Etapa 2 (estoque e rastreabilidade) — situação
| Item | Situação |
|---|---|
| Aparelhos (APA), entrada em lote por IMEI, IMEI com dígito verificador, IMEI/serial únicos | Código pronto; testes reais na homologação pendentes |
| Capas (CAP), películas (PEL), outros acessórios (ACE), saldo por loja que nunca fica negativo | Código pronto; testes reais pendentes |
| Movimentações (compra, entrada, saída, devolução, danificado, perdido, extraviado, assistência, ajuste autorizado) | Código pronto; testes reais pendentes |
| Histórico individual do aparelho desde a entrada | Pronto (venda, reserva, garantia e transferência entram nas etapas 3 e 4) |
| Custo separado do produto (vendedor nunca vê) | Pronto nas regras |
| Etiquetas em PDF (Code 128 + QR), individual, em lote, folha A4, reimpressão | Pronto; testado: o PDF gerado foi lido por um leitor independente (ZXing) |
| Leitor pela câmera e leitor físico | Pronto; a câmera precisa de HTTPS (o Firebase Hosting já usa) |
| Fornecedores (base para as entradas) | Pronto; central completa na Etapa 6 (feita) |
| Testes da Etapa 2 | Escritos em `tests/isolamento.mjs` (seção Etapa 2); rodam na homologação |

## Etapa 3 (inventário, transferências e relatórios) — situação
| Item | Situação |
|---|---|
| Inventário: fotografia do estoque, contagem por leitor ou câmera, faltantes, excedentes, não esperados, sem cadastro, danificados | Código pronto; testes reais pendentes |
| Ajustes a partir do inventário, só com autorização e justificativa, cada um com movimentação | Código pronto; testes reais pendentes |
| Transferências com as 7 etapas, reserva na origem, conferência por IMEI no destino, divergência registrada | Código pronto; testes reais pendentes |
| Relatórios: atual, idade, não vendidos, vendidos, perdidos, extraviados, danificados, sem entrada, baixo, esgotado, divergências, sem movimentação, reposição; exportação CSV | Código pronto; testes reais pendentes |
| Classificação por idade e alertas de 30, 60 e 90 dias (tarefa diária às 7h10) | Código pronto; núcleo testado |
| Sugestão de reposição pelo histórico de vendas | Pronta; passa a ter dados quando o módulo de vendas registrar vendas (Etapa 4) |

## Etapa 4 (vendas, clientes e cancelamento administrativo) — situação
| Item | Situação |
|---|---|
| PDV: pesquisa por nome, modelo, código e IMEI, leitor, cliente, descontos, vários meios de pagamento, parcelamento até 10x/12x | Código pronto; testes reais pendentes |
| Orçamento com validade, reserva opcional, conversão em venda, orçamentos e reservas vencidos (tarefa a cada 10 min), vendas perdidas com motivo | Código pronto; testes reais pendentes |
| Reserva durante a venda pendente e baixa definitiva só com o pagamento confirmado | Código pronto; testes reais pendentes |
| Desconto acima do limite com autorização de outra pessoa, dentro do limite dela | Código pronto; núcleo testado |
| Protocolo único (VEN), histórico, responsável, pagamentos, devoluções, cancelamentos; PDF de orçamento e pedido | Código pronto |
| Vendedor e gerente não cancelam (pedem); cancelamento com pagamento gera estorno autorizado | Código pronto; testes reais pendentes |
| Trocas (crédito para nova venda), devoluções com estorno autorizado, produtos defeituosos | Código pronto; o pagamento do estorno é feito no DATACON CAIXA (Etapa 5) |
| Clientes com CPF, telefone, e-mail, nascimento e endereço cifrados (Cloud KMS), busca por CPF, registro de cada consulta, anonimização | Código pronto; criptografia testada; depende da chave no Cloud KMS |
| Cancelamento administrativo pela plataforma com dados mínimos (teste 8) | Código pronto; teste escrito |
| Confirmação de cartão e PIX | Manual com comprovante (NSU, autorização ou ID do PIX), marcada como pendente de conciliação até a integração com adquirente e banco |
| Financiamento por parceiro | Registro do parceiro e do contrato aprovado; integração com a API do parceiro pendente |
| Nota fiscal no pedido | Depende do provedor de NFC-e (Etapa 5) |

## Etapa 5 (caixa, financeiro, conciliação e NFC-e) — situação
| Item | Situação |
|---|---|
| DATACON CAIXA: abertura, fila de vendas pelo protocolo, recebimento, troco, sangria, suprimento, estornos, fechamento com contagem e divergência | Código pronto; núcleo testado; testes reais pendentes |
| Recebimento só com o caixa aberto do operador, na loja da venda | Código pronto; teste escrito |
| Relatório de caixas por operador, loja e período | Código pronto |
| Contas a pagar e a receber, despesas fixas (lançadas mês a mês) e variáveis, parcelamentos, baixa, cancelamento | Código pronto; testes reais pendentes |
| Recebíveis automáticos das vendas no cartão e financiamento, com taxa e prazo configurados | Código pronto; núcleo testado |
| Antecipação de recebíveis com o custo lançado | Código pronto |
| Fluxo de caixa realizado e previsto, projeções de 30/60/90 dias e vencidos | Código pronto; núcleo testado |
| Conciliação: venda, protocolo, pagamento, caixa, adquirente, banco, taxas, parcelas, nota; duplicados, divergências, sugestões a confirmar, vendas sem correspondência | Código pronto; núcleo testado; por importação de arquivos (CSV da adquirente, OFX do banco) |
| NFC-e: emissão, XML, DANFE (impressão, PDF, 2ª via), envio por WhatsApp, consulta, cancelamento, rejeições | Integração escrita para a API da Focus NFe; **não testada** (depende da conta da empresa no provedor) |

## Etapa 6 (administração empresarial, compras e fornecedores) — situação
| Item | Situação |
|---|---|
| DATACON ADMINISTRAÇÃO EMPRESARIAL, exclusiva do administrador da empresa (gerente, vendedor e proprietário do SaaS negados) | Código pronto; teste real escrito |
| Faturamento por dia, semana, mês e ano; por loja; comparativo com o período anterior | Código pronto; núcleo testado (fuso de Brasília, semana começando na segunda) |
| Resultado: faturamento bruto e líquido, devoluções, custo das mercadorias, margem, despesas, taxas de cartão, lucro estimado | Código pronto; núcleo testado; o teste real confere que as contas fecham |
| Despesas fixas e variáveis (compra de mercadoria não entra como despesa, entra no custo) | Código pronto; teste real escrito |
| Desempenho por loja, gerente, vendedor e produto; perdas; ticket médio; acessórios por venda; conversão; desconto médio | Código pronto |
| Crescimento: evolução de 12 meses, mês atual contra o anterior, previsão do próximo mês (tendência linear, só com 3 meses ou mais de dados) | Código pronto; núcleo testado. A previsão é estatística simples, não promessa |
| Gráficos com tabela alternativa e detalhe ao passar o mouse | Pronto; conferido visualmente |
| Fornecedores: produtos e preços, condições comerciais, prazos de entrega e pagamento, histórico de pedidos | Código pronto |
| Compras: pedido da loja, aprovação ou reprovação pelo administrador, envio ao fornecedor, cancelamento | Código pronto; teste real escrito |
| Recebimento conferido: pedido x nota fiscal x quantidade recebida, divergências registradas, recebimento parcial | Código pronto; teste real escrito |
| Entrada no estoque pelo recebimento (aparelhos por IMEI com custo do pedido; acessórios por saldo) e contas a pagar pela condição combinada | Código pronto; teste real escrito |

## Etapa 7 (comissões, metas, campanhas, ranking e Minhas Metas) — situação
| Item | Situação |
|---|---|
| Regras de comissão por aparelho, capa, película, acessório, vendedor, gerente, loja, marca e vigência; vale a mais específica | Código pronto; núcleo testado; teste real escrito |
| Cálculo automático a cada mudança da venda ou dos recebíveis (gatilhos), só com vendas válidas; desconto geral rateado; devolução descontada | Código pronto; núcleo testado; teste real escrito |
| Situações Prevista, Pendente, Confirmada, Aprovada, Paga (e Estornada); aprovação e pagamento só de administrador/financeiro; pagamento vira conta paga no financeiro | Código pronto; teste real escrito |
| Devolução ou cancelamento depois de paga: ajuste negativo descontado no próximo pagamento; recálculo do mês depois de mudar regra | Código pronto; núcleo testado; teste real escrito |
| Cada pessoa vê só as próprias comissões; administrador e financeiro veem todas | Regras escritas; teste real escrito |
| Metas individuais, de gerentes e de lojas por mês (aparelhos, capas, películas, acessórios, faturamento), com bonificação por faixa e bônus extra | Código pronto; núcleo testado; teste real escrito |
| Projeção para o fim do mês, histórico (fechamento do mês congela o resultado) e bonificações lançadas como comissões | Código pronto; núcleo testado |
| Campanhas com período, lojas, regras, critério, filtro de produto e marca, mínimo, premiação, comissão extra; resultado ao vivo; encerramento com prêmio | Código pronto; núcleo testado; teste real escrito |
| Ranking diário, semanal e mensal por vendedor, gerente e loja (aparelhos, faturamento, acessórios, metas atingidas, desempenho) | Código pronto; núcleo testado; teste real confere que bate com a meta |
| Integração Minhas Metas: envio assinado (HMAC) de hora em hora do realizado por CPF, só vendas válidas e pagas | DATACON: código pronto, teste real da configuração e da falha escrito. Servidor NexumCell: recepção pronta e testada localmente (assinatura, prazo, gravação, soma com as vendas NexumCell); **envio real depende** do segredo publicado nos dois lados |

## Etapa 8 (garantias, Suporte DATACON, notificações e documentos) — situação
| Item | Situação |
|---|---|
| Garantia por aparelho (IMEI, cliente, data da venda, nota fiscal, prazo); consulta por IMEI, código ou protocolo, respeitando loja e vendedor | Código pronto; núcleo testado; teste real escrito |
| Assistência: solicitação com defeito, estado e acessórios; etapas (enviada, em reparo, pronta, entregue, recusada, troca); histórico; laudo; termo de entrada e comprovante de entrega em PDF | Código pronto; PDF conferido; teste real escrito |
| Alertas: garantia vencendo em 7 dias; assistência a 10 e 5 dias do prazo legal de 30 dias e vencida (avisa também o administrador) | Código pronto (rotina diária) |
| CRM de clientes: garantias e atendimentos de assistência no histórico do cliente | Código pronto; teste real escrito |
| Suporte DATACON: chamado com protocolo SUP-ANO-000000, assistente com respostas automáticas sobre o sistema, atendimento humano, histórico, avaliação, solicitação de cancelamento (avisa o administrador) | Código pronto; base de ajuda testada; teste real escrito |
| Suporte interno da empresa: vê e responde os chamados da própria empresa, sem acesso a outras | Regras e funções prontas |
| Plataforma: caixa de chamados de todas as empresas, resposta e conclusão, sem acesso aos dados das empresas | Código pronto; teste real escrito |
| Integração com o CRM da NexumCell (chamado vira atendimento no CRM; respostas voltam a cada 2 minutos; notas internas não saem) | DATACON: pronto, teste real da configuração e da falha escrito. Servidor NexumCell: rota `/api/datacon-suporte` pronta e testada localmente; **conexão real depende** do segredo nos dois lados |
| Central de notificações: nova venda, pagamento pendente (2 h), meta atingida, chamado respondido, garantia e assistência (além dos avisos das etapas anteriores); filtros, marcar todas como lidas; preferências (críticos não silenciam) | Código pronto; teste real escrito |
| Integração externa de avisos (webhook https assinado, escolhido pelo administrador) | Código pronto; teste real da configuração e da falha escrito |
| Documentos digitais no Storage: envio e download só pelo servidor, tipo conferido pelo conteúdo, SHA-256, categorias, vínculo com venda, pedido, transferência, fornecedor e assistência; download auditado; exclusão lógica | Código pronto; núcleo testado; teste real escrito |
| Atividade suspeita | O tipo de aviso já existe e é crítico; a detecção é da Etapa 9 (prevenção de fraudes) |

## Etapa 9 (DATACON Intelligence e prevenção de fraudes) — situação
| Item | Situação |
|---|---|
| Perguntas em linguagem natural: loja que mais vendeu, vendedor, metas, aparelhos parados, recebido, lucro estimado, reposição, divergências, protocolos pendentes, produtos mais vendidos | Código pronto; entendimento testado com as perguntas do documento master; teste real escrito |
| Comparação de períodos, análise de desempenho, previsões (ritmo do mês e tendência), sugestões de reposição (mínimo e giro de 30 dias), anomalias (alertas de fraude), resumo gerencial automático diário | Código pronto; núcleo testado |
| Respeita permissões e empresa: cada intenção é uma consulta fixa na empresa do token, com o escopo de lojas de quem pergunta; perfil sem acesso recebe "seu perfil não tem acesso" | Código pronto; teste real 11 escrito (A, B, proprietário, vendedor, gerente) |
| A IA não cancela, não exclui, não bloqueia e não mexe no financeiro (só leitura; pedidos de ação são recusados) | Código pronto; testado; teste real confere que a venda não foi cancelada |
| Proprietário não usa a IA para consultar empresas | Recusado na entrada (conta da plataforma); teste real escrito |
| Modelo de linguagem externo (opcional): a plataforma oferece o provedor; cada empresa autoriza. Só classifica a pergunta e redige com os números já calculados; resposta com valor em reais que não esteja nos números é descartada | Código pronto. **Uso real depende** da chave do provedor (ex.: Groq) — sem ela tudo funciona pelo motor do DATACON |
| Fraudes: IMEI duplicado e venda dupla (na hora da tentativa), aparelho ligado a duas vendas, pagamento divergente, caixa com diferença, desconto alto, operações de madrugada, IMEI trocado, preço derrubado, rajada de operações, cancelamentos frequentes, acessos suspeitos (vários IPs, madrugada, conta bloqueada), divergências de inventário e transferência, perdas e ajustes repetidos | Código pronto; regras testadas; teste real escrito |
| Alertas só para análise: nada é bloqueado automaticamente; o administrador marca em análise, procedente ou improcedente com parecer (auditado) | Código pronto; teste real escrito |

## Etapa 10 (mobile, contingência, backups e homologação) — situação
| Item | Situação |
|---|---|
| DATACON Mobile: o mesmo sistema instalável no celular (PWA), com atalhos por perfil (vender, ler QR, estoque, protocolos, metas, comissões, notificações, chamados, relatórios, minhas atividades) e as mesmas permissões da web | Pronto (é o mesmo código e as mesmas regras) |
| Histórico de atividades da própria pessoa | Pronto; vem da auditoria imutável |
| Contingência: venda (aguardando pagamento), contagem de inventário e chamado ficam no aparelho sem internet e são enviados em ordem | Pronto; testado no navegador (sem rede nada sai; com rede sai em ordem; recusa vira conflito visível) |
| Sem duplicidade: chave única por operação; reenvio devolve o mesmo resultado (venda, contagem, chamado, pagamento, movimentação) | Pronto; reenvio testado no navegador; idempotência no servidor entra no roteiro real |
| Pagamento só com internet e confirmação efetiva; venda de contingência fica aguardando pagamento | Pronto |
| Ao sair, a cópia local dos dados é apagada (aparelho compartilhado); fila de contingência fica presa ao usuário | Pronto |
| Backups automáticos (PITR 7 dias, diário 14 dias, exportação semanal 180 dias), proteção contra exclusão, versionamento dos documentos | Funções prontas; **ligar com `scripts/backup-config.sh`** (precisa do gcloud no projeto) |
| Recuperação por empresa sem apagar nada e registrada na auditoria; plano de desastres | Pronto (`scripts/restaurar-empresa.mjs`, `docs/RECUPERACAO.md`) |
| Monitoramento de integridade diário (auditoria de todas as empresas e da plataforma, amostra de documentos) | Pronto; resultado no painel da plataforma |
| Teste de restauração | Pronto (`tests/restauracao.sh`); **roda na homologação** |
| Homologação final: roteiro completo, checklist do item 47 e esteira no GitHub | Pronto (`docs/HOMOLOGACAO.md`, `.github/workflows`); **roda quando o Firebase de homologação existir** |

## Dependências externas
- Plano Blaze do Firebase (Functions, Storage, backups).
- Cloud KMS: chave `dados-clientes` para a criptografia dos dados pessoais (ver IMPLANTACAO.md, passo 7).
- Identity Platform (MFA TOTP e função antes do login).
- Cobrança automática das assinaturas: provedor de pagamentos (a definir).
- NFC-e: conta da empresa na Focus NFe (ou outro provedor, com adaptação), certificado digital A1, CSC e inscrição estadual cadastrados no provedor, e CNPJ de cada loja emitente no DATACON. Validar o layout no ambiente de homologação do provedor antes da produção.
- Conciliação automática por API (sem importar arquivo): contrato com a adquirente e Open Finance/API do banco.
- Adquirentes de cartão e PIX: APIs do provedor de cada empresa (conciliação automática).
- Extratos bancários: importação de arquivo (OFX/CSV) ou Open Finance.
- Inteligência artificial: chave do provedor de IA.
- CRM de suporte NexumCell: conta de serviço do projeto nexumcell para abrir e responder chamados.
- Financiamento por parceiro: API do parceiro.
- WhatsApp: programa de envio da NexumCell ou API oficial.

## Decisões registradas
- Metas, campanhas e ranking ficam dentro do DATACON por empresa; envio ao app Minhas Metas no Firebase da NexumCell só
  para a própria NexumCell e só quando o administrador dela ligar (evita que a plataforma veja desempenho de clientes).
- Uma conta por CPF; quem trabalha em mais de uma empresa escolhe a empresa depois do login.
- Dados pessoais de clientes criptografados com chave no Cloud KMS: sem a chave, o cadastro de clientes não funciona (não existe modo sem criptografia).
- Gerente vê a equipe das próprias lojas por função filtrada no servidor (não lê a coleção de usuários inteira).
