// Learning tests for ticket #270 (daily backup: data-only dump, read-only role, restore check), moved from the
// spike for issue #337. Pinned: PostgreSQL 18.6 (the digest in compose.test.yaml), pg 8.23.1 and drizzle-orm
// 1.0.0-rc.4 (apps/web/package.json). The pg_dump and pg_restore on PATH must be major version 18.
// They run only against the throwaway container that ../run.sh starts. Without it, the suite is skipped.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { beforeAll, describe, expect, test } from "vitest";
import { z } from "zod";

type PgEnv = {
  host: string;
  port: string;
  ownerPassword: string;
  backupPassword: string;
  container: string;
};

function readPgEnv(): PgEnv | undefined {
  const {
    LEARNING_PG_HOST,
    LEARNING_PG_PORT,
    LEARNING_OWNER_PW,
    LEARNING_BACKUP_PW,
    LEARNING_CONTAINER,
  } = process.env;

  if (
    !LEARNING_PG_HOST ||
    !LEARNING_PG_PORT ||
    !LEARNING_OWNER_PW ||
    !LEARNING_BACKUP_PW ||
    !LEARNING_CONTAINER
  ) {
    return undefined;
  }

  return {
    host: LEARNING_PG_HOST,
    port: LEARNING_PG_PORT,
    ownerPassword: LEARNING_OWNER_PW,
    backupPassword: LEARNING_BACKUP_PW,
    container: LEARNING_CONTAINER,
  };
}

const pgEnv = readPgEnv();
const bunAvailable = spawnSync("bun", ["--version"]).status === 0;

/** The major version of a PostgreSQL client tool on PATH, or undefined when the tool is missing. */
function clientMajor(tool: string): number | undefined {
  const result = spawnSync(tool, ["--version"], { encoding: "utf8" });

  const match = result.status === 0 ? /(\d+)\.\d+/.exec(result.stdout) : null;

  return match === null ? undefined : Number(match[1]);
}

const pgDumpMajor = clientMajor("pg_dump");
const pgRestoreMajor = clientMajor("pg_restore");
const clientsMissing = pgDumpMajor === undefined || pgRestoreMajor === undefined;

if (pgEnv !== undefined && clientsMissing) {
  console.warn(
    "SKIP backup-pg learning tests: pg_dump and pg_restore (PostgreSQL 18, the server's major version) are not on PATH.",
  );
}

const probePath = fileURLToPath(new URL("./drizzlePoolProbe.ts", import.meta.url));

function requirePg(): PgEnv {
  if (pgEnv === undefined) {
    throw new Error(
      "The PostgreSQL container is not configured; run it through apps/web/tests/learning/run.sh.",
    );
  }

  return pgEnv;
}

function ownerUrl(database: string): string {
  const env = requirePg();

  return `postgresql://postgres:${env.ownerPassword}@${env.host}:${env.port}/${database}`;
}

function backupUrl(database: string): string {
  const env = requirePg();

  return `postgresql://cairn_backup:${env.backupPassword}@${env.host}:${env.port}/${database}`;
}

const DUMP_DB = "learning_dump";
const RESTORE_DB = "learning_restore";

// The seven public collection tables the design dumps (design: "Backup", data model).
const SEVEN = [
  "entidade_adjudicante",
  "entidade_designacao",
  "concurso",
  "anuncio",
  "lote",
  "recolha",
  "recolha_item",
];

async function sql(url: string, statement: string) {
  const pool = new Pool({ connectionString: url });

  try {
    return await pool.query(statement);
  } finally {
    await pool.end();
  }
}

async function migrateTo(url: string, dir: string) {
  const db = drizzle({ connection: url });

  try {
    await migrate(db, { migrationsFolder: dir });
  } finally {
    await db.$client.end();
  }
}

type CommandOutput = { code: number | null; stdout: string; stderr: string };

function run(
  command: string,
  args: string[],
  env: Record<string, string> = {},
): Promise<CommandOutput> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: { ...process.env, ...env } });
    const stdout: string[] = [];
    const stderr: string[] = [];
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk.toString("utf8")));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk.toString("utf8")));
    child.on("error", reject);
    child.on("close", (code) =>
      resolve({ code, stdout: stdout.join(""), stderr: stderr.join("") }),
    );
  });
}

// Drizzle 1.0 migration folder (what packages/db/migrations uses): one folder per migration,
// named <14-digit timestamp>_<name>, each holding migration.sql. No journal. The migrator sorts by name.
function writeMigrationFolder(dir: string, migrations: Array<{ tag: string; sql: string }>) {
  mkdirSync(dir, { recursive: true });
  migrations.forEach((m) => {
    mkdirSync(join(dir, m.tag), { recursive: true });
    writeFileSync(join(dir, m.tag, "migration.sql"), m.sql);
  });
}

const MIGRATION_0000 = `
CREATE TABLE entidade_adjudicante (id uuid PRIMARY KEY, designacao text NOT NULL);
CREATE TABLE entidade_designacao (id uuid PRIMARY KEY,
  entidade_id uuid NOT NULL REFERENCES entidade_adjudicante(id) ON DELETE RESTRICT, alias text NOT NULL);
CREATE TABLE concurso (id uuid PRIMARY KEY,
  entidade_id uuid NOT NULL REFERENCES entidade_adjudicante(id) ON DELETE RESTRICT, titulo text NOT NULL);
CREATE TABLE anuncio (id uuid PRIMARY KEY,
  concurso_id uuid NOT NULL REFERENCES concurso(id) ON DELETE RESTRICT, identificacao text NOT NULL UNIQUE);
CREATE TABLE lote (id uuid PRIMARY KEY,
  concurso_id uuid NOT NULL REFERENCES concurso(id) ON DELETE RESTRICT, numero integer NOT NULL,
  UNIQUE (concurso_id, numero));
CREATE TABLE recolha (publication_date date PRIMARY KEY, last_outcome text);
CREATE TABLE recolha_item (fonte text NOT NULL, identificacao text NOT NULL,
  publication_date date NOT NULL REFERENCES recolha(publication_date) ON DELETE RESTRICT, link text NOT NULL,
  PRIMARY KEY (fonte, identificacao));
CREATE TABLE feed_cursor (id integer PRIMARY KEY, etag text);
CREATE TABLE session (id text PRIMARY KEY, secret text NOT NULL);
`;

const MIGRATION_0001 = `ALTER TABLE lote ADD COLUMN valor_cents bigint;`;

const MIGRATIONS = [
  { tag: "20261201000000_init", sql: MIGRATION_0000 },
  { tag: "20261202000000_lote_valor", sql: MIGRATION_0001 },
];

const probeSchema = z.object({ viaPool: z.string(), viaConnection: z.string() });

describe.skipIf(pgEnv === undefined || clientsMissing)(
  "backup-pg learning tests (PostgreSQL 18.6 container)",
  () => {
    beforeAll(async () => {
      await sql(ownerUrl("postgres"), `CREATE DATABASE ${DUMP_DB}`);
      await sql(ownerUrl("postgres"), `CREATE DATABASE ${RESTORE_DB}`);
      // Same grant shape the design gives cairn_backup: SELECT on the seven public tables only.
      await sql(
        ownerUrl("postgres"),
        `CREATE ROLE cairn_backup LOGIN PASSWORD '${requirePg().backupPassword}'`,
      );
      await sql(ownerUrl(DUMP_DB), `GRANT CONNECT ON DATABASE ${DUMP_DB} TO cairn_backup`);
    });

    describe("#270 pg_dump client must not be older than the server", () => {
      test("the host's pg_dump and pg_restore are PostgreSQL 18, the container's major version", () => {
        // Every other case runs the host clients, so their findings hold only for this major version.
        expect({ pgDumpMajor, pgRestoreMajor }).toEqual({ pgDumpMajor: 18, pgRestoreMajor: 18 });
      });

      test("pg_dump 16 refuses an 18.x server; the host's pg_dump 18.6 dumps it", async () => {
        // The GitHub runner's default client version is not verified here; the workflow must pin a client
        // whose major version is at least the server's (Neon's server version is unverified: see the spike notes).
        const old = await run(
          "docker",
          [
            "run",
            "--rm",
            "--network",
            `container:${requirePg().container}`,
            "-e",
            "PGPASSWORD",
            "postgres:16",
            "pg_dump",
            "-h",
            "127.0.0.1",
            "-p",
            "5432",
            "-U",
            "postgres",
            "--data-only",
            "--dbname",
            DUMP_DB,
          ],
          { PGPASSWORD: requirePg().ownerPassword },
        );

        expect(old.code).not.toBe(0);
        expect(old.stderr).toContain("server version mismatch");

        const current = await run("pg_dump", ["--data-only", "--dbname", ownerUrl("postgres")]);
        expect(current.code).toBe(0);
      });
    });

    describe("#270 read-only role: data-only dump of the seven tables", () => {
      beforeAll(async () => {
        const dir = mkdtempSync(join(tmpdir(), "learning-mig-src-"));
        writeMigrationFolder(dir, MIGRATIONS);
        await migrateTo(ownerUrl(DUMP_DB), dir);
        rmSync(dir, { recursive: true, force: true });

        await sql(
          ownerUrl(DUMP_DB),
          `INSERT INTO entidade_adjudicante VALUES ('00000000-0000-4000-8000-000000000001','Câmara de Teste');
         INSERT INTO entidade_designacao VALUES ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','Alias');
         INSERT INTO concurso VALUES ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','Obra');
         INSERT INTO anuncio VALUES ('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000003','IdIncm-1');
         INSERT INTO lote VALUES ('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000003',1,1500000);
         INSERT INTO recolha VALUES ('2026-12-01','ok');
         INSERT INTO recolha_item (fonte, identificacao, publication_date, link) VALUES ('DR','IdIncm-2','2026-12-01','https://example.invalid/a');
         INSERT INTO feed_cursor VALUES (1,'etag-1');
         INSERT INTO session VALUES ('s1','must-not-leave-the-database');`,
        );
        await sql(ownerUrl(DUMP_DB), `GRANT SELECT ON ${SEVEN.join(", ")} TO cairn_backup;`);
      });

      test("the backup role dumps the seven tables data-only in custom format", async () => {
        const dumpDir = mkdtempSync(join(tmpdir(), "learning-dump-"));
        const out = join(dumpDir, "collection.dump");

        const dump = await run("pg_dump", [
          "--data-only",
          "--format=custom",
          "--no-owner",
          "--file",
          out,
          ...SEVEN.flatMap((table) => ["-t", table]),
          "--dbname",
          backupUrl(DUMP_DB),
        ]);

        expect(dump.code, dump.stderr).toBe(0);
        rmSync(dumpDir, { recursive: true, force: true });
      });

      test("the backup role cannot dump a private table, so the dump cannot leak it", async () => {
        const dump = await run("pg_dump", [
          "--data-only",
          "--format=custom",
          "-t",
          "session",
          "--dbname",
          backupUrl(DUMP_DB),
        ]);

        expect(dump.code).not.toBe(0);
        expect(dump.stderr).toContain("permission denied");
      });
    });

    describe("#270 identity columns need a sequence grant for the read-only role", () => {
      test("an identity column fails the role's dump until SELECT on its sequence is granted", async () => {
        // The repo's collection tables have no identity or serial columns (checked in the spike); this pins the rule.
        await sql(
          ownerUrl(DUMP_DB),
          `CREATE TABLE identity_probe (id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, v text);
         INSERT INTO identity_probe (v) VALUES ('a');
         GRANT SELECT ON identity_probe TO cairn_backup;`,
        );

        const dumpArgs = [
          "--data-only",
          "--format=custom",
          "-t",
          "identity_probe",
          "--dbname",
          backupUrl(DUMP_DB),
        ];

        const without = await run("pg_dump", dumpArgs);
        expect(without.code).not.toBe(0);
        expect(without.stderr).toContain("failed to get data for sequence");

        await sql(ownerUrl(DUMP_DB), `GRANT SELECT ON identity_probe_id_seq TO cairn_backup;`);
        const withGrant = await run("pg_dump", dumpArgs);
        expect(withGrant.code).toBe(0);
      });
    });

    describe("#270 drizzle connection form under Bun", () => {
      // Observed on Bun 1.4.5 (the spike's runtime). The repo's package.json pins bun@1.3.14, which was not run here.
      test.skipIf(!bunAvailable)(
        "drizzle(pool) fails under Bun; drizzle({ connection }) runs the same query",
        async () => {
          // A future pin that fixes this makes this test fail on purpose.
          const result = await run("bun", ["run", probePath], {
            LEARNING_PROBE_URL: ownerUrl("postgres"),
          });

          expect(result.code, result.stderr).toBe(0);
          const lastLine = result.stdout.trim().split("\n").at(-1) ?? "";
          const outcome = probeSchema.parse(JSON.parse(lastLine));
          expect(outcome.viaPool).toContain("client password must be a string");
          expect(outcome.viaConnection).toBe("ok");
        },
      );
    });

    describe("#270 restore check: a database migrated to the manifest's last migration", () => {
      test("the migrator applies only the folders present, so copying folders up to N gives 'up to N'", async () => {
        const dir = mkdtempSync(join(tmpdir(), "learning-mig-upto-"));
        // The manifest's last migration is 20261201000000_init: copy only the folders up to and including it.
        writeMigrationFolder(dir, MIGRATIONS.slice(0, 1));
        const scratch = `learning_upto_${Date.now()}`;
        await sql(ownerUrl("postgres"), `CREATE DATABASE ${scratch}`);
        await migrateTo(ownerUrl(scratch), dir);

        const applied = await sql(
          ownerUrl(scratch),
          `SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations`,
        );

        const valorColumn = await sql(
          ownerUrl(scratch),
          `SELECT 1 FROM information_schema.columns WHERE table_name = 'lote' AND column_name = 'valor_cents'`,
        );

        expect(applied.rows[0].n).toBe(1);
        expect(valorColumn.rowCount).toBe(0);
        rmSync(dir, { recursive: true, force: true });
      });

      test("the migrator refuses a drizzle-kit journal folder (meta/_journal.json)", async () => {
        // A restore script must not carry the old journal format into the restore folder.
        const dir = mkdtempSync(join(tmpdir(), "learning-mig-journal-"));
        writeMigrationFolder(dir, MIGRATIONS);
        mkdirSync(join(dir, "meta"), { recursive: true });
        writeFileSync(join(dir, "meta", "_journal.json"), JSON.stringify({ entries: [] }));
        await expect(migrateTo(ownerUrl(RESTORE_DB), dir)).rejects.toThrow(
          "old drizzle-kit migration folders",
        );
        rmSync(dir, { recursive: true, force: true });
      });

      test("a data-only restore into a migrated database gives the same row counts as the source", async () => {
        const dumpDir = mkdtempSync(join(tmpdir(), "learning-restore-"));
        const out = join(dumpDir, "collection.dump");

        const dumped = await run("pg_dump", [
          "--data-only",
          "--format=custom",
          "--no-owner",
          "--file",
          out,
          ...SEVEN.flatMap((table) => ["-t", table]),
          "--dbname",
          ownerUrl(DUMP_DB),
        ]);

        expect(dumped.code, dumped.stderr).toBe(0);

        // Migrate the restore database to the manifest's last migration (both folders, here).
        const dir = mkdtempSync(join(tmpdir(), "learning-mig-restore-"));
        writeMigrationFolder(dir, MIGRATIONS);
        await migrateTo(ownerUrl(RESTORE_DB), dir);

        const restore = await run("pg_restore", [
          "--data-only",
          "--no-owner",
          "--exit-on-error",
          "-d",
          ownerUrl(RESTORE_DB),
          out,
        ]);

        expect(restore.code, restore.stderr).toBe(0);

        const counts = async (url: string) => {
          const rows = await Promise.all(
            SEVEN.map(async (table) => {
              const result = await sql(url, `SELECT count(*)::int AS n FROM ${table}`);

              return [table, result.rows[0].n] as const;
            }),
          );

          return Object.fromEntries(rows);
        };

        expect(await counts(ownerUrl(RESTORE_DB))).toEqual(await counts(ownerUrl(DUMP_DB)));
        rmSync(dumpDir, { recursive: true, force: true });
        rmSync(dir, { recursive: true, force: true });
      });
    });
  },
);
