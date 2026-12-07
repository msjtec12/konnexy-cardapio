import { NextResponse } from "next/server";
import {
  processTagIntegrationEvent,
  verifyTagWebhookRequest,
} from "@/modules/tag-integration";
import { getServerEnv } from "@/shared/config/env";
import { handleApiError } from "@/shared/http/error-response";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const env = getServerEnv();

    const event = verifyTagWebhookRequest({
      rawBody,
      signatureHeader: request.headers.get("x-konnexy-tag-signature"),
      timestampHeader: request.headers.get("x-konnexy-tag-timestamp"),
      secret: env.KONNEXY_TAG_WEBHOOK_SECRET,
      allowedClockSkewSeconds: env.KONNEXY_TAG_ALLOWED_CLOCK_SKEW_SECONDS,
    });

    const result = await processTagIntegrationEvent(event);
    return NextResponse.json(result, {
      status: result.status === "duplicate" ? 200 : 201,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
