import "server-only";
import { NextResponse } from "next/server";
import { getServerEnv } from "@/shared/config/env";
import { DomainError } from "@/shared/domain/result";

/**
 * Encaminha requisições de autenticação para o Neon Auth (Better Auth) no servidor,
 * preservando cabeçalhos `origin` e todos os cookies `Set-Cookie` retornados.
 */
export async function forwardNeonAuthPost(
  path: string,
  payload: Record<string, unknown>,
  fallbackErrorMessage: string,
): Promise<NextResponse> {
  const env = getServerEnv();
  const baseUrl = env.NEON_AUTH_BASE_URL.replace(/\/+$/, "");

  const upstream = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      origin: env.NEXT_PUBLIC_APP_URL,
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  const data = (await upstream.json().catch(() => null)) as {
    message?: string;
    error?: { message?: string };
    user?: { id?: string; email?: string };
  } | null;

  if (!upstream.ok) {
    const upstreamMsg =
      data?.message ?? data?.error?.message ?? fallbackErrorMessage;
    throw new DomainError(
      "UNAUTHORIZED",
      upstreamMsg,
      upstream.status === 400 ? 400 : 401,
    );
  }

  const response = NextResponse.json(
    {
      ok: true,
      ...(data?.user?.id ? { userId: data.user.id } : {}),
    },
    { status: 200 },
  );

  const setCookies =
    typeof upstream.headers.getSetCookie === "function"
      ? upstream.headers.getSetCookie()
      : [];

  if (setCookies.length > 0) {
    for (const cookie of setCookies) {
      response.headers.append("set-cookie", cookie);
    }
  } else {
    const singleCookie = upstream.headers.get("set-cookie");
    if (singleCookie) {
      response.headers.set("set-cookie", singleCookie);
    }
  }

  return response;
}
