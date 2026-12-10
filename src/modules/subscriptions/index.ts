export const SUBSCRIPTIONS_MODULE = "subscriptions" as const;

export {
  subscriptionStatuses,
  createTenantWithSubscriptionSchema,
  updateSubscriptionSchema,
  type SubscriptionStatus,
  type CreateTenantWithSubscriptionInput,
  type UpdateSubscriptionInput,
} from "./domain/schemas";

export {
  addTenantMember,
  listTenantsWithSubscriptions,
  provisionTenantWithSubscription,
  updateTenantSubscription,
  type MasterTenantSubscriptionDTO,
} from "./infrastructure/repository";
