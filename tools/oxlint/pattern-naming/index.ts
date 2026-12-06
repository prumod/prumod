import { eslintCompatPlugin } from "@oxlint/plugins";

import { dtoViewModelDataOnlyRule } from "./rules/dto-view-model-data-only.ts";

/** Oxlint rules enforcing the pattern-naming decisions from prumod/prumod#339 and #341. */
const patternNamingPlugin = eslintCompatPlugin({
  meta: { name: "pattern-naming" },
  rules: {
    "dto-view-model-data-only": dtoViewModelDataOnlyRule,
  },
});

export default patternNamingPlugin;
