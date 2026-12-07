export const SERVICE_CALLS_MODULE = "service-calls" as const;

export {
  serviceCallTypes,
  serviceCallStatuses,
  createServiceCallSchema,
  updateServiceCallStatusSchema,
  assertValidServiceCallTransition,
  type ServiceCallType,
  type ServiceCallStatus,
  type CreateServiceCallInput,
} from "./domain/state-machine";

export {
  createPublicServiceCall,
  listActiveServiceCalls,
  updateServiceCallStatus,
  type ServiceCallDTO,
} from "./infrastructure/repository";
