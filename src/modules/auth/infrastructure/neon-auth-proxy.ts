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
  const configuredOrigin = new URL(getServerEnv().NEXT_PUBLIC_APP_URL).origin;
  const requestOrigin = request ? new URL(request.url).origin : configuredOrigin;
  const origin = request?.headers.get("origin");
  if (requestOrigin !== configuredOrigin) {
    throw new DomainError("FORBIDDEN", "Domínio da aplicação não autorizado", 403);
  }
  if (origin !== null && origin !== undefined && origin !== requestOrigin && origin !== requestOrigin + "/") {
    throw new DomainError("FORBIDDEN", "Origem da requisição não autorizada", 403);
  }
  if (request?.headers.get("sec-fetch-site") === "cross-site") {
    throw new DomainError("FORBIDDEN", "Requisição entre sites não autorizada", 403);
  }
  return requestOrigin;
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
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });

  const data = (await upstream.json().catch(() => null)) as {
    token?: string | null;
    code?: string;
    message?: string;
    error?: { message?: string };
    user?: { id?: string; email?: string };
  } | null;

  if (!upstream.ok) {
    if (upstream.status === 429) {
      throw new DomainError("VALIDATION_ERROR", "Limite de tentativas atingido. Tente novamente mais tarde.", 429);
    }
    if (upstream.status === 403) {
      throw new DomainError("FORBIDDEN", "Requisição não autorizada", 403);
    }
    if (upstream.status >= 500) {
      throw new DomainError("INTERNAL_ERROR", "Serviço de autenticação temporariamente indisponível", 503);
    }
    if (data?.code === "INVALID_ORIGIN") {
      throw new DomainError(
        "FORBIDDEN",
        "Domínio não autorizado no serviço de autenticação",
        403,
      );
    }

    const upstreamMsg = fallbackErrorMessage;
    throw new DomainError(
      upstream.status === 400 ? "VALIDATION_ERROR" : "UNAUTHORIZED",
      upstreamMsg,
      upstream.status === 400 ? 400 : 401,
    );
  }

  const response = NextResponse.json(
    {
      ok: true,
      ...(path === "/sign-up/email" ? { sessionCreated: Boolean(data?.token && upstream.headers.has("set-cookie")) } : {}),
      ...(data?.user?.id ? { userId: data.user.id } : {}),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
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
