import { describe, expect, it } from "vitest";
import { DomainError } from "@/shared/domain/result";
import {
  assertMatchingPayloadHash,
  hashIdempotencyPayload,
  parseIdempotencyKey,
} from "@/shared/security/idempotency";

describe("Proteção contra duplicação (Idempotency)", () => {
  it("valida chaves seguras e rejeita chaves curtas ou malformadas", () => {
    expect(parseIdempotencyKey("order-2026-12-07-abc12345")).toBe(
      "order-2026-12-07-abc12345",
    );
    expect(() => parseIdempotencyKey("curta")).toThrow(DomainError);
    expect(() => parseIdempotencyKey("invalid key with spaces!!")).toThrow(
      DomainError,
    );
    expect(() => parseIdempotencyKey(undefined)).toThrow(DomainError);
  });

  it("gera hash determinístico independente da ordem das propriedades", () => {
    const hashA = hashIdempotencyPayload({
      tableId: "t1",
      items: [{ productId: "p1", qty: 2 }],
    });
    const hashB = hashIdempotencyPayload({
      items: [{ qty: 2, productId: "p1" }],
      tableId: "t1",
    });

    expect(hashA).toBe(hashB);
    expect(() => assertMatchingPayloadHash(hashA, hashB)).not.toThrow();
  });

  it("lança conflito 409 quando a mesma chave é reutilizada com payload diferente", () => {
    const hashA = hashIdempotencyPayload({ tableId: "t1", totalCents: 1500 });
    const hashB = hashIdempotencyPayload({ tableId: "t1", totalCents: 2500 });

    expect(() => assertMatchingPayloadHash(hashA, hashB)).toThrow(DomainError);
  });
});
