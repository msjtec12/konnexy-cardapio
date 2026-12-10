import "server-only";
import { z } from "zod";
import { desc, eq, sql } from "drizzle-orm";
import { getDb, withTenantTransaction } from "@/db/client";
import {
  auditLogs,
  subscriptions,
  tenantMemberships,
  tenants,
  tenantThemes,
} from "@/db/schema";
import { DomainError } from "@/shared/domain/result";
import {
  assertMasterAdmin,
  type MasterContext,
} from "@/shared/security/tenant-context";
import {
  createTenantWithSubscriptionSchema,
  updateSubscriptionSchema,
  type CreateTenantWithSubscriptionInput,
  type SubscriptionStatus,
  type UpdateSubscriptionInput,
} from "../domain/schemas";

export interface MasterTenantSubscriptionDTO {
  readonly tenantId: string;
  readonly slug: string;
  readonly name: string;
  readonly tenantStatus: "active" | "suspended";
  readonly planCode: string;
  readonly subscriptionStatus: SubscriptionStatus;
  readonly maxTables: number;
  readonly maxProducts: number;
  readonly trialEndsAt: string | null;
  readonly createdAt: string;
}

export async function listTenantsWithSubscriptions(
  ctx: MasterContext,
): Promise<MasterTenantSubscriptionDTO[]> {
  assertMasterAdmin(ctx);
  const db = getDb();

  const rows = await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.master_subscription_read', 'on', true)`);
    return tx
      .select({
        tenantId: tenants.id,
        slug: tenants.slug,
        name: tenants.name,
        tenantStatus: tenants.status,
        planCode: subscriptions.planCode,
        subscriptionStatus: subscriptions.status,
        maxTables: subscriptions.maxTables,
        maxProducts: subscriptions.maxProducts,
        trialEndsAt: subscriptions.trialEndsAt,
        createdAt: tenants.createdAt,
      })
      .from(tenants)
      .innerJoin(subscriptions, eq(subscriptions.tenantId, tenants.id))
      .orderBy(desc(tenants.createdAt))
      .limit(100);
  });

  return rows.map((row) => ({
    tenantId: row.tenantId,
    slug: row.slug,
    name: row.name,
    tenantStatus: row.tenantStatus,
    planCode: row.planCode,
    subscriptionStatus: row.subscriptionStatus,
    maxTables: row.maxTables,
    maxProducts: row.maxProducts,
    trialEndsAt: row.trialEndsAt ? row.trialEndsAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function provisionTenantWithSubscription(
  ctx: MasterContext,
  rawInput: CreateTenantWithSubscriptionInput,
): Promise<MasterTenantSubscriptionDTO> {
  assertMasterAdmin(ctx);
  const input = createTenantWithSubscriptionSchema.parse(rawInput);
  const db = getDb();

  return db.transaction(async (tx) => {
    const [tenant] = await tx
      .insert(tenants)
      .values({
        name: input.name,
        slug: input.slug,
        status: "active",
      })
      .returning();

    if (!tenant) {
      throw new DomainError(
        "INTERNAL_ERROR",
        "Falha ao criar estabelecimento",
        500,
      );
    }

    await tx.execute(
      sql`SELECT set_config('app.current_tenant_id', ${tenant.id}, true)`,
    );

    const trialEndsAt =
      input.trialDays > 0
        ? new Date(Date.now() + input.trialDays * 24 * 60 * 60 * 1000)
        : null;

    const [sub] = await tx
      .insert(subscriptions)
      .values({
        tenantId: tenant.id,
        planCode: input.planCode,
        status: input.trialDays > 0 ? "trial" : "active",
        maxTables: input.maxTables,
        maxProducts: input.maxProducts,
        trialEndsAt,
      })
      .returning();

    await tx.insert(tenantThemes).values({
      tenantId: tenant.id,
    });

    await tx.insert(tenantMemberships).values({
      tenantId: tenant.id,
      userId: input.ownerUserId,
      role: "owner",
      isActive: true,
    });

    await tx.insert(auditLogs).values({
      tenantId: tenant.id,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "master.tenant.provisioned",
      entityType: "tenant",
      entityId: tenant.id,
      metadata: {
        slug: tenant.slug,
        planCode: input.planCode,
      },
    });

    if (!sub) {
      throw new DomainError(
        "INTERNAL_ERROR",
        "Falha ao criar assinatura inicial",
        500,
      );
    }

    return {
      tenantId: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      tenantStatus: tenant.status,
      planCode: sub.planCode,
      subscriptionStatus: sub.status,
      maxTables: sub.maxTables,
      maxProducts: sub.maxProducts,
      trialEndsAt: sub.trialEndsAt ? sub.trialEndsAt.toISOString() : null,
      createdAt: tenant.createdAt.toISOString(),
    };
  });
}

export async function updateTenantSubscription(
  ctx: MasterContext,
  rawInput: UpdateSubscriptionInput,
): Promise<void> {
  assertMasterAdmin(ctx);
  const input = updateSubscriptionSchema.parse(rawInput);
  const db = getDb();

  await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('app.current_tenant_id', ${input.tenantId}, true)`,
    );

    const [updatedSub] = await tx
      .update(subscriptions)
      .set({
        status: input.status,
        ...(input.planCode !== undefined ? { planCode: input.planCode } : {}),
        ...(input.maxTables !== undefined ? { maxTables: input.maxTables } : {}),
        ...(input.maxProducts !== undefined
          ? { maxProducts: input.maxProducts }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(subscriptions.tenantId, input.tenantId))
      .returning({ id: subscriptions.id });

    if (!updatedSub) {
      throw new DomainError("NOT_FOUND", "Assinatura não encontrada", 404);
    }

    const nextTenantStatus =
      input.status === "suspended" || input.status === "cancelled"
        ? "suspended"
        : "active";

    await tx
      .update(tenants)
      .set({ status: nextTenantStatus, updatedAt: new Date() })
      .where(eq(tenants.id, input.tenantId));

    await tx.insert(auditLogs).values({
      tenantId: input.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "master.subscription.updated",
      entityType: "subscription",
      entityId: updatedSub.id,
      metadata: {
        status: input.status,
        tenantStatus: nextTenantStatus,
      },
    });
  });
}

export async function addTenantMember(ctx: MasterContext, raw: unknown) {
  assertMasterAdmin(ctx);
  const { tenantId, userId, role } = z.object({
    tenantId: z.string().uuid(),
    userId: z.string().trim().min(1).max(255),
    role: z.enum(["owner", "manager", "staff"]),
  }).parse(raw);
  await withTenantTransaction(tenantId, async (tx) => {
    const added = await tx.insert(tenantMemberships)
      .values({ tenantId, userId, role })
      .onConflictDoNothing()
      .returning({ id: tenantMemberships.id });
    if (!added.length) throw new DomainError("CONFLICT", "Esta conta já possui vínculo com o estabelecimento.", 409);
    await tx.insert(auditLogs).values({
      tenantId, actorUserId: ctx.userId, actorRole: ctx.role,
      action: "master.membership.created", entityType: "membership",
      entityId: added[0]!.id, metadata: { role },
    });
  });
}
