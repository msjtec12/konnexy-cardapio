import { NextResponse } from "next/server";
import { createPublicServiceCall } from "@/modules/service-calls";
import { handleApiError } from "@/shared/http/error-response";
import { publicServiceCallsRateLimiter } from "@/shared/security/rate-limit";

export async function POST(request: Request) {
  try {
    const clientIp =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    publicServiceCallsRateLimiter.assertAllowed(`calls:${clientIp}`);

    const body = (await request.json()) as Parameters<
      typeof createPublicServiceCall
    >[0];
    const idempotencyKey = request.headers.get("idempotency-key");

    const result = await createPublicServiceCall(body, idempotencyKey);
    return NextResponse.json(result, {
      status: result.duplicate ? 200 : 201,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
