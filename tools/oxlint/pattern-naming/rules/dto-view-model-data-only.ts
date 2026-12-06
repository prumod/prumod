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

function checkTypeNode(node: ESTree.TSType, report: (node: ESTree.Node, method: string) => void) {
  if (node.type === "TSTypeLiteral") {
    checkTypeMembers(node.members, report);
  } else if (node.type === "TSIntersectionType" || node.type === "TSUnionType") {
    for (const part of node.types) checkTypeNode(part, report);
  } else if (node.type === "TSParenthesizedType") {
    checkTypeNode(node.typeAnnotation, report);
  }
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
    return {
      TSTypeAliasDeclaration(node) {
        if (!isDataOnlyName(node.id.name)) return;

        checkTypeNode(node.typeAnnotation, (member, method) => {
          context.report({
            node: member,
            messageId: "forbiddenMethod",
            data: { name: node.id.name, method },
          });
        });
      },
      TSInterfaceDeclaration(node) {
        if (!isDataOnlyName(node.id.name)) return;

        checkTypeMembers(node.body.body, (member, method) => {
          context.report({
            node: member,
            messageId: "forbiddenMethod",
            data: { name: node.id.name, method },
          });
        });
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
