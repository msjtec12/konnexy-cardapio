import { redirect } from "next/navigation";
import { requireMasterContext } from "@/modules/auth";
import { listTenantsWithSubscriptions } from "@/modules/subscriptions";
import { MasterConsole } from "./master-console";

export const dynamic = "force-dynamic";

export default async function MasterPage() {
  let ctx;
  try {
    ctx = await requireMasterContext();
  } catch {
    redirect("/login");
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
