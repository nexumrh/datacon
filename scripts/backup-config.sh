#!/usr/bin/env bash
# DATACON — liga backups, recuperação pontual e proteções no projeto informado (rodar UMA vez por ambiente).
# Uso: ./scripts/backup-config.sh datacon-prod   (precisa do gcloud logado com permissão de dono do projeto)
set -euo pipefail
P="${1:?informe o id do projeto (ex.: datacon-prod)}"
REGIAO=southamerica-east1
BUCKET="${P}-backups"
PN=$(gcloud projects describe "$P" --format="value(projectNumber)")
SA="${PN}-compute@developer.gserviceaccount.com"   # conta padrão das Cloud Functions de 2ª geração
echo "== $P =="

# 1. Recuperação pontual (PITR, 7 dias) e proteção contra exclusão do banco
gcloud firestore databases update --database='(default)' --enable-pitr --delete-protection --project="$P"

# 2. Backup gerenciado diário, retenção de 14 dias
gcloud firestore backups schedules create --database='(default)' --recurrence=daily --retention=14d --project="$P" \
  || echo "(o agendamento diário já existia)"

# 3. Bucket da exportação semanal: mesma região, sem acesso público, com trava de retenção de 30 dias e
#    exclusão automática depois de 180 dias
gcloud storage buckets create "gs://$BUCKET" --location="$REGIAO" --uniform-bucket-level-access --public-access-prevention --project="$P" || echo "(bucket já existe)"
cat > /tmp/ciclo.json <<'J'
{ "rule": [{ "action": { "type": "Delete" }, "condition": { "age": 180 } }] }
J
gcloud storage buckets update "gs://$BUCKET" --lifecycle-file=/tmp/ciclo.json --retention-period=30d
# a conta das funções exporta o banco e grava no bucket
gcloud projects add-iam-policy-binding "$P" --member="serviceAccount:$SA" --role=roles/datastore.importExportAdmin --condition=None >/dev/null
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:$SA" --role=roles/storage.objectAdmin >/dev/null

# 4. Documentos (Storage): versões antigas e exclusões recuperáveis por 30 dias
gcloud storage buckets update "gs://${P}.firebasestorage.app" --versioning --soft-delete-duration=30d \
  || gcloud storage buckets update "gs://${P}.appspot.com" --versioning --soft-delete-duration=30d

# 5. A exportação semanal usa este bucket
ENVF="$(dirname "$0")/../functions/.env.$P"; grep -q "^BACKUP_BUCKET=" "$ENVF" 2>/dev/null || echo "BACKUP_BUCKET=$BUCKET" >> "$ENVF"
echo "Pronto. Publique as funções de novo (firebase deploy --only functions -P $P) para a exportação semanal usar o bucket."
