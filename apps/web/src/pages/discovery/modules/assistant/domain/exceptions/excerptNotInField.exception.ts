import { Exception } from "@prumod/shared/model";

export class ExcerptNotInField extends Exception("ExcerptNotInField")<{ message: string }> {
  constructor() {
    super({ message: "O excerto não está no campo indicado." });
  }
}
