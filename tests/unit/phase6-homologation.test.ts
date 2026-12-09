import { afterEach, describe, expect, it, vi } from "vitest";
import {
  claimTableSessionSchema,
  generateTableConfirmationCode,
  verifyTableConfirmationCode,
} from "@/modules/tables";
import * as dbClient from "@/db/client";
import { DomainError } from "@/shared/domain/result";
import { assertDistributedRateLimit } from "@/shared/security/distributed-rate-limit";

describe("Homologação Fase 6 — Código de Confirmação de Mesa e Fail-Closed", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  it("gera código de 6 dígitos e valida em tempo constante contra QR Code fotografado", () => {
    const code = generateTableConfirmationCode();
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTableConfirmationCode(code, code)).toBe(true);
    expect(verifyTableConfirmationCode(code, "000000")).toBe(code === "000000");
    expect(verifyTableConfirmationCode(code, "123")).toBe(false);

    expect(() =>
      claimTableSessionSchema.parse({
        tenantSlug: "cafeteria-central",
        qrToken: "qr_token_valido_1234",
        confirmationCode: "abc",
      }),
    ).toThrow();
  });

  it("NUNCA faz fallback silencioso em memória em produção (retorna 503 fail-closed)", async () => {
    process.env["APP_ENV"] = "production";
    vi.spyOn(dbClient, "getDb").mockImplementation(() => {
      throw new Error("Simulated Neon connection failure");
    });

    await expect(
      assertDistributedRateLimit({
        key: "orders:prod-test",
        maxRequests: 20,
        windowSeconds: 60,
        fallbackScope: "orders",
      }),
    ).rejects.toMatchObject({
      httpStatus: 503,
    });

    await expect(
      assertDistributedRateLimit({
        key: "orders:prod-test",
        maxRequests: 20,
        windowSeconds: 60,
        fallbackScope: "orders",
      }),
    ).rejects.toBeInstanceOf(DomainError);
  });
});
