import { describe, expect, it } from "vitest";
import type { CommentItemView } from "../domain/contextView.js";
import { renderSentContext } from "./sentContext.js";

// Typical tests of the sent context as the model reads it. Two concursos can share a title, so a
// lote's label alone does not tell the model which lote a comment refers to; the lote's id does,
// and it is the id the lote actions take (spec review B LOW 8). A lote outside the radius shows
// only the concurso title, the distance and the radius (design «Model input»).

const ESCOLA = "Escola Básica de Marrazes";

function commentOn(targets: CommentItemView["targets"]): CommentItemView {
  return {
    id: "item-1",
    kind: "comment",
    author: "person",
    text: "Ver com a equipa",
    createdAt: "2026-12-02T10:00:00.000Z",
    updatedAt: "2026-12-02T10:00:00.000Z",
    targetKind: "lotes",
    targets,
  };
}

describe("the sent context", () => {
  it("tells apart two lotes of concursos with the same title by their ids", () => {
    const sent = renderSentContext([
      commentOn([
        { id: "lote-a", name: ESCOLA, label: `Lote 1 de «${ESCOLA}»`, outsideRadius: false },
        { id: "lote-b", name: ESCOLA, label: `Lote 1 de «${ESCOLA}»`, outsideRadius: false },
      ]),
    ]);

    // result verification
    expect(sent).toContain(`Lote 1 de «${ESCOLA}» (loteId lote-a)`);
    expect(sent).toContain(`Lote 1 de «${ESCOLA}» (loteId lote-b)`);
  });

  it("gives a lote outside the radius no id: only the title, the distance and the radius", () => {
    const label = "«Mercado» · fora do raio (27 km; raio de 10 km)";

    const sent = renderSentContext([
      commentOn([{ id: "lote-out", name: "Mercado", label, outsideRadius: true }]),
    ]);

    // result verification
    expect(sent).toContain(label);
    expect(sent).not.toContain("lote-out");
  });
});
