import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import { getPublicMenuForTenant } from "@/modules/catalog";
import {
  hasOpenSessionForTable,
  resolveActiveTableByQrToken,
} from "@/modules/tables";
import { getPublicTenantBySlug } from "@/modules/tenancy";
import { MenuClient } from "./menu-client";

export const dynamic = "force-dynamic";

export default async function PublicMenuPage(props: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { tenantSlug } = await props.params;
  const { t: qrToken } = await props.searchParams;

  const tenant = await getPublicTenantBySlug(tenantSlug);
  if (!tenant) {
    notFound();
  }

  if (!tenant.isOperational) {
    return (
      <main
        id="conteudo-principal"
        className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center"
      >
        <h1 className="text-2xl font-bold text-slate-950">{tenant.name}</h1>
        <p className="mt-2 text-sm text-slate-600">
          O cardápio digital deste estabelecimento está temporariamente
          indisponível.
        </p>
      </main>
    );
  }

  const [categories, table] = await Promise.all([
    getPublicMenuForTenant(tenant.id),
    qrToken ? resolveActiveTableByQrToken(tenant.id, qrToken) : Promise.resolve(null),
  ]);

  const hasOpenSession = table
    ? await hasOpenSessionForTable(tenant.id, table.id)
    : false;

  const themeVars = {
    "--brand-primary": tenant.theme.primaryColor,
    "--brand-primary-foreground": tenant.theme.primaryForegroundColor,
    "--brand-accent": tenant.theme.accentColor,
    "--surface-background": tenant.theme.surfaceColor,
    "--surface-foreground": tenant.theme.textColor,
  } as CSSProperties;

  return (
    <div
      style={{
        ...themeVars,
        backgroundColor: "var(--surface-background)",
        color: "var(--surface-foreground)",
      }}
      className="min-h-screen"
    >
      <MenuClient
        tenantSlug={tenant.slug}
        tenantName={tenant.name}
        logoUrl={tenant.theme.logoUrl}
        bannerUrl={tenant.theme.bannerUrl}
        layoutMode={tenant.theme.layoutMode}
        tableLabel={table ? `${table.label} (${table.code})` : null}
        qrToken={table ? table.qrToken : null}
        hasOpenSession={hasOpenSession}
        categories={categories}
      />
    </div>
  );
}
