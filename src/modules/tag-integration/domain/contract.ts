import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { DomainError } from "@/shared/domain/result";

export const TAG_INTEGRATION_CONTRACT_VERSION = "1.0" as const;

export const tagEventTypes = [
  "tag.bound",
  "tag.unbound",
  "tag.disabled",
] as const;

export const tagEventEnvelopeSchema = z.object({
  contractVersion: z.literal(TAG_INTEGRATION_CONTRACT_VERSION),
  eventId: z.string().min(8).max(128),
  eventType: z.enum(tagEventTypes),
  occurredAt: z.string().datetime(),
  payload: z.object({
    externalTagId: z.string().min(4).max(128),
    tenantSlug: z
      .string()
      .min(2)
      .max(64)
      .regex(/^[a-z0-9-]+$/, "Slug de estabelecimento inválido"),
    tableCode: z.string().min(1).max(32),
  }),
});

export type TagEventEnvelope = z.infer<typeof tagEventEnvelopeSchema>;

export function computeTagSignature(
  secret: string,
  timestampSeconds: number,
  rawBody: string,
): string {
  const digest = createHmac("sha256", secret)
    .update(`${timestampSeconds}.${rawBody}`)
    .digest("hex");
  return `sha256=${digest}`;
}

export function verifyTagWebhookRequest(params: {
  rawBody: string;
  signatureHeader: string | null | undefined;
  timestampHeader: string | null | undefined;
  secret: string;
  allowedClockSkewSeconds?: number;
  nowSeconds?: number;
}): TagEventEnvelope {
  const {
    rawBody,
    signatureHeader,
    timestampHeader,
    secret,
    allowedClockSkewSeconds = 300,
    nowSeconds = Math.floor(Date.now() / 1000),
  } = params;

  if (!signatureHeader || !timestampHeader) {
    throw new DomainError(
      "INVALID_CONTRACT_SIGNATURE",
      "Cabeçalhos de assinatura do Konnexy Tag ausentes",
      401,
    );
  }

  const parsedTimestamp = Number(timestampHeader);
  if (!Number.isInteger(parsedTimestamp) || parsedTimestamp <= 0) {
    throw new DomainError(
      "INVALID_CONTRACT_SIGNATURE",
      "Timestamp de assinatura inválido",
      401,
    );
  }

  if (Math.abs(nowSeconds - parsedTimestamp) > allowedClockSkewSeconds) {
    throw new DomainError(
      "CONTRACT_REPLAY_DETECTED",
      "Evento expirado ou fora da janela de relógio permitida",
      401,
    );
  }

  const expectedSignature = computeTagSignature(
    secret,
    parsedTimestamp,
    rawBody,
  );
  const actualBuf = Buffer.from(signatureHeader, "utf8");
  const expectedBuf = Buffer.from(expectedSignature, "utf8");

  if (
    actualBuf.length !== expectedBuf.length ||
    !timingSafeEqual(actualBuf, expectedBuf)
  ) {
    throw new DomainError(
      "INVALID_CONTRACT_SIGNATURE",
      "Assinatura HMAC do Konnexy Tag inválida",
      401,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Payload JSON inválido no contrato Konnexy Tag",
      400,
    );
  }

  const result = tagEventEnvelopeSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "Payload não compatível com o contrato v1.0 do Konnexy Tag",
      400,
    );
  }

  return result.data;
}
