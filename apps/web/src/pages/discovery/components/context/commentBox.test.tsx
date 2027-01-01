// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CommentBox, citationCopy } from "./commentBox.js";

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

  it("ignores repeated clicks while a save is in flight and recovers when it resolves", async () => {
    let resolveSave!: () => void;

    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        }),
    );

    render(
      <CommentBox
        title="Editar comentário"
        about={[]}
        initialText="Nota inicial"
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );

    const saveButton = screen.getByRole("button", { name: "Guardar", hidden: true });

    act(() => {
      saveButton.click();
      saveButton.click();
    });

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(saveButton.hasAttribute("disabled")).toBe(true);

    resolveSave();

    await waitFor(() => {
      expect(saveButton.hasAttribute("disabled")).toBe(false);
    });
  });

  it("shows the failure message and allows retrying after a failed save", async () => {
    const onSave = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("Falha temporária"))
      .mockResolvedValueOnce(undefined);

    render(
      <CommentBox
        title="Editar comentário"
        about={[]}
        initialText="Nota"
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );

    const saveButton = screen.getByRole("button", { name: "Guardar", hidden: true });

    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(screen.getByRole("alert", { hidden: true }).textContent).toBe("Falha temporária");
    });

    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole("alert", { hidden: true })).toBeNull();
    });
  });
});
