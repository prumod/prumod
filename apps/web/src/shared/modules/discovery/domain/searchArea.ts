import type { Alvara } from "../../company/company.js";

/** Where the search starts and how far it goes: what the radius check needs of the company. */
export type SearchArea = {
  readonly location: { readonly latitude: number; readonly longitude: number };
  readonly radius: number;
};

/** What the listing needs of the company: its search area and its alvará. */
export type ListingCompany = SearchArea & {
  readonly alvara?: Alvara;
};
