import { describe, expect, it } from "vitest";
import { notAllowedHereEffect } from "./guardedTools.js";

describe("the refusal of an action a request may not run", () => {
  it("says the action cannot run in a confirmation, and that the person sends it in a new request", () => {
    expect(notAllowedHereEffect("comment")).toBe(
      "A ação «comment» não pode ser feita numa confirmação: envie-a num pedido novo.",
    );
  });
});
