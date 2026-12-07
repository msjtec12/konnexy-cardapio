import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { DomainError } from "@/shared/domain/result";

/**
 * Converte erros de domínio e validação em respostas HTTP padronizadas
 * sem vazar stack traces, SQL ou segredos para o cliente.
 */
export function handleApiError(error: unknown): NextResponse {
  if (error instanceof DomainError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
        },
      },
      { status: error.httpStatus },
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: error.issues[0]?.message ?? "Dados de entrada inválidos",
        },
      },
      { status: 400 },
    );
  }

  console.error("[konnexy-menu] Erro interno não tratado:", error);
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "Erro interno ao processar a solicitação",
      },
    },
    { status: 500 },
  );
}
