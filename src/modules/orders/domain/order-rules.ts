import { z } from "zod";
import {
  addCents,
  multiplyCents,
  sumCents,
  toCents,
  type Cents,
} from "@/shared/domain/money";
import { DomainError } from "@/shared/domain/result";

export const orderStatuses = [
  "pending_confirmation",
  "confirmed",
  "preparing",
  "ready",
  "delivered",
  "cancelled",
] as const;

export type OrderStatus = (typeof orderStatuses)[number];

export const createPublicOrderSchema = z
  .object({
    tenantSlug: z.string().min(2).max(64),
    qrToken: z.string().min(8).max(128),
    sessionToken: z
      .string()
      .min(16, "Sessão de atendimento da mesa é obrigatória")
      .max(128),
    customerNote: z.string().max(300).nullable().optional(),
    items: z
      .array(
        z
          .object({
            productId: z.string().uuid(),
            quantity: z.number().int().min(1).max(50),
            notes: z.string().max(240).nullable().optional(),
            addonIds: z.array(z.string().uuid()).max(30).default([]),
          })
          .strict(),
      )
      .min(1, "O pedido deve conter ao menos um item")
      .max(50, "Limite de 50 linhas por pedido"),
  })
  .strict();

export type CreatePublicOrderInput = z.infer<typeof createPublicOrderSchema>;

export const transitionOrderSchema = z.object({
  status: z.enum(["confirmed", "preparing", "ready", "delivered", "cancelled"]),
  cancellationReason: z.string().min(3).max(240).optional(),
});

const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending_confirmation: ["confirmed", "cancelled"],
  confirmed: ["preparing", "ready", "delivered", "cancelled"],
  preparing: ["ready", "delivered", "cancelled"],
  ready: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

export function assertValidOrderTransition(
  current: OrderStatus,
  next: OrderStatus,
  cancellationReason?: string,
): void {
  if (!ALLOWED_ORDER_TRANSITIONS[current].includes(next)) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `Transição de pedido inválida: '${current}' -> '${next}'`,
      400,
    );
  }
  if (next === "cancelled" && (!cancellationReason || cancellationReason.trim().length < 3)) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Motivo do cancelamento é obrigatório (mínimo 3 caracteres)",
      400,
    );
  }
}

export interface PricedAddonSnapshot {
  readonly addonId: string;
  readonly addonName: string;
  readonly unitPriceCents: Cents;
}

export interface PricedOrderItemSnapshot {
  readonly productId: string;
  readonly productName: string;
  readonly unitPriceCents: Cents;
  readonly quantity: number;
  readonly totalCents: Cents;
  readonly notes: string | null;
  readonly addons: PricedAddonSnapshot[];
}

/**
 * Calcula totais de pedido exclusivamente em centavos inteiros no servidor,
 * ignorando qualquer valor monetário eventualmente enviado pelo cliente.
 */
export function calculateServerOrderTotals(
  items: readonly PricedOrderItemSnapshot[],
): { subtotalCents: Cents; totalCents: Cents } {
  const subtotal = sumCents(items.map((item) => item.totalCents));
  return {
    subtotalCents: subtotal,
    totalCents: subtotal,
  };
}

export function calculateOrderItemTotalCents(params: {
  unitPriceCents: number;
  addonUnitPricesCents: readonly number[];
  quantity: number;
}): Cents {
  const baseUnit = toCents(params.unitPriceCents);
  const addonsPerUnit = sumCents(
    params.addonUnitPricesCents.map((price) => toCents(price)),
  );
  const effectiveUnit = addCents(baseUnit, addonsPerUnit);
  return multiplyCents(effectiveUnit, params.quantity);
}
