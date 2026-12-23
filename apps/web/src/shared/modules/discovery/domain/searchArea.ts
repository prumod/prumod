import type { Alvara } from "../../company/company.js";

export type SearchArea = {
  readonly location: { readonly latitude: number; readonly longitude: number };
  readonly radius: number;
};

export type CompanyArea = SearchArea & { readonly id: string };

export type ListingCompany = CompanyArea & {
  readonly alvara?: Alvara;
};
