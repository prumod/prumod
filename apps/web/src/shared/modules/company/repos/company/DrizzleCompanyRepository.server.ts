import { asc, eq } from "drizzle-orm";
import type { Database } from "@prumod/db";
import { Alvara } from "../../domain/Alvara.value.js";
import { Company, type CompanyProfileUpdate } from "../../domain/Company.entity.js";
import { CompanyLocation } from "../../domain/CompanyLocation.value.js";
import { SearchRadius } from "../../domain/SearchRadius.value.js";
import type { CompanyRepository } from "./company.repository.js";
import {
  companyAlvaraTable,
  companyTable,
} from "../../infra/outgoing/drizzle/companyTable.server.js";

function toCompany(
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

    return toCompany(
      first.company,
      rows.flatMap(({ alvara }) => (alvara === null ? [] : [alvara])),
    );
  }

  async exists() {
    const rows = await this.db.select({ id: companyTable.id }).from(companyTable).limit(1);

    return rows.length > 0;
  }

  async save({ company, changes }: CompanyProfileUpdate) {
    if (changes.length === 0) return;

    const changed = new Set(changes.map((change) => change.field));
    const columns: Partial<typeof companyTable.$inferInsert> = { updatedAt: new Date() };

    if (changed.has("name")) columns.name = company.name;

    if (changed.has("morada")) columns.morada = company.morada;

    if (changed.has("radiusKm")) columns.radiusKm = company.radius;

    const updateCompany = this.db
      .update(companyTable)
      .set(columns)
      .where(eq(companyTable.id, company.id));

    if (!changed.has("alvara")) {
      await this.db.batch([updateCompany]);

      return;
    }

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
