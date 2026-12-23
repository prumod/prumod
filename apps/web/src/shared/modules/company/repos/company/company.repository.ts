import type { Company, CompanyProfileUpdate } from "../../domain/Company.entity.js";

export interface CompanyRepository {
  /** The company with this id, or undefined. */
  get(id: string): Promise<Company | undefined>;
  /** Whether the installation has a company: the application is not ready without one. */
  exists(): Promise<boolean>;
  /**
   * Saves only the editable profile fields changed in the update, atomically. Of the alvará it saves
   * only the subcategorias the update changes, so what another request saved in the others since the
   * company was read stays.
   */
  save(update: CompanyProfileUpdate): Promise<void>;
}
