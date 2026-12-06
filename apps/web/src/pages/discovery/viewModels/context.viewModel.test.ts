import { describe, expect, it } from "vitest";
import type { CommentItemView, ContextItemView } from "../modules/assistant/assistant.js";
import {
  ContextViewModel,
  type CommentRowViewModel,
  type ContextItemViewModel,
} from "./context.viewModel.js";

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
