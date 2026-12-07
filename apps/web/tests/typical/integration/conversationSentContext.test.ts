import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ContextItem,
  ScriptedAssistantRuntime,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { DiscoveryView, viewDtoOf } from "../../../src/shared/modules/discovery/discovery.js";
import {
  ANA_ID,
  contextFor,
  ensureSeeded,
  getConversationOf,
  makeSendUseCase,
} from "../../support/assistantWorld.js";
import { escolaIds, worldWithEscola } from "../../support/contextWorld.js";

// The conversation returns the items that went with each message: a request's attached context, and a
// comment message's own comment, named by the concursos it refers to.

describe("the conversation returns the items that went with each message", () => {
  it("groups a request's attached items under it, and names a comment message's targets", async () => {
    const world = worldWithEscola();
    const { loteId } = await escolaIds(world);

    await ensureSeeded(world);

    const unsent = ContextItem.comment({
      id: randomUUID(),
      companyId: world.company.id,
      ownerUserId: ANA_ID,
      author: "person",
      text: "Ver com a equipa",
      targets: { kind: "lotes", ids: [loteId] },
      now: world.now,
    });

    if (!unsent.isOk) throw new Error("The comment must be valid.");

    await world.store.contexts().add(unsent.value);

    const useCase = makeSendUseCase(world, new ScriptedAssistantRuntime());
    const view = viewDtoOf(DiscoveryView.initial());

    const request = await useCase.execute(contextFor(world), {
      text: "resume",
      itemIds: [unsent.value.id],
      view,
      position: 1,
    });

    const comment = await useCase.execute(contextFor(world), {
      comment: { loteIds: [loteId], text: "Compara estes dois" },
      view,
      position: 2,
    });

    expect(request.isOk && comment.isOk).toBe(true);

    const read = (await getConversationOf(world).execute(contextFor(world))).getOrThrow();
    const requestMessage = read.messages.find((message) => message.kind === "request");
    const commentMessage = read.messages.find((message) => message.kind === "comment");

    const attached = read.sent.find((group) => group.messageId === requestMessage?.id);
    const ownComment = read.sent.find((group) => group.messageId === commentMessage?.id);

    expect(attached?.items.map((item) => item.id)).toEqual([unsent.value.id]);
    expect(ownComment?.items).toHaveLength(1);
    expect(ownComment?.items[0]).toMatchObject({
      kind: "comment",
      text: "Compara estes dois",
      author: "person",
    });
    expect(ownComment?.items[0]?.kind === "comment" && ownComment.items[0].targets[0]?.name).toBe(
      "Escola Básica de Marrazes",
    );
  });
});
