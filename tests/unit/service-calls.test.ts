import { describe, expect, it } from "vitest";
import { assertValidServiceCallTransition } from "@/modules/service-calls";
import { DomainError } from "@/shared/domain/result";

describe("Solicitações de Atendimento — Transições de Estado", () => {
  it("permite fluxo open -> acknowledged -> resolved", () => {
    expect(() =>
      assertValidServiceCallTransition("open", "acknowledged"),
    ).not.toThrow();
    expect(() =>
      assertValidServiceCallTransition("acknowledged", "resolved"),
    ).not.toThrow();
  });

  it("impede reabertura de chamado já encerrado", () => {
    expect(() =>
      assertValidServiceCallTransition("resolved", "acknowledged"),
    ).toThrow(DomainError);
    expect(() =>
      assertValidServiceCallTransition("cancelled", "resolved"),
    ).toThrow(DomainError);
  });
});
