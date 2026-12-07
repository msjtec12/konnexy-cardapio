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

describeWithDb("Integração PostgreSQL Real — Isolamento Multi-Tenant e RLS", () => {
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

      // Cria role temporária dentro da transação (sem BYPASSRLS) — descartada no ROLLBACK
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

      // Cria dois tenants distintos dentro da transação de teste
      const tenantARes = await client.query<{ id: string }>(
        `INSERT INTO tenants (slug, name) VALUES ('rls-test-tenant-a', 'Tenant A') RETURNING id`,
      );
      const tenantBRes = await client.query<{ id: string }>(
        `INSERT INTO tenants (slug, name) VALUES ('rls-test-tenant-b', 'Tenant B') RETURNING id`,
      );
      const tenantAId = tenantARes.rows[0]!.id;
      const tenantBId = tenantBRes.rows[0]!.id;

      // Insere categoria no Tenant A e no Tenant B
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

      // Troca para a role sem BYPASSRLS e define contexto do Tenant A
      await client.query(`SET LOCAL ROLE ${testRole}`);
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true)`,
        [tenantAId],
      );

      // 1) SELECT: Tenant A só enxerga a própria categoria (nunca a do Tenant B)
      const visibleCats = await client.query<{ id: string; tenant_id: string }>(
        `SELECT id, tenant_id FROM categories`,
      );
      expect(visibleCats.rows.map((r) => r.id)).toEqual([catAId]);

      // 2) INSERT: Tenant A NÃO consegue inserir linha com tenant_id do Tenant B (WITH CHECK)
      await client.query("SAVEPOINT sp_insert_cross");
      await expect(
        client.query(
          `INSERT INTO categories (tenant_id, name) VALUES ($1, 'Invasão')`,
          [tenantBId],
        ),
      ).rejects.toThrow(/row-level security/i);
      await client.query("ROLLBACK TO SAVEPOINT sp_insert_cross");

      // 3) UPDATE: Tenant A NÃO consegue alterar registro do Tenant B (0 linhas afetadas)
      const updateCross = await client.query(
        `UPDATE categories SET name = 'Alterado' WHERE id = $1`,
        [catBId],
      );
      expect(updateCross.rowCount).toBe(0);

      // 4) DELETE: Tenant A NÃO consegue excluir registro do Tenant B (0 linhas afetadas)
      const deleteCross = await client.query(
        `DELETE FROM categories WHERE id = $1`,
        [catBId],
      );
      expect(deleteCross.rowCount).toBe(0);

      // 5) Tenant A consegue atualizar e deletar a própria categoria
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
      // Garante reversão completa — zero impacto no banco real
      await client.query("ROLLBACK");
      client.release();
    }
  });
});
