import { describe, expect, it } from "vitest";
import { revertInputSchema } from "./revert.schema.js";

// Typical tests of what the server accepts as the message Reverter names (#281). A position is a
// Postgres integer, and a body with a key the schema does not name is refused, not stripped.

describe("the position Reverter names", () => {
  it("is refused above the Postgres integer range", () => {
    const parsed = revertInputSchema.safeParse({ position: 2_147_483_648 });

    // result verification
    expect(parsed.success).toBe(false);
  });

  it("is accepted at the largest Postgres integer", () => {
    const parsed = revertInputSchema.safeParse({ position: 2_147_483_647 });

    // result verification
    expect(parsed.success).toBe(true);
  });

  it("is refused with a key the schema does not name, such as a message id", () => {
    const parsed = revertInputSchema.safeParse({ position: 1, messageId: "forged" });

    // result verification
    expect(parsed.success).toBe(false);
  });
});
