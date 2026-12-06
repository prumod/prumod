import { eslintCompatPlugin } from "@oxlint/plugins";

import { compositionRootOnlyRule } from "./rules/composition-root-only.ts";
import { controllerServerFnRule } from "./rules/controller-server-fn.ts";
import { domainAndPatternTypeNamesRule } from "./rules/domain-and-pattern-type-names.ts";
import { dtoViewModelDataOnlyRule } from "./rules/dto-view-model-data-only.ts";
import { inMemorySpyRule } from "./rules/in-memory-spy.ts";
import { knownFileSuffixRule } from "./rules/known-file-suffix.ts";
import { noEventFileRule } from "./rules/no-event-file.ts";
import { noPresenterRule } from "./rules/no-presenter.ts";
import { noRowOrResultTypeSuffixRule } from "./rules/no-row-or-result-type-suffix.ts";
import { noUnusedPatternTypeSuffixRule } from "./rules/no-unused-pattern-type-suffix.ts";
import { unitOfWorkFileRule } from "./rules/unit-of-work-file.ts";

/** Oxlint rules enforcing the pattern-naming decisions from prumod/prumod#339 and #341. */
const patternNamingPlugin = eslintCompatPlugin({
  meta: { name: "pattern-naming" },
  rules: {
    "composition-root-only": compositionRootOnlyRule,
    "controller-server-fn": controllerServerFnRule,
    "domain-and-pattern-type-names": domainAndPatternTypeNamesRule,
    "dto-view-model-data-only": dtoViewModelDataOnlyRule,
    "in-memory-spy": inMemorySpyRule,
    "known-file-suffix": knownFileSuffixRule,
    "no-event-file": noEventFileRule,
    "no-presenter": noPresenterRule,
    "no-row-or-result-type-suffix": noRowOrResultTypeSuffixRule,
    "no-unused-pattern-type-suffix": noUnusedPatternTypeSuffixRule,
    "unit-of-work-file": unitOfWorkFileRule,
  },
});

export default patternNamingPlugin;
