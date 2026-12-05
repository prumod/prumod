import { Exception } from "@prumod/shared/model";

export class MissingLocationLabel extends Exception("MissingLocationLabel")<{ message: string }> {
  constructor() {
    super({ message: "The company's location needs a place name." });
  }
}
