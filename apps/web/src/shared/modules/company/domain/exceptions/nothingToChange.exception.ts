import { Exception } from "@prumod/shared/model";

export class NothingToChange extends Exception("NothingToChange")<{
  message: string;
}> {
  constructor() {
    super({ message: "O perfil da empresa não tem alterações para guardar." });
  }
}
