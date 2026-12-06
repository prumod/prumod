import { describe, expect, it } from "vitest";
import { compareLotesInputSchema } from "./changeView.schema.js";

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
