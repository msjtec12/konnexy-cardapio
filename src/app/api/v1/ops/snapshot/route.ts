import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import { listOperationalOrders } from "@/modules/orders";
import { listActiveServiceCalls } from "@/modules/service-calls";
import { listOpenTableSessions } from "@/modules/tables";
import { handleApiError } from "@/shared/http/error-response";

/**
 * Endpoint consolidado de polling do painel /ops.
 * Reduz em 67% as invocações Vercel Serverless e validações Neon Auth por ciclo
 * (1 requisição autenticada em vez de 3 separadas).
 */
export async function GET() {
  try {
    const ctx = await requireTenantContext();
    const [orders, calls, sessions] = await Promise.all([
      listOperationalOrders(ctx),
      listActiveServiceCalls(ctx),
      listOpenTableSessions(ctx),
    ]);

    return NextResponse.json(
      { orders, calls, sessions },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
