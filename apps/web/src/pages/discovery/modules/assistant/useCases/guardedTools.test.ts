import { describe, expect, it } from "vitest";
import { notAllowedHereEffect } from "./guardedTools.js";

// Typical test of the refusal a catalogue action gets when a request may not run it (#279 review,
// finding 10): a confirmation's resume allows only reads and data changes, and the sentence must not
// blame the person's mode, since comments and citations are allowed in every mode.

describe("the refusal of an action a request may not run", () => {
  it("says the action cannot run in a confirmation, and that the person sends it in a new request", () => {
    // result verification
    expect(notAllowedHereEffect("comment")).toBe(
      "A ação «comment» não pode ser feita numa confirmação: envie-a num pedido novo.",
    );
  });
});
