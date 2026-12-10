-- Konnexy Menu — Políticas PostgreSQL Row-Level Security (RLS) Multi-Tenant
-- Aplicadas em todas as tabelas com coluna `tenant_id`.
-- O contexto de tenant é definido por transação via:
--   SELECT set_config('app.current_tenant_id', '<tenant_uuid>', true);

CREATE OR REPLACE FUNCTION public.current_tenant_id() RETURNS uuid AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '')::uuid;
$$ LANGUAGE sql STABLE;

-- Helper: tabelas protegidas por isolamento estrito de tenant
DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'tenant_themes',
    'subscriptions',
    'tenant_memberships',
    'categories',
    'products',
    'addon_groups',
    'addons',
    'product_addon_groups',
    'dining_tables',
    'tag_bindings',
    'table_sessions',
    'service_calls',
    'orders',
    'order_items',
    'order_item_addons',
    'idempotency_keys',
    'audit_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I;', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I
         USING (tenant_id = public.current_tenant_id())
         WITH CHECK (tenant_id = public.current_tenant_id());',
      tbl
    );
  END LOOP;
END $$;

CREATE POLICY membership_self_read ON tenant_memberships FOR SELECT
  USING (is_active AND user_id = NULLIF(current_setting('app.auth_user_id', true), ''));
--> statement-breakpoint
CREATE POLICY subscription_master_read ON subscriptions FOR SELECT
  USING (current_setting('app.master_subscription_read', true) = 'on');
