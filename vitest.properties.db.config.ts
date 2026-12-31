import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";
import { dbPropertyTests } from "./scripts/test-boundaries.mjs";

export default defineConfig({
  test: {
    environment: "node",
    include: [`apps/${dbPropertyTests}`, `packages/${dbPropertyTests}`],
    setupFiles: ["apps/web/tests/properties/replay.ts"],
    fileParallelism: true,
    maxWorkers: Math.min(4, Math.max(1, availableParallelism() - 1)),
    hookTimeout: 240_000,
    testTimeout: 120_000,
    allowOnly: false,
  },
});
