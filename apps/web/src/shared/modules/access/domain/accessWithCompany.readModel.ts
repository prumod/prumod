import type { Company } from "../../company/company.js";
import type { Access } from "./Access.entity.js";

export type AccessWithCompanyReadModel = {
  readonly access: Access;
  readonly company: () => Company | undefined;
};
