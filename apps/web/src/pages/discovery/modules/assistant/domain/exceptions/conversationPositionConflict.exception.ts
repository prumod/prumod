import { Exception } from "@prumod/shared/model";

export class ConversationPositionConflict extends Exception("ConversationPositionConflict")<{
  message: string;
}> {
  constructor(message = "A conversa foi atualizada por outro pedido.") {
    super({ message });
  }
}
