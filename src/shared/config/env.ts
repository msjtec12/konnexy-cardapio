import "server-only";
import { z } from "zod";

export const appEnvValues = [
  "development",
  "preview",
  "production",
  "test",
] as const;

export type AppEnv = (typeof appEnvValues)[number];

export const serverEnvSchema = z.object({
  APP_ENV: z.enum(appEnvValues).default("development"),
  NEXT_PUBLIC_APP_NAME: z.string().min(1).default("Konnexy Menu"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z
    .string()
    .min(1)
    .refine(
      (val) => val.startsWith("postgres://") || val.startsWith("postgresql://"),
      "DATABASE_URL deve ser uma connection string PostgreSQL válida",
    ),
  DATABASE_URL_UNPOOLED: z
    .string()
    .min(1)
    .refine(
      (val) => val.startsWith("postgres://") || val.startsWith("postgresql://"),
      "DATABASE_URL_UNPOOLED deve ser uma connection string PostgreSQL válida",
    )
    .optional(),
  NEON_AUTH_BASE_URL: z.string().url(),
  NEON_AUTH_COOKIE_SECRET: z
    .string()
    .min(32, "NEON_AUTH_COOKIE_SECRET deve ter no mínimo 32 caracteres"),
  KONNEXY_TAG_WEBHOOK_SECRET: z
    .string()
    .min(32, "KONNEXY_TAG_WEBHOOK_SECRET deve ter no mínimo 32 caracteres"),
  KONNEXY_TAG_ALLOWED_CLOCK_SKEW_SECONDS: z.coerce
    .number()
    .int()
    .min(30)
    .max(600)
    .default(300),
  MASTER_ADMIN_USER_IDS: z.string().default(""),
  AWS_ENDPOINT_URL_S3: z.string().url().optional(),
  AWS_ACCESS_KEY_ID: z.string().min(1).optional(),
  AWS_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  AWS_REGION: z.string().min(1).default("us-east-1"),
  AWS_S3_BUCKET: z.string().min(1).default("konnexy-menu-media"),
  CRON_SECRET: z.string().min(32).optional(),
  MAINTENANCE_CRON_SECRET: z.string().min(32).optional(),
  PRODUCTION_DATABASE_HOST: z.string().min(1).optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(
  rawEnv: Record<string, string | undefined>,
): ServerEnv {
  const appEnv = rawEnv["APP_ENV"] ?? rawEnv["VERCEL_ENV"];
  const parsed = serverEnvSchema.parse({
    ...rawEnv,
    APP_ENV: appEnv,
    DATABASE_URL: rawEnv["DATABASE_URL"] ?? rawEnv["CARDAPIO_DATABASE_URL"],
    DATABASE_URL_UNPOOLED: rawEnv["DATABASE_URL_UNPOOLED"] ?? rawEnv["CARDAPIO_DATABASE_URL_UNPOOLED"],
    NEON_AUTH_BASE_URL: rawEnv["NEON_AUTH_BASE_URL"] ?? rawEnv["CARDAPIO_NEON_AUTH_BASE_URL"],
    AWS_ACCESS_KEY_ID: rawEnv["AWS_ACCESS_KEY_ID"] || rawEnv["CARDAPIO_AWS_ACCESS_KEY_ID"] || undefined,
    AWS_SECRET_ACCESS_KEY: rawEnv["AWS_SECRET_ACCESS_KEY"] || rawEnv["CARDAPIO_AWS_SECRET_ACCESS_KEY"] || undefined,
    AWS_ENDPOINT_URL_S3: rawEnv["AWS_ENDPOINT_URL_S3"] || rawEnv["CARDAPIO_AWS_ENDPOINT_URL_S3"] || undefined,
  });
  assertPreviewDatabaseIsolation(parsed);
  return parsed;
}

/**
 * Garante que o ambiente Preview nunca utilize acidentalmente o host do banco de Produção.
 */
export function assertPreviewDatabaseIsolation(env: ServerEnv): void {
  if (env.APP_ENV !== "preview") {
    return;
  }
  if (!env.PRODUCTION_DATABASE_HOST) {
    throw new Error("Preview exige PRODUCTION_DATABASE_HOST para validar isolamento.");
  }
  const activeHost = new URL(env.DATABASE_URL).hostname.toLowerCase().replace("-pooler.", ".");
  const prodHost = env.PRODUCTION_DATABASE_HOST.trim().toLowerCase().replace("-pooler.", ".");
  if (activeHost === prodHost) {
    throw new Error(
      "BLOQUEIO DE SEGURANÇA: ambiente 'preview' não pode conectar ao host de banco de produção.",
    );
  }
}

let cachedEnv: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  if (!cachedEnv) {
    cachedEnv = parseServerEnv(process.env);
  }
  return cachedEnv;
}

export function getPublicAppEnv(): AppEnv {
  const raw = process.env["APP_ENV"] ?? process.env["VERCEL_ENV"];
  if (
    raw === "development" ||
    raw === "preview" ||
    raw === "production" ||
    raw === "test"
  ) {
    return raw;
  }
  return "development";
}
