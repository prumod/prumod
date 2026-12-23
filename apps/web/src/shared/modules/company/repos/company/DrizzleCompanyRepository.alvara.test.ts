import { randomUUID } from "node:crypto";
import { createDb } from "@prumod/db";
import { subcategorias } from "@prumod/shared/categorias";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../../../../../tests/support/disposableDatabase.js";
import { profileInputOf, UpdateCompanyProfileUseCase } from "../../company.js";
import {
  companyAlvaraTable,
  companyTable,
  DrizzleCompanyRepository,
} from "../../company.server.js";

// People who save the alvará at the same time. PostgreSQL alone decides the interleaving, so the
// in-memory adapter has no counterpart; the shared behaviour is in the contract test.

const REQUESTS = 50;

describe("50 people change the alvará at the same time", { timeout: 60_000 }, () => {
  let database: DisposableDatabase;

  beforeAll(async () => {
    database = await createDisposableDatabase();
  });

  afterAll(async () => {
    await database.close();
  });

  it("keeps the change of each one, each to another subcategoria of the same profile", async () => {
    const id = randomUUID();
    // The first ten people remove a subcategoria, the others add one; nobody changes the last nine.
    const changed = subcategorias.slice(0, REQUESTS).map((each) => each.id);
    const removed = changed.slice(0, 10);
    const added = changed.slice(10);
    const untouched = subcategorias.slice(REQUESTS).map((each) => each.id);
    const held = [...removed, ...untouched].map((subcategoria) => ({ subcategoria, classe: 2 }));

    await database.db.insert(companyTable).values({
      id,
      name: "Prumod de teste",
      morada: "Rua de teste, 1",
      locationLabel: "Leiria",
      latitude: 39.7436,
      longitude: -8.8071,
    });
    await database.db
      .insert(companyAlvaraTable)
      .values(held.map((entry) => ({ companyId: id, ...entry })));

    const repository = new DrizzleCompanyRepository(
      createDb({ DATABASE_URL: database.urlAs("cairn_web") }),
    );

    const updateCompanyProfile = new UpdateCompanyProfileUseCase(repository);

    // Every page was opened before the first save. Each request then loads the company itself, as the
    // controller does, so some see the changes of others and some do not.
    const results = await Promise.all(
      changed.map(async (subcategoria, index) => {
        const company = (await repository.get(id))!;

        const form = {
          alvara: {
            before: held,
            after: removed.includes(subcategoria)
              ? held.filter((entry) => entry.subcategoria !== subcategoria)
              : [...held, { subcategoria, classe: 5 }],
          },
        };

        return updateCompanyProfile.execute(
          { company, actor: { kind: "person", userId: `user-${index}` }, now: new Date() },
          profileInputOf(company, form),
        );
      }),
    );

    // result verification
    expect(results.filter((result) => result.isOk)).toHaveLength(REQUESTS);
    // state verification
    expect((await repository.get(id))!.alvara.entries).toEqual([
      ...added.map((subcategoria) => ({ subcategoria, classe: 5 })),
      ...untouched.map((subcategoria) => ({ subcategoria, classe: 2 })),
    ]);
  });
});
