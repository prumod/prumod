import { describe, expect, it } from "vitest";
import { resolveEntidades } from "./filterNames.js";

// Typical tests of the words of a refusal that the model reads and repeats to the person:
// GLOSSARY.md writes «entidade adjudicante», and avoids «entidade» alone.

describe("resolveEntidades", () => {
  it("says there are no entidades adjudicantes offered when the filters leave none", () => {
    const refused = resolveEntidades(["Município de Pombal"], []);

    // result verification
    expect(refused).toMatchObject({
      refusal: {
        reason: "invalidInput",
        effect: expect.stringContaining("Não há entidades adjudicantes oferecidas"),
      },
    });
  });

  it("lists the entidades adjudicantes offered when the name is none of them", () => {
    const refused = resolveEntidades(
      ["Município de Pombal"],
      [{ id: "e1", designacao: "Município de Leiria", lotes: 2 }],
    );

    // result verification
    expect(refused).toMatchObject({
      refusal: {
        effect: expect.stringContaining("Entidades adjudicantes oferecidas: Município de Leiria."),
      },
    });
  });
});
