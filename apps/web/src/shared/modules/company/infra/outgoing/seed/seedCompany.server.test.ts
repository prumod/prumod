import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../../../tests/support/disposableDatabase.js";
import { companyTable } from "../drizzle/companyTable.server.js";
import { seedCompany } from "./seedCompany.server.js";

const seed = {
  name: "Prumod de teste",
  morada: "Rua de teste, 1",
  locationLabel: "Leiria",
  latitude: 39.7436,
  longitude: -8.8071,
};

describe("seedCompany", () => {
  let database: DisposableDatabase;

  beforeEach(async () => {
    database = await createDisposableDatabase();
  });

  afterEach(async () => {
    await database.close();
  });

  it("produces the same single company row when run twice sequentially", async () => {
    await seedCompany(database.db, seed);
    const afterFirst = await database.db.select().from(companyTable);

    await seedCompany(database.db, seed);
    const afterSecond = await database.db.select().from(companyTable);

    expect(afterFirst).toHaveLength(1);
    expect(afterSecond).toEqual(afterFirst);
  });

  it("inserts only one company row when two runs race on an empty database", async () => {
    await Promise.all([seedCompany(database.db, seed), seedCompany(database.db, seed)]);

    const rows = await database.db.select().from(companyTable);

    expect(rows).toHaveLength(1);
  });
});
