import { err, Exception, ok, Value } from "@prumod/shared/model";

export class InvalidSearchRadius extends Exception("InvalidSearchRadius")<{
  message: string;
  km: number;
}> {
  constructor(km: number) {
    super({ km, message: `The search radius is a whole number of km from 1 to 200: ${km}.` });
  }
}

const MAX_KM = 200;

/** The company's search radius, in whole kilometres from 1 to 200. */
export type SearchRadius = Value<"SearchRadius", number>;

export const SearchRadius = {
  make: Value.make<SearchRadius>()((km: number) =>
    Number.isInteger(km) && km >= 1 && km <= MAX_KM ? ok(km) : err(new InvalidSearchRadius(km)),
  ),

  /** 50 km, the search radius a new company starts with. */
  default: () => SearchRadius.make(50),
};
