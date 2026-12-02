import { asc, eq } from "drizzle-orm";
import type { Database } from "@prumod/db";
import { Alvara } from "../domain/alvara.valueObject.js";
import { Company } from "../domain/company.entity.js";
import type { CompanyRepository } from "../domain/company.repository.js";
import { CompanyLocation } from "../domain/companyLocation.valueObject.js";
import { Radius } from "../domain/radius.valueObject.js";
import { companyAlvaraTable, companyTable } from "./companyTable.js";

export class DrizzleCompanyRepository implements CompanyRepository {
  constructor(private readonly db: Database) {}

  async get(id: string) {
    const rows = await this.db
      .select({ company: companyTable, alvara: companyAlvaraTable })
      .from(companyTable)
      .leftJoin(companyAlvaraTable, eq(companyAlvaraTable.companyId, companyTable.id))
      .where(eq(companyTable.id, id))
      .orderBy(asc(companyAlvaraTable.subcategoria));

    const [first] = rows;

    if (first === undefined) return undefined;

    const { company } = first;

    return new Company(
      company.id,
      company.name,
      company.morada,
      CompanyLocation.of(company.locationLabel, company.latitude, company.longitude),
      Radius.of(company.radiusKm),
      Alvara.of(
        rows.flatMap(({ alvara }) =>
          alvara === null ? [] : [{ subcategoria: alvara.subcategoria, classe: alvara.classe }],
        ),
      ),
    );
  }

  async exists() {
    const rows = await this.db.select({ id: companyTable.id }).from(companyTable).limit(1);

    return rows.length > 0;
  }

  async save(company: Company) {
    const updateCompany = this.db
      .update(companyTable)
      .set({
        name: company.name,
        morada: company.morada,
        radiusKm: company.radius.km,
        updatedAt: new Date(),
      })
      .where(eq(companyTable.id, company.id));

    const deleteAlvara = this.db
      .delete(companyAlvaraTable)
      .where(eq(companyAlvaraTable.companyId, company.id));

    if (company.alvara.entries.length === 0) {
      await this.db.batch([updateCompany, deleteAlvara]);

      return;
    }

    const insertAlvara = this.db.insert(companyAlvaraTable).values(
      company.alvara.entries.map((entry) => ({
        companyId: company.id,
        subcategoria: entry.subcategoria,
        classe: entry.classe,
      })),
    );

    await this.db.batch([updateCompany, deleteAlvara, insertAlvara]);
  }
}
