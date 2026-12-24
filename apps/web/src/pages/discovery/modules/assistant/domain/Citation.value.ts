import { err, Exception, ok, Value } from "@prumod/shared/model";
import type { CitationSource } from "./CitationSource.value.js";

export const MAX_EXCERPT_LENGTH = 1000;

export const INVALID_EXCERPT_MESSAGE = "O excerto tem de ter entre 1 e 1 000 caracteres.";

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

export type Citation = Value<"Citation", string, { readonly source: CitationSource }>;

export const Citation = {
  make: Value.make<Citation>()(
    (input: { readonly source: CitationSource; readonly excerpt: string }) =>
      isValidExcerpt(input.excerpt)
        ? ok({ value: input.excerpt, source: input.source })
        : err(new InvalidCitationExcerpt()),
  ),

  inField(citation: Citation, fieldText: string | null): boolean {
    return fieldText !== null && fieldText.includes(citation.value);
  },
};
