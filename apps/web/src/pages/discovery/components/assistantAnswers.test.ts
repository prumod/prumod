import { describe, expect, it } from "vitest";
import type {
  ConversationMessageView,
  ConversationStepView,
} from "../modules/assistant/assistant.js";
import { DiscoveryView } from "../../../shared/modules/discovery/discovery.js";
import { answersToSend, changesWhatIsShown, supersededPending } from "./assistantAnswers.js";

// Typical tests of what the assistant panel does with the pending data changes it shows (#280).

function step(id: string, confirmation?: ConversationStepView["confirmation"]) {
  return {
    id,
    action: "updateCompanyProfile",
    kind: "data",
    outcome: "awaitingConfirmation",
    effect: "Vai mudar o nome.",
    confirmation,
    dataChanges: [],
  } satisfies ConversationStepView;
}

function message(id: string, steps: readonly ConversationStepView[]) {
  return {
    id,
    position: 1,
    kind: "request",
    text: "muda o nome",
    createdAt: "2026-12-02T10:00:00.000Z",
    reply: "Confirmar?",
    outcome: "awaitingConfirmation",
    steps,
    nextRunPosition: 2,
  } satisfies ConversationMessageView;
}

describe("a new message supersedes the pending changes before it", () => {
  it("marks each pending step «Não confirmada” and leaves the others as they are", () => {
    const messages = [
      message("m1", [step("a", "pending"), step("b", "confirmed"), step("c")]),
      message("m2", [step("d", "cancelled")]),
    ];

    // result verification
    expect(
      supersededPending(messages).map((each) => each.steps.map((each) => each.confirmation)),
    ).toEqual([["naoConfirmada", "confirmed", undefined], ["cancelled"]]);
  });

  it("returns the same messages when nothing is pending", () => {
    const messages = [message("m1", [step("a", "confirmed")])];

    // result verification
    expect(supersededPending(messages)).toBe(messages);
  });
});

describe("the answers a confirmation sends", () => {
  it("are the message's pending steps in order, each with its answer", () => {
    const pending = message("m2", [step("a", "pending"), step("b", "pending")]);

    // result verification
    expect(
      answersToSend(
        pending,
        new Map([
          ["b", false],
          ["a", true],
        ]),
      ),
    ).toEqual([
      { stepId: "a", confirmed: true },
      { stepId: "b", confirmed: false },
    ]);
  });

  it("leave out an answer to a step of another message", () => {
    const pending = message("m2", [step("c", "pending")]);

    // result verification: «a» was answered before a new message superseded it
    expect(
      answersToSend(
        pending,
        new Map([
          ["a", true],
          ["c", true],
        ]),
      ),
    ).toEqual([{ stepId: "c", confirmed: true }]);
  });
});

describe("changesWhatIsShown", () => {
  const sent = DiscoveryView.initial();

  it("is false for a reply with the same view that opens no screen, or the discovery that is already shown", () => {
    // result verification
    expect(changesWhatIsShown({ view: sent, screen: null }, sent)).toBe(false);
    expect(changesWhatIsShown({ view: sent, screen: "descoberta" }, sent)).toBe(false);
  });

  it("is true for a reply that changes the view, or opens the company's screen", () => {
    // result verification
    expect(
      changesWhatIsShown({ view: DiscoveryView.withSort(sent, "deadline"), screen: null }, sent),
    ).toBe(true);
    expect(changesWhatIsShown({ view: sent, screen: "empresa" }, sent)).toBe(true);
  });
});
