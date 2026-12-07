import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import { duplicateProduct } from "@/modules/catalog";
import { handleApiError } from "@/shared/http/error-response";
import { uuidSchema } from "@/shared/security/tenant-context";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext();
    const { id } = await context.params;
    const productId = uuidSchema.parse(id);
    const copied = await duplicateProduct(ctx, productId);
    return NextResponse.json(copied, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
