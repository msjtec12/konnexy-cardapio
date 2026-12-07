import "server-only";
import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { getServerEnv } from "@/shared/config/env";

const MAINTENANCE_ADVISORY_LOCK_KEY = 704202609;

function matchesSecret(expected: string | undefined, provided: string): boolean {
  if (!expected) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function isAuthorizedCronRequest(request: Request): boolean {
  const env = getServerEnv();
  const auth = request.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const token = auth.slice(7);
  return (
    matchesSecret(env.CRON_SECRET, token) ||
    matchesSecret(env.MAINTENANCE_CRON_SECRET, token)
  );
}

/**
 * Executa limpeza idempotente e segura sob advisory lock transacional do PostgreSQL,
 * impedindo execuções concorrentes e preservando integralmente registros operacionais
 * e histórico de pedidos.
 */
export async function runMaintenanceCleanup() {
  const startedAt = Date.now();
  const db = getDb();

  return db.transaction(async (tx) => {
    const lockRes = await tx.execute<{ locked: boolean }>(
      sql`SELECT pg_try_advisory_xact_lock(${MAINTENANCE_ADVISORY_LOCK_KEY}) AS locked`,
    );

    if (!lockRes.rows[0]?.locked) {
      return {
        ok: true,
        skipped: true,
        reason: "already_running",
        deletedRateLimitBuckets: 0,
        deletedIdempotencyKeys: 0,
        durationMs: Date.now() - startedAt,
        executedAt: new Date().toISOString(),
      };
    }

    const rateResult = await tx.execute(sql`
      DELETE FROM rate_limit_buckets
      WHERE window_reset_at < NOW() - INTERVAL '1 hour'
    `);
    const idempResult = await tx.execute(sql`
      DELETE FROM idempotency_keys
      WHERE expires_at < NOW()
    `);

    const summary = {
      ok: true,
      skipped: false,
      deletedRateLimitBuckets: rateResult.rowCount ?? 0,
      deletedIdempotencyKeys: idempResult.rowCount ?? 0,
      durationMs: Date.now() - startedAt,
      executedAt: new Date().toISOString(),
    };

    console.warn("[konnexy-menu] maintenance.cleanup.completed", summary);
    return summary;
  });
}
