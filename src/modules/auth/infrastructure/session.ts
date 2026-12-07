import "server-only";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { tenantMemberships } from "@/db/schema";
import { getServerEnv } from "@/shared/config/env";
import { DomainError } from "@/shared/domain/result";
import {
  createTenantContext,
  type MasterContext,
  type TenantContext,
  type TenantRole,
} from "@/shared/security/tenant-context";

const neonSessionResponseSchema = z.object({
  user: z
    .object({
      id: z.string().min(1),
      email: z.string().email().optional(),
      name: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

export interface AuthenticatedUser {
  readonly userId: string;
  readonly email: string | null;
  readonly name: string | null;
  readonly isMasterAdmin: boolean;
}

function getMasterAdminAllowlist(): Set<string> {
  const env = getServerEnv();
  return new Set(
    env.MASTER_ADMIN_USER_IDS.split(",")
      .map((id) => id.trim())
      .filter((id) => id.length > 0),
  );
}

/**
 * Valida a sessão diretamente no servidor contra a instância Neon Auth
 * encaminhando os cookies HttpOnly da requisição atual.
 */
export async function getServerSession(): Promise<AuthenticatedUser | null> {
  const env = getServerEnv();
  const cookieStore = await cookies();
  const cookieHeader = cookieStore
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");

  if (!cookieHeader) {
    return null;
  }

  let response: Response;
  try {
    const baseUrl = env.NEON_AUTH_BASE_URL.replace(/\/+$/, "");
    response = await fetch(`${baseUrl}/get-session`, {
      method: "GET",
      headers: {
        cookie: cookieHeader,
        accept: "application/json",
        origin: new URL(env.NEXT_PUBLIC_APP_URL).origin,
      },
      cache: "no-store",
    });
  } catch {
    return null;
  }

  if (!response.ok) {
    return null;
  }

  const parsed = neonSessionResponseSchema.safeParse(await response.json());
  if (!parsed.success || !parsed.data.user) {
    return null;
  }

  const { user } = parsed.data;
  const masterIds = getMasterAdminAllowlist();

  return {
    userId: user.id,
    email: user.email ?? null,
    name: user.name ?? null,
    isMasterAdmin: masterIds.has(user.id),
  };
}

export async function requireAuthenticatedUser(): Promise<AuthenticatedUser> {
  const user = await getServerSession();
  if (!user) {
    throw new DomainError(
      "UNAUTHORIZED",
      "Autenticação obrigatória para acessar este recurso",
      401,
    );
  }
  return user;
}

export async function requireMasterContext(): Promise<MasterContext> {
  const user = await requireAuthenticatedUser();
  if (!user.isMasterAdmin) {
    throw new DomainError(
      "FORBIDDEN",
      "Acesso restrito ao painel master da plataforma",
      403,
    );
  }
  return Object.freeze({
    userId: user.userId,
    role: "master_admin" as const,
  });
}

/**
 * Resolve o TenantContext no servidor a partir da sessão autenticada +
 * tabela `tenant_memberships`. Nunca confia em tenantId ou role enviados pelo cliente.
 */
export async function requireTenantContext(
  requestedTenantId?: string,
): Promise<TenantContext> {
  const user = await requireAuthenticatedUser();
  const db = getDb();

  const conditions = [
    eq(tenantMemberships.userId, user.userId),
    eq(tenantMemberships.isActive, true),
  ];

  if (requestedTenantId) {
    conditions.push(eq(tenantMemberships.tenantId, requestedTenantId));
  }

  const [membership] = await db
    .select({
      tenantId: tenantMemberships.tenantId,
      role: tenantMemberships.role,
    })
    .from(tenantMemberships)
    .where(and(...conditions))
    .limit(1);

  if (!membership) {
    throw new DomainError(
      "FORBIDDEN",
      "Usuário não possui vínculo ativo com o estabelecimento",
      403,
    );
  }

  return createTenantContext({
    tenantId: membership.tenantId,
    userId: user.userId,
    role: membership.role as TenantRole,
  });
}
