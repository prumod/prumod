import { describe, expect, it } from "vitest";
import type {
  ConversationMessageView,
  ConversationStepView,
} from "../modules/assistant/assistant.js";
import { DiscoveryView, viewDtoOf } from "../../../shared/modules/discovery/discovery.js";
import {
  answersToSend,
  attachedItemIds,
  changesWhatIsShown,
  CommentNotSent,
  commentReplyToShow,
  dataKeysOf,
  shownByCommentReply,
  shownByReply,
  staleAfterConfirm,
  staleAfterSend,
  supersededPending,
  tooManyItemsRefusal,
} from "./assistantAnswers.js";
import { contextQueryKey } from "./context/contextList.js";
import {
  AssistantUnavailable,
  ConversationTooLarge,
  DailyRequestLimitReached,
  MAX_ATTACHED_ITEMS,
  TOO_MANY_ATTACHED_ITEMS,
} from "../modules/assistant/assistant.js";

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

describe("the unsent items a request sends", () => {
  it("is none until the list has loaded, so a request never goes without them", () => {
    // result verification
    expect(attachedItemIds(undefined)).toBeUndefined();
  });

  it("leaves out a comment without text, which is not context yet, and keeps the others", () => {
    const items = [
      { id: "comment-with-text", kind: "comment", text: "Ver isto" },
      { id: "comment-without-text", kind: "comment", text: "  " },
      { id: "citation-without-note", kind: "citation", text: "" },
    ];

    // result verification
    expect(attachedItemIds({ items })).toEqual(["comment-with-text", "citation-without-note"]);
  });
});

describe("what a comment's reply shows, or why it was not sent", () => {
  it("shows the reply's view and screen", () => {
    const view = DiscoveryView.initial();

    const shown = shownByCommentReply({
      kind: "replied",
      view: viewDtoOf(view),
      screen: "empresa",
    }).getOrThrow();

    // result verification
    expect(DiscoveryView.same(shown.view, view)).toBe(true);
    expect(shown.screen).toBe("empresa");
  });

  // A refusal reaches the person as the server's own sentence, as a normal send shows it.
  it("says that the daily limit was reached, with the server's sentence", () => {
    const sentence = new DailyRequestLimitReached().message;

    // result verification
    const shown = shownByCommentReply({ kind: "refused", message: sentence });

    expect(shown.isOk ? null : shown.error).toBeInstanceOf(CommentNotSent);
    expect(shown.isOk ? null : shown.error.message).toBe(sentence);
  });

  it("says that the turn is too large, with the server's sentence", () => {
    const sentence = new ConversationTooLarge("A conversa é grande demais; comece uma nova.")
      .message;

    // result verification
    const shown = shownByCommentReply({ kind: "refused", message: sentence });

    expect(shown.isOk ? null : shown.error).toBeInstanceOf(CommentNotSent);
    expect(shown.isOk ? null : shown.error.message).toBe(sentence);
  });

  it("says that the assistant is unavailable, with the server's sentence", () => {
    const sentence = new AssistantUnavailable().message;

    // result verification
    const shown = shownByCommentReply({ kind: "unavailable", message: sentence });

    expect(shown.isOk ? null : shown.error).toBeInstanceOf(CommentNotSent);
    expect(shown.isOk ? null : shown.error.message).toBe(sentence);
  });
});

describe("what a confirmation makes stale", () => {
  it("is the page's data and the unsent list, after a data change applied", () => {
    const message = { steps: [{ ...step("data-1"), outcome: "applied" as const }] };

    // result verification
    expect(staleAfterConfirm(message)).toEqual([
      ["listLotes"],
      ["getConcurso"],
      ["getComparison"],
      ["companyProfile"],
      ["assistantConversation"],
      contextQueryKey,
    ]);
  });

  it("is also the conversation, after a data change applied: its sent items show the changed data", () => {
    const message = { steps: [{ ...step("data-1"), outcome: "applied" as const }] };

    // result verification
    expect(staleAfterConfirm(message)).toContainEqual(["assistantConversation"]);
  });

  it("is still the unsent list, when the answer changed no data: the resumed request may write comments", () => {
    // result verification
    expect(staleAfterConfirm({ steps: [step("data-1", "cancelled")] })).toEqual([contextQueryKey]);
  });
});

describe("what a send makes stale (review E, finding 3)", () => {
  it("makes the data and the conversation stale when the request settled an earlier change", () => {
    expect(staleAfterSend({ kind: "replied", changedData: true })).toEqual([
      ["listLotes"],
      ["getConcurso"],
      ["getComparison"],
      ["companyProfile"],
      ["assistantConversation"],
    ]);
  });

  it("makes nothing stale when the request settled no earlier change", () => {
    expect(staleAfterSend({ kind: "replied", changedData: false })).toEqual([]);
  });

  it.each(["refused", "unavailable"] as const)(
    "makes all of them stale when the request was %s, because it may have settled an earlier change first (review E2, finding 2)",
    (kind) => {
      expect(staleAfterSend({ kind })).toEqual([
        ["listLotes"],
        ["getConcurso"],
        ["getComparison"],
        ["companyProfile"],
        ["assistantConversation"],
        contextQueryKey,
      ]);
    },
  );
});

describe("dataKeysOf (review E2, finding 4)", () => {
  it("keeps the page's data and leaves the conversation and the unsent list to the caller that reads them", () => {
    // result verification
    expect(dataKeysOf(staleAfterSend({ kind: "unavailable" }))).toEqual([
      ["listLotes"],
      ["getConcurso"],
      ["getComparison"],
      ["companyProfile"],
    ]);
  });
});

describe("tooManyItemsRefusal", () => {
  it("refuses a request that would send more unsent items than one request carries, before it is sent", () => {
    // result verification
    expect(tooManyItemsRefusal(MAX_ATTACHED_ITEMS + 1)).toBe(TOO_MANY_ATTACHED_ITEMS);
  });

  it("allows a request at the limit and below it", () => {
    // result verification
    expect(tooManyItemsRefusal(MAX_ATTACHED_ITEMS)).toBeNull();
    expect(tooManyItemsRefusal(0)).toBeNull();
  });
});

describe("shownByReply", () => {
  it("shows the view and the screen the reply ended with", () => {
    const changed = DiscoveryView.withSort(DiscoveryView.initial(), "deadline");

    const shown = shownByReply({ view: viewDtoOf(changed), screen: "empresa" });

    // result verification
    expect(DiscoveryView.same(shown.view, changed)).toBe(true);
    expect(shown.screen).toBe("empresa");
  });
});

describe("commentReplyToShow", () => {
  const sent = DiscoveryView.initial();
  const sorted = DiscoveryView.withSort(sent, "deadline");

  it("shows the reply's view when the person still shows the view the comment was sent with", () => {
    const reply = { view: sorted, screen: null };

    // result verification
    expect(commentReplyToShow(reply, sent, sent)).toBe(reply);
  });

  it("shows nothing when the person changed the view while the comment was sent", () => {
    // result verification
    expect(commentReplyToShow({ view: sorted, screen: null }, sent, sorted)).toBeNull();
  });

  it("shows nothing when the reply changes nothing on the page", () => {
    // result verification
    expect(commentReplyToShow({ view: sent, screen: "descoberta" }, sent, sent)).toBeNull();
  });
});
