import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";
import { gherkinFeaturePlugin } from "vitest-cucumber-context-mapper/vite";

export default defineConfig({
  plugins: [gherkinFeaturePlugin()],
  test: {
    environment: "node",
    // Only when TEST_CLOCK_START names an instant, as `bun run test:timezones` does.
    setupFiles: process.env.TEST_CLOCK_START ? ["tests/support/shiftedClock.ts"] : [],
    fileParallelism: true,
    // Every database-backed file holds several connections to the test Postgres, which allows 100.
    // Vitest's default of one worker per core but one (35 here) exceeds that, so cap it at 8.
    // Below 8 cores keep the default: more workers than cores slows tests past their timeout.
    // VITEST_MAX_WORKERS overrides.
    maxWorkers: Math.min(8, Math.max(1, availableParallelism() - 1)),
    hookTimeout: 240_000,
    testTimeout: 15_000,
    include: [
      "apps/web/src/**/*.{spec,test}.{ts,tsx}",
      "apps/collector/src/**/*.{spec,test}.ts",
      "apps/collector/tests/**/*.{spec,test}.ts",
      "apps/assistant/src/**/*.{spec,test}.ts",
      "apps/assistant/tests/**/*.{spec,test}.ts",
      "apps/backup/tests/**/*.{spec,test}.ts",
      "packages/*/src/**/*.{spec,test}.{ts,tsx}",
      "packages/*/scripts/**/*.{spec,test}.ts",
      "scripts/**/*.{spec,test}.ts",
      "apps/web/tests/{acceptance,typical}/integration/**/*.{spec,test}.{ts,tsx}",
      "apps/web/tests/typical/useCaseReturnTypes.test.ts",
      "apps/web/tests/typical/repositoryReturnTypes.test.ts",
      "tests/system/**/*.{spec,test}.ts",
      "tools/oxlint/pattern-naming/**/*.test.ts",
    ],
    allowOnly: false,
  },
});
