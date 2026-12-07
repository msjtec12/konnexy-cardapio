import { createHash } from "node:crypto";
import { z } from "zod";
import { DomainError } from "@/shared/domain/result";

export const idempotencyScopes = [
  "order.create",
  "service_call.create",
  "tag.event",
] as const;

export type IdempotencyScope = (typeof idempotencyScopes)[number];

export const idempotencyKeySchema = z
  .string()
  .min(16, "Idempotency-Key deve ter no mínimo 16 caracteres")
  .max(128, "Idempotency-Key deve ter no máximo 128 caracteres")
  .regex(
    /^[a-zA-Z0-9:_-]+$/,
    "Idempotency-Key contém caracteres inválidos",
  );

export function parseIdempotencyKey(rawKey: string | null | undefined): string {
  const parsed = idempotencyKeySchema.safeParse(rawKey);
  if (!parsed.success) {
    throw new DomainError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Idempotency-Key inválida",
      400,
    );
  }
  return parsed.data;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(
    ([a], [b]) => a.localeCompare(b),
  );
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
    .join(",")}}`;
}

export function hashIdempotencyPayload(payload: unknown): string {
  return createHash("sha256").update(stableStringify(payload)).digest("hex");
}

export function assertMatchingPayloadHash(
  storedHash: string,
  incomingHash: string,
): void {
  if (storedHash !== incomingHash) {
    throw new DomainError(
      "IDEMPOTENCY_CONFLICT",
      "Chave de idempotência reutilizada com payload diferente",
      409,
    );
  }
}
