import { Exception } from "@prumod/shared/model";

/** Refused when a selection names lotes that the table does not list. */
export class LotesNotListed extends Exception("LotesNotListed")<{
  message: string;
  readonly unlistedLoteIds: readonly string[];
}> {}
