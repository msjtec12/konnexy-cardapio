import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerEnv } from "@/shared/config/env";
import { DomainError } from "@/shared/domain/result";
import { handleApiError } from "@/shared/http/error-response";

const signInSchema = z.object({
  email: z.string().email("Informe um e-mail válido"),
  password: z.string().min(8, "Senha deve ter no mínimo 8 caracteres"),
});

export async function POST(request: Request) {
  try {
    const credentials = signInSchema.parse(await request.json());
    const env = getServerEnv();

    const upstream = await fetch(`${env.NEON_AUTH_BASE_URL}/sign-in/email`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(credentials),
      cache: "no-store",
    });

    if (!upstream.ok) {
      throw new DomainError(
        "UNAUTHORIZED",
        "Credenciais inválidas ou serviço de autenticação indisponível",
        401,
      );
    }

    const response = NextResponse.json({ ok: true }, { status: 200 });
    const setCookie = upstream.headers.get("set-cookie");
    if (setCookie) {
      response.headers.set("set-cookie", setCookie);
    }
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
