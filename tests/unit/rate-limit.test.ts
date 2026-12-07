import { describe, expect, it } from "vitest";
import { DomainError } from "@/shared/domain/result";
import { FixedWindowRateLimiter } from "@/shared/security/rate-limit";

describe("Rate Limiter (OWASP API4)", () => {
  it("bloqueia após exceder o limite na janela e libera na janela seguinte", () => {
    const limiter = new FixedWindowRateLimiter(2, 1000);
    const t0 = 10_000;

    expect(() => limiter.assertAllowed("ip:1", t0)).not.toThrow();
    expect(() => limiter.assertAllowed("ip:1", t0 + 100)).not.toThrow();
    expect(() => limiter.assertAllowed("ip:1", t0 + 200)).toThrow(DomainError);

    // Nova janela após 1000ms
    expect(() => limiter.assertAllowed("ip:1", t0 + 1001)).not.toThrow();
  });
});
