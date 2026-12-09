# DATACON para todo comércio: ramos de negócio

A empresa escolhe o ramo no cadastro (o site de vendas já manda `?ramo=` no link). O administrador pode trocar em
**Configurações > Ramo do negócio**. Trocar o ramo não apaga dados.

Empresas antigas, sem ramo gravado, continuam como **Celulares e eletrônicos** (nada muda para elas).

Arquivo central: `functions/src/lib/ramos.ts`, usado pelo servidor e pelas telas (`@nucleo/ramos`).

## O que cada ramo muda

| Ramo | Menu de estoque | Recursos próprios |
|---|---|---|
| Celulares e eletrônicos | Aparelhos (IMEI), capas, películas, outros acessórios | Venda de aparelho com IMEI, garantia, Minhas Metas |
| Roupas e calçados | Produtos e grade | Grade: um produto por tamanho e cor, criado de uma vez |
| Restaurantes e lanchonetes | Cardápio | Mesas, comandas, cozinha e bar, delivery, taxa de serviço e de entrega |
| Farmácias e drogarias | Produtos, Lotes e validades | Lote e validade com baixa do que vence primeiro; receita de controlado na venda |
| Acessórios e presentes | Produtos | Grade e garantia |
| Comércio em geral | Produtos, Lotes e validades | Grade, lotes, venda por quilo, litro ou metro |

Em todos os ramos, menos celulares, a venda pode ser para **consumidor final** sem cadastro do cliente.

## Produtos

Os produtos de todos os ramos usam a coleção `acessorios` (tipo `OUTRO`). Campos novos:

- `unidade`: UN, PC, PAR, CX, PCT, FR, KG, G, L, ML, M, PORCAO. KG, L e M aceitam até 3 casas decimais.
- `semEstoque`: não controla estoque (pratos feitos na hora, serviços, taxas).
- `usaLote` e `controlado`: lote e validade; controlado exige os dados da receita na venda.
- `principioAtivo`, `registroMs` (farmácia), `setorCozinha` e `tempoPreparoMin` (restaurante).
- `grupoGrade` e `modeloGrade`: variações criadas pela grade.

Função nova `salvarGrade`: cria de 1 a 60 variações (tamanhos x cores) com código ACE próprio e saldo inicial.

## Lotes (coleção `lotes`)

`{ lojaId, acessorioId, codigo, descricao, lote, validade, qtd }`. A entrada (compra, entrada, ajuste positivo)
de produto com lote pede o número e a validade. As saídas e a venda (no pagamento) baixam primeiro o lote que vence
antes. A tela **Lotes e validades** mostra vencidos e os que vencem no prazo de alerta (padrão 60 dias).

## Receita de controlado

Na venda, o item controlado só entra com paciente, prescritor, registro (ex.: CRM 12345) e data (até 30 dias).
Os dados ficam no item da venda (`receita`). Cada item controlado entra uma vez por venda.
Importante: isso é o registro interno da loja. A escrituração oficial de controlados (SNGPC/Anvisa) é outro sistema.

## Restaurante

Funções: `salvarMesas`, `abrirComanda`, `lancarPedido`, `statusPedido`, `statusEntrega`, `cancelarPedido`,
`trocarMesa`, `fecharComanda`, `cancelarComanda`. Coleções `mesas` e `comandas`.

- O garçom (perfil Vendedor) abre a comanda e lança pedidos. O preço vem do cardápio no momento do lançamento.
- Itens sem estoque vão para a cozinha como "Aguardando"; os com estoque (bebida em lata, por exemplo) saem como entregues.
- A cozinha avança: Aguardando, Em preparo, Pronto. O garçom recebe aviso quando fica pronto.
- Fechar a conta cria uma venda normal (com taxa de serviço e de entrega como itens) e ela é recebida no DATACON CAIXA.
  A taxa de serviço pode ser retirada no fechamento.
- Cancelar item ou comanda com itens: gerente ou administrador, com motivo (fica na auditoria).

Permissões novas no módulo `restaurante` (ajustáveis na matriz): Gerente tudo; Vendedor ver e cadastrar;
Caixa ver, cadastrar e receber.

## Publicação

1. Colar o `servidor/servidor-colar.js` novo no Worker.
2. Publicar `firestore.rules` (regras de `lotes`, `mesas`, `comandas`) e `firestore.indexes.json` (3 índices novos).
3. Os portais sobem sozinhos com o push no repositório.
