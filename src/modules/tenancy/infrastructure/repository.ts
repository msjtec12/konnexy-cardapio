import "server-only";
import { eq } from "drizzle-orm";
import { getDb, withTenantTransaction } from "@/db/client";
import {
  auditLogs,
  subscriptions,
  tenants,
  tenantThemes,
} from "@/db/schema";
import { DomainError } from "@/shared/domain/result";
import {
  assertTenantRole,
  type TenantContext,
} from "@/shared/security/tenant-context";
import {
  assertThemeWcagAAContrast,
  tenantThemeInputSchema,
  type TenantThemeInput,
} from "../domain/theme";

export interface TenantThemeDTO {
  readonly logoUrl: string | null;
  readonly bannerUrl: string | null;
  readonly primaryColor: string;
  readonly primaryForegroundColor: string;
  readonly accentColor: string;
  readonly surfaceColor: string;
  readonly textColor: string;
  readonly layoutMode: "compact" | "photographic";
}

export interface PublicTenantDTO {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly status: "active" | "suspended";
  readonly subscriptionStatus:
    | "trial"
    | "active"
    | "past_due"
    | "suspended"
    | "cancelled";
  readonly isOperational: boolean;
  readonly theme: TenantThemeDTO;
}

export function isSubscriptionOperational(
  tenantStatus: "active" | "suspended",
  subscriptionStatus:
    | "trial"
    | "active"
    | "past_due"
    | "suspended"
    | "cancelled",
): boolean {
  if (tenantStatus !== "active") return false;
  return (
    subscriptionStatus === "trial" ||
    subscriptionStatus === "active" ||
    subscriptionStatus === "past_due"
  );
}

export async function getPublicTenantBySlug(
  slug: string,
): Promise<PublicTenantDTO | null> {
  const db = getDb();
  const [row] = await db
    .select({
      id: tenants.id,
      slug: tenants.slug,
      name: tenants.name,
      status: tenants.status,
      subscriptionStatus: subscriptions.status,
      logoUrl: tenantThemes.logoUrl,
      bannerUrl: tenantThemes.bannerUrl,
      primaryColor: tenantThemes.primaryColor,
      primaryForegroundColor: tenantThemes.primaryForegroundColor,
      accentColor: tenantThemes.accentColor,
      surfaceColor: tenantThemes.surfaceColor,
      textColor: tenantThemes.textColor,
      layoutMode: tenantThemes.layoutMode,
    })
    .from(tenants)
    .leftJoin(subscriptions, eq(subscriptions.tenantId, tenants.id))
    .leftJoin(tenantThemes, eq(tenantThemes.tenantId, tenants.id))
    .where(eq(tenants.slug, slug))
    .limit(1);

  if (!row) return null;

  const subscriptionStatus = row.subscriptionStatus ?? "suspended";
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    status: row.status,
    subscriptionStatus,
    isOperational: isSubscriptionOperational(row.status, subscriptionStatus),
    theme: {
      logoUrl: row.logoUrl ?? null,
      bannerUrl: row.bannerUrl ?? null,
      primaryColor: row.primaryColor ?? "#0f172a",
      primaryForegroundColor: row.primaryForegroundColor ?? "#f8fafc",
      accentColor: row.accentColor ?? "#b45309",
      surfaceColor: row.surfaceColor ?? "#ffffff",
      textColor: row.textColor ?? "#0f172a",
      layoutMode:
        row.layoutMode === "compact" ? "compact" : "photographic",
    },
  };
}

export async function getTenantTheme(
  ctx: TenantContext,
): Promise<TenantThemeDTO> {
  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [theme] = await tx
      .select({
        logoUrl: tenantThemes.logoUrl,
        bannerUrl: tenantThemes.bannerUrl,
        primaryColor: tenantThemes.primaryColor,
        primaryForegroundColor: tenantThemes.primaryForegroundColor,
        accentColor: tenantThemes.accentColor,
        surfaceColor: tenantThemes.surfaceColor,
        textColor: tenantThemes.textColor,
        layoutMode: tenantThemes.layoutMode,
      })
      .from(tenantThemes)
      .where(eq(tenantThemes.tenantId, ctx.tenantId))
      .limit(1);

    if (!theme) {
      return {
        logoUrl: null,
        bannerUrl: null,
        primaryColor: "#0f172a",
        primaryForegroundColor: "#f8fafc",
        accentColor: "#b45309",
        surfaceColor: "#ffffff",
        textColor: "#0f172a",
        layoutMode: "photographic",
      };
    }

    return {
      ...theme,
      layoutMode: theme.layoutMode === "compact" ? "compact" : "photographic",
    };
  });
}

export async function updateTenantTheme(
  ctx: TenantContext,
  rawInput: TenantThemeInput,
): Promise<TenantThemeDTO> {
  assertTenantRole(ctx, "manager");
  const input = tenantThemeInputSchema.parse(rawInput);
  assertThemeWcagAAContrast(input);

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [updated] = await tx
      .insert(tenantThemes)
      .values({
        tenantId: ctx.tenantId,
        logoUrl: input.logoUrl ?? null,
        bannerUrl: input.bannerUrl ?? null,
        primaryColor: input.primaryColor,
        primaryForegroundColor: input.primaryForegroundColor,
        accentColor: input.accentColor,
        surfaceColor: input.surfaceColor,
        textColor: input.textColor,
        layoutMode: input.layoutMode,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: tenantThemes.tenantId,
        set: {
          logoUrl: input.logoUrl ?? null,
          bannerUrl: input.bannerUrl ?? null,
          primaryColor: input.primaryColor,
          primaryForegroundColor: input.primaryForegroundColor,
          accentColor: input.accentColor,
          surfaceColor: input.surfaceColor,
          textColor: input.textColor,
          layoutMode: input.layoutMode,
          updatedAt: new Date(),
        },
      })
      .returning({
        logoUrl: tenantThemes.logoUrl,
        bannerUrl: tenantThemes.bannerUrl,
        primaryColor: tenantThemes.primaryColor,
        primaryForegroundColor: tenantThemes.primaryForegroundColor,
        accentColor: tenantThemes.accentColor,
        surfaceColor: tenantThemes.surfaceColor,
        textColor: tenantThemes.textColor,
        layoutMode: tenantThemes.layoutMode,
      });

    if (!updated) {
      throw new DomainError(
        "INTERNAL_ERROR",
        "Não foi possível salvar a personalização visual",
        500,
      );
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "tenant.theme.updated",
      entityType: "tenant_theme",
      entityId: ctx.tenantId,
      metadata: {
        primaryColor: updated.primaryColor,
        surfaceColor: updated.surfaceColor,
      },
    });

    return {
      ...updated,
      layoutMode: updated.layoutMode === "compact" ? "compact" : "photographic",
    };
  });
}
