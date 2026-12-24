import { Exception } from "@prumod/shared/model";

export class CategoriaNothingToChange extends Exception("CategoriaNothingToChange")<{
  message: string;
}> {}
