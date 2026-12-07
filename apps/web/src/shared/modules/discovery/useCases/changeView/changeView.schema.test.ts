import { describe, expect, it } from "vitest";
import {
  compareLotesInputSchema,
  selectLotesInputSchema,
  setFiltersInputSchema,
} from "./changeView.schema.js";

describe("compareLotesInputSchema", () => {
  it("refuses a lote id that is not a uuid, before any read of the database", () => {
    // result verification
    expect(compareLotesInputSchema.safeParse({ loteIds: ["não-é-uuid"] }).success).toBe(false);
  });

  it("accepts any number of uuid lote ids, so the size is judged by LoteComparison", () => {
    // result verification
    const five = Array.from({ length: 5 }, () => crypto.randomUUID());

    expect(compareLotesInputSchema.safeParse({ loteIds: five }).success).toBe(true);
  });
});

describe("setFiltersInputSchema", () => {
  it.each(["2026-13-45", "2026-02-30", "2026-00-10", "26-01-01"])(
    "refuses the date «%s», which is no calendar day, so that no listing reads it",
    (date) => {
      // result verification
      expect(setFiltersInputSchema.safeParse({ publicationDate: { from: date } }).success).toBe(
        false,
      );
      expect(setFiltersInputSchema.safeParse({ deadline: { to: date } }).success).toBe(false);
    },
  );

  it.each(["0000-01-01", "0001-06-15", "1899-12-31", "9999-01-01", "9999-12-31"])(
    "refuses the date «%s», outside the years 1900 to 9998 that the listing and the database both read",
    (date) => {
      // result verification
      expect(setFiltersInputSchema.safeParse({ publicationDate: { from: date } }).success).toBe(
        false,
      );
      expect(setFiltersInputSchema.safeParse({ deadline: { to: date } }).success).toBe(false);
    },
  );

  it.each(["1900-01-01", "2026-12-02", "9998-12-31"])(
    "accepts the date «%s», inside the years 1900 to 9998",
    (date) => {
      // result verification
      expect(setFiltersInputSchema.safeParse({ publicationDate: { from: date } }).success).toBe(
        true,
      );
    },
  );

  it("accepts a real calendar day, the 29th of February of a leap year included", () => {
    // result verification
    expect(
      setFiltersInputSchema.safeParse({ publicationDate: { from: "2028-02-29" } }).success,
    ).toBe(true);
  });
});

describe("selectLotesInputSchema", () => {
  it("refuses an id that is not a uuid, and more ids than the selection may hold", () => {
    const ids = Array.from({ length: 1_001 }, () => crypto.randomUUID());

    // result verification
    expect(selectLotesInputSchema.safeParse({ loteIds: ["x"], mode: "add" }).success).toBe(false);
    expect(selectLotesInputSchema.safeParse({ loteIds: ids, mode: "add" }).success).toBe(false);
    expect(
      selectLotesInputSchema.safeParse({ loteIds: ids.slice(0, 5), mode: "add" }).success,
    ).toBe(true);
  });
});
