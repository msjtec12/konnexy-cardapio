import { DomainError } from "@/shared/domain/result";

export const MAX_PUBLIC_JSON_BODY_BYTES = 32_768;

/**
 * Lê e valida o tamanho máximo do corpo JSON antes do parse (proteção OWASP API4).
 */
export async function readBoundedJsonBody<T>(
  request: Request,
  maxBytes = MAX_PUBLIC_JSON_BODY_BYTES,
): Promise<T> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const parsedLength = Number(contentLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      throw new DomainError(
        "VALIDATION_ERROR",
        `Payload excede o limite permitido de ${maxBytes} bytes`,
        413,
      );
    }
  }

  const rawText = await request.text();
  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `Payload excede o limite permitido de ${maxBytes} bytes`,
      413,
    );
  }

  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new DomainError("VALIDATION_ERROR", "JSON malformado na requisição", 400);
  }
}
