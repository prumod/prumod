import { describe, expect, test } from "vitest";
import { createActor, initialTransition, transition } from "xstate";
import { DiscoveryView, viewDtoOf } from "../../../shared/modules/discovery/discovery.js";
import {
  MAX_ATTACHED_ITEMS,
  type ConversationMessageView,
} from "../modules/assistant/assistant.js";
import type { SendMessageOutputDto } from "../modules/assistant/useCases/sendMessage/sendMessage.controller.js";
import {
  createAssistantPanelMachine,
  type AssistantPanelRequests,
  type AssistantViewChange,
} from "./assistantPanelMachine.js";

/** A promise the test settles when it chooses. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: Response | Error) => void = () => undefined;

  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });

  return { promise, resolve, reject };
}

const listed = DiscoveryView.initial();
const nearer = DiscoveryView.of({ ...listed.search, distanceKm: 10 }, listed.selection);
const nearest = DiscoveryView.of({ ...listed.search, distanceKm: 5 }, listed.selection);

function message(overrides: Partial<ConversationMessageView> = {}): ConversationMessageView {
  return {
    id: "m1",
    position: 1,
    kind: "request",
    text: "o que há até 10 km?",
    createdAt: "2026-12-21T10:00:00.000Z",
    reply: "Há 3 lotes.",
    outcome: "completed",
    steps: [],
    nextRunPosition: 2,
    ...overrides,
  };
}

function replied(view: DiscoveryView): SendMessageOutputDto {
  return {
    kind: "replied",
    message: message(),
    view: viewDtoOf(view),
    screen: null,
    nextPosition: 2,
    summarizedThrough: null,
    changedData: false,
  };
}

/** Requests the test answers by hand, recording each call. */
function scriptedRequests() {
  const sends = [deferred<SendMessageOutputDto>()];
  const calls: string[] = [];
  const reverts = deferred<{ readonly text: string }>();

  const requests: AssistantPanelRequests = {
    send: (request) => {
      calls.push(`send:${request.text}`);

      return sends[calls.filter((call) => call.startsWith("send")).length - 1]!.promise;
    },
    confirm: (request) => {
      calls.push(`confirm:${[...request.answers.entries()].join(";")}`);

      return new Promise(() => undefined);
    },
    revert: (position) => {
      calls.push(`revert:${position}`);

      return reverts.promise;
    },
    start: () => {
      calls.push("start");

      return new Promise(() => undefined);
    },
  };

  return { requests, calls, send: sends[0]!, reverts };
}

function startPanel(requests: AssistantPanelRequests, demo = false) {
  const actor = createActor(createAssistantPanelMachine(requests), {
    input: { demo, view: listed },
  }).start();

  const shown: AssistantViewChange[] = [];

  actor.on("show", (event) => shown.push(event.result));

  return { actor, shown };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("assistant panel machine", () => {
  test("refuses an empty request without calling the server (pure transition)", () => {
    const machine = createAssistantPanelMachine(scriptedRequests().requests);
    const [start] = initialTransition(machine, { demo: false, view: listed });

    const [next, effects] = transition(machine, start, {
      type: "submit",
      text: "   ",
      position: 1,
      itemIds: [],
    });

    expect(next.value).toBe("idle");
    expect(next.context.notice).toBe("Escreva um pedido antes de enviar.");
    expect(effects).toEqual([]);
  });

  test("refuses a request while the context is loading, or with too many items", () => {
    const { requests, calls } = scriptedRequests();
    const { actor } = startPanel(requests);

    actor.send({ type: "submit", text: "olá", position: 1, itemIds: undefined });
    expect(actor.getSnapshot().context.notice).toBe(
      "O contexto ainda não carregou. Tente de novo.",
    );

    const tooMany = Array.from({ length: MAX_ATTACHED_ITEMS + 1 }, (_, index) => `i${index}`);

    actor.send({ type: "submit", text: "olá", position: 1, itemIds: tooMany });
    expect(actor.getSnapshot().matches("idle")).toBe(true);
    expect(calls).toEqual([]);
  });

  test("shows a reply's view when the person kept the view the request carried", async () => {
    const { requests, send } = scriptedRequests();
    const { actor, shown } = startPanel(requests);

    actor.send({ type: "draft.change", text: "até 10 km" });
    actor.send({ type: "submit", text: " até 10 km ", position: 1, itemIds: [] });

    expect(actor.getSnapshot().matches("sending")).toBe(true);
    expect(actor.getSnapshot().context).toMatchObject({ pendingText: "até 10 km", draft: "" });

    send.resolve(replied(nearer));
    await flush();

    expect(actor.getSnapshot().matches("idle")).toBe(true);
    expect(actor.getSnapshot().context.pendingText).toBeNull();
    expect(shown.map((each) => each.view.search.distanceKm)).toEqual([10]);
  });

  test("offers a reply's view once when the person changed theirs meanwhile", async () => {
    const { requests, send } = scriptedRequests();
    const { actor, shown } = startPanel(requests);

    actor.send({ type: "submit", text: "até 10 km", position: 1, itemIds: [] });
    actor.send({ type: "view.change", view: nearest });
    send.resolve(replied(nearer));
    await flush();

    expect(shown).toEqual([]);
    expect(actor.getSnapshot().context.offered?.view.search.distanceKm).toBe(10);

    actor.send({ type: "offer.take" });
    actor.send({ type: "offer.take" });

    expect(shown).toHaveLength(1);
    expect(actor.getSnapshot().context.offered).toBeNull();
  });

  test("ignores every other request while one is in flight", () => {
    const { requests, calls } = scriptedRequests();
    const { actor } = startPanel(requests);

    const waiting = message({
      steps: [
        {
          id: "s1",
          action: "updateCompanyProfile",
          kind: "data",
          outcome: "awaitingConfirmation",
          effect: "Alterar o nome",
          confirmation: "pending",
          dataChanges: [],
        },
      ],
    });

    actor.send({ type: "ask.new" });
    actor.send({ type: "submit", text: "primeiro", position: 1, itemIds: [] });
    actor.send({ type: "submit", text: "segundo", position: 1, itemIds: [] });
    actor.send({ type: "answer", message: waiting, stepId: "s1", confirmed: true });
    actor.send({ type: "ask.confirm" });
    actor.send({ type: "draft.change", text: "escrito a meio" });

    expect(calls).toEqual(["send:primeiro"]);
    expect(actor.getSnapshot().context).toMatchObject({ asking: null, draft: "" });
  });

  test("gives the text back on a refusal and on a conflict", async () => {
    const refused = scriptedRequests();
    const first = startPanel(refused.requests);

    first.actor.send({ type: "submit", text: "pedido", position: 1, itemIds: [] });
    refused.send.resolve({ kind: "refused", reason: "dailyLimit", message: "Limite diário." });
    await flush();

    expect(first.actor.getSnapshot().context).toMatchObject({
      draft: "pedido",
      notice: "Limite diário.",
    });

    const conflicted = scriptedRequests();
    const second = startPanel(conflicted.requests);

    second.actor.send({ type: "submit", text: "pedido", position: 1, itemIds: [] });
    conflicted.send.reject(new Response(null, { status: 409 }));
    await flush();

    expect(second.actor.getSnapshot().context).toMatchObject({
      draft: "pedido",
      notice: "A conversa foi atualizada por outro pedido. Tente novamente.",
    });
  });

  test("confirms a message's changes once every pending change is answered", () => {
    const { requests, calls } = scriptedRequests();
    const { actor } = startPanel(requests);

    const pending = (id: string) => ({
      id,
      action: "updateCompanyProfile",
      kind: "data" as const,
      outcome: "awaitingConfirmation" as const,
      effect: id,
      confirmation: "pending" as const,
      dataChanges: [],
    });

    const waiting = message({ steps: [pending("s1"), pending("s2")] });

    actor.send({ type: "answer", message: waiting, stepId: "s1", confirmed: true });
    expect(actor.getSnapshot().matches("idle")).toBe(true);

    actor.send({ type: "answer", message: waiting, stepId: "s2", confirmed: false });
    expect(actor.getSnapshot().matches("confirming")).toBe(true);
    expect(calls).toEqual(["confirm:s1,true;s2,false"]);
  });

  test("reverting puts the message's text back and clears what was open", async () => {
    const { requests, calls, reverts } = scriptedRequests();
    const { actor } = startPanel(requests);

    actor.send({ type: "ask.revert", position: 3 });
    actor.send({ type: "ask.confirm" });
    expect(actor.getSnapshot().matches("reverting")).toBe(true);

    reverts.resolve({ text: "o pedido revertido" });
    await flush();

    expect(calls).toEqual(["revert:3"]);
    expect(actor.getSnapshot().context).toMatchObject({
      draft: "o pedido revertido",
      asking: null,
      opened: null,
      offered: null,
    });
  });

  test("a reply that lands after the panel is gone shows nothing", async () => {
    const { requests, send } = scriptedRequests();
    const { actor, shown } = startPanel(requests);

    actor.send({ type: "submit", text: "até 10 km", position: 1, itemIds: [] });
    actor.stop();
    send.resolve(replied(nearer));
    await flush();

    expect(shown).toEqual([]);
  });

  test("a demo keeps its own transcript until it is reset", async () => {
    const { requests, send } = scriptedRequests();
    const { actor } = startPanel(requests, true);

    actor.send({ type: "submit", text: "olá", position: 1, itemIds: [] });
    send.resolve(replied(listed));
    await flush();

    expect(actor.getSnapshot().context.demoMessages).toHaveLength(1);

    actor.send({ type: "demo.reset" });
    expect(actor.getSnapshot().context.demoMessages).toEqual([]);
  });

  test("type-only schemas: the compiler refuses an ill-typed event, the runtime does not", () => {
    const { requests, calls } = scriptedRequests();
    const { actor } = startPanel(requests);

    // @ts-expect-error: «cancel» is not one of the panel's events.
    actor.send({ type: "cancel" });
    expect(actor.getSnapshot().matches("idle")).toBe(true);

    // @ts-expect-error: «submit» needs its position.
    actor.send({ type: "submit", text: "olá", itemIds: [] });

    // `types<T>()` is erased at runtime, so the request leaves without a position.
    expect(actor.getSnapshot().matches("sending")).toBe(true);
    expect(calls).toEqual(["send:olá"]);
  });
});
