-- Migration não-destrutiva Fase 6:
-- 1) Habilita e força RLS na nova tabela `table_sessions`
-- 2) Adiciona constraints UNIQUE (tenant_id, id) e Foreign Keys compostas
--    para impedir relacionamentos cruzados entre tenants no nível do PostgreSQL.

ALTER TABLE "table_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "table_sessions" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "table_sessions";
CREATE POLICY tenant_isolation_policy ON "table_sessions"
  USING (tenant_id = public.current_tenant_id())
  WITH CHECK (tenant_id = public.current_tenant_id());
--> statement-breakpoint

-- Garante unicidade composta (tenant_id, id) nas tabelas pai
ALTER TABLE "categories" ADD CONSTRAINT "categories_tenant_id_id_uniq" UNIQUE ("tenant_id", "id");
ALTER TABLE "products" ADD CONSTRAINT "products_tenant_id_id_uniq" UNIQUE ("tenant_id", "id");
ALTER TABLE "addon_groups" ADD CONSTRAINT "addon_groups_tenant_id_id_uniq" UNIQUE ("tenant_id", "id");
ALTER TABLE "dining_tables" ADD CONSTRAINT "dining_tables_tenant_id_id_uniq" UNIQUE ("tenant_id", "id");
ALTER TABLE "table_sessions" ADD CONSTRAINT "table_sessions_tenant_id_id_uniq" UNIQUE ("tenant_id", "id");
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_id_uniq" UNIQUE ("tenant_id", "id");
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_tenant_id_id_uniq" UNIQUE ("tenant_id", "id");
--> statement-breakpoint

-- Foreign Keys compostas impedindo vínculos entre tenants diferentes
ALTER TABLE "products"
  ADD CONSTRAINT "products_tenant_category_fk"
  FOREIGN KEY ("tenant_id", "category_id") REFERENCES "categories" ("tenant_id", "id") ON DELETE RESTRICT;

ALTER TABLE "addons"
  ADD CONSTRAINT "addons_tenant_group_fk"
  FOREIGN KEY ("tenant_id", "addon_group_id") REFERENCES "addon_groups" ("tenant_id", "id") ON DELETE CASCADE;

ALTER TABLE "product_addon_groups"
  ADD CONSTRAINT "product_addon_groups_tenant_product_fk"
  FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products" ("tenant_id", "id") ON DELETE CASCADE;

ALTER TABLE "product_addon_groups"
  ADD CONSTRAINT "product_addon_groups_tenant_group_fk"
  FOREIGN KEY ("tenant_id", "addon_group_id") REFERENCES "addon_groups" ("tenant_id", "id") ON DELETE CASCADE;

ALTER TABLE "tag_bindings"
  ADD CONSTRAINT "tag_bindings_tenant_table_fk"
  FOREIGN KEY ("tenant_id", "table_id") REFERENCES "dining_tables" ("tenant_id", "id") ON DELETE RESTRICT;

ALTER TABLE "table_sessions"
  ADD CONSTRAINT "table_sessions_tenant_table_fk"
  FOREIGN KEY ("tenant_id", "table_id") REFERENCES "dining_tables" ("tenant_id", "id") ON DELETE RESTRICT;

ALTER TABLE "service_calls"
  ADD CONSTRAINT "service_calls_tenant_table_fk"
  FOREIGN KEY ("tenant_id", "table_id") REFERENCES "dining_tables" ("tenant_id", "id") ON DELETE RESTRICT;

ALTER TABLE "service_calls"
  ADD CONSTRAINT "service_calls_tenant_session_fk"
  FOREIGN KEY ("tenant_id", "table_session_id") REFERENCES "table_sessions" ("tenant_id", "id") ON DELETE RESTRICT;

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_tenant_table_fk"
  FOREIGN KEY ("tenant_id", "table_id") REFERENCES "dining_tables" ("tenant_id", "id") ON DELETE RESTRICT;

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_tenant_session_fk"
  FOREIGN KEY ("tenant_id", "table_session_id") REFERENCES "table_sessions" ("tenant_id", "id") ON DELETE RESTRICT;

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_tenant_order_fk"
  FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders" ("tenant_id", "id") ON DELETE CASCADE;

ALTER TABLE "order_item_addons"
  ADD CONSTRAINT "order_item_addons_tenant_item_fk"
  FOREIGN KEY ("tenant_id", "order_item_id") REFERENCES "order_items" ("tenant_id", "id") ON DELETE CASCADE;
