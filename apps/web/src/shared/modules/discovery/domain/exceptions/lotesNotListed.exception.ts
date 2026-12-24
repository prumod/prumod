import { Exception } from "@prumod/shared/model";

export class LotesNotListed extends Exception("LotesNotListed")<{
  message: string;
  readonly unlistedLoteIds: readonly string[];
}> {}
