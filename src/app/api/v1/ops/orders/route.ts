import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import { listOperationalOrders } from "@/modules/orders";
import { handleApiError } from "@/shared/http/error-response";

export async function GET() {
  try {
    const ctx = await requireTenantContext();
    const orders = await listOperationalOrders(ctx);
    return NextResponse.json({ orders }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
