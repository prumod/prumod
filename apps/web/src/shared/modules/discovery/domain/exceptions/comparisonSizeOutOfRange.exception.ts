import { Exception } from "@prumod/shared/model";

export class ComparisonSizeOutOfRange extends Exception("ComparisonSizeOutOfRange")<{
  message: string;
}> {}
