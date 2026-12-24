import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: fileURLToPath(new URL("../../../../", import.meta.url)),
  test: {
    environment: "node",
    include: ["apps/web/tests/learning/**/*.learning.test.ts"],
    fileParallelism: false,
    hookTimeout: 240_000,
    testTimeout: 120_000,
  },
});
