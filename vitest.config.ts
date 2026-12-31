import { availableParallelism } from "node:os";
import { configDefaults, defineConfig } from "vitest/config";
import { gherkinFeaturePlugin } from "vitest-cucumber-context-mapper/vite";
import { include, propertyTests } from "./scripts/test-boundaries.mjs";

export default defineConfig({
  plugins: [gherkinFeaturePlugin()],
  test: {
    environment: "node",
    fileParallelism: true,
    maxWorkers: Math.min(8, Math.max(1, availableParallelism() - 1)),
    hookTimeout: 240_000,
    testTimeout: 15_000,
    include,
    exclude: [...configDefaults.exclude, propertyTests],
    allowOnly: false,
  },
});
