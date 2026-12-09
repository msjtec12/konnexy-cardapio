import { afterEach, describe, expect, it, vi } from "vitest";
import { forwardNeonAuthPost } from "@/modules/auth";
import { DomainError } from "@/shared/domain/result";

describe("Autenticação Neon Auth (proxy server-side)", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  it("normaliza origin da requisição e remove Domain externo de Set-Cookie", async () => {
    process.env["NEXT_PUBLIC_APP_URL"] = "https://konnexy-cardapio.vercel.app/";
    process.env["DATABASE_URL"] = "postgresql://u:p@localhost:5432/db";
    process.env["NEON_AUTH_BASE_URL"] = "https://auth.example.neon.tech/neondb/auth";
    process.env["NEON_AUTH_COOKIE_SECRET"] = "a".repeat(32);
    process.env["KONNEXY_TAG_WEBHOOK_SECRET"] = "b".repeat(32);

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ user: { id: "usr_123" } }), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "set-cookie":
            "__Secure-better-auth.session_token=abc; Path=/; HttpOnly; Secure; Domain=.neon.tech; SameSite=Lax",
        },
      }),
    );

    const req = new Request("https://konnexy-cardapio.vercel.app/api/v1/auth/sign-in", {
      method: "POST",
      headers: { origin: "https://konnexy-cardapio.vercel.app/" },
    });

    const response = await forwardNeonAuthPost(
      "/sign-in/email",
      { email: "a@b.com", password: "password123" },
      "Falha",
      req,
    );

    expect(response.status).toBe(200);
    const forwardedHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Record<
      string,
      string
    >;
    expect(forwardedHeaders["origin"]).toBe("https://konnexy-cardapio.vercel.app");

    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).not.toContain("Domain=.neon.tech");
    expect(setCookie).toContain("HttpOnly");
  });

  it("retorna 403 FORBIDDEN com mensagem clara quando Neon Auth responde INVALID_ORIGIN", async () => {
    process.env["NEXT_PUBLIC_APP_URL"] = "https://konnexy-cardapio.vercel.app";
    process.env["DATABASE_URL"] = "postgresql://u:p@localhost:5432/db";
    process.env["NEON_AUTH_BASE_URL"] = "https://auth.example.neon.tech/neondb/auth";
    process.env["NEON_AUTH_COOKIE_SECRET"] = "a".repeat(32);
    process.env["KONNEXY_TAG_WEBHOOK_SECRET"] = "b".repeat(32);

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({ code: "INVALID_ORIGIN", message: "Invalid origin" }),
        { status: 403, headers: { "content-type": "application/json" } },
      ),
    );

    await expect(
      forwardNeonAuthPost("/sign-in/email", {}, "Falha"),
    ).rejects.toBeInstanceOf(DomainError);
  });
});
