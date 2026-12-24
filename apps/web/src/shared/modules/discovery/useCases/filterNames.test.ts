import { describe, expect, it } from "vitest";
import { filterNameRefusal, resolveEntidades } from "./filterNames.js";

function refusalOf(result: ReturnType<typeof resolveEntidades>) {
  if (result.isOk) throw new Error("The entidade name was accepted.");

  return filterNameRefusal(result.error);
}

describe("resolveEntidades", () => {
  it("says there are no entidades adjudicantes offered when the filters leave none", () => {
    const refused = resolveEntidades(["Município de Pombal"], []);

    expect(refused.isOk).toBe(false);
    expect(refusalOf(refused)).toMatchObject({
      reason: "invalidInput",
      effect: expect.stringContaining("Não há entidades adjudicantes oferecidas"),
    });
  });

  it("lists the entidades adjudicantes offered when the name is none of them", () => {
    const refused = resolveEntidades(
      ["Município de Pombal"],
      [{ id: "e1", designacao: "Município de Leiria", lotes: 2 }],
    );

    expect(refused.isOk).toBe(false);
    expect(refusalOf(refused)).toMatchObject({
      effect: expect.stringContaining("Entidades adjudicantes oferecidas: Município de Leiria."),
    });
  });
});
