import { Exception } from "@prumod/shared/model";

export class InvalidContextText extends Exception("InvalidContextText")<{ message: string }> {
  constructor(message: string) {
    super({ message });
  }
}
