import { Exception } from "@prumod/shared/model";

/** A comment's text or a citation's note that is too long; the sentence says which one. */
export class InvalidContextText extends Exception("InvalidContextText")<{ message: string }> {
  constructor(message: string) {
    super({ message });
  }
}
