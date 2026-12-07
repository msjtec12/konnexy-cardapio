export {
  TAG_INTEGRATION_CONTRACT_VERSION,
  tagEventTypes,
  tagEventEnvelopeSchema,
  computeTagSignature,
  verifyTagWebhookRequest,
  type TagEventEnvelope,
} from "./domain/contract";

export {
  resolveExternalTag,
  processTagIntegrationEvent,
  type ResolvedExternalTagDTO,
} from "./infrastructure/repository";
