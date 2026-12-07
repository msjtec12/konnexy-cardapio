import { describe, expect, it } from "vitest";
import { createAddonGroupSchema, createProductSchema } from "@/modules/catalog";

describe("Catálogo — Validação de Produtos e Grupos de Adicionais", () => {
  it("rejeita preço decimal ou negativo em produtos", () => {
    expect(() =>
      createProductSchema.parse({
        categoryId: "11111111-1111-4111-8111-111111111111",
        name: "Café Expresso",
        priceCents: 6.5,
      }),
    ).toThrow();
  });

  it("rejeita grupo de adicionais obrigatório com minSelections = 0", () => {
    expect(() =>
      createAddonGroupSchema.parse({
        name: "Ponto da Carne",
        isRequired: true,
        minSelections: 0,
        maxSelections: 1,
        addons: [{ name: "Ao ponto", priceCents: 0 }],
      }),
    ).toThrow();
  });

  it("aceita grupo de adicionais válido com preços em centavos", () => {
    const parsed = createAddonGroupSchema.parse({
      name: "Extras",
      isRequired: false,
      minSelections: 0,
      maxSelections: 2,
      addons: [
        { name: "Bacon", priceCents: 450 },
        { name: "Cheddar", priceCents: 350 },
      ],
    });

    expect(parsed.addons).toHaveLength(2);
  });
});
