import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

const ROW_SUFFIX = /Row$/;
const RESULT_SUFFIX = /Result$/;

/** Decisions 1 and 7: No type name ends in Row; Result is reserved for the ok/err type. */
export const noRowOrResultTypeSuffixRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Decision 1, 7: Disallow type names ending in Row or Result (other than Result itself).",
    },
    messages: {
      rowSuffix:
        'Decision 1, 7: Type "{{name}}" must not end in "Row". Use "*ReadModel" for a repository read model, "*ViewModel" for a UI row, or a domain name for internal records.',
      resultSuffix:
        'Decision 1, 7: Type "{{name}}" must not end in "Result"; "Result" is reserved for the ok/err type from @primitivestack/core. Name the type for what it represents (for example "*Outcome", "*OutputDto", or "*Reply").',
    },
  },
  createOnce(context) {
    const check = (id: ESTree.BindingIdentifier) => {
      if (ROW_SUFFIX.test(id.name)) {
        context.report({ node: id, messageId: "rowSuffix", data: { name: id.name } });

        return;
      }

      if (id.name !== "Result" && RESULT_SUFFIX.test(id.name)) {
        context.report({ node: id, messageId: "resultSuffix", data: { name: id.name } });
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
