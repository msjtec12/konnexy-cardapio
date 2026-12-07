import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import { updateProduct } from "@/modules/catalog";
import { handleApiError } from "@/shared/http/error-response";
import { uuidSchema } from "@/shared/security/tenant-context";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext();
    const { id } = await context.params;
    const productId = uuidSchema.parse(id);
    const body = (await request.json()) as Parameters<typeof updateProduct>[2];
    const updated = await updateProduct(ctx, productId, body);
    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
