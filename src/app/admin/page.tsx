import Link from "next/link";
import { DomainError } from "@/shared/domain/result";
import { redirect } from "next/navigation";
import { getServerSession, requireTenantContext } from "@/modules/auth";
import { listAdminCatalog } from "@/modules/catalog";
import { listTablesWithTagBindings } from "@/modules/tables";
import {
  getTenantOnboarding,
  getTenantTheme,
  listTeamMembers,
} from "@/modules/tenancy";
import { assertTenantRole } from "@/shared/security/tenant-context";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { AdminConsole } from "./admin-console";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getServerSession();
  if (!user) {
    redirect("/login");
  }

  let ctx;
  try {
    ctx = await requireTenantContext();
    assertTenantRole(ctx, "manager");
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    if (error.code === "UNAUTHORIZED") redirect("/login");
    if (error.code !== "FORBIDDEN") throw error;
    if (user.isMasterAdmin) {
      redirect("/master");
    }
    return (
      <main
        id="conteudo-principal"
        className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-4 py-10"
      >
        <Card className="w-full">
          <CardHeader>
            <CardTitle>Acesso administrativo não liberado</CardTitle>
            <CardDescription>
              Autenticado como <strong>{user.email ?? user.userId}</strong>.
              É necessário possuir vínculo ativo e permissão de gerente ou proprietário. Entre em contato com o responsável pelo estabelecimento.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-slate-700">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-500">
                Seu User ID no Neon Auth:
              </p>
              <code className="mt-1 block break-all font-mono text-xs text-slate-950">
                {user.userId}
              </code>
            </div>
            <Link
              href="/acesso"
              className="inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800"
            >
              Abrir meu painel
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  const [theme, tables, catalog, team, onboarding] = await Promise.all([
    getTenantTheme(ctx),
    listTablesWithTagBindings(ctx),
    listAdminCatalog(ctx),
    listTeamMembers(ctx),
    getTenantOnboarding(ctx),
  ]);

  return (
    <main
      id="conteudo-principal"
      className="mx-auto min-h-screen max-w-6xl px-4 py-8 sm:px-6"
    >
      <AdminConsole
        initialTheme={theme}
        initialTables={tables}
        initialCatalog={catalog}
        initialTeam={team}
        initialOnboarding={onboarding}
        currentUserRole={ctx.role}
      />
    </main>
  );
}
