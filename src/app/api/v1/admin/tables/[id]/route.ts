import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import { updateTable } from "@/modules/tables";
import { handleApiError } from "@/shared/http/error-response";
import { uuidSchema } from "@/shared/security/tenant-context";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext();
    const { id } = await context.params;
    const tableId = uuidSchema.parse(id);
    const body = (await request.json()) as Parameters<typeof updateTable>[2];
    const updated = await updateTable(ctx, tableId, body);
    return NextResponse.json({ table: updated }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
