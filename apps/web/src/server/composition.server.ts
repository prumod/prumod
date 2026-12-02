import type { Company, CompanyRepository } from "./modules/company/company.js";
import { companyActions, UpdateCompanyProfileUseCase } from "../pages/company/company.js";
import { ActionCatalogue } from "../shared/actions/actions.js";
import type { ActionContext } from "../shared/actions/actions.js";

/**
 * Builds the web app's ActionCatalogue from its feature action registrations
 * (design «Action catalogue», «Module map»).
 */
export function createActionCatalogue(companies: CompanyRepository) {
  const updateCompanyProfile = new UpdateCompanyProfileUseCase(companies);

  return new ActionCatalogue<ActionContext<Company>>([...companyActions(updateCompanyProfile)]);
}
