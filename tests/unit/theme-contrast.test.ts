import { describe, expect, it } from "vitest";
import {
  assertThemeWcagAAContrast,
  calculateContrastRatio,
} from "@/modules/tenancy";
import { DomainError } from "@/shared/domain/result";

describe("Personalização Visual e Contraste WCAG 2.1 AA", () => {
  it("calcula corretamente contraste máximo entre preto e branco (21:1)", () => {
    expect(calculateContrastRatio("#000000", "#ffffff")).toBe(21);
  });

  it("aprova tema com contraste >= 4.5:1", () => {
    expect(() =>
      assertThemeWcagAAContrast({
        primaryColor: "#0f172a",
        primaryForegroundColor: "#f8fafc",
        accentColor: "#b45309",
        surfaceColor: "#ffffff",
        textColor: "#0f172a",
      }),
    ).not.toThrow();
  });

  it("rejeita tema com baixo contraste entre texto e fundo", () => {
    expect(() =>
      assertThemeWcagAAContrast({
        primaryColor: "#e2e8f0",
        primaryForegroundColor: "#ffffff",
        accentColor: "#b45309",
        surfaceColor: "#ffffff",
        textColor: "#0f172a",
      }),
    ).toThrow(DomainError);
  });
});
