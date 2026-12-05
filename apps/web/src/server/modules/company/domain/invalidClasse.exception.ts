import { Exception } from "@prumod/shared/model";

export class InvalidClasse extends Exception("InvalidClasse")<{ message: string; classe: number }> {
  constructor(classe: number) {
    super({ classe, message: `The classe is a whole number from 1 to 9: ${classe}.` });
  }
}
