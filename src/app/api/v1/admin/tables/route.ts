import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import { createTable, listTables } from "@/modules/tables";
import { handleApiError } from "@/shared/http/error-response";

export async function GET() {
  try {
    const ctx = await requireTenantContext();
    const tables = await listTables(ctx);
    return NextResponse.json({ tables }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext();
    const body = (await request.json()) as Parameters<typeof createTable>[1];
    const table = await createTable(ctx, body);
    return NextResponse.json({ table }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
