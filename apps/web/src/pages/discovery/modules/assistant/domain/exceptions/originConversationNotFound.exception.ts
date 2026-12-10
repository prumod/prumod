import { Exception } from "@prumod/shared/model";

/** Returned when the origin answers 404: no conversation of this person has the id. Another person's reads the same. */
export class OriginConversationNotFound extends Exception("OriginConversationNotFound")<{
  message: string;
}> {
  constructor() {
    super({ message: "A conversa não existe." });
  }
}
