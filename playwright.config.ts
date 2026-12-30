import { randomUUID } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import { defineBddConfig } from "playwright-bdd";
import { reserveTestPort } from "./apps/web/tests/support/testPort.js";

process.env.PRUMOD_E2E_DATABASE ??= "prumod_e2e_" + randomUUID().replaceAll("-", "");

process.env.PRUMOD_E2E_PORT ??= String((await reserveTestPort()).port);

const origin = "http://127.0.0.1:" + process.env.PRUMOD_E2E_PORT;

export default defineConfig({
  testDir: defineBddConfig({
    features: "features/**/*.feature",
    steps: "apps/web/tests/acceptance/e2e/**/*.steps.ts",
    outputDir: ".features-gen",
    missingSteps: "fail-on-gen",
    tags: "not @backend",
  }),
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
    timeout: 200_000,
  },
});
