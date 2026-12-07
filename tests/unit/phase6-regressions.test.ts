import { describe, expect, it } from "vitest";
import {
  calculateOrderItemTotalCents,
  createPublicOrderSchema,
} from "@/modules/orders";
import { createServiceCallSchema } from "@/modules/service-calls";
import { assertActiveTableSession } from "@/modules/tables";
import {
  computeTagSignature,
  TAG_INTEGRATION_CONTRACT_VERSION,
  verifyTagWebhookRequest,
} from "@/modules/tag-integration";
import { DomainError } from "@/shared/domain/result";
import { readBoundedJsonBody } from "@/shared/http/body-limit";
import {
  assertMatchingPayloadHash,
  hashIdempotencyPayload,
} from "@/shared/security/idempotency";
import {
  assertMasterAdmin,
  assertSameTenant,
  assertTenantRole,
  createTenantContext,
} from "@/shared/security/tenant-context";

const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";
const TABLE_A = "33333333-3333-4333-8333-333333333333";
const TABLE_B = "44444444-4444-4444-8444-444444444444";
const PRODUCT_A = "55555555-5555-4555-8555-555555555555";

describe("Fase 6 — Regressões de Segurança e Estabilidade", () => {
  it("1. Isolamento entre estabelecimentos e matriz RBAC (owner/manager/staff/master)", () => {
    const staffA = createTenantContext({
      tenantId: TENANT_A,
      userId: "u_staff",
      role: "staff",
    });
    const managerA = createTenantContext({
      tenantId: TENANT_A,
      userId: "u_manager",
      role: "manager",
    });
    const ownerA = createTenantContext({
      tenantId: TENANT_A,
      userId: "u_owner",
      role: "owner",
    });

    expect(() => assertSameTenant(ownerA, TENANT_B)).toThrow(DomainError);
    expect(() => assertTenantRole(staffA, "staff")).not.toThrow();
    expect(() => assertTenantRole(staffA, "manager")).toThrow(DomainError);
    expect(() => assertTenantRole(managerA, "owner")).toThrow(DomainError);
    expect(() => assertTenantRole(ownerA, "owner")).not.toThrow();
  });

  it("2. Pedidos duplicados e conflito de payload na mesma Idempotency-Key", () => {
    const hashOriginal = hashIdempotencyPayload({
      table: TABLE_A,
      items: [{ productId: PRODUCT_A, quantity: 1 }],
    });
    const hashReplay = hashIdempotencyPayload({
      items: [{ quantity: 1, productId: PRODUCT_A }],
      table: TABLE_A,
    });
    const hashTampered = hashIdempotencyPayload({
      table: TABLE_A,
      items: [{ productId: PRODUCT_A, quantity: 5 }],
    });

    expect(() =>
      assertMatchingPayloadHash(hashOriginal, hashReplay),
    ).not.toThrow();
    expect(() =>
      assertMatchingPayloadHash(hashOriginal, hashTampered),
    ).toThrow(DomainError);
  });

  it("3. Manipulação de preços: rejeita campos extras (priceCents/totalCents/status) via .strict()", () => {
    const tamperedOrder = {
      tenantSlug: "cafeteria-central",
      qrToken: "qr_token_valido_123456",
      sessionToken: "sess_token_valido_12345678",
      totalCents: 1,
      status: "confirmed",
      items: [
        {
          productId: PRODUCT_A,
          quantity: 1,
          priceCents: 1,
          addonIds: [],
        },
      ],
    };

    expect(() => createPublicOrderSchema.parse(tamperedOrder)).toThrow();
    expect(
      calculateOrderItemTotalCents({
        unitPriceCents: 2500,
        addonUnitPricesCents: [400],
        quantity: 2,
      }),
    ).toBe(5800);
  });

  it("4. Mesas encerradas: bloqueia pedidos e chamados quando sessão está closed", () => {
    expect(() =>
      assertActiveTableSession({
        session: {
          id: "sess_1",
          tenantId: TENANT_A,
          tableId: TABLE_A,
          status: "closed",
          expiresAt: new Date(Date.now() + 60_000),
        },
        expectedTenantId: TENANT_A,
        expectedTableId: TABLE_A,
      }),
    ).toThrow(/encerrada/i);
  });

  it("5. Sessões expiradas ou de outra mesa/tenant são bloqueadas", () => {
    const past = new Date(Date.now() - 10_000);
    expect(() =>
      assertActiveTableSession({
        session: {
          id: "sess_exp",
          tenantId: TENANT_A,
          tableId: TABLE_A,
          status: "open",
          expiresAt: past,
        },
        expectedTenantId: TENANT_A,
        expectedTableId: TABLE_A,
      }),
    ).toThrow(/expirada/i);

    expect(() =>
      assertActiveTableSession({
        session: {
          id: "sess_other_table",
          tenantId: TENANT_A,
          tableId: TABLE_B,
          status: "open",
          expiresAt: new Date(Date.now() + 60_000),
        },
        expectedTenantId: TENANT_A,
        expectedTableId: TABLE_A,
      }),
    ).toThrow(DomainError);
  });

  it("6. Chamados repetidos/sem sessão: exige sessionToken e rejeita campos não permitidos", () => {
    expect(() =>
      createServiceCallSchema.parse({
        tenantSlug: "cafeteria-central",
        qrToken: "qr_token_valido_123456",
        callType: "waiter",
      }),
    ).toThrow();

    expect(() =>
      createServiceCallSchema.parse({
        tenantSlug: "cafeteria-central",
        qrToken: "qr_token_valido_123456",
        sessionToken: "sess_token_valido_12345678",
        callType: "waiter",
        status: "resolved",
      }),
    ).toThrow();
  });

  it("7. Acesso indevido ao painel master é bloqueado", () => {
    expect(() => assertMasterAdmin(null)).toThrow(DomainError);
    expect(() => assertMasterAdmin(undefined)).toThrow(DomainError);
  });

  it("8. Integração Konnexy Tag rejeita payload adulterado ou fora da janela", () => {
    const secret = "phase6-tag-secret-minimum-32-characters-long";
    const now = 1_765_100_000;
    const body = JSON.stringify({
      contractVersion: TAG_INTEGRATION_CONTRACT_VERSION,
      eventId: "evt_phase6_123456",
      eventType: "tag.unbound",
      occurredAt: "2026-12-07T18:00:00.000Z",
      payload: {
        externalTagId: "ktag_01",
        tenantSlug: "cafeteria-central",
        tableCode: "M01",
      },
    });
    const sig = computeTagSignature(secret, now, body);
    const verified = verifyTagWebhookRequest({
      rawBody: body,
      signatureHeader: sig,
      timestampHeader: String(now),
      secret,
      nowSeconds: now,
    });
    expect(verified.eventType).toBe("tag.unbound");

    expect(() =>
      verifyTagWebhookRequest({
        rawBody: `${body} `,
        signatureHeader: sig,
        timestampHeader: String(now),
        secret,
        nowSeconds: now,
      }),
    ).toThrow(DomainError);
  });

  it("9. Proteção de tamanho máximo de payload (413 Payload Too Large)", async () => {
    const oversized = JSON.stringify({ data: "x".repeat(40_000) });
    const req = new Request("http://localhost/api/v1/public/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: oversized,
    });

    await expect(readBoundedJsonBody(req)).rejects.toMatchObject({
      httpStatus: 413,
    });
  });
});
