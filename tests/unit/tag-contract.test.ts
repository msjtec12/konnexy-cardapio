import { describe, expect, it } from "vitest";
import {
  computeTagSignature,
  TAG_INTEGRATION_CONTRACT_VERSION,
  verifyTagWebhookRequest,
} from "@/modules/tag-integration";
import { DomainError } from "@/shared/domain/result";

const SECRET = "test-konnexy-tag-webhook-secret-32-chars-min";
const NOW = 1_765_000_000;

const VALID_BODY = JSON.stringify({
  contractVersion: TAG_INTEGRATION_CONTRACT_VERSION,
  eventId: "evt_01JXYZ123456",
  eventType: "tag.bound",
  occurredAt: "2026-12-07T15:00:00.000Z",
  payload: {
    externalTagId: "ktag_mesa_04",
    tenantSlug: "cafeteria-central",
    tableCode: "M04",
  },
});

describe("Contrato desacoplado Konnexy Tag v1.0", () => {
  it("aceita evento com assinatura HMAC-SHA256 válida dentro da janela de tempo", () => {
    const signature = computeTagSignature(SECRET, NOW - 30, VALID_BODY);

    const event = verifyTagWebhookRequest({
      rawBody: VALID_BODY,
      signatureHeader: signature,
      timestampHeader: String(NOW - 30),
      secret: SECRET,
      nowSeconds: NOW,
    });

    expect(event.eventType).toBe("tag.bound");
    expect(event.payload.tenantSlug).toBe("cafeteria-central");
    expect(event.payload.tableCode).toBe("M04");
  });

  it("rejeita assinatura inválida", () => {
    expect(() =>
      verifyTagWebhookRequest({
        rawBody: VALID_BODY,
        signatureHeader: "sha256=deadbeef",
        timestampHeader: String(NOW),
        secret: SECRET,
        nowSeconds: NOW,
      }),
    ).toThrow(DomainError);
  });

  it("rejeita evento fora da janela de replay", () => {
    const staleTimestamp = NOW - 600;
    const signature = computeTagSignature(SECRET, staleTimestamp, VALID_BODY);

    expect(() =>
      verifyTagWebhookRequest({
        rawBody: VALID_BODY,
        signatureHeader: signature,
        timestampHeader: String(staleTimestamp),
        secret: SECRET,
        allowedClockSkewSeconds: 300,
        nowSeconds: NOW,
      }),
    ).toThrow(DomainError);
  });

  it("rejeita payload com versão de contrato incompatível", () => {
    const invalidVersionBody = JSON.stringify({
      contractVersion: "2.0",
      eventId: "evt_01JXYZ123456",
      eventType: "tag.bound",
      occurredAt: "2026-12-07T15:00:00.000Z",
      payload: {
        externalTagId: "ktag_mesa_04",
        tenantSlug: "cafeteria-central",
        tableCode: "M04",
      },
    });
    const signature = computeTagSignature(SECRET, NOW, invalidVersionBody);

    expect(() =>
      verifyTagWebhookRequest({
        rawBody: invalidVersionBody,
        signatureHeader: signature,
        timestampHeader: String(NOW),
        secret: SECRET,
        nowSeconds: NOW,
      }),
    ).toThrow(DomainError);
  });
});
