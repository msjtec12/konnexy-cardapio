import { z } from "zod";
import { DomainError } from "@/shared/domain/result";

const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Cor deve estar no formato hexadecimal #RRGGBB");

const safeHttpsUrlSchema = z
  .string()
  .url("URL inválida")
  .refine(
    (url) => url.startsWith("https://"),
    "Apenas URLs HTTPS são permitidas",
  );

export const layoutModes = ["compact", "photographic"] as const;
export type LayoutMode = (typeof layoutModes)[number];

export const tenantThemeInputSchema = z.object({
  logoUrl: safeHttpsUrlSchema.nullable().optional(),
  bannerUrl: safeHttpsUrlSchema.nullable().optional(),
  primaryColor: hexColorSchema,
  primaryForegroundColor: hexColorSchema,
  accentColor: hexColorSchema,
  surfaceColor: hexColorSchema,
  textColor: hexColorSchema,
  layoutMode: z.enum(layoutModes).default("photographic"),
});

export type TenantThemeInput = z.infer<typeof tenantThemeInputSchema>;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.slice(1);
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (channel: number): number => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
  );
}

/**
 * Calcula a razão de contraste WCAG 2.1 entre duas cores hexadecimais (#RRGGBB).
 * Retorna um valor entre 1.0 e 21.0.
 */
export function calculateContrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexToRgb(hexA));
  const lumB = relativeLuminance(hexToRgb(hexB));
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export const WCAG_AA_NORMAL_TEXT_RATIO = 4.5;

export function assertThemeWcagAAContrast(
  theme: Pick<
    TenantThemeInput,
    | "primaryColor"
    | "primaryForegroundColor"
    | "accentColor"
    | "surfaceColor"
    | "textColor"
  >,
): void {
  const primaryContrast = calculateContrastRatio(
    theme.primaryColor,
    theme.primaryForegroundColor,
  );
  if (primaryContrast < WCAG_AA_NORMAL_TEXT_RATIO) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `Contraste insuficiente entre cor primária e texto sobre primária (${primaryContrast}:1; mínimo WCAG AA é 4.5:1)`,
      400,
    );
  }

  const surfaceContrast = calculateContrastRatio(
    theme.surfaceColor,
    theme.textColor,
  );
  if (surfaceContrast < WCAG_AA_NORMAL_TEXT_RATIO) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `Contraste insuficiente entre fundo e texto principal (${surfaceContrast}:1; mínimo WCAG AA é 4.5:1)`,
      400,
    );
  }
}
