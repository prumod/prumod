import type { Company, CompanyProfileUpdate } from "../../domain/Company.entity.js";

export interface CompanyRepository {
  get(id: string): Promise<Company | undefined>;
  exists(): Promise<boolean>;
  save(update: CompanyProfileUpdate): Promise<void>;
}
