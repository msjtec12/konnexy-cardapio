export const TABLES_MODULE = "tables" as const;

export {
  createTableSchema,
  type CreateTableInput,
  type DiningTableDTO,
} from "./domain/schemas";

export {
  tableSessionStatuses,
  openTableSessionSchema,
  assertActiveTableSession,
  type TableSessionStatus,
  type OpenTableSessionInput,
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
  resolveOpenSessionForTable,
} from "./infrastructure/session-repository";
