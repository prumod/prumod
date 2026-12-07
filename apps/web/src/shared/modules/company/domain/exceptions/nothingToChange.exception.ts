import { Exception } from "@prumod/shared/model";

/** Refused when a profile update changes no field of the company. */
export class NothingToChange extends Exception("NothingToChange")<{
  message: string;
}> {
  constructor() {
    super({ message: "O perfil da empresa não tem alterações para guardar." });
  }
}
