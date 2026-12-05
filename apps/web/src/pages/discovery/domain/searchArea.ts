import { SearchRadius } from "../../../server/modules/company/company.js";

/** Where the search starts and how far it goes: what the listing needs of the company. */
export type SearchArea = {
  readonly location: { readonly latitude: number; readonly longitude: number };
  readonly radius: SearchRadius;
};
