import Link from "next/link";
import { DomainError } from "@/shared/domain/result";
import { redirect } from "next/navigation";
import { getServerSession, requireTenantContext } from "@/modules/auth";
import {
  listOperationalOrders,
  listRecentOrderHistory,
} from "@/modules/orders";
import { listActiveServiceCalls } from "@/modules/service-calls";
import { listOpenTableSessions, listTables } from "@/modules/tables";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/card";
import { OpsBoard } from "./ops-board";

export const dynamic = "force-dynamic";

export default async function OpsPage() {
  const user = await getServerSession();
  if (!user) {
    redirect("/login");
  }

  let ctx;
  try {
    ctx = await requireTenantContext();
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
            <CardTitle>Login realizado com sucesso!</CardTitle>
            <CardDescription>
              Você está autenticado como{" "}
              <strong>{user.email ?? user.userId}</strong>, mas ainda não possui
              vínculo com nenhum estabelecimento.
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
            <p>
              Entre em contato com o responsável pelo estabelecimento para solicitar acesso.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/master"
                className="inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800"
              >
                Tentar acessar /master
              </Link>
              <Link
                href="/"
                className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-900 hover:bg-slate-100"
              >
                Voltar ao início
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>
    );
  }

  const [orders, calls, tables, sessions, history] = await Promise.all([
    listOperationalOrders(ctx),
    listActiveServiceCalls(ctx),
    listTables(ctx),
    listOpenTableSessions(ctx),
    listRecentOrderHistory(ctx),
  ]);

  return (
    <main
      id="conteudo-principal"
      className="mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-6"
    >
      <OpsBoard
        initialOrders={orders}
        initialCalls={calls}
        initialTables={tables}
        initialSessions={sessions}
        initialHistory={history}
      />
    </main>
  );
}
