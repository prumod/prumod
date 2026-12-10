import { Exception } from "@prumod/shared/model";

/** Returned when the stage has no assistant origin configured: the local and test stages, or a deploy without its secrets. */
export class OriginNotConfigured extends Exception("OriginNotConfigured")<{ message: string }> {
  constructor() {
    super({ message: "O assistente local não está configurado neste ambiente." });
  }
}
