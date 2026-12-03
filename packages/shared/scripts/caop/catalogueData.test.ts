import { describe, expect, it } from "vitest";
import { buildCatalogueData, serializeCatalogueData } from "./catalogueData.ts";
import type { RawCaop } from "./catalogueData.ts";

const sources = [{ url: "https://example.test/caop.zip", sha256: "abc" }];

function raw(): RawCaop {
  return {
    distritos: [
      { code: "02", name: "Beja" },
      { code: "01", name: "Aveiro" },
    ],
    concelhos: [
      { code: "0102", name: "Albergaria-a-Velha", region: null, latitude: 40.69, longitude: -8.48 },
      { code: "0201", name: "Aljustrel", region: null, latitude: 37.88, longitude: -8.16 },
      { code: "4801", name: "Lajes das Flores", region: "RAA", latitude: 39.38, longitude: -31.18 },
      { code: "4201", name: "Lagoa", region: "RAA", latitude: 37.75, longitude: -25.55 },
      { code: "3201", name: "Porto Santo", region: "RAM", latitude: 33.06, longitude: -16.34 },
    ],
    freguesias: [
      { code: "010201", name: "Alquerubim", latitude: 40.7, longitude: -8.5 },
      { code: "480101", name: "Fajã Grande", latitude: 39.45, longitude: -31.25 },
    ],
  };
}

describe("building the catalogue data", () => {
  it("puts a Continente concelho under the distrito that its code starts with", () => {
    const data = buildCatalogueData(raw(), sources);

    expect(data.concelhos.find((concelho) => concelho.code === "0201")?.distrito).toBe("02");
  });

  it("puts every Açores concelho under one distrito «RAA», whatever its island, and every Madeira concelho under «RAM»", () => {
    const data = buildCatalogueData(raw(), sources);

    const distritoOf = (code: string) =>
      data.concelhos.find((concelho) => concelho.code === code)?.distrito;

    expect(distritoOf("4801")).toBe("RAA");
    expect(distritoOf("4201")).toBe("RAA");
    expect(distritoOf("3201")).toBe("RAM");
  });

  it("lists the distritos of Continente by code, then the two regions with the names an anúncio writes", () => {
    const data = buildCatalogueData(raw(), sources);

    expect(data.distritos).toEqual([
      { code: "01", name: "Aveiro" },
      { code: "02", name: "Beja" },
      { code: "RAA", name: "Região Autónoma dos Açores" },
      { code: "RAM", name: "Região Autónoma da Madeira" },
    ]);
  });

  it("puts a freguesia under the concelho that its code starts with", () => {
    const data = buildCatalogueData(raw(), sources);

    expect(data.freguesias.map((freguesia) => [freguesia.code, freguesia.concelho])).toEqual([
      ["010201", "0102"],
      ["480101", "4801"],
    ]);
  });

  it("sorts concelhos and freguesias by code, so the same input gives the same output", () => {
    const data = buildCatalogueData(raw(), sources);

    expect(data.concelhos.map((concelho) => concelho.code)).toEqual([
      "0102",
      "0201",
      "3201",
      "4201",
      "4801",
    ]);
  });

  it("rounds a point to 5 decimal degrees, about a metre", () => {
    const input = raw();

    input.freguesias = [
      { code: "010201", name: "Alquerubim", latitude: 40.7000049, longitude: -8.4999951 },
    ];

    expect(buildCatalogueData(input, sources).freguesias[0]).toMatchObject({
      latitude: 40.7,
      longitude: -8.5,
    });
  });

  it("carries the DGT CC BY 4.0 notice, the statement of changes and the sources", () => {
    const data = buildCatalogueData(raw(), sources);

    expect(data.edition).toBe("CAOP2025");
    expect(data.attribution.text).toBe("© DGT, CAOP2025 (CC BY 4.0)");
    expect(data.attribution.licence).toBe("CC BY 4.0");
    expect(data.attribution.licenceUrl).toBe("https://creativecommons.org/licenses/by/4.0/");
    expect(data.attribution.source).toContain("Direção-Geral do Território");
    expect(data.attribution.changes).toContain("representative point");
    expect(data.sources).toEqual(sources);
  });

  it("refuses a Continente concelho whose distrito CAOP does not list", () => {
    const input = raw();

    input.concelhos.push({
      code: "9901",
      name: "Nowhere",
      region: null,
      latitude: 0,
      longitude: 0,
    });

    expect(() => buildCatalogueData(input, sources)).toThrow(/9901/);
  });

  it("refuses a freguesia whose concelho CAOP does not list", () => {
    const input = raw();

    input.freguesias.push({ code: "770101", name: "Nowhere", latitude: 0, longitude: 0 });

    expect(() => buildCatalogueData(input, sources)).toThrow(/770101/);
  });

  it("refuses two places with one code", () => {
    const input = raw();

    input.concelhos.push({ code: "0102", name: "Again", region: null, latitude: 0, longitude: 0 });

    expect(() => buildCatalogueData(input, sources)).toThrow(/0102/);
  });
});

describe("writing the catalogue data", () => {
  it("writes valid JSON that reads back as the same data", () => {
    const data = buildCatalogueData(raw(), sources);

    expect(JSON.parse(serializeCatalogueData(data))).toEqual(data);
  });

  it("writes one place per line, so a change to one place is a one-line diff", () => {
    const text = serializeCatalogueData(buildCatalogueData(raw(), sources));
    const lines = text.split("\n");

    expect(lines.filter((line) => line.includes('"code":"0102"'))).toHaveLength(1);
    expect(lines.filter((line) => line.includes('"code":"010201"'))).toHaveLength(1);
    expect(text.endsWith("}\n")).toBe(true);
  });
});
