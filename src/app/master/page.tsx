import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession, requireMasterContext } from "@/modules/auth";
import { listTenantsWithSubscriptions } from "@/modules/subscriptions";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { MasterConsole } from "./master-console";

export const dynamic = "force-dynamic";

export default async function MasterPage() {
  const user = await getServerSession();
  if (!user) {
    redirect("/login");
  }

  let ctx;
  try {
    ctx = await requireMasterContext();
  } catch {
    return (
      <main
        id="conteudo-principal"
        className="mx-auto flex min-h-screen max-w-xl items-center justify-center px-4 py-10"
      >
        <Card className="w-full">
          <CardHeader>
            <CardTitle>Acesso Master não liberado</CardTitle>
            <CardDescription>
              Você está autenticado como{" "}
              <strong>{user.email ?? user.userId}</strong>, mas seu User ID
              ainda não está em <code>MASTER_ADMIN_USER_IDS</code>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-slate-700">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-500">
                Cole este ID em MASTER_ADMIN_USER_IDS na Vercel:
              </p>
              <code className="mt-1 block break-all font-mono text-xs text-slate-950">
                {user.userId}
              </code>
            </div>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-900 hover:bg-slate-100"
            >
              Voltar ao início
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  const tenants = await listTenantsWithSubscriptions(ctx);

  return (
    <main
      id="conteudo-principal"
      className="mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-6"
    >
      <MasterConsole initialTenants={tenants} />
    </main>
  );
}
