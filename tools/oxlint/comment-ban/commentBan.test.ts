import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { commentFingerprint } from "./rule.ts";

const pluginDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(pluginDir, "../../..");
const oxlintBin = join(repoRoot, "node_modules/oxlint/bin/oxlint");
const configPath = join(pluginDir, "test-oxlint.config.ts");
const fixture = (name: string) => `tools/oxlint/comment-ban/fixtures/${name}`;
const keptComment = "* Kept by the baseline. ";

function lint(file: string, baseline: Record<string, Record<string, number>>) {
  const baselinePath = join(mkdtempSync(join(tmpdir(), "comment-ban-")), "baseline.json");
  writeFileSync(baselinePath, JSON.stringify(baseline));

  const result = spawnSync(
    process.execPath,
    [oxlintBin, "--config", configPath, "--no-ignore", file],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: { ...process.env, COMMENT_BAN_BASELINE: baselinePath },
    },
  );

  if (result.error) throw result.error;

  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

describe("comment-ban/no-comments", () => {
  it("accepts a file without comments", () => {
    expect(lint(fixture("no-comment.ts"), {}).status).toBe(0);
  });

  it("rejects a comment the baseline does not list", () => {
    const result = lint(fixture("new-comment.ts"), {});

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("Comments are banned");
  });

  it("accepts a comment the baseline lists for its file", () => {
    const baseline = { [fixture("baselined.ts")]: { [commentFingerprint(keptComment)]: 1 } };

    expect(lint(fixture("baselined.ts"), baseline).status).toBe(0);
  });

  it("rejects a baselined comment whose text changed", () => {
    const baseline = { [fixture("edited-comment.ts")]: { [commentFingerprint(keptComment)]: 1 } };
    const result = lint(fixture("edited-comment.ts"), baseline);

    expect(result.output).toContain("Comments are banned");
    expect(result.output).toContain("no longer exist in this file");
  });

  it("rejects a baseline entry whose comment was deleted, so the baseline only shrinks", () => {
    const baseline = { [fixture("deleted-comment.ts")]: { [commentFingerprint(keptComment)]: 1 } };
    const result = lint(fixture("deleted-comment.ts"), baseline);

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("1 comment(s) in .comment-baseline.json no longer exist");
  });

  it("rejects a comment that a blank line or code separates from a SAFETY justification", () => {
    const result = lint(fixture("after-safety.ts"), {});

    expect(result.output.match(/Comments are banned/gu)).toHaveLength(2);
  });

  it("accepts tool directives and SAFETY justifications without a baseline entry", () => {
    expect(lint(fixture("tool-comments.ts"), {}).status).toBe(0);
  });
});
