import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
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

/** What `gh release view --json assets` returns for one asset. */
type ReleaseAsset = {
  readonly name: string;
  readonly state: string;
  readonly size: number;
  readonly digest: string | undefined;
};

/** The part of `gh release view --json isDraft,assets` that the steps read. */
type Release = { readonly isDraft: boolean; readonly assets: readonly ReleaseAsset[] };

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

const goodDump = "the whole dump";
const goodManifest = JSON.stringify({ checksum: sha256(goodDump) });

const uploaded = (name: string, content: string, withDigest = true): ReleaseAsset => ({
  name,
  state: "uploaded",
  size: Buffer.byteLength(content),
  digest: withDigest ? `sha256:${sha256(content)}` : undefined,
});

/** A fake `gh` for `release view` (the JSON of `release`) and `release download` (files of `remote`). */
function writeFakeGh(bin: string, remote: string, release: Release | null) {
  writeFileSync(join(remote, "release.json"), JSON.stringify(release));
  writeFileSync(
    join(bin, "gh"),
    `#!/usr/bin/env bash
case "$2" in
  view)
    ${release === null ? "exit 1" : `cat "${remote}/release.json"`}
    ;;
  download)
    while [[ $# -gt 0 ]]; do
      case "$1" in --pattern) pattern=$2 ;; --dir) dir=$2 ;; esac
      shift
    done
    mkdir -p "$dir"
    cp "${remote}/$pattern" "$dir/$pattern"
    ;;
esac
`,
  );
  chmodSync(join(bin, "gh"), 0o755);
}

describe("#270 today's release stops the run only when it is published, complete and intact", () => {
  const todayStep = stepWith(backupJob?.steps ?? [], "today");

  // Runs the step's own shell with a fake `gh`, and returns what the step wrote to GITHUB_OUTPUT.
  const runToday = (
    release: Release | null,
    remote: { readonly dump?: string; readonly manifest?: string } = {},
  ) => {
    const scratch = mkdtempSync(join(tmpdir(), "backup-today-"));
    const bin = join(scratch, "bin");
    const remoteFolder = join(scratch, "remote");
    const output = join(scratch, "output");
    const script = join(scratch, "today.sh");
    mkdirSync(bin);
    mkdirSync(remoteFolder);
    writeFileSync(output, "");
    writeFileSync(join(remoteFolder, "collection.dump"), remote.dump ?? goodDump);
    writeFileSync(join(remoteFolder, "manifest.json"), remote.manifest ?? goodManifest);
    writeFakeGh(bin, remoteFolder, release);
    writeFileSync(script, todayStep.run ?? "exit 99");

    try {
      const result = spawnSync("bash", ["-eo", "pipefail", script], {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH ?? ""}`,
          GITHUB_OUTPUT: output,
          GITHUB_REPOSITORY: "prumod/backups",
          RUNNER_TEMP: scratch,
        },
      });

      expect(result.status, result.stderr).toBe(0);

      return readText(output);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  };

  const complete = (): Release => ({
    isDraft: false,
    assets: [uploaded("collection.dump", goodDump), uploaded("manifest.json", goodManifest)],
  });

  test("a published release with both files, uploaded and matching the manifest, stops the run", () => {
    expect(runToday(complete())).toContain("exists=true");
  });

  test("the same release stops the run when the API gives no digest and the downloaded dump matches", () => {
    const release: Release = {
      isDraft: false,
      assets: [
        uploaded("collection.dump", goodDump, false),
        uploaded("manifest.json", goodManifest, false),
      ],
    };

    expect(runToday(release)).toContain("exists=true");
  });

  test.each([
    ["collection.dump.old", "manifest.json"],
    ["collection.dump", "manifest.json.partial"],
    ["old-collection.dump", "manifest.json"],
  ])("a release whose files are named %s and %s does not stop the run", (dump, manifest) => {
    const release: Release = {
      isDraft: false,
      assets: [uploaded(dump, goodDump), uploaded(manifest, goodManifest)],
    };

    expect(runToday(release)).toContain("exists=false");
  });

  test("a release whose collection.dump has zero bytes does not stop the run", () => {
    const release: Release = {
      isDraft: false,
      assets: [uploaded("collection.dump", ""), uploaded("manifest.json", goodManifest)],
    };

    expect(runToday(release, { dump: "" })).toContain("exists=false");
  });

  test("a release whose collection.dump is not finished uploading does not stop the run", () => {
    const release: Release = {
      isDraft: false,
      assets: [
        { ...uploaded("collection.dump", goodDump), state: "starter" },
        uploaded("manifest.json", goodManifest),
      ],
    };

    expect(runToday(release)).toContain("exists=false");
  });

  test("a release whose collection.dump is truncated, by its digest, does not stop the run", () => {
    const truncated = goodDump.slice(0, 5);

    const release: Release = {
      isDraft: false,
      assets: [uploaded("collection.dump", truncated), uploaded("manifest.json", goodManifest)],
    };

    expect(runToday(release, { dump: truncated })).toContain("exists=false");
  });

  test("a release whose collection.dump is truncated, with no digest from the API, does not stop the run", () => {
    const truncated = goodDump.slice(0, 5);

    const release: Release = {
      isDraft: false,
      assets: [
        uploaded("collection.dump", truncated, false),
        uploaded("manifest.json", goodManifest, false),
      ],
    };

    expect(runToday(release, { dump: truncated })).toContain("exists=false");
  });

  test("a release whose manifest.json is empty does not stop the run", () => {
    const release: Release = {
      isDraft: false,
      assets: [uploaded("collection.dump", goodDump), uploaded("manifest.json", "")],
    };

    expect(runToday(release, { manifest: "" })).toContain("exists=false");
  });

  test("a draft with both files does not stop the run", () => {
    expect(runToday({ ...complete(), isDraft: true })).toContain("exists=false");
  });

  test("a day without a release does not stop the run", () => {
    expect(runToday(null)).toContain("exists=false");
  });
});

describe("#270 the draft is published only when its files are the staged ones", () => {
  const checkStep = (publishJob?.steps ?? []).find((step) =>
    /Check that both files are on the draft/.test(step.name ?? ""),
  );

  // Runs the step's shell over a staged folder (the local files) and a fake `gh` (the draft).
  // `released` holds the bytes the draft really has, for the files whose digest the API leaves out.
  const runCheck = (
    draft: Release,
    staged: { dump: string; manifest: string },
    released: { dump?: string; manifest?: string } = {},
  ) => {
    const scratch = mkdtempSync(join(tmpdir(), "backup-draft-"));
    const bin = join(scratch, "bin");
    const remote = join(scratch, "remote");
    const script = join(scratch, "check.sh");
    mkdirSync(bin);
    mkdirSync(remote);
    writeFileSync(join(remote, "collection.dump"), released.dump ?? staged.dump);
    writeFileSync(join(remote, "manifest.json"), released.manifest ?? staged.manifest);
    mkdirSync(join(scratch, "backup"));
    writeFileSync(join(scratch, "backup", "collection.dump"), staged.dump);
    writeFileSync(join(scratch, "backup", "manifest.json"), staged.manifest);
    writeFakeGh(bin, remote, draft);
    writeFileSync(script, checkStep?.run ?? "exit 99");

    try {
      return spawnSync("bash", ["-eo", "pipefail", script], {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH ?? ""}`,
          GITHUB_REPOSITORY: "prumod/backups",
          DAY: "2026-12-08",
          RUNNER_TEMP: scratch,
        },
      });
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  };

  const staged = { dump: goodDump, manifest: goodManifest };

  test("the check step exists", () => {
    expect(checkStep).toBeDefined();
  });

  test("passes when both files are uploaded with the staged size and digest", () => {
    const draft: Release = {
      isDraft: true,
      assets: [uploaded("collection.dump", goodDump), uploaded("manifest.json", goodManifest)],
    };

    expect(runCheck(draft, staged).status).toBe(0);
  });

  test("passes when the API gives no digest and the sizes match", () => {
    const draft: Release = {
      isDraft: true,
      assets: [
        uploaded("collection.dump", goodDump, false),
        uploaded("manifest.json", goodManifest, false),
      ],
    };

    expect(runCheck(draft, staged).status).toBe(0);
  });

  test("fails when a file has the wrong name", () => {
    const draft: Release = {
      isDraft: true,
      assets: [uploaded("collection.dump.old", goodDump), uploaded("manifest.json", goodManifest)],
    };

    const result = runCheck(draft, staged);

    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toMatch(/collection\.dump is not on backup-2026-12-08/);
  });

  test("fails when a file has zero bytes", () => {
    const draft: Release = {
      isDraft: true,
      assets: [uploaded("collection.dump", ""), uploaded("manifest.json", goodManifest)],
    };

    expect(runCheck(draft, staged).status).not.toBe(0);
  });

  test("fails when a file is not finished uploading", () => {
    const draft: Release = {
      isDraft: true,
      assets: [
        { ...uploaded("collection.dump", goodDump), state: "starter" },
        uploaded("manifest.json", goodManifest),
      ],
    };

    expect(runCheck(draft, staged).status).not.toBe(0);
  });

  test("fails when a file is truncated: its size differs from the staged file", () => {
    const draft: Release = {
      isDraft: true,
      assets: [
        uploaded("collection.dump", goodDump.slice(0, 5), false),
        uploaded("manifest.json", goodManifest),
      ],
    };

    const result = runCheck(draft, staged);

    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toMatch(/collection\.dump/);
  });

  test("fails when the digest differs from the staged file at the same size", () => {
    const sameSizeOther = "x".repeat(goodDump.length);

    const draft: Release = {
      isDraft: true,
      assets: [uploaded("collection.dump", sameSizeOther), uploaded("manifest.json", goodManifest)],
    };

    expect(runCheck(draft, staged).status).not.toBe(0);
  });

  test("fails when the API gives no digest and the released bytes differ at the same size", () => {
    const sameSizeOther = "x".repeat(goodDump.length);

    const draft: Release = {
      isDraft: true,
      assets: [
        { ...uploaded("collection.dump", goodDump, false) },
        uploaded("manifest.json", goodManifest, false),
      ],
    };

    const result = runCheck(draft, staged, { dump: sameSizeOther });

    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toMatch(/collection\.dump/);
  });

  test("fails when the manifest has no digest and other bytes at the same size", () => {
    const sameSizeOther = "y".repeat(goodManifest.length);

    const draft: Release = {
      isDraft: true,
      assets: [
        uploaded("collection.dump", goodDump, false),
        uploaded("manifest.json", goodManifest, false),
      ],
    };

    const result = runCheck(draft, staged, { manifest: sameSizeOther });

    expect(result.status).not.toBe(0);
    expect(result.stdout + result.stderr).toMatch(/manifest\.json/);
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
