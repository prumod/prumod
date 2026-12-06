import { eslintCompatPlugin } from "@oxlint/plugins";

import { controllerServerFnRule } from "./rules/controller-server-fn.ts";
import { dtoViewModelDataOnlyRule } from "./rules/dto-view-model-data-only.ts";
import { noEventFileRule } from "./rules/no-event-file.ts";
import { noPresenterRule } from "./rules/no-presenter.ts";
import { noRowOrResultTypeSuffixRule } from "./rules/no-row-or-result-type-suffix.ts";
import { noUnusedPatternTypeSuffixRule } from "./rules/no-unused-pattern-type-suffix.ts";

/** Oxlint rules enforcing the pattern-naming decisions from prumod/prumod#339 and #341. */
const patternNamingPlugin = eslintCompatPlugin({
  meta: { name: "pattern-naming" },
  rules: {
    "controller-server-fn": controllerServerFnRule,
    "dto-view-model-data-only": dtoViewModelDataOnlyRule,
    "no-event-file": noEventFileRule,
    "no-presenter": noPresenterRule,
    "no-row-or-result-type-suffix": noRowOrResultTypeSuffixRule,
    "no-unused-pattern-type-suffix": noUnusedPatternTypeSuffixRule,
  },
});

export default patternNamingPlugin;
