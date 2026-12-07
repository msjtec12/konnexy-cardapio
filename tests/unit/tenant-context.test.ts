import { describe, expect, it } from "vitest";
import { DomainError } from "@/shared/domain/result";
import {
  assertMasterAdmin,
  assertSameTenant,
  assertTenantRole,
  createTenantContext,
  hasMinimumTenantRole,
} from "@/shared/security/tenant-context";

const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";

describe("TenantContext e Autorização RBAC", () => {
  it("valida hierarquia de papéis dentro do estabelecimento", () => {
    const staffCtx = createTenantContext({
      tenantId: TENANT_A,
      userId: "user_staff",
      role: "staff",
    });
    const managerCtx = createTenantContext({
      tenantId: TENANT_A,
      userId: "user_manager",
      role: "manager",
    });
    const ownerCtx = createTenantContext({
      tenantId: TENANT_A,
      userId: "user_owner",
      role: "owner",
    });

    expect(hasMinimumTenantRole(staffCtx, "staff")).toBe(true);
    expect(hasMinimumTenantRole(staffCtx, "manager")).toBe(false);
    expect(hasMinimumTenantRole(managerCtx, "manager")).toBe(true);
    expect(hasMinimumTenantRole(managerCtx, "owner")).toBe(false);
    expect(hasMinimumTenantRole(ownerCtx, "owner")).toBe(true);

    expect(() => assertTenantRole(staffCtx, "manager")).toThrow(DomainError);
  });

  it("bloqueia acesso cruzado entre estabelecimentos (BOLA/IDOR)", () => {
    const ctxA = createTenantContext({
      tenantId: TENANT_A,
      userId: "user_1",
      role: "owner",
    });

    expect(() => assertSameTenant(ctxA, TENANT_A)).not.toThrow();
    expect(() => assertSameTenant(ctxA, TENANT_B)).toThrow(DomainError);
  });

  it("restringe operações master exclusivamente a master_admin", () => {
    expect(() => assertMasterAdmin(null)).toThrow(DomainError);
    expect(() =>
      assertMasterAdmin({ userId: "master_1", role: "master_admin" }),
    ).not.toThrow();
  });
});
