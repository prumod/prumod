import { Exception } from "@prumod/shared/model";

/** Refused when a place name is a place the company's radius does not admit. */
export class FilterNameOutsideRadius extends Exception("FilterNameOutsideRadius")<{
  message: string;
}> {}
