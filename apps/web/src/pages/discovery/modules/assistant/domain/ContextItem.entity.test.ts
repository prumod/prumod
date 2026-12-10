import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Citation } from "./Citation.value.js";
import { CitationSource } from "./CitationSource.value.js";
import {
  CITATION_NOTE_TOO_LONG,
  CONTEXT_TEXT_TOO_LONG,
  ContextItem,
} from "./ContextItem.entity.js";
import { ContextItemSent } from "./exceptions/contextItemSent.exception.js";

// Typical tests of what the person may change in a context item (decision #200, PRD rule 8).

const T0 = new Date("2026-12-02T10:00:00Z");
const T1 = new Date("2026-12-02T10:15:00Z");

function comment() {
  const made = ContextItem.comment({
    id: randomUUID(),
    companyId: randomUUID(),
    ownerUserId: "user-ana",
    author: "person",
    text: "Vale a pena ver",
    targets: { kind: "lotes", ids: [randomUUID()] },
    now: T0,
  });

  if (!made.isOk) throw new Error(made.error.message);

  return made.value;
}

function citation() {
  const source = CitationSource.make({
    field: "entidade",
    concursoId: randomUUID(),
    anuncioId: randomUUID(),
    loteId: null,
  });

  const made = ContextItem.citation({
    id: randomUUID(),
    companyId: randomUUID(),
    ownerUserId: "user-ana",
    author: "person",
    note: "Confirmar a entidade",
    citation: Citation.make({ source, excerpt: "Município de teste" }),
    now: T0,
  });

  if (!made.isOk) throw new Error(made.error.message);

  return made.value;
}

describe("editing a context item", () => {
  it("refuses to edit an item that a request sent, in the sent item's words", () => {
    const edited = comment().sendWith(randomUUID()).edit("Outro texto", T1);

    // result verification
    expect(edited.isOk ? undefined : edited.error).toBeInstanceOf(ContextItemSent);
  });

  it("refuses to edit a sent citation without calling it a comment", () => {
    const edited = citation().sendWith(randomUUID()).edit("Outra nota", T1);

    // result verification
    expect(edited.isOk ? undefined : edited.error.message).not.toContain("comentário");
  });

  it("refuses a citation's note that is too long, in the citation's words", () => {
    const edited = citation().edit("a".repeat(2001), T1);

    // result verification
    expect(edited.isOk ? undefined : edited.error.message).toBe(CITATION_NOTE_TOO_LONG);
  });

  it("refuses a comment's text that is too long, in the comment's words", () => {
    const edited = comment().edit("a".repeat(2001), T1);

    // result verification
    expect(edited.isOk ? undefined : edited.error.message).toBe(CONTEXT_TEXT_TOO_LONG);
  });
});
