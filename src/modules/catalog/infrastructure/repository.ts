import "server-only";
import { and, asc, count, eq } from "drizzle-orm";
import { withTenantTransaction } from "@/db/client";
import {
  addonGroups,
  addons,
  auditLogs,
  categories,
  productAddonGroups,
  products,
  subscriptions,
} from "@/db/schema";
import { DomainError } from "@/shared/domain/result";
import {
  assertTenantRole,
  type TenantContext,
} from "@/shared/security/tenant-context";
import {
  createAddonGroupSchema,
  createCategorySchema,
  createProductSchema,
  type CreateAddonGroupInput,
  type CreateCategoryInput,
  type CreateProductInput,
  type PublicAddonGroupDTO,
  type PublicCategoryDTO,
} from "../domain/schemas";

export async function getPublicMenuForTenant(
  tenantId: string,
): Promise<PublicCategoryDTO[]> {
  return withTenantTransaction(tenantId, async (tx) => {
    const [catRows, prodRows, groupRows, addonRows, linkRows] =
      await Promise.all([
        tx
          .select()
          .from(categories)
          .where(
            and(
              eq(categories.tenantId, tenantId),
              eq(categories.isActive, true),
              eq(categories.isArchived, false),
            ),
          )
          .orderBy(asc(categories.sortOrder), asc(categories.name)),
        tx
          .select()
          .from(products)
          .where(
            and(
              eq(products.tenantId, tenantId),
              eq(products.isAvailable, true),
              eq(products.isArchived, false),
            ),
          )
          .orderBy(asc(products.sortOrder), asc(products.name)),
        tx
          .select()
          .from(addonGroups)
          .where(eq(addonGroups.tenantId, tenantId)),
        tx
          .select()
          .from(addons)
          .where(
            and(eq(addons.tenantId, tenantId), eq(addons.isAvailable, true)),
          )
          .orderBy(asc(addons.sortOrder), asc(addons.name)),
        tx
          .select()
          .from(productAddonGroups)
          .where(eq(productAddonGroups.tenantId, tenantId))
          .orderBy(asc(productAddonGroups.sortOrder)),
      ]);

    const addonsByGroup = new Map<
      string,
      Array<{ id: string; name: string; priceCents: number }>
    >();
    for (const addon of addonRows) {
      const list = addonsByGroup.get(addon.addonGroupId) ?? [];
      list.push({
        id: addon.id,
        name: addon.name,
        priceCents: addon.priceCents,
      });
      addonsByGroup.set(addon.addonGroupId, list);
    }

    const groupDtoById = new Map<string, PublicAddonGroupDTO>();
    for (const group of groupRows) {
      groupDtoById.set(group.id, {
        id: group.id,
        name: group.name,
        minSelections: group.minSelections,
        maxSelections: group.maxSelections,
        isRequired: group.isRequired,
        addons: addonsByGroup.get(group.id) ?? [],
      });
    }

    const groupsByProduct = new Map<string, PublicAddonGroupDTO[]>();
    for (const link of linkRows) {
      const groupDto = groupDtoById.get(link.addonGroupId);
      if (!groupDto) continue;
      const list = groupsByProduct.get(link.productId) ?? [];
      list.push(groupDto);
      groupsByProduct.set(link.productId, list);
    }

    return catRows.map((cat) => ({
      id: cat.id,
      name: cat.name,
      description: cat.description,
      products: prodRows
        .filter((prod) => prod.categoryId === cat.id)
        .map((prod) => ({
          id: prod.id,
          categoryId: prod.categoryId,
          name: prod.name,
          description: prod.description,
          imageUrl: prod.imageUrl,
          priceCents: prod.priceCents,
          isAvailable: prod.isAvailable,
          addonGroups: groupsByProduct.get(prod.id) ?? [],
        })),
    }));
  });
}

export async function createCategory(
  ctx: TenantContext,
  rawInput: CreateCategoryInput,
): Promise<{ id: string; name: string }> {
  assertTenantRole(ctx, "manager");
  const input = createCategorySchema.parse(rawInput);

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [created] = await tx
      .insert(categories)
      .values({
        tenantId: ctx.tenantId,
        name: input.name,
        description: input.description ?? null,
        sortOrder: input.sortOrder,
      })
      .returning({ id: categories.id, name: categories.name });

    if (!created) {
      throw new DomainError("INTERNAL_ERROR", "Erro ao criar categoria", 500);
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "catalog.category.created",
      entityType: "category",
      entityId: created.id,
    });

    return created;
  });
}

export async function createProduct(
  ctx: TenantContext,
  rawInput: CreateProductInput,
): Promise<{ id: string; name: string; priceCents: number }> {
  assertTenantRole(ctx, "manager");
  const input = createProductSchema.parse(rawInput);

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [sub] = await tx
      .select({ maxProducts: subscriptions.maxProducts })
      .from(subscriptions)
      .where(eq(subscriptions.tenantId, ctx.tenantId))
      .limit(1);

    const [productCountRow] = await tx
      .select({ total: count() })
      .from(products)
      .where(eq(products.tenantId, ctx.tenantId));

    const currentCount = productCountRow?.total ?? 0;
    if (sub && currentCount >= sub.maxProducts) {
      throw new DomainError(
        "FORBIDDEN",
        `Limite de produtos do plano atingido (${sub.maxProducts})`,
        403,
      );
    }

    const [created] = await tx
      .insert(products)
      .values({
        tenantId: ctx.tenantId,
        categoryId: input.categoryId,
        name: input.name,
        description: input.description ?? null,
        imageUrl: input.imageUrl ?? null,
        priceCents: input.priceCents,
        sortOrder: input.sortOrder,
      })
      .returning({
        id: products.id,
        name: products.name,
        priceCents: products.priceCents,
      });

    if (!created) {
      throw new DomainError("INTERNAL_ERROR", "Erro ao criar produto", 500);
    }

    if (input.addonGroupIds.length > 0) {
      await tx.insert(productAddonGroups).values(
        input.addonGroupIds.map((addonGroupId, idx) => ({
          tenantId: ctx.tenantId,
          productId: created.id,
          addonGroupId,
          sortOrder: idx,
        })),
      );
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "catalog.product.created",
      entityType: "product",
      entityId: created.id,
      metadata: { priceCents: created.priceCents },
    });

    return created;
  });
}

export async function createAddonGroup(
  ctx: TenantContext,
  rawInput: CreateAddonGroupInput,
): Promise<{ id: string; name: string }> {
  assertTenantRole(ctx, "manager");
  const input = createAddonGroupSchema.parse(rawInput);

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [group] = await tx
      .insert(addonGroups)
      .values({
        tenantId: ctx.tenantId,
        name: input.name,
        minSelections: input.minSelections,
        maxSelections: input.maxSelections,
        isRequired: input.isRequired,
      })
      .returning({ id: addonGroups.id, name: addonGroups.name });

    if (!group) {
      throw new DomainError(
        "INTERNAL_ERROR",
        "Erro ao criar grupo de adicionais",
        500,
      );
    }

    await tx.insert(addons).values(
      input.addons.map((addon, idx) => ({
        tenantId: ctx.tenantId,
        addonGroupId: group.id,
        name: addon.name,
        priceCents: addon.priceCents,
        sortOrder: idx,
      })),
    );

    return group;
  });
}
