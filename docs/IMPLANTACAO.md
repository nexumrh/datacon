# DATACON — Implantação (homologação e produção)

Repita para `datacon-homolog` e, depois de aprovado, para `datacon-prod`.

1. **Criar o projeto** no Console Firebase e mudar para o plano **Blaze** (necessário para Cloud Functions, Storage e
   backup). Crie um alerta de orçamento em Faturamento.
2. **Authentication**: ative *E-mail/senha*. Em *Configurações > Identity Platform*, faça o upgrade e ative
   **Autenticação multifator > TOTP**. Em *Domínios autorizados*, inclua o domínio do Hosting.
3. **Firestore**: crie o banco em `southamerica-east1` (modo produção).
4. **Storage**: crie o bucket padrão em `southamerica-east1`.
5. **App da Web**: em *Configurações do projeto > Seus apps*, crie um app Web e copie o `firebaseConfig` para
   `web/.env.homolog` (ou `.env.prod`), seguindo `web/.env.example`.
6. **Conta de serviço** (só para o deploy e os testes): *Configurações > Contas de serviço > Gerar nova chave*.
   Nunca coloque no GitHub.
7. **Chave de criptografia dos clientes (Cloud KMS)**, no Google Cloud Console do mesmo projeto:
   ```
   gcloud kms keyrings create datacon --location southamerica-east1
   gcloud kms keys create dados-clientes --keyring datacon --location southamerica-east1 --purpose encryption --rotation-period 365d --next-rotation-time $(date -u -d '+365 days' +%Y-%m-%dT%H:%M:%SZ)
   gcloud kms keys add-iam-policy-binding dados-clientes --keyring datacon --location southamerica-east1 \
     --member serviceAccount:NUMERO-DO-PROJETO-compute@developer.gserviceaccount.com --role roles/cloudkms.cryptoKeyEncrypterDecrypter
   ```
   (conta padrão das Cloud Functions de 2ª geração; o número do projeto está em Configurações do projeto.)
   Parâmetro `KMS_CHAVE` das Functions: `projects/PROJETO/locations/southamerica-east1/keyRings/datacon/cryptoKeys/dados-clientes`.
   Ative os registros de acesso a dados do Cloud KMS (IAM > Registros de auditoria > Cloud KMS > Leitura de dados).
8. **Publicar**:
   ```
   cd functions && npm ci && cd ../web && npm ci && npm run build:homolog && cd ..
   firebase deploy --project homolog --only firestore,storage,functions,hosting
   ```
   Parâmetro `APP_URL` das Functions: endereço do Hosting (ex.: https://datacon-homolog.web.app).
9. **Proprietário**: `node scripts/criar-proprietario.mjs seu@email.com "Seu Nome"`, crie a senha pelo link, entre e
   ative a verificação em duas etapas (obrigatória para o painel da plataforma).
10. **Testes de isolamento** (somente homologação):
   ```
   cd tests && npm ci
   GOOGLE_APPLICATION_CREDENTIALS=../conta-servico-homolog.json DATACON_WEB_CONFIG=web-config-homolog.json node isolamento.mjs
   ```
   `web-config-homolog.json` = o mesmo firebaseConfig em JSON. Todos os testes críticos precisam passar antes de publicar
   em produção.
11. **Backup**: `./scripts/backup-config.sh PROJETO` (liga PITR de 7 dias, backup diário de 14 dias, proteção contra
    exclusão do banco, bucket da exportação semanal e versionamento dos documentos). Depois publique as funções de novo.
    Plano completo e restauração: `docs/RECUPERACAO.md`. Teste de restauração mensal: `tests/restauracao.sh`.
12. **Gatilhos do Firestore (comissões)**: no primeiro deploy das funções `comissaoPorVenda` e `comissaoPorRecebivel`
    o Firebase pede para ativar o Eventarc e dar permissão à conta de serviço; aceite (é automático no `firebase deploy`).
13. **Integração com o Minhas Metas** (só para a empresa que usa o app Minhas Metas da NexumCell):
    - gere um segredo longo (ex.: `openssl rand -hex 32`);
    - no servidor da NexumCell (Cloudflare), crie o segredo `DATACON_METAS_SEGREDO` com esse valor e publique o
      `servidor-colar.js` novo;
    - no DATACON, o administrador da empresa abre **Metas → Integração com o app Minhas Metas**, informa o endereço
      `https://SEU-SERVIDOR/api/metas` e o mesmo segredo, liga e toca em **Enviar agora**;
    - as pessoas precisam estar cadastradas no Minhas Metas com o mesmo CPF; o retorno mostra quantas foram atualizadas
      e quais CPFs não existem lá.
14. **Suporte DATACON → CRM da NexumCell** (opcional; sem ela, a equipe responde pelo painel da plataforma em
    *Chamados do suporte*):
    - gere outro segredo longo (`openssl rand -hex 32`);
    - no servidor da NexumCell (Cloudflare), crie o segredo `DATACON_SUPORTE_SEGREDO` com esse valor e publique o
      `servidor-colar.js` novo;
    - no painel da plataforma DATACON (proprietário), *Chamados do suporte → Integração com o CRM*: informe
      `https://SEU-SERVIDOR/api/datacon-suporte` e o mesmo segredo, ligue e toque em **Testar conexão**.
15. **Documentos**: usam o bucket padrão do Storage (passo 4). Nada mais a configurar: o acesso é só pelas funções.
16. **Contingência e celular**: nada a configurar. O site é instalável (Android: "Instalar app"; iPhone: Compartilhar →
    "Adicionar à Tela de Início"). A limpeza automática das chaves de reenvio usa a política TTL do campo `expira`
    (criada pelo `firebase deploy --only firestore`).
17. **GitHub**: `ci.yml` verifica cada envio; `homologacao.yml` publica na homologação e roda o roteiro (segredos
    FIREBASE_SA_HOMOLOG, WEB_CONFIG_HOMOLOG e ENV_WEB_HOMOLOG no repositório).
18. **Portal do caixa** (repositório `datacon-caixa`): site separado no MESMO projeto Firebase
    (`firebase hosting:sites:create datacon-caixa-homolog`), publicado pelo próprio repositório (README de lá).
    Inclua o domínio dele em Authentication → Domínios autorizados.
