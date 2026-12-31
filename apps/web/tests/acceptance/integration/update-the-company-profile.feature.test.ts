import { describe } from "vitest";
import { DatabaseCompanyStore } from "../../support/databaseCompanyStore.js";
import { bind } from "../scenarios/update-the-company-profile.js";

describe("The Drizzle CompanyRepository", () => {
  bind(() => DatabaseCompanyStore.create());
});
