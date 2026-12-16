import { sql } from "drizzle-orm";
import { afterAll, expect } from "vitest";
import { feature } from "../../../../../features/discovery/fictional-data.feature";
import {
  seedDiscoveryInto,
  seedTargetOf,
} from "../../../src/shared/modules/discovery/discovery.server.js";
import { createDisposableDatabase } from "../../support/disposableDatabase.js";
import type { DisposableDatabase } from "../../support/disposableDatabase.js";

// High-value tests of where the fictional discovery data goes (`bun run seed:dev`, run by
// `bun run dev:db` and by the demo stage's deploy with SEED_STAGE=demo): the target that the
// database URL and the stage name, and the refusal of a database with real data, against the
// disposable database. The disposable database is local, so the demo's checks run on it through
// `seedDiscoveryInto`, as the demo deploy runs them on the demo database.

const databases: DisposableDatabase[] = [];

async function freshDatabase() {
  const database = await createDisposableDatabase();

  databases.push(database);

  return database;
}

async function concursoCount(database: DisposableDatabase) {
  const { rows } = await database.db.execute<{ total: string }>(
    sql`SELECT count(*)::text AS total FROM concurso`,
  );

  return Number(rows[0]?.total);
}

const realData = {
  "uma pessoa que entrou com Google": (database: DisposableDatabase) =>
    database.db.execute(sql`
      INSERT INTO "user" (id, name, email, "emailVerified")
      VALUES ('user-ana', 'Ana', 'ana@exemplo.test', true)`),
  "um concurso recolhido do Diário da República": async (database: DisposableDatabase) => {
    await database.db.execute(sql`
      INSERT INTO entidade_adjudicante (id, nipc_flag, designacao, designacao_normalizada)
      VALUES ('00000000-0000-4000-8000-000000000001', true, 'Município real', 'municipio real')`);
    await database.db.execute(sql`
      INSERT INTO concurso (entidade_id, titulo, texto, publication_date, alterado,
        intencao_cancelamento, lotes_alterados)
      VALUES ('00000000-0000-4000-8000-000000000001', 'Concurso recolhido', 'Texto',
        '2026-12-01', false, false, false)`);
  },
} as const;

feature
  .scenario(
    "Os dados fictícios só vão para a base de dados local, ou para a da demonstração quando a demonstração os pede",
  )
  .when(
    "se pede para gravar os dados fictícios na base de dados em «<anfitrião>», com o estágio «<estágio>»",
  )((_context, { rawExample }) => {
    const stage = rawExample["estágio"]!;
    const DATABASE_URL = `postgres://owner:secret@${rawExample["anfitrião"]!}/neondb`;

    const env = stage === "nenhum" ? { DATABASE_URL } : { DATABASE_URL, SEED_STAGE: stage };

    try {
      return { target: seedTargetOf(env), refused: undefined };
    } catch (error) {
      return { target: undefined, refused: error };
    }
  })
  .then("<resultado>")(({ target, refused }, { rawExample }) => {
    const expected = {
      "os dados vão para a base de dados local": "local",
      "os dados vão para a base de dados da demonstração": "demo",
      "o pedido é recusado antes de ligar à base de dados": undefined,
    }[rawExample["resultado"]!];

    // result verification: seedTargetOf runs before seedLocalDiscovery connects
    expect(target).toBe(expected);

    if (expected === undefined)
      expect(refused).toEqual(
        expect.objectContaining({
          message: expect.stringContaining("goes only into the local development database"),
        }),
      );
  })
  .scenario("A demonstração recebe os dados fictícios, e recebê-los outra vez não duplica nada")
  .given("que a base de dados da demonstração só tem o convidado só de leitura")(async () => {
    const database = await freshDatabase();

    await database.db.execute(sql`
      INSERT INTO "user" (id, name, email, "emailVerified")
      VALUES ('guest', 'Convidado', 'convidado@prumod.invalid', true)`);

    return { database };
  })
  .when("a demonstração grava os dados fictícios duas vezes")(async ({ database }) => {
    await seedDiscoveryInto(database.db, "demo");

    return { database, written: await seedDiscoveryInto(database.db, "demo") };
  })
  .then("a base de dados tem cada concurso fictício uma vez")(async ({ database, written }) => {
    // state verification
    expect(written.concursos).toBeGreaterThan(0);
    expect(await concursoCount(database)).toBe(written.concursos);
  })
  .scenario("Uma base de dados com dados reais não recebe os dados fictícios")
  .given("que a base de dados tem <dado real>")(async (_context, { rawExample }) => {
    const database = await freshDatabase();
    // SAFETY: the examples name only the keys of realData.
    const kind = rawExample["dado real"] as keyof typeof realData;

    await realData[kind](database);

    return { database, before: await concursoCount(database) };
  })
  .when("a demonstração grava os dados fictícios")(async ({ database, before }) => ({
    database,
    before,
    refused: await seedDiscoveryInto(database.db, "demo").then(
      () => undefined,
      (error: Error) => error,
    ),
  }))
  .then("a gravação é recusada")(({ database, before, refused }) => {
    // result verification
    expect(refused).toEqual(
      expect.objectContaining({ message: expect.stringContaining("Nothing was written.") }),
    );

    return { database, before };
  })
  .and("a base de dados não tem nenhum concurso fictício")(async ({ database, before }) => {
    // state verification
    expect(await concursoCount(database)).toBe(before);
  })
  .run({ timeout: 120_000 });

afterAll(async () => {
  await Promise.all(databases.map((database) => database.close()));
}, 60_000);
