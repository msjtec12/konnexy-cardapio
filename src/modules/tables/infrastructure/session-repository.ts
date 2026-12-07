import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq, gt } from "drizzle-orm";
import { withTenantTransaction } from "@/db/client";
import { auditLogs, diningTables, tableSessions } from "@/db/schema";
import { DomainError } from "@/shared/domain/result";
import {
  assertTenantRole,
  type TenantContext,
} from "@/shared/security/tenant-context";
import {
  openTableSessionSchema,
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
    const expiresAt = new Date(now.getTime() + input.ttlMinutes * 60_000);

    const [created] = await tx
      .insert(tableSessions)
      .values({
        tenantId: ctx.tenantId,
        tableId: table.id,
        sessionToken,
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
      status: row.status,
      openedAt: row.openedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    }));
  });
}

export async function resolveOpenSessionForTable(
  tenantId: string,
  tableId: string,
): Promise<{ id: string; sessionToken: string; expiresAt: string } | null> {
  return withTenantTransaction(tenantId, async (tx) => {
    const now = new Date();
    const [session] = await tx
      .select({
        id: tableSessions.id,
        sessionToken: tableSessions.sessionToken,
        expiresAt: tableSessions.expiresAt,
      })
      .from(tableSessions)
      .where(
        and(
          eq(tableSessions.tenantId, tenantId),
          eq(tableSessions.tableId, tableId),
          eq(tableSessions.status, "open"),
          gt(tableSessions.expiresAt, now),
        ),
      )
      .orderBy(desc(tableSessions.openedAt))
      .limit(1);

    if (!session) return null;
    return {
      id: session.id,
      sessionToken: session.sessionToken,
      expiresAt: session.expiresAt.toISOString(),
    };
  });
}
