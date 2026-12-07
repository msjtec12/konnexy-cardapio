import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import {
  transitionOrderSchema,
  transitionOrderStatus,
} from "@/modules/orders";
import { handleApiError } from "@/shared/http/error-response";
import { uuidSchema } from "@/shared/security/tenant-context";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext();
    const { id } = await context.params;
    const orderId = uuidSchema.parse(id);
    const body = transitionOrderSchema.parse(await request.json());

    const updated = await transitionOrderStatus(
      ctx,
      orderId,
      body.status,
      body.cancellationReason,
    );
    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
