import { defineConfig } from "oxlint";

export default defineConfig({
  jsPlugins: [{ name: "pattern-naming", specifier: "./index.ts" }],
  rules: {
    "pattern-naming/composition-root-only": "error",
    "pattern-naming/controller-server-fn": "error",
    "pattern-naming/domain-and-pattern-type-names": "error",
    "pattern-naming/dto-view-model-data-only": "error",
    "pattern-naming/in-memory-spy": "error",
    "pattern-naming/known-file-suffix": "error",
    "pattern-naming/no-event-file": "error",
    "pattern-naming/no-presenter": "error",
    "pattern-naming/no-row-or-result-type-suffix": "error",
    "pattern-naming/no-unused-pattern-type-suffix": "error",
    "pattern-naming/unit-of-work-file": "error",
  },
});
