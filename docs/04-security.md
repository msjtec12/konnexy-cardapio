# 04 — Arquitetura de Segurança Multi-Tenant

Este documento alinha o **Konnexy Menu** ao [OWASP API Security Top 10 (2023)](https://api-security.owasp.org/) e ao [Next.js Data Security Guide](https://nextjs.org/docs/app/guides/data-security).

---

## 1. Princípios Fundamentais

1. **Zero Trust no Cliente**: nenhum parâmetro enviado pelo navegador (como `tenantId`, `priceCents`, `role`, `status`) é confiado para decisões de autorização ou cálculo financeiro.
2. **Isolamento Multi-Tenant em Camadas**: verificação de membership no servidor + filtro explícito `tenant_id` + PostgreSQL RLS (`FORCE ROW LEVEL SECURITY`).
3. **Segredos Estritamente no Servidor**: validação via `src/shared/config/env.ts` com `'server-only'`. Nenhum segredo usa `NEXT_PUBLIC_`.
4. **Menor Privilégio**: matriz RBAC explícita validada no servidor em toda ação protegida.

---

## 2. Matriz de Controle de Acesso (RBAC)

| Recurso / Ação | Cliente na Mesa (Público c/ Token de Mesa) | `staff` | `manager` | `owner` | `master_admin` |
| --- | :---: | :---: | :---: | :---: | :---: |
| Ler cardápio público do tenant ativo | Sim | Sim | Sim | Sim | Sim |
| Criar solicitação de atendimento (mesa válida) | Sim | Sim | Sim | Sim | Não |
| Criar pedido interno (`pending_confirmation`) | Sim | Sim | Sim | Sim | Não |
| Confirmar/cancelar pedido interno | Não | Sim | Sim | Sim | Não |
| Atender/encerrar chamado de mesa | Não | Sim | Sim | Sim | Não |
| Gerenciar catálogo, mesas e tema visual | Não | Não | Sim | Sim | Não |
| Gerenciar equipe do estabelecimento | Não | Não | Não | Sim | Não |
| Gerenciar assinaturas e suspender tenants | Não | Não | Não | Não | Sim |

---

## 3. Mapeamento OWASP API Security Top 10

| Risco OWASP | Mitigação no Konnexy Menu |
| --- | --- |
| **API1: Broken Object Level Authorization (BOLA)** | Toda leitura/escrita escopada por `tenant_id` resolvido da sessão + RLS no PostgreSQL. IDs de pedidos, mesas e itens sempre validados contra o `tenant_id` ativo. |
| **API2: Broken Authentication** | Sessões gerenciadas pelo Neon Auth com cookies `HttpOnly`, `Secure` e `SameSite=Lax`. Validação de sessão sempre executada no servidor (DAL). |
| **API3: Broken Object Property Level Authorization (BOPLA)** | Schemas Zod estritos (`strict()` / whitelist de campos) em todas as entradas e DTOs explícitos nas saídas. Preços de pedidos são sempre recalculados no servidor a partir do catálogo. |
| **API4: Unrestricted Resource Consumption** | Limites de tamanho de payload, paginação obrigatória em listagens, limite de itens por pedido e rate limiting por mesa/IP nas rotas públicas de pedidos e chamados. |
| **API5: Broken Function Level Authorization (BFLA)** | Guards explícitos (`assertTenantRole`, `assertMasterAdmin`) em todo caso de uso administrativo ou operacional. Rotas `/master/*` isoladas das rotas de estabelecimento. |
| **API6: Unrestricted Access to Sensitive Business Flows** | Proteção contra duplicação via `idempotency_key` transacional; confirmação obrigatória de pedido por funcionário autenticado; bloqueio de criação quando assinatura estiver `suspended` ou `cancelled`. |
| **API7: Server-Side Request Forgery (SSRF)** | URLs externas (como imagens de logo/produtos) validadas por allowlist de protocolos (`https:`) e domínios confiáveis; nenhuma chamada server-side para URLs arbitrárias fornecidas pelo usuário. |
| **API8: Security Misconfiguration** | Headers de segurança configurados em `next.config.ts` (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP`), `poweredByHeader: false`, validação estrita de envs no boot. |
| **API9: Improper Inventory Management** | Endpoints versionados (`/api/v1/...`), catálogo de contratos documentado em `docs/`, descontinuação controlada. |
| **API10: Unsafe Consumption of APIs** | Payload de integração com Konnexy Tag validado por assinatura HMAC-SHA256, janela de timestamp contra replay e schema Zod estrito. |

---

## 4. Proteção Contra Duplicação de Pedidos

1. O cliente gera uma `Idempotency-Key` (UUID v4 ou token de 16-128 caracteres seguros) por tentativa de envio de pedido.
2. O servidor calcula o SHA-256 do payload canônico.
3. Dentro da mesma transação PostgreSQL (`db.transaction`):
   - Insere na tabela `idempotency_keys` com constraint `UNIQUE (tenant_id, scope, idempotency_key)`.
   - Se a chave já existir com o **mesmo `request_hash`**, retorna o pedido já criado (idempotente, sem duplicar).
   - Se a chave já existir com **`request_hash` diferente**, retorna erro `409 Conflict` (`IDEMPOTENCY_KEY_REUSE_MISMATCH`).

---

## 5. Auditoria e Logs

- Eventos críticos (login administrativo, alteração de papel, confirmação/cancelamento de pedido, suspensão de assinatura, vinculação/revogação de tag) geram registro em `audit_logs`.
- Logs de aplicação nunca devem registrar senhas, cookies, tokens de sessão, `DATABASE_URL` ou segredos HMAC.
