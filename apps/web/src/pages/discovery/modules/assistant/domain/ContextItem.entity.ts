import { Entity, err, Exception, ok, type Result } from "@prumod/shared/model";
import type { Citation } from "./Citation.value.js";

export const MAX_CONTEXT_TEXT_LENGTH = 2000;

export const CONTEXT_TEXT_TOO_LONG = "O comentário pode ter no máximo 2 000 caracteres.";

export const CITATION_NOTE_TOO_LONG = "A nota pode ter no máximo 2 000 caracteres.";

/** A comment's text or a citation's note that is too long; the sentence says which one. */
export class InvalidContextText extends Exception("InvalidContextText")<{ message: string }> {
  constructor(message: string) {
    super({ message });
  }
}

/** Who wrote a comment: the person, or the assistant on the person's behalf. */
export type ContextAuthor = "person" | "assistant";

/** The lotes or the places a comment refers to, by id; never a copy of their data. */
export type ContextTargets =
  | { readonly kind: "lotes"; readonly ids: readonly string[] }
  | { readonly kind: "places"; readonly ids: readonly string[] };

/** What a comment holds: the lotes or places it refers to. */
export type CommentContent = { readonly kind: "comment"; readonly targets: ContextTargets };

/** What a citation holds: the excerpt and its origin. The note is the item's text. */
export type CitationContent = { readonly kind: "citation"; readonly citation: Citation };

export type ContextContent = CommentContent | CitationContent;

function checkText(text: string, tooLong: string): Result<string, InvalidContextText> {
  return text.length > MAX_CONTEXT_TEXT_LENGTH ? err(new InvalidContextText(tooLong)) : ok(text);
}

/**
 * A piece of context that a person prepares for the assistant, and has not sent: a comment on
 * lotes or places, or a citation of an excerpt. It belongs to one person and their company, and
 * stands alone: two comments on the same selection, even with the same text, are two comments.
 * Its text may be empty. For a citation the text is the note.
 */
export class ContextItem extends Entity {
  constructor(
    id: string,
    readonly companyId: string,
    readonly ownerUserId: string,
    readonly author: ContextAuthor,
    readonly text: string,
    readonly content: ContextContent,
    readonly createdAt: Date,
    readonly updatedAt: Date,
  ) {
    super(id);
  }

  get kind() {
    return this.content.kind;
  }

  static comment(input: {
    readonly id: string;
    readonly companyId: string;
    readonly ownerUserId: string;
    readonly author: ContextAuthor;
    readonly text: string;
    readonly targets: ContextTargets;
    readonly now: Date;
  }): Result<ContextItem, InvalidContextText> {
    const text = checkText(input.text, CONTEXT_TEXT_TOO_LONG);

    if (!text.isOk) return err(text.error);

    return ok(
      new ContextItem(
        input.id,
        input.companyId,
        input.ownerUserId,
        input.author,
        text.value,
        { kind: "comment", targets: input.targets },
        input.now,
        input.now,
      ),
    );
  }

  static citation(input: {
    readonly id: string;
    readonly companyId: string;
    readonly ownerUserId: string;
    readonly author: ContextAuthor;
    readonly note: string;
    readonly citation: Citation;
    readonly now: Date;
  }): Result<ContextItem, InvalidContextText> {
    const note = checkText(input.note, CITATION_NOTE_TOO_LONG);

    if (!note.isOk) return err(note.error);

    return ok(
      new ContextItem(
        input.id,
        input.companyId,
        input.ownerUserId,
        input.author,
        note.value,
        { kind: "citation", citation: input.citation },
        input.now,
        input.now,
      ),
    );
  }

  /**
   * The same item with another text: its targets or its excerpt, and its creation time, stay.
   * Only the person edits, so an edited item is the person's, even when the assistant wrote it.
   */
  edit(text: string, now: Date): Result<ContextItem, InvalidContextText> {
    const checked = checkText(text, CONTEXT_TEXT_TOO_LONG);

    if (!checked.isOk) return err(checked.error);

    return ok(
      new ContextItem(
        this.id,
        this.companyId,
        this.ownerUserId,
        "person",
        checked.value,
        this.content,
        this.createdAt,
        now,
      ),
    );
  }

  /** Deleting asks for confirmation only a comment that has text (PRD rule 8). */
  asksBeforeDelete() {
    return this.content.kind === "comment" && this.text.trim() !== "";
  }
}
