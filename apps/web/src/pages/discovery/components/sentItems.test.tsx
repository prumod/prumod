// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CitationItemView, CommentItemView } from "../modules/assistant/assistant.js";
import { CommentMessage, SentItems, commentLabel } from "./sentItems.js";

// Typical tests of what the conversation shows of the context a request carried (#279 review, 13 and
// nits 15-17): who wrote an item, its note, its text, and the comment message the person opens.

const comment = (overrides: Partial<CommentItemView> = {}): CommentItemView => ({
  id: "11111111-1111-4111-8111-111111111111",
  kind: "comment",
  author: "person",
  text: "Ver isto",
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

const citation = (overrides: Partial<CitationItemView> = {}): CitationItemView => ({
  id: "22222222-2222-4222-8222-222222222222",
  kind: "citation",
  author: "person",
  text: "Confirmar a entidade",
  createdAt: "2026-12-02T10:00:00.000Z",
  updatedAt: "2026-12-02T10:00:00.000Z",
  field: "entidade",
  origin: "Escola Básica de Marrazes · Anúncio 1001/2026 · entidade adjudicante",
  excerpt: "Município de Leiria",
  outsideRadius: false,
  ...overrides,
});

afterEach(cleanup);

describe("the context a request carried", () => {
  it("shows «Assistente» on an item the assistant wrote", () => {
    render(<SentItems items={[comment({ author: "assistant" })]} />);

    expect(screen.getByText("Assistente")).toBeTruthy();
  });

  it("shows no «Assistente» on an item the person wrote", () => {
    render(<SentItems items={[comment()]} />);

    expect(screen.queryByText("Assistente")).toBeNull();
  });

  it("shows a sent citation's note with its excerpt", () => {
    render(<SentItems items={[citation()]} />);

    // result verification
    expect(screen.getByText(/Nota: Confirmar a entidade/)).toBeTruthy();
  });

  it("shows a sent comment without text as its label alone, with no empty quotes", () => {
    const { container } = render(<SentItems items={[comment({ text: "" })]} />);

    // result verification
    expect(container.querySelector("[data-sent-item]")?.textContent).not.toContain(": «»");
  });
});

describe("the label of a comment message", () => {
  it("names each place once, when two lotes read the same", () => {
    const sameName = [
      { id: "lote-1", name: "Escola", label: "Lote 1 de «Escola»", outsideRadius: false },
      { id: "lote-2", name: "Escola", label: "Lote 2 de «Escola»", outsideRadius: false },
    ];

    // result verification
    expect(commentLabel(comment({ targets: sameName }))).toBe("Comentário sobre “Escola”");
  });
});

describe("a comment message", () => {
  it("is one bubble with its label and its text, which opens the comment when clicked", () => {
    const opened = vi.fn();

    render(<CommentMessage comment={comment()} text="Ver isto" onOpen={opened} />);

    const bubble = screen.getByRole("button", { name: /Comentário sobre/ });

    // result verification
    expect(bubble.textContent).toContain("Ver isto");

    fireEvent.click(bubble);

    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("is named by its label and then its text, separated by a space", () => {
    render(<CommentMessage comment={comment()} text="Ver isto" onOpen={vi.fn()} />);

    // result verification: the person-facing name of the bubble, with no word run into the next
    expect(
      screen.getByRole("button", { name: `${commentLabel(comment())} Ver isto` }),
    ).toBeDefined();
  });
});
