import { z } from "zod";

export const subscriptionStatuses = [
  "trial",
  "active",
  "past_due",
  "suspended",
  "cancelled",
] as const;

export type SubscriptionStatus = (typeof subscriptionStatuses)[number];

export const createTenantWithSubscriptionSchema = z.object({
  name: z.string().min(2).max(120),
  slug: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/, "Slug deve conter apenas letras minúsculas, números e hífen"),
  ownerUserId: z.string().min(1),
  planCode: z.string().min(2).max(40).default("starter"),
  maxTables: z.number().int().min(1).max(500).default(20),
  maxProducts: z.number().int().min(1).max(2000).default(150),
  trialDays: z.number().int().min(0).max(90).default(14),
});

export type CreateTenantWithSubscriptionInput = z.infer<
  typeof createTenantWithSubscriptionSchema
>;

export const updateSubscriptionSchema = z.object({
  tenantId: z.string().uuid(),
  status: z.enum(subscriptionStatuses),
  planCode: z.string().min(2).max(40).optional(),
  maxTables: z.number().int().min(1).max(500).optional(),
  maxProducts: z.number().int().min(1).max(2000).optional(),
});

export type UpdateSubscriptionInput = z.infer<typeof updateSubscriptionSchema>;
