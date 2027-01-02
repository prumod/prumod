import { Alvara } from "../../domain/Alvara.value.js";
import { Company } from "../../domain/Company.entity.js";
import { CompanyLocation } from "../../domain/CompanyLocation.value.js";
import { SearchRadius } from "../../domain/SearchRadius.value.js";
import type {
  companyAlvaraTable,
  companyTable,
} from "../../infra/outgoing/drizzle/companyTable.server.js";

export function toCompany(
  company: typeof companyTable.$inferSelect,
  alvara: readonly (typeof companyAlvaraTable.$inferSelect)[],
) {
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
}
