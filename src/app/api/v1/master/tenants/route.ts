import { NextResponse } from "next/server";
import { requireMasterContext } from "@/modules/auth";
import {
  listTenantsWithSubscriptions,
  provisionTenantWithSubscription,
  updateTenantSubscription,
} from "@/modules/subscriptions";
import { handleApiError } from "@/shared/http/error-response";

export async function GET() {
  try {
    const ctx = await requireMasterContext();
    const tenants = await listTenantsWithSubscriptions(ctx);
    return NextResponse.json({ tenants }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireMasterContext();
    const body = (await request.json()) as Parameters<
      typeof provisionTenantWithSubscription
    >[1];
    const tenant = await provisionTenantWithSubscription(ctx, body);
    return NextResponse.json({ tenant }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireMasterContext();
    const body = (await request.json()) as Parameters<
      typeof updateTenantSubscription
    >[1];
    await updateTenantSubscription(ctx, body);
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
