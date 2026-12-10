import { describe, expect, it } from "vitest";
import { parseServerEnv } from "@/shared/config/env";

describe("Validação de variáveis de ambiente (server-only)", () => {
  const validEnv = {
    APP_ENV: "development",
    NEXT_PUBLIC_APP_NAME: "Konnexy Menu",
    NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    DATABASE_URL: "postgresql://user:pass@ep-dev.neon.tech/konnexy?sslmode=require",
    NEON_AUTH_BASE_URL: "https://ep-dev.neonauth.neon.tech/neondb/auth",
    NEON_AUTH_COOKIE_SECRET: "a-very-strong-secret-with-more-than-32-chars",
    KONNEXY_TAG_WEBHOOK_SECRET: "b-very-strong-secret-with-more-than-32-chars",
  };

  it("aceita configuração válida de ambiente", () => {
    const parsed = parseServerEnv(validEnv);
    expect(parsed.APP_ENV).toBe("development");
    expect(parsed.KONNEXY_TAG_ALLOWED_CLOCK_SKEW_SECONDS).toBe(300);
  });

  it("aceita configuração de autenticação sem armazenamento opcional", () => {
    const parsed = parseServerEnv({
      ...validEnv, AWS_ENDPOINT_URL_S3: "", AWS_ACCESS_KEY_ID: "", AWS_SECRET_ACCESS_KEY: "",
    });
    expect(parsed.AWS_ENDPOINT_URL_S3).toBeUndefined();
  });

  it("rejeita segredo curto ou DATABASE_URL inválida", () => {
    expect(() =>
      parseServerEnv({
        ...validEnv,
        NEON_AUTH_COOKIE_SECRET: "curto",
      }),
    ).toThrow();

    expect(() =>
      parseServerEnv({
        ...validEnv,
        DATABASE_URL: "mysql://invalid-db",
      }),
    ).toThrow();
  });
});
