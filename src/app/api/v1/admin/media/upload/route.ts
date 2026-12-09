import { NextResponse } from "next/server";
import { z } from "zod";
import { requireTenantContext } from "@/modules/auth";
import { DomainError } from "@/shared/domain/result";
import { handleApiError } from "@/shared/http/error-response";
import { assertTenantRole } from "@/shared/security/tenant-context";
import {
  deleteTenantImageFromS3,
  uploadTenantImageToS3,
  type MediaKind,
} from "@/shared/storage/s3-client";

const mediaKindSchema = z.enum(["logo", "banner", "product"]);

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext();
    assertTenantRole(ctx, "manager");

    const formData = await request.formData();
    const file = formData.get("file");
    const kindRaw = formData.get("kind");

    if (!(file instanceof File)) {
      throw new DomainError(
        "VALIDATION_ERROR",
        "Arquivo de imagem obrigatório no campo 'file'",
        400,
      );
    }

    const kind: MediaKind = mediaKindSchema.parse(
      typeof kindRaw === "string" ? kindRaw : "product",
    );
    const bytes = new Uint8Array(await file.arrayBuffer());

    const uploaded = await uploadTenantImageToS3({
      tenantId: ctx.tenantId,
      kind,
      bytes,
      mimeType: file.type,
      filename: file.name,
    });

    return NextResponse.json(uploaded, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

const deleteSchema = z.object({ key: z.string().min(10).max(300) }).strict();

export async function DELETE(request: Request) {
  try {
    const ctx = await requireTenantContext();
    assertTenantRole(ctx, "manager");
    const { key } = deleteSchema.parse(await request.json());

    await deleteTenantImageFromS3({
      tenantId: ctx.tenantId,
      key,
    });

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
