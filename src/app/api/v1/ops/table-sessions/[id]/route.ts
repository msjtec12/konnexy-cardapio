import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import { closeTableSession } from "@/modules/tables";
import { handleApiError } from "@/shared/http/error-response";
import { uuidSchema } from "@/shared/security/tenant-context";

export async function PATCH(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext();
    const { id } = await context.params;
    const sessionId = uuidSchema.parse(id);
    const closed = await closeTableSession(ctx, sessionId);
    return NextResponse.json(closed, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
