import { NextResponse } from "next/server";
import { requireMasterContext } from "@/modules/auth";
import { DomainError } from "@/shared/domain/result";
import { handleApiError } from "@/shared/http/error-response";
import {
  isAuthorizedCronRequest,
  runMaintenanceCleanup,
} from "@/shared/security/maintenance-cleanup";

/**
 * Handler GET dedicado ao Vercel Cron Jobs (autenticado exclusivamente via CRON_SECRET).
 */
export async function GET(request: Request) {
  try {
    if (!isAuthorizedCronRequest(request)) {
      throw new DomainError(
        "UNAUTHORIZED",
        "Token CRON_SECRET ausente ou inválido",
        401,
      );
    }

    const result = await runMaintenanceCleanup();
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Handler POST preservado para execução manual via CRON_SECRET ou sessão master_admin.
 */
export async function POST(request: Request) {
  try {
    if (!isAuthorizedCronRequest(request)) {
      await requireMasterContext();
    }

    const result = await runMaintenanceCleanup();
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
