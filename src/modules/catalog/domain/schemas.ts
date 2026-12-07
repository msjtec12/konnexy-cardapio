import { z } from "zod";
import { centsSchema } from "@/shared/domain/money";

export const createCategorySchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(300).nullable().optional(),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const createProductSchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().min(2).max(120),
  description: z.string().max(500).nullable().optional(),
  imageUrl: z
    .string()
    .url()
    .refine((u) => u.startsWith("https://"), "Apenas URLs HTTPS são permitidas")
    .nullable()
    .optional(),
  priceCents: centsSchema,
  sortOrder: z.number().int().min(0).max(9999).default(0),
  addonGroupIds: z.array(z.string().uuid()).max(20).default([]),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;

export const createAddonGroupSchema = z
  .object({
    name: z.string().min(2).max(80),
    minSelections: z.number().int().min(0).max(20).default(0),
    maxSelections: z.number().int().min(1).max(20).default(1),
    isRequired: z.boolean().default(false),
    addons: z
      .array(
        z.object({
          name: z.string().min(1).max(80),
          priceCents: centsSchema,
        }),
      )
      .min(1, "Informe ao menos um adicional no grupo")
      .max(30),
  })
  .refine((data) => data.maxSelections >= data.minSelections, {
    message: "maxSelections deve ser maior ou igual a minSelections",
  })
  .refine((data) => !data.isRequired || data.minSelections >= 1, {
    message: "Grupo obrigatório deve exigir ao menos 1 seleção (minSelections >= 1)",
  });

export type CreateAddonGroupInput = z.infer<typeof createAddonGroupSchema>;

export interface PublicAddonDTO {
  readonly id: string;
  readonly name: string;
  readonly priceCents: number;
}

export interface PublicAddonGroupDTO {
  readonly id: string;
  readonly name: string;
  readonly minSelections: number;
  readonly maxSelections: number;
  readonly isRequired: boolean;
  readonly addons: PublicAddonDTO[];
}

export interface PublicProductDTO {
  readonly id: string;
  readonly categoryId: string;
  readonly name: string;
  readonly description: string | null;
  readonly imageUrl: string | null;
  readonly priceCents: number;
  readonly isAvailable: boolean;
  readonly addonGroups: PublicAddonGroupDTO[];
}

export interface PublicCategoryDTO {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly products: PublicProductDTO[];
}
