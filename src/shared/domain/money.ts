import { z } from "zod";

declare const centsBrand: unique symbol;

/**
 * Representa um valor monetário estritamente em centavos (inteiro não-negativo).
 * Exemplo: R$ 12,50 => 1250.
 */
export type Cents = number & { readonly [centsBrand]: "Cents" };

export const centsSchema = z
  .number()
  .int("Valor monetário deve ser um número inteiro em centavos")
  .nonnegative("Valor monetário não pode ser negativo")
  .max(999_999_999, "Valor monetário excede o limite permitido")
  .transform((value) => value as Cents);

export function toCents(value: number): Cents {
  return centsSchema.parse(value);
}

export function addCents(a: Cents, b: Cents): Cents {
  return toCents(a + b);
}

export function multiplyCents(unitPrice: Cents, quantity: number): Cents {
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new RangeError("Quantidade deve ser um inteiro não-negativo");
  }
  return toCents(unitPrice * quantity);
}

export function sumCents(values: readonly Cents[]): Cents {
  let total = 0;
  for (const value of values) {
    total += value;
  }
  return toCents(total);
}

export function formatCentsBRL(cents: Cents): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}
