import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ContextItem,
  ScriptedAssistantRuntime,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { DiscoveryView, viewDtoOf } from "../../../src/shared/modules/discovery/discovery.js";
import {
  ANA_ID,
  BRUNO_ID,
  contextFor,
  ensureSeeded,
  makeSendUseCase,
  type World,
} from "../../support/assistantWorld.js";
import { escolaIds, turnInputOf, worldWithEscola } from "../../support/contextWorld.js";

// A request names the items it attaches by id, and the page's ids are not trusted: only the
// person's own items that are still unsent reach the model (spec review B MED 2). A comment sent
// on its own with «Enviar ao assistente» takes no other unsent item with it (spec review B MED 3).
// The repository contract tests check the stored side; these tests check the model input.

async function comment(
  world: World,
  loteId: string,
  text: string,
  owner: { readonly companyId: string; readonly userId: string },
): Promise<ContextItem> {
  const made = ContextItem.comment({
    id: randomUUID(),
    companyId: owner.companyId,
    ownerUserId: owner.userId,
    author: "person",
    text,
    targets: { kind: "lotes", ids: [loteId] },
    now: world.now,
  });

  if (!made.isOk) throw new Error("The comment must be valid.");

  await world.store.contexts().add(made.value);

  return made.value;
}

/** Everything the last model call received: the instructions and every message, tool results too. */
function wholeInputOf(runtime: ScriptedAssistantRuntime): string {
  const call = runtime.calls.at(-1);

  if (call === undefined) throw new Error("The model was not called.");

  return [call.instructions, ...call.messages.map((message) => JSON.stringify(message))].join("\n");
}

describe("a request's itemIds reach the model only for the person's own unsent items", () => {
  it("leaves out a forged id, another person's item, another company's item, and an item already sent", async () => {
    const world = worldWithEscola();
    const { loteId } = await escolaIds(world);

    await ensureSeeded(world);

    const ana = { companyId: world.company.id, userId: ANA_ID };
    const own = await comment(world, loteId, "Ver com a equipa", ana);
    const sentBefore = await comment(world, loteId, "Já seguiu com o primeiro pedido", ana);
    const bruno = await comment(world, loteId, "Nota do Bruno", { ...ana, userId: BRUNO_ID });

    const otherCompany = await comment(world, loteId, "Nota de outra empresa", {
      companyId: randomUUID(),
      userId: ANA_ID,
    });

    const runtime = new ScriptedAssistantRuntime();
    const useCase = makeSendUseCase(world, runtime);
    const view = viewDtoOf(DiscoveryView.initial());

    const first = await useCase.execute(contextFor(world), {
      text: "primeiro pedido",
      itemIds: [sentBefore.id],
      view,
      position: 1,
    });

    const second = await useCase.execute(contextFor(world), {
      text: "segundo pedido",
      itemIds: [own.id, sentBefore.id, bruno.id, otherCompany.id, randomUUID()],
      view,
      position: 2,
    });

    // result verification
    expect(first.isOk && second.isOk).toBe(true);

    const turn = turnInputOf(runtime.calls.at(-1));

    expect(turn).toContain("Ver com a equipa");

    for (const outside of [
      "Já seguiu com o primeiro pedido",
      "Nota do Bruno",
      "Nota de outra empresa",
    ]) {
      expect(turn).not.toContain(outside);
    }

    for (const outside of ["Nota do Bruno", "Nota de outra empresa"]) {
      expect(wholeInputOf(runtime)).not.toContain(outside);
    }

    // state verification
    const brunoUnsent = await world.store.contexts().unsentOf(world.company.id, BRUNO_ID);

    expect(brunoUnsent.map((item) => item.id)).toEqual([bruno.id]);
  });
});

describe("a comment sent with «Enviar ao assistente» takes no other unsent item", () => {
  it("leaves the person's other unsent comment out of the model input and unsent", async () => {
    const world = worldWithEscola();
    const { loteId } = await escolaIds(world);

    await ensureSeeded(world);

    const other = await comment(world, loteId, "Ver com a equipa", {
      companyId: world.company.id,
      userId: ANA_ID,
    });

    const runtime = new ScriptedAssistantRuntime();

    const sent = await makeSendUseCase(world, runtime).execute(contextFor(world), {
      comment: { loteIds: [loteId], text: "Compara estes dois" },
      view: viewDtoOf(DiscoveryView.initial()),
      position: 1,
    });

    // result verification
    expect(sent.isOk).toBe(true);
    expect(turnInputOf(runtime.calls.at(-1))).toContain("Compara estes dois");
    expect(wholeInputOf(runtime)).not.toContain("Ver com a equipa");

    // state verification
    const unsent = await world.store.contexts().unsentOf(world.company.id, ANA_ID);

    expect(unsent.map((item) => item.id)).toEqual([other.id]);
  });
});
