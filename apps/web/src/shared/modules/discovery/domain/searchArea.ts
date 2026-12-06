import type { Alvara } from "../../company/company.js";

/** Where the search starts and how far it goes: what the radius check needs of the company. */
export type SearchArea = {
  readonly location: { readonly latitude: number; readonly longitude: number };
  readonly radius: number;
};

/** What the company-scoped reads and writes need of the company: its id and its search area. */
export type CompanyArea = SearchArea & { readonly id: string };

/** What the listing needs of the company: its id, its search area and its alvará. */
export type ListingCompany = CompanyArea & {
  readonly alvara?: Alvara;
};
