// The company module's public entry: the domain, framework-free. The Drizzle repository and the
// seed are in company.server.ts.
export type { AlvaraEntry } from "./domain/Alvara.value.js";

export { Alvara } from "./domain/Alvara.value.js";

export type {
  CompanyFieldChange,
  CompanyProfile,
  CompanyProfilePatch,
  CompanyProfileUpdate,
} from "./domain/Company.entity.js";

export { Company } from "./domain/Company.entity.js";

export type { CompanyRepository } from "./repos/company/company.repository.js";

export { CompanyLocation } from "./domain/CompanyLocation.value.js";

export { SearchRadius } from "./domain/SearchRadius.value.js";

export { InMemoryCompanyRepository } from "./repos/company/InMemoryCompanyRepository.js";

export { companyActions } from "./useCases/updateCompanyProfile/companyActions.js";

export { presentUpdateCompanyProfileStep } from "./useCases/updateCompanyProfile/updateCompanyProfile.presenter.js";

export {
  updateCompanyProfileInputSchema,
  type UpdateCompanyProfileInput,
} from "./useCases/updateCompanyProfile/updateCompanyProfile.schema.js";

export {
  UpdateCompanyProfileUseCase,
  type UpdateCompanyProfileResult,
} from "./useCases/updateCompanyProfile/updateCompanyProfile.useCase.js";
