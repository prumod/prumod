import { Exception } from "@prumod/shared/model";

/**
 * Returned when the person edits or deletes a comment that already went with a message. Only the
 * unsent comments are the person's to change (decision #200, story 32).
 */
export class ContextItemSent extends Exception("ContextItemSent")<{ message: string }> {
  constructor() {
    super({
      message: "Este comentário já foi enviado ao assistente, por isso não se edita nem se apaga.",
    });
  }
}
