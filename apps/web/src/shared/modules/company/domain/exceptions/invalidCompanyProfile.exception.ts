import { Exception } from "@prumod/shared/model";

/** Refused when a profile update has a value the company cannot take (a name, morada, radius or alvará). */
export class InvalidCompanyProfile extends Exception("InvalidCompanyProfile")<{
  message: string;
}> {
  constructor() {
    super({ message: "Os dados do perfil da empresa são inválidos." });
  }
}
