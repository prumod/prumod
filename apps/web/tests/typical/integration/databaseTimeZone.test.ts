import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { account, session, user, verification } from "@prumod/db/schema/auth";
import { concursoTable, entidadeAdjudicanteTable } from "@prumod/db/schema/concursos";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/neon-http/migrator";
import { describe, expect, it } from "vitest";
import {
  createDisposableDatabase,
  type DisposableDatabase,
} from "../../support/disposableDatabase.js";

// Typical tests: what the tables store does not depend on the time zone of the database's sessions,
// and neither did the migration that gave Better Auth's columns a time zone.

const migrationsFolder = fileURLToPath(
  new URL("../../../../../packages/db/migrations", import.meta.url),
);

const useTimeZone = async ({ admin }: DisposableDatabase, zone: string) => {
  const { rows } = await admin.query<{ name: string }>(
    "SELECT quote_ident(current_database()) AS name",
  );

  await admin.query(`ALTER DATABASE ${rows[0]!.name} SET timezone TO '${zone}'`);
};

// The migrations before the one that converts Better Auth's columns, in a folder of their own.
const migrationsBeforeConversion = () => {
  const names = readdirSync(migrationsFolder).toSorted();

  const conversion = names.findIndex((name) =>
    /ALTER TABLE "session"\s+ALTER COLUMN "expiresAt" SET DATA TYPE/.test(
      readFileSync(join(migrationsFolder, name, "migration.sql"), "utf8"),
    ),
  );

  expect(conversion).toBeGreaterThan(0);

  const folder = mkdtempSync(join(tmpdir(), "prumod-migrations-"));

  names
    .slice(0, conversion)
    .forEach((name) =>
      cpSync(join(migrationsFolder, name), join(folder, name), { recursive: true }),
    );

  return folder;
};

describe.each(["Asia/Kolkata", "America/Los_Angeles"])(
  "a database whose sessions are in %s",
  (zone) => {
    it("stores and reads every instant as UTC, and a calendar date as itself", async () => {
      const database = await createDisposableDatabase();

      try {
        await useTimeZone(database, zone);

        const { rows: settings } = await database.db.execute<{ zone: string; now: string }>(
          sql`SELECT current_setting('timezone') AS zone, extract(epoch FROM now())::text AS now`,
        );

        expect(settings[0]!.zone).toBe(zone);

        // Written by the column defaults: the database's own clock.
        await database.db
          .insert(user)
          .values({ id: "ana", name: "Ana", email: "ana@exemplo.test" });

        const [ana] = await database.db.select().from(user);
        const databaseNow = Number(settings[0]!.now) * 1000;

        expect(Math.abs(ana!.createdAt.getTime() - databaseNow)).toBeLessThan(60_000);

        // Written by the application, in the hour that Los Angeles's spring change skips.
        const expiresAt = new Date("2027-03-14T10:30:00Z");

        await database.db
          .insert(session)
          .values({ id: "session-ana", token: "token", userId: "ana", expiresAt });

        const [stored] = await database.db.select().from(session);

        expect(stored!.expiresAt).toEqual(expiresAt);

        const [entidade] = await database.db
          .insert(entidadeAdjudicanteTable)
          .values({ nipcFlag: true, designacao: "Município", designacaoNormalizada: "municipio" })
          .returning();

        await database.db.insert(concursoTable).values({
          entidadeId: entidade!.id,
          titulo: "Escola",
          texto: "Texto",
          publicationDate: "2027-03-14",
          deadline: expiresAt,
          alterado: false,
          intencaoCancelamento: false,
          lotesAlterados: false,
        });

        const [concurso] = await database.db.select().from(concursoTable);

        expect(concurso).toMatchObject({ publicationDate: "2027-03-14", deadline: expiresAt });
      } finally {
        await database.close();
      }
    }, 60_000);

    it("keeps the instant of every login stored before the columns had a time zone", async () => {
      const folder = migrationsBeforeConversion();

      try {
        const database = await createDisposableDatabase(folder);

        try {
          await useTimeZone(database, zone);

          const { rows } = await database.db.execute<{ zone: string }>(
            sql`SELECT current_setting('timezone') AS zone`,
          );

          expect(rows[0]!.zone).toBe(zone);

          await database.db.execute(sql`
            INSERT INTO "user" ("id", "name", "email", "createdAt", "updatedAt")
            VALUES ('ana', 'Ana', 'ana@exemplo.test', '2026-12-01 09:00:00.123', '2026-12-02 09:00:00')`);
          await database.db.execute(sql`
            INSERT INTO "session" ("id", "token", "userId", "expiresAt", "createdAt", "updatedAt")
            VALUES ('s', 't', 'ana', '2027-03-14 10:30:00', '2026-12-03 09:00:00', '2026-12-04 09:00:00')`);
          await database.db.execute(sql`
            INSERT INTO "account" ("id", "accountId", "providerId", "userId", "accessTokenExpiresAt",
              "refreshTokenExpiresAt", "createdAt", "updatedAt")
            VALUES ('a', 'a', 'google', 'ana', '2026-12-05 09:00:00', '2027-11-07 09:30:00',
              '2026-12-06 09:00:00', '2026-12-07 09:00:00'),
              ('b', 'b', 'google', 'ana', NULL, NULL, '2026-12-06 09:00:00', '2026-12-07 09:00:00')`);
          await database.db.execute(sql`
            INSERT INTO "verification" ("id", "identifier", "value", "expiresAt", "createdAt", "updatedAt")
            VALUES ('v', 'i', 'v', '2026-12-08 09:00:00', '2026-12-09 09:00:00', '2026-12-10 09:00:00')`);

          await migrate(database.db, { migrationsFolder });

          expect(await database.db.select().from(user)).toMatchObject([
            {
              createdAt: new Date("2026-12-01T09:00:00.123Z"),
              updatedAt: new Date("2026-12-02T09:00:00Z"),
            },
          ]);
          expect(await database.db.select().from(session)).toMatchObject([
            {
              expiresAt: new Date("2027-03-14T10:30:00Z"),
              createdAt: new Date("2026-12-03T09:00:00Z"),
              updatedAt: new Date("2026-12-04T09:00:00Z"),
            },
          ]);
          expect(await database.db.select().from(account).orderBy(account.id)).toMatchObject([
            {
              accessTokenExpiresAt: new Date("2026-12-05T09:00:00Z"),
              refreshTokenExpiresAt: new Date("2027-11-07T09:30:00Z"),
              createdAt: new Date("2026-12-06T09:00:00Z"),
              updatedAt: new Date("2026-12-07T09:00:00Z"),
            },
            { accessTokenExpiresAt: null, refreshTokenExpiresAt: null },
          ]);
          expect(await database.db.select().from(verification)).toMatchObject([
            {
              expiresAt: new Date("2026-12-08T09:00:00Z"),
              createdAt: new Date("2026-12-09T09:00:00Z"),
              updatedAt: new Date("2026-12-10T09:00:00Z"),
            },
          ]);
        } finally {
          await database.close();
        }
      } finally {
        rmSync(folder, { recursive: true });
      }
    }, 60_000);
  },
);
