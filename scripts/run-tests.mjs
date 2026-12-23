import { globSync } from "node:fs";
import { spawnSync } from "node:child_process";

/**
 * The time zones that the time zone suite gives the machine, each with a clock that starts one
 * second before a daylight-saving change: Lisbon's autumn one, the product's own zone, and Los
 * Angeles's spring one, the machine's own zone. Kolkata has no change, and its offset has a half hour.
 */
const timeZoneRuns = [
  { TZ: "Asia/Kolkata", TEST_CLOCK_START: "2027-10-31T00:59:59Z" },
  { TZ: "America/Los_Angeles", TEST_CLOCK_START: "2027-03-14T09:59:59Z" },
];

function run(binary, args, env = {}) {
  const entrypoints = {
    vitest: "node_modules/vitest/vitest.mjs",
    bddgen: "node_modules/playwright-bdd/dist/cli/index.js",
    playwright: "node_modules/@playwright/test/cli.js",
  };

  const result = spawnSync(process.execPath, [entrypoints[binary], ...args], {
    stdio: "inherit",
    env: { ...process.env, ...env },
  });

  if (result.error) throw result.error;

  if (result.status !== 0) process.exit(result.status ?? 1);
}

const suite = process.argv[2];

if (suite === "fast") {
  const tests = globSync([
    "{apps/web,shared}/src/**/*.{spec,test}.{ts,tsx}",
    "apps/collector/{src,tests}/**/*.{spec,test}.ts",
    "apps/backup/tests/**/*.{spec,test}.ts",
    "packages/*/src/**/*.{spec,test}.{ts,tsx}",
    "apps/web/tests/{acceptance,typical}/integration/**/*.{spec,test}.{ts,tsx}",
  ]);

  run("vitest", ["run", ...(tests.length === 0 ? ["--passWithNoTests"] : [])]);

  if (tests.length === 0) console.log("SKIPPED: no Vitest tests yet; no behavior verified.");
} else if (suite === "timezones") {
  const zone = process.argv[3];
  const chosen = timeZoneRuns.filter(({ TZ }) => zone === undefined || TZ === zone);

  if (chosen.length === 0) throw new Error(`No time zone run for ${zone}.`);

  for (const env of chosen) {
    console.log(`\nTime zone ${env.TZ}, clock from ${env.TEST_CLOCK_START}`);
    run("vitest", ["run"], env);
  }
} else if (suite === "browser") {
  run("bddgen", []);

  if (globSync("features/**/*.feature").length === 0) {
    // Listing still loads Playwright's configuration, without requiring a browser.
    run("playwright", ["test", "--list", "--pass-with-no-tests"]);
    console.log("SKIPPED: no Playwright-BDD scenarios yet; no browser behavior verified.");
  } else {
    run("playwright", ["test"]);
  }
} else {
  throw new Error("Expected fast, timezones or browser suite.");
}
