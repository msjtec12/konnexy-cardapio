export const CATALOG_MODULE = "catalog" as const;

export {
  createCategorySchema,
  createProductSchema,
  createAddonGroupSchema,
  type CreateCategoryInput,
  type CreateProductInput,
  type CreateAddonGroupInput,
  type PublicAddonDTO,
  type PublicAddonGroupDTO,
  type PublicProductDTO,
  type PublicCategoryDTO,
} from "./domain/schemas";

export {
  getPublicMenuForTenant,
  createCategory,
  createProduct,
  createAddonGroup,
} from "./infrastructure/repository";

export {
  updateCategorySchema,
  updateProductSchema,
  listAdminCatalog,
  updateCategory,
  updateProduct,
  duplicateProduct,
  type AdminCategoryDTO,
  type AdminProductDTO,
  type AdminCatalogDTO,
} from "./infrastructure/admin-repository";
