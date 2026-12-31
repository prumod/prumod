import { describe } from "vitest";
import { MemoryCompanyStore } from "../../support/companyStore.js";
import { bind } from "../scenarios/update-the-company-profile.js";

describe("The in-memory CompanyRepository", () => {
  bind(async () => new MemoryCompanyStore());
});
