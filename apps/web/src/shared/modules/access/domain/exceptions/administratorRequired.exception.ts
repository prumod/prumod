import { Exception } from "@prumod/shared/model";

/** Refused when the caller is not an approved administrator. */
export class AdministratorRequired extends Exception("AdministratorRequired")<{
  message: string;
}> {
  constructor() {
    super({ message: "Requer administrador." });
  }
}
