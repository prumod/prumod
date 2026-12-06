import { defineRule } from "@oxlint/plugins";

const KNOWN_SUFFIXES = new Set([
  "entity",
  "value",
  "exception",
  "repository",
  "useCase",
  "controller",
  "mapper",
  "viewModel",
  "readModel",
  "unitOfWork",
  "filter",
  "source",
  "client",
  "runtime",
  "schema",
  "page",
  "contract",
  "test",
  "spec",
  "server",
  "feature",
  "steps",
  "learning",
  "config",
  "d",
  "gen",
  "run",
]);

function secondToLastSegment(filename: string): string | null {
  const normalized = filename.replaceAll("\\", "/");
  const lastSlash = normalized.lastIndexOf("/");
  const base = lastSlash === -1 ? normalized : normalized.slice(lastSlash + 1);
  const trimmed = base.startsWith(".") ? base.slice(1) : base;
  const parts = trimmed.split(".");

  if (parts.length <= 2) return null;

  return parts[parts.length - 2] ?? null;
}

/** Decision 10: A file's second-to-last dot segment is either a known pattern suffix or absent. */
export const knownFileSuffixRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Decision 10: Disallow unknown second-to-last dot segments in filenames; plain files stay unsuffixed.",
    },
    messages: {
      unknownSuffix:
        'Decision 10: File suffix ".{{suffix}}" is not a known pattern suffix. Remove the suffix for plain functions/types or use a documented pattern suffix (entity, value, exception, repository, useCase, controller, mapper, viewModel, readModel, unitOfWork, filter, source, client, runtime, schema, page, server, test).',
    },
  },
  createOnce(context) {
    return {
      Program(node) {
        const segment = secondToLastSegment(context.filename);

        if (segment === null || KNOWN_SUFFIXES.has(segment)) return;

        context.report({
          node,
          messageId: "unknownSuffix",
          data: { suffix: segment },
        });
      },
    };
  },
});
