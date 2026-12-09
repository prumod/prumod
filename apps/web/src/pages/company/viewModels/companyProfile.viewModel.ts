import type { AlvaraEntry } from "../../../shared/modules/company/company.js";
import type { CompanyProfileOutputDto } from "../../../shared/modules/company/useCases/updateCompanyProfile/updateCompanyProfile.controller.js";

/** The editable and fixed fields that the company profile page shows. */
export type CompanyProfileViewModel = {
  readonly name: string;
  readonly morada: string;
  readonly locationLabel: string;
  readonly radiusKm: number;
  readonly alvara: readonly AlvaraEntry[];
};

export const CompanyProfileViewModel = {
  fromDto(profile: CompanyProfileOutputDto): CompanyProfileViewModel {
    return {
      name: profile.name,
      morada: profile.morada,
      locationLabel: profile.locationLabel,
      radiusKm: profile.radiusKm,
      alvara: profile.alvara,
    };
  },
};
