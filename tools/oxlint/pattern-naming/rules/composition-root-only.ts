import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

const ADAPTER_PREFIX = /^(?:Drizzle|Neon|AiSdk|DiarioDaRepublica|InMemory|Scripted|Fixture)[A-Z]/;

/** Every adapter pattern word (Decision 12), so a new adapter cannot escape by its prefix. */
const ADAPTER_SUFFIX = /(?:Repository|Source|Runtime|Client|UnitOfWork|WriteBatches|Spy)$/;

const TEST_FILE =
  /(?:\.(?:test|spec)\.[cm]?[jt]sx?$|(?:^|\/)(?:apps|packages)\/[^/]+\/tests\/|(?:^|\/)tests\/)/;

const WEB_COMPOSITION_ROOT = /(?:^|\/)apps\/web\/src\/compositionRoot\.server\.ts$/;

const COLLECTOR_COMPOSITION_ROOT = /(?:^|\/)apps\/collector\/src\/compositionRoot\.ts$/;

/**
 * Library classes whose names look like adapters, by the package that exports them. Only these are
 * exempt: a package path could re-export one of this repository's adapters under its own name.
 */
const LIBRARY_CLASSES: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["@tanstack/react-query", new Set(["QueryClient"])],
]);

const COMPOSITION_ROOT_BASENAME = /(?:^|\/)compositionRoot(?:\.[^/]+)?\.[cm]?[jt]sx?$/;

function isAllowedAdapterConstructionFile(filename: string): boolean {
  const normalized = filename.replaceAll("\\", "/");

  return (
    WEB_COMPOSITION_ROOT.test(normalized) ||
    COLLECTOR_COMPOSITION_ROOT.test(normalized) ||
    TEST_FILE.test(normalized)
  );
}

function isCompositionRootFilenameViolation(filename: string): boolean {
  const normalized = filename.replaceAll("\\", "/");

  if (TEST_FILE.test(normalized)) return false;

  if (!COMPOSITION_ROOT_BASENAME.test(normalized)) return false;

  return !WEB_COMPOSITION_ROOT.test(normalized) && !COLLECTOR_COMPOSITION_ROOT.test(normalized);
}

function isAdapterClassName(name: string): boolean {
  return ADAPTER_PREFIX.test(name) || ADAPTER_SUFFIX.test(name);
}

/** Local names bound to a known library class, such as `QueryClient` from @tanstack/react-query. */
function libraryImports(program: ESTree.Program): Set<string> {
  return new Set(
    program.body
      .filter((stmt) => stmt.type === "ImportDeclaration")
      .flatMap((stmt) => {
        const classes = LIBRARY_CLASSES.get(stmt.source.value);

        if (!classes) return [];

        return stmt.specifiers
          .filter(
            (specifier) =>
              specifier.type === "ImportSpecifier" &&
              specifier.imported.type === "Identifier" &&
              classes.has(specifier.imported.name),
          )
          .map((specifier) => specifier.local.name);
      }),
  );
}

/**
 * The adapter class whose method (not constructor) holds `node`, such as `NeonWriteBatches` for
 * `open() { return new NeonWriteBatch(db) }`. A factory adapter creates its per-unit object at run time.
 */
function enclosingAdapterMethodClass(node: ESTree.Node): string | null {
  let child: ESTree.Node = node;

  for (let parent = child.parent; parent; child = parent, parent = parent.parent) {
    if (parent.type !== "MethodDefinition" || parent.value !== child) continue;

    if (parent.kind !== "method") return null;

    const classNode = parent.parent?.parent;

    if (classNode?.type !== "ClassDeclaration" || !classNode.id) return null;

    return isAdapterClassName(classNode.id.name) ? classNode.id.name : null;
  }

  return null;
}

/**
 * Decision 5: The composition root is exactly apps/web/src/compositionRoot.server.ts and
 * apps/collector/src/compositionRoot.ts; adapters are constructed with `new` only there and in tests.
 */
export const compositionRootOnlyRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Decision 5: Restrict composition root file names and adapter `new` construction to compositionRoot and tests.",
    },
    messages: {
      wrongCompositionRootPath:
        'Decision 5: The composition root must be exactly "apps/web/src/compositionRoot.server.ts" (web) or "apps/collector/src/compositionRoot.ts" (collector).',
      adapterNewOutsideRoot:
        'Decision 5: Construct adapter "{{name}}" with "new" only in apps/web/src/compositionRoot.server.ts, apps/collector/src/compositionRoot.ts, or tests.',
    },
  },
  createOnce(context) {
    let declaredClasses = new Set<string>();
    let libraryNames = new Set<string>();

    return {
      Program(node) {
        declaredClasses = new Set();
        libraryNames = libraryImports(node);

        for (const stmt of node.body) {
          if (stmt.type === "ClassDeclaration" && stmt.id) {
            declaredClasses.add(stmt.id.name);
          } else if (
            stmt.type === "ExportNamedDeclaration" &&
            stmt.declaration?.type === "ClassDeclaration" &&
            stmt.declaration.id
          ) {
            declaredClasses.add(stmt.declaration.id.name);
          }
        }

        if (isCompositionRootFilenameViolation(context.filename)) {
          context.report({ node, messageId: "wrongCompositionRootPath" });
        }
      },
      NewExpression(node) {
        if (node.callee.type !== "Identifier") return;

        const name = node.callee.name;

        if (!isAdapterClassName(name) || libraryNames.has(name)) return;

        // A factory adapter (such as NeonWriteBatches) may create a class of its own file in its methods.
        const factory = enclosingAdapterMethodClass(node);

        if (factory && declaredClasses.has(factory) && declaredClasses.has(name)) return;

        if (isAllowedAdapterConstructionFile(context.filename)) return;

        context.report({
          node,
          messageId: "adapterNewOutsideRoot",
          data: { name },
        });
      },
    };
  },
});
