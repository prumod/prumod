import { defineConfig } from "oxlint";

export default defineConfig({
  jsPlugins: [{ name: "comment-ban", specifier: "./index.ts" }],
  rules: { "comment-ban/no-comments": "error" },
});
