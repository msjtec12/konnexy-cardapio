import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { withTenantTransaction } from "@/db/client";
import { auditLogs, diningTables, subscriptions } from "@/db/schema";
import { DomainError } from "@/shared/domain/result";
import {
  assertTenantRole,
  type TenantContext,
} from "@/shared/security/tenant-context";
import {
  createTableSchema,
  type CreateTableInput,
  type DiningTableDTO,
} from "../domain/schemas";

export async function listTables(
  ctx: TenantContext,
): Promise<DiningTableDTO[]> {
  assertTenantRole(ctx, "staff");
  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const rows = await tx
      .select({
        id: diningTables.id,
        code: diningTables.code,
        label: diningTables.label,
        qrToken: diningTables.qrToken,
        isActive: diningTables.isActive,
      })
      .from(diningTables)
      .where(eq(diningTables.tenantId, ctx.tenantId))
      .orderBy(asc(diningTables.code));

    return rows;
  });
}

export async function createTable(
  ctx: TenantContext,
  rawInput: CreateTableInput,
): Promise<DiningTableDTO> {
  assertTenantRole(ctx, "manager");
  const input = createTableSchema.parse(rawInput);

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [sub] = await tx
      .select({ maxTables: subscriptions.maxTables })
      .from(subscriptions)
      .where(eq(subscriptions.tenantId, ctx.tenantId))
      .limit(1);

    const [tableCountRow] = await tx
      .select({ total: count() })
      .from(diningTables)
      .where(eq(diningTables.tenantId, ctx.tenantId));

    const currentCount = tableCountRow?.total ?? 0;
    if (sub && currentCount >= sub.maxTables) {
      throw new DomainError(
        "FORBIDDEN",
        `Limite de mesas do plano atingido (${sub.maxTables})`,
        403,
      );
    }

    const qrToken = randomBytes(18).toString("base64url");

    const [created] = await tx
      .insert(diningTables)
      .values({
        tenantId: ctx.tenantId,
        code: input.code.toUpperCase(),
        label: input.label,
        qrToken,
        isActive: true,
      })
      .returning({
        id: diningTables.id,
        code: diningTables.code,
        label: diningTables.label,
        qrToken: diningTables.qrToken,
        isActive: diningTables.isActive,
      });

    if (!created) {
      throw new DomainError("INTERNAL_ERROR", "Falha ao criar mesa", 500);
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "tables.created",
      entityType: "dining_table",
      entityId: created.id,
      metadata: { code: created.code },
    });

    return created;
  });
}

export async function resolveActiveTableByQrToken(
  tenantId: string,
  qrToken: string,
): Promise<DiningTableDTO | null> {
  return withTenantTransaction(tenantId, async (tx) => {
    const [table] = await tx
      .select({
        id: diningTables.id,
        code: diningTables.code,
        label: diningTables.label,
        qrToken: diningTables.qrToken,
        isActive: diningTables.isActive,
      })
      .from(diningTables)
      .where(
        and(
          eq(diningTables.tenantId, tenantId),
          eq(diningTables.qrToken, qrToken),
          eq(diningTables.isActive, true),
        ),
      )
      .limit(1);

    return table ?? null;
  });
}

export async function generateTableQrSvg(menuUrl: string): Promise<string> {
  return QRCode.toString(menuUrl, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
    width: 240,
  });
}
