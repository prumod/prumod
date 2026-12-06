import { describe, expect, it } from "vitest";
import { defaultSearch } from "../../domain/discoverySearch.js";
import { discoverySearchSchema } from "./discoverySearch.schema.controller.js";

// The URL is outside input: every value it can hold must fall back to its default, never throw.
const badRanges = [
  "garbage",
  { from: "garbage" },
  { from: "2026-13-45" },
  { from: "9999-99-99" },
  { to: "2026-02-31" },
  { from: "2026-1-1" },
  { from: 5 },
  { from: null },
  { from: ["2026-01-01"] },
  [1, 2],
  null,
  7,
  { from: "9".repeat(100_000) },
  JSON.parse('{"__proto__":{"from":"2026-01-01"}}'),
];

describe("discoverySearchSchema", () => {
  it.each(badRanges)("falls back to no range for the bad publicationDate %j", (bad) => {
    // result verification
    expect(discoverySearchSchema.parse({ publicationDate: bad, sort: "deadline" })).toMatchObject({
      publicationDate: {},
      sort: "deadline",
    });
  });

  it.each(badRanges)("falls back to no range for the bad deadline %j", (bad) => {
    // result verification
    expect(discoverySearchSchema.parse({ deadline: bad, sort: "deadline" })).toMatchObject({
      deadline: {},
      sort: "deadline",
    });
  });

  it.each([
    [{ from: "2026-01-01", to: "x" }, { from: "2026-01-01" }],
    [{ from: "x", to: "2026-01-31" }, { to: "2026-01-31" }],
    [{ from: "2026-01-01", to: "2026-02-31" }, { from: "2026-01-01" }],
  ])("keeps the valid end of the range %j", (range, kept) => {
    // result verification
    const search = discoverySearchSchema.parse({ publicationDate: range, deadline: range });

    expect(search.publicationDate).toEqual(kept);
    expect(search.deadline).toEqual(kept);
  });

  it.each(["abc", 0, -5, 1.5, [30], null, {}, Number.MAX_VALUE, "30", 2001])(
    "falls back to the radius for the bad distanceKm %j",
    (bad) => {
      // result verification
      expect(
        discoverySearchSchema.parse({ distanceKm: bad, sort: "deadline" }).distanceKm,
      ).toBeUndefined();
    },
  );

  it("keeps the longest distance it accepts", () => {
    // result verification
    expect(discoverySearchSchema.parse({ distanceKm: 2000 }).distanceKm).toBe(2000);
  });

  it.each(["abc", ["fechado"], { a: 1 }, [1], null, Array.from({ length: 21 }, () => "aberto")])(
    "falls back to «Aberto» for the bad estado %j",
    (bad) => {
      // result verification
      expect(discoverySearchSchema.parse({ estado: bad }).estado).toEqual(defaultSearch.estado);
    },
  );

  it("falls back to «Aberto» for an estado list of a hundred thousand values", () => {
    // result verification
    const estado = Array.from({ length: 100_000 }, () => "prazoTerminado");

    expect(discoverySearchSchema.parse({ estado }).estado).toEqual(defaultSearch.estado);
  });

  it.each(["abc", 5, null, ["deadline"]])("falls back to the default sort for %j", (bad) => {
    // result verification
    expect(discoverySearchSchema.parse({ sort: bad }).sort).toBe(defaultSearch.sort);
  });

  it("keeps a valid search as it is", () => {
    // result verification
    expect(
      discoverySearchSchema.parse({
        distanceKm: 30,
        publicationDate: { from: "2026-12-02" },
        deadline: { to: "2027-01-31" },
        estado: ["prazoTerminado", "aberto"],
        sort: "deadline",
      }),
    ).toEqual({
      distanceKm: 30,
      publicationDate: { from: "2026-12-02" },
      deadline: { to: "2027-01-31" },
      estado: ["aberto", "prazoTerminado"],
      valor: {},
      entidadeIds: [],
      categorias: [],
      placeIds: [],
      sort: "deadline",
    });
  });

  it("keeps the chosen places, each once, in the order chosen", () => {
    // result verification
    expect(
      discoverySearchSchema.parse({ placeIds: ["1015", "10", "1015", "pais:todo"] }).placeIds,
    ).toEqual(["1015", "10", "pais:todo"]);
  });

  it.each([
    ["a place id with a space", ["10 "]],
    ["a place id with a dash", ["10-1015"]],
    ["a list that is not of text", [1015]],
    ["more places than the filter takes", Array.from({ length: 51 }, (_, index) => `${index}`)],
    ["a value that is not a list", "1015"],
  ])("falls back to no place filter for %s", (_label, placeIds) => {
    // result verification
    expect(discoverySearchSchema.parse({ placeIds, sort: "deadline" }).placeIds).toEqual([]);
  });
});
