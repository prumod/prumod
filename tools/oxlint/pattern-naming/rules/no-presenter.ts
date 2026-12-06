import { defineRule } from "@oxlint/plugins";

const PRESENTER_FILE = /\.presenter\.[cm]?[jt]sx?$/;
const PRESENTER_TYPE = /Presenter$/;

/** Decision 2: No *.presenter.ts files and no types ending in Presenter. */
export const noPresenterRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Decision 2: Disallow *.presenter.ts files and types ending in Presenter.",
    },
    messages: {
      presenterFile:
        'Decision 2: Do not use "*.presenter.ts" files. Move UI shapes to "*.viewModel.ts" under pages/<page>/viewModels/ or text transformations to "*.mapper.ts".',
      presenterType:
        'Decision 2: Type "{{name}}" must not end in "Presenter". Use "*ViewModel" for UI shapes or a plain function in "*.mapper.ts" for transformations.',
    },
  },
  createOnce(context) {
    return {
      Program(node) {
        if (PRESENTER_FILE.test(context.filename)) {
          context.report({ node, messageId: "presenterFile" });
        }
      },
      TSTypeAliasDeclaration(node) {
        if (PRESENTER_TYPE.test(node.id.name)) {
          context.report({
            node: node.id,
            messageId: "presenterType",
            data: { name: node.id.name },
          });
        }
      },
      TSInterfaceDeclaration(node) {
        if (PRESENTER_TYPE.test(node.id.name)) {
          context.report({
            node: node.id,
            messageId: "presenterType",
            data: { name: node.id.name },
          });
        }
      },
      ClassDeclaration(node) {
        if (node.id && PRESENTER_TYPE.test(node.id.name)) {
          context.report({
            node: node.id,
            messageId: "presenterType",
            data: { name: node.id.name },
          });
        }
      },
    };
  },
});
