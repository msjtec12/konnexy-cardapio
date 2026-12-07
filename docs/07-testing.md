# 07 — Estratégia de Testes e Qualidade

Referência obrigatória: [Playwright Best Practices](https://playwright.dev/docs/best-practices).

---

## 1. Pirâmide de Testes

| Camada | Ferramenta | Escopo | Execução |
| --- | --- | --- | --- |
| **Análise Estática** | TypeScript Strict + ESLint | Tipos estritos, fronteiras de módulos, regras de segurança e acessibilidade JSX | Local e CI |
| **Testes Unitários e de Contrato** | Vitest | Regras de domínio (`money.ts`), RBAC e `TenantContext`, validação de idempotência, verificação HMAC do Konnexy Tag, validação de env | Local e CI |
| **Testes de Integração / Banco** | Vitest + Neon branch de teste | Políticas RLS multi-tenant (provar que Tenant A não lê nem altera Tenant B), transações e constraints de idempotência | CI (etapas comerciais) |
| **Testes End-to-End (E2E)** | Playwright | Rotas reais renderizadas pelo Next.js, headers de segurança, contratos HTTP, acessibilidade básica e jornadas completas | Local e CI |

---

## 2. Boas Práticas Obrigatórias no Playwright

1. **Locators voltados ao usuário**: priorizar `getByRole`, `getByLabel`, `getByPlaceholder`, `getByText`. Evitar seletores frágeis baseados em classes CSS ou estrutura DOM interna.
2. **Web-first assertions**: usar `await expect(locator).toBeVisible()`, `toHaveText()`, etc. **Nunca** usar `page.waitForTimeout()`.
3. **Isolamento completo**: cada teste executa em contexto limpo, sem depender da ordem de execução ou estado residual de outro teste.
4. **Cobertura de acessibilidade**: verificar landmarks, títulos, navegação por teclado e atributos ARIA essenciais nos fluxos críticos.
5. **Trace em falha**: `trace: 'on-first-retry'` e screenshot em falha configurados no `playwright.config.ts` para diagnóstico rápido no CI.

---

## 3. Gates de Qualidade no CI (GitHub Actions)

O workflow `.github/workflows/ci.yml` executa automaticamente em Pull Requests e pushes para `main`:

1. `pnpm install --frozen-lockfile`
2. `pnpm lint` (ESLint)
3. `pnpm typecheck` (`tsc --noEmit`)
4. `pnpm test:unit` (Vitest)
5. `pnpm db:check` (validação de consistência das migrations Drizzle)
6. `pnpm build` (build de produção Next.js sem ignorar erros)
7. `pnpm test:e2e` (Playwright contra o servidor Next.js compilado)

**Regra de ouro**: nenhum PR pode ser aprovado ou declarado pronto sem execução real e bem-sucedida de todos os gates.
