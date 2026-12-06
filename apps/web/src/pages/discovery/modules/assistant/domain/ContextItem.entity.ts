import { Entity, err, Exception, ok, type Result } from "@prumod/shared/model";

export const MAX_CONTEXT_TEXT_LENGTH = 2000;

export const CONTEXT_TEXT_TOO_LONG = "O comentário pode ter no máximo 2 000 caracteres.";

export class InvalidContextText extends Exception("InvalidContextText")<{ message: string }> {
  constructor() {
    super({ message: CONTEXT_TEXT_TOO_LONG });
  }
}

/** Who wrote a comment: the person, or the assistant on the person's behalf. */
export type ContextAuthor = "person" | "assistant";

/** The lotes or the places a comment refers to, by id; never a copy of their data. */
export type ContextTargets =
  | { readonly kind: "lotes"; readonly ids: readonly string[] }
  | { readonly kind: "places"; readonly ids: readonly string[] };

function checkText(text: string): Result<string, InvalidContextText> {
  return text.length > MAX_CONTEXT_TEXT_LENGTH ? err(new InvalidContextText()) : ok(text);
}

/**
 * A comment that a person prepares for the assistant. It belongs to one person and their company,
 * refers to its lotes or places by id, and stands alone: two comments on the same selection, even
 * with the same text, are two comments. Its text may be empty.
 */
export class ContextItem extends Entity {
  readonly kind = "comment";

  constructor(
    id: string,
    readonly companyId: string,
    readonly ownerUserId: string,
    readonly author: ContextAuthor,
    readonly text: string,
    readonly targets: ContextTargets,
    readonly createdAt: Date,
    readonly updatedAt: Date,
  ) {
    super(id);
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
    const text = checkText(input.text);

    if (!text.isOk) return err(text.error);

    return ok(
      new ContextItem(
        input.id,
        input.companyId,
        input.ownerUserId,
        input.author,
        text.value,
        input.targets,
        input.now,
        input.now,
      ),
    );
  }

  /**
   * The same comment with another text: its targets and its creation time stay. Only the person
   * edits, so an edited comment is the person's, even when the assistant wrote it.
   */
  edit(text: string, now: Date): Result<ContextItem, InvalidContextText> {
    const checked = checkText(text);

    if (!checked.isOk) return err(checked.error);

    return ok(
      new ContextItem(
        this.id,
        this.companyId,
        this.ownerUserId,
        "person",
        checked.value,
        this.targets,
        this.createdAt,
        now,
      ),
    );
  }

  /** Whether the comment has text: deleting one that has asks for confirmation. */
  hasText() {
    return this.text.trim() !== "";
  }
}
