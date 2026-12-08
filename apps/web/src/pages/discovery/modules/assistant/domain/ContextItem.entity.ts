import { Entity, err, Exception, ok, type Result } from "@prumod/shared/model";
import type { Citation } from "./Citation.value.js";
import { ContextItemSent } from "./exceptions/contextItemSent.exception.js";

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
  /**
   * `writtenInMessageId`: the reply that the assistant wrote this item in, or null for the person's
   * own items. `sentWithMessageId`: the message this item went with, or null while it is unsent.
   */
  constructor(
    id: string,
    readonly companyId: string,
    readonly ownerUserId: string,
    readonly author: ContextAuthor,
    readonly text: string,
    readonly content: ContextContent,
    readonly createdAt: Date,
    readonly updatedAt: Date,
    readonly writtenInMessageId: string | null = null,
    readonly sentWithMessageId: string | null = null,
  ) {
    super(id);
  }

  get kind() {
    return this.content.kind;
  }

  get isUnsent(): boolean {
    return this.sentWithMessageId === null;
  }

  /** The same item, now part of the message's context: it goes with that message and no other. */
  sendWith(messageId: string): ContextItem {
    return this.with({ sentWithMessageId: messageId });
  }

  /** The same item, written by the assistant in that reply. */
  writtenIn(messageId: string): ContextItem {
    return this.with({ writtenInMessageId: messageId });
  }

  /** The same item, unsent again: the person takes it back from the message it went with (Reverter). */
  returnToUnsent(): ContextItem {
    return this.with({ sentWithMessageId: null });
  }

  /** The same item, no longer written in a reply: it stays with the person as unsent («Nova conversa»). */
  leaveReply(): ContextItem {
    return this.with({ writtenInMessageId: null });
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
   * Only the person edits, so an edited item is the person's, even when the assistant wrote it:
   * it is no longer written in that reply, so Reverter keeps it (story 32). A sent item is not
   * edited: only the unsent items are the person's to change (decision #200).
   */
  edit(text: string, now: Date): Result<ContextItem, InvalidContextText | ContextItemSent> {
    if (!this.isUnsent) return err(new ContextItemSent());

    const tooLong = this.kind === "citation" ? CITATION_NOTE_TOO_LONG : CONTEXT_TEXT_TOO_LONG;
    const checked = checkText(text, tooLong);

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
        null,
        this.sentWithMessageId,
      ),
    );
  }

  private with(changes: {
    readonly writtenInMessageId?: string | null;
    readonly sentWithMessageId?: string | null;
  }): ContextItem {
    return new ContextItem(
      this.id,
      this.companyId,
      this.ownerUserId,
      this.author,
      this.text,
      this.content,
      this.createdAt,
      this.updatedAt,
      changes.writtenInMessageId === undefined
        ? this.writtenInMessageId
        : changes.writtenInMessageId,
      changes.sentWithMessageId === undefined ? this.sentWithMessageId : changes.sentWithMessageId,
    );
  }

  /** Deleting asks for confirmation only a comment that has text (PRD rule 8). */
  asksBeforeDelete() {
    return this.content.kind === "comment" && this.text.trim() !== "";
  }
}
