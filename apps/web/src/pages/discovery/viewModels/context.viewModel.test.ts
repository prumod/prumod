import { describe, expect, it } from "vitest";
import type { ContextItemView } from "../modules/assistant/assistant.js";
import { ContextViewModel } from "./context.viewModel.js";

const item = (overrides: Partial<ContextItemView> = {}): ContextItemView => ({
  id: "11111111-1111-4111-8111-111111111111",
  kind: "comment",
  author: "person",
  text: "Vale a pena ver",
  targetKind: "lotes",
  targets: [{ id: "lote-1", name: "Escola Básica", label: "Lote 1 de «Escola Básica»" }],
  createdAt: "2026-12-02T10:00:00.000Z",
  updatedAt: "2026-12-02T10:00:00.000Z",
  ...overrides,
});

const viewOf = (view: ContextItemView) =>
  ContextViewModel.fromDomain({ items: [view], marks: { loteIds: [], placeIds: [] } });

describe("ContextViewModel", () => {
  it("lists each target with its id, so two that read the same stay two", () => {
    const [shown] = viewOf(
      item({
        targets: [
          { id: "lote-1", name: "Escola", label: "Lote 1 de «Escola»" },
          { id: "lote-2", name: "Escola", label: "Lote 1 de «Escola»" },
        ],
      }),
    ).items;

    expect(shown?.targets).toEqual([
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

  it("asks before deleting without «sobre» when no target is left to name", () => {
    const [shown] = viewOf(item({ targets: [] })).items;

    expect(shown?.deleteMessage).toBe("Vai apagar o comentário. Nada disto foi enviado.");
  });
});
