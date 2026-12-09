import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

const UNUSED_PATTERN_SUFFIX = /(?:Aggregate|Policy|DomainEvent)$/;

/** Unused pattern names (#339 / CODING_STANDARDS.md): No type ends in Aggregate, Policy or DomainEvent. */
export const noUnusedPatternTypeSuffixRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Pattern naming (#339): Disallow type names ending in Aggregate, Policy, or DomainEvent.",
    },
    messages: {
      unusedPatternSuffix:
        'Pattern naming (#339): Type "{{name}}" must not end in "Aggregate", "Policy", or "DomainEvent". Use a bare domain word (Decision 12), a Filter, or an entity method.',
    },
  },
  createOnce(context) {
    const check = (id: ESTree.BindingIdentifier) => {
      if (UNUSED_PATTERN_SUFFIX.test(id.name)) {
        context.report({
          node: id,
          messageId: "unusedPatternSuffix",
          data: { name: id.name },
        });
      }
    };

    return {
      TSTypeAliasDeclaration(node) {
        check(node.id);
      },
      TSInterfaceDeclaration(node) {
        check(node.id);
      },
      ClassDeclaration(node) {
        if (node.id) check(node.id);
      },
    };
  },
});
