// Proves that a broken scheduled job alerts, against a real Healthchecks server and a mail catcher in
// two throwaway containers: bun run monitors:prove
//
// It registers the real monitors with the shortest times Healthchecks.io accepts (60 s), then breaks
// one job in each way a job can break, by running the job's own steps and reporter, and waits for the
// e-mails. It takes about three minutes: a stale job alerts 120 s after its last good run. It needs
// Docker and a systemd user manager, and touches no installed unit and no deployed stage.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { parse } from "yaml";
import { jobMonitors, jobStatuses, registerMonitors } from "../src/jobMonitors";

const images = {
  healthchecks:
    "healthchecks/healthchecks@sha256:b9bbb91f605a57715808cb0c356e7e426727cd0223cc4138d1d2ef07b073f09b",
  mail: "axllent/mailpit@sha256:1f1a10999bb1ff72519f4d2693b1e08d878dd90f3beeb6abb5ecf1889f960721",
};

const root = join(import.meta.dirname, "../../..");
const run = `job-alerts-${process.pid}`;
const scratch = mkdtempSync(join(tmpdir(), `${run}-`));
const pingKey = "local-proof-ping-key";
const apiKey = "local-proof-api-key".padEnd(32, "0");

const docker = (...args: string[]) => execFileSync("docker", args, { encoding: "utf8" }).trim();

/** A free local port: the server needs its own address before it starts, to build ping URLs. */
const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = z.object({ port: z.number() }).parse(server.address());

      server.close(() => resolve(port));
    });
  });

async function until<T>(what: string, seconds: number, attempt: () => Promise<T | undefined>) {
  const deadline = Date.now() + seconds * 1_000;

  while (Date.now() < deadline) {
    const found = await attempt().catch(() => undefined);

    if (found !== undefined) return found;

    await delay(1_000);
  }

  throw new Error(`Gave up after ${seconds} s waiting for ${what}.`);
}

const workflowSchema = z.object({
  jobs: z.record(
    z.string(),
    z.object({
      steps: z.array(z.object({ name: z.string().optional(), run: z.string().optional() })),
    }),
  ),
});

/** Runs one step of a workflow as GitHub does, from the YAML's own text, and returns its status. */
function runStep(file: string, job: string, name: string, env: Record<string, string>) {
  const { jobs } = workflowSchema.parse(parse(readFileSync(join(root, file), "utf8")));
  const step = jobs[job]?.steps.find((each) => each.name === name);

  if (step?.run === undefined) throw new Error(`${file} has no step «${name}».`);

  const { status, stdout } = spawnSync("bash", ["-e", "-c", step.run], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });

  console.log(`  ${file} «${name}» exited ${status}${stdout ? `: ${stdout.trim()}` : ""}`);

  return status;
}

/** Runs `command` as assistant-origin-sync's unit would run the sync, with the unit's reporter. */
function runAsSyncUnit(stage: string, pingUrl: string, command: readonly string[]) {
  const { status, stderr } = spawnSync("systemd-run", [
    "--user",
    "--quiet",
    "--wait",
    "--collect",
    `--unit=${run}-${stage}`,
    "--property=Type=oneshot",
    "--property=TimeoutStartSec=15s",
    `--property=ExecStopPost=${join(root, "scripts/assistant-origin-sync-report.sh")} ${stage}`,
    `--setenv=HEALTHCHECKS_PING_URL=${pingUrl}`,
    `--setenv=ASSISTANT_ORIGIN_HOME=${scratch}`,
    ...command,
  ]);

  console.log(
    `  sync unit (${stage}) running «${command.join(" ")}» exited ${status}`,
    `${stderr}`,
  );
}

const collectorFile = ".github/workflows/collect-environment.yml";
const backupFile = "apps/backup/workflow/daily-backup.yml";
const pingStep = "Ping Healthchecks.io";
const failStep = "Report the failure to Healthchecks.io";

try {
  const [mailPort, port] = [await freePort(), await freePort()];
  const origin = `http://127.0.0.1:${port}`;
  const mail = `http://127.0.0.1:${mailPort}`;

  docker(
    "run",
    "-d",
    "--rm",
    "--name",
    `${run}-mail`,
    "-p",
    `127.0.0.1:${mailPort}:8025`,
    images.mail,
  );

  const mailHost = docker(
    "inspect",
    "-f",
    "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
    `${run}-mail`,
  );

  const settings = {
    DB: "sqlite",
    DB_NAME: "/tmp/hc.sqlite",
    SECRET_KEY: "local-proof",
    ALLOWED_HOSTS: "*",
    SITE_ROOT: origin,
    DEFAULT_FROM_EMAIL: "healthchecks@example.test",
    EMAIL_HOST: mailHost,
    EMAIL_PORT: "1025",
    EMAIL_USE_TLS: "False",
    EMAIL_USE_VERIFICATION: "False",
  };

  docker(
    "run",
    "-d",
    "--rm",
    "--name",
    `${run}-hc`,
    "-p",
    `127.0.0.1:${port}:8000`,
    ...Object.entries(settings).flatMap(([name, value]) => ["-e", `${name}=${value}`]),
    images.healthchecks,
  );

  await until("the Healthchecks server", 120, async () =>
    (await fetch(`${origin}/accounts/login/`)).ok ? true : undefined,
  );

  docker(
    "exec",
    `${run}-hc`,
    "./manage.py",
    "shell",
    "-c",
    `
import json
from django.contrib.auth.models import User
from hc.accounts.models import Project
from hc.api.models import Channel
user = User.objects.create_user("proof", "owner@example.test", "proof")
project = Project.objects.create(owner=user, badge_key="proof", api_key="${apiKey}", ping_key="${pingKey}")
Channel.objects.create(project=project, kind="email", email_verified=True,
    value=json.dumps({"value": "owner@example.test", "up": False, "down": True}))
`,
  );

  const api = { url: `${origin}/api/v3`, key: apiKey };

  const monitors = jobMonitors.map((monitor) => ({
    ...monitor,
    periodSeconds: 60,
    graceSeconds: 60,
  }));

  const pingUrl = `${origin}/ping/${pingKey}`;
  const started = Date.now();
  const elapsed = () => `${Math.round((Date.now() - started) / 1_000)} s`;

  await registerMonitors(api, monitors);
  console.log("Registered. collect-testing never starts: nothing runs it.");

  const messagesSchema = z.object({ messages: z.array(z.object({ Subject: z.string() })) });

  const alertFor = (slug: string, seconds: number) =>
    until(`the alert for ${slug}`, seconds, async () => {
      const { messages } = messagesSchema.parse(
        await (await fetch(`${mail}/api/v1/messages`)).json(),
      );

      return messages.find(({ Subject }) => Subject.includes("DOWN") && Subject.includes(slug));
    }).then(({ Subject }) => console.log(`ALERT after ${elapsed()}: «${Subject}»`));

  console.log("collect-production throws: its database refuses the connection.");

  const collected = runStep(collectorFile, "collect", "Collect", {
    DATABASE_URL: "postgresql://nobody:nothing@127.0.0.1:1/none",
  });

  if (collected === 0) throw new Error("The broken collector run did not fail.");

  const reported = runStep(collectorFile, "collect", failStep, {
    PING_URL: pingUrl,
    MONITOR: "collect-production",
  });

  if (reported !== 0) throw new Error("The collector failed to report the error.");

  console.log("assistant-origin-sync-testing works once, then hangs until systemd stops it.");
  runAsSyncUnit("testing", pingUrl, ["true"]);

  const saved = readFileSync(join(scratch, "testing.last-success"), "utf8").trim();

  runAsSyncUnit("testing", pingUrl, ["sleep", "600"]);

  if (readFileSync(join(scratch, "testing.last-success"), "utf8").trim() !== saved)
    throw new Error("The hung run changed the saved last success.");

  console.log(`  its saved last success is still ${saved}`);

  console.log("daily-backup works once, then never runs again.");

  if (runStep(backupFile, "publish", pingStep, { PING_URL: pingUrl }) !== 0)
    throw new Error("The backup did not report its initial success.");

  console.log("assistant-origin-sync-production keeps working: it must not alert.");

  const healthy = setInterval(
    () => void fetch(`${pingUrl}/assistant-origin-sync-production`).catch(() => undefined),
    20_000,
  );

  try {
    await Promise.all([
      alertFor("collect-production", 60),
      alertFor("assistant-origin-sync-testing", 60),
      alertFor("collect-testing", 150),
      alertFor("daily-backup", 210),
    ]);
  } finally {
    clearInterval(healthy);
  }

  const statuses = await jobStatuses(api, monitors);

  console.table(statuses);

  const down = statuses.filter(({ status }) => status === "down").map(({ slug }) => slug);

  const expected = [
    "collect-testing",
    "collect-production",
    "daily-backup",
    "assistant-origin-sync-testing",
  ];

  if (down.join() !== expected.join()) throw new Error(`Down: ${down.join()}.`);

  const { messages } = messagesSchema.parse(await (await fetch(`${mail}/api/v1/messages`)).json());

  if (messages.some(({ Subject }) => Subject.includes("assistant-origin-sync-production")))
    throw new Error("The healthy production sync also sent an alert.");

  if (!statuses.find(({ slug }) => slug === "daily-backup")?.lastSuccess)
    throw new Error("The stale backup lost its last success.");

  console.log("PROVED: all four broken jobs alerted by e-mail, and the healthy one did not.");
} finally {
  spawnSync("docker", ["rm", "-f", `${run}-hc`, `${run}-mail`]);
  rmSync(scratch, { recursive: true, force: true });
}
