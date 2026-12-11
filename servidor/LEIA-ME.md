# Servidor do DATACON (Cloudflare Workers, plano grátis)

O mesmo código das funções (`functions/src`) empacotado num arquivo só, igual ao servidor da NexumCell.
Firebase no plano **Spark** (grátis): Authentication + Firestore. Nada de Blaze.

| Arquivo | Para quê |
|---|---|
| `servidor-colar.js` | o servidor inteiro: **cole no editor do Worker** |
| `rotinas.mjs` | rotinas agendadas e backup (rodam no GitHub Actions) |
| `compat/` | substitutos grátis do firebase-admin/firebase-functions (REST do Firestore e do Authentication) |

Gerar de novo depois de mudar algo em `functions/src`: `cd servidor && npm ci && npm run build` (e fazer commit dos dois arquivos).

## Publicar (painel da Cloudflare)

1. Workers & Pages → Create → Worker → nome `datacon` → Deploy.
2. Edit code → apague tudo → cole o `servidor-colar.js` inteiro → Deploy.
3. Settings → Runtime → Compatibility flags: adicione `nodejs_compat` (compatibility date 2026-11-01 ou mais nova).
4. Settings → Variables and Secrets:

| Nome | Tipo | Valor |
|---|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | Secret | o JSON inteiro da conta de serviço do Firebase |
| `CHAVE_MESTRA` | Secret | 32 bytes em base64 (gere com `openssl rand -base64 32`). **Guarde uma cópia offline**: sem ela os dados cifrados de clientes não abrem |
| `ORIGENS` | Text | `https://nexumrh.github.io` |
| `APP_URL` | Text | `https://nexumrh.github.io/datacon` |
| `BREVO_API_KEY` | Secret | (opcional) chave de API do Brevo: e-mails automáticos de cadastro, aprovação e reprovação |
| `BREVO_REMETENTE` | Text | (opcional) e-mail remetente verificado no Brevo |
| `BREVO_REMETENTE_NOME` | Text | (opcional) `DATACON` |
| `MINHAS_METAS_SEGREDO` | Secret | (opcional) segredo compartilhado com o servidor da NexumCell (lá a variável se chama `DATACON_SEGREDO`). Com ele, as vendas pagas de todas as empresas vão para o app Minhas Metas poucos minutos depois da venda (rotina de 5 em 5 minutos) e, por garantia, de hora em hora |

5. Teste: abra `https://datacon.SEU-USUARIO.workers.dev/saude` → `{"ok":true,"servidor":"DATACON",...}`.

## Limites do plano grátis (o que muda em relação ao Blaze)

- Worker: 100 mil pedidos/dia e 10 ms de CPU por pedido (espera de rede não conta). Painéis muito grandes podem passar do limite.
- Firestore Spark: 50 mil leituras, 20 mil gravações e 1 GiB por dia/total.
- Gatilhos do Firestore (comissão por venda, aviso de nova venda, webhook) rodam logo depois da resposta, no próprio Worker.
- Rotinas agendadas: GitHub Actions a cada ~5 min (`.github/workflows/rotinas.yml`); a sincronização do suporte (antes a cada 2 min) fica a cada 5–15 min.
- Chave de proteção dos dados (no lugar do Cloud KMS): segredo `CHAVE_MESTRA`.
- Arquivos (documentos, comprovantes): guardados no próprio Firestore em pedaços de 700 KB (coleção `_arquivos`, fechada nas regras).
- Backup: cópia completa cifrada semanal como artefato do GitHub por 90 dias (`.github/workflows/backup.yml`), no lugar do PITR/backup gerenciado.
- Verificação em duas etapas: própria do DATACON (aplicativo autenticador, código conferido pelo servidor), no lugar da do Identity Platform.
