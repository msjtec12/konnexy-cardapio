import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import {
  listOpenTableSessions,
  openTableSession,
} from "@/modules/tables";
import { handleApiError } from "@/shared/http/error-response";

export async function GET() {
  try {
    const ctx = await requireTenantContext();
    const sessions = await listOpenTableSessions(ctx);
    return NextResponse.json({ sessions }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext();
    const body = (await request.json()) as Parameters<
      typeof openTableSession
    >[1];
    const session = await openTableSession(ctx, body);
    return NextResponse.json({ session }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
