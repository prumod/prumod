// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { citableSelectionIn } from "./citableSelection.js";

// Typical test (risk decision; design «Comments and citations (context)»): the excerpt a person
// selects keeps the field's own text. A browser's selection string collapses runs of spaces and line
// breaks in rendered text, so the excerpt must come from the range, which the server then checks
// against the stored field exactly.

let root: HTMLElement;

beforeEach(() => {
  document.body.innerHTML = `
    <section id="consulta" data-concurso-id="c1">
      <dd data-citable="entidade" id="entidade">Município  de
Leiria</dd>
    </section>`;

  root = document.getElementById("consulta")!;
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

/** Selects the text of the element with this id, from `from` to `to`, as a person would. */
function selectText(id: string, from = 0, to?: number) {
  const text = document.getElementById(id)!.firstChild!;
  const range = document.createRange();

  range.setStart(text, from);
  range.setEnd(text, to ?? text.textContent!.length);

  const selection = window.getSelection()!;

  selection.removeAllRanges();
  selection.addRange(range);

  return selection;
}

describe("the excerpt of a selection in the consulta", () => {
  it("keeps the spaces and the line break of the field's text", () => {
    const selection = selectText("entidade");

    // A browser gives this selection's string with the rendered whitespace collapsed.
    vi.spyOn(selection, "toString").mockReturnValue("Município de Leiria");

    expect(citableSelectionIn(root, selection)?.excerpt).toBe("Município  de\nLeiria");
  });

  it("is no excerpt when the selection is only spaces", () => {
    // The two spaces after «Município».
    const selection = selectText("entidade", 9, 11);

    expect(citableSelectionIn(root, selection)).toBeNull();
  });
});
