import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import { inviteTeamMember, listTeamMembers } from "@/modules/tenancy";
import { handleApiError } from "@/shared/http/error-response";

export async function GET() {
  try {
    const ctx = await requireTenantContext();
    const members = await listTeamMembers(ctx);
    return NextResponse.json({ members }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireTenantContext();
    const body = (await request.json()) as Parameters<
      typeof inviteTeamMember
    >[1];
    const member = await inviteTeamMember(ctx, body);
    return NextResponse.json({ member }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
