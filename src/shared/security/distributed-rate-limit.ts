import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { getPublicAppEnv } from "@/shared/config/env";
import { DomainError } from "@/shared/domain/result";
import {
  publicOrdersRateLimiter,
  publicServiceCallsRateLimiter,
} from "./rate-limit";

/**
 * Rate limiting distribuído via PostgreSQL (Neon) usando UPSERT atômico.
 * Em produção (`APP_ENV=production`), NUNCA faz fallback silencioso em memória:
 * falha fechada (503) para preservar proteção distribuída.
 */
export async function assertDistributedRateLimit(params: {
  key: string;
  maxRequests: number;
  windowSeconds: number;
  fallbackScope: "orders" | "service_calls";
}): Promise<void> {
  const { key, maxRequests, windowSeconds, fallbackScope } = params;

  try {
    const db = getDb();
    const result = await db.execute<{ count: number }>(sql`
      INSERT INTO rate_limit_buckets (key, count, window_reset_at)
      VALUES (${key}, 1, NOW() + (${windowSeconds} * INTERVAL '1 second'))
      ON CONFLICT (key) DO UPDATE SET
        count = CASE
          WHEN rate_limit_buckets.window_reset_at <= NOW() THEN 1
          ELSE rate_limit_buckets.count + 1
        END,
        window_reset_at = CASE
          WHEN rate_limit_buckets.window_reset_at <= NOW()
            THEN NOW() + (${windowSeconds} * INTERVAL '1 second')
          ELSE rate_limit_buckets.window_reset_at
        END
      RETURNING count
    `);

    const count = Number(result.rows[0]?.count ?? 1);
    if (count > maxRequests) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "Muitas solicitações em curto período. Aguarde alguns instantes.",
        429,
      );
    }
  } catch (error) {
    if (error instanceof DomainError) {
      throw error;
    }

    if (getPublicAppEnv() === "production") {
      console.error(
        "[konnexy-menu] Falha no rate limit distribuído em produção (fail-closed):",
        error,
      );
      throw new DomainError(
        "INTERNAL_ERROR",
        "Serviço de proteção de taxa indisponível no momento. Tente novamente em instantes.",
        503,
      );
    }

    console.warn(
      "[konnexy-menu] Rate limit distribuído indisponível fora de produção; usando fallback em memória.",
    );
    if (fallbackScope === "orders") {
      publicOrdersRateLimiter.assertAllowed(key);
    } else {
      publicServiceCallsRateLimiter.assertAllowed(key);
    }
  }
}
