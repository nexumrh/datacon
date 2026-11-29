# DATACON

Plataforma SaaS multiempresa de gestão para lojas de aparelhos e acessórios: vendas, estoque, caixa, financeiro,
compras, metas, suporte e administração empresarial. Cada empresa tem um ambiente isolado; o proprietário da
plataforma administra somente a plataforma e não tem acesso aos dados privados das empresas.

| Pasta | Conteúdo |
|---|---|
| `web/` | Aplicação (React + TypeScript + Vite), PWA para computador, tablet e celular (DATACON Mobile) |
| `functions/` | Cloud Functions (TypeScript): toda operação sensível, validação de permissões e auditoria |
| `functions/src/lib/` | Núcleo compartilhado: matriz de permissões, validações e auditoria encadeada |
| `firestore.rules`, `storage.rules` | Regras de segurança (isolamento por empresa) |
| `tests/` | Testes obrigatórios de isolamento, rodando contra a homologação |
| `scripts/` | Criação do proprietário da plataforma |
| `docs/` | Arquitetura, implantação e pendências |

Documentação: [Arquitetura](docs/ARQUITETURA.md) · [Implantação](docs/IMPLANTACAO.md) · [Pendências e integrações externas](docs/PENDENCIAS.md)
