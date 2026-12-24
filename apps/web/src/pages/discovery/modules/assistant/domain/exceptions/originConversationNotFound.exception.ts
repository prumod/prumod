import { Exception } from "@prumod/shared/model";

export class OriginConversationNotFound extends Exception("OriginConversationNotFound")<{
  message: string;
}> {
  constructor() {
    super({ message: "A conversa não existe." });
  }
}
