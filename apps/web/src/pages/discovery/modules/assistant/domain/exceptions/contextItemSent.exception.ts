import { Exception } from "@prumod/shared/model";

export class ContextItemSent extends Exception("ContextItemSent")<{ message: string }> {
  constructor() {
    super({
      message: "Este item já foi enviado ao assistente, por isso não se edita nem se apaga.",
    });
  }
}
