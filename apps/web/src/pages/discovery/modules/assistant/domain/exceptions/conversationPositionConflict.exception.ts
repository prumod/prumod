import { Exception } from "@prumod/shared/model";

/** Returned when a concurrent request writes the same message position in a conversation. */
export class ConversationPositionConflict extends Exception("ConversationPositionConflict")<{
  message: string;
}> {
  constructor(message = "A conversa foi atualizada por outro pedido.") {
    super({ message });
  }
}
