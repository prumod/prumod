#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const [command, arg1, ...rest] = process.argv.slice(2);

function stateRoot() {
  return process.env.PRUMOD_VERIFY_STATE_ROOT ?? join(tmpdir(), "prumod-verify-runs");
}

function evidenceRoot() {
  return (
    process.env.PRUMOD_VERIFY_EVIDENCE_ROOT ?? join(homedir(), ".local", "state", "prumod-verify")
  );
}

function stateFileFor(runId) {
  return join(stateRoot(), runId, "state.json");
}

function readState(runId) {
  const file = stateFileFor(runId);

  if (!existsSync(file)) throw new Error(`No state found for run "${runId}" (${file}).`);

  return JSON.parse(readFileSync(file, "utf8"));
}

function compose(project, ...args) {
  const result = spawnSync(
    "docker",
    ["compose", "-f", "compose.test.yaml", "-p", project, ...args],
    {
      cwd: repoRoot,
      encoding: "utf8",
    },
  );

  if (result.error) throw result.error;

  if (result.status !== 0) throw new Error(result.stderr || result.stdout);

  return result.stdout.trim();
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((err) => {
        if (err) reject(err);
        else if (address && typeof address === "object") resolve(address.port);
        else reject(new Error("Could not allocate a free port."));
      });
    });
  });
}

function gitSha() {
  return execFileSync("git", ["-C", repoRoot, "rev-parse", "--short", "HEAD"], {
    encoding: "utf8",
  }).trim();
}

async function waitForNeon(neonPort) {
  const deadline = Date.now() + 60_000;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${neonPort}/sql`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Neon-Connection-String": `postgres://postgres:local-test-only@db.localtest.me:${neonPort}/postgres`,
        },
        body: JSON.stringify({ query: "SELECT 1 AS ready", params: [] }),
        signal: AbortSignal.timeout(2_000),
      });

      if (response.ok) {
        const result = await response.json();

        if (result?.rows?.[0]?.ready === 1 || result?.rows?.[0]?.ready === "1") return;
      }
    } catch {}

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error("Local Neon proxy did not become ready within 60 seconds.");
}

async function waitForReady(origin) {
  const deadline = Date.now() + 180_000;

  while (Date.now() < deadline) {
    try {
      const health = await fetch(`${origin}/healthz`, { signal: AbortSignal.timeout(2_000) });

      if (health.ok) {
        const body = await health.json();
        const root = await fetch(`${origin}/`, { signal: AbortSignal.timeout(2_000) });

        if (body?.status === "ready" && root.ok) return body;
      }
    } catch {}

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`App at ${origin} did not become ready within 180 seconds.`);
}

async function launch() {
  const stageFlag = [arg1, ...rest].find((value) => value?.startsWith("--stage="));
  const stage = stageFlag ? stageFlag.slice("--stage=".length) : "test";
  const buildFlag = [arg1, ...rest].includes("--build");
  const positional = [arg1, ...rest].filter((value) => value && !value.startsWith("--"));
  const runId = positional[0] ?? randomUUID().slice(0, 8);

  if (!/^[a-zA-Z0-9_-]+$/.test(runId)) {
    throw new Error(`Invalid run ID "${runId}". Use letters, digits, "-" or "_".`);
  }

  const distDir = join(repoRoot, "apps/web/dist");

  if (!existsSync(distDir) || buildFlag) {
    const build = spawnSync("bun", ["run", "build"], { cwd: repoRoot, stdio: "inherit" });

    if (build.status !== 0) throw new Error("bun run build failed.");
  }

  const runsBase = stateRoot();
  mkdirSync(runsBase, { recursive: true });
  const stateDir = join(runsBase, runId);

  if (existsSync(stateDir)) {
    throw new Error(`Run "${runId}" already exists at ${stateDir}. Clean it up or pick a new ID.`);
  }

  mkdirSync(stateDir, { recursive: true });
  const evidenceDir = join(evidenceRoot(), runId);
  mkdirSync(evidenceDir, { recursive: true });

  const composeProject = `prumod-verify-${runId.toLowerCase()}`;
  const databaseName = `prumod_verify_${runId.replaceAll("-", "_")}`;
  const logFile = join(stateDir, "server.log");
  let startedCompose = false;
  let serverPid;

  try {
    startedCompose = true;
    compose(composeProject, "up", "-d", "--wait", "--wait-timeout", "60");
    const pgPort = compose(composeProject, "port", "postgres", "5432").split(":").at(-1);
    const neonPort = compose(composeProject, "port", "neon", "4444").split(":").at(-1);
    await waitForNeon(neonPort);

    const testDatabaseUrl = `postgres://postgres:local-test-only@127.0.0.1:${pgPort}/postgres`;
    const env = {
      ...process.env,
      TEST_DATABASE_URL: testDatabaseUrl,
      TEST_NEON_PORT: neonPort,
      TEST_TEMPLATE_DATABASE: "prumod_test_template",
      PRUMOD_VERIFY_STAGE: stage,
    };

    const template = spawnSync(
      process.execPath,
      ["--import", "tsx", "apps/web/tests/support/createTestTemplate.ts"],
      { cwd: repoRoot, stdio: "inherit", env },
    );

    if (template.status !== 0) throw new Error("Could not create the test template database.");

    // PROTOTYPE: a fixed port keeps the user's URL stable across restarts.
    const port = Number(process.env.PRUMOD_VERIFY_PORT) || (await freePort());
    const origin = `http://127.0.0.1:${port}`;
    const logFd = openSync(logFile, "a");
    const child = spawn(process.execPath, ["--import", "tsx", join(here, "serve.ts")], {
      cwd: repoRoot,
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: {
        ...env,
        NODE_ENV: "test",
        PRUMOD_E2E_PORT: String(port),
        PRUMOD_E2E_DATABASE: databaseName,
      },
    });
    closeSync(logFd);
    serverPid = child.pid;
    child.unref();

    const state = {
      runId,
      stage,
      origin,
      port,
      serverPid,
      composeProject,
      pgPort,
      neonPort,
      databaseName,
      testDatabaseUrl,
      gitSha: gitSha(),
      stateDir,
      logFile,
      evidenceDir,
      startedAt: new Date().toISOString(),
    };
    writeFileSync(stateFileFor(runId), JSON.stringify(state, null, 2) + "\n");

    await waitForReady(origin);
    console.log(JSON.stringify(state, null, 2));
  } catch (error) {
    if (existsSync(logFile)) {
      const log = readFileSync(logFile, "utf8").slice(-4000);
      if (log.trim()) console.error(`--- server.log tail ---\n${log}\n--- end server.log ---`);
    }

    if (serverPid) {
      try {
        process.kill(-serverPid, "SIGTERM");
      } catch {}
    }

    if (startedCompose) {
      spawnSync(
        "docker",
        [
          "compose",
          "-f",
          "compose.test.yaml",
          "-p",
          composeProject,
          "down",
          "--volumes",
          "--remove-orphans",
        ],
        { cwd: repoRoot, stdio: "ignore" },
      );
    }

    rmSync(stateDir, { recursive: true, force: true });
    throw error;
  }
}

async function doctor() {
  if (!arg1) throw new Error("Usage: verify.mjs doctor <run-id>");

  const state = readState(arg1);
  const checks = [];

  const check = (name, ok, detail) => {
    checks.push({ name, ok, detail });
  };

  let pidAlive = false;

  try {
    process.kill(state.serverPid, 0);
    pidAlive = true;
  } catch {}
  check("server-process", pidAlive, `pid=${state.serverPid}`);

  const ps = spawnSync(
    "docker",
    [
      "compose",
      "-f",
      "compose.test.yaml",
      "-p",
      state.composeProject,
      "ps",
      "--services",
      "--filter",
      "status=running",
    ],
    { cwd: repoRoot, encoding: "utf8" },
  );
  const runningServices = ps.status === 0 ? ps.stdout.trim().split("\n").filter(Boolean) : [];
  check(
    "compose-services",
    runningServices.includes("postgres") && runningServices.includes("neon"),
    `project=${state.composeProject} running=${runningServices.join(",") || "none"}`,
  );

  try {
    const health = await fetch(`${state.origin}/healthz`, { signal: AbortSignal.timeout(3_000) });
    const body = await health.json().catch(() => null);
    check(
      "healthz",
      health.ok && body?.status === "ready",
      `status=${health.status} body=${JSON.stringify(body)}`,
    );
  } catch (error) {
    check("healthz", false, String(error));
  }

  try {
    const root = await fetch(`${state.origin}/`, { signal: AbortSignal.timeout(3_000) });
    check("root-page", root.ok, `status=${root.status} url=${state.origin}/`);
  } catch (error) {
    check("root-page", false, String(error));
  }

  const currentSha = gitSha();
  check("git-sha", currentSha === state.gitSha, `running=${state.gitSha} checkout=${currentSha}`);

  const ok = checks.every((item) => item.ok);
  console.log(
    JSON.stringify(
      { runId: state.runId, ok, origin: state.origin, evidenceDir: state.evidenceDir, checks },
      null,
      2,
    ),
  );

  if (!ok) process.exitCode = 1;
}

function cleanup() {
  if (!arg1) throw new Error("Usage: verify.mjs cleanup <run-id>");

  const state = readState(arg1);

  if (state.serverPid) {
    try {
      process.kill(-state.serverPid, "SIGTERM");
    } catch {}

    const waitUntil = Date.now() + 10_000;

    while (Date.now() < waitUntil) {
      try {
        process.kill(state.serverPid, 0);
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
      } catch {
        break;
      }
    }
  }

  compose(state.composeProject, "down", "--volumes", "--remove-orphans");
  rmSync(state.stateDir, { recursive: true, force: true });
  console.log(
    JSON.stringify(
      {
        cleaned: true,
        runId: state.runId,
        composeProject: state.composeProject,
        evidenceDir: state.evidenceDir,
        evidenceExists: existsSync(state.evidenceDir),
      },
      null,
      2,
    ),
  );
}

if (command === "launch") {
  await launch();
} else if (command === "doctor") {
  await doctor();
} else if (command === "cleanup") {
  cleanup();
} else {
  console.error(
    "Usage: verify.mjs <launch [run-id] [--build] [--stage=test|development|testing|demo] | doctor <run-id> | cleanup <run-id>>",
  );
  process.exit(1);
}
