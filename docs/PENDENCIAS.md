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

## Dependências externas
- Plano Blaze do Firebase (Functions, Storage, backups).
- Identity Platform (MFA TOTP e função antes do login).
- Cobrança automática das assinaturas: provedor de pagamentos (a definir).
- NFC-e: provedor fiscal autorizado, certificado digital A1, CSC e inscrição estadual de cada empresa.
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
- Dados pessoais de clientes criptografados com chave no Cloud KMS (Etapa 4).
- Gerente vê a equipe das próprias lojas por função filtrada no servidor (não lê a coleção de usuários inteira).
