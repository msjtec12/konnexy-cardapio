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
});
