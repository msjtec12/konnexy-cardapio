export const TABLES_MODULE = "tables" as const;

export {
  createTableSchema,
  type CreateTableInput,
  type DiningTableDTO,
} from "./domain/schemas";

export {
  listTables,
  createTable,
  resolveActiveTableByQrToken,
  generateTableQrSvg,
} from "./infrastructure/repository";
