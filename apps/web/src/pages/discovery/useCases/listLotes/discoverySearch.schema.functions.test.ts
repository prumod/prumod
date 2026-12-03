import { describe, expect, it } from "vitest";
import { defaultSearch } from "../../domain/discoverySearch.js";
import { discoverySearchSchema } from "./discoverySearch.schema.functions.js";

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
  { from: "2026-01-01", to: "x" },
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

  it.each(["abc", 0, -5, 1.5, [30], null, {}, Number.MAX_VALUE, "30"])(
    "falls back to the radius for the bad distanceKm %j",
    (bad) => {
      // result verification
      expect(
        discoverySearchSchema.parse({ distanceKm: bad, sort: "deadline" }).distanceKm,
      ).toBeUndefined();
    },
  );

  it.each(["abc", ["fechado"], { a: 1 }, [1], null])(
    "falls back to «Aberto» for the bad estado %j",
    (bad) => {
      // result verification
      expect(discoverySearchSchema.parse({ estado: bad }).estado).toEqual(defaultSearch.estado);
    },
  );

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
      sort: "deadline",
    });
  });
});
