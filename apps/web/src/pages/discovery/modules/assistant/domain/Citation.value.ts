import { err, Exception, ok, Value } from "@prumod/shared/model";
import type { CitationSource } from "./CitationSource.value.js";

export const MIN_EXCERPT_LENGTH = 1;
export const MAX_EXCERPT_LENGTH = 1000;

export class InvalidCitationExcerpt extends Exception("InvalidCitationExcerpt")<{
  message: string;
}> {
  constructor() {
    super({ message: "O excerto tem de ter entre 1 e 1 000 caracteres." });
  }
}

/**
 * A piece of a concurso's data that a person cites: its value is the excerpt, and it records where
 * the excerpt came from. The excerpt never changes.
 */
export type Citation = Value<"Citation", string, { readonly source: CitationSource }>;

export const Citation = {
  make: Value.make<Citation>()(
    (input: { readonly source: CitationSource; readonly excerpt: string }) => {
      const length = [...input.excerpt].length;

      return length >= MIN_EXCERPT_LENGTH && length <= MAX_EXCERPT_LENGTH
        ? ok({ value: input.excerpt, source: input.source })
        : err(new InvalidCitationExcerpt());
    },
  ),

  /** Whether the excerpt is part of the field's text. A field with no text holds no excerpt. */
  inField(citation: Citation, fieldText: string | null): boolean {
    return fieldText !== null && fieldText.includes(citation.value);
  },
};
