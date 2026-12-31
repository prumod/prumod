import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test } from "vitest";
import { checkLifecycleWrites, findViolations } from "./check-lifecycle-writes.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const script = join(root, "scripts/check-lifecycle-writes.mjs");

const refusedIn = (source: string) =>
  findViolations(source, "apps/web/src/probe.ts").map(({ table, columns }) => [table, columns]);

describe("findViolations", () => {
  test.each([
    ["accessTable", "status"],
    ["accessTable", "administrator"],
    ["assistantUsageTable", "inFlightUntil"],
    ["assistantStepTable", "confirmation"],
    ["recolhaTable", "lastOutcome"],
  ])("refuses an update of %s.%s with no condition on its state", (table, column) => {
    expect(
      refusedIn(`db.update(${table}).set({ ${column}: next }).where(eq(${table}.userId, id));`),
    ).toEqual([[table, [column]]]);
    expect(
      refusedIn(`db.update(${table}).set({ ${column}: next }).where(eq(${table}.${column}, was));`),
    ).toEqual([]);
  });

  test.each([
    ["no where", `db.update(accessTable).set({ status: "approved" });`],
    ["values it cannot read", `db.update(accessTable).set(row).where(eq(accessTable.userId, id));`],
    [
      "an imported alias",
      `import { recolhaTable as runs } from "x"; db.update(runs).set({ lastOutcome: "ok" });`,
    ],
    [
      "an upsert",
      `db.insert(recolhaTable).values(row).onConflictDoUpdate({ target: recolhaTable.publicationDate, set: { lastOutcome: "ok" } });`,
    ],
    [
      "raw SQL",
      `db.execute(sql\`UPDATE user_access SET status = 'approved' WHERE user_id = \${id}\`);`,
    ],
  ])("refuses %s", (_, source) => {
    expect(refusedIn(source)).toHaveLength(1);
  });

  test.each([
    [
      "a conditional upsert",
      `db.insert(recolhaTable).values(row).onConflictDoUpdate({ set: { lastOutcome: "ok" }, setWhere: eq(recolhaTable.lastRunAt, at) });`,
    ],
    [
      "a CASE on the column's current value",
      `db.insert(assistantUsageTable).values(row).onConflictDoUpdate({ set: { inFlightUntil: sql\`CASE WHEN \${assistantUsageTable.inFlightUntil} = \${until} THEN NULL END\` } });`,
    ],
    ["an insert", `db.insert(accessTable).values(row).onConflictDoNothing();`],
    ["a column that is not listed", `db.update(recolhaTable).set({ empreitadaAnuncios: 1 });`],
    [
      "conditional raw SQL",
      `db.execute(sql\`UPDATE user_access SET status = 'approved' WHERE status = 'pending'\`);`,
    ],
  ])("accepts %s", (_, source) => {
    expect(refusedIn(source)).toEqual([]);
  });
});

describe("check:lifecycle-writes", () => {
  const temporary: string[] = [];

  afterEach(() => {
    temporary.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true }));
  });

  test("passes on the repository's own code", () => {
    expect(checkLifecycleWrites(root)).toEqual({ refused: [], stale: [] });
  });

  test("fails on a deliberate unconditional write and names it", () => {
    const folder = mkdtempSync(join(tmpdir(), "prumod-lifecycle-"));

    temporary.push(folder);
    mkdirSync(join(folder, "apps/web/src"), { recursive: true });
    writeFileSync(
      join(folder, "apps/web/src/approve.ts"),
      `export function approve() { return db.update(accessTable).set({ status: "approved" }); }\n`,
    );

    const run = spawnSync(process.execPath, [script, folder], { encoding: "utf8" });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain("apps/web/src/approve.ts: approve writes user_access (status)");
  });
});
