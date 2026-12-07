import { NextResponse } from "next/server";
import { createPublicInternalOrder } from "@/modules/orders";
import { readBoundedJsonBody } from "@/shared/http/body-limit";
import { handleApiError } from "@/shared/http/error-response";
import { assertDistributedRateLimit } from "@/shared/security/distributed-rate-limit";

export async function POST(request: Request) {
  try {
    const clientIp =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    await assertDistributedRateLimit({
      key: `orders:${clientIp}`,
      maxRequests: 20,
      windowSeconds: 60,
      fallbackScope: "orders",
    });

    const body = await readBoundedJsonBody<
      Parameters<typeof createPublicInternalOrder>[0]
    >(request);
    const idempotencyKey = request.headers.get("idempotency-key");

    const result = await createPublicInternalOrder(body, idempotencyKey);
    return NextResponse.json(result, {
      status: result.duplicate ? 200 : 201,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
