import { redirect } from "next/navigation";
import { resolveExternalTag } from "@/modules/tag-integration";

export const dynamic = "force-dynamic";

export default async function ExternalTagResolverPage(props: {
  params: Promise<{ externalTagId: string }>;
}) {
  const { externalTagId } = await props.params;
  const resolved = await resolveExternalTag(externalTagId);

  if (resolved) {
    redirect(
      `/m/${encodeURIComponent(resolved.tenantSlug)}?t=${encodeURIComponent(resolved.qrToken)}`,
    );
  }

  return (
    <main
      id="conteudo-principal"
      className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center"
    >
      <h1 className="text-2xl font-bold text-slate-950">
        Tag indisponível no momento
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        Esta tag NFC/QR não está vinculada a uma mesa ativa. Solicite auxílio a
        um atendente do estabelecimento.
      </p>
    </main>
  );
}
