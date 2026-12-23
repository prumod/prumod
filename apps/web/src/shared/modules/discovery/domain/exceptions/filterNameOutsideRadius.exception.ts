import { Exception } from "@prumod/shared/model";

export class FilterNameOutsideRadius extends Exception("FilterNameOutsideRadius")<{
  message: string;
}> {}
