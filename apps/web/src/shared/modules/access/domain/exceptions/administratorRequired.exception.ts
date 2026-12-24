import { Exception } from "@prumod/shared/model";

export class AdministratorRequired extends Exception("AdministratorRequired")<{
  message: string;
}> {
  constructor() {
    super({ message: "Requer administrador." });
  }
}
