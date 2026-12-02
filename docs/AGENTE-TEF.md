# Agente DATACON TEF (pinpad no cabo USB)

O DATACON CAIXA roda no navegador e não fala direto com o pinpad. Quem fala é o **Agente DATACON TEF**: um programa
pequeno instalado no computador do caixa, que usa a biblioteca da empresa de TEF (PayGo PGWebLib, CliSiTef, Auttar,
Cappta…) para conversar com o pinpad e com a adquirente.

O caixa já está pronto (versão 4.0.0): quando a empresa escolhe **Pinpad no cabo USB (TEF)** em
Configurações → Maquininha integrada, crédito, débito e PIX do caixa passam pelo agente. Falta só o agente, que é
feito junto com a homologação da empresa de TEF escolhida.

## Onde o agente roda

- No próprio computador do caixa, ouvindo só em `http://127.0.0.1:7171` (a porta pode mudar na configuração).
- Precisa aceitar CORS da origem `https://nexumrh.github.io` e responder ao pré-voo de rede privada
  (`Access-Control-Allow-Private-Network: true`), que o Chrome exige para páginas HTTPS chamarem o localhost.
- Nunca escuta na rede (0.0.0.0): só no 127.0.0.1.

## Protocolo

### `GET /status`

Resposta: `{ "ok": true, "versao": "1.0.0", "pinpad": true, "empresaTef": "PayGo" }`

### `POST /tef/venda`

Pedido:

```json
{ "valor": 249.9, "forma": "CREDITO", "parcelas": 3, "referencia": "VEN-000123", "codigoLoja": "12345", "operador": "Carla Mendes" }
```

- `forma`: `CREDITO`, `DEBITO` ou `PIX`.
- `valor`: em reais, com 2 casas.
- O agente só responde quando a transação terminar (aprovada, negada ou cancelada no pinpad). O caixa espera até 4 minutos.

Resposta:

```json
{ "aprovado": true, "nsu": "123456", "autorizacao": "A1B2C3", "bandeira": "VISA", "mensagem": "Transação aprovada", "comprovanteCliente": "texto do comprovante", "comprovanteLoja": "texto do comprovante" }
```

Negada: `{ "aprovado": false, "mensagem": "Saldo insuficiente" }`.

O caixa lança o pagamento com `tipoConfirmacao: TEF_PINPAD`, NSU e autorização (obrigatórios), que vão para a
conciliação. A confirmação da transação no TEF (o "confirma" depois de gravar a venda) é responsabilidade do agente:
confirmar quando o caixa responder `POST /tef/confirmar { nsu }` — **a implementar junto com a homologação**; até lá
o agente confirma ao aprovar.

### `POST /tef/cancelar` (a implementar)

`{ "nsu": "123456", "valor": 249.9 }` → `{ "ok": true }`. Usado no estorno pelo caixa.

## Roteiro para ligar

1. Contratar a empresa de TEF (PayGo, SiTef/Fiserv, Auttar ou Cappta) e pedir o kit de homologação para sistema web.
2. Desenvolver o agente (Windows) com a biblioteca da empresa de TEF, seguindo este protocolo.
3. Homologar com a empresa de TEF (roteiro de testes dela).
4. Instalar o agente e o pinpad no computador do caixa; em Configurações → Maquininha integrada, escolher
   **Pinpad no cabo USB (TEF)** e tocar em **Testar o agente neste computador**.
