import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

const UNIT_OF_WORK_FILE = /\.unitOfWork\.[cm]?[jt]sx?$/;
const UNIT_OF_WORK_NAME = /(?:UnitOfWork$|^WriteBatches?$)/;
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;

/** Decision 6: The unit-of-work interface lives in *.unitOfWork.ts. */
export const unitOfWorkFileRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Decision 6: Require unit-of-work interfaces to live in *.unitOfWork.ts.",
    },
    messages: {
      wrongFile:
        'Decision 6: Unit-of-work interface "{{name}}" must live in a "*.unitOfWork.ts" file.',
    },
  },
  createOnce(context) {
    const check = (id: ESTree.BindingIdentifier) => {
      if (TEST_FILE.test(context.filename)) return;

      if (!UNIT_OF_WORK_NAME.test(id.name)) return;

      if (UNIT_OF_WORK_FILE.test(context.filename)) return;

      context.report({
        node: id,
        messageId: "wrongFile",
        data: { name: id.name },
      });
    };

    return {
      TSInterfaceDeclaration(node) {
        check(node.id);
      },
      TSTypeAliasDeclaration(node) {
        check(node.id);
      },
    };
  },
});
