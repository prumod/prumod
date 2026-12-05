import { Alvara } from "../../domain/Alvara.value.js";
import { Company } from "../../domain/Company.entity.js";
import { CompanyLocation } from "../../domain/CompanyLocation.value.js";
import { SearchRadius } from "../../domain/SearchRadius.value.js";
import type {
  companyAlvaraTable,
  companyTable,
} from "../../infra/outgoing/drizzle/companyTable.server.js";

type CompanyRow = typeof companyTable.$inferSelect;

type AlvaraRow = typeof companyAlvaraTable.$inferSelect;

/** Maps a company between the domain and its Drizzle rows: one company row and its alvará rows. */
export const DrizzleCompanyMapper = {
  toDomain(company: CompanyRow, alvara: readonly AlvaraRow[]) {
    return new Company(
      company.id,
      company.name,
      company.morada,
      CompanyLocation.make({
        label: company.locationLabel,
        latitude: company.latitude,
        longitude: company.longitude,
      }),
      SearchRadius.make(company.radiusKm),
      Alvara.make(alvara.map(({ subcategoria, classe }) => ({ subcategoria, classe }))),
    );
  },

  toAlvaraRows(company: Company) {
    return company.alvara.entries.map((entry) => ({
      companyId: company.id,
      subcategoria: entry.subcategoria,
      classe: entry.classe,
    }));
  },
};
