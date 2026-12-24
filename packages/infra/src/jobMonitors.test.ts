import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { z } from "zod";
import { isHealthy, jobMonitors, jobStatuses, registerMonitors } from "./jobMonitors";

type Step = { name?: string; if?: string; run?: string; "timeout-minutes"?: number };

type Workflow = {
  on: { schedule?: { cron: string }[] };
  jobs: Record<
    string,
    { "timeout-minutes"?: number; with?: Record<string, string>; steps?: Step[] }
  >;
};

const root = join(import.meta.dirname, "../../..");
const collectorFile = join(root, ".github/workflows/collect-environment.yml");
const backupFile = join(root, "apps/backup/workflow/daily-backup.yml");
const reporter = join(root, "scripts/assistant-origin-sync-report.sh");
const load = (file: string): Workflow => parse(readFileSync(file, "utf8"));

const stepsNamed = (file: string, name: string) =>
  Object.values(load(file).jobs).flatMap((job) =>
    (job.steps ?? []).filter((step) => step.name === name),
  );

// A server that records each request's path, in place of Healthchecks.io.
let requests: string[] = [];
let requestBodies: string[] = [];
const answers = new Map<string, string>();

const server = createServer((request, response) => {
  requests.push(`${request.method} ${request.url}`);
  let body = "";

  request.setEncoding("utf8");
  request.on("data", (chunk: string) => {
    body += chunk;
  });
  request.on("end", () => {
    requestBodies.push(body);
    response.setHeader("Content-Type", "application/json");
    response.end(answers.get(`${request.method} ${request.url}`) ?? "{}");
  });
});

let origin = "";
let scratch = "";

beforeEach(async () => {
  requests = [];
  requestBodies = [];
  answers.clear();
  scratch = mkdtempSync(join(tmpdir(), "job-monitors-"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  const { port } = z.object({ port: z.number() }).parse(server.address());

  origin = `http://127.0.0.1:${port}`;
});

afterEach(async () => {
  rmSync(scratch, { recursive: true, force: true });
  await new Promise((resolve) => server.close(resolve));
});

/** The exit status of a program run with `env` added to this process's own. */
const statusOf = (file: string, args: string[], env: Record<string, string>) =>
  new Promise<number>((resolve) => {
    const child = execFile(file, args, { env: { ...process.env, ...env } });

    child.on("close", (code) => resolve(code ?? 1));
  });

const runStep = (step: Step | undefined, env: Record<string, string>) =>
  statusOf("bash", ["-e", "-c", step?.run ?? "exit 99"], env);

describe("every scheduled job has a monitor", () => {
  const scheduled = [".github/workflows", "apps/backup/workflow"]
    .flatMap((folder) => readdirSync(join(root, folder)).map((name) => join(root, folder, name)))
    .filter((file) => load(file).on.schedule !== undefined);

  // The slug a job hands to the workflow it calls, or the one its own steps ping.
  const monitorsOf = (file: string) =>
    Object.values(load(file).jobs).flatMap((job) => [
      ...(job.with?.monitor === undefined ? [] : [job.with.monitor]),
      ...(job.steps ?? []).flatMap((step) =>
        [...(step.run ?? "").matchAll(/PING_URL:\?[^}]*\}\/([a-z-]+)/g)].map((match) => match[1]),
      ),
    ]);

  it("covers each scheduled workflow, and each timer on the PC, with a monitor of its own", () => {
    const pinged = Object.fromEntries(
      scheduled.map((file) => [basename(file), [...new Set(monitorsOf(file))]]),
    );

    expect(pinged).toEqual({
      "collect.yml": ["collect-testing", "collect-production"],
      "daily-backup.yml": ["daily-backup"],
    });
    expect(jobMonitors.map(({ slug }) => slug)).toEqual([
      ...Object.values(pinged).flat(),
      "assistant-origin-sync-testing",
      "assistant-origin-sync-production",
    ]);
  });

  it("alerts 12 h after a collector's last good run, 26 h after a backup's and 1 h after a sync's", () => {
    expect(
      jobMonitors.map(({ periodSeconds, graceSeconds }) => (periodSeconds + graceSeconds) / 3_600),
    ).toEqual([12, 12, 26, 1, 1]);
  });
});

describe.each([
  { file: collectorFile, env: { MONITOR: "collect-testing" }, slug: "collect-testing" },
  { file: backupFile, env: { MONITOR: "" }, slug: "daily-backup" },
])("the pings of $slug", ({ file, env, slug }) => {
  const pings = stepsNamed(file, "Ping Healthchecks.io");
  const failures = stepsNamed(file, "Report the failure to Healthchecks.io");

  it("pings the monitor after a good run", async () => {
    expect(pings).toHaveLength(1);
    expect(await runStep(pings[0], { ...env, PING_URL: origin })).toBe(0);
    expect(requests).toEqual([`GET /${slug}`]);
  });

  it("pings /fail after a run that failed or ran out of time", async () => {
    expect(failures.length).toBeGreaterThan(0);

    for (const failure of failures) {
      requests = [];
      expect(failure.if).toBe("failure() || cancelled()");
      expect(await runStep(failure, { ...env, PING_URL: origin })).toBe(0);
      expect(requests).toEqual([`GET /${slug}/fail`]);
    }
  });

  it("fails the run when the ping URL is not set, instead of skipping the ping", async () => {
    for (const step of [...pings, ...failures])
      expect(await runStep(step, { ...env, PING_URL: "" })).not.toBe(0);
  });
});

it.each([
  { file: collectorFile, job: "collect", steps: ["Collect"] },
  {
    file: backupFile,
    job: "backup",
    steps: ["Dump the collection tables", "Restore the dump into a scratch database and check it"],
  },
])("the work of the $job job runs out of time before the job, which then reports it", (each) => {
  const limits = each.steps.map(
    (name) => stepsNamed(each.file, name)[0]?.["timeout-minutes"] ?? Infinity,
  );

  expect(limits.reduce((sum, limit) => sum + limit)).toBeLessThan(
    load(each.file).jobs[each.job]?.["timeout-minutes"] ?? 0,
  );
});

describe("assistant-origin-sync-report", () => {
  const report = (result: string, env: Record<string, string> = {}) =>
    statusOf("bash", [reporter, "production"], {
      SERVICE_RESULT: result,
      ASSISTANT_ORIGIN_HOME: scratch,
      HEALTHCHECKS_PING_URL: origin,
      ...env,
    });

  const lastSuccess = () => join(scratch, "production.last-success");

  it("saves the time of a good run and pings its monitor", async () => {
    expect(await report("success")).toBe(0);
    expect(readFileSync(lastSuccess(), "utf8")).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\n$/);
    expect(requests).toEqual(["GET /assistant-origin-sync-production"]);
  });

  it.each(["exit-code", "timeout", "signal"])("pings /fail after «%s»", async (result) => {
    writeFileSync(lastSuccess(), "2026-12-21T13:16:10Z\n");

    expect(await report(result)).toBe(0);
    expect(readFileSync(lastSuccess(), "utf8")).toBe("2026-12-21T13:16:10Z\n");
    expect(requests).toEqual(["GET /assistant-origin-sync-production/fail"]);
  });

  it("fails when the ping URL is not set, after it saved the time of the good run", async () => {
    expect(await report("success", { HEALTHCHECKS_PING_URL: "" })).not.toBe(0);
    expect(existsSync(lastSuccess())).toBe(true);
    expect(requests).toEqual([]);
  });
});

describe("the sync's systemd units", () => {
  const unit = (type: string) =>
    readFileSync(join(root, `apps/assistant/systemd/assistant-origin-sync@.${type}`), "utf8");

  it("run on the calendar, which a late start after boot cannot leave without a next run", () => {
    expect(unit("timer")).toMatch(/^OnCalendar=/m);
    expect(unit("timer")).not.toMatch(/^On(?:Boot|Startup|UnitActive)Sec=/m);
  });

  it("stop a run that hangs, and report every run", () => {
    expect(unit("service")).toMatch(/^TimeoutStartSec=5min$/m);
    expect(unit("service")).toMatch(/^ExecStopPost=\S+\/assistant-origin-sync-report %i$/m);
  });
});

describe("the Healthchecks.io checks", () => {
  const [monitor] = jobMonitors;

  if (monitor === undefined) throw new Error("No monitor.");

  const api = () => ({ url: `${origin}/api`, key: "key" });

  const check = (status: string, channels = "one") => ({
    slug: monitor.slug,
    status,
    uuid: "id",
    ping_url: `${origin}/ping`,
    channels,
  });

  it("starts the clock of a new check, so a job that never runs alerts too", async () => {
    answers.set("POST /api/checks/", JSON.stringify(check("new")));
    await registerMonitors(api(), [monitor]);

    expect(requests).toEqual(["POST /api/checks/", "GET /ping/start"]);
  });

  it("registers the backup with a 24 h period and 2 h grace in Healthchecks.io", async () => {
    const backup = jobMonitors.filter(({ slug }) => slug === "daily-backup");

    answers.set("POST /api/checks/", JSON.stringify({ ...check("up"), slug: "daily-backup" }));
    await registerMonitors(api(), backup);

    expect(requestBodies.map((body) => JSON.parse(body))).toEqual([
      expect.objectContaining({ slug: "daily-backup", timeout: 86400, grace: 7200 }),
    ]);
  });

  it("leaves the clock of a check that already runs alone", async () => {
    answers.set("POST /api/checks/", JSON.stringify(check("up")));
    await registerMonitors(api(), [monitor]);

    expect(requests).toEqual(["POST /api/checks/"]);
  });

  it("refuses a check that would alert nobody", async () => {
    answers.set("POST /api/checks/", JSON.stringify(check("new", "")));

    await expect(registerMonitors(api(), [monitor])).rejects.toThrow(/alerts nobody/);
  });

  it("reads the last good run, not the last ping, and names a job without a check", async () => {
    answers.set("GET /api/checks/", JSON.stringify({ checks: [check("down")] }));
    answers.set(
      "GET /api/checks/id/pings/",
      JSON.stringify({
        pings: [
          { type: "fail", date: "2026-12-23T02:00:00+00:00" },
          { type: "success", date: "2026-12-23T01:00:00+00:00" },
        ],
      }),
    );

    const statuses = await jobStatuses(api(), [monitor, { ...monitor, slug: "other" }]);

    expect(statuses).toEqual([
      { slug: monitor.slug, status: "down", lastSuccess: "2026-12-23T01:00:00+00:00" },
      { slug: "other", status: "missing", lastSuccess: null },
    ]);
    expect(statuses.some(isHealthy)).toBe(false);
  });
});
