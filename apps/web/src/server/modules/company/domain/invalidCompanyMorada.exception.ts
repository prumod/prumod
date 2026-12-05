import { Exception } from "@prumod/shared/model";

export class InvalidCompanyMorada extends Exception("InvalidCompanyMorada")<{ message: string }> {
  constructor() {
    super({ message: "The company morada must be 1 to 500 characters." });
  }
}
