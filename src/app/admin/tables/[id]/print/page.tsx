import { redirect } from "next/navigation";
import { requireTenantContext } from "@/modules/auth";
import { generateTableQrSvg, getTableForQrExport } from "@/modules/tables";
import { getServerEnv } from "@/shared/config/env";
import { assertTenantRole, uuidSchema } from "@/shared/security/tenant-context";

export const dynamic = "force-dynamic";

export default async function PrintTableQrPage(props: {
  params: Promise<{ id: string }>;
}) {
  let ctx;
  try {
    ctx = await requireTenantContext();
    assertTenantRole(ctx, "manager");
  } catch {
    redirect("/login");
  }

  const { id } = await props.params;
  const tableId = uuidSchema.parse(id);
  const { table, tenantName, tenantSlug } = await getTableForQrExport(
    ctx,
    tableId,
  );
  const appOrigin = new URL(getServerEnv().NEXT_PUBLIC_APP_URL).origin;
  const menuUrl = `${appOrigin}/m/${encodeURIComponent(tenantSlug)}?t=${encodeURIComponent(table.qrToken)}`;
  const svg = await generateTableQrSvg(menuUrl);

  return (
    <main
      id="conteudo-principal"
      className="flex min-h-screen flex-col items-center justify-center bg-white p-8 text-slate-950"
    >
      <article className="flex w-full max-w-sm flex-col items-center rounded-2xl border-2 border-slate-900 p-8 text-center">
        <p className="text-xs font-semibold uppercase tracking-widest text-slate-600">
          Cardápio Digital
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-950">{tenantName}</h1>
        <p className="mt-1 text-lg font-semibold text-slate-800">
          {table.label} ({table.code})
        </p>
        <div
          className="my-6 rounded-xl border border-slate-200 p-3"
          aria-label={`QR Code da ${table.label}`}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <p className="text-sm font-medium text-slate-700">
          Aponte a câmera ou aproxime o celular (NFC) para ver o cardápio e
          fazer seu pedido na mesa.
        </p>
      </article>
    </main>
  );
}
