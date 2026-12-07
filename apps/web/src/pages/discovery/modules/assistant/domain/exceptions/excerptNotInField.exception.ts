import { Exception } from "@prumod/shared/model";

/**
 * Returned when the excerpt is not part of the field's text. Citing it would make a claim the
 * data does not make, so the citation is not kept.
 */
export class ExcerptNotInField extends Exception("ExcerptNotInField")<{ message: string }> {
  constructor() {
    super({ message: "O excerto não está no campo indicado." });
  }
}
