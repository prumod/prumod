import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["apps/**/*.property.test.{ts,tsx}", "packages/**/*.property.test.{ts,tsx}"],
    fileParallelism: true,
    maxWorkers: Math.min(8, Math.max(1, availableParallelism() - 1)),
    hookTimeout: 240_000,
    testTimeout: 15_000,
    allowOnly: false,
  },
});
