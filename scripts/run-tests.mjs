import { globSync } from "node:fs";
import { spawnSync } from "node:child_process";

function run(binary, args) {
  const entrypoints = {
    vitest: "node_modules/vitest/vitest.mjs",
    bddgen: "node_modules/playwright-bdd/dist/cli/index.js",
    playwright: "node_modules/@playwright/test/cli.js",
  };

  const result = spawnSync(process.execPath, [entrypoints[binary], ...args], {
    stdio: "inherit",
  });

  if (result.error) throw result.error;

  if (result.status !== 0) process.exit(result.status ?? 1);
}

const [suite, shard] = process.argv.slice(2);
const shardArgs = shard === undefined ? [] : ["--shard", shard];

const configOf = {
  unit: "vitest.unit.config.ts",
  integration: "vitest.integration.config.ts",
  system: "vitest.system.config.ts",
  all: "vitest.config.ts",
};

if (Object.hasOwn(configOf, suite)) {
  const config = configOf[suite];

  const tests = globSync(
    {
      unit: ["apps/web/src/**/*.{spec,test}.{ts,tsx}"],
      integration: ["apps/web/tests/**/*.{spec,test}.{ts,tsx}"],
      system: ["tests/system/**/*.{spec,test}.ts"],
      all: ["**/*.{spec,test}.{ts,tsx}"],
    }[suite],
  );

  run("vitest", [
    "run",
    "--config",
    config,
    ...shardArgs,
    ...(tests.length === 0 ? ["--passWithNoTests"] : []),
  ]);
} else if (suite === "e2e") {
  run("bddgen", []);

  if (globSync("features/**/*.feature").length === 0) {
    run("playwright", ["test", "--list", "--pass-with-no-tests", ...shardArgs]);
    console.log("SKIPPED: no Playwright-BDD scenarios yet; no browser behavior verified.");
  } else {
    run("playwright", ["test", ...shardArgs]);
  }
} else {
  throw new Error("Expected unit, integration, system, e2e, or all suite.");
}
