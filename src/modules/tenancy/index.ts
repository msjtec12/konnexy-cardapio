export const TENANCY_MODULE = "tenancy" as const;

export {
  layoutModes,
  calculateContrastRatio,
  assertThemeWcagAAContrast,
  tenantThemeInputSchema,
  WCAG_AA_NORMAL_TEXT_RATIO,
  type LayoutMode,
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

export {
  inviteMemberSchema,
  updateMemberSchema,
  updateOnboardingSchema,
  listTeamMembers,
  inviteTeamMember,
  updateTeamMember,
  getTenantOnboarding,
  updateTenantOnboarding,
  type TeamMemberDTO,
  type OnboardingStateDTO,
} from "./infrastructure/team-repository";
