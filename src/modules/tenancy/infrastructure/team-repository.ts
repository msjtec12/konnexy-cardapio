import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenantTransaction } from "@/db/client";
import { auditLogs, tenantMemberships, tenants } from "@/db/schema";
import { DomainError } from "@/shared/domain/result";
import {
  assertTenantRole,
  tenantRoles,
  type TenantContext,
  type TenantRole,
} from "@/shared/security/tenant-context";

export const inviteMemberSchema = z
  .object({
    userId: z.string().min(4, "User ID Neon Auth obrigatório").max(128),
    role: z.enum(tenantRoles),
  })
  .strict();

export const updateMemberSchema = z
  .object({
    role: z.enum(tenantRoles).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateOnboardingSchema = z
  .object({
    name: z.string().min(2).max(120).optional(),
    onboardingStep: z.number().int().min(0).max(7).optional(),
    completed: z.boolean().optional(),
  })
  .strict();

export interface TeamMemberDTO {
  readonly id: string;
  readonly userId: string;
  readonly role: TenantRole;
  readonly isActive: boolean;
  readonly createdAt: string;
}

export interface OnboardingStateDTO {
  readonly tenantId: string;
  readonly name: string;
  readonly slug: string;
  readonly onboardingStep: number;
  readonly onboardingCompletedAt: string | null;
}

export async function listTeamMembers(
  ctx: TenantContext,
): Promise<TeamMemberDTO[]> {
  assertTenantRole(ctx, "manager");

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const rows = await tx
      .select()
      .from(tenantMemberships)
      .where(eq(tenantMemberships.tenantId, ctx.tenantId));

    return rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      role: r.role,
      isActive: r.isActive,
      createdAt: r.createdAt.toISOString(),
    }));
  });
}

export async function inviteTeamMember(
  ctx: TenantContext,
  rawInput: z.infer<typeof inviteMemberSchema>,
): Promise<TeamMemberDTO> {
  assertTenantRole(ctx, "owner");
  const input = inviteMemberSchema.parse(rawInput);

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [upserted] = await tx
      .insert(tenantMemberships)
      .values({
        tenantId: ctx.tenantId,
        userId: input.userId.trim(),
        role: input.role,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: [tenantMemberships.tenantId, tenantMemberships.userId],
        set: {
          role: input.role,
          isActive: true,
          updatedAt: new Date(),
        },
      })
      .returning();

    if (!upserted) {
      throw new DomainError("INTERNAL_ERROR", "Falha ao vincular funcionário", 500);
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "team.member.invited",
      entityType: "tenant_membership",
      entityId: upserted.id,
      metadata: { targetUserId: upserted.userId, role: upserted.role },
    });

    return {
      id: upserted.id,
      userId: upserted.userId,
      role: upserted.role,
      isActive: upserted.isActive,
      createdAt: upserted.createdAt.toISOString(),
    };
  });
}

/**
 * Atualiza papel ou revoga acesso de funcionário, bloqueando remoção/rebaixamento
 * do último proprietário (`owner`) ativo do estabelecimento.
 */
export async function updateTeamMember(
  ctx: TenantContext,
  membershipId: string,
  rawInput: z.infer<typeof updateMemberSchema>,
): Promise<TeamMemberDTO> {
  assertTenantRole(ctx, "owner");
  const input = updateMemberSchema.parse(rawInput);

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [target] = await tx
      .select()
      .from(tenantMemberships)
      .where(
        and(
          eq(tenantMemberships.tenantId, ctx.tenantId),
          eq(tenantMemberships.id, membershipId),
        ),
      )
      .limit(1);

    if (!target) {
      throw new DomainError("NOT_FOUND", "Vínculo de funcionário não encontrado", 404);
    }

    const willLoseOwner =
      target.role === "owner" &&
      target.isActive &&
      (input.isActive === false ||
        (input.role !== undefined && input.role !== "owner"));

    if (willLoseOwner) {
      // Lock FOR UPDATE em todos os owners ativos do tenant para impedir condição
      // de corrida quando dois proprietários tentam se revogar simultaneamente.
      const lockedOwners = await tx.execute<{ id: string }>(sql`
        SELECT id
        FROM tenant_memberships
        WHERE tenant_id = ${ctx.tenantId}
          AND role = 'owner'
          AND is_active = true
        FOR UPDATE
      `);

      if (lockedOwners.rows.length <= 1) {
        throw new DomainError(
          "FORBIDDEN",
          "Não é permitido remover ou rebaixar o último proprietário (owner) ativo do estabelecimento.",
          409,
        );
      }
    }

    const [updated] = await tx
      .update(tenantMemberships)
      .set({
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(tenantMemberships.tenantId, ctx.tenantId),
          eq(tenantMemberships.id, membershipId),
        ),
      )
      .returning();

    if (!updated) {
      throw new DomainError("INTERNAL_ERROR", "Falha ao atualizar funcionário", 500);
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action:
        input.isActive === false
          ? "team.member.revoked"
          : "team.member.updated",
      entityType: "tenant_membership",
      entityId: updated.id,
      metadata: {
        targetUserId: updated.userId,
        role: updated.role,
        isActive: updated.isActive,
      },
    });

    return {
      id: updated.id,
      userId: updated.userId,
      role: updated.role,
      isActive: updated.isActive,
      createdAt: updated.createdAt.toISOString(),
    };
  });
}

export async function getTenantOnboarding(
  ctx: TenantContext,
): Promise<OnboardingStateDTO> {
  assertTenantRole(ctx, "manager");

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [tenant] = await tx
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        onboardingStep: tenants.onboardingStep,
        onboardingCompletedAt: tenants.onboardingCompletedAt,
      })
      .from(tenants)
      .where(eq(tenants.id, ctx.tenantId))
      .limit(1);

    if (!tenant) {
      throw new DomainError("NOT_FOUND", "Estabelecimento não encontrado", 404);
    }

    return {
      tenantId: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      onboardingStep: tenant.onboardingStep,
      onboardingCompletedAt: tenant.onboardingCompletedAt
        ? tenant.onboardingCompletedAt.toISOString()
        : null,
    };
  });
}

export async function updateTenantOnboarding(
  ctx: TenantContext,
  rawInput: z.infer<typeof updateOnboardingSchema>,
): Promise<OnboardingStateDTO> {
  assertTenantRole(ctx, "manager");
  const input = updateOnboardingSchema.parse(rawInput);

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [updated] = await tx
      .update(tenants)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.onboardingStep !== undefined
          ? { onboardingStep: input.onboardingStep }
          : {}),
        ...(input.completed === true
          ? { onboardingCompletedAt: new Date(), onboardingStep: 7 }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(tenants.id, ctx.tenantId))
      .returning({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        onboardingStep: tenants.onboardingStep,
        onboardingCompletedAt: tenants.onboardingCompletedAt,
      });

    if (!updated) {
      throw new DomainError("NOT_FOUND", "Estabelecimento não encontrado", 404);
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "tenant.onboarding.updated",
      entityType: "tenant",
      entityId: updated.id,
      metadata: {
        onboardingStep: updated.onboardingStep,
        completed: Boolean(updated.onboardingCompletedAt),
      },
    });

    return {
      tenantId: updated.id,
      name: updated.name,
      slug: updated.slug,
      onboardingStep: updated.onboardingStep,
      onboardingCompletedAt: updated.onboardingCompletedAt
        ? updated.onboardingCompletedAt.toISOString()
        : null,
    };
  });
}
