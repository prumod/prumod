import { err, Exception, ok, Value } from "@prumod/shared/model";
import type { CitationSource } from "./CitationSource.value.js";

export const MAX_EXCERPT_LENGTH = 1000;

/** The sentence the person reads when an excerpt is empty, only whitespace, or too long. */
export const INVALID_EXCERPT_MESSAGE = "O excerto tem de ter entre 1 e 1 000 caracteres.";

/**
 * Whether the text can be an excerpt: at least one character that is not whitespace, and at most
 * 1 000 characters. The excerpt itself is kept as it is, so it must still appear in the field.
 */
export function isValidExcerpt(excerpt: string): boolean {
  return excerpt.trim() !== "" && [...excerpt].length <= MAX_EXCERPT_LENGTH;
}

export class InvalidCitationExcerpt extends Exception("InvalidCitationExcerpt")<{
  message: string;
}> {
  constructor() {
    super({ message: INVALID_EXCERPT_MESSAGE });
  }
}

/**
 * A piece of a concurso's data that a person cites: its value is the excerpt, and it records where
 * the excerpt came from. The excerpt never changes.
 */
export type Citation = Value<"Citation", string, { readonly source: CitationSource }>;

export const Citation = {
  make: Value.make<Citation>()(
    (input: { readonly source: CitationSource; readonly excerpt: string }) =>
      isValidExcerpt(input.excerpt)
        ? ok({ value: input.excerpt, source: input.source })
        : err(new InvalidCitationExcerpt()),
  ),

  /** Whether the excerpt is part of the field's text. A field with no text holds no excerpt. */
  inField(citation: Citation, fieldText: string | null): boolean {
    return fieldText !== null && fieldText.includes(citation.value);
  },
};
