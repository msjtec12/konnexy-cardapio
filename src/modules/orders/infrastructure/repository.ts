import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, withTenantTransaction } from "@/db/client";
import {
  addonGroups,
  addons,
  auditLogs,
  diningTables,
  idempotencyKeys,
  orderItemAddons,
  orderItems,
  orders,
  productAddonGroups,
  products,
  subscriptions,
  tableSessions,
  tenants,
} from "@/db/schema";
import { assertActiveTableSession } from "@/modules/tables";
import { isSubscriptionOperational } from "@/modules/tenancy";
import { toCents } from "@/shared/domain/money";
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
  assertValidOrderTransition,
  calculateOrderItemTotalCents,
  calculateServerOrderTotals,
  createPublicOrderSchema,
  type CreatePublicOrderInput,
  type OrderStatus,
  type PricedOrderItemSnapshot,
} from "../domain/order-rules";

export interface OperationalOrderDTO {
  readonly id: string;
  readonly tableId: string;
  readonly tableCode: string;
  readonly tableLabel: string;
  readonly status: OrderStatus;
  readonly subtotalCents: number;
  readonly totalCents: number;
  readonly customerNote: string | null;
  readonly createdAt: string;
  readonly confirmedAt: string | null;
  readonly items: Array<{
    readonly id: string;
    readonly productName: string;
    readonly quantity: number;
    readonly totalCents: number;
    readonly notes: string | null;
    readonly addons: Array<{ readonly name: string; readonly unitPriceCents: number }>;
  }>;
}

export async function createPublicInternalOrder(
  rawInput: CreatePublicOrderInput,
  rawIdempotencyKey: string | null | undefined,
): Promise<{
  id: string;
  status: OrderStatus;
  totalCents: number;
  duplicate: boolean;
}> {
  const input = createPublicOrderSchema.parse(rawInput);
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
        "Estabelecimento indisponível para pedidos no momento",
        403,
      );
    }

    await tx.execute(
      sql`SELECT set_config('app.current_tenant_id', ${tenantRow.id}, true)`,
    );

    // Reserva atômica da chave de idempotência para evitar corrida entre envios simultâneos
    const [reservedKey] = await tx
      .insert(idempotencyKeys)
      .values({
        tenantId: tenantRow.id,
        scope: "order.create",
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
            eq(idempotencyKeys.scope, "order.create"),
            eq(idempotencyKeys.key, idempotencyKey),
          ),
        )
        .limit(1);

      if (existingIdemp) {
        assertMatchingPayloadHash(existingIdemp.requestHash, requestHash);
        if (existingIdemp.resourceId) {
          const [existingOrder] = await tx
            .select({
              id: orders.id,
              status: orders.status,
              totalCents: orders.totalCents,
            })
            .from(orders)
            .where(eq(orders.id, existingIdemp.resourceId))
            .limit(1);

          if (existingOrder) {
            return {
              id: existingOrder.id,
              status: existingOrder.status,
              totalCents: existingOrder.totalCents,
              duplicate: true,
            };
          }
        }
      }
      throw new DomainError(
        "IDEMPOTENCY_CONFLICT",
        "Pedido já está em processamento",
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
      throw new DomainError("NOT_FOUND", "Mesa inválida ou inativa", 404);
    }

    // Lock FOR SHARE serializa envio de pedido com eventual encerramento concorrente da mesa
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

    const productIds = Array.from(
      new Set(input.items.map((item) => item.productId)),
    );
    const dbProducts = await tx
      .select()
      .from(products)
      .where(
        and(
          eq(products.tenantId, tenantRow.id),
          inArray(products.id, productIds),
          eq(products.isAvailable, true),
        ),
      );
    const productById = new Map(dbProducts.map((p) => [p.id, p]));

    const allAddonIds = Array.from(
      new Set(input.items.flatMap((item) => item.addonIds)),
    );
    const dbAddons =
      allAddonIds.length > 0
        ? await tx
            .select()
            .from(addons)
            .where(
              and(
                eq(addons.tenantId, tenantRow.id),
                inArray(addons.id, allAddonIds),
                eq(addons.isAvailable, true),
              ),
            )
        : [];
    const addonById = new Map(dbAddons.map((a) => [a.id, a]));

    const productGroupLinks = await tx
      .select({
        productId: productAddonGroups.productId,
        groupId: addonGroups.id,
        groupName: addonGroups.name,
        minSelections: addonGroups.minSelections,
        maxSelections: addonGroups.maxSelections,
        isRequired: addonGroups.isRequired,
      })
      .from(productAddonGroups)
      .innerJoin(addonGroups, eq(addonGroups.id, productAddonGroups.addonGroupId))
      .where(
        and(
          eq(productAddonGroups.tenantId, tenantRow.id),
          inArray(productAddonGroups.productId, productIds),
        ),
      );

    const pricedItems: PricedOrderItemSnapshot[] = [];

    for (const reqItem of input.items) {
      const product = productById.get(reqItem.productId);
      if (!product) {
        throw new DomainError(
          "VALIDATION_ERROR",
          "Um ou mais produtos estão indisponíveis ou não existem",
          400,
        );
      }

      const linkedGroups = productGroupLinks.filter(
        (g) => g.productId === product.id,
      );
      const allowedGroupIds = new Set(linkedGroups.map((g) => g.groupId));
      const countPerGroup = new Map<string, number>();

      const resolvedAddons = reqItem.addonIds.map((addonId) => {
        const addon = addonById.get(addonId);
        if (!addon || !allowedGroupIds.has(addon.addonGroupId)) {
          throw new DomainError(
            "VALIDATION_ERROR",
            "Adicional inválido ou não permitido para este produto",
            400,
          );
        }
        countPerGroup.set(
          addon.addonGroupId,
          (countPerGroup.get(addon.addonGroupId) ?? 0) + 1,
        );
        return {
          addonId: addon.id,
          addonName: addon.name,
          unitPriceCents: toCents(addon.priceCents),
        };
      });

      for (const group of linkedGroups) {
        const selected = countPerGroup.get(group.groupId) ?? 0;
        if (group.isRequired && selected < Math.max(1, group.minSelections)) {
          throw new DomainError(
            "VALIDATION_ERROR",
            `Grupo obrigatório '${group.groupName}' exige seleção`,
            400,
          );
        }
        if (selected < group.minSelections || selected > group.maxSelections) {
          throw new DomainError(
            "VALIDATION_ERROR",
            `Quantidade inválida de adicionais em '${group.groupName}'`,
            400,
          );
        }
      }

      const itemTotalCents = calculateOrderItemTotalCents({
        unitPriceCents: product.priceCents,
        addonUnitPricesCents: resolvedAddons.map((a) => a.unitPriceCents),
        quantity: reqItem.quantity,
      });

      pricedItems.push({
        productId: product.id,
        productName: product.name,
        unitPriceCents: toCents(product.priceCents),
        quantity: reqItem.quantity,
        totalCents: itemTotalCents,
        notes: reqItem.notes ?? null,
        addons: resolvedAddons,
      });
    }

    const totals = calculateServerOrderTotals(pricedItems);

    const [createdOrder] = await tx
      .insert(orders)
      .values({
        tenantId: tenantRow.id,
        tableId: table.id,
        tableSessionId: session!.id,
        status: "pending_confirmation",
        subtotalCents: totals.subtotalCents,
        totalCents: totals.totalCents,
        customerNote: input.customerNote ?? null,
        idempotencyKey,
      })
      .returning({
        id: orders.id,
        status: orders.status,
        totalCents: orders.totalCents,
      });

    if (!createdOrder) {
      throw new DomainError("INTERNAL_ERROR", "Falha ao criar pedido", 500);
    }

    for (const item of pricedItems) {
      const [insertedItem] = await tx
        .insert(orderItems)
        .values({
          tenantId: tenantRow.id,
          orderId: createdOrder.id,
          productId: item.productId,
          productNameSnapshot: item.productName,
          unitPriceCents: item.unitPriceCents,
          quantity: item.quantity,
          totalCents: item.totalCents,
          notes: item.notes,
        })
        .returning({ id: orderItems.id });

      if (insertedItem && item.addons.length > 0) {
        await tx.insert(orderItemAddons).values(
          item.addons.map((addon) => ({
            tenantId: tenantRow.id,
            orderItemId: insertedItem.id,
            addonNameSnapshot: addon.addonName,
            unitPriceCents: addon.unitPriceCents,
            quantity: 1,
          })),
        );
      }
    }

    await tx
      .update(idempotencyKeys)
      .set({ resourceId: createdOrder.id })
      .where(eq(idempotencyKeys.id, reservedKey.id));

    await tx.insert(auditLogs).values({
      tenantId: tenantRow.id,
      actorUserId: null,
      actorRole: "table_guest",
      action: "order.created",
      entityType: "order",
      entityId: createdOrder.id,
      metadata: {
        tableId: table.id,
        totalCents: createdOrder.totalCents,
      },
    });

    return {
      id: createdOrder.id,
      status: createdOrder.status,
      totalCents: createdOrder.totalCents,
      duplicate: false,
    };
  });
}

export async function listOperationalOrders(
  ctx: TenantContext,
): Promise<OperationalOrderDTO[]> {
  assertTenantRole(ctx, "staff");

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const orderRows = await tx
      .select({
        id: orders.id,
        tableId: orders.tableId,
        tableCode: diningTables.code,
        tableLabel: diningTables.label,
        status: orders.status,
        subtotalCents: orders.subtotalCents,
        totalCents: orders.totalCents,
        customerNote: orders.customerNote,
        createdAt: orders.createdAt,
        confirmedAt: orders.confirmedAt,
      })
      .from(orders)
      .innerJoin(diningTables, eq(diningTables.id, orders.tableId))
      .where(
        and(
          eq(orders.tenantId, ctx.tenantId),
          inArray(orders.status, [
            "pending_confirmation",
            "confirmed",
            "preparing",
            "ready",
          ]),
        ),
      )
      .orderBy(desc(orders.createdAt))
      .limit(100);

    if (orderRows.length === 0) return [];

    const orderIds = orderRows.map((o) => o.id);
    const itemRows = await tx
      .select()
      .from(orderItems)
      .where(
        and(
          eq(orderItems.tenantId, ctx.tenantId),
          inArray(orderItems.orderId, orderIds),
        ),
      );

    const itemIds = itemRows.map((i) => i.id);
    const addonRows =
      itemIds.length > 0
        ? await tx
            .select()
            .from(orderItemAddons)
            .where(
              and(
                eq(orderItemAddons.tenantId, ctx.tenantId),
                inArray(orderItemAddons.orderItemId, itemIds),
              ),
            )
        : [];

    const addonsByItem = new Map<
      string,
      Array<{ name: string; unitPriceCents: number }>
    >();
    for (const addon of addonRows) {
      const list = addonsByItem.get(addon.orderItemId) ?? [];
      list.push({
        name: addon.addonNameSnapshot,
        unitPriceCents: addon.unitPriceCents,
      });
      addonsByItem.set(addon.orderItemId, list);
    }

    return orderRows.map((order) => ({
      id: order.id,
      tableId: order.tableId,
      tableCode: order.tableCode,
      tableLabel: order.tableLabel,
      status: order.status,
      subtotalCents: order.subtotalCents,
      totalCents: order.totalCents,
      customerNote: order.customerNote,
      createdAt: order.createdAt.toISOString(),
      confirmedAt: order.confirmedAt ? order.confirmedAt.toISOString() : null,
      items: itemRows
        .filter((i) => i.orderId === order.id)
        .map((item) => ({
          id: item.id,
          productName: item.productNameSnapshot,
          quantity: item.quantity,
          totalCents: item.totalCents,
          notes: item.notes,
          addons: addonsByItem.get(item.id) ?? [],
        })),
    }));
  });
}

export async function listRecentOrderHistory(
  ctx: TenantContext,
): Promise<
  Array<{
    readonly id: string;
    readonly tableCode: string;
    readonly tableLabel: string;
    readonly status: OrderStatus;
    readonly totalCents: number;
    readonly updatedAt: string;
  }>
> {
  assertTenantRole(ctx, "staff");
  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const rows = await tx
      .select({
        id: orders.id,
        tableCode: diningTables.code,
        tableLabel: diningTables.label,
        status: orders.status,
        totalCents: orders.totalCents,
        updatedAt: orders.updatedAt,
      })
      .from(orders)
      .innerJoin(diningTables, eq(diningTables.id, orders.tableId))
      .where(
        and(
          eq(orders.tenantId, ctx.tenantId),
          inArray(orders.status, ["delivered", "cancelled"]),
        ),
      )
      .orderBy(desc(orders.updatedAt))
      .limit(25);

    return rows.map((r) => ({
      ...r,
      updatedAt: r.updatedAt.toISOString(),
    }));
  });
}

export async function transitionOrderStatus(
  ctx: TenantContext,
  orderId: string,
  nextStatus: "confirmed" | "preparing" | "ready" | "delivered" | "cancelled",
  cancellationReason?: string,
): Promise<{ id: string; status: OrderStatus }> {
  assertTenantRole(ctx, "staff");

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [existing] = await tx
      .select({ id: orders.id, status: orders.status })
      .from(orders)
      .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, orderId)))
      .limit(1);

    if (!existing) {
      throw new DomainError("NOT_FOUND", "Pedido não encontrado", 404);
    }

    assertValidOrderTransition(existing.status, nextStatus, cancellationReason);

    const [updated] = await tx
      .update(orders)
      .set({
        status: nextStatus,
        ...(nextStatus === "confirmed"
          ? { confirmedByUserId: ctx.userId, confirmedAt: new Date() }
          : {}),
        ...(nextStatus === "cancelled"
          ? {
              cancelledByUserId: ctx.userId,
              cancellationReason: cancellationReason ?? null,
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(orders.tenantId, ctx.tenantId), eq(orders.id, orderId)))
      .returning({ id: orders.id, status: orders.status });

    if (!updated) {
      throw new DomainError("INTERNAL_ERROR", "Falha ao atualizar pedido", 500);
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: `order.${nextStatus}`,
      entityType: "order",
      entityId: updated.id,
      ...(cancellationReason ? { metadata: { cancellationReason } } : {}),
    });

    return updated;
  });
}
