import { Exception } from "@prumod/shared/model";

/** Refused when a comparison asks for fewer than 2 or more than 4 lotes. */
export class ComparisonSizeOutOfRange extends Exception("ComparisonSizeOutOfRange")<{
  message: string;
}> {}
