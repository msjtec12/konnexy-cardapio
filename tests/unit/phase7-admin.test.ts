import { describe, expect, it } from "vitest";
import { updateCategorySchema, updateProductSchema } from "@/modules/catalog";
import { updateTableSchema } from "@/modules/tables";
import {
  inviteMemberSchema,
  tenantThemeInputSchema,
  updateOnboardingSchema,
} from "@/modules/tenancy";
import { DomainError } from "@/shared/domain/result";
import {
  assertTenantOwnsMediaKey,
  buildTenantMediaKey,
  detectImageMagicBytes,
  validateUploadedImage,
} from "@/shared/storage/s3-client";

const TENANT_A = "11111111-1111-4111-8111-111111111111";
const TENANT_B = "22222222-2222-4222-8222-222222222222";

describe("Fase 7 — Storage S3, Validação de Imagens e Schemas Admin", () => {
  it("valida magic bytes, MIME, extensão e isolamento de tenant em upload de imagem", () => {
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    expect(detectImageMagicBytes(pngBytes)).toBe("png");
    expect(
      validateUploadedImage({
        bytes: pngBytes,
        mimeType: "image/png",
        filename: "logo.png",
      }),
    ).toEqual({ ext: "png", contentType: "image/png" });

    // Rejeita arquivo adulterado (extensão .png mas conteúdo texto)
    const fakeBytes = new TextEncoder().encode("<script>alert(1)</script>");
    expect(() =>
      validateUploadedImage({
        bytes: fakeBytes,
        mimeType: "image/png",
        filename: "evil.png",
      }),
    ).toThrow(DomainError);

    // Isolamento de chave por tenant
    const keyA = buildTenantMediaKey(TENANT_A, "product", "png");
    expect(keyA.startsWith(`tenants/${TENANT_A}/product/`)).toBe(true);
    expect(() => assertTenantOwnsMediaKey(TENANT_A, keyA)).not.toThrow();
    expect(() => assertTenantOwnsMediaKey(TENANT_B, keyA)).toThrow(DomainError);
    expect(() =>
      assertTenantOwnsMediaKey(TENANT_A, `tenants/${TENANT_A}/../${TENANT_B}/x.png`),
    ).toThrow(DomainError);
  });

  it("valida schemas estritos de atualização de produto, categoria, mesa, equipe, tema e onboarding", () => {
    expect(
      updateProductSchema.parse({ priceCents: 1990, isAvailable: false }),
    ).toMatchObject({ priceCents: 1990, isAvailable: false });

    expect(() => updateProductSchema.parse({ priceCents: -10 })).toThrow();
    expect(() =>
      updateCategorySchema.parse({ isArchived: true, unknownField: 1 }),
    ).toThrow();
    expect(() =>
      updateTableSchema.parse({ qrToken: "cannot-overwrite-qr-token" }),
    ).toThrow();

    expect(
      inviteMemberSchema.parse({ userId: "usr_abc123", role: "manager" }),
    ).toEqual({ userId: "usr_abc123", role: "manager" });

    expect(
      updateOnboardingSchema.parse({ onboardingStep: 4, name: "Padaria Sol" }),
    ).toMatchObject({ onboardingStep: 4 });

    expect(
      tenantThemeInputSchema.parse({
        primaryColor: "#0f172a",
        primaryForegroundColor: "#f8fafc",
        accentColor: "#b45309",
        surfaceColor: "#ffffff",
        textColor: "#0f172a",
        layoutMode: "compact",
      }).layoutMode,
    ).toBe("compact");
  });
});
