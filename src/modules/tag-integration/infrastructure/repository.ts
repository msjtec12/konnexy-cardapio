import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  auditLogs,
  diningTables,
  idempotencyKeys,
  tagBindings,
  tenants,
} from "@/db/schema";
import { DomainError } from "@/shared/domain/result";
import {
  assertMatchingPayloadHash,
  hashIdempotencyPayload,
} from "@/shared/security/idempotency";
import type { TagEventEnvelope } from "../domain/contract";

export interface ResolvedExternalTagDTO {
  readonly tenantSlug: string;
  readonly qrToken: string;
  readonly tableCode: string;
}

export async function resolveExternalTag(
  externalTagId: string,
): Promise<ResolvedExternalTagDTO | null> {
  const db = getDb();
  const [row] = await db
    .select({
      tenantSlug: tenants.slug,
      tenantStatus: tenants.status,
      qrToken: diningTables.qrToken,
      tableCode: diningTables.code,
      tableActive: diningTables.isActive,
      bindingStatus: tagBindings.status,
    })
    .from(tagBindings)
    .innerJoin(tenants, eq(tenants.id, tagBindings.tenantId))
    .innerJoin(diningTables, eq(diningTables.id, tagBindings.tableId))
    .where(
      and(
        eq(tagBindings.provider, "konnexy_tag"),
        eq(tagBindings.externalTagId, externalTagId),
      ),
    )
    .limit(1);

  if (
    !row ||
    row.bindingStatus !== "active" ||
    !row.tableActive ||
    row.tenantStatus !== "active"
  ) {
    return null;
  }

  return {
    tenantSlug: row.tenantSlug,
    qrToken: row.qrToken,
    tableCode: row.tableCode,
  };
}

export async function processTagIntegrationEvent(
  event: TagEventEnvelope,
): Promise<{ status: "processed" | "duplicate"; bindingId: string | null }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const [tenant] = await tx
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, event.payload.tenantSlug))
      .limit(1);

    if (!tenant) {
      throw new DomainError(
        "NOT_FOUND",
        "Estabelecimento não encontrado para o evento Konnexy Tag",
        404,
      );
    }

    await tx.execute(
      sql`SELECT set_config('app.current_tenant_id', ${tenant.id}, true)`,
    );

    const requestHash = hashIdempotencyPayload(event);
    const [existingIdemp] = await tx
      .select({
        requestHash: idempotencyKeys.requestHash,
        resourceId: idempotencyKeys.resourceId,
      })
      .from(idempotencyKeys)
      .where(
        and(
          eq(idempotencyKeys.tenantId, tenant.id),
          eq(idempotencyKeys.scope, "tag.event"),
          eq(idempotencyKeys.key, event.eventId),
        ),
      )
      .limit(1);

    if (existingIdemp) {
      assertMatchingPayloadHash(existingIdemp.requestHash, requestHash);
      return {
        status: "duplicate",
        bindingId: existingIdemp.resourceId,
      };
    }

    const [table] = await tx
      .select({ id: diningTables.id })
      .from(diningTables)
      .where(
        and(
          eq(diningTables.tenantId, tenant.id),
          eq(diningTables.code, event.payload.tableCode.toUpperCase()),
        ),
      )
      .limit(1);

    if (!table) {
      throw new DomainError(
        "NOT_FOUND",
        "Mesa não encontrada no estabelecimento informado",
        404,
      );
    }

    let bindingId: string | null = null;

    if (event.eventType === "tag.bound") {
      const [binding] = await tx
        .insert(tagBindings)
        .values({
          tenantId: tenant.id,
          tableId: table.id,
          externalTagId: event.payload.externalTagId,
          provider: "konnexy_tag",
          status: "active",
          boundAt: new Date(event.occurredAt),
          revokedAt: null,
        })
        .onConflictDoUpdate({
          target: [tagBindings.provider, tagBindings.externalTagId],
          set: {
            tableId: table.id,
            status: "active",
            boundAt: new Date(event.occurredAt),
            revokedAt: null,
          },
        })
        .returning({ id: tagBindings.id });

      bindingId = binding?.id ?? null;
    } else {
      const nextStatus =
        event.eventType === "tag.disabled" ? "disabled" : "revoked";
      const [updated] = await tx
        .update(tagBindings)
        .set({
          status: nextStatus,
          revokedAt: nextStatus === "revoked" ? new Date(event.occurredAt) : null,
        })
        .where(
          and(
            eq(tagBindings.tenantId, tenant.id),
            eq(tagBindings.provider, "konnexy_tag"),
            eq(tagBindings.externalTagId, event.payload.externalTagId),
          ),
        )
        .returning({ id: tagBindings.id });

      bindingId = updated?.id ?? null;
    }

    await tx.insert(idempotencyKeys).values({
      tenantId: tenant.id,
      scope: "tag.event",
      key: event.eventId,
      requestHash,
      resourceId: bindingId,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    await tx.insert(auditLogs).values({
      tenantId: tenant.id,
      actorUserId: null,
      actorRole: "integration:konnexy_tag",
      action: `integration.${event.eventType}`,
      entityType: "tag_binding",
      entityId: bindingId ?? event.payload.externalTagId,
      metadata: {
        eventId: event.eventId,
        tableCode: event.payload.tableCode,
      },
    });

    return {
      status: "processed",
      bindingId,
    };
  });
}
