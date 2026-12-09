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
      key: `table_claim_ip:${clientIp}`,
      maxRequests: 10,
      windowSeconds: 60,
      fallbackScope: "service_calls",
    });

    const body = await readBoundedJsonBody<
      Parameters<typeof claimTableSession>[0]
    >(request, 4096);

    if (
      typeof body?.tenantSlug === "string" &&
      typeof body?.qrToken === "string"
    ) {
      await assertDistributedRateLimit({
        key: `table_claim_table:${body.tenantSlug}:${body.qrToken.slice(0, 24)}`,
        maxRequests: 8,
        windowSeconds: 300,
        fallbackScope: "service_calls",
      });
    }

    const result = await claimTableSession(body);
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
