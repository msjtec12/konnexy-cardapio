import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import {
  getTenantOnboarding,
  updateTenantOnboarding,
} from "@/modules/tenancy";
import { handleApiError } from "@/shared/http/error-response";

export async function GET() {
  try {
    const ctx = await requireTenantContext();
    const onboarding = await getTenantOnboarding(ctx);
    return NextResponse.json({ onboarding }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireTenantContext();
    const body = (await request.json()) as Parameters<
      typeof updateTenantOnboarding
    >[1];
    const onboarding = await updateTenantOnboarding(ctx, body);
    return NextResponse.json({ onboarding }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
