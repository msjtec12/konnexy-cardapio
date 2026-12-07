import { NextResponse } from "next/server";
import { createPublicInternalOrder } from "@/modules/orders";
import { handleApiError } from "@/shared/http/error-response";
import { publicOrdersRateLimiter } from "@/shared/security/rate-limit";

export async function POST(request: Request) {
  try {
    const clientIp =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    publicOrdersRateLimiter.assertAllowed(`orders:${clientIp}`);

    const body = (await request.json()) as Parameters<
      typeof createPublicInternalOrder
    >[0];
    const idempotencyKey = request.headers.get("idempotency-key");

    const result = await createPublicInternalOrder(body, idempotencyKey);
    return NextResponse.json(result, {
      status: result.duplicate ? 200 : 201,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
