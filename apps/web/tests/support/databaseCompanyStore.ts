import { createDb } from "@prumod/db";
import { Company } from "../../src/shared/modules/company/company.js";
import {
  companyAlvaraTable,
  companyTable,
  DrizzleCompanyRepository,
} from "../../src/shared/modules/company/company.server.js";
import { createDisposableDatabase } from "./disposableDatabase.js";
import type { DisposableDatabase } from "./disposableDatabase.js";
import type { CompanyStore } from "./companyStore.js";

export class DatabaseCompanyStore implements CompanyStore {
  private readonly webRepo: DrizzleCompanyRepository;

  private constructor(private readonly database: DisposableDatabase) {
    this.webRepo = new DrizzleCompanyRepository(
      createDb({ DATABASE_URL: database.urlAs("cairn_web") }),
    );
  }

  static async create() {
    return new DatabaseCompanyStore(await createDisposableDatabase());
  }

  async reset(companies: readonly Company[]) {
    await this.database.admin.query("DELETE FROM company_alvara; DELETE FROM company");

    for (const company of companies) {
      await this.database.db.insert(companyTable).values({
        id: company.id,
        name: company.name,
        morada: company.morada,
        locationLabel: company.location.value,
        latitude: company.location.latitude,
        longitude: company.location.longitude,
        radiusKm: company.radius,
      });

      if (company.alvara.entries.length > 0) {
        await this.database.db.insert(companyAlvaraTable).values(
          company.alvara.entries.map((entry) => ({
            companyId: company.id,
            subcategoria: entry.subcategoria,
            classe: entry.classe,
          })),
        );
      }
    }
  }

  repository() {
    return this.webRepo;
  }

  close() {
    return this.database.close();
  }
}
