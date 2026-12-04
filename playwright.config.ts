import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { defineConfig, devices } from "@playwright/test";
import { defineBddConfig } from "playwright-bdd";

// One disposable database for the whole run. Workers inherit it, so the steps can seed rows.
process.env.PRUMOD_E2E_DATABASE ??= "prumod_e2e_" + randomUUID().replaceAll("-", "");

// One free port for the whole run, so worktrees can run the browser tests at the same time.
// Workers load this file again and inherit the value.
async function freePort() {
  const server = createServer();

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();

  await new Promise<void>((resolve) => server.close(() => resolve()));

  if (!(address instanceof Object)) throw new Error("No free test port.");

  return String(address.port);
}

process.env.PRUMOD_E2E_PORT ??= await freePort();

const origin = "http://127.0.0.1:" + process.env.PRUMOD_E2E_PORT;

export default defineConfig({
  testDir: defineBddConfig({
    features: "features/**/*.feature",
    steps: "apps/web/tests/acceptance/e2e/**/*.steps.ts",
    outputDir: ".features-gen",
    missingSteps: "fail-on-gen",
    // @backend scenarios run in Vitest (apps/*/tests); the browser suite binds only the others.
    tags: "not @backend",
  }),
  // Runs in the same worktree share nothing: each has its own port, database and artifacts.
  outputDir: "test-results/" + process.env.PRUMOD_E2E_PORT,
  forbidOnly: true,
  retries: 0,
  workers: 1,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: origin,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "exec node --import tsx scripts/start-browser-test-server.ts",
    gracefulShutdown: { signal: "SIGTERM", timeout: 10000 },
    env: { NODE_ENV: "test", PRUMOD_E2E_PORT: process.env.PRUMOD_E2E_PORT },
    url: origin,
    reuseExistingServer: false,
  },
});
