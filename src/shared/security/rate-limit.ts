import { DomainError } from "@/shared/domain/result";

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

/**
 * Limitador em memória por janela fixa para proteção básica de rotas públicas (OWASP API4).
 * Em escala multi-instância, pode ser substituído por Redis/Upstash mantendo a mesma interface.
 */
export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();

  public constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
  ) {}

  public consume(key: string, nowMs = Date.now()): {
    allowed: boolean;
    remaining: number;
    resetAtMs: number;
  } {
    const existing = this.buckets.get(key);
    if (!existing || nowMs >= existing.resetAtMs) {
      const resetAtMs = nowMs + this.windowMs;
      this.buckets.set(key, { count: 1, resetAtMs });
      this.pruneIfLarge(nowMs);
      return {
        allowed: true,
        remaining: Math.max(0, this.maxRequests - 1),
        resetAtMs,
      };
    }

    if (existing.count >= this.maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        resetAtMs: existing.resetAtMs,
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - existing.count),
      resetAtMs: existing.resetAtMs,
    };
  }

  public assertAllowed(key: string, nowMs = Date.now()): void {
    const result = this.consume(key, nowMs);
    if (!result.allowed) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "Muitas solicitações em curto período. Aguarde alguns instantes.",
        429,
      );
    }
  }

  private pruneIfLarge(nowMs: number): void {
    if (this.buckets.size < 1000) return;
    for (const [key, bucket] of this.buckets.entries()) {
      if (nowMs >= bucket.resetAtMs) {
        this.buckets.delete(key);
      }
    }
  }
}

export const publicOrdersRateLimiter = new FixedWindowRateLimiter(20, 60_000);
export const publicServiceCallsRateLimiter = new FixedWindowRateLimiter(
  10,
  60_000,
);
