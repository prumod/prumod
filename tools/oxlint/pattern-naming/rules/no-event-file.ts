import { defineRule } from "@oxlint/plugins";

const EVENT_FILE = /\.event\.[cm]?[jt]sx?$/;

/** Decision 11: The .event file suffix is dropped. */
export const noEventFileRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Decision 11: Disallow *.event.ts files.",
    },
    messages: {
      eventFile:
        'Decision 11: The ".event" file suffix is dropped. Rename this file to an unsuffixed plain file.',
    },
  },
  createOnce(context) {
    return {
      Program(node) {
        if (EVENT_FILE.test(context.filename)) {
          context.report({ node, messageId: "eventFile" });
        }
      },
    };
  },
});
