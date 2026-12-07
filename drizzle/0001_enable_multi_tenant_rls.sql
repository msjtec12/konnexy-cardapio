-- Custom SQL migration: PostgreSQL Row-Level Security (RLS) Multi-Tenant
-- Mantido em sincronia com src/db/rls/policies.sql

CREATE OR REPLACE FUNCTION public.current_tenant_id() RETURNS uuid AS $$
  SELECT NULLIF(current_setting('app.current_tenant_id', true), '')::uuid;
$$ LANGUAGE sql STABLE;
--> statement-breakpoint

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
