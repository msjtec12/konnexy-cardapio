export const TENANCY_MODULE = "tenancy" as const;

export {
  calculateContrastRatio,
  assertThemeWcagAAContrast,
  tenantThemeInputSchema,
  WCAG_AA_NORMAL_TEXT_RATIO,
  type TenantThemeInput,
} from "./domain/theme";

export {
  isSubscriptionOperational,
  getPublicTenantBySlug,
  getTenantTheme,
  updateTenantTheme,
  type TenantThemeDTO,
  type PublicTenantDTO,
} from "./infrastructure/repository";
