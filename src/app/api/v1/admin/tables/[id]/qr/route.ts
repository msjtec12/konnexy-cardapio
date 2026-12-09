import { NextResponse } from "next/server";
import { requireTenantContext } from "@/modules/auth";
import {
  generateTableQrPngBuffer,
  generateTableQrSvg,
  getTableForQrExport,
} from "@/modules/tables";
import { getServerEnv } from "@/shared/config/env";
import { handleApiError } from "@/shared/http/error-response";
import { uuidSchema } from "@/shared/security/tenant-context";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireTenantContext();
    const { id } = await context.params;
    const tableId = uuidSchema.parse(id);
    const url = new URL(request.url);
    const format = url.searchParams.get("format") === "png" ? "png" : "svg";

    const { table, tenantSlug } = await getTableForQrExport(ctx, tableId);
    const appOrigin = new URL(getServerEnv().NEXT_PUBLIC_APP_URL).origin;
    const menuUrl = `${appOrigin}/m/${encodeURIComponent(tenantSlug)}?t=${encodeURIComponent(table.qrToken)}`;

    if (format === "png") {
      const png = await generateTableQrPngBuffer(menuUrl);
      return new NextResponse(new Uint8Array(png), {
        status: 200,
        headers: {
          "content-type": "image/png",
          "content-disposition": `attachment; filename="qr-${tenantSlug}-${table.code}.png"`,
          "cache-control": "no-store",
        },
      });
    }

    const svg = await generateTableQrSvg(menuUrl);
    return new NextResponse(svg, {
      status: 200,
      headers: {
        "content-type": "image/svg+xml; charset=utf-8",
        "content-disposition": `attachment; filename="qr-${tenantSlug}-${table.code}.svg"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
