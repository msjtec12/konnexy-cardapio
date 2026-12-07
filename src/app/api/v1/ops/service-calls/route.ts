import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import { listActiveServiceCalls } from "@/modules/service-calls";
import { handleApiError } from "@/shared/http/error-response";

export async function GET() {
  try {
    const ctx = await requireTenantContext();
    const calls = await listActiveServiceCalls(ctx);
    return NextResponse.json({ calls }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
