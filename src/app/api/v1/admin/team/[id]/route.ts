import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import { updateTeamMember } from "@/modules/tenancy";
import { handleApiError } from "@/shared/http/error-response";
import { uuidSchema } from "@/shared/security/tenant-context";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext();
    const { id } = await context.params;
    const membershipId = uuidSchema.parse(id);
    const body = (await request.json()) as Parameters<
      typeof updateTeamMember
    >[2];
    const member = await updateTeamMember(ctx, membershipId, body);
    return NextResponse.json({ member }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
