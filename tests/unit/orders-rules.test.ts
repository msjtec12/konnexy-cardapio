import { describe, expect, it } from "vitest";
import {
  assertValidOrderTransition,
  calculateOrderItemTotalCents,
  calculateServerOrderTotals,
} from "@/modules/orders";
import { toCents } from "@/shared/domain/money";
import { DomainError } from "@/shared/domain/result";

describe("Pedidos Internos — Cálculo em Centavos e Máquina de Estados", () => {
  it("calcula item com adicionais e total do pedido estritamente em centavos", () => {
    const item1Total = calculateOrderItemTotalCents({
      unitPriceCents: 1850,
      addonUnitPricesCents: [350, 200],
      quantity: 2,
    });
    expect(item1Total).toBe(4800);

    const totals = calculateServerOrderTotals([
      {
        productId: "p1",
        productName: "Hambúrguer Artesanal",
        unitPriceCents: toCents(1850),
        quantity: 2,
        totalCents: item1Total,
        notes: null,
        addons: [],
      },
      {
        productId: "p2",
        productName: "Suco Natural",
        unitPriceCents: toCents(990),
        quantity: 1,
        totalCents: toCents(990),
        notes: null,
        addons: [],
      },
    ]);

    expect(totals.subtotalCents).toBe(5790);
    expect(totals.totalCents).toBe(5790);
  });

  it("exige confirmação do funcionário antes de preparar ou entregar", () => {
    expect(() =>
      assertValidOrderTransition("pending_confirmation", "confirmed"),
    ).not.toThrow();
    expect(() =>
      assertValidOrderTransition("pending_confirmation", "preparing"),
    ).toThrow(DomainError);
    expect(() =>
      assertValidOrderTransition("pending_confirmation", "delivered"),
    ).toThrow(DomainError);
  });

  it("exige motivo auditável ao cancelar pedido", () => {
    expect(() =>
      assertValidOrderTransition("pending_confirmation", "cancelled"),
    ).toThrow(DomainError);
    expect(() =>
      assertValidOrderTransition(
        "pending_confirmation",
        "cancelled",
        "Cliente desistiu na mesa",
      ),
    ).not.toThrow();
  });
});
