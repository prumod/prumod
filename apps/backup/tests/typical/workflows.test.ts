import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";

// The workflows are checked by reading them, and by running the shell of the step that checks the
// PostgreSQL version. That step has no `${{ }}` expression, so the test runs the text of the YAML itself.

type Step = {
  name?: string;
  id?: string;
  if?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
  with?: Record<string, string | boolean>;
};

type Job = {
  if?: string;
  environment?: string;
  steps: Step[];
};

type Workflow = { permissions?: Record<string, string>; jobs: Record<string, Job> };

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const backupFile = join(root, ".github/workflows/daily-backup.yml");
const checksFile = join(root, ".github/workflows/checks.yml");

const readText = (file: string) => readFileSync(file, "utf8");
const loadWorkflow = (file: string): Workflow => parse(readText(file));

const indexOfRun = (steps: Step[], fragment: string) =>
  steps.findIndex((step) => (step.run ?? "").includes(fragment));

const indexOfName = (steps: Step[], pattern: RegExp) =>
  steps.findIndex((step) => pattern.test(step.name ?? ""));

const backup = loadWorkflow(backupFile);
const backupJob = backup.jobs.backup;

describe("#497 the backup workflow keeps the data private in a public repository", () => {
  const steps = backupJob?.steps ?? [];

  test("it can only read the repository, runs only from main, and uses its own environment", () => {
    expect(backup.permissions).toEqual({ contents: "read" });
    expect(Object.keys(backup.jobs)).toEqual(["backup"]);
    expect(backupJob?.if).toBe("github.ref == 'refs/heads/main'");
    expect(backupJob?.environment).toBe("backup-production");
  });

  test("it publishes no artifact, which anyone could download", () => {
    expect(readText(backupFile)).not.toMatch(/uses:.*artifact/);
  });

  test("it stores the backup only after the restore check, and pings only after it is stored", () => {
    const checked = indexOfRun(steps, "restoreCheck.ts");
    const stored = indexOfRun(steps, "store.sh save");

    expect(checked).toBeGreaterThan(indexOfRun(steps, "dump.ts"));
    expect(stored).toBeGreaterThan(checked);
    expect(indexOfName(steps, /Ping Healthchecks/)).toBeGreaterThan(stored);
    expect([steps[checked]?.if, steps[stored]?.if]).toEqual([undefined, undefined]);
  });

  test("the Healthchecks.io period and grace give an alert 26 h after the last ping", () => {
    expect(readText(backupFile)).toMatch(/Period 24 h, grace 2 h/);
  });
});

describe("#270 the PostgreSQL client is version 18 in both workflows", () => {
  const checks = loadWorkflow(checksFile);
  const checksSteps = checks.jobs.checks?.steps ?? [];

  test.each([
    ["the backup workflow", backupJob?.steps ?? []],
    ["the checks workflow", checksSteps],
  ])("%s puts the PostgreSQL 18 binaries first on the PATH", (_, steps) => {
    expect(indexOfRun(steps, '/usr/lib/postgresql/18/bin" >> "$GITHUB_PATH"')).toBeGreaterThan(-1);
  });

  describe.each([
    ["the backup workflow", backupJob?.steps ?? []],
    ["the checks workflow", checksSteps],
  ])("%s", (_, steps) => {
    const checkStep = steps.find((step) =>
      /pg_dump and pg_restore are version 18/.test(step.name ?? ""),
    );

    const runFakeTools = (dumpVersion: string, restoreVersion: string) => {
      const bin = mkdtempSync(join(tmpdir(), "pg-fake-"));
      const script = join(bin, "check.sh");

      writeFileSync(
        join(bin, "pg_dump"),
        `#!/usr/bin/env bash\necho "pg_dump (PostgreSQL) ${dumpVersion}"\n`,
      );
      writeFileSync(
        join(bin, "pg_restore"),
        `#!/usr/bin/env bash\necho "pg_restore (PostgreSQL) ${restoreVersion}"\n`,
      );
      chmodSync(join(bin, "pg_dump"), 0o755);
      chmodSync(join(bin, "pg_restore"), 0o755);
      writeFileSync(script, checkStep?.run ?? "exit 99");

      try {
        return spawnSync("bash", ["-eo", "pipefail", script], {
          encoding: "utf8",
          env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ""}` },
        });
      } finally {
        rmSync(bin, { recursive: true, force: true });
      }
    };

    test("the check step exists", () => {
      expect(checkStep).toBeDefined();
    });

    test("passes when both tools are version 18", () => {
      expect(runFakeTools("18.6", "18.6").status).toBe(0);
    });

    test("fails when pg_dump is version 16, the version the runner image preinstalls", () => {
      const result = runFakeTools("16.4", "18.6");

      expect(result.status).not.toBe(0);
      expect(result.stdout + result.stderr).toMatch(/pg_dump is not version 18/);
    });

    test("fails when pg_restore is not version 18", () => {
      expect(runFakeTools("18.6", "16.4").status).not.toBe(0);
    });
  });
});

describe("#270 the PostgreSQL client install refreshes the package lists first", () => {
  const checksSteps = loadWorkflow(checksFile).jobs.checks?.steps ?? [];

  test.each([
    ["the backup workflow", backupJob?.steps ?? []],
    ["the checks workflow", checksSteps],
  ])("%s runs apt-get update before it installs postgresql-common", (_, steps) => {
    const install = steps.find((step) =>
      (step.run ?? "").includes("apt-get install -y postgresql-common"),
    );

    const run = install?.run ?? "";

    expect(run.indexOf("sudo apt-get update")).toBeGreaterThan(-1);
    expect(run.indexOf("sudo apt-get update")).toBeLessThan(
      run.indexOf("sudo apt-get install -y postgresql-common"),
    );
  });
});

describe("#270 every action is pinned to a full commit SHA", () => {
  test.each([
    ["the backup workflow", backupFile],
    ["the checks workflow", checksFile],
  ])("%s", (_, file) => {
    const uses = readText(file)
      .split("\n")
      .map((line) => /uses:\s*(\S+)/.exec(line)?.[1])
      .filter((value): value is string => value !== undefined);

    expect(uses.length).toBeGreaterThan(0);
    expect(uses.filter((use) => !/@[0-9a-f]{40}$/.test(use))).toEqual([]);
  });
});
