# DATACON — Homologação final (item 47)

Ambiente de testes separado da produção: projeto `datacon-homolog` (faixa amarela no topo do sistema).
Roteiro automático: `tests/isolamento.mjs` (ou o workflow "Homologação" no GitHub). Ele recusa rodar fora da homologação,
cria empresas e pessoas de teste próprias e grava `resultado-isolamento.json`.

| Item do documento | Onde é testado | Tipo |
|---|---|---|
| Cadastro de empresas e aprovação | isolamento.mjs — preparação e Etapa 1 | automático (real) |
| Cadastro de gerentes e vendedores, permissões | Etapa 1 e testes 3, 4, 9, 10 | automático (real) |
| Vendas, pagamentos, cancelamentos, devoluções | Etapas 4 e 5 | automático (real) |
| Transferências e inventário | Etapa 3 | automático (real) |
| Comissões e metas | Etapa 7 | automático (real) |
| Emissão fiscal (NFC-e) | manual, com a conta do provedor fiscal em ambiente de homologação da SEFAZ | depende do provedor |
| Integrações (Minhas Metas, CRM, webhook) | Etapas 7 e 8 (configuração, segurança e falha) + teste manual com os segredos reais | parcial automático |
| Falhas de internet e sincronização | contingência: teste no navegador (fila, ordem, recusa, reenvio sem duplicar) + idempotência no servidor | automático + manual no celular |
| Segurança e os 12 testes obrigatórios de isolamento | testes 1 a 12 | automático (real) |
| Backups | `tests/restauracao.sh` | automático (real, gcloud) |

## Ordem para liberar a produção
1. `datacon-homolog` publicado e `node isolamento.mjs` com **todos aprovados**.
2. `./tests/restauracao.sh datacon-homolog` aprovado.
3. Teste manual no celular (instalar o app, vender sem internet, voltar a internet, conferir protocolo único).
4. NFC-e em homologação da SEFAZ com uma loja real.
5. `scripts/backup-config.sh datacon-prod`, publicar em `datacon-prod`, criar o proprietário e ligar as integrações.
