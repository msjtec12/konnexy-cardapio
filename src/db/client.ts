import "server-only";
import { neonConfig, Pool } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import ws from "ws";
import { getServerEnv } from "@/shared/config/env";
import { uuidSchema } from "@/shared/security/tenant-context";
import * as schema from "./schema";

if (typeof WebSocket === "undefined") {
  neonConfig.webSocketConstructor = ws;
}

export type Database = NeonDatabase<typeof schema>;

let poolInstance: Pool | undefined;
let dbInstance: Database | undefined;

export function getDb(): Database {
  if (!dbInstance) {
    const env = getServerEnv();
    poolInstance = new Pool({ connectionString: env.DATABASE_URL });
    dbInstance = drizzle(poolInstance, { schema });
  }
  return dbInstance;
}

/**
 * Executa operações de leitura/escrita dentro de uma transação PostgreSQL
 * com escopo local de tenant (`app.current_tenant_id`), ativando as políticas
 * de Row-Level Security (RLS) sem vazar contexto no pool de conexões.
 */
export async function withTenantTransaction<T>(
  tenantId: string,
  callback: (tx: Parameters<Parameters<Database["transaction"]>[0]>[0]) => Promise<T>,
): Promise<T> {
  const safeTenantId = uuidSchema.parse(tenantId);
  const db = getDb();

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('app.current_tenant_id', ${safeTenantId}, true)`,
    );
    return callback(tx);
  });
}
