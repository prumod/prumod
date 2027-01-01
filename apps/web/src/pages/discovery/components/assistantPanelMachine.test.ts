import { describe, expect, it, vi } from "vitest";
import { createActor, initialTransition, transition, waitFor } from "xstate";
import {
  DiscoveryView,
  viewDtoOf,
  type DiscoveryViewDto,
} from "../../../shared/modules/discovery/discovery.js";
import {
  MAX_ATTACHED_ITEMS,
  TOO_MANY_ATTACHED_ITEMS,
  type ConversationMessageView,
} from "../modules/assistant/assistant.js";
import type { SendMessageOutputDto } from "../modules/assistant/useCases/sendMessage/sendMessage.controller.js";
import { createAssistantPanelMachine, type AssistantViewChange } from "./assistantPanelMachine.js";
import type { AssistantPanelRequests } from "./assistantPanelRequests.js";

const BASE_VIEW = DiscoveryView.initial();
const CHANGED_VIEW = DiscoveryView.withSort(BASE_VIEW, "deadline");

const OTHER_VIEW = DiscoveryView.of(
  { ...viewDtoOf(BASE_VIEW).search, distanceKm: 60 },
  viewDtoOf(BASE_VIEW).selection,
);

function messageView(overrides: Partial<ConversationMessageView> = {}): ConversationMessageView {
  return {
    id: "msg-1",
    position: 1,
    kind: "request",
    text: "o que há hoje?",
    createdAt: "2026-12-26T10:00:00.000Z",
    reply: "Aqui estão os concursos.",
    outcome: "completed",
    steps: [],
    nextRunPosition: 2,
    ...overrides,
  };
}

function replied(
  view: DiscoveryViewDto = viewDtoOf(BASE_VIEW),
  message: ConversationMessageView = messageView(),
): SendMessageOutputDto {
  return {
    kind: "replied",
    message,
    view,
    screen: null,
    nextPosition: 2,
    summarizedThrough: null,
    changedData: false,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;

  const promise = new Promise<T>((res) => {
    resolve = res;
  });

  return { promise, resolve };
}

function fakeRequests(overrides: Partial<AssistantPanelRequests> = {}): AssistantPanelRequests {
  return {
    send: vi.fn(async () => replied()),
    confirm: vi.fn(async () => ({
      message: messageView(),
      view: viewDtoOf(BASE_VIEW),
      screen: null,
      nextPosition: 2,
      summarizedThrough: null,
    })),
    revert: vi.fn(async () => ({ text: "pedido anterior" })),
    start: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe("assistantPanelMachine", () => {
  it("validates blank, unloaded context, and too many attached items in pure transitions", () => {
    const machine = createAssistantPanelMachine(fakeRequests());
    const [initial] = initialTransition(machine, { demo: false, view: BASE_VIEW });

    const [blank] = transition(machine, initial, {
      type: "submit",
      text: "   ",
      position: 1,
      itemIds: [],
    });

    expect(blank.value).toBe("idle");
    expect(blank.context.notice).toBe("Escreva um pedido antes de enviar.");

    const [unloaded] = transition(machine, initial, {
      type: "submit",
      text: "olá",
      position: 1,
      itemIds: undefined,
    });

    expect(unloaded.value).toBe("idle");
    expect(unloaded.context.notice).toBe("O contexto ainda não carregou. Tente de novo.");

    const [tooMany] = transition(machine, initial, {
      type: "submit",
      text: "olá",
      position: 1,
      itemIds: Array.from({ length: MAX_ATTACHED_ITEMS + 1 }, (_, index) => `item-${index}`),
    });

    expect(tooMany.value).toBe("idle");
    expect(tooMany.context.notice).toBe(TOO_MANY_ATTACHED_ITEMS);
  });

  it("emits show when the reply changes the view and the user stayed on the sent view", async () => {
    const requests = fakeRequests({
      send: vi.fn(async () => replied(viewDtoOf(CHANGED_VIEW))),
    });

    const actor = createActor(createAssistantPanelMachine(requests), {
      input: { demo: false, view: BASE_VIEW },
    });

    const shown: AssistantViewChange[] = [];

    actor.on("show", (event) => {
      shown.push(event.result);
    });
    actor.start();

    actor.send({ type: "submit", text: "até 30 km", position: 1, itemIds: [] });

    await waitFor(actor, (snapshot) => snapshot.matches("idle"));

    expect(shown).toHaveLength(1);
    expect(DiscoveryView.same(shown[0]!.view, CHANGED_VIEW)).toBe(true);
    expect(actor.getSnapshot().context.offered).toBeNull();
  });

  it("offers the reply view when the user changed view mid-flight and takes the offer once", async () => {
    const pending = deferred<SendMessageOutputDto>();

    const requests = fakeRequests({
      send: vi.fn(() => pending.promise),
    });

    const actor = createActor(createAssistantPanelMachine(requests), {
      input: { demo: false, view: BASE_VIEW },
    });

    const shown: AssistantViewChange[] = [];

    actor.on("show", (event) => {
      shown.push(event.result);
    });
    actor.start();

    actor.send({ type: "submit", text: "até 30 km", position: 1, itemIds: [] });
    actor.send({ type: "view.change", view: OTHER_VIEW });
    pending.resolve(replied(viewDtoOf(CHANGED_VIEW)));

    await waitFor(actor, (snapshot) => snapshot.matches("idle"));

    expect(shown).toHaveLength(0);
    expect(actor.getSnapshot().context.offered).not.toBeNull();

    actor.send({ type: "offer.take" });
    actor.send({ type: "offer.take" });

    expect(shown).toHaveLength(1);
    expect(DiscoveryView.same(shown[0]!.view, CHANGED_VIEW)).toBe(true);
    expect(actor.getSnapshot().context.offered).toBeNull();
  });

  it("closes an open asking dialog on submit and ignores revert confirmation while busy", async () => {
    const pending = deferred<SendMessageOutputDto>();
    const revert = vi.fn(async () => ({ text: "reverted" }));

    const requests = fakeRequests({
      send: vi.fn(() => pending.promise),
      revert,
    });

    const actor = createActor(createAssistantPanelMachine(requests), {
      input: { demo: false, view: BASE_VIEW },
    }).start();

    actor.send({ type: "revert.ask", message: messageView() });
    expect(actor.getSnapshot().context.asking?.kind).toBe("revert");

    actor.send({ type: "submit", text: "novo pedido", position: 1, itemIds: [] });
    expect(actor.getSnapshot().matches("sending")).toBe(true);
    expect(actor.getSnapshot().context.asking).toBeNull();

    actor.send({ type: "asking.confirm" });
    actor.send({ type: "submit", text: "outro", position: 2, itemIds: [] });
    expect(revert).not.toHaveBeenCalled();

    pending.resolve(replied());
    await waitFor(actor, (snapshot) => snapshot.matches("idle"));
  });

  it("restores draft and shows refusal notice on refused reply", async () => {
    const requests = fakeRequests({
      send: vi.fn(async () => ({
        kind: "refused" as const,
        reason: "dailyLimit" as const,
        message: "Limite diário atingido.",
      })),
    });

    const actor = createActor(createAssistantPanelMachine(requests), {
      input: { demo: false, view: BASE_VIEW },
    }).start();

    actor.send({ type: "submit", text: "o meu pedido", position: 1, itemIds: [] });
    await waitFor(actor, (snapshot) => snapshot.matches("idle"));

    expect(actor.getSnapshot().context.draft).toBe("o meu pedido");
    expect(actor.getSnapshot().context.notice).toBe("Limite diário atingido.");
  });

  it("shows conflict notice on HTTP 409 error", async () => {
    const requests = fakeRequests({
      send: vi.fn(async () => {
        throw new Response(null, { status: 409 });
      }),
    });

    const actor = createActor(createAssistantPanelMachine(requests), {
      input: { demo: false, view: BASE_VIEW },
    }).start();

    actor.send({ type: "submit", text: "pedido", position: 1, itemIds: [] });
    await waitFor(actor, (snapshot) => snapshot.matches("idle"));

    expect(actor.getSnapshot().context.draft).toBe("pedido");
    expect(actor.getSnapshot().context.notice).toBe(
      "A conversa foi atualizada por outro pedido. Tente novamente.",
    );
  });

  it("collects pending step answers and confirms only when all pending steps are answered", async () => {
    const confirm = vi.fn(async () => ({
      message: messageView({ outcome: "completed", steps: [] }),
      view: viewDtoOf(CHANGED_VIEW),
      screen: null,
      nextPosition: 2,
      summarizedThrough: null,
    }));

    const requests = fakeRequests({ confirm });

    const actor = createActor(createAssistantPanelMachine(requests), {
      input: { demo: false, view: BASE_VIEW },
    }).start();

    const message = messageView({
      outcome: "awaitingConfirmation",
      steps: [
        {
          id: "step-1",
          action: "updateCompanyProfile",
          kind: "data",
          outcome: "awaitingConfirmation",
          effect: "Alterar 1",
          confirmation: "pending",
          dataChanges: [],
        },
        {
          id: "step-2",
          action: "updateCompanyProfile",
          kind: "data",
          outcome: "awaitingConfirmation",
          effect: "Alterar 2",
          confirmation: "pending",
          dataChanges: [],
        },
      ],
    });

    actor.send({ type: "answer", message, stepId: "step-1", confirmed: true });
    expect(actor.getSnapshot().matches("idle")).toBe(true);
    expect(confirm).not.toHaveBeenCalled();

    actor.send({ type: "answer", message, stepId: "step-2", confirmed: false });
    expect(actor.getSnapshot().matches("confirming")).toBe(true);

    await waitFor(actor, (snapshot) => snapshot.matches("idle"));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(actor.getSnapshot().context.answers.size).toBe(0);
  });

  it("reverts conversation and restores the reverted message text as draft", async () => {
    const requests = fakeRequests({
      revert: vi.fn(async () => ({ text: "texto revertido" })),
    });

    const actor = createActor(createAssistantPanelMachine(requests), {
      input: { demo: false, view: BASE_VIEW },
    }).start();

    actor.send({ type: "revert.ask", message: messageView({ position: 3 }) });
    actor.send({ type: "asking.confirm" });

    expect(actor.getSnapshot().matches("reverting")).toBe(true);
    await waitFor(actor, (snapshot) => snapshot.matches("idle"));

    expect(actor.getSnapshot().context.draft).toBe("texto revertido");
    expect(actor.getSnapshot().context.offered).toBeNull();
  });

  it("drops late replies after the actor stops on unmount", async () => {
    const pending = deferred<SendMessageOutputDto>();

    const requests = fakeRequests({
      send: vi.fn(() => pending.promise),
    });

    const actor = createActor(createAssistantPanelMachine(requests), {
      input: { demo: false, view: BASE_VIEW },
    });

    const shown: AssistantViewChange[] = [];

    actor.on("show", (event) => {
      shown.push(event.result);
    });
    actor.start();

    actor.send({ type: "submit", text: "pedido", position: 1, itemIds: [] });
    actor.stop();

    pending.resolve(replied(viewDtoOf(CHANGED_VIEW)));
    await Promise.resolve();

    expect(shown).toHaveLength(0);
  });

  it("tracks demo transcript and resets it on demo.reset", async () => {
    const requests = fakeRequests({
      send: vi.fn(async () => replied(viewDtoOf(BASE_VIEW), messageView({ id: "demo-1" }))),
    });

    const actor = createActor(createAssistantPanelMachine(requests), {
      input: { demo: true, view: BASE_VIEW },
    }).start();

    actor.send({ type: "submit", text: "olá", position: 1, itemIds: [] });
    await waitFor(actor, (snapshot) => snapshot.matches("idle"));

    expect(actor.getSnapshot().context.demoMessages).toHaveLength(1);

    actor.send({ type: "demo.reset" });
    expect(actor.getSnapshot().context.demoMessages).toHaveLength(0);
  });

  it("rejects unknown or incomplete events at compile time while erasing types<T>() at runtime", () => {
    const machine = createAssistantPanelMachine(fakeRequests());
    const actor = createActor(machine, { input: { demo: false, view: BASE_VIEW } }).start();

    const compileTimeOnly = () => {
      // @ts-expect-error unknown event is rejected by schemas.events
      actor.send({ type: "unknown.event" });
      // @ts-expect-error submit requires position and itemIds
      actor.send({ type: "submit", text: "missing fields" });
    };

    expect(compileTimeOnly).toBeDefined();

    const [initial] = initialTransition(machine, { demo: false, view: BASE_VIEW });

    const [next] = transition(
      machine,
      initial,
      // SAFETY: intentionally malformed runtime payload to prove types<T>() is erased at runtime.
      { type: "submit", text: "valid text", itemIds: [] } as never,
    );

    expect(next.value).toBe("sending");
  });
});
