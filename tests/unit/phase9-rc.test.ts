import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isAuthorizedCronRequest } from "@/shared/security/maintenance-cleanup";

describe("Fase 9 RC — Vercel Cron GET, CRON_SECRET e Agendamento", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("valida autorização Bearer CRON_SECRET em tempo constante", () => {
    process.env["DATABASE_URL"] = "postgresql://u:p@localhost:5432/db";
    process.env["NEON_AUTH_BASE_URL"] = "https://auth.example.neon.tech/neondb/auth";
    process.env["NEON_AUTH_COOKIE_SECRET"] = "a".repeat(32);
    process.env["KONNEXY_TAG_WEBHOOK_SECRET"] = "b".repeat(32);
    process.env["CRON_SECRET"] = "c".repeat(40);

    const validReq = new Request("https://konnexy-cardapio.vercel.app/api/v1/maintenance/cleanup", {
      method: "GET",
      headers: { authorization: `Bearer ${"c".repeat(40)}` },
    });
    const invalidReq = new Request("https://konnexy-cardapio.vercel.app/api/v1/maintenance/cleanup", {
      method: "GET",
      headers: { authorization: "Bearer wrong-secret" },
    });
    const missingReq = new Request("https://konnexy-cardapio.vercel.app/api/v1/maintenance/cleanup", {
      method: "GET",
    });

    expect(isAuthorizedCronRequest(validReq)).toBe(true);
    expect(isAuthorizedCronRequest(invalidReq)).toBe(false);
    expect(isAuthorizedCronRequest(missingReq)).toBe(false);
  });

  it("configura agendamento diário válido em vercel.json apontando para /api/v1/maintenance/cleanup", () => {
    const raw = readFileSync(path.resolve("vercel.json"), "utf8");
    const parsed = JSON.parse(raw) as {
      crons: Array<{ path: string; schedule: string }>;
    };

    expect(Array.isArray(parsed.crons)).toBe(true);
    expect(parsed.crons).toContainEqual({
      path: "/api/v1/maintenance/cleanup",
      schedule: "0 4 * * *",
    });
  });
});
