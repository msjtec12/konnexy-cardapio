import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { getDb, withTenantTransaction } from "@/db/client";
import {
  auditLogs,
  diningTables,
  subscriptions,
  tableSessions,
  tenants,
} from "@/db/schema";
import { isSubscriptionOperational } from "@/modules/tenancy";
import { DomainError } from "@/shared/domain/result";
import {
  assertTenantRole,
  type TenantContext,
} from "@/shared/security/tenant-context";
import {
  claimTableSessionSchema,
  generateTableConfirmationCode,
  openTableSessionSchema,
  verifyTableConfirmationCode,
  type ClaimTableSessionInput,
  type OpenTableSessionInput,
  type TableSessionDTO,
} from "../domain/session";

export async function openTableSession(
  ctx: TenantContext,
  rawInput: OpenTableSessionInput,
): Promise<TableSessionDTO> {
  assertTenantRole(ctx, "staff");
  const input = openTableSessionSchema.parse(rawInput);

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [table] = await tx
      .select({
        id: diningTables.id,
        code: diningTables.code,
        label: diningTables.label,
        isActive: diningTables.isActive,
      })
      .from(diningTables)
      .where(
        and(
          eq(diningTables.tenantId, ctx.tenantId),
          eq(diningTables.id, input.tableId),
        ),
      )
      .limit(1);

    if (!table || !table.isActive) {
      throw new DomainError(
        "NOT_FOUND",
        "Mesa não encontrada ou inativa",
        404,
      );
    }

    const now = new Date();
    // Encerra qualquer sessão anterior ainda aberta nesta mesa antes de abrir nova
    await tx
      .update(tableSessions)
      .set({
        status: "closed",
        closedByUserId: ctx.userId,
        closedAt: now,
      })
      .where(
        and(
          eq(tableSessions.tenantId, ctx.tenantId),
          eq(tableSessions.tableId, table.id),
          eq(tableSessions.status, "open"),
        ),
      );

    const sessionToken = randomBytes(24).toString("base64url");
    const confirmationCode = generateTableConfirmationCode();
    const expiresAt = new Date(now.getTime() + input.ttlMinutes * 60_000);

    const [created] = await tx
      .insert(tableSessions)
      .values({
        tenantId: ctx.tenantId,
        tableId: table.id,
        sessionToken,
        confirmationCode,
        status: "open",
        openedByUserId: ctx.userId,
        openedAt: now,
        expiresAt,
      })
      .returning();

    if (!created) {
      throw new DomainError(
        "INTERNAL_ERROR",
        "Falha ao abrir sessão da mesa",
        500,
      );
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "table_session.opened",
      entityType: "table_session",
      entityId: created.id,
      metadata: {
        tableId: table.id,
        tableCode: table.code,
        expiresAt: expiresAt.toISOString(),
      },
    });

    return {
      id: created.id,
      tableId: table.id,
      tableCode: table.code,
      tableLabel: table.label,
      sessionToken: created.sessionToken,
      confirmationCode: created.confirmationCode,
      status: created.status,
      openedAt: created.openedAt.toISOString(),
      expiresAt: created.expiresAt.toISOString(),
      closedAt: null,
    };
  });
}

export async function closeTableSession(
  ctx: TenantContext,
  sessionId: string,
): Promise<{ id: string; status: "closed" }> {
  assertTenantRole(ctx, "staff");

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const now = new Date();
    const [updated] = await tx
      .update(tableSessions)
      .set({
        status: "closed",
        closedByUserId: ctx.userId,
        closedAt: now,
      })
      .where(
        and(
          eq(tableSessions.tenantId, ctx.tenantId),
          eq(tableSessions.id, sessionId),
          eq(tableSessions.status, "open"),
        ),
      )
      .returning({ id: tableSessions.id });

    if (!updated) {
      throw new DomainError(
        "NOT_FOUND",
        "Sessão aberta não encontrada para encerramento",
        404,
      );
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "table_session.closed",
      entityType: "table_session",
      entityId: updated.id,
    });

    return { id: updated.id, status: "closed" };
  });
}

export async function listOpenTableSessions(
  ctx: TenantContext,
): Promise<TableSessionDTO[]> {
  assertTenantRole(ctx, "staff");

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const now = new Date();
    const rows = await tx
      .select({
        id: tableSessions.id,
        tableId: tableSessions.tableId,
        tableCode: diningTables.code,
        tableLabel: diningTables.label,
        sessionToken: tableSessions.sessionToken,
        confirmationCode: tableSessions.confirmationCode,
        status: tableSessions.status,
        openedAt: tableSessions.openedAt,
        expiresAt: tableSessions.expiresAt,
        closedAt: tableSessions.closedAt,
      })
      .from(tableSessions)
      .innerJoin(diningTables, eq(diningTables.id, tableSessions.tableId))
      .where(
        and(
          eq(tableSessions.tenantId, ctx.tenantId),
          eq(tableSessions.status, "open"),
          gt(tableSessions.expiresAt, now),
        ),
      )
      .orderBy(desc(tableSessions.openedAt))
      .limit(100);

    return rows.map((row) => ({
      id: row.id,
      tableId: row.tableId,
      tableCode: row.tableCode,
      tableLabel: row.tableLabel,
      sessionToken: row.sessionToken,
      confirmationCode: row.confirmationCode,
      status: row.status,
      openedAt: row.openedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    }));
  });
}

/**
 * Verifica apenas se a mesa possui sessão aberta (NUNCA expõe sessionToken
 * nem confirmationCode no HTML público, evitando abuso por QR Code fotografado).
 */
export async function hasOpenSessionForTable(
  tenantId: string,
  tableId: string,
): Promise<boolean> {
  return withTenantTransaction(tenantId, async (tx) => {
    const now = new Date();
    const [session] = await tx
      .select({ id: tableSessions.id })
      .from(tableSessions)
      .where(
        and(
          eq(tableSessions.tenantId, tenantId),
          eq(tableSessions.tableId, tableId),
          eq(tableSessions.status, "open"),
          gt(tableSessions.expiresAt, now),
        ),
      )
      .limit(1);

    return Boolean(session);
  });
}

/**
 * Emite a autorização temporária individual somente após validar o código de
 * confirmação de 6 dígitos da sessão aberta na mesa.
 */
export async function claimTableSession(
  rawInput: ClaimTableSessionInput,
): Promise<{ sessionToken: string; expiresAt: string }> {
  const input = claimTableSessionSchema.parse(rawInput);
  const db = getDb();

  return db.transaction(async (tx) => {
    const [tenantRow] = await tx
      .select({
        id: tenants.id,
        status: tenants.status,
        subscriptionStatus: subscriptions.status,
      })
      .from(tenants)
      .leftJoin(subscriptions, eq(subscriptions.tenantId, tenants.id))
      .where(eq(tenants.slug, input.tenantSlug))
      .limit(1);

    if (!tenantRow) {
      throw new DomainError("NOT_FOUND", "Estabelecimento não encontrado", 404);
    }

    if (
      !isSubscriptionOperational(
        tenantRow.status,
        tenantRow.subscriptionStatus ?? "suspended",
      )
    ) {
      throw new DomainError(
        "TENANT_SUSPENDED",
        "Estabelecimento temporariamente indisponível",
        403,
      );
    }

    await tx.execute(
      sql`SELECT set_config('app.current_tenant_id', ${tenantRow.id}, true)`,
    );

    const [table] = await tx
      .select({ id: diningTables.id })
      .from(diningTables)
      .where(
        and(
          eq(diningTables.tenantId, tenantRow.id),
          eq(diningTables.qrToken, input.qrToken),
          eq(diningTables.isActive, true),
        ),
      )
      .limit(1);

    if (!table) {
      throw new DomainError("NOT_FOUND", "Mesa inválida ou inativa", 404);
    }

    const now = new Date();
    const [session] = await tx
      .select({
        sessionToken: tableSessions.sessionToken,
        confirmationCode: tableSessions.confirmationCode,
        expiresAt: tableSessions.expiresAt,
      })
      .from(tableSessions)
      .where(
        and(
          eq(tableSessions.tenantId, tenantRow.id),
          eq(tableSessions.tableId, table.id),
          eq(tableSessions.status, "open"),
          gt(tableSessions.expiresAt, now),
        ),
      )
      .orderBy(desc(tableSessions.openedAt))
      .limit(1);

    if (!session) {
      throw new DomainError(
        "FORBIDDEN",
        "Mesa sem sessão aberta. Solicite a abertura a um funcionário.",
        403,
      );
    }

    if (
      !verifyTableConfirmationCode(
        session.confirmationCode,
        input.confirmationCode,
      )
    ) {
      throw new DomainError(
        "UNAUTHORIZED",
        "Código de confirmação da mesa inválido",
        401,
      );
    }

    return {
      sessionToken: session.sessionToken,
      expiresAt: session.expiresAt.toISOString(),
    };
  });
}
