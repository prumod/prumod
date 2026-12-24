import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { defineRule } from "@oxlint/plugins";

const defaultBaselinePath = ".comment-baseline.json";

const toolDirective =
  /^\s*(?:@ts-(?:expect-error|ignore|nocheck|check)|eslint-(?:disable|enable)|oxlint-(?:disable|enable)|@vitest-environment|[@#]__PURE__|@jsx|\/\s*<reference\b)/u;

const safetyJustification = /(?:^|[^\p{L}\p{N}_])SAFETY\s*:\s*\S/u;

type FileBaseline = Readonly<Record<string, number>>;

type Baseline = Readonly<Record<string, FileBaseline>>;

const baselines = new Map<string, Baseline>();

function readBaseline(path: string): Baseline {
  const cached = baselines.get(path);

  if (cached) return cached;
  const text = readFileSync(path, "utf8");
  // SAFETY: the file is written only by scripts/update-comment-baseline.mjs in this shape.
  const parsed = JSON.parse(text) as Baseline;
  baselines.set(path, parsed);

  return parsed;
}

function isToolComment(value: string): boolean {
  return toolDirective.test(value) || safetyJustification.test(value);
}

type SourceComment = {
  readonly type: string;
  readonly value: string;
  readonly start: number;
  readonly end: number;
};

function withoutToolComments<T extends SourceComment>(
  comments: readonly T[],
  text: string,
): readonly T[] {
  const continuesSafety = comments.map(() => false);

  return comments.filter((comment, index) => {
    const previous = comments[index - 1];

    const followsSafety =
      previous !== undefined &&
      comment.type === "Line" &&
      previous.type === "Line" &&
      (continuesSafety[index - 1] === true || safetyJustification.test(previous.value)) &&
      /^\r?\n[ \t]*$/u.test(text.slice(previous.end, comment.start));

    continuesSafety[index] = followsSafety;

    return !followsSafety && !isToolComment(comment.value);
  });
}

export function commentFingerprint(value: string): string {
  const normalized = value.replaceAll(/\s+/gu, " ").trim();

  return createHash("sha256").update(normalized).digest("hex").slice(0, 16);
}

function repositoryPath(filename: string): string {
  const path = isAbsolute(filename) ? relative(process.cwd(), filename) : filename;

  return path.replaceAll("\\", "/");
}

function baselinePath(): string {
  return resolve(process.env.COMMENT_BAN_BASELINE ?? defaultBaselinePath);
}

export const noCommentsRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow comments, except tool directives, SAFETY justifications and the ratchet baseline.",
    },
    messages: {
      comment:
        "Comments are banned (docs/adr/0012-no-code-comments.md). Delete a tautology or stale comment, move a decision into an ADR, and file an issue for the hack an excuse hides. The full process is in .agents/skills/delete-comment/SKILL.md.",
      staleBaseline:
        "{{count}} comment(s) in .comment-baseline.json no longer exist in this file. Run `node scripts/update-comment-baseline.mjs` to shrink the baseline.",
      record: "comment-ban-fingerprint:{{fingerprint}}",
    },
    schema: [],
  },
  createOnce(context) {
    return {
      Program(node) {
        const recording = process.env.COMMENT_BAN_RECORD === "1";

        const baseline = recording
          ? {}
          : (readBaseline(baselinePath())[repositoryPath(context.filename)] ?? {});

        const remaining = new Map(Object.entries(baseline));

        const comments = withoutToolComments(
          context.sourceCode.getAllComments(),
          context.sourceCode.text,
        );

        for (const comment of comments) {
          const fingerprint = commentFingerprint(comment.value);

          if (recording) {
            context.report({ node: comment, messageId: "record", data: { fingerprint } });
            continue;
          }

          const allowance = remaining.get(fingerprint) ?? 0;

          if (allowance > 0) {
            remaining.set(fingerprint, allowance - 1);
            continue;
          }

          context.report({ node: comment, messageId: "comment" });
        }

        const unused = [...remaining.values()].reduce((sum, count) => sum + count, 0);

        if (unused === 0) return;
        context.report({ node, messageId: "staleBaseline", data: { count: String(unused) } });
      },
    };
  },
});
