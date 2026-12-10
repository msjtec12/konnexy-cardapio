import { expect, test } from "@playwright/test";

test.describe("Konnexy Menu — Validação E2E e Segurança", () => {
  test("renderiza página inicial acessível com landmarks e navegação principal", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") {
        consoleErrors.push(message.text());
      }
    });

    await page.goto("/");

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Konnexy Menu — Cardápio Digital e Pedidos Internos/i,
      }),
    ).toBeVisible();

    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeVisible();
    await expect(page.getByRole("link", { name: /Entrar/i })).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Healthcheck/i }),
    ).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });

  test("renderiza tela de login acessível com campos rotulados", async ({
    page,
  }) => {
    await page.goto("/login");

    await page.getByRole("tab", { name: "Senha", exact: true }).click();
    await expect(page.getByLabel("E-mail")).toBeVisible();
    await expect(page.getByLabel("Senha")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Entrar com Neon Auth/i }),
    ).toBeVisible();
  });

  test("redireciona rotas protegidas (/ops, /admin, /master) para /login sem sessão", async ({
    page,
  }) => {
    for (const protectedPath of ["/ops", "/admin", "/master"]) {
      await page.goto(protectedPath);
      await expect(page).toHaveURL(/\/login$/);
    }
  });

  test("expõe /api/health com contrato seguro e headers de proteção", async ({
    request,
  }) => {
    const response = await request.get("/api/health");
    expect(response.status()).toBe(200);

    const headers = response.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-powered-by"]).toBeUndefined();

    const body = (await response.json()) as Record<string, unknown>;
    expect(body["status"]).toBe("ok");
    expect(body["service"]).toBe("konnexy-menu");
    expect(body["DATABASE_URL"]).toBeUndefined();
  });

  test("rejeita pedido público com payload inválido (400)", async ({
    request,
  }) => {
    const response = await request.post("/api/v1/public/orders", {
      data: { tenantSlug: "x", qrToken: "short", items: [] },
    });
    expect(response.status()).toBe(400);
  });

  test("rejeita tentativa de manipulação de preço em pedido público (400)", async ({
    request,
  }) => {
    const response = await request.post("/api/v1/public/orders", {
      headers: { "idempotency-key": "e2e-tamper-price-test-123456" },
      data: {
        tenantSlug: "teste",
        qrToken: "token_mesa_valido_1234",
        sessionToken: "sessao_mesa_valida_12345678",
        totalCents: 1,
        items: [
          {
            productId: "11111111-1111-4111-8111-111111111111",
            quantity: 1,
            priceCents: 1,
          },
        ],
      },
    });
    expect(response.status()).toBe(400);
  });

  test("rejeita payload acima de 32KB em pedido público (413)", async ({
    request,
  }) => {
    const response = await request.post("/api/v1/public/orders", {
      headers: {
        "content-type": "application/json",
        "idempotency-key": "e2e-oversized-payload-123456",
      },
      data: JSON.stringify({ padding: "a".repeat(40_000) }),
    });
    expect(response.status()).toBe(413);
  });

  test("rejeita acesso não autenticado à API master (/api/v1/master/tenants -> 401)", async ({
    request,
  }) => {
    const response = await request.get("/api/v1/master/tenants");
    expect(response.status()).toBe(401);
    const grant = await request.post("/api/v1/master/memberships", { data: {} });
    expect(grant.status()).toBe(401);
  });

  test("rejeita webhook Konnexy Tag sem assinatura HMAC (401)", async ({
    request,
  }) => {
    const response = await request.post("/api/v1/integrations/tag/events", {
      data: { contractVersion: "1.0" },
    });
    expect(response.status()).toBe(401);
  });

  test("rejeita acesso não autenticado à manutenção (GET/POST), snapshot ops e catálogo admin (401)", async ({
    request,
  }) => {
    const cleanupGetRes = await request.get("/api/v1/maintenance/cleanup");
    expect(cleanupGetRes.status()).toBe(401);

    const cleanupPostRes = await request.post("/api/v1/maintenance/cleanup");
    expect(cleanupPostRes.status()).toBe(401);

    const snapshotRes = await request.get("/api/v1/ops/snapshot");
    expect(snapshotRes.status()).toBe(401);

    const catalogRes = await request.get("/api/v1/admin/catalog");
    expect(catalogRes.status()).toBe(401);
  });
});
