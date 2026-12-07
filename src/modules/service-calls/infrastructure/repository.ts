import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, withTenantTransaction } from "@/db/client";
import {
  auditLogs,
  diningTables,
  idempotencyKeys,
  serviceCalls,
  subscriptions,
  tableSessions,
  tenants,
} from "@/db/schema";
import { assertActiveTableSession } from "@/modules/tables";
import { isSubscriptionOperational } from "@/modules/tenancy";
import { DomainError } from "@/shared/domain/result";
import {
  assertMatchingPayloadHash,
  hashIdempotencyPayload,
  parseIdempotencyKey,
} from "@/shared/security/idempotency";
import {
  assertTenantRole,
  type TenantContext,
} from "@/shared/security/tenant-context";
import {
  assertValidServiceCallTransition,
  createServiceCallSchema,
  type CreateServiceCallInput,
  type ServiceCallStatus,
  type ServiceCallType,
} from "../domain/state-machine";

export interface ServiceCallDTO {
  readonly id: string;
  readonly tableId: string;
  readonly tableCode: string;
  readonly tableLabel: string;
  readonly callType: ServiceCallType;
  readonly note: string | null;
  readonly status: ServiceCallStatus;
  readonly createdAt: string;
  readonly resolvedAt: string | null;
}

export async function createPublicServiceCall(
  rawInput: CreateServiceCallInput,
  rawIdempotencyKey: string | null | undefined,
): Promise<{ id: string; status: ServiceCallStatus; duplicate: boolean }> {
  const input = createServiceCallSchema.parse(rawInput);
  const idempotencyKey = parseIdempotencyKey(rawIdempotencyKey);
  const requestHash = hashIdempotencyPayload(input);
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
        "Estabelecimento temporariamente indisponível para atendimento",
        403,
      );
    }

    await tx.execute(
      sql`SELECT set_config('app.current_tenant_id', ${tenantRow.id}, true)`,
    );

    // Reserva atômica da chave de idempotência para evitar corrida entre requisições simultâneas
    const [reservedKey] = await tx
      .insert(idempotencyKeys)
      .values({
        tenantId: tenantRow.id,
        scope: "service_call.create",
        key: idempotencyKey,
        requestHash,
        resourceId: null,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      })
      .onConflictDoNothing({
        target: [
          idempotencyKeys.tenantId,
          idempotencyKeys.scope,
          idempotencyKeys.key,
        ],
      })
      .returning({ id: idempotencyKeys.id });

    if (!reservedKey) {
      const [existingIdemp] = await tx
        .select({
          requestHash: idempotencyKeys.requestHash,
          resourceId: idempotencyKeys.resourceId,
        })
        .from(idempotencyKeys)
        .where(
          and(
            eq(idempotencyKeys.tenantId, tenantRow.id),
            eq(idempotencyKeys.scope, "service_call.create"),
            eq(idempotencyKeys.key, idempotencyKey),
          ),
        )
        .limit(1);

      if (existingIdemp) {
        assertMatchingPayloadHash(existingIdemp.requestHash, requestHash);
        if (existingIdemp.resourceId) {
          const [existingCall] = await tx
            .select({ id: serviceCalls.id, status: serviceCalls.status })
            .from(serviceCalls)
            .where(eq(serviceCalls.id, existingIdemp.resourceId))
            .limit(1);

          if (existingCall) {
            return {
              id: existingCall.id,
              status: existingCall.status,
              duplicate: true,
            };
          }
        }
      }
      throw new DomainError(
        "IDEMPOTENCY_CONFLICT",
        "Solicitação já está em processamento",
        409,
      );
    }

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
      throw new DomainError(
        "NOT_FOUND",
        "Mesa inválida ou inativa para este estabelecimento",
        404,
      );
    }

    // Lock FOR SHARE serializa envio de chamado com eventual encerramento concorrente da mesa
    const [session] = await tx
      .select({
        id: tableSessions.id,
        tenantId: tableSessions.tenantId,
        tableId: tableSessions.tableId,
        status: tableSessions.status,
        expiresAt: tableSessions.expiresAt,
      })
      .from(tableSessions)
      .where(
        and(
          eq(tableSessions.tenantId, tenantRow.id),
          eq(tableSessions.sessionToken, input.sessionToken),
        ),
      )
      .for("share")
      .limit(1);

    assertActiveTableSession({
      session: session ?? null,
      expectedTenantId: tenantRow.id,
      expectedTableId: table.id,
    });

    const [created] = await tx
      .insert(serviceCalls)
      .values({
        tenantId: tenantRow.id,
        tableId: table.id,
        tableSessionId: session!.id,
        callType: input.callType,
        note: input.note ?? null,
        status: "open",
        idempotencyKey,
      })
      .returning({ id: serviceCalls.id, status: serviceCalls.status });

    if (!created) {
      throw new DomainError(
        "INTERNAL_ERROR",
        "Falha ao registrar solicitação de atendimento",
        500,
      );
    }

    await tx
      .update(idempotencyKeys)
      .set({ resourceId: created.id })
      .where(eq(idempotencyKeys.id, reservedKey.id));

    return {
      id: created.id,
      status: created.status,
      duplicate: false,
    };
  });
}

export async function listActiveServiceCalls(
  ctx: TenantContext,
): Promise<ServiceCallDTO[]> {
  assertTenantRole(ctx, "staff");

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const rows = await tx
      .select({
        id: serviceCalls.id,
        tableId: serviceCalls.tableId,
        tableCode: diningTables.code,
        tableLabel: diningTables.label,
        callType: serviceCalls.callType,
        note: serviceCalls.note,
        status: serviceCalls.status,
        createdAt: serviceCalls.createdAt,
        resolvedAt: serviceCalls.resolvedAt,
      })
      .from(serviceCalls)
      .innerJoin(diningTables, eq(diningTables.id, serviceCalls.tableId))
      .where(
        and(
          eq(serviceCalls.tenantId, ctx.tenantId),
          inArray(serviceCalls.status, ["open", "acknowledged"]),
        ),
      )
      .orderBy(desc(serviceCalls.createdAt))
      .limit(100);

    return rows.map((row) => ({
      id: row.id,
      tableId: row.tableId,
      tableCode: row.tableCode,
      tableLabel: row.tableLabel,
      callType: row.callType,
      note: row.note,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    }));
  });
}

export async function updateServiceCallStatus(
  ctx: TenantContext,
  callId: string,
  nextStatus: "acknowledged" | "resolved" | "cancelled",
): Promise<{ id: string; status: ServiceCallStatus }> {
  assertTenantRole(ctx, "staff");

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [existing] = await tx
      .select({ id: serviceCalls.id, status: serviceCalls.status })
      .from(serviceCalls)
      .where(
        and(
          eq(serviceCalls.tenantId, ctx.tenantId),
          eq(serviceCalls.id, callId),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new DomainError("NOT_FOUND", "Chamado não encontrado", 404);
    }

    assertValidServiceCallTransition(existing.status, nextStatus);

    const [updated] = await tx
      .update(serviceCalls)
      .set({
        status: nextStatus,
        handledByUserId: ctx.userId,
        resolvedAt:
          nextStatus === "resolved" || nextStatus === "cancelled"
            ? new Date()
            : null,
      })
      .where(
        and(
          eq(serviceCalls.tenantId, ctx.tenantId),
          eq(serviceCalls.id, callId),
        ),
      )
      .returning({ id: serviceCalls.id, status: serviceCalls.status });

    if (!updated) {
      throw new DomainError("INTERNAL_ERROR", "Falha ao atualizar chamado", 500);
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: `service_call.${nextStatus}`,
      entityType: "service_call",
      entityId: updated.id,
    });

    return updated;
  });
}
