import { redirect } from "next/navigation";
import { requireTenantContext } from "@/modules/auth";
import { listOperationalOrders } from "@/modules/orders";
import { listActiveServiceCalls } from "@/modules/service-calls";
import { OpsBoard } from "./ops-board";

export const dynamic = "force-dynamic";

export default async function OpsPage() {
  let ctx;
  try {
    ctx = await requireTenantContext();
  } catch {
    redirect("/login");
  }

  const [orders, calls] = await Promise.all([
    listOperationalOrders(ctx),
    listActiveServiceCalls(ctx),
  ]);

  return (
    <main
      id="conteudo-principal"
      className="mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-6"
    >
      <OpsBoard initialOrders={orders} initialCalls={calls} />
    </main>
  );
}
