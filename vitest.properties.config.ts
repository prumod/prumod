import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";
import { dbPropertyTests, propertyTests } from "./scripts/test-boundaries.mjs";

export default defineConfig({
  test: {
    environment: "node",
    include: [`apps/${propertyTests}`, `packages/${propertyTests}`],
    exclude: [`apps/${dbPropertyTests}`, `packages/${dbPropertyTests}`],
    setupFiles: ["apps/web/tests/properties/replay.ts"],
    fileParallelism: true,
    maxWorkers: Math.min(8, Math.max(1, availableParallelism() - 1)),
    hookTimeout: 240_000,
    testTimeout: 15_000,
    allowOnly: false,
    coverage: {
      include: [
        "apps/assistant/src/assertion/verifyAssertion.ts",
        "apps/web/src/pages/discovery/modules/assistant/useCases/**/*.ts",
        "apps/web/src/pages/discovery/modules/assistant/repos/**/InMemory*.ts",
      ],
      exclude: ["**/*.test.ts", "**/*.controller.ts"],
      reporter: [["text", { maxCols: 160 }]],
    },
  },
});
