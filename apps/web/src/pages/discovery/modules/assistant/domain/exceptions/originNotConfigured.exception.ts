import { Exception } from "@prumod/shared/model";

export class OriginNotConfigured extends Exception("OriginNotConfigured")<{ message: string }> {
  constructor() {
    super({ message: "O assistente local não está configurado neste ambiente." });
  }
}
