import { describe, expect, it } from "vitest";
import type {
  CitationItemView,
  CommentItemView,
  ContextItemView,
} from "../modules/assistant/assistant.js";
import {
  ContextViewModel,
  type CitationRowViewModel,
  type CommentRowViewModel,
  type ContextItemViewModel,
} from "./context.viewModel.js";

// Story 35 and decision #279-3 (PRD #337): an item the assistant wrote shows «Assistente» as its
// author; the person's own items show no such label.
describe("who wrote a context item, as the list shows it", () => {
  const commentBy = (author: "person" | "assistant"): CommentItemView => ({
    id: "33333333-3333-4333-8333-333333333333",
    kind: "comment",
    author,
    text: "Vale a pena ver o prazo",
    createdAt: "2026-12-02T10:00:00.000Z",
    updatedAt: "2026-12-02T10:00:00.000Z",
    targetKind: "lotes",
    targets: [
      {
        id: "44444444-4444-4444-8444-444444444444",
        name: "Escola Básica de Marrazes",
        label: "Lote 1 de «Escola Básica de Marrazes»",
        outsideRadius: false,
      },
    ],
  });

  it("labels an item the assistant wrote as «Assistente»", () => {
    const [row] = ContextViewModel.fromDomain({
      items: [commentBy("assistant")],
      marks: { loteIds: [], placeIds: [] },
    }).items;

    // result verification: the row carries the author the list shows
    expect(row?.authorLabel).toBe("Assistente");
  });

  it("shows no author label on an item the person wrote", () => {
    const [row] = ContextViewModel.fromDomain({
      items: [commentBy("person")],
      marks: { loteIds: [], placeIds: [] },
    }).items;

    expect(row?.authorLabel).toBeNull();
  });
});

// Typical test (risk decision; design «Limits» and «Comments and citations (context)»): a citation
// whose concurso the radius leaves outside keeps no excerpt, and its row says so.
describe("a citation that the radius leaves outside", () => {
  it("keeps no excerpt and says that it is outside the radius", () => {
    const outside: CitationItemView = {
      id: "22222222-2222-4222-8222-222222222222",
      kind: "citation",
      author: "person",
      text: "",
      createdAt: "2026-12-02T10:00:00.000Z",
      updatedAt: "2026-12-02T10:00:00.000Z",
      field: "titulo",
      origin: "«Mercado Municipal de Pombal» · fora do raio (27 km; raio de 10 km)",
      excerpt: null,
      outsideRadius: true,
    };

    const [row] = ContextViewModel.fromDomain({
      items: [outside],
      marks: { loteIds: [], placeIds: [] },
    }).items;

    if (row?.kind !== "citation") throw new Error("Expected a citation row.");

    const shown: CitationRowViewModel = row;

    expect(shown.excerpt).toBeNull();
    expect(shown.outsideRadius).toBe(true);
    expect(shown.origin).toBe(
      "«Mercado Municipal de Pombal» · fora do raio (27 km; raio de 10 km)",
    );
  });
});

const item = (overrides: Partial<CommentItemView> = {}): ContextItemView => ({
  id: "11111111-1111-4111-8111-111111111111",
  kind: "comment",
  author: "person",
  text: "Vale a pena ver",
  targetKind: "lotes",
  targets: [
    {
      id: "lote-1",
      name: "Escola Básica",
      label: "Lote 1 de «Escola Básica»",
      outsideRadius: false,
    },
  ],
  createdAt: "2026-12-02T10:00:00.000Z",
  updatedAt: "2026-12-02T10:00:00.000Z",
  ...overrides,
});

/** The row of a comment: these tests read the lotes or places a comment lists. */
const commentRowOf = (row: ContextItemViewModel | undefined): CommentRowViewModel => {
  if (row?.kind !== "comment") throw new Error("Expected a comment row.");

  return row;
};

const viewOf = (view: ContextItemView) =>
  ContextViewModel.fromDomain({ items: [view], marks: { loteIds: [], placeIds: [] } });

describe("ContextViewModel", () => {
  it("lists each target with its id, so two that read the same stay two", () => {
    const [shown] = viewOf(
      item({
        targets: [
          { id: "lote-1", name: "Escola", label: "Lote 1 de «Escola»", outsideRadius: false },
          { id: "lote-2", name: "Escola", label: "Lote 1 de «Escola»", outsideRadius: false },
        ],
      }),
    ).items;

    expect(commentRowOf(shown).targets).toEqual([
      { id: "lote-1", label: "Lote 1 de «Escola»" },
      { id: "lote-2", label: "Lote 1 de «Escola»" },
    ]);
  });

  it("names the lotes in the message that asks before deleting", () => {
    const [shown] = viewOf(item()).items;

    expect(shown?.deleteMessage).toBe(
      "Vai apagar o comentário sobre Escola Básica. Nada disto foi enviado.",
    );
  });

  it("counts the targets that the radius leaves outside, and keeps their labels", () => {
    const outside = {
      id: "lote-2",
      name: "Mercado",
      label: "«Mercado» · fora do raio (27 km; raio de 10 km)",
      outsideRadius: true,
    };

    const [shown] = viewOf(
      item({
        targets: [
          { id: "lote-1", name: "Escola", label: "Lote 1 de «Escola»", outsideRadius: false },
          outside,
        ],
      }),
    ).items;

    expect(commentRowOf(shown).count).toBe("2 lotes (1 fora do raio)");
    expect(commentRowOf(shown).targets.map((target) => target.label)).toEqual([
      "Lote 1 de «Escola»",
      "«Mercado» · fora do raio (27 km; raio de 10 km)",
    ]);
    expect(shown?.deleteMessage).toBe(
      "Vai apagar o comentário sobre Escola, Mercado. Nada disto foi enviado.",
    );
  });

  it("counts places that the radius leaves outside as «locais»", () => {
    const [shown] = viewOf(
      item({
        targetKind: "places",
        targets: [
          { id: "10", name: "Pombal", label: "Pombal · fora do raio", outsideRadius: true },
        ],
      }),
    ).items;

    expect(commentRowOf(shown).count).toBe("1 local (1 fora do raio)");
  });

  it("asks before deleting without «sobre» when no target is left to name", () => {
    const [shown] = viewOf(item({ targets: [] })).items;

    expect(shown?.deleteMessage).toBe("Vai apagar o comentário. Nada disto foi enviado.");
  });
});

// Decision (#337, naming «citação»): a comment without text reads as a citação in the list. It is
// neither counted nor asked about before delete (PRD story 32), so the list keeps its entity's rules.
describe("a comment without text, as the list shows it", () => {
  it("reads as a citação and is not counted", () => {
    const view = viewOf(item({ text: "   ", targetKind: "lotes" }));

    expect(view.items.map((row) => row.heading)).toEqual(["Citação · lotes"]);
    expect(view.title).toBe("Contexto (0) · só segue ao Enviar");
  });

  it("asks no confirmation before delete and says that it deletes a citação", () => {
    const [shown] = viewOf(item({ text: "", targets: [] })).items;

    expect(shown?.asksBeforeDelete).toBe(false);
    expect(shown?.deleteMessage).toBe("Vai apagar a citação. Nada disto foi enviado.");
  });
});
