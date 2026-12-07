import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { requireMasterContext } from "@/modules/auth";
import { getServerEnv } from "@/shared/config/env";
import { DomainError } from "@/shared/domain/result";
import { handleApiError } from "@/shared/http/error-response";

function hasValidCronSecret(request: Request): boolean {
  const env = getServerEnv();
  if (!env.MAINTENANCE_CRON_SECRET) return false;
  const auth = request.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const provided = auth.slice(7);
  const a = Buffer.from(env.MAINTENANCE_CRON_SECRET, "utf8");
  const b = Buffer.from(provided, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Limpeza segura e automatizável (compatível com Vercel Cron) de registros
 * expirados em `rate_limit_buckets` e `idempotency_keys`.
 * NUNCA remove registros ainda válidos ou em janela ativa.
 */
export async function POST(request: Request) {
  try {
    if (!hasValidCronSecret(request)) {
      await requireMasterContext();
    }

    const db = getDb();
    const [rateResult, idempResult] = await Promise.all([
      db.execute(sql`
        DELETE FROM rate_limit_buckets
        WHERE window_reset_at < NOW() - INTERVAL '1 hour'
      `),
      db.execute(sql`
        DELETE FROM idempotency_keys
        WHERE expires_at < NOW()
      `),
    ]);

    return NextResponse.json(
      {
        ok: true,
        deletedRateLimitBuckets: rateResult.rowCount ?? 0,
        deletedIdempotencyKeys: idempResult.rowCount ?? 0,
        executedAt: new Date().toISOString(),
      },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof DomainError) {
      return handleApiError(error);
    }
    return handleApiError(error);
  }
}
