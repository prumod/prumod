// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CommentBox, citationCopy } from "./commentBox.js";

// Typical test (risk decision; design «Comments and citations (context)»): the box that writes a
// citation's note says the citation's words, not the comment's, and «Guardar» stays disabled while
// the excerpt the box would save is above its limit.

// jsdom has no top layer, which the dialog's popup uses.
beforeAll(() => {
  HTMLElement.prototype.showPopover = () => {};

  HTMLElement.prototype.hidePopover = () => {};

  HTMLElement.prototype.getAnimations = () => [];
});

afterEach(cleanup);

function renderCitationBox(blockedReason?: string) {
  return render(
    <CommentBox
      title="Citar excerto"
      fieldLabel="Nota da citação"
      about={["«Município de Leiria» · entidade adjudicante"]}
      initialText=""
      copy={citationCopy}
      blockedReason={blockedReason}
      onSave={async () => undefined}
      onCancel={vi.fn()}
    />,
  );
}

describe("the box that writes a citation's note", () => {
  it("asks for a note in the citation's words", () => {
    renderCitationBox();

    expect(screen.getByLabelText("Nota da citação").getAttribute("placeholder")).toBe(
      "Escreva a nota…",
    );
  });

  it("blocks «Guardar» and says why when the reason is given", () => {
    renderCitationBox("O excerto tem de ter entre 1 e 1 000 caracteres.");

    expect(
      screen.getByRole("button", { name: "Guardar", hidden: true }).hasAttribute("disabled"),
    ).toBe(true);
    expect(screen.getByText("O excerto tem de ter entre 1 e 1 000 caracteres.")).toBeTruthy();
  });

  it("lets «Guardar» work when there is no reason to block it", () => {
    renderCitationBox();

    expect(
      screen.getByRole("button", { name: "Guardar", hidden: true }).hasAttribute("disabled"),
    ).toBe(false);
  });
});

describe("the box that writes a comment", () => {
  it("keeps the comment's words by default", () => {
    render(
      <CommentBox
        title="Editar comentário"
        about={[]}
        initialText=""
        onSave={async () => undefined}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Texto do comentário").getAttribute("placeholder")).toBe(
      "Escreva o comentário…",
    );
  });
});
