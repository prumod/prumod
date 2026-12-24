// The scheduled jobs' checks in Healthchecks.io.
//   bun run monitors:register   creates or updates every check of src/jobMonitors.ts
//   bun run monitors:status     prints each job's last good run; exits 1 when one is not healthy
import { z } from "zod";
import { isHealthy, jobMonitors, jobStatuses, registerMonitors } from "../src/jobMonitors";

const environment = z.object({
  HEALTHCHECKS_API_KEY: z.string().min(1),
  HEALTHCHECKS_API_URL: z.url().default("https://healthchecks.io/api/v3"),
});

const env = environment.parse(process.env);

const api = { url: env.HEALTHCHECKS_API_URL, key: env.HEALTHCHECKS_API_KEY };
const command = z.enum(["register", "status"]).parse(process.argv[2]);

if (command === "register") await registerMonitors(api, jobMonitors);

const statuses = await jobStatuses(api, jobMonitors);

console.table(statuses);

if (command === "status" && !statuses.every(isHealthy)) process.exitCode = 1;
