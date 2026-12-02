import type { Company } from "./company.entity.js";

export interface CompanyRepository {
  /** The company with this id, or undefined. */
  get(id: string): Promise<Company | undefined>;
  /** Whether the installation has a company: the application is not ready without one. */
  exists(): Promise<boolean>;
  /** Saves the company's editable profile (name, morada, radius and alvará). */
  save(company: Company): Promise<void>;
}
