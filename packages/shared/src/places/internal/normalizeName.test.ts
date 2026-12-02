import { describe, expect, it } from "vitest";
import { concelhoKey, distritoKey, freguesiaKeys } from "./normalizeName";

describe("name keys", () => {
  it("makes one key of a name written with other case, accents or spacing", () => {
    expect(distritoKey("  Évora ")).toBe("evora");
    expect(distritoKey("CASTELO   BRANCO")).toBe("castelo branco");
    expect(concelhoKey("Albergaria-a-Velha")).toBe("albergaria-a-velha");
  });

  it("drops the «Freguesia de» prefix, and every «União das freguesias de» form that CAOP2025 writes", () => {
    expect(freguesiaKeys("Freguesia de Fermentelos", "Águeda")).toEqual(["fermentelos"]);
    expect(freguesiaKeys("União das freguesias de Recardães e Espinhel", "Águeda")).toEqual([
      "recardaes e espinhel",
    ]);
    expect(freguesiaKeys("União de freguesias do Cadaval e Pêro Moniz", "Cadaval")).toEqual([
      "cadaval e pero moniz",
    ]);
    expect(freguesiaKeys("União das freguesias da Sé e São Lourenço", "Portalegre")).toEqual([
      "se e sao lourenco",
    ]);
  });

  it("offers a second key without a trailing « - concelho», after the key as written", () => {
    expect(freguesiaKeys("Fermentelos - Águeda", "Águeda")).toEqual([
      "fermentelos - agueda",
      "fermentelos",
    ]);
    expect(freguesiaKeys("Fermentelos - Albergaria-a-Velha", "Águeda")).toEqual([
      "fermentelos - albergaria-a-velha",
    ]);
  });
});
