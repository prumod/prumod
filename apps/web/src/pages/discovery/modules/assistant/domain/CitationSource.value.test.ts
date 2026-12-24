import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CitationSource } from "./CitationSource.value.js";

describe("the source of a citation", () => {
  it("names the lote only for the obra, in the words the person reads", () => {
    const made = CitationSource.make.result({
      field: "titulo",
      concursoId: randomUUID(),
      anuncioId: randomUUID(),
      loteId: randomUUID(),
    });

    if (made.isOk) throw new Error("A título cannot take a lote.");

    expect(made.error.message).toBe("Só a obra se cita a partir de um lote.");
  });

  it("says that an obra cites from a lote when it has none", () => {
    const made = CitationSource.make.result({
      field: "obra",
      concursoId: randomUUID(),
      anuncioId: randomUUID(),
      loteId: null,
    });

    if (made.isOk) throw new Error("An obra needs a lote.");

    expect(made.error.message).toBe("A obra cita-se a partir de um lote.");
  });
});
