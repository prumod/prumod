import { describe, expect, it } from "vitest";
import { formatCount, formatEuros, plural } from "./loteFormat.js";

describe("the text of the table", () => {
  it.each([
    [41_200_000, "412 000 €"],
    [41_200_050, "412 000,50 €"],
    [150_000, "1 500 €"],
    [99, "0,99 €"],
    [100_000_000, "1 000 000 €"],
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
});
