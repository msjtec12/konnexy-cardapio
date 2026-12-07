import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { subscriptionStatusEnum, tenantStatusEnum } from "./enums";

export const tenants = pgTable(
  "tenants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    status: tenantStatusEnum("status").default("active").notNull(),
    timezone: text("timezone").default("America/Sao_Paulo").notNull(),
    currency: text("currency").default("BRL").notNull(),
    onboardingStep: integer("onboarding_step").default(0).notNull(),
    onboardingCompletedAt: timestamp("onboarding_completed_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [uniqueIndex("tenants_slug_uidx").on(table.slug)],
);

export const tenantThemes = pgTable(
  "tenant_themes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    logoUrl: text("logo_url"),
    bannerUrl: text("banner_url"),
    primaryColor: text("primary_color").default("#0f172a").notNull(),
    primaryForegroundColor: text("primary_foreground_color")
      .default("#f8fafc")
      .notNull(),
    accentColor: text("accent_color").default("#b45309").notNull(),
    surfaceColor: text("surface_color").default("#ffffff").notNull(),
    textColor: text("text_color").default("#0f172a").notNull(),
    layoutMode: text("layout_mode").default("photographic").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [uniqueIndex("tenant_themes_tenant_uidx").on(table.tenantId)],
);

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    planCode: text("plan_code").default("starter").notNull(),
    status: subscriptionStatusEnum("status").default("trial").notNull(),
    maxTables: integer("max_tables").default(20).notNull(),
    maxProducts: integer("max_products").default(100).notNull(),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("subscriptions_tenant_uidx").on(table.tenantId),
    index("subscriptions_status_idx").on(table.status),
  ],
);
