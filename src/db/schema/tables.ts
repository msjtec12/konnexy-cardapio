import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { tagBindingStatusEnum } from "./enums";
import { tenants } from "./tenants";

export const diningTables = pgTable(
  "dining_tables",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    label: text("label").notNull(),
    qrToken: text("qr_token").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("dining_tables_tenant_code_uidx").on(
      table.tenantId,
      table.code,
    ),
    uniqueIndex("dining_tables_qr_token_uidx").on(table.qrToken),
  ],
);

export const tagBindings = pgTable(
  "tag_bindings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    tableId: uuid("table_id")
      .notNull()
      .references(() => diningTables.id, { onDelete: "restrict" }),
    externalTagId: text("external_tag_id").notNull(),
    provider: text("provider").default("konnexy_tag").notNull(),
    status: tagBindingStatusEnum("status").default("active").notNull(),
    boundAt: timestamp("bound_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("tag_bindings_external_id_uidx").on(
      table.provider,
      table.externalTagId,
    ),
    index("tag_bindings_tenant_table_idx").on(table.tenantId, table.tableId),
  ],
);
