import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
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

describe("findDestructiveSql: executable dollar-quoted bodies", () => {
  test.each([
    ["DELETE", "DO $$ BEGIN DELETE FROM t; END $$;"],
    ["DROP", "DO LANGUAGE plpgsql $body$ BEGIN DROP TABLE t; END $body$;"],
    ["DELETE", "do $$ begin delete from t; end $$;"],
    [
      "TRUNCATE",
      "CREATE OR REPLACE FUNCTION f() RETURNS void AS $$ BEGIN TRUNCATE t; END $$ LANGUAGE plpgsql;",
    ],
    ["DROP", "CREATE PROCEDURE p() LANGUAGE sql AS $$ DROP TABLE t $$;"],
    ["DROP", "DO $$ BEGIN EXECUTE $q$DROP TABLE t$q$; END $$;"],
    [
      "DROP",
      "CREATE FUNCTION f() RETURNS void AS $f$ BEGIN DROP TABLE t; END $f$ LANGUAGE plpgsql;",
    ],
  ])("fails on %s inside %s", (kind, sql) => {
    expect(kindsOf(sql)).toContain(kind);
  });

  test.each([
    "DO $$ BEGIN ALTER TABLE t ADD CONSTRAINT c FOREIGN KEY (a) REFERENCES u (id) ON DELETE SET NULL; EXCEPTION WHEN duplicate_object THEN NULL; END $$;",
    "DO $$ BEGIN RAISE NOTICE 'DELETE FROM t'; END $$;",
    "DO $$ BEGIN -- DROP TABLE t;\n CREATE INDEX i ON t (a); END $$;",
    "CREATE FUNCTION touch() RETURNS trigger AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$ LANGUAGE plpgsql;",
  ])("passes an additive body: %s", (sql) => {
    expect(findDestructiveSql(sql)).toEqual([]);
  });

  test.each([
    "SELECT format($$DROP TABLE t$$);",
    "EXECUTE $$DELETE FROM t$$;",
    "CREATE RULE r AS ON INSERT TO t DO INSTEAD $$ NOTHING $$;",
  ])("flags a body it cannot classify as an uninspectable executable body: %s", (sql) => {
    expect(kindsOf(sql)).toEqual(["uninspectable executable body"]);
  });

  test.each([
    "DO $body$ BEGIN EXECUTE 'DELETE FROM t'; END $body$;",
    "DO $$ BEGIN execute format('DROP TABLE %I', 'x'); END $$;",
    "DO $$ BEGIN EXECUTE 'SELECT 1'; END $$;",
    "CREATE FUNCTION f() RETURNS void AS $$ BEGIN EXECUTE 'TRUNCATE t'; END $$ LANGUAGE plpgsql;",
    "CREATE PROCEDURE p() LANGUAGE plpgsql AS $$ BEGIN EXECUTE some_variable; END $$;",
  ])("flags dynamic SQL in a scanned body as an uninspectable executable body: %s", (sql) => {
    expect(kindsOf(sql)).toContain("uninspectable executable body");
  });

  test("does not read a word that only contains EXECUTE, or a comment or literal that names it", () => {
    expect(
      findDestructiveSql(
        "DO $$ BEGIN PERFORM executed_count(); -- EXECUTE x\n RAISE NOTICE 'EXECUTE y'; END $$;",
      ),
    ).toEqual([]);
  });

  test.each([
    "COMMENT ON TABLE lote IS $$DROP TABLE lote;$$;",
    "INSERT INTO note (text) VALUES ($$DELETE FROM x; TRUNCATE y$$);",
    "CREATE TABLE t (a text DEFAULT $tag$DROP TABLE x$tag$);",
    "ALTER TABLE t ADD COLUMN a text DEFAULT $$TRUNCATE x$$;",
  ])("still ignores a dollar-quoted value: %s", (sql) => {
    expect(findDestructiveSql(sql)).toEqual([]);
  });
});

describe("findDestructiveSql: characters outside the Basic Multilingual Plane", () => {
  test("finds a DROP after several emoji in a literal", () => {
    expect(findDestructiveSql("SELECT '😀😀😀😀😀'; DROP TABLE t;")).toEqual([
      { kind: "DROP", statement: "DROP TABLE t" },
    ]);
  });

  test("reports the statement text exactly after one emoji", () => {
    expect(findDestructiveSql("SELECT '😀'; DROP TABLE x;")).toEqual([
      { kind: "DROP", statement: "DROP TABLE x" },
    ]);
  });

  test("finds a DROP after an emoji in a comment and in a quoted name", () => {
    expect(kindsOf('-- 😀😀😀😀\nCREATE TABLE "😀😀😀" (a int); DROP TABLE t;')).toEqual(["DROP"]);
  });
});

describe("findDestructiveSql: escaped string literals", () => {
  test.each([
    "CREATE TABLE t (note text DEFAULT E'it\\'s DROP TABLE t');",
    "CREATE TABLE t (note text DEFAULT e'it\\'s DELETE FROM t');",
    "CREATE TABLE t (note text DEFAULT U&'DROP TABLE t');",
    "CREATE TABLE t (note text DEFAULT E'a\\\\' || 'TRUNCATE t');",
  ])("does not read a backslash-escaped literal as SQL: %s", (sql) => {
    expect(findDestructiveSql(sql)).toEqual([]);
  });

  test("ends E'' at a quote that follows an escaped backslash, so the SQL after it is read", () => {
    expect(kindsOf("SELECT E'a\\\\'; DROP TABLE t;")).toEqual(["DROP"]);
  });

  test("keeps a backslash literal in a standard string, so the SQL after it is read", () => {
    expect(kindsOf("SELECT 'a\\'; DROP TABLE t;")).toEqual(["DROP"]);
  });
});

describe("findGuardedPaths", () => {
  test.each([
    "packages/infra/alchemy.run.ts",
    "apps/backup/src/manifest.ts",
    "apps/backup/src/restoreCheck.ts",
    "apps/backup/src/rowCounts.ts",
    "apps/backup/store.sh",
    ".github/workflows/daily-backup.yml",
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

  /**
   * A repository whose `main` holds one migration, and a branch that applies `changes` on top of it
   * deletes the `removed` paths and makes each `links` path a symlink to its target.
   */
  function pullRequest(
    changes: Record<string, string>,
    { removed = [], links = {} }: { removed?: string[]; links?: Record<string, string> } = {},
  ) {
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
    removed.forEach((path) => rmSync(join(directory, path)));
    Object.entries(links).forEach(([path, target]) => {
      rmSync(join(directory, path), { force: true });
      symlinkSync(target, join(directory, path));
    });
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

  test("fails on an edit to a migration the base holds, without reading its SQL", () => {
    const result = pullRequest({
      "packages/db/migrations/20261101000000_first/migration.sql": 'DROP TABLE "lote";',
    }).run();

    expect(result.status).toBe(1);
    expect(result.stdout).toContain(
      "packages/db/migrations/20261101000000_first/migration.sql: edits a migration the base already holds",
    );
    expect(result.stdout).not.toContain("DROP");
  });

  test("fails on a deleted migration the base holds", () => {
    const result = pullRequest(
      { "apps/web/src/index.ts": "export {};\n" },
      { removed: ["packages/db/migrations/20261101000000_first/migration.sql"] },
    ).run();

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("edits a migration the base already holds");
  });

  test("fails when a migration the base holds becomes a symlink to other SQL", () => {
    const result = pullRequest(
      { "packages/db/migrations/other.txt": 'DROP TABLE "lote";' },
      { links: { "packages/db/migrations/20261101000000_first/migration.sql": "../other.txt" } },
    ).run();

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("edits a migration the base already holds");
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

  test("with --label-present, still names the findings and passes, saying only that the label is present", () => {
    const result = pullRequest({
      "packages/infra/alchemy.run.ts": "export const changed = 1;\n",
    }).run("--label-present");

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("packages/infra/alchemy.run.ts");
    expect(result.stdout).toContain("label present");
    expect(result.stdout).not.toMatch(/were reviewed/);
  });

  test("a failure tells the author to re-apply the label after reviewing this head", () => {
    const result = pullRequest({
      "packages/infra/alchemy.run.ts": "export const changed = 1;\n",
    }).run();

    expect(result.stdout).toContain(
      "Re-apply the label irreversible-reviewed after reviewing this head.",
    );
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

  test("passes --label-present only when this run is the labeled event of irreversible-reviewed", () => {
    const workflow = readWorkflow();

    expect(workflow).toContain("--label-present");
    expect(workflow).toContain("github.event.action == 'labeled'");
    expect(workflow).toContain("github.event.label.name == 'irreversible-reviewed'");
  });

  test("never reads the pull request's labels, which an earlier head may have earned", () => {
    expect(readWorkflow()).not.toContain("pull_request.labels");
  });
});

describe("the documentation", () => {
  const docs = () => readFileSync(join(root, "docs/agents/checks.md"), "utf8");

  test("does not claim that a pull request cannot change the check that judges it", () => {
    expect(docs()).not.toMatch(/cannot loosen/);
    expect(docs()).toMatch(/pull request can (?:rewrite|change) the workflow/);
  });

  test("lists a required workflow sourced from main as the manual step that closes it", () => {
    expect(docs()).toMatch(/required workflow/i);
  });

  test("states that approval binds to the head and what the check does not scan", () => {
    expect(docs()).toMatch(/re-apply/i);
    expect(docs()).toMatch(/existing migration is not scanned/);
    expect(docs()).toMatch(/moved .*flagged/i);
  });
});
