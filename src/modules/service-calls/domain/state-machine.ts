import { z } from "zod";
import { DomainError } from "@/shared/domain/result";

export const serviceCallTypes = [
  "waiter",
  "bill",
  "utensils",
  "other",
] as const;

export type ServiceCallType = (typeof serviceCallTypes)[number];

export const serviceCallStatuses = [
  "open",
  "acknowledged",
  "resolved",
  "cancelled",
] as const;

export type ServiceCallStatus = (typeof serviceCallStatuses)[number];

export const createServiceCallSchema = z
  .object({
    tenantSlug: z.string().min(2).max(64),
    qrToken: z.string().min(8).max(128),
    sessionToken: z
      .string()
      .min(16, "Sessão de atendimento da mesa é obrigatória")
      .max(128),
    callType: z.enum(serviceCallTypes).default("waiter"),
    note: z.string().max(240).nullable().optional(),
  })
  .strict();

export type CreateServiceCallInput = z.infer<typeof createServiceCallSchema>;

export const updateServiceCallStatusSchema = z.object({
  status: z.enum(["acknowledged", "resolved", "cancelled"]),
});

const ALLOWED_TRANSITIONS: Record<
  ServiceCallStatus,
  readonly ServiceCallStatus[]
> = {
  open: ["acknowledged", "resolved", "cancelled"],
  acknowledged: ["resolved", "cancelled"],
  resolved: [],
  cancelled: [],
};

export function assertValidServiceCallTransition(
  current: ServiceCallStatus,
  next: ServiceCallStatus,
): void {
  if (!ALLOWED_TRANSITIONS[current].includes(next)) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `Transição inválida de chamado: '${current}' -> '${next}'`,
      400,
    );
  }
}
