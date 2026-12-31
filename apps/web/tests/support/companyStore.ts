import { Company } from "../../src/shared/modules/company/company.js";
import type { CompanyRepository } from "../../src/shared/modules/company/company.js";
import { InMemoryCompanyRepositorySpy } from "../../src/shared/modules/company/company.js";

export interface CompanyStore {
  reset(companies: readonly Company[]): Promise<void>;
  repository(): CompanyRepository;
  close(): Promise<void>;
}

export class MemoryCompanyStore implements CompanyStore {
  private repo = new InMemoryCompanyRepositorySpy();

  async reset(companies: readonly Company[]) {
    this.repo = new InMemoryCompanyRepositorySpy(companies);
  }

  repository() {
    return this.repo;
  }

  async close() {}
}
