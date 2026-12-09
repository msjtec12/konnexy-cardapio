import "server-only";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";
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
import { centsSchema } from "@/shared/domain/money";
import { DomainError } from "@/shared/domain/result";
import {
  assertTenantRole,
  type TenantContext,
} from "@/shared/security/tenant-context";
import type { PublicAddonGroupDTO } from "../domain/schemas";

export const updateCategorySchema = z
  .object({
    name: z.string().min(2).max(80).optional(),
    description: z.string().max(300).nullable().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    isActive: z.boolean().optional(),
    isArchived: z.boolean().optional(),
  })
  .strict();

export const updateProductSchema = z
  .object({
    categoryId: z.string().uuid().optional(),
    name: z.string().min(2).max(120).optional(),
    description: z.string().max(500).nullable().optional(),
    imageUrl: z
      .string()
      .url()
      .refine((u) => u.startsWith("https://"), "Apenas URLs HTTPS são permitidas")
      .nullable()
      .optional(),
    priceCents: centsSchema.optional(),
    isAvailable: z.boolean().optional(),
    isArchived: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    addonGroupIds: z.array(z.string().uuid()).max(20).optional(),
  })
  .strict();

export interface AdminCategoryDTO {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly sortOrder: number;
  readonly isActive: boolean;
  readonly isArchived: boolean;
  readonly activeProductCount: number;
}

export interface AdminProductDTO {
  readonly id: string;
  readonly categoryId: string;
  readonly name: string;
  readonly description: string | null;
  readonly imageUrl: string | null;
  readonly priceCents: number;
  readonly isAvailable: boolean;
  readonly isArchived: boolean;
  readonly sortOrder: number;
  readonly addonGroupIds: string[];
}

export interface AdminCatalogDTO {
  readonly categories: AdminCategoryDTO[];
  readonly products: AdminProductDTO[];
  readonly addonGroups: PublicAddonGroupDTO[];
}

export async function listAdminCatalog(
  ctx: TenantContext,
): Promise<AdminCatalogDTO> {
  assertTenantRole(ctx, "manager");

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [catRows, prodRows, groupRows, addonRows, linkRows] =
      await Promise.all([
        tx
          .select()
          .from(categories)
          .where(eq(categories.tenantId, ctx.tenantId))
          .orderBy(asc(categories.sortOrder), asc(categories.name)),
        tx
          .select()
          .from(products)
          .where(eq(products.tenantId, ctx.tenantId))
          .orderBy(asc(products.sortOrder), asc(products.name)),
        tx
          .select()
          .from(addonGroups)
          .where(eq(addonGroups.tenantId, ctx.tenantId))
          .orderBy(asc(addonGroups.name)),
        tx
          .select()
          .from(addons)
          .where(eq(addons.tenantId, ctx.tenantId))
          .orderBy(asc(addons.sortOrder), asc(addons.name)),
        tx
          .select()
          .from(productAddonGroups)
          .where(eq(productAddonGroups.tenantId, ctx.tenantId)),
      ]);

    const groupIdsByProduct = new Map<string, string[]>();
    for (const link of linkRows) {
      const list = groupIdsByProduct.get(link.productId) ?? [];
      list.push(link.addonGroupId);
      groupIdsByProduct.set(link.productId, list);
    }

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

    return {
      categories: catRows.map((cat) => ({
        id: cat.id,
        name: cat.name,
        description: cat.description,
        sortOrder: cat.sortOrder,
        isActive: cat.isActive,
        isArchived: cat.isArchived,
        activeProductCount: prodRows.filter(
          (p) => p.categoryId === cat.id && !p.isArchived,
        ).length,
      })),
      products: prodRows.map((p) => ({
        id: p.id,
        categoryId: p.categoryId,
        name: p.name,
        description: p.description,
        imageUrl: p.imageUrl,
        priceCents: p.priceCents,
        isAvailable: p.isAvailable,
        isArchived: p.isArchived,
        sortOrder: p.sortOrder,
        addonGroupIds: groupIdsByProduct.get(p.id) ?? [],
      })),
      addonGroups: groupRows.map((g) => ({
        id: g.id,
        name: g.name,
        minSelections: g.minSelections,
        maxSelections: g.maxSelections,
        isRequired: g.isRequired,
        addons: addonsByGroup.get(g.id) ?? [],
      })),
    };
  });
}

export async function updateCategory(
  ctx: TenantContext,
  categoryId: string,
  rawInput: z.infer<typeof updateCategorySchema>,
): Promise<{ id: string }> {
  assertTenantRole(ctx, "manager");
  const input = updateCategorySchema.parse(rawInput);

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    if (input.isArchived === true) {
      const [depCount] = await tx
        .select({ total: count() })
        .from(products)
        .where(
          and(
            eq(products.tenantId, ctx.tenantId),
            eq(products.categoryId, categoryId),
            eq(products.isArchived, false),
          ),
        );
      if ((depCount?.total ?? 0) > 0) {
        throw new DomainError(
          "VALIDATION_ERROR",
          "Não é possível arquivar categoria com produtos ativos vinculados. Mova ou arquive os produtos antes.",
          409,
        );
      }
    }

    const [updated] = await tx
      .update(categories)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.isArchived !== undefined
          ? { isArchived: input.isArchived, isActive: input.isArchived ? false : undefined }
          : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(categories.tenantId, ctx.tenantId),
          eq(categories.id, categoryId),
        ),
      )
      .returning({ id: categories.id });

    if (!updated) {
      throw new DomainError("NOT_FOUND", "Categoria não encontrada", 404);
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "catalog.category.updated",
      entityType: "category",
      entityId: updated.id,
      metadata: { isArchived: input.isArchived, isActive: input.isActive },
    });

    return updated;
  });
}

export async function updateProduct(
  ctx: TenantContext,
  productId: string,
  rawInput: z.infer<typeof updateProductSchema>,
): Promise<{ id: string }> {
  assertTenantRole(ctx, "manager");
  const input = updateProductSchema.parse(rawInput);

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [updated] = await tx
      .update(products)
      .set({
        ...(input.categoryId !== undefined
          ? { categoryId: input.categoryId }
          : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
        ...(input.priceCents !== undefined
          ? { priceCents: input.priceCents }
          : {}),
        ...(input.isAvailable !== undefined
          ? { isAvailable: input.isAvailable }
          : {}),
        ...(input.isArchived !== undefined
          ? {
              isArchived: input.isArchived,
              ...(input.isArchived ? { isAvailable: false } : {}),
            }
          : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(products.tenantId, ctx.tenantId), eq(products.id, productId)),
      )
      .returning({ id: products.id });

    if (!updated) {
      throw new DomainError("NOT_FOUND", "Produto não encontrado", 404);
    }

    if (input.addonGroupIds !== undefined) {
      await tx
        .delete(productAddonGroups)
        .where(
          and(
            eq(productAddonGroups.tenantId, ctx.tenantId),
            eq(productAddonGroups.productId, productId),
          ),
        );

      if (input.addonGroupIds.length > 0) {
        await tx.insert(productAddonGroups).values(
          input.addonGroupIds.map((addonGroupId, idx) => ({
            tenantId: ctx.tenantId,
            productId,
            addonGroupId,
            sortOrder: idx,
          })),
        );
      }
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "catalog.product.updated",
      entityType: "product",
      entityId: updated.id,
      metadata: {
        priceCents: input.priceCents,
        isAvailable: input.isAvailable,
        isArchived: input.isArchived,
      },
    });

    return updated;
  });
}

export async function duplicateProduct(
  ctx: TenantContext,
  productId: string,
): Promise<{ id: string; name: string }> {
  assertTenantRole(ctx, "manager");

  return withTenantTransaction(ctx.tenantId, async (tx) => {
    const [sub] = await tx
      .select({ maxProducts: subscriptions.maxProducts })
      .from(subscriptions)
      .where(eq(subscriptions.tenantId, ctx.tenantId))
      .limit(1);

    const [activeCount] = await tx
      .select({ total: count() })
      .from(products)
      .where(
        and(
          eq(products.tenantId, ctx.tenantId),
          eq(products.isArchived, false),
        ),
      );

    if (sub && (activeCount?.total ?? 0) >= sub.maxProducts) {
      throw new DomainError(
        "FORBIDDEN",
        `Limite de produtos do plano atingido (${sub.maxProducts})`,
        403,
      );
    }

    const [source] = await tx
      .select()
      .from(products)
      .where(
        and(eq(products.tenantId, ctx.tenantId), eq(products.id, productId)),
      )
      .limit(1);

    if (!source) {
      throw new DomainError("NOT_FOUND", "Produto original não encontrado", 404);
    }

    const [copied] = await tx
      .insert(products)
      .values({
        tenantId: ctx.tenantId,
        categoryId: source.categoryId,
        name: `${source.name} (Cópia)`.slice(0, 120),
        description: source.description,
        imageUrl: source.imageUrl,
        priceCents: source.priceCents,
        isAvailable: false,
        isArchived: false,
        sortOrder: source.sortOrder + 1,
      })
      .returning({ id: products.id, name: products.name });

    if (!copied) {
      throw new DomainError("INTERNAL_ERROR", "Falha ao duplicar produto", 500);
    }

    const sourceLinks = await tx
      .select()
      .from(productAddonGroups)
      .where(
        and(
          eq(productAddonGroups.tenantId, ctx.tenantId),
          eq(productAddonGroups.productId, productId),
        ),
      );

    if (sourceLinks.length > 0) {
      await tx.insert(productAddonGroups).values(
        sourceLinks.map((link) => ({
          tenantId: ctx.tenantId,
          productId: copied.id,
          addonGroupId: link.addonGroupId,
          sortOrder: link.sortOrder,
        })),
      );
    }

    await tx.insert(auditLogs).values({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.role,
      action: "catalog.product.duplicated",
      entityType: "product",
      entityId: copied.id,
      metadata: { sourceProductId: productId },
    });

    return copied;
  });
}
