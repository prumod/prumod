import { Exception } from "@prumod/shared/model";

/**
 * Returned when the origin cannot give a verified answer: the network failed, it answered with any
 * other status, or its 200 is not a conversation header.
 */
export class OriginUnavailable extends Exception("OriginUnavailable")<{ message: string }> {
  constructor() {
    super({ message: "O assistente local não está disponível." });
  }
}
