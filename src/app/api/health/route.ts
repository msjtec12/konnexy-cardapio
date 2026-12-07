import { NextResponse } from "next/server";
import { getPublicAppEnv } from "@/shared/config/env";

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      service: "konnexy-menu",
      stage: "foundation",
      environment: getPublicAppEnv(),
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
