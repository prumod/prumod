import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";
import { gherkinFeaturePlugin } from "vitest-cucumber-context-mapper/vite";

export default defineConfig({
  plugins: [gherkinFeaturePlugin()],
  test: {
    environment: "node",
    fileParallelism: true,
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
      "apps/web/tests/typical/conventions.test.ts",
      "tests/system/**/*.{spec,test}.ts",
      "tools/oxlint/pattern-naming/**/*.test.ts",
      "tools/oxlint/comment-ban/**/*.test.ts",
    ],
    allowOnly: false,
  },
});
