import { defineConfig } from "oxlint";

export default defineConfig({
  jsPlugins: [{ name: "pattern-naming", specifier: "./index.ts" }],
  rules: {
    "pattern-naming/dto-view-model-data-only": "error",
  },
});
