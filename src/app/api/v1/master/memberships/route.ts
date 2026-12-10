import { requireMasterContext } from "@/modules/auth";
import { addTenantMember } from "@/modules/subscriptions";
import { handleApiError } from "@/shared/http/error-response";

export async function POST(request: Request) {
  try {
    const ctx = await requireMasterContext();
    await addTenantMember(ctx, await request.json());
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
