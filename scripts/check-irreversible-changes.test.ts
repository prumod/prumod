import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import {
  findDestructiveSql,
  findGuardedPaths,
  guardedPaths,
} from "./check-irreversible-changes.mjs";

// The script decides whether a pull request needs the «Revisão irreversível» (docs/agents/checks.md,
// «Irreversible changes»). These tests give it the SQL a migration holds and the paths a diff changes,
// and run it against a throwaway Git repository for the whole diff-to-exit-code path.

const root = fileURLToPath(new URL("..", import.meta.url));
const script = join(root, "scripts/check-irreversible-changes.mjs");

const kindsOf = (sql: string): string[] => findDestructiveSql(sql).map((finding) => finding.kind);

describe("findDestructiveSql", () => {
  test.each([
    ["DROP", 'ALTER TABLE "company_profile" DROP COLUMN "name";'],
    ["DROP", 'DROP TABLE "company_profile";'],
    ["DROP", 'DROP INDEX IF EXISTS "lote_numero_idx";'],
    [
      "DROP",
      'ALTER TABLE "context_item" DROP CONSTRAINT "context_item_fkey", ADD CONSTRAINT "context_item_fkey" FOREIGN KEY ("message_id") REFERENCES "conversation_message"("id") ON DELETE SET NULL;',
    ],
    ["RENAME", 'ALTER TABLE "lote" RENAME COLUMN "numero" TO "number";'],
    ["RENAME", 'ALTER TABLE "lote" RENAME TO "lot";'],
    ["ALTER TYPE", 'ALTER TABLE "lote" ALTER COLUMN "preco" SET DATA TYPE integer;'],
    ["ALTER TYPE", 'ALTER TABLE "lote" ALTER COLUMN "preco" TYPE integer USING "preco"::integer;'],
    ["ALTER TYPE", 'ALTER TYPE "estado" OWNER TO cairn_app;'],
    ["SET NOT NULL", 'ALTER TABLE "lote" ALTER COLUMN "numero" SET NOT NULL;'],
    ["DELETE", 'DELETE FROM "lote" WHERE "numero" IS NULL;'],
    ["TRUNCATE", 'TRUNCATE TABLE "lote";'],
    ["TRUNCATE", 'truncate "lote" cascade;'],
  ])("fails on %s: %s", (kind, sql) => {
    expect(kindsOf(sql)).toContain(kind);
  });

  test.each([
    ["CREATE TABLE", 'CREATE TABLE "lote" ("id" uuid PRIMARY KEY, "numero" integer NOT NULL);'],
    ["ADD COLUMN NULL", 'ALTER TABLE "lote" ADD COLUMN "notes" text;'],
    ["ADD COLUMN DEFAULT", 'ALTER TABLE "lote" ADD COLUMN "active" boolean DEFAULT true NOT NULL;'],
    ["CREATE INDEX", 'CREATE INDEX "lote_numero_idx" ON "lote" ("numero");'],
    [
      "CREATE UNIQUE INDEX",
      'CREATE UNIQUE INDEX "lote_unique" ON "lote" ("concurso_id", "numero");',
    ],
    [
      "ADD CONSTRAINT with ON DELETE",
      'ALTER TABLE "context_item" ADD CONSTRAINT "context_item_fkey" FOREIGN KEY ("message_id") REFERENCES "conversation_message"("id") ON DELETE SET NULL ON UPDATE cascade;',
    ],
    ["ALTER TYPE ADD VALUE", "ALTER TYPE \"estado\" ADD VALUE 'cancelado';"],
    ["GRANT DELETE", 'GRANT SELECT, DELETE ON "lote" TO cairn_app;'],
  ])("passes %s", (_name, sql) => {
    expect(findDestructiveSql(sql)).toEqual([]);
  });

  test("matches case-insensitively and across lines", () => {
    expect(kindsOf('alter table "lote"\n  drop column "numero";')).toEqual(["DROP"]);
    expect(kindsOf('ALTER TABLE "lote"\n  ALTER COLUMN "numero"\n  SET\n  NOT NULL;')).toEqual([
      "SET NOT NULL",
    ]);
  });

  test("ignores SQL comments, Drizzle's statement breakpoint, string literals and quoted names", () => {
    const sql = [
      '-- DROP TABLE "lote";',
      "/* DELETE FROM lote; /* nested TRUNCATE */ RENAME */",
      'CREATE TABLE "drop" ("truncate" text DEFAULT \'DELETE FROM x; DROP TABLE y\');--> statement-breakpoint',
      'CREATE INDEX "rename_idx" ON "drop" ("truncate");',
    ].join("\n");

    expect(findDestructiveSql(sql)).toEqual([]);
  });

  test("ignores a dollar-quoted string body", () => {
    expect(findDestructiveSql("COMMENT ON TABLE lote IS $$DROP TABLE lote;$$;")).toEqual([]);
  });

  test("names each matched statement without its comments, and reports every statement", () => {
    const sql = [
      "-- remove the old column",
      'ALTER TABLE "lote" DROP COLUMN "numero";--> statement-breakpoint',
      'CREATE INDEX "ok_idx" ON "lote" ("id");--> statement-breakpoint',
      'TRUNCATE "lote";',
    ].join("\n");

    expect(findDestructiveSql(sql)).toEqual([
      { kind: "DROP", statement: 'ALTER TABLE "lote" DROP COLUMN "numero"' },
      { kind: "TRUNCATE", statement: 'TRUNCATE "lote"' },
    ]);
  });

  test("reports each destructive kind that one statement holds", () => {
    expect(kindsOf('ALTER TABLE "lote" DROP COLUMN "a", RENAME COLUMN "b" TO "c";')).toEqual([
      "DROP",
      "RENAME",
    ]);
  });
});

describe("findGuardedPaths", () => {
  test.each([
    "packages/infra/alchemy.run.ts",
    "apps/backup/src/manifest.ts",
    "apps/backup/src/restoreCheck.ts",
    "apps/backup/src/collectionCounts.ts",
    "apps/backup/workflow/daily-backup.yml",
    "scripts/check-irreversible-changes.mjs",
    ".github/workflows/irreversible-changes.yml",
  ])("flags a change to %s", (path) => {
    expect(findGuardedPaths([path])).toEqual([path]);
  });

  test("passes unrelated paths", () => {
    expect(
      findGuardedPaths([
        "packages/infra/test/alchemy.run.ts",
        "apps/backup/src/cli.ts",
        "apps/web/src/index.ts",
        "packages/db/migrations/20261211000000_x/migration.sql",
      ]),
    ).toEqual([]);
  });

  test("every guarded path exists, so a rename cannot silently lift the guard", () => {
    expect(guardedPaths.filter((path) => !existsSync(join(root, path)))).toEqual([]);
  });
});

describe("the command", () => {
  const directories: string[] = [];

  afterEach(() => {
    directories
      .splice(0)
      .forEach((directory) => rmSync(directory, { recursive: true, force: true }));
  });

  const migration = "packages/db/migrations/20261207193604_silly_banshee/migration.sql";

  /** A repository whose `main` holds one migration, and a branch that applies `changes` on top of it. */
  function pullRequest(changes: Record<string, string>) {
    const directory = mkdtempSync(join(tmpdir(), "irreversible-changes-"));
    directories.push(directory);

    const git = (...args: string[]) =>
      execFileSync("git", ["-C", directory, ...args], { encoding: "utf8" });

    const write = (files: Record<string, string>) =>
      Object.entries(files).forEach(([path, content]) => {
        mkdirSync(dirname(join(directory, path)), { recursive: true });
        writeFileSync(join(directory, path), content);
      });

    git("init", "--quiet", "--initial-branch=main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    git("config", "commit.gpgsign", "false");
    write({
      "packages/db/migrations/20261101000000_first/migration.sql":
        'CREATE TABLE "lote" ("id" uuid);',
      "packages/infra/alchemy.run.ts": "export {};\n",
    });
    git("add", "-A");
    git("commit", "--quiet", "-m", "base");
    const base = git("rev-parse", "HEAD").trim();

    git("switch", "--quiet", "-c", "feature");
    write(changes);
    git("add", "-A");
    git("commit", "--quiet", "-m", "change");

    const run = (...flags: string[]) =>
      spawnSync(process.execPath, [script, base, "HEAD", ...flags], {
        cwd: directory,
        encoding: "utf8",
      });

    return { run };
  }

  test("fails on silly_banshee, the migration that dropped and re-added a foreign key", () => {
    const result = pullRequest({
      [migration]:
        'ALTER TABLE "context_item" DROP CONSTRAINT "context_item_sent_with_message_id_conversation_message_id_fkey", ADD CONSTRAINT "context_item_sent_with_message_id_conversation_message_id_fkey" FOREIGN KEY ("sent_with_message_id") REFERENCES "conversation_message"("id") ON DELETE SET NULL;',
    }).run();

    expect(result.status).toBe(1);
    expect(result.stdout).toContain(migration);
    expect(result.stdout).toContain("DROP");
    expect(result.stdout).toContain('DROP CONSTRAINT "context_item_sent_with_message_id');
  });

  test("passes an added additive migration", () => {
    const result = pullRequest({
      [migration]:
        'CREATE TABLE "extra" ("id" uuid);--> statement-breakpoint\nALTER TABLE "lote" ADD COLUMN "notes" text;',
    }).run();

    expect(result.status).toBe(0);
  });

  test("does not read a migration the pull request did not add", () => {
    const result = pullRequest({
      "packages/db/migrations/20261101000000_first/migration.sql": 'DROP TABLE "lote";',
    }).run();

    expect(result.status).toBe(0);
  });

  test("fails on a change to packages/infra/alchemy.run.ts and names it", () => {
    const result = pullRequest({
      "packages/infra/alchemy.run.ts": "export const changed = 1;\n",
    }).run();

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("packages/infra/alchemy.run.ts");
  });

  test("passes a pull request that changes neither", () => {
    expect(pullRequest({ "apps/web/src/index.ts": "export {};\n" }).run().status).toBe(0);
  });

  test("with --reviewed, still names the findings but passes", () => {
    const result = pullRequest({
      "packages/infra/alchemy.run.ts": "export const changed = 1;\n",
    }).run("--reviewed");

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("packages/infra/alchemy.run.ts");
  });

  test("exits 2, not 0, when the base is not a commit", () => {
    const result = spawnSync(process.execPath, [script, "no-such-ref", "HEAD"], {
      cwd: root,
      encoding: "utf8",
    });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("no-such-ref");
  });
});

describe("the workflow", () => {
  const readWorkflow = () =>
    readFileSync(join(root, ".github/workflows/irreversible-changes.yml"), "utf8");

  test("runs on the pull request events that change the diff or the label", () => {
    const types = /pull_request:[\s\S]*?types:\s*\[([^\]]*)\]/.exec(readWorkflow())?.[1] ?? "";

    expect(types.split(",").map((type) => type.trim())).toEqual(
      expect.arrayContaining(["opened", "reopened", "synchronize", "labeled", "unlabeled"]),
    );
  });

  test("has one job whose name is irreversible-changes, the name a required status uses", () => {
    expect([...readWorkflow().matchAll(/^ {4}name: (.+)$/gm)].map((match) => match[1])).toEqual([
      "irreversible-changes",
    ]);
  });

  test("passes the label to the script as --reviewed", () => {
    expect(readWorkflow()).toContain("irreversible-reviewed");
    expect(readWorkflow()).toContain("--reviewed");
  });
});
