import type { Company } from "./company.entity.js";

export interface CompanyRepository {
  /** The company with this id, or undefined. */
  get(id: string): Promise<Company | undefined>;
  /** Whether the installation has a company: the application is not ready without one. */
  exists(): Promise<boolean>;
}
