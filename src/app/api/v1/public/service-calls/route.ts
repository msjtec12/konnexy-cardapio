import { NextResponse } from "next/server";
import { createPublicServiceCall } from "@/modules/service-calls";
import { readBoundedJsonBody } from "@/shared/http/body-limit";
import { handleApiError } from "@/shared/http/error-response";
import { assertDistributedRateLimit } from "@/shared/security/distributed-rate-limit";

export async function POST(request: Request) {
  try {
    const clientIp =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    await assertDistributedRateLimit({
      key: `calls:${clientIp}`,
      maxRequests: 10,
      windowSeconds: 60,
      fallbackScope: "service_calls",
    });

    const body = await readBoundedJsonBody<
      Parameters<typeof createPublicServiceCall>[0]
    >(request);
    const idempotencyKey = request.headers.get("idempotency-key");

    const result = await createPublicServiceCall(body, idempotencyKey);
    return NextResponse.json(result, {
      status: result.duplicate ? 200 : 201,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
