import { z } from "zod";

/**
 * A scheduled job's dead-man's switch in Healthchecks.io. The job pings `<ping URL>/<slug>` after a
 * good run, which saves the time of that run, and `<ping URL>/<slug>/fail` after a bad one, which
 * alerts at once. A job that hangs, or never starts, alerts `periodSeconds + graceSeconds` after its
 * last good run.
 */
export type JobMonitor = {
  readonly slug: string;
  readonly description: string;
  /** How often the job is scheduled. */
  readonly periodSeconds: number;
  /** How late a good run may be. Also how long a job has to make its first good run. */
  readonly graceSeconds: number;
};

const minute = 60;
const hour = 60 * minute;

// GitHub starts the hourly collector late: from 16 to 22 December 2026 the longest gap between runs was
// 10 h, and in the five days before it reached 21.8 h. The feed lists only the current day, so a day
// without a run is lost: 12 h leaves time to start a run by hand, and 24 h would not. Design #236
// asked for 3 h, which most gaps exceed.
const collector = { periodSeconds: hour, graceSeconds: 11 * hour };

const originSync = { periodSeconds: 10 * minute, graceSeconds: 50 * minute };

export const jobMonitors: readonly JobMonitor[] = [
  { slug: "collect-testing", description: "collect.yml, testing", ...collector },
  { slug: "collect-production", description: "collect.yml, production", ...collector },
  {
    slug: "daily-backup",
    description: "daily-backup.yml in prumod/cairn-backups",
    periodSeconds: 24 * hour,
    graceSeconds: 2 * hour,
  },
  {
    slug: "assistant-origin-sync-testing",
    description: "assistant-origin-sync@testing.timer on the PC",
    ...originSync,
  },
  {
    slug: "assistant-origin-sync-production",
    description: "assistant-origin-sync@production.timer on the PC",
    ...originSync,
  },
];

const checkSchema = z.object({
  slug: z.string(),
  status: z.string(),
  uuid: z.string(),
  ping_url: z.url(),
  channels: z.string(),
});

const checksSchema = z.object({ checks: z.array(checkSchema) });

const pingsSchema = z.object({
  pings: z.array(z.object({ type: z.string(), date: z.string() })),
});

/** What Healthchecks.io knows about one job. */
export type JobStatus = {
  readonly slug: string;
  /** Healthchecks.io's status, or «missing» when the job has no check there. */
  readonly status: string;
  /** The time of the last good run, among the pings Healthchecks.io keeps (100 on the free plan). */
  readonly lastSuccess: string | null;
};

/** `grace` is late but not yet an alert. Every other status means nobody is watching, or it broke. */
export const isHealthy = ({ status }: JobStatus): boolean => status === "up" || status === "grace";

/** The Healthchecks.io API, and the project's key for it. */
export type HealthchecksApi = { readonly url: string; readonly key: string };

/**
 * Creates or updates one check per monitor. A check that was never pinged has no deadline in
 * Healthchecks.io, so a job that never ran would never alert: a new check gets a `/start` ping, which
 * makes the first good run due within the grace time. Throws when a check has nobody to alert.
 */
export async function registerMonitors(
  api: HealthchecksApi,
  monitors: readonly JobMonitor[],
): Promise<void> {
  await Promise.all(
    monitors.map(async (monitor) => {
      const check = checkSchema.parse(
        await request(api, "/checks/", {
          method: "POST",
          body: JSON.stringify({
            name: monitor.slug,
            slug: monitor.slug,
            desc: monitor.description,
            tags: "prumod scheduled-job",
            timeout: monitor.periodSeconds,
            grace: monitor.graceSeconds,
            channels: "*",
            unique: ["slug"],
          }),
        }),
      );

      if (check.channels === "")
        throw new Error(`${monitor.slug} alerts nobody: add an e-mail integration to the project.`);

      if (check.status === "new") await send(`${check.ping_url}/start`);
    }),
  );
}

/** The status of each monitor's check, in the monitors' order. */
export async function jobStatuses(
  api: HealthchecksApi,
  monitors: readonly JobMonitor[],
): Promise<JobStatus[]> {
  const { checks } = checksSchema.parse(await request(api, "/checks/"));

  return Promise.all(
    monitors.map(async ({ slug }) => {
      const check = checks.find((each) => each.slug === slug);

      if (check === undefined) return { slug, status: "missing", lastSuccess: null };

      const { pings } = pingsSchema.parse(await request(api, `/checks/${check.uuid}/pings/`));

      return {
        slug,
        status: check.status,
        lastSuccess: pings.find((ping) => ping.type === "success")?.date ?? null,
      };
    }),
  );
}

async function request(api: HealthchecksApi, path: string, init: RequestInit = {}) {
  const response = await send(api.url + path, {
    ...init,
    headers: { "X-Api-Key": api.key, "Content-Type": "application/json" },
  });

  return response.json();
}

async function send(url: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });

  // Without the URL: a ping URL is a credential.
  if (!response.ok) throw new Error(`Healthchecks.io answered HTTP ${response.status}.`);

  return response;
}
