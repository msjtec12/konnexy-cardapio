import "server-only";
import { NextResponse } from "next/server";
import { getServerEnv } from "@/shared/config/env";
import { DomainError } from "@/shared/domain/result";

function normalizeCookieForAppHost(rawCookie: string): string {
  // Remove atributo Domain de terceiros (ex.: .neon.tech) para que o navegador
  // armazene o cookie HttpOnly no próprio domínio da aplicação (Vercel/localhost).
  return rawCookie.replace(/;\s*Domain=[^;]+/gi, "");
}

function resolveSafeOrigin(request?: Request): string {
  const env = getServerEnv();
  const raw =
    request?.headers.get("origin") ??
    (request ? new URL(request.url).origin : env.NEXT_PUBLIC_APP_URL);
  try {
    return new URL(raw).origin;
  } catch {
    return new URL(env.NEXT_PUBLIC_APP_URL).origin;
  }
}

/**
 * Encaminha requisições de autenticação para o Neon Auth (Better Auth) no servidor,
 * preservando cabeçalhos `origin` normalizados e todos os cookies `Set-Cookie`.
 */
export async function forwardNeonAuthPost(
  path: string,
  payload: Record<string, unknown>,
  fallbackErrorMessage: string,
  request?: Request,
): Promise<NextResponse> {
  const env = getServerEnv();
  const baseUrl = env.NEON_AUTH_BASE_URL.replace(/\/+$/, "");
  const origin = resolveSafeOrigin(request);

  const upstream = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      origin,
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  const data = (await upstream.json().catch(() => null)) as {
    code?: string;
    message?: string;
    error?: { message?: string };
    user?: { id?: string; email?: string };
  } | null;

  if (!upstream.ok) {
    if (data?.code === "INVALID_ORIGIN") {
      throw new DomainError(
        "FORBIDDEN",
        `Domínio '${origin}' não autorizado no Neon Auth. Adicione-o em Neon Console → Auth → Domains.`,
        403,
      );
    }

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
      response.headers.append("set-cookie", normalizeCookieForAppHost(cookie));
    }
  } else {
    const singleCookie = upstream.headers.get("set-cookie");
    if (singleCookie) {
      response.headers.set("set-cookie", normalizeCookieForAppHost(singleCookie));
    }
  }

  return response;
}
