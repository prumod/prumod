import { Exception } from "@prumod/shared/model";

export class OriginUnavailable extends Exception("OriginUnavailable")<{ message: string }> {
  constructor() {
    super({ message: "O assistente local não está disponível." });
  }
}
