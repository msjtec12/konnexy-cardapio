import { randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { DomainError } from "@/shared/domain/result";

export const tableSessionStatuses = ["open", "closed", "expired"] as const;
export type TableSessionStatus = (typeof tableSessionStatuses)[number];

export const openTableSessionSchema = z
  .object({
    tableId: z.string().uuid("ID de mesa inválido"),
    ttlMinutes: z.number().int().min(15).max(480).default(180),
  })
  .strict();

export type OpenTableSessionInput = z.infer<typeof openTableSessionSchema>;

export const claimTableSessionSchema = z
  .object({
    tenantSlug: z.string().min(2).max(64),
    qrToken: z.string().min(8).max(128),
    confirmationCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Código de confirmação da mesa deve ter 6 dígitos"),
  })
  .strict();

export type ClaimTableSessionInput = z.infer<typeof claimTableSessionSchema>;

export interface TableSessionDTO {
  readonly id: string;
  readonly tableId: string;
  readonly tableCode: string;
  readonly tableLabel: string;
  readonly sessionToken: string;
  readonly confirmationCode: string;
  readonly status: TableSessionStatus;
  readonly openedAt: string;
  readonly expiresAt: string;
  readonly closedAt: string | null;
}

export function generateTableConfirmationCode(): string {
  return String(randomInt(100_000, 1_000_000));
}

export function verifyTableConfirmationCode(
  expected: string,
  provided: string,
): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided.trim(), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Valida se uma sessão de mesa está autorizada para enviar pedidos e chamados.
 * Bloqueia sessões encerradas, expiradas ou pertencentes a outra mesa/tenant.
 */
export function assertActiveTableSession(params: {
  session: {
    id: string;
    tenantId: string;
    tableId: string;
    status: TableSessionStatus;
    expiresAt: Date;
  } | null;
  expectedTenantId: string;
  expectedTableId: string;
  now?: Date;
}): void {
  const { session, expectedTenantId, expectedTableId, now = new Date() } = params;

  if (!session) {
    throw new DomainError(
      "FORBIDDEN",
      "Mesa sem sessão de atendimento aberta. Solicite a um funcionário para abrir a mesa.",
      403,
    );
  }

  if (
    session.tenantId !== expectedTenantId ||
    session.tableId !== expectedTableId
  ) {
    throw new DomainError(
      "TENANT_MISMATCH",
      "Sessão de atendimento não pertence a esta mesa ou estabelecimento.",
      403,
    );
  }

  if (session.status === "closed") {
    throw new DomainError(
      "FORBIDDEN",
      "Sessão de atendimento desta mesa foi encerrada.",
      403,
    );
  }

  if (session.status === "expired" || session.expiresAt.getTime() <= now.getTime()) {
    throw new DomainError(
      "FORBIDDEN",
      "Sessão de atendimento expirada. Solicite a renovação a um funcionário.",
      403,
    );
  }
}
