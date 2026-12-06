import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

const DATA_ONLY_SUFFIX = /(?:Dto|ViewModel)$/;
const ALLOWED_METHODS = new Set(["fromDomain", "fromDto"]);

function isDataOnlyName(name: string): boolean {
  return DATA_ONLY_SUFFIX.test(name);
}

function propertyKeyName(key: ESTree.Node): string | null {
  if (key.type === "Identifier") return key.name;

  if (key.type === "Literal" && key.value !== null) return String(key.value);

  return null;
}

function isFunctionType(node: ESTree.TSType | undefined): boolean {
  if (!node) return false;

  if (node.type === "TSFunctionType" || node.type === "TSConstructorType") return true;

  if (node.type === "TSParenthesizedType") return isFunctionType(node.typeAnnotation);

  if (node.type === "TSUnionType" || node.type === "TSIntersectionType") {
    return node.types.some(isFunctionType);
  }

  return false;
}

function checkTypeMembers(
  members: readonly ESTree.Node[],
  report: (node: ESTree.Node, method: string) => void,
) {
  for (const member of members) {
    if (member.type === "TSMethodSignature") {
      const name = propertyKeyName(member.key) ?? "<computed>";

      if (!ALLOWED_METHODS.has(name)) report(member, name);
    } else if (
      member.type === "TSPropertySignature" &&
      isFunctionType(member.typeAnnotation?.typeAnnotation)
    ) {
      const name = propertyKeyName(member.key) ?? "<computed>";

      if (!ALLOWED_METHODS.has(name)) report(member, name);
    }
  }
}

type Report = (node: ESTree.Node, method: string) => void;

type LocalType = ESTree.TSTypeAliasDeclaration | ESTree.TSInterfaceDeclaration;

/** Same-file type aliases and interfaces by name, so a Dto or ViewModel cannot hide methods behind one. */
function localTypes(program: ESTree.Program): Map<string, LocalType> {
  return new Map(
    program.body
      .map((stmt) => (stmt.type === "ExportNamedDeclaration" ? stmt.declaration : stmt))
      .filter(
        (decl): decl is LocalType =>
          decl?.type === "TSTypeAliasDeclaration" || decl?.type === "TSInterfaceDeclaration",
      )
      .map((decl) => [decl.id.name, decl]),
  );
}

/**
 * Checks a named Dto or ViewModel and every same-file type it is built from: aliases, interface
 * `extends`, intersections, unions, and generic arguments.
 */
function checkLocalType(name: string, types: ReadonlyMap<string, LocalType>, report: Report) {
  const visited = new Set<string>();

  const checkType = (node: ESTree.TSType): void => {
    if (node.type === "TSTypeLiteral") {
      checkTypeMembers(node.members, report);
    } else if (node.type === "TSIntersectionType" || node.type === "TSUnionType") {
      node.types.forEach(checkType);
    } else if (node.type === "TSParenthesizedType") {
      checkType(node.typeAnnotation);
    } else if (node.type === "TSTypeReference") {
      if (node.typeName.type === "Identifier") checkLocal(node.typeName.name);

      // A generic such as Readonly<{ refresh(): void }> keeps its argument's members.
      node.typeArguments?.params.forEach(checkType);
    }
  };

  const checkLocal = (localName: string): void => {
    const declaration = types.get(localName);

    if (!declaration || visited.has(localName)) return;

    visited.add(localName);

    if (declaration.type === "TSTypeAliasDeclaration") {
      checkType(declaration.typeAnnotation);

      return;
    }

    checkTypeMembers(declaration.body.body, report);

    for (const heritage of declaration.extends) {
      if (heritage.expression.type === "Identifier") checkLocal(heritage.expression.name);

      heritage.typeArguments?.params.forEach(checkType);
    }
  };

  checkLocal(name);
}

/** Decision 1: Dto and ViewModel types hold data only (no methods other than fromDomain/fromDto). */
export const dtoViewModelDataOnlyRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Decision 1: A type ending in Dto or ViewModel has no methods other than fromDomain/fromDto.",
    },
    messages: {
      forbiddenMethod:
        'Decision 1: "{{name}}" ends in Dto or ViewModel, so it must hold data only (no methods other than fromDomain or fromDto). Move "{{method}}" to a plain function or use case.',
    },
  },
  createOnce(context) {
    let types: ReadonlyMap<string, LocalType> = new Map();

    const check = (name: string) =>
      checkLocalType(name, types, (member, method) => {
        context.report({ node: member, messageId: "forbiddenMethod", data: { name, method } });
      });

    return {
      Program(node) {
        types = localTypes(node);
      },
      TSTypeAliasDeclaration(node) {
        if (!isDataOnlyName(node.id.name)) return;

        check(node.id.name);
      },
      TSInterfaceDeclaration(node) {
        if (!isDataOnlyName(node.id.name)) return;

        check(node.id.name);
      },
      ClassDeclaration(node) {
        if (!node.id || !isDataOnlyName(node.id.name)) return;

        const typeName = node.id.name;

        for (const member of node.body.body) {
          if (member.type === "MethodDefinition" && member.kind !== "constructor") {
            const name = propertyKeyName(member.key) ?? "<computed>";

            if (!ALLOWED_METHODS.has(name)) {
              context.report({
                node: member,
                messageId: "forbiddenMethod",
                data: { name: typeName, method: name },
              });
            }
          } else if (
            member.type === "PropertyDefinition" &&
            (member.value?.type === "ArrowFunctionExpression" ||
              member.value?.type === "FunctionExpression")
          ) {
            const name = propertyKeyName(member.key) ?? "<computed>";

            if (!ALLOWED_METHODS.has(name)) {
              context.report({
                node: member,
                messageId: "forbiddenMethod",
                data: { name: typeName, method: name },
              });
            }
          }
        }
      },
      VariableDeclarator(node) {
        if (node.id.type !== "Identifier" || !isDataOnlyName(node.id.name)) return;

        if (node.init?.type !== "ObjectExpression") return;

        const typeName = node.id.name;

        for (const prop of node.init.properties) {
          if (prop.type !== "Property") continue;

          const isMethod =
            prop.method ||
            prop.value.type === "ArrowFunctionExpression" ||
            prop.value.type === "FunctionExpression";

          if (!isMethod) continue;

          const name = propertyKeyName(prop.key) ?? "<computed>";

          if (!ALLOWED_METHODS.has(name)) {
            context.report({
              node: prop,
              messageId: "forbiddenMethod",
              data: { name: typeName, method: name },
            });
          }
        }
      },
    };
  },
});
