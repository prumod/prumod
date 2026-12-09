import { Exception } from "@prumod/shared/model";

/**
 * Returned when no item of this person and company has the id. An item of another person reads the
 * same way: nothing tells the two apart.
 */
export class ContextItemNotFound extends Exception("ContextItemNotFound")<{ message: string }> {
  constructor() {
    super({ message: "O comentário não existe." });
  }
}
