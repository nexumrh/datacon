#!/usr/bin/env bash
# Teste de restauração (item 44: "testar regularmente a recuperação dos backups"). Rodar na HOMOLOGAÇÃO, todo mês.
# 1) grava uma marca, 2) exporta o banco, 3) importa num banco separado, 4) compara empresa por empresa, 5) apaga o banco de teste.
# Uso: GOOGLE_APPLICATION_CREDENTIALS=conta-homolog.json ./tests/restauracao.sh datacon-homolog
set -euo pipefail
P="${1:?projeto de homologação}"; [[ "$P" == *homolog* ]] || { echo "Só roda em projeto de homologação."; exit 1; }
B="gs://${P}-backups/teste-restauracao/$(date +%Y%m%d-%H%M)"; DB=restauracao-teste
cd "$(dirname "$0")"
MARCA=$(node restauracao.mjs marcar)
echo "Marca gravada: $MARCA"
gcloud firestore export "$B" --project="$P" --async=false
gcloud firestore databases create --database="$DB" --location=southamerica-east1 --project="$P" 2>/dev/null || echo "(banco de teste já existia)"
gcloud firestore import "$B" --database="$DB" --project="$P" --async=false
node restauracao.mjs comparar "$DB" "$MARCA" | tee resultado-restauracao.txt
gcloud firestore databases delete --database="$DB" --project="$P" --quiet
gcloud storage rm -r "$B" --quiet
grep -q "^RESTAURACAO OK" resultado-restauracao.txt
