import { redirect } from "next/navigation";
import { getServerSession, requireTenantContext } from "@/modules/auth";
import { assertTenantRole } from "@/shared/security/tenant-context";
import { DomainError } from "@/shared/domain/result";

export const dynamic = "force-dynamic";

export default async function AccessPage() {
  const user = await getServerSession();
  if (!user) redirect("/login");
  if (user.isMasterAdmin) redirect("/master");

  let destination = "/ops";
  try {
    const ctx = await requireTenantContext();
    assertTenantRole(ctx, "manager");
    destination = "/admin";
  } catch (error) {
    if (!(error instanceof DomainError) || error.code !== "FORBIDDEN") throw error;
  }
  redirect(destination);
}
