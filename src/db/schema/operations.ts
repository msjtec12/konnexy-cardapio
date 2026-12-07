import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  orderStatusEnum,
  serviceCallStatusEnum,
  serviceCallTypeEnum,
} from "./enums";
import { products } from "./catalog";
import { diningTables, tableSessions } from "./tables";
import { tenants } from "./tenants";

export const serviceCalls = pgTable(
  "service_calls",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    tableId: uuid("table_id")
      .notNull()
      .references(() => diningTables.id, { onDelete: "restrict" }),
    tableSessionId: uuid("table_session_id").references(() => tableSessions.id, {
      onDelete: "restrict",
    }),
    callType: serviceCallTypeEnum("call_type").default("waiter").notNull(),
    note: text("note"),
    status: serviceCallStatusEnum("status").default("open").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    handledByUserId: text("handled_by_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("service_calls_tenant_idempotency_uidx").on(
      table.tenantId,
      table.idempotencyKey,
    ),
    index("service_calls_tenant_status_idx").on(table.tenantId, table.status),
  ],
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    tableId: uuid("table_id")
      .notNull()
      .references(() => diningTables.id, { onDelete: "restrict" }),
    tableSessionId: uuid("table_session_id").references(() => tableSessions.id, {
      onDelete: "restrict",
    }),
    status: orderStatusEnum("status")
      .default("pending_confirmation")
      .notNull(),
    subtotalCents: integer("subtotal_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
    customerNote: text("customer_note"),
    idempotencyKey: text("idempotency_key").notNull(),
    confirmedByUserId: text("confirmed_by_user_id"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    cancelledByUserId: text("cancelled_by_user_id"),
    cancellationReason: text("cancellation_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check("orders_subtotal_non_negative", sql`${table.subtotalCents} >= 0`),
    check("orders_total_non_negative", sql`${table.totalCents} >= 0`),
    uniqueIndex("orders_tenant_idempotency_uidx").on(
      table.tenantId,
      table.idempotencyKey,
    ),
    index("orders_tenant_status_created_idx").on(
      table.tenantId,
      table.status,
      table.createdAt,
    ),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    productNameSnapshot: text("product_name_snapshot").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    quantity: integer("quantity").notNull(),
    totalCents: integer("total_cents").notNull(),
    notes: text("notes"),
  },
  (table) => [
    check("order_items_unit_price_non_negative", sql`${table.unitPriceCents} >= 0`),
    check("order_items_quantity_positive", sql`${table.quantity} > 0`),
    check("order_items_total_non_negative", sql`${table.totalCents} >= 0`),
    index("order_items_tenant_order_idx").on(table.tenantId, table.orderId),
  ],
);

export const orderItemAddons = pgTable(
  "order_item_addons",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    orderItemId: uuid("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "cascade" }),
    addonNameSnapshot: text("addon_name_snapshot").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    quantity: integer("quantity").default(1).notNull(),
  },
  (table) => [
    check(
      "order_item_addons_unit_price_non_negative",
      sql`${table.unitPriceCents} >= 0`,
    ),
    check("order_item_addons_quantity_positive", sql`${table.quantity} > 0`),
    index("order_item_addons_tenant_item_idx").on(
      table.tenantId,
      table.orderItemId,
    ),
  ],
);

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    scope: text("scope").notNull(),
    key: text("key").notNull(),
    requestHash: text("request_hash").notNull(),
    resourceId: uuid("resource_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("idempotency_keys_tenant_scope_key_uidx").on(
      table.tenantId,
      table.scope,
      table.key,
    ),
    index("idempotency_keys_expires_idx").on(table.expiresAt),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").references(() => tenants.id, {
      onDelete: "set null",
    }),
    actorUserId: text("actor_user_id"),
    actorRole: text("actor_role").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("audit_logs_tenant_created_idx").on(table.tenantId, table.createdAt),
  ],
);

/**
 * Buckets distribuídos de rate limiting em PostgreSQL (compatível com Vercel Serverless
 * sem custo de infraestrutura externa).
 */
export const rateLimitBuckets = pgTable(
  "rate_limit_buckets",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull(),
    windowResetAt: timestamp("window_reset_at", {
      withTimezone: true,
    }).notNull(),
  },
  (table) => [index("rate_limit_buckets_reset_idx").on(table.windowResetAt)],
);
