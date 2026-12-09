import { pgEnum } from "drizzle-orm/pg-core";

export const tenantStatusEnum = pgEnum("tenant_status", [
  "active",
  "suspended",
]);

export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "trial",
  "active",
  "past_due",
  "suspended",
  "cancelled",
]);

export const tenantRoleEnum = pgEnum("tenant_role", [
  "owner",
  "manager",
  "staff",
]);

export const tagBindingStatusEnum = pgEnum("tag_binding_status", [
  "active",
  "disabled",
  "revoked",
]);

export const tableSessionStatusEnum = pgEnum("table_session_status", [
  "open",
  "closed",
  "expired",
]);

export const serviceCallTypeEnum = pgEnum("service_call_type", [
  "waiter",
  "bill",
  "utensils",
  "other",
]);

export const serviceCallStatusEnum = pgEnum("service_call_status", [
  "open",
  "acknowledged",
  "resolved",
  "cancelled",
]);

export const orderStatusEnum = pgEnum("order_status", [
  "pending_confirmation",
  "confirmed",
  "preparing",
  "ready",
  "delivered",
  "cancelled",
]);
