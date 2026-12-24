import { Exception } from "@prumod/shared/model";

export class InvalidCompanyProfile extends Exception("InvalidCompanyProfile")<{
  message: string;
}> {
  constructor() {
    super({ message: "Os dados do perfil da empresa são inválidos." });
  }
}
