import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

const FUNCTIONS_FILE = /\.functions\.[cm]?[jt]sx?$/;
const CONTROLLER_FILE = /\.controller\.[cm]?[jt]sx?$/;
const SERVER_FN = "createServerFn";

function importedName(specifier: ESTree.ImportSpecifier): string {
  return specifier.imported.type === "Identifier"
    ? specifier.imported.name
    : String(specifier.imported.value);
}

/** Local names bound to `createServerFn` by `import { createServerFn as x }`. */
function serverFnAliases(program: ESTree.Program): Set<string> {
  return new Set(
    program.body
      .filter((stmt) => stmt.type === "ImportDeclaration")
      .flatMap((stmt) => stmt.specifiers)
      .filter(
        (specifier): specifier is ESTree.ImportSpecifier =>
          specifier.type === "ImportSpecifier" && importedName(specifier) === SERVER_FN,
      )
      .map((specifier) => specifier.local.name),
  );
}

/** `Start.createServerFn` or `Start["createServerFn"]`. */
function isServerFnMember(callee: ESTree.Expression): boolean {
  if (callee.type !== "MemberExpression") return false;

  if (!callee.computed)
    return callee.property.type === "Identifier" && callee.property.name === SERVER_FN;

  return callee.property.type === "Literal" && callee.property.value === SERVER_FN;
}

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
    let aliases = new Set<string>([SERVER_FN]);

    return {
      Program(node) {
        aliases = new Set([SERVER_FN, ...serverFnAliases(node)]);

        if (FUNCTIONS_FILE.test(context.filename)) {
          context.report({ node, messageId: "functionsFile" });
        }
      },
      CallExpression(node) {
        const callsServerFn =
          (node.callee.type === "Identifier" && aliases.has(node.callee.name)) ||
          isServerFnMember(node.callee);

        if (callsServerFn && !CONTROLLER_FILE.test(context.filename)) {
          context.report({ node, messageId: "serverFnOutsideController" });
        }
      },
    };
  },
});
