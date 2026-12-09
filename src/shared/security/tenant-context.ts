import { z } from "zod";
import { DomainError } from "@/shared/domain/result";

export const tenantRoles = ["owner", "manager", "staff"] as const;
export type TenantRole = (typeof tenantRoles)[number];

export const platformRoles = ["master_admin"] as const;
export type PlatformRole = (typeof platformRoles)[number];

export const uuidSchema = z.string().uuid("Identificador UUID inválido");

export interface TenantContext {
  readonly tenantId: string;
  readonly userId: string;
  readonly role: TenantRole;
}

export interface MasterContext {
  readonly userId: string;
  readonly role: PlatformRole;
}

const ROLE_WEIGHT: Record<TenantRole, number> = {
  staff: 1,
  manager: 2,
  owner: 3,
};

export function createTenantContext(input: {
  tenantId: string;
  userId: string;
  role: TenantRole;
}): TenantContext {
  const tenantId = uuidSchema.parse(input.tenantId);
  const userId = z.string().min(1).parse(input.userId);
  return Object.freeze({
    tenantId,
    userId,
    role: z.enum(tenantRoles).parse(input.role),
  });
}

export function hasMinimumTenantRole(
  ctx: TenantContext,
  requiredRole: TenantRole,
): boolean {
  return ROLE_WEIGHT[ctx.role] >= ROLE_WEIGHT[requiredRole];
}

export function assertTenantRole(
  ctx: TenantContext,
  requiredRole: TenantRole,
): void {
  if (!hasMinimumTenantRole(ctx, requiredRole)) {
    throw new DomainError(
      "FORBIDDEN",
      `Permissão insuficiente: requer papel '${requiredRole}'`,
      403,
    );
  }
}

export function assertSameTenant(
  ctx: TenantContext,
  resourceTenantId: string,
): void {
  if (ctx.tenantId !== resourceTenantId) {
    throw new DomainError(
      "TENANT_MISMATCH",
      "Acesso negado: recurso pertence a outro estabelecimento",
      403,
    );
  }
}

export function assertMasterAdmin(
  ctx: MasterContext | null | undefined,
): asserts ctx is MasterContext {
  if (!ctx || ctx.role !== "master_admin") {
    throw new DomainError(
      "FORBIDDEN",
      "Acesso restrito ao painel master da plataforma",
      403,
    );
  }
}
