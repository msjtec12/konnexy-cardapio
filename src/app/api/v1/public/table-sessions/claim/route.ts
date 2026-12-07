import { NextResponse } from "next/server";
import { claimTableSession } from "@/modules/tables";
import { readBoundedJsonBody } from "@/shared/http/body-limit";
import { handleApiError } from "@/shared/http/error-response";
import { assertDistributedRateLimit } from "@/shared/security/distributed-rate-limit";

export async function POST(request: Request) {
  try {
    const clientIp =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    await assertDistributedRateLimit({
      key: `table_claim:${clientIp}`,
      maxRequests: 10,
      windowSeconds: 60,
      fallbackScope: "service_calls",
    });

    const body = await readBoundedJsonBody<
      Parameters<typeof claimTableSession>[0]
    >(request, 4096);
    const result = await claimTableSession(body);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
