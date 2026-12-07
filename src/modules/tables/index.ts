export const TABLES_MODULE = "tables" as const;

export {
  createTableSchema,
  type CreateTableInput,
  type DiningTableDTO,
} from "./domain/schemas";

export {
  tableSessionStatuses,
  openTableSessionSchema,
  claimTableSessionSchema,
  generateTableConfirmationCode,
  verifyTableConfirmationCode,
  assertActiveTableSession,
  type TableSessionStatus,
  type OpenTableSessionInput,
  type ClaimTableSessionInput,
  type TableSessionDTO,
} from "./domain/session";

export {
  listTables,
  createTable,
  resolveActiveTableByQrToken,
  generateTableQrSvg,
} from "./infrastructure/repository";

export {
  openTableSession,
  closeTableSession,
  listOpenTableSessions,
  hasOpenSessionForTable,
  claimTableSession,
} from "./infrastructure/session-repository";
