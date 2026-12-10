import { Exception } from "@prumod/shared/model";

/**
 * Returned when the origin answers 401: its assertion check or its session and access check
 * refused the request. The origin never says which, so neither does this.
 */
export class OriginUnauthorized extends Exception("OriginUnauthorized")<{ message: string }> {
  constructor() {
    super({ message: "O assistente local recusou o pedido." });
  }
}
