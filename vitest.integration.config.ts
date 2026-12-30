import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";
import { gherkinFeaturePlugin } from "vitest-cucumber-context-mapper/vite";
import { filesForBoundary } from "./scripts/test-boundaries.mjs";

export default defineConfig({
  plugins: [gherkinFeaturePlugin()],
  test: {
    environment: "node",
    include: filesForBoundary(process.cwd(), "integration"),
    fileParallelism: true,
    maxWorkers: Math.min(8, Math.max(1, availableParallelism() - 1)),
    hookTimeout: 240_000,
    testTimeout: 15_000,
    allowOnly: false,
  },
});
