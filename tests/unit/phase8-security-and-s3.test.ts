import { describe, expect, it } from "vitest";
import {
  assertPreviewDatabaseIsolation,
  parseServerEnv,
} from "@/shared/config/env";
import { signS3Request } from "@/shared/storage/s3-client";

describe("Fase 8 — SigV4, Isolamento Preview/Produção e Segurança Residual", () => {
  it("gera assinatura AWS Signature V4 determinística com cabeçalhos canônicos", () => {
    const fixedDate = new Date("2026-12-07T18:00:00.000Z");
    const headers = signS3Request({
      method: "PUT",
      url: new URL(
        "https://storage.example.neon.tech/konnexy-menu-media/tenants/t1/product/img.webp",
      ),
      region: "us-east-1",
      accessKeyId: "nak_test_123",
      secretAccessKey: "nsk_test_secret_456",
      payloadHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      contentType: "image/webp",
      now: fixedDate,
    });

    expect(headers["x-amz-date"]).toBe("20261207T180000Z");
    expect(headers["host"]).toBe("storage.example.neon.tech");
    expect(headers["content-type"]).toBe("image/webp");
    expect(headers["authorization"]).toMatch(
      /^AWS4-HMAC-SHA256 Credential=nak_test_123\/20261207\/us-east-1\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
  });

  it("bloqueia ambiente Preview caso DATABASE_URL aponte para o host de produção", () => {
    const baseEnv = {
      APP_ENV: "preview",
      NEXT_PUBLIC_APP_NAME: "Konnexy Menu Preview",
      NEXT_PUBLIC_APP_URL: "https://preview.konnexy-cardapio.vercel.app",
      DATABASE_URL:
        "postgresql://user:pass@ep-prod-pooler.us-east-1.aws.neon.tech/neondb?sslmode=require",
      NEON_AUTH_BASE_URL: "https://auth.example.neon.tech/neondb/auth",
      NEON_AUTH_COOKIE_SECRET: "a".repeat(32),
      KONNEXY_TAG_WEBHOOK_SECRET: "b".repeat(32),
      PRODUCTION_DATABASE_HOST: "ep-prod-pooler.us-east-1.aws.neon.tech",
    };

    expect(() => parseServerEnv(baseEnv)).toThrow(/BLOQUEIO DE SEGURANÇA/i);

    const safePreview = parseServerEnv({
      ...baseEnv,
      DATABASE_URL:
        "postgresql://user:pass@ep-preview-branch.us-east-1.aws.neon.tech/neondb?sslmode=require",
    });
    expect(() => assertPreviewDatabaseIsolation(safePreview)).not.toThrow();
  });
});
