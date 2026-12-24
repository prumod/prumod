import { Exception } from "@prumod/shared/model";

export class OriginUnauthorized extends Exception("OriginUnauthorized")<{ message: string }> {
  constructor() {
    super({ message: "O assistente local recusou o pedido." });
  }
}
