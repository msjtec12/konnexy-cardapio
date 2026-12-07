import { redirect } from "next/navigation";
import { requireTenantContext } from "@/modules/auth";
import { listTables } from "@/modules/tables";
import { getTenantTheme } from "@/modules/tenancy";
import { assertTenantRole } from "@/shared/security/tenant-context";
import { AdminConsole } from "./admin-console";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  let ctx;
  try {
    ctx = await requireTenantContext();
    assertTenantRole(ctx, "manager");
  } catch {
    redirect("/login");
  }

  const [theme, tables] = await Promise.all([
    getTenantTheme(ctx),
    listTables(ctx),
  ]);

  return (
    <main
      id="conteudo-principal"
      className="mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-6"
    >
      <AdminConsole initialTheme={theme} initialTables={tables} />
    </main>
  );
}
