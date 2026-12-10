export type DomainErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "TENANT_MISMATCH"
  | "TENANT_SUSPENDED"
  | "NOT_FOUND"
  | "CONFLICT"
  | "VALIDATION_ERROR"
  | "IDEMPOTENCY_CONFLICT"
  | "INVALID_CONTRACT_SIGNATURE"
  | "CONTRACT_REPLAY_DETECTED"
  | "INTERNAL_ERROR";

export class DomainError extends Error {
  public readonly code: DomainErrorCode;
  public readonly httpStatus: number;

  public constructor(
    code: DomainErrorCode,
    message: string,
    httpStatus = 400,
  ) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}
