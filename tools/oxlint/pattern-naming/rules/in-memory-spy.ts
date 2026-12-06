import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

function extendsSpy(superClass: ESTree.Expression | null | undefined): boolean {
  return superClass?.type === "Identifier" && superClass.name === "Spy";
}

/** Decision 4: A class named InMemory* extends Spy and ends in Spy. */
export const inMemorySpyRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Decision 4: A class named InMemory* must extend Spy and end in Spy.",
    },
    messages: {
      missingSpySuffix:
        'Decision 4: Class "{{name}}" starts with "InMemory" and must end in "Spy" (for example "{{name}}Spy").',
      missingSpyBase:
        'Decision 4: Class "{{name}}" starts with "InMemory" and must extend "Spy<T>".',
    },
  },
  createOnce(context) {
    const check = (node: ESTree.Class) => {
      if (!node.id || !node.id.name.startsWith("InMemory")) return;

      if (!node.id.name.endsWith("Spy")) {
        context.report({
          node: node.id,
          messageId: "missingSpySuffix",
          data: { name: node.id.name },
        });
      }

      if (!extendsSpy(node.superClass)) {
        context.report({
          node: node.id,
          messageId: "missingSpyBase",
          data: { name: node.id.name },
        });
      }
    };

    return {
      ClassDeclaration: check,
      ClassExpression: check,
    };
  },
});
