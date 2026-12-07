# 08 — Roadmap de Desenvolvimento: Konnexy Menu

> **Status Atual**: **Fase 0 (Fundação)** em execução. As fases comerciais (1 a 5) só serão iniciadas após aprovação explícita desta fundação.

---

## Fase 0 — Fundação (Etapa Atual)
- [x] Inspeção do repositório e inicialização Git dedicada.
- [x] Documentação completa (PRD, Arquitetura, Banco, Segurança, Integração Tag, Design System, Testes, Roadmap) e `AGENTS.md`.
- [x] Monólito modular em Next.js App Router + TypeScript Strict + ESLint com fronteiras de módulos.
- [x] Tailwind CSS + base shadcn/ui acessível.
- [x] Ambientes separados (`development`, `preview`, `production`) com validação Zod server-only.
- [x] Modelo de dados multi-tenant Drizzle + políticas PostgreSQL RLS + migration inicial versionada.
- [x] Contratos iniciais de domínio (centavos, TenantContext/RBAC, idempotência, contrato HMAC Konnexy Tag).
- [x] Vitest, Playwright e pipeline de validação no GitHub Actions.
- [x] Validação real de lint, typecheck, testes e build (sem deploy em produção).

---

## Fase 1 — Autenticação, Multi-Tenancy e Painel Master de Assinaturas
- Integração completa com Neon Auth (login, logout, sessão no servidor).
- Onboarding de estabelecimentos e gestão de `tenant_memberships` (`owner`, `manager`, `staff`).
- Painel Master (`/master`) para gestão de tenants, planos e status de assinatura (`trial`, `active`, `past_due`, `suspended`, `cancelled`).
- Testes de isolamento multi-tenant reais contra PostgreSQL com RLS ativo.

---

## Fase 2 — Catálogo e Personalização Visual
- CRUD completo de categorias, produtos, preços em centavos, grupos de adicionais e adicionais.
- Personalização visual do estabelecimento (logo, cores com validação automática de contraste WCAG AA, banner).
- Cardápio digital público mobile-first (`/m/[tenantSlug]`) em Server Components com cache controlado.

---

## Fase 3 — Mesas, QR Code e Integração Konnexy Tag
- CRUD de mesas por estabelecimento e geração de QR Codes individuais.
- Resolução de acesso por mesa (`/m/[tenantSlug]?t=...` e `/t/[externalTagId]`).
- Endpoint `/api/v1/integrations/tag/events` com assinatura HMAC-SHA256 e testes de contrato.

---

## Fase 4 — Solicitação de Atendimento e Pedidos Internos
- Solicitação de atendimento na mesa (chamar garçom, pedir conta, outros) com fila operacional.
- Carrinho e envio de pedido interno com `idempotency_key` transacional.
- Painel operacional para funcionários confirmarem (`confirmed`) ou cancelarem (`cancelled`) pedidos e encerrarem chamados.
- Atualização em tempo real / polling resiliente e trilha de auditoria.

---

## Fase 5 — Hardening, Observabilidade e Prontidão para Produção
- Rate limiting distribuído nas rotas públicas de mesa.
- Testes E2E completos cobrindo todas as personas e testes de carga básicos.
- Observabilidade estruturada (logs sem PII/segredos, métricas de erro/latência).
- Checklist final de segurança OWASP e aprovação para primeiro deploy em produção.
