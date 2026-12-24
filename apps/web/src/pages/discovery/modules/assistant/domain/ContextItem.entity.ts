import { Entity, err, ok, type Result } from "@prumod/shared/model";
import type { Citation } from "./Citation.value.js";
import { ContextItemSent } from "./exceptions/contextItemSent.exception.js";
import { InvalidContextText } from "./exceptions/invalidContextText.exception.js";

export const MAX_CONTEXT_TEXT_LENGTH = 2000;

export const CONTEXT_TEXT_TOO_LONG = "O comentário pode ter no máximo 2 000 caracteres.";

export const CITATION_NOTE_TOO_LONG = "A nota pode ter no máximo 2 000 caracteres.";

export type ContextAuthor = "person" | "assistant";

export type ContextTargets =
  | { readonly kind: "lotes"; readonly ids: readonly string[] }
  | { readonly kind: "places"; readonly ids: readonly string[] };

export type CommentContent = { readonly kind: "comment"; readonly targets: ContextTargets };

export type CitationContent = { readonly kind: "citation"; readonly citation: Citation };

export type ContextContent = CommentContent | CitationContent;

function checkText(text: string, tooLong: string): Result<string, InvalidContextText> {
  return text.length > MAX_CONTEXT_TEXT_LENGTH ? err(new InvalidContextText(tooLong)) : ok(text);
}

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

  sendWith(messageId: string): ContextItem {
    return this.with({ sentWithMessageId: messageId });
  }

  writtenIn(messageId: string): ContextItem {
    return this.with({ writtenInMessageId: messageId });
  }

  returnToUnsent(): ContextItem {
    return this.with({ sentWithMessageId: null });
  }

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

  asksBeforeDelete() {
    return this.content.kind === "comment" && this.text.trim() !== "";
  }
}
