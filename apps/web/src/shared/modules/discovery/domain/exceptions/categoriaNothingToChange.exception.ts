import { Exception } from "@prumod/shared/model";

/** Refused when a categoria change would leave the lote's manual categoria as it is. */
export class CategoriaNothingToChange extends Exception("CategoriaNothingToChange")<{
  message: string;
}> {}
