import { describe, expect, it } from "vitest";
import { revertInputSchema } from "./revert.schema.js";

describe("the position Reverter names", () => {
  it("is refused above the Postgres integer range", () => {
    const parsed = revertInputSchema.safeParse({ position: 2_147_483_648 });

    expect(parsed.success).toBe(false);
  });

  it("is accepted at the largest Postgres integer", () => {
    const parsed = revertInputSchema.safeParse({ position: 2_147_483_647 });

    expect(parsed.success).toBe(true);
  });

  it("is refused with a key the schema does not name, such as a message id", () => {
    const parsed = revertInputSchema.safeParse({ position: 1, messageId: "forged" });

    expect(parsed.success).toBe(false);
  });
});
