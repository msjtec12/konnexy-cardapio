import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import {
  updateServiceCallStatus,
  updateServiceCallStatusSchema,
} from "@/modules/service-calls";
import { handleApiError } from "@/shared/http/error-response";
import { uuidSchema } from "@/shared/security/tenant-context";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext();
    const { id } = await context.params;
    const callId = uuidSchema.parse(id);
    const body = updateServiceCallStatusSchema.parse(await request.json());

    const updated = await updateServiceCallStatus(ctx, callId, body.status);
    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
