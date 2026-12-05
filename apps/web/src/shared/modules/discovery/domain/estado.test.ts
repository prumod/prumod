import { describe, expect, it } from "vitest";
import { estadoOf } from "./estado.js";

const deadline = new Date("2026-12-14T17:00:00Z");
const flags = { intencaoCancelamento: false };

describe("estadoOf", () => {
  it.each([
    [new Date("2026-12-14T16:59:59Z"), "aberto"],
    [new Date("2026-12-14T17:00:00Z"), "prazoTerminado"],
    [new Date("2026-12-15T10:00:00Z"), "prazoTerminado"],
  ])("a concurso with a deadline on 14/12/2026 17:00 is, at %s, %s", (now, estado) => {
    // result verification
    expect(estadoOf({ deadline, ...flags }, now)).toBe(estado);
  });

  it("is «Prazo não indicado» without a deadline", () => {
    // result verification
    expect(estadoOf({ deadline: null, ...flags }, new Date())).toBe("prazoNaoIndicado");
  });

  it("puts the intenção de cancelamento before the deadline", () => {
    // result verification
    expect(
      estadoOf({ deadline, intencaoCancelamento: true }, new Date("2026-12-01T00:00:00Z")),
    ).toBe("intencaoCancelamento");
    expect(estadoOf({ deadline: null, intencaoCancelamento: true }, new Date())).toBe(
      "intencaoCancelamento",
    );
  });
});
