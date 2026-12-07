# AGENTS.md — Konnexy Menu

Este documento define as **regras obrigatórias de engenharia, arquitetura e segurança** para qualquer agente de IA ou engenheiro que trabalhe neste repositório. O descumprimento de qualquer regra abaixo invalida a entrega.

---

## 1. Escopo do Produto e Restrições Absolutas

**Konnexy Menu** é um Micro-SaaS multi-tenant de cardápio digital, solicitação de atendimento e pedidos internos em mesas (NFC e QR Code) para restaurantes, cafeterias, padarias e estabelecimentos alimentícios.

### Proibições (NUNCA implementar)
- **Não** implementar delivery, marketplace, PDV, emissão fiscal (NF-e/NFC-e), controle de estoque ou pagamentos online.
- **Não** modificar o repositório existente do **Konnexy Tag**. Toda integração deve ser desacoplada via contratos versionados.
- **Não** utilizar Supabase (banco, auth, storage ou SDK). A stack oficial é **Neon PostgreSQL + Neon Auth + Drizzle ORM**.
- **Não** criar microserviços ou múltiplos deployables. A arquitetura é **monólito modular** em Next.js App Router.
- **Não** utilizar dados simulados (mocks/fixtures/hardcoded data) em fluxos de produção.
- **Não** alterar contratos públicos (API, webhooks, integração Tag, schemas exportados) sem documentar em `docs/` e adicionar testes de compatibilidade.
- **Não** ignorar erros de TypeScript (`@ts-ignore`, `@ts-expect-error` sem justificativa auditada, `any`), desabilitar regras de ESLint ou pular validações para concluir build.
- **Não** realizar deploy em produção sem aprovação explícita.

---

## 2. Arquitetura de Monólito Modular

A aplicação é organizada em módulos de domínio em `src/modules/<modulo>/`:

- `tenancy`: estabelecimentos, slugs, personalização visual.
- `auth`: integração Neon Auth, sessão no servidor, resolução de membership e RBAC.
- `catalog`: categorias, produtos, preços em centavos, grupos de adicionais e adicionais.
- `tables`: mesas, códigos, QR Code e vínculos com tags.
- `service-calls`: solicitações de atendimento na mesa.
- `orders`: pedidos internos com confirmação obrigatória pelo funcionário e proteção contra duplicação.
- `subscriptions`: painel master de assinaturas e status operacional dos tenants.
- `tag-integration`: adaptador desacoplado e verificação de contratos com Konnexy Tag.

### Regras de Fronteira
1. Um módulo **só pode importar** de outro módulo através do seu ponto de entrada público (`src/modules/<modulo>/index.ts`). Importar arquivos internos de outro módulo é proibido.
2. Código que acessa banco de dados, variáveis sensíveis ou validação de sessão deve importar `'server-only'` no topo do arquivo.
3. Componentes Client (`'use client'`) **nunca** podem importar de `src/db/*`, `src/shared/config/env` ou qualquer módulo server-only.
4. Toda validação de entrada (Server Actions, Route Handlers, parâmetros de URL, payloads de integração) deve usar **Zod**.

---

## 3. Segurança Multi-Tenant e Dados

Referências obrigatórias: [Next.js Data Security Guide](https://nextjs.org/docs/app/guides/data-security) e [OWASP API Security Top 10](https://api-security.owasp.org/).

1. **Isolamento em profundidade (Defense-in-Depth)**:
   - Toda tabela de domínio de estabelecimento possui `tenant_id NOT NULL` indexado.
   - Todas as queries e mutações devem executar dentro de um contexto autenticado/escopado (`withTenantTransaction`), definindo `SET LOCAL app.current_tenant_id` para ativar as políticas de **Row-Level Security (RLS)** no PostgreSQL.
   - Nunca confiar em `tenant_id` vindo diretamente do cliente para rotas autenticadas; resolver o tenant a partir da sessão + membership verificada no servidor.
2. **Autorização no servidor (BOLA/BFLA)**:
   - Toda Server Action, Route Handler e Data Access Layer (DAL) deve validar autenticação, vínculo com o tenant (`tenant_memberships`) e papel (`owner`, `manager`, `staff`, `master_admin`) antes de ler ou mutar dados.
   - Retornar apenas DTOs explícitos — nunca retornar entidades brutas do banco ou campos sensíveis.
3. **Valores monetários**:
   - **Sempre** armazenar, trafegar e calcular valores monetários como **inteiros em centavos** (`integer` no PostgreSQL, tipo `Cents` em `src/shared/domain/money.ts`). Nunca usar `float`/`double` para dinheiro.
4. **Transações e Anti-Duplicação**:
   - Operações críticas (criação de pedido, confirmação pelo funcionário, criação de solicitação de atendimento, alteração de assinatura) devem ser **transacionais** (`db.transaction`).
   - Criação de pedidos e chamadas de atendimento exige `idempotency_key` única por `(tenant_id, scope, key)` com payload hash para impedir duplicação por reenvio ou clique duplo.
5. **Segredos**:
   - Nenhum segredo (chaves, tokens, `DATABASE_URL`, segredos HMAC) pode usar prefixo `NEXT_PUBLIC_` ou ser serializado em props de Client Components.

---

## 4. Banco de Dados e Migrations

1. Toda alteração de schema em `src/db/schema/` exige **migration SQL versionada** gerada via `pnpm db:generate` em `drizzle/`.
2. **Nunca** usar `drizzle-kit push` em staging/preview ou produção.
3. Migrations devem ser revisáveis, determinísticas e manter políticas RLS atualizadas para novas tabelas multi-tenant.
4. Ambientes (`development`, `preview`, `production`) devem utilizar bancos/branches Neon isolados e credenciais distintas.

---

## 5. Dependências e Procedência de Skills

1. **Dependências com versões controladas**: instalar pacotes com versões exatas no `package.json` (evitar faixas abertas `^`/`~` em dependências críticas) e manter `pnpm-lock.yaml` commitado.
2. **Auditoria de Skills externas**: antes de instalar qualquer agent skill externa, verificar repositório oficial, commit/tag, licença e compatibilidade de runtime.
   - Referências auditadas nesta fundação:
     - `vercel-labs/agent-skills` (oficial Vercel Labs)
     - `vercel/next.js` (`canary/skills`, oficial Next.js)
     - `neondatabase/agent-skills` (oficial Neon)
     - `emilkowalski/skills` (autor oficial Emil Kowalski)
   - Nota de compatibilidade: o CLI `npx skills` requer Node.js >= 22.20, enquanto o ambiente atual utiliza Node.js 20.19.0. Não instalar skills via CLI não verificado em runtime incompatível; aplicar as diretrizes oficiais diretamente na documentação e configurações do projeto.

---

## 6. Interface, Acessibilidade e Testes

1. **Mobile-first e WCAG 2.1 AA**:
   - Contraste mínimo de 4.5:1 para texto normal e 3:1 para texto grande/componentes UI (inclusive em temas personalizados por estabelecimento).
   - Alvos de toque mínimos de 44x44px em ações principais do cardápio mobile.
   - Navegação completa por teclado, foco visível, landmarks semânticos (`header`, `main`, `nav`, `footer`) e respeito a `prefers-reduced-motion`.
2. **Testes (Vitest + Playwright)**:
   - Seguir [Playwright Best Practices](https://playwright.dev/docs/best-practices): locators voltados ao usuário (`getByRole`, `getByLabel`, `getByText`), assertions web-first, zero `waitForTimeout`, contextos isolados.
   - **Nunca** declarar testes aprovados sem executá-los e verificar a saída real.

---

## 7. Checklist Obrigatório Antes de Concluir Qualquer Alteração

Executar e confirmar saída real com código de saída `0`:

```bash
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm build
```

E, quando houver mudanças de UI/rotas:

```bash
pnpm test:e2e
```
