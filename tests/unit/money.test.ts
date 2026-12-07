import { describe, expect, it } from "vitest";
import {
  addCents,
  formatCentsBRL,
  multiplyCents,
  sumCents,
  toCents,
} from "@/shared/domain/money";

describe("Money (centavos inteiros)", () => {
  it("aceita valores inteiros não-negativos e soma sem erro de ponto flutuante", () => {
    const cafe = toCents(650);
    const paoDeQueijo = toCents(490);
    const total = addCents(cafe, paoDeQueijo);

    expect(total).toBe(1140);
    expect(sumCents([cafe, paoDeQueijo, toCents(10)])).toBe(1150);
  });

  it("multiplica preço unitário em centavos por quantidade inteira", () => {
    const unit = toCents(1890);
    expect(multiplyCents(unit, 3)).toBe(5670);
    expect(multiplyCents(unit, 0)).toBe(0);
  });

  it("rejeita decimais e valores negativos", () => {
    expect(() => toCents(10.5)).toThrow();
    expect(() => toCents(-100)).toThrow();
    expect(() => multiplyCents(toCents(500), -1)).toThrow(RangeError);
    expect(() => multiplyCents(toCents(500), 1.5)).toThrow(RangeError);
  });

  it("formata corretamente para BRL", () => {
    const formatted = formatCentsBRL(toCents(1250));
    expect(formatted).toContain("12,50");
    expect(formatted).toContain("R$");
  });
});
