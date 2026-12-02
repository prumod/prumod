import type { Company, CompanyRepository } from "./company.js";

export class InMemoryCompanyRepository implements CompanyRepository {
  private readonly companies = new Map<string, Company>();

  constructor(companies: readonly Company[] = []) {
    for (const company of companies) this.companies.set(company.id, company);
  }

  /** Puts a company in the repository, as the seed or the profile form does in the database. */
  add(company: Company) {
    this.companies.set(company.id, company);
  }

  async get(id: string) {
    return this.companies.get(id);
  }

  async exists() {
    return this.companies.size > 0;
  }

  async save(company: Company) {
    const existing = this.companies.get(company.id);

    if (existing === undefined) return;

    this.companies.set(company.id, company);
  }
}
