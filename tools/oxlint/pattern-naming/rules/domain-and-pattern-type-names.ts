import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

const FORBIDDEN_DOMAIN_SUFFIX = /(?:Entity|Value|ValueObject|Exception|Error)$/;

const FILE_PATTERN_TYPE_SUFFIX: ReadonlyMap<string, string> = new Map([
  ["repository", "Repository"],
  ["useCase", "UseCase"],
  ["viewModel", "ViewModel"],
  ["readModel", "ReadModel"],
  ["filter", "Filter"],
  ["source", "Source"],
  ["client", "Client"],
  ["runtime", "Runtime"],
]);

const IMPLEMENTED_PATTERNS = [
  "Repository",
  "Filter",
  "Source",
  "Client",
  "Runtime",
  "UseCase",
  "Mapper",
  "Controller",
  "UnitOfWork",
];

const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$/;

function filePatternSuffix(filename: string): string | null {
  if (TEST_FILE.test(filename)) return null;

  const normalized = filename.replaceAll("\\", "/");
  const lastSlash = normalized.lastIndexOf("/");
  const base = lastSlash === -1 ? normalized : normalized.slice(lastSlash + 1);
  const parts = base.split(".");

  if (parts.length < 3) return null;

  const segment = parts[parts.length - 2];

  if (segment && FILE_PATTERN_TYPE_SUFFIX.has(segment)) return segment;

  return null;
}

function isEntityOrExceptionBase(superClass: ESTree.Expression | null | undefined): boolean {
  if (!superClass) return false;

  if (superClass.type === "Identifier" && superClass.name === "Entity") return true;

  if (
    superClass.type === "CallExpression" &&
    superClass.callee.type === "Identifier" &&
    superClass.callee.name === "Exception"
  ) {
    return true;
  }

  return false;
}

function isValueObjectAlias(node: ESTree.TSTypeAliasDeclaration): boolean {
  return (
    node.typeAnnotation.type === "TSTypeReference" &&
    node.typeAnnotation.typeName.type === "Identifier" &&
    node.typeAnnotation.typeName.name === "Value"
  );
}

function implementedInterfaceName(heritage: ESTree.TSClassImplements): string | null {
  if (heritage.expression.type === "Identifier") return heritage.expression.name;

  return null;
}

function collectExportedTypeNames(program: ESTree.Program): string[] {
  const names: string[] = [];

  for (const stmt of program.body) {
    if (stmt.type === "ExportNamedDeclaration") {
      const decl = stmt.declaration;

      if (
        decl &&
        (decl.type === "TSTypeAliasDeclaration" ||
          decl.type === "TSInterfaceDeclaration" ||
          decl.type === "ClassDeclaration") &&
        decl.id
      ) {
        names.push(decl.id.name);
      }

      for (const spec of stmt.specifiers) {
        if (spec.exported.type === "Identifier") names.push(spec.exported.name);
      }
    }
  }

  return names;
}

/**
 * Decision 12:
 * - Domain concepts (Entity, Value object, Exception(tag)) use bare domain words without Entity/Value/ValueObject/Exception/Error suffixes.
 * - A file x.<pattern>.ts exports a type ending in that pattern word.
 * - A class implementing a *<Pattern> interface ends in <Pattern> (or <Pattern>Spy).
 */
export const domainAndPatternTypeNamesRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Decision 12: Enforce bare domain names for Entity/Value/Exception and pattern suffixes for pattern files and implementations.",
    },
    messages: {
      forbiddenDomainSuffix:
        'Decision 12: Domain concept "{{name}}" must use the domain word alone, without an "Entity", "Value", "ValueObject", "Exception", or "Error" suffix.',
      missingFilePatternExport:
        'Decision 12: File ends in ".{{suffix}}.ts", so it must export a type, interface, or class ending in "{{expected}}".',
      missingImplementationSuffix:
        'Decision 12: Class "{{name}}" implements "{{iface}}", so its name must end in "{{pattern}}" (or "{{pattern}}Spy" for a spy).',
    },
  },
  createOnce(context) {
    // A named class expression (`const adapter = class SqlCompanyRepository …`) follows the same rule.
    const checkClass = (node: ESTree.Class) => {
      if (!node.id) return;

      const name = node.id.name;

      if (isEntityOrExceptionBase(node.superClass) && FORBIDDEN_DOMAIN_SUFFIX.test(name)) {
        context.report({
          node: node.id,
          messageId: "forbiddenDomainSuffix",
          data: { name },
        });
      }

      for (const heritage of node.implements ?? []) {
        const iface = implementedInterfaceName(heritage);

        if (!iface) continue;

        for (const pattern of IMPLEMENTED_PATTERNS) {
          if (!iface.endsWith(pattern)) continue;

          if (!name.endsWith(pattern) && !name.endsWith(`${pattern}Spy`)) {
            context.report({
              node: node.id,
              messageId: "missingImplementationSuffix",
              data: { name, iface, pattern },
            });
          }
        }
      }
    };

    return {
      Program(node) {
        const suffix = filePatternSuffix(context.filename);

        if (!suffix) return;

        const expected = FILE_PATTERN_TYPE_SUFFIX.get(suffix);

        if (!expected) return;

        const exportedNames = collectExportedTypeNames(node);

        if (!exportedNames.some((name) => name.endsWith(expected))) {
          context.report({
            node,
            messageId: "missingFilePatternExport",
            data: { suffix, expected },
          });
        }
      },
      TSTypeAliasDeclaration(node) {
        if (!isValueObjectAlias(node)) return;

        if (FORBIDDEN_DOMAIN_SUFFIX.test(node.id.name)) {
          context.report({
            node: node.id,
            messageId: "forbiddenDomainSuffix",
            data: { name: node.id.name },
          });
        }
      },
      ClassDeclaration: checkClass,
      ClassExpression: checkClass,
    };
  },
});
