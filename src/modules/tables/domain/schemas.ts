import { z } from "zod";

export const createTableSchema = z.object({
  code: z
    .string()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, "Código da mesa deve ser alfanumérico"),
  label: z.string().min(1).max(60),
});

export type CreateTableInput = z.infer<typeof createTableSchema>;

export interface DiningTableDTO {
  readonly id: string;
  readonly code: string;
  readonly label: string;
  readonly qrToken: string;
  readonly isActive: boolean;
}
