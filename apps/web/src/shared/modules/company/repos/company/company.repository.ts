import type { Company, CompanyProfileUpdate } from "../../domain/Company.entity.js";

export interface CompanyRepository {
  /** The company with this id, or undefined. */
  get(id: string): Promise<Company | undefined>;
  /** Whether the installation has a company: the application is not ready without one. */
  exists(): Promise<boolean>;
  /** Saves only the editable profile fields changed in the update, atomically. */
  save(update: CompanyProfileUpdate): Promise<void>;
}
