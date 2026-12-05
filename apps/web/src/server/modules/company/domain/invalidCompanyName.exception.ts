import { Exception } from "@prumod/shared/model";

export class InvalidCompanyName extends Exception("InvalidCompanyName")<{ message: string }> {
  constructor() {
    super({ message: "The company name must be 1 to 200 characters." });
  }
}
