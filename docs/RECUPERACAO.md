# DATACON — Plano de backup e recuperação de desastres (item 44)

## O que existe
| Camada | Como | Retenção | Ponto de recuperação |
|---|---|---|---|
| Recuperação pontual (PITR) do Firestore | `scripts/backup-config.sh` | 7 dias | qualquer minuto dos últimos 7 dias |
| Backup gerenciado diário do Firestore | `scripts/backup-config.sh` | 14 dias | 1 por dia |
| Exportação completa semanal | função `exportacaoSemanal` (domingo, 3h) → `gs://PROJETO-backups/firestore/AAAA-MM-DD` | 180 dias, trava de 30 dias contra apagamento | 1 por semana |
| Documentos (Storage) | versionamento + exclusão recuperável | 30 dias | versão anterior de cada arquivo |
| Proteção contra exclusão | proteção de exclusão do banco; regras sem `delete`; exclusões no sistema são lógicas | — | — |
| Histórico de versões dos registros | auditoria com antes/depois (cadeia de hash) e históricos de cada venda, pedido, assistência | permanente | — |
| Monitoramento de integridade | função `verificacaoIntegridade` (todo dia, 4h30) | 14 dias de resultado no painel | — |

Meta: perder no máximo alguns minutos de dados (PITR) e voltar a operar em até 4 horas.

## Cenários
1. **Uma empresa apagou ou alterou dados por engano** (ex.: ajuste de estoque errado em massa):
   restaure o ponto anterior num banco separado (`gcloud firestore databases clone --snapshot-time=...` ou `restore` do
   backup) e rode `scripts/restaurar-empresa.mjs EMPRESA banco` (compara) e depois com `--aplicar "motivo"`.
   Só essa empresa é tocada; nada é apagado; a recuperação entra na auditoria da empresa.
2. **Banco inteiro corrompido ou perdido**: restaure o backup gerenciado mais recente num banco novo e aponte o projeto
   para ele (ou importe a exportação semanal). Confira com `verificarIntegridadeAgora` no painel antes de liberar.
3. **Documento corrompido no Storage** (aparece na verificação de integridade): restaure a versão anterior do objeto
   (`gcloud storage cp gs://BUCKET/tenants/...#GERACAO ...`). O SHA-256 guardado confirma o original.
4. **Projeto inteiro indisponível**: o código está no GitHub; crie projeto novo (IMPLANTACAO.md), importe a última
   exportação semanal do bucket de backup e restaure os documentos.

## Teste periódico (obrigatório)
Todo mês, na homologação: `./tests/restauracao.sh datacon-homolog`. O resultado fica no painel da plataforma
(Logs técnicos → Testes de restauração). Teste reprovado = corrigir antes de qualquer publicação.
