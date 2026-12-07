import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import { getTenantTheme, updateTenantTheme } from "@/modules/tenancy";
import { handleApiError } from "@/shared/http/error-response";

export async function GET() {
  try {
    const ctx = await requireTenantContext();
    const theme = await getTenantTheme(ctx);
    return NextResponse.json({ theme }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const ctx = await requireTenantContext();
    const body = (await request.json()) as Parameters<
      typeof updateTenantTheme
    >[1];
    const theme = await updateTenantTheme(ctx, body);
    return NextResponse.json({ theme }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
