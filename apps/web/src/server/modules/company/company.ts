// The company module's public entry: the domain, framework-free. The Drizzle repository and the
// seed are in company.server.ts.
export type { AlvaraEntry } from "./domain/alvara.valueObject.js";

export { Alvara } from "./domain/alvara.valueObject.js";

export type {
  CompanyFieldChange,
  CompanyProfile,
  CompanyProfilePatch,
  CompanyProfileUpdate,
} from "./domain/company.entity.js";

export { Company } from "./domain/company.entity.js";

export type { CompanyRepository } from "./domain/company.repository.js";

export { CompanyLocation } from "./domain/companyLocation.valueObject.js";

export { SearchRadius } from "./domain/searchRadius.valueObject.js";
