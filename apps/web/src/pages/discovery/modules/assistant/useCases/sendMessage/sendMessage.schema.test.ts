import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DiscoveryView, viewDtoOf } from "../../../../../../shared/modules/discovery/discovery.js";
import {
  isStandaloneQuestion,
  MAX_ATTACHED_ITEMS,
  parseSendMessageInput,
  TOO_MANY_ATTACHED_ITEMS,
} from "./sendMessage.schema.js";

// Typical tests of what the server refuses in a request's attached items (#279, one request carries
// at most 100 unsent items). The browser shows the sentence the server gives.

function requestWith(itemIds: string[]) {
  return {
    text: "O que há hoje até 30 km?",
    itemIds,
    view: viewDtoOf(DiscoveryView.initial()),
    position: 1,
  };
}

describe("a body that is not an object", () => {
  // The wire carries any JSON value: such a body is refused as a request, with a sentence (HTTP 400),
  // and never throws (HTTP 500).
  it.each([null, "texto", 7, true, []])("is refused, not thrown, for the body %j", (body) => {
    const parsed = parseSendMessageInput(body);

    // result verification
    expect(parsed.success).toBe(false);
  });
});

describe("a request's attached items", () => {
  it("is refused above the limit, with the sentence that names it", () => {
    const parsed = parseSendMessageInput(
      requestWith(Array.from({ length: MAX_ATTACHED_ITEMS + 1 }, () => randomUUID())),
    );

    // result verification
    expect(parsed.success ? undefined : parsed.error.issues[0]?.message).toBe(
      TOO_MANY_ATTACHED_ITEMS,
    );
  });

  it("is accepted at the limit", () => {
    const parsed = parseSendMessageInput(
      requestWith(Array.from({ length: MAX_ATTACHED_ITEMS }, () => randomUUID())),
    );

    // result verification
    expect(parsed.success).toBe(true);
  });
});

describe("the demo guest's standalone question", () => {
  it("accepts only a first message without context or a comment", () => {
    const input = requestWith([]);

    // result verification
    expect(isStandaloneQuestion(input)).toBe(true);
    expect(isStandaloneQuestion({ ...input, position: 2 })).toBe(false);
    expect(isStandaloneQuestion(requestWith([randomUUID()]))).toBe(false);
    expect(
      isStandaloneQuestion({
        position: 1,
        view: input.view,
        comment: { text: "Rever", loteIds: [randomUUID()] },
      }),
    ).toBe(false);
  });
});
