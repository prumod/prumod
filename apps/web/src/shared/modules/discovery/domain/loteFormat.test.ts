import { describe, expect, it } from "vitest";
import { lisbonDateTime } from "./lisbon.js";
import { formatCount, formatEuros, plural } from "./loteFormat.js";

describe("the text of the table", () => {
  it.each([
    [41_200_000, "412 000 €"],
    [41_200_050, "412 000,50 €"],
    [150_000, "1 500 €"],
    [99, "0,99 €"],
    [100_000_000, "1 000 000 €"],
    [8_142_413_988_376_796, "81 424 139 883 767,96 €"],
  ])("writes %s cents as «%s»", (cents, text) => {
    // result verification
    expect(formatEuros(cents)).toBe(text);
  });

  it.each([
    [0, "0 lotes"],
    [1, "1 lote"],
    [5, "5 lotes"],
  ])("counts %s with plural() as «%s»", (count, text) => {
    // result verification
    expect(plural(count, "lote", "lotes")).toBe(text);
  });

  it.each([
    [0, "0 lotes"],
    [1, "1 lote"],
    [5, "5 lotes"],
  ])("counts %s lotes as «%s»", (count, text) => {
    // result verification
    expect(formatCount(count)).toBe(text);
  });

  it("shows a deadline on Lisbon's clocks across the daylight-saving change", () => {
    // result verification
    expect(lisbonDateTime(new Date("2026-03-29T00:59:00Z"))).toBe("29/03/2026 00:59");
    expect(lisbonDateTime(new Date("2026-03-29T01:00:00Z"))).toBe("29/03/2026 02:00");
    expect(lisbonDateTime(new Date("2026-12-28T17:00:00Z"))).toBe("28/12/2026 17:00");
  });
});
