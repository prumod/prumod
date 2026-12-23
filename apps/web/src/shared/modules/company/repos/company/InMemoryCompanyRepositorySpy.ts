import { Spy } from "@prumod/shared/model";
import { Alvara } from "../../domain/Alvara.value.js";
import { Company, type CompanyProfileUpdate } from "../../domain/Company.entity.js";
import type { CompanyRepository } from "./company.repository.js";

export class InMemoryCompanyRepositorySpy
  extends Spy<CompanyRepository>
  implements CompanyRepository
{
  private readonly companies = new Map<string, Company>();

  constructor(companies: readonly Company[] = []) {
    super();

    for (const company of companies) this.companies.set(company.id, company);
  }

  /** Puts a company in the repository, as the seed or the profile form does in the database. */
  add(company: Company) {
    this.companies.set(company.id, company);
  }

  async get(id: string) {
    this.record("get", id);

    return this.companies.get(id);
  }

  async exists() {
    this.record("exists");

    return this.companies.size > 0;
  }

  async save(update: CompanyProfileUpdate) {
    this.record("save", update);

    const { company, changes } = update;

    if (changes.length === 0) return;

    const existing = this.companies.get(company.id);

    if (existing === undefined) return;

    const changed = new Set(changes.map((change) => change.field));
    const alvaraChange = changes.find((change) => change.field === "alvara");

    this.companies.set(
      company.id,
      new Company(
        existing.id,
        changed.has("name") ? company.name : existing.name,
        changed.has("morada") ? company.morada : existing.morada,
        existing.location,
        changed.has("radiusKm") ? company.radius : existing.radius,
        alvaraChange === undefined
          ? existing.alvara
          : Alvara.edited(existing.alvara, {
              before: alvaraChange.oldValue,
              after: alvaraChange.newValue,
            }),
      ),
    );
  }
}
