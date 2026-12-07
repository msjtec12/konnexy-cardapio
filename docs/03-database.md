# 03 — Banco de Dados Multi-Tenant e Isolamento

## 1. Stack de Persistência

- **SGBD**: Neon PostgreSQL (serverless, com suporte a branching para `dev`, `preview` e `production`).
- **ORM**: Drizzle ORM (`drizzle-orm/neon-serverless`) com driver `@neondatabase/serverless`.
- **Migrations**: Versionadas em `drizzle/` via `drizzle-kit generate` (SQL explícito). Uso de `drizzle-kit push` proibido fora de testes descartáveis locais.
- **Autenticação**: Neon Auth (tabela de usuários gerenciada pelo provedor em schema `neon_auth`, referenciada via `user_id` em `tenant_memberships`).

---

## 2. Estratégia Multi-Tenant e Isolamento em Profundidade

Adotamos **Shared Database, Shared Schema com Isolamento Forte em Duas Camadas**:

1. **Camada de Banco (PostgreSQL Row-Level Security — RLS)**:
   - Todas as tabelas pertencentes a um estabelecimento possuem coluna obrigatória `tenant_id uuid NOT NULL REFERENCES tenants(id)`.
   - Políticas RLS em `src/db/rls/policies.sql` (e aplicadas via migration versionada) garantem que toda leitura e escrita só enxergue linhas onde:
     ```sql
     tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
     ```
   - `FORCE ROW LEVEL SECURITY` é habilitado nas tabelas multi-tenant.
   - O helper `withTenantTransaction(tenantId, fn)` em `src/db/client.ts` abre uma transação e executa `SELECT set_config('app.current_tenant_id', $1, true)` (`is_local = true`), garantindo que o contexto nunca vaze entre requisições no pool de conexões.

2. **Camada de Aplicação (TenantContext + Guards)**:
   - Toda consulta de negócio exige `TenantContext` resolvido no servidor.
   - Filtros explícitos `eq(table.tenantId, ctx.tenantId)` permanecem obrigatórios mesmo com RLS ativo (Defense-in-Depth).
   - Operações administrativas globais (`master_admin` no painel de assinaturas) usam contexto dedicado (`MasterContext`) e nunca reaproveitam sessões comuns de tenant.

---

## 3. Modelo de Dados (Visão Geral)

### Núcleo Multi-Tenant e Assinaturas
- `tenants`: cadastro do estabelecimento (`id`, `slug` único, `name`, `status`, `timezone`, `currency` padrão `BRL`).
- `tenant_themes`: personalização visual 1:1 com `tenants` (`logo_url`, `primary_color`, `secondary_color`, `surface_color`, `text_color`, `banner_url`).
- `subscriptions`: controle master de assinatura por tenant (`plan_code`, `status`: `trial | active | past_due | suspended | cancelled`, `trial_ends_at`, `current_period_end`, `max_tables`, `max_products`).
- `tenant_memberships`: vínculo entre `user_id` (Neon Auth) e `tenant_id` com papel (`owner | manager | staff`), índice único `(tenant_id, user_id)`.

### Catálogo
- `categories`: categorias do cardápio por tenant (`sort_order`, `is_active`).
- `products`: produtos por tenant e categoria (`price_cents integer NOT NULL CHECK (price_cents >= 0)`, `is_available`, `sort_order`).
- `addon_groups`: grupos de adicionais (`min_selections`, `max_selections`, `is_required`).
- `addons`: opções de adicional (`price_cents integer NOT NULL CHECK (price_cents >= 0)`, `is_available`).
- `product_addon_groups`: associação N:N entre produtos e grupos de adicionais (com `tenant_id` para RLS direta).

### Mesas e Integração Konnexy Tag
- `dining_tables`: mesas físicas (`code` único por tenant, `label`, `is_active`, `qr_token` único).
- `tag_bindings`: vínculo desacoplado entre uma mesa e uma tag externa do Konnexy Tag (`external_tag_id`, `tag_provider`, `status`, `bound_at`).

### Operação Interna (Transacional e Idempotente)
- `service_calls`: solicitações de atendimento na mesa (`call_type`, `note`, `status`: `open | acknowledged | resolved | cancelled`, `handled_by_user_id`).
- `orders`: pedidos internos (`table_id`, `status`: `pending_confirmation | confirmed | preparing | ready | delivered | cancelled`, `subtotal_cents`, `total_cents`, `confirmed_by_user_id`, `confirmed_at`, `idempotency_key`).
- `order_items`: itens imutáveis do pedido (snapshot de `product_name`, `unit_price_cents`, `quantity`, `total_cents`, `notes`).
- `order_item_addons`: adicionais escolhidos por item (snapshot de `addon_name`, `unit_price_cents`, `quantity`).
- `idempotency_keys`: registro transacional de chaves de idempotência `(tenant_id, scope, idempotency_key)` com `request_hash`, `resource_id` e `expires_at` para proteção contra duplicação.
- `audit_logs`: trilha de auditoria de ações sensíveis (`actor_user_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `metadata`, `created_at`).

---

## 4. Convenções Obrigatórias de Schema

1. **Valores monetários**: sempre colunas `integer` terminadas em `_cents` com `CHECK (>= 0)`.
2. **Snapshots históricos**: `order_items` e `order_item_addons` armazenam nome e preço unitário em centavos no momento do pedido, garantindo integridade histórica mesmo se o cardápio mudar depois.
3. **Chaves primárias**: `uuid` gerado no banco (`defaultRandom()`).
4. **Timestamps**: `timestamp with time zone` (`timestamptz`), sempre armazenados em UTC.
5. **Índices**: toda tabela multi-tenant possui índice composto iniciando por `tenant_id` nas colunas de consulta frequente.
