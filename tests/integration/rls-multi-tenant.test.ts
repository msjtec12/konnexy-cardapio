import { config } from "dotenv";
import { neonConfig, Pool } from "@neondatabase/serverless";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import ws from "ws";

config({ path: ".env.local" });
config({ path: ".env" });

if (typeof WebSocket === "undefined") {
  neonConfig.webSocketConstructor = ws;
}

const connectionString =
  process.env["DATABASE_URL_UNPOOLED"] ?? process.env["DATABASE_URL"];

const describeWithDb = connectionString ? describe : describe.skip;

describeWithDb("Integração PostgreSQL Real — Isolamento Multi-Tenant e Piloto", () => {
  let pool: Pool;

  beforeAll(() => {
    pool = new Pool({ connectionString });
  });

  afterAll(async () => {
    await pool.end();
  });

  it("valida SELECT, INSERT, UPDATE e DELETE isolados entre Tenant A e Tenant B com role NOBYPASSRLS (transação revertida)", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const testRole = "konnexy_rls_verify_tmp";
      await client.query(
        `CREATE ROLE ${testRole} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`,
      );
      await client.query(
        `DO $$ BEGIN EXECUTE format('GRANT %I TO %I', '${testRole}', current_user); END $$`,
      );
      await client.query(`GRANT USAGE ON SCHEMA public TO ${testRole}`);
      await client.query(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${testRole}`,
      );
      await client.query(
        `GRANT EXECUTE ON FUNCTION public.current_tenant_id() TO ${testRole}`,
      );

      const tenantARes = await client.query<{ id: string }>(
        `INSERT INTO tenants (slug, name) VALUES ('rls-test-tenant-a', 'Tenant A') RETURNING id`,
      );
      const tenantBRes = await client.query<{ id: string }>(
        `INSERT INTO tenants (slug, name) VALUES ('rls-test-tenant-b', 'Tenant B') RETURNING id`,
      );
      const tenantAId = tenantARes.rows[0]!.id;
      const tenantBId = tenantBRes.rows[0]!.id;

      const catARes = await client.query<{ id: string }>(
        `INSERT INTO categories (tenant_id, name) VALUES ($1, 'Cafés Tenant A') RETURNING id`,
        [tenantAId],
      );
      const catBRes = await client.query<{ id: string }>(
        `INSERT INTO categories (tenant_id, name) VALUES ($1, 'Bolos Tenant B') RETURNING id`,
        [tenantBId],
      );
      const catAId = catARes.rows[0]!.id;
      const catBId = catBRes.rows[0]!.id;

      await client.query(
        `INSERT INTO tenant_memberships (tenant_id, user_id, role, is_active)
         VALUES ($1, 'user-a', 'owner', true), ($2, 'user-b', 'manager', true),
                ($2, 'user-a', 'staff', false)`,
        [tenantAId, tenantBId],
      );
      await client.query(`SET LOCAL ROLE ${testRole}`);
      await client.query("SELECT set_config('app.auth_user_id', 'user-a', true)");
      const own = await client.query("SELECT tenant_id, role FROM tenant_memberships");
      expect(own.rows).toEqual([{ tenant_id: tenantAId, role: "owner" }]);

      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true)`,
        [tenantAId],
      );

      const visibleCats = await client.query<{ id: string; tenant_id: string }>(
        `SELECT id, tenant_id FROM categories`,
      );
      expect(visibleCats.rows.map((r) => r.id)).toEqual([catAId]);

      await client.query("SAVEPOINT sp_insert_cross");
      await expect(
        client.query(
          `INSERT INTO categories (tenant_id, name) VALUES ($1, 'Invasão')`,
          [tenantBId],
        ),
      ).rejects.toThrow(/row-level security/i);
      await client.query("ROLLBACK TO SAVEPOINT sp_insert_cross");

      const updateCross = await client.query(
        `UPDATE categories SET name = 'Alterado' WHERE id = $1`,
        [catBId],
      );
      expect(updateCross.rowCount).toBe(0);

      const deleteCross = await client.query(
        `DELETE FROM categories WHERE id = $1`,
        [catBId],
      );
      expect(deleteCross.rowCount).toBe(0);

      const updateOwn = await client.query(
        `UPDATE categories SET name = 'Cafés A Atualizado' WHERE id = $1`,
        [catAId],
      );
      expect(updateOwn.rowCount).toBe(1);

      const deleteOwn = await client.query(
        `DELETE FROM categories WHERE id = $1`,
        [catAId],
      );
      expect(deleteOwn.rowCount).toBe(1);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("simula cenário piloto completo (2 estabelecimentos, 8 mesas/cada, 50 produtos, 3 funcionários, pedidos e idempotência) em transação revertida", async () => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const testRole = "konnexy_pilot_rls_tmp";
      await client.query(
        `CREATE ROLE ${testRole} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`,
      );
      await client.query(
        `DO $$ BEGIN EXECUTE format('GRANT %I TO %I', '${testRole}', current_user); END $$`,
      );
      await client.query(`GRANT USAGE ON SCHEMA public TO ${testRole}`);
      await client.query(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${testRole}`,
      );
      await client.query(
        `GRANT EXECUTE ON FUNCTION public.current_tenant_id() TO ${testRole}`,
      );

      // 2 estabelecimentos independentes
      const tA = (
        await client.query<{ id: string }>(
          `INSERT INTO tenants (slug, name) VALUES ('piloto-cafe-a', 'Café Piloto A') RETURNING id`,
        )
      ).rows[0]!.id;
      const tB = (
        await client.query<{ id: string }>(
          `INSERT INTO tenants (slug, name) VALUES ('piloto-padaria-b', 'Padaria Piloto B') RETURNING id`,
        )
      ).rows[0]!.id;

      // 3 funcionários no Tenant A (owner, manager, staff)
      await client.query(
        `INSERT INTO tenant_memberships (tenant_id, user_id, role) VALUES
          ($1, 'pilot_owner_1', 'owner'),
          ($1, 'pilot_manager_1', 'manager'),
          ($1, 'pilot_staff_1', 'staff')`,
        [tA],
      );

      // 8 mesas por estabelecimento (16 mesas no total)
      const tableIdsA: string[] = [];
      for (let i = 1; i <= 8; i++) {
        const resA = await client.query<{ id: string }>(
          `INSERT INTO dining_tables (tenant_id, code, label, qr_token) VALUES ($1, $2, $3, $4) RETURNING id`,
          [tA, `M0${i}`, `Mesa 0${i}`, `pilot_qr_a_${i}_token`],
        );
        tableIdsA.push(resA.rows[0]!.id);
        await client.query(
          `INSERT INTO dining_tables (tenant_id, code, label, qr_token) VALUES ($1, $2, $3, $4)`,
          [tB, `M0${i}`, `Mesa 0${i}`, `pilot_qr_b_${i}_token`],
        );
      }

      // Categorias e 50 produtos (25 no Tenant A + 25 no Tenant B)
      const catA = (
        await client.query<{ id: string }>(
          `INSERT INTO categories (tenant_id, name) VALUES ($1, 'Cardápio A') RETURNING id`,
          [tA],
        )
      ).rows[0]!.id;
      const catB = (
        await client.query<{ id: string }>(
          `INSERT INTO categories (tenant_id, name) VALUES ($1, 'Cardápio B') RETURNING id`,
          [tB],
        )
      ).rows[0]!.id;

      for (let p = 1; p <= 25; p++) {
        await client.query(
          `INSERT INTO products (tenant_id, category_id, name, price_cents) VALUES ($1, $2, $3, $4)`,
          [tA, catA, `Produto A ${p}`, 1000 + p * 100],
        );
        await client.query(
          `INSERT INTO products (tenant_id, category_id, name, price_cents) VALUES ($1, $2, $3, $4)`,
          [tB, catB, `Produto B ${p}`, 1500 + p * 100],
        );
      }

      // Alterna para role restrita NOBYPASSRLS escopada ao Tenant A
      await client.query(`SET LOCAL ROLE ${testRole}`);
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true)`,
        [tA],
      );

      // Tenant A enxerga exatamente suas 8 mesas, 25 produtos e 3 funcionários (0 dados do Tenant B)
      const tablesVisible = await client.query<{ total: string }>(
        `SELECT count(*)::text AS total FROM dining_tables`,
      );
      const productsVisible = await client.query<{ total: string }>(
        `SELECT count(*)::text AS total FROM products`,
      );
      const staffVisible = await client.query<{ total: string }>(
        `SELECT count(*)::text AS total FROM tenant_memberships`,
      );
      expect(Number(tablesVisible.rows[0]!.total)).toBe(8);
      expect(Number(productsVisible.rows[0]!.total)).toBe(25);
      expect(Number(staffVisible.rows[0]!.total)).toBe(3);

      // Valida reserva atômica de idempotência para 2 envios simultâneos da mesma chave
      const firstReserve = await client.query<{ id: string }>(
        `INSERT INTO idempotency_keys (tenant_id, scope, key, request_hash, expires_at)
         VALUES ($1, 'order.create', 'pilot-order-idemp-key-0001', 'hash_abc', NOW() + INTERVAL '1 hour')
         ON CONFLICT (tenant_id, scope, key) DO NOTHING
         RETURNING id`,
        [tA],
      );
      const duplicateReserve = await client.query<{ id: string }>(
        `INSERT INTO idempotency_keys (tenant_id, scope, key, request_hash, expires_at)
         VALUES ($1, 'order.create', 'pilot-order-idemp-key-0001', 'hash_abc', NOW() + INTERVAL '1 hour')
         ON CONFLICT (tenant_id, scope, key) DO NOTHING
         RETURNING id`,
        [tA],
      );
      expect(firstReserve.rows).toHaveLength(1);
      expect(duplicateReserve.rows).toHaveLength(0);

      // Cria pedido + cancela com motivo auditável
      const orderId = (
        await client.query<{ id: string }>(
          `INSERT INTO orders (tenant_id, table_id, status, subtotal_cents, total_cents, idempotency_key)
           VALUES ($1, $2, 'pending_confirmation', 2500, 2500, 'pilot-order-idemp-key-0001')
           RETURNING id`,
          [tA, tableIdsA[0]],
        )
      ).rows[0]!.id;

      const cancelRes = await client.query(
        `UPDATE orders SET status = 'cancelled', cancelled_by_user_id = 'pilot_staff_1', cancellation_reason = 'Cancelado no teste piloto'
         WHERE id = $1`,
        [orderId],
      );
      expect(cancelRes.rowCount).toBe(1);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});
