import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { DomainError } from "@/shared/domain/result";
import {
  publicOrdersRateLimiter,
  publicServiceCallsRateLimiter,
} from "./rate-limit";

/**
 * Rate limiting distribuído via PostgreSQL (Neon) usando UPSERT atômico.
 * Compatível com Vercel Serverless sem custo de infraestrutura externa (Redis).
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
    // Fallback em memória caso a tabela ainda não tenha sido migrada no ambiente local
    if (fallbackScope === "orders") {
      publicOrdersRateLimiter.assertAllowed(key);
    } else {
      publicServiceCallsRateLimiter.assertAllowed(key);
    }
  }
}
