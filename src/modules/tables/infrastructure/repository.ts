import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { z } from "zod";
import { withTenantTransaction } from "@/db/client";
import {
  auditLogs,
  diningTables,
  subscriptions,
  tagBindings,
  tenants,
} from "@/db/schema";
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
    width: 280,
  });
}

export async function generateTableQrPngBuffer(
  menuUrl: string,
): Promise<Buffer> {
  return QRCode.toBuffer(menuUrl, {
    type: "png",
    errorCorrectionLevel: "M",
    margin: 2,
    width: 512,
  });
}

export const updateTableSchema = z
  .object({
    code: z
      .string()
      .min(1)
      .max(32)
      .regex(/^[A-Za-z0-9_-]+$/, "Código da mesa deve ser alfanumérico")
      .optional(),
    label: z.string().min(1).max(60).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export interface DiningTableWithTagsDTO extends DiningTableDTO {
  readonly tagBindings: Array<{
    readonly id: string;
    readonly externalTagId: string;
    readonly status: "active" | "disabled" | "revoked";
  }>;
}

export async function listTablesWithTagBindings(
  ctx: TenantContext,
): Promise<DiningTableWithTagsDTO[]> {
  assertTenantRole(ctx, "staff");
  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [tableRows, bindingRows] = await Promise.all([
      tx
        .select({
          id: diningTables.id,
          code: diningTables.code,
          label: diningTables.label,
          qrToken: diningTables.qrToken,
          isActive: diningTables.isActive,
        })
        .from(diningTables)
        .where(eq(diningTables.tenantId, ctx.tenantId))
        .orderBy(asc(diningTables.code)),
      tx
        .select({
          id: tagBindings.id,
          tableId: tagBindings.tableId,
          externalTagId: tagBindings.externalTagId,
          status: tagBindings.status,
        })
        .from(tagBindings)
        .where(eq(tagBindings.tenantId, ctx.tenantId)),
    ]);

    return tableRows.map((t) => ({
      ...t,
      tagBindings: bindingRows
        .filter((b) => b.tableId === t.id)
        .map((b) => ({
          id: b.id,
          externalTagId: b.externalTagId,
          status: b.status,
        })),
    }));
  });
}

/**
 * Edita mesa preservando integralmente o `qrToken` existente para não invalidar
 * QR Codes impressos nem tags NFC já vinculadas.
 */
export async function updateTable(
  ctx: TenantContext,
  tableId: string,
  rawInput: z.infer<typeof updateTableSchema>,
): Promise<DiningTableDTO> {
  assertTenantRole(ctx, "manager");
  const input = updateTableSchema.parse(rawInput);

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [updated] = await tx
      .update(diningTables)
      .set({
        ...(input.code !== undefined ? { code: input.code.toUpperCase() } : {}),
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(diningTables.tenantId, ctx.tenantId),
          eq(diningTables.id, tableId),
        ),
      )
      .returning({
        id: diningTables.id,
        code: diningTables.code,
        label: diningTables.label,
        qrToken: diningTables.qrToken,
        isActive: diningTables.isActive,
      });

    if (!updated) {
      throw new DomainError("NOT_FOUND", "Mesa não encontrada", 404);
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "tables.updated",
      entityType: "dining_table",
      entityId: updated.id,
      metadata: { code: updated.code, isActive: updated.isActive },
    });

    return updated;
  });
}

export async function getTableForQrExport(
  ctx: TenantContext,
  tableId: string,
): Promise<{
  table: DiningTableDTO;
  tenantName: string;
  tenantSlug: string;
}> {
  assertTenantRole(ctx, "manager");
  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [row] = await tx
      .select({
        id: diningTables.id,
        code: diningTables.code,
        label: diningTables.label,
        qrToken: diningTables.qrToken,
        isActive: diningTables.isActive,
        tenantName: tenants.name,
        tenantSlug: tenants.slug,
      })
      .from(diningTables)
      .innerJoin(tenants, eq(tenants.id, diningTables.tenantId))
      .where(
        and(
          eq(diningTables.tenantId, ctx.tenantId),
          eq(diningTables.id, tableId),
        ),
      )
      .limit(1);

    if (!row) {
      throw new DomainError("NOT_FOUND", "Mesa não encontrada", 404);
    }

    return {
      table: {
        id: row.id,
        code: row.code,
        label: row.label,
        qrToken: row.qrToken,
        isActive: row.isActive,
      },
      tenantName: row.tenantName,
      tenantSlug: row.tenantSlug,
    };
  });
}
