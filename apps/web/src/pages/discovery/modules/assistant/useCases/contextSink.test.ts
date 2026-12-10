import { describe, expect, it } from "vitest";
import { InMemoryContextItemRepositorySpy } from "../repos/contextItem/InMemoryContextItemRepositorySpy.js";
import { sinkOf } from "./contextSink.js";

// Typical test of where a comment or a citation is written (#279 review, finding 10): the assistant's
// items wait for its request's batch, and never reach the repository on their own.

const person = { kind: "person" } as const;
const assistant = { kind: "assistant" } as const;

describe("where a context item is written", () => {
  it("goes to the request's batch when the assistant writes it", () => {
    const batch = { add: async () => undefined };

    // result verification
    expect(
      sinkOf({ actor: assistant, unsent: batch }, new InMemoryContextItemRepositorySpy()),
    ).toBe(batch);
  });

  it("goes to the repository when the person writes it, who has no batch", () => {
    const repository = new InMemoryContextItemRepositorySpy();

    // result verification
    expect(sinkOf({ actor: person }, repository)).toBe(repository);
  });

  it("is refused when the assistant writes it without its request's batch", () => {
    // result verification
    expect(() => sinkOf({ actor: assistant }, new InMemoryContextItemRepositorySpy())).toThrow(
      "The assistant's context items wait for its request's batch.",
    );
  });
});
