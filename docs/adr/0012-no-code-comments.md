# No comments in code

## Status

Accepted. Supersedes the comment strategy that [Code comments](../reference/code-comments.md) described until December 2026.

## Context

The code carried about 4,900 comments (about 6,800 lines) in TypeScript and JavaScript, plus about 300 in shell, YAML and SQL. An audit sorted them into four kinds:

- **Tautology**: repeats what the names, types and code already say. Test-section markers such as `// result verification` alone accounted for about 900.
- **Stale**: describes code, files or behaviour that no longer exist.
- **Excuse**: justifies a hacky implementation, so the next author copies the hack instead of fixing it.
- **Decision record**: states a non-obvious decision and its reason.

Only decision records carried knowledge the code could not hold, and they were scattered across files where no one reviewing a design would find them. Comments also drift silently: nothing fails when a comment stops being true.

## Decision

Code has no comments.

- A tautology or stale comment is deleted.
- An excuse is deleted, and the hack it hid gets a GitHub issue.
- A decision record moves into an ADR. The cleanup put them in one ADR per area: [0004](0004-assistant-module-decisions.md), [0005](0005-web-shared-modules-decisions.md), [0006](0006-web-pages-decisions.md), [0007](0007-collector-decisions.md), [0008](0008-web-acceptance-tests-decisions.md), [0009](0009-test-support-decisions.md), [0010](0010-packages-assistant-origin-backup-decisions.md) and [0011](0011-tooling-and-ci-decisions.md). Each entry names the file and symbol it applies to.

Only comments a tool reads remain allowed: `SAFETY:` justifications (required by `anti-slop/require-safety-comment-for-type-assertion`), `@ts-expect-error` and similar TypeScript directives, `eslint-disable` and `oxlint-disable` directives, `/// <reference>`, `@vitest-environment` and `@__PURE__`. Outside TypeScript and JavaScript, the same applies to `# language: pt` in Gherkin, `# shellcheck` directives and the version comment after a pinned GitHub Action.

The two SQL files in `apps/backup/sql/` keep their comments. A person runs them by hand against production during a restore, possibly from a copy outside the repository, so the instructions and the reason the script cannot delete anything must be in the file.

The oxlint rule `comment-ban/no-comments` (`tools/oxlint/comment-ban/`) enforces the ban as a ratchet:

- `.comment-baseline.json` lists, per file, a fingerprint of each comment that was still there when the ban started. A listed comment passes; any other comment fails lint. Editing a listed comment's text also fails, because its fingerprint changes.
- A baseline entry whose comment is gone also fails lint, so each deletion must shrink the baseline in the same change: run `node scripts/update-comment-baseline.mjs`. That script only removes entries; it never adds one. Adding an entry means editing the JSON by hand, which a reviewer sees.
- `/delete-comment` (`.agents/skills/delete-comment/`) repeats the audit for a file or folder.

The rule covers TypeScript and JavaScript only. Shell, YAML and SQL comments follow the same policy by review.

## Considered options

- **Keep the earlier strategy**, which asked for interface comments on exports and for comments that explain why. It produced the tautologies and excuses above, and no check could tell a useful comment from a drifted one.
- **Ban comments with no baseline.** That would need every remaining comment handled in one change. The ratchet lets the cleanup finish over several changes while blocking new comments now.
- **Keep decision records in code.** They stay next to the code, but they also stay invisible to design review and drift unnoticed. An ADR is reviewed as a decision and is linked from the code's history.

## Consequences

- Editors no longer show TSDoc on hover. Names and types carry the contract; where they cannot, the code needs a clearer shape, not a comment.
- Migrations already on `main` keep their SQL comments, because they are immutable. Generated and vendored files keep theirs, and lint ignores them.
- A reader who wonders why code is a certain way checks the area's ADR and `git log`.
