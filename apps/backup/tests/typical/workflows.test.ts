import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { parse } from "yaml";

// The workflows are checked by reading them, and by running the shell of the steps that decide what
// runs: the step that picks the commit, and the step that checks the PostgreSQL version. Those steps
// have no `${{ }}` expressions, so the test runs the text of the YAML itself.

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
  permissions?: Record<string, string>;
  needs?: string | string[];
  outputs?: Record<string, string>;
  steps: Step[];
};

type Workflow = { permissions?: Record<string, string>; jobs: Record<string, Job> };

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const backupFile = join(root, "apps/backup/workflow/daily-backup.yml");
const checksFile = join(root, ".github/workflows/checks.yml");

const readText = (file: string) => readFileSync(file, "utf8");
const loadWorkflow = (file: string): Workflow => parse(readText(file));

const stepWith = (steps: Step[], id: string) => {
  const found = steps.find((step) => step.id === id);

  if (found === undefined) throw new Error(`No step with id ${id}.`);

  return found;
};

const indexOfRun = (steps: Step[], fragment: string) =>
  steps.findIndex((step) => (step.run ?? "").includes(fragment));

const indexOfName = (steps: Step[], pattern: RegExp) =>
  steps.findIndex((step) => pattern.test(step.name ?? ""));

const backup = loadWorkflow(backupFile);
const backupJob = backup.jobs.backup;
const publishJob = backup.jobs.publish;

describe("#270 the backup workflow's permissions and sources", () => {
  test("the job that runs prumod's code can only read the backups repository", () => {
    expect(backup.permissions).toEqual({ contents: "read" });
    expect(backupJob?.permissions).toEqual({ contents: "read" });
  });

  test("only the publish job holds the write token, and it runs no code from prumod", () => {
    expect(publishJob?.permissions).toEqual({ contents: "write" });
    expect(publishJob?.needs).toBe("backup");

    const uses = (publishJob?.steps ?? []).flatMap((step) => (step.uses ? [step.uses] : []));

    expect(uses.map((use) => use.split("@")[0])).toEqual(["actions/download-artifact"]);
    expect((publishJob?.steps ?? []).some((step) => /\bbun\b/.test(step.run ?? ""))).toBe(false);
  });

  test("prumod is fetched without any token, so the backups repository's token never goes there", () => {
    const withToken = [...(backupJob?.steps ?? []), ...(publishJob?.steps ?? [])].filter(
      (step) => step.with?.token !== undefined || step.with?.["persist-credentials"] === true,
    );

    expect(withToken).toEqual([]);
    expect(stepWith(backupJob?.steps ?? [], "deployed").env?.GH_TOKEN).toBeUndefined();
  });

  test("the commit is verified to be on main before any step runs code from it", () => {
    const steps = backupJob?.steps ?? [];

    expect(indexOfRun(steps, "merge-base --is-ancestor")).toBeGreaterThan(-1);
    expect(indexOfRun(steps, "merge-base --is-ancestor")).toBeLessThan(
      indexOfRun(steps, "bun install"),
    );
  });

  test("the release is created as a draft, published only after both files are on it, and a failed publish removes the draft", () => {
    const steps = publishJob?.steps ?? [];
    const created = indexOfRun(steps, "gh release create");
    const published = indexOfRun(steps, "--draft=false");
    const pinged = indexOfName(steps, /Ping Healthchecks/);

    const cleanup = steps.findIndex(
      (step) =>
        step.if?.includes("failure()") === true && (step.run ?? "").includes("gh release delete"),
    );

    expect(steps[created]?.run).toContain("--draft");
    expect(created).toBeGreaterThan(-1);
    expect(created).toBeLessThan(published);
    expect(published).toBeLessThan(pinged);
    expect(cleanup).toBeGreaterThan(-1);
  });

  test("the previous backup is the newest published backup, not a draft or another release", () => {
    const run = stepWith(backupJob?.steps ?? [], "previous").run ?? "";

    expect(run).toContain("--exclude-drafts");
    expect(run).toContain("--exclude-pre-releases");
  });

  test("the Healthchecks.io period and grace give an alert 26 h after the last ping", () => {
    expect(readText(backupFile)).toMatch(/period 24 h, grace 2 h/);
  });
});

describe("#270 today's release stops the run only when it is published and holds both files by their exact names", () => {
  const todayStep = stepWith(backupJob?.steps ?? [], "today");

  /** The part of `gh release view --json isDraft,assets` that the step reads. */
  type Release = {
    readonly isDraft: boolean;
    readonly assets: readonly { readonly name: string }[];
  };

  // Runs the step's own shell with a `gh` that answers with `release` (a JSON release, or nothing
  // for a day without one), and returns what the step wrote to GITHUB_OUTPUT.
  const runToday = (release: Release | null) => {
    const scratch = mkdtempSync(join(tmpdir(), "backup-today-"));
    const bin = join(scratch, "bin");
    const output = join(scratch, "output");
    const script = join(scratch, "today.sh");
    mkdirSync(bin);
    writeFileSync(output, "");

    writeFileSync(
      join(bin, "gh"),
      release === null
        ? "#!/usr/bin/env bash\nexit 1\n"
        : `#!/usr/bin/env bash\ncat <<'JSON'\n${JSON.stringify(release)}\nJSON\n`,
    );
    chmodSync(join(bin, "gh"), 0o755);
    writeFileSync(script, todayStep.run ?? "exit 99");

    try {
      const result = spawnSync("bash", ["-eo", "pipefail", script], {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH ?? ""}`,
          GITHUB_OUTPUT: output,
          GITHUB_REPOSITORY: "prumod/backups",
        },
      });

      expect(result.status, result.stderr).toBe(0);

      return readText(output);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  };

  const assets = (...names: string[]) => names.map((name) => ({ name }));

  test("a published release with collection.dump and manifest.json stops the run", () => {
    const release = { isDraft: false, assets: assets("collection.dump", "manifest.json") };

    expect(runToday(release)).toContain("exists=true");
  });

  test.each([
    ["collection.dump.old", "manifest.json"],
    ["collection.dump", "manifest.json.partial"],
    ["old-collection.dump", "manifest.json"],
  ])("a release whose files are named %s and %s does not stop the run", (dump, manifest) => {
    const release = { isDraft: false, assets: assets(dump, manifest) };

    expect(runToday(release)).toContain("exists=false");
  });

  test("a draft with both files does not stop the run", () => {
    const release = { isDraft: true, assets: assets("collection.dump", "manifest.json") };

    expect(runToday(release)).toContain("exists=false");
  });

  test("a day without a release does not stop the run", () => {
    expect(runToday(null)).toContain("exists=false");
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

describe("#270 the deployed commit is taken only when it is a commit of main", () => {
  let scratch: string;
  let origin: string;
  let mainSha: string;
  let branchSha: string;
  let runDeployed: string;
  let bin: string;

  const git = (cwd: string, args: string[]) =>
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "test",
        GIT_AUTHOR_EMAIL: "test@example.invalid",
        GIT_COMMITTER_NAME: "test",
        GIT_COMMITTER_EMAIL: "test@example.invalid",
      },
    }).trim();

  beforeAll(() => {
    scratch = mkdtempSync(join(tmpdir(), "backup-deployed-"));
    origin = join(scratch, "origin");
    bin = join(scratch, "bin");
    mkdirSync(origin);
    mkdirSync(bin);

    git(origin, ["init", "-q", "-b", "main"]);
    writeFileSync(join(origin, "a.txt"), "main\n");
    git(origin, ["add", "a.txt"]);
    git(origin, ["commit", "-q", "-m", "on main"]);
    mainSha = git(origin, ["rev-parse", "HEAD"]);

    git(origin, ["checkout", "-q", "-b", "feature"]);
    writeFileSync(join(origin, "b.txt"), "feature\n");
    git(origin, ["add", "b.txt"]);
    git(origin, ["commit", "-q", "-m", "only on a branch"]);
    branchSha = git(origin, ["rev-parse", "HEAD"]);
    git(origin, ["checkout", "-q", "main"]);

    // curl prints the body the test gives in FAKE_HEALTHZ, whatever its arguments.
    writeFileSync(join(bin, "curl"), "#!/usr/bin/env bash\nprintf '%s' \"$FAKE_HEALTHZ\"\n");
    chmodSync(join(bin, "curl"), 0o755);

    const deployed = stepWith(backupJob?.steps ?? [], "deployed");

    runDeployed = join(scratch, "deployed.sh");
    writeFileSync(runDeployed, deployed.run ?? "exit 99");
  });

  afterAll(() => {
    rmSync(scratch, { recursive: true, force: true });
  });

  const run = (healthz: string, label: string) => {
    const work = join(scratch, label);
    const output = join(work, "github-output");

    mkdirSync(work);
    writeFileSync(output, "");

    const result = spawnSync("bash", ["-eo", "pipefail", runDeployed], {
      cwd: work,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH ?? ""}`,
        PRUMOD_REPOSITORY_URL: origin,
        FAKE_HEALTHZ: healthz,
        GITHUB_OUTPUT: output,
      },
    });

    return { result, work, output: readText(output) };
  };

  test("takes a commit of main, checks it out, and names it as the output", () => {
    const { result, work, output } = run(
      JSON.stringify({ status: "ready", revision: mainSha }),
      "on-main",
    );

    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(git(join(work, "prumod"), ["rev-parse", "HEAD"])).toBe(mainSha);
    expect(output).toContain(`sha=${mainSha}`);
  });

  test("refuses a commit that only a branch holds, and runs nothing from it", () => {
    const { result, work, output } = run(
      JSON.stringify({ status: "ready", revision: branchSha }),
      "on-branch",
    );

    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toMatch(/not a commit of prumod\/prumod's main branch/);
    expect(output).not.toContain("sha=");
    expect(git(join(work, "prumod"), ["rev-parse", "HEAD"])).not.toBe(branchSha);
  });

  test("refuses a revision that the repository does not hold", () => {
    const { result } = run(
      JSON.stringify({ status: "ready", revision: "0".repeat(40) }),
      "unknown",
    );

    expect(result.status).not.toBe(0);
  });

  test("refuses a healthz that is not ready, or names no revision", () => {
    expect(
      run(JSON.stringify({ status: "starting", revision: mainSha }), "starting").result.status,
    ).not.toBe(0);
    expect(run("<html>", "html").result.status).not.toBe(0);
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
