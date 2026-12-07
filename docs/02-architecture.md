# 02 — Arquitetura de Software: Monólito Modular

## 1. Estilo Arquitetural

O **Konnexy Menu** adota um **Monólito Modular** construído sobre **Next.js App Router** e **TypeScript Strict**, hospedado como uma única unidade de deploy conectada ao **Neon PostgreSQL**.

### Por que Monólito Modular (e não Microserviços)?
- Elimina latência de rede entre domínios fortemente coesos (catálogo, mesas, pedidos, chamados).
- Permite **transações ACID reais** em PostgreSQL abrangendo pedidos, itens, idempotência e auditoria.
- Reduz complexidade operacional e custo de infraestrutura para um Micro-SaaS.
- Mantém fronteiras claras de domínio via módulos isolados e contratos explícitos, preservando facilidade de manutenção.

---

## 2. Estrutura de Diretórios e Módulos

```text
src/
├── app/                         # Camada HTTP / App Router (páginas, layouts, Route Handlers)
│   ├── api/health/              # Healthcheck sem exposição de segredos
│   ├── layout.tsx               # Root layout acessível
│   └── page.tsx                 # Shell da fundação
├── db/                          # Camada de persistência (server-only)
│   ├── client.ts                # Pool Neon Serverless + Drizzle + withTenantTransaction
│   ├── schema/                  # Schemas Drizzle por domínio
│   └── rls/                     # Políticas Row-Level Security
├── shared/                      # Kernel compartilhado (sem regras comerciais específicas)
│   ├── config/env.ts            # Validação estrita de variáveis de ambiente com Zod
│   ├── domain/                  # Primitivos de domínio (Money/Cents, DomainError)
│   ├── security/                # TenantContext, RBAC, Idempotency
│   └── ui/                      # Componentes base shadcn/ui acessíveis
└── modules/                     # Bounded Contexts (cada um com index.ts público)
    ├── tenancy/                 # Estabelecimentos e personalização visual
    ├── auth/                    # Sessão Neon Auth e autorização de memberships
    ├── catalog/                 # Categorias, produtos, preços e adicionais
    ├── tables/                  # Mesas, códigos e QR Codes
    ├── service-calls/           # Solicitações de atendimento
    ├── orders/                  # Pedidos internos e fluxo de confirmação
    ├── subscriptions/           # Gestão master de assinaturas e planos
    └── tag-integration/         # Contrato desacoplado com Konnexy Tag
```

---

## 3. Fronteiras e Camadas por Módulo

Cada módulo em `src/modules/<nome>/` segue a organização interna:
- `domain/` — regras puras de negócio, invariantes, tipos e validações Zod (testáveis em isolamento sem banco).
- `application/` — casos de uso (transações, checagem de autorização, coordenação de repositórios).
- `infrastructure/` — queries Drizzle (sempre `server-only`, usando `withTenantTransaction`).
- `index.ts` — superfície pública única exportada para outros módulos e para `src/app/`.

Regras aplicadas via ESLint (`no-restricted-imports`):
- Proibido importar caminhos profundos de outro módulo (`@/modules/<outro>/infrastructure/*`).
- Proibido importar `src/db/*` ou `src/shared/config/env` fora da camada server-only.

---

## 4. Data Access Layer (DAL) e Next.js App Router

Seguindo o [Next.js Data Security Guide](https://nextjs.org/docs/app/guides/data-security):
- **Server Components por padrão**: leitura de dados ocorre no servidor via funções do DAL que validam sessão/escopo antes de consultar o banco.
- **DTOs explícitos**: funções do DAL retornam apenas os campos necessários à UI, nunca registros completos de tabelas.
- **Proteção de fronteira**: todo módulo de banco, env e autenticação importa `'server-only'` para falhar o build caso seja importado acidentalmente por um Client Component.
- **Mutações**: realizadas via Route Handlers ou Server Actions com validação Zod, checagem de permissão no servidor e chave de idempotência em operações críticas.

---

## 5. Estratégia de Ambientes

| Ambiente | `APP_ENV` | Banco Neon | Autenticação | Uso |
| --- | --- | --- | --- | --- |
| **Development** | `development` | Branch `dev` dedicada no Neon | Instância Neon Auth dev | Desenvolvimento local (`pnpm dev`) |
| **Preview** | `preview` | Branch efêmera/preview por PR no Neon | Instância Neon Auth preview | Validação de Pull Requests e homologação |
| **Production** | `production` | Branch `main` protegida no Neon | Instância Neon Auth prod | Operação real (nenhum deploy nesta etapa) |
| **Test** | `test` | Branch de teste isolada ou testes unitários sem rede | Mock controlado apenas em suite de testes | Vitest e Playwright em CI |

Arquivos modelo versionados: `.env.example`, `.env.development.example`, `.env.preview.example`, `.env.production.example`. Nenhum arquivo `.env*` real com credenciais é commitado.

---

## 6. Auditoria de Procedência e Compatibilidade de Agent Skills

Conforme exigido antes de instalar skills externas, foram verificadas as 4 fontes de referência:

| Repositório | Procedência | Compatibilidade / Decisão |
| --- | --- | --- |
| `vercel-labs/agent-skills` | Oficial Vercel Labs | Procedência verificada. CLI `npx skills` requer Node.js >= 22.20; ambiente atual roda Node.js 20.19.0. Diretrizes de React/Next.js/Web Design incorporadas em `AGENTS.md` e `docs/`. |
| `vercel/next.js` (`canary/skills`) | Oficial Next.js (Vercel) | Procedência verificada. Mantido no repositório oficial para evitar drift. Não instalado via CLI devido ao requisito Node >= 22.20; padrões de App Router e segurança aplicados diretamente. |
| `neondatabase/agent-skills` | Oficial Neon | Procedência verificada. Padrões de Neon Serverless, Neon Auth (`neon_auth` schema) e Drizzle aplicados diretamente em `src/db/`. |
| `emilkowalski/skills` | Autor oficial Emil Kowalski | Procedência verificada. Diretrizes de polimento visual, micro-interações e acessibilidade de movimento incorporadas em `docs/06-design-system.md`. |

**Decisão**: Nenhuma skill externa foi instalada automaticamente via `npx skills` para evitar incompatibilidade de runtime (Node 20.19.0 vs >= 22.20) e manter controle estrito de dependências na fundação. Quando o ambiente migrar para Node 22 LTS+, a instalação auditada e pinada poderá ser avaliada.
