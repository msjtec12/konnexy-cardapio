import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import { createProduct } from "@/modules/catalog";
import { handleApiError } from "@/shared/http/error-response";

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext();
    const body = (await request.json()) as Parameters<typeof createProduct>[1];
    const created = await createProduct(ctx, body);
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
