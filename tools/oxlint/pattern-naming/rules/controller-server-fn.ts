import { defineRule } from "@oxlint/plugins";

const FUNCTIONS_FILE = /\.functions\.[cm]?[jt]sx?$/;
const CONTROLLER_FILE = /\.controller\.[cm]?[jt]sx?$/;

/** Decision 3: No *.functions.ts files; createServerFn is called only in *.controller.ts. */
export const controllerServerFnRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Decision 3: Disallow *.functions.ts files and restrict createServerFn calls to *.controller.ts.",
    },
    messages: {
      functionsFile:
        'Decision 3: Do not use "*.functions.ts" files. Rename the RPC entry to "*.controller.ts".',
      serverFnOutsideController:
        'Decision 3: Call "createServerFn" only inside a "*.controller.ts" file.',
    },
  },
  createOnce(context) {
    return {
      Program(node) {
        if (FUNCTIONS_FILE.test(context.filename)) {
          context.report({ node, messageId: "functionsFile" });
        }
      },
      CallExpression(node) {
        if (
          node.callee.type === "Identifier" &&
          node.callee.name === "createServerFn" &&
          !CONTROLLER_FILE.test(context.filename)
        ) {
          context.report({ node, messageId: "serverFnOutsideController" });
        }
      },
    };
  },
});
