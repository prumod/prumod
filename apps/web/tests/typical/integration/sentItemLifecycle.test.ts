import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ContextItem,
  ContextItemSent,
  DeleteContextItemUseCase,
  EditContextItemUseCase,
  InMemoryContextItemRepositorySpy,
} from "../../../src/pages/discovery/modules/assistant/assistant.js";
import { ANA_ID, defaultCompany } from "../../support/assistantWorld.js";
import { winterInstant } from "../../support/discoveryWorld.js";

// Decision #200 and story 32: the person edits and deletes only the comments that are not sent. The
// refusal is server-side, so it holds whatever the page offers.

const company = defaultCompany();
const now = winterInstant(2, 12, 10, 0);
const actor = { company, actor: { kind: "person" as const, userId: ANA_ID }, now };

/** A comment of Ana's on one lote, stored unsent or sent with a message. */
async function storedComment(sentWith: string | null) {
  const contexts = new InMemoryContextItemRepositorySpy();

  const created = ContextItem.comment({
    id: randomUUID(),
    companyId: company.id,
    ownerUserId: ANA_ID,
    author: "person",
    text: "Vale a pena ver",
    targets: { kind: "lotes", ids: [randomUUID()] },
    now,
  });

  if (!created.isOk) throw new Error("The comment must be valid.");

  const item = sentWith === null ? created.value : created.value.sendWith(sentWith);

  await contexts.add(item);

  return { contexts, item };
}

describe("a sent comment is neither edited nor deleted by the person", () => {
  it("refuses an edit of a comment sent with a message, and keeps its text", async () => {
    const { contexts, item } = await storedComment(randomUUID());

    const edited = await new EditContextItemUseCase(contexts).execute(actor, {
      id: item.id,
      text: "Outro texto",
    });

    expect(edited.isOk).toBe(false);
    expect(edited.isOk ? undefined : edited.error).toBeInstanceOf(ContextItemSent);
    expect((await contexts.find(company.id, ANA_ID, item.id))?.text).toBe("Vale a pena ver");
  });

  it("refuses a delete of a comment sent with a message, and keeps it", async () => {
    const { contexts, item } = await storedComment(randomUUID());

    const removed = await new DeleteContextItemUseCase(contexts).execute(actor, { id: item.id });

    expect(removed.isOk).toBe(false);
    expect(removed.isOk ? undefined : removed.error).toBeInstanceOf(ContextItemSent);
    expect(await contexts.find(company.id, ANA_ID, item.id)).toBeDefined();
  });

  it("still edits and deletes a comment that is not sent", async () => {
    const { contexts, item } = await storedComment(null);

    const edited = await new EditContextItemUseCase(contexts).execute(actor, {
      id: item.id,
      text: "Outro texto",
    });

    expect(edited.isOk).toBe(true);
    expect((await contexts.find(company.id, ANA_ID, item.id))?.text).toBe("Outro texto");

    const removed = await new DeleteContextItemUseCase(contexts).execute(actor, { id: item.id });

    expect(removed.isOk).toBe(true);
    expect(await contexts.find(company.id, ANA_ID, item.id)).toBeUndefined();
  });
});
