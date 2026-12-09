import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import { listAdminCatalog } from "@/modules/catalog";
import { handleApiError } from "@/shared/http/error-response";

export async function GET() {
  try {
    const ctx = await requireTenantContext();
    const catalog = await listAdminCatalog(ctx);
    return NextResponse.json(catalog, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
