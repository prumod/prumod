import { Exception } from "@prumod/shared/model";

export class ContextItemNotFound extends Exception("ContextItemNotFound")<{ message: string }> {
  constructor() {
    super({ message: "O comentário não existe." });
  }
}
