# Code comments

Code has no comments ([ADR 0012](../adr/0012-no-code-comments.md)). Lint enforces it with `comment-ban/no-comments`.

## Where the knowledge goes instead

| What you wanted to write                                                                                                                                       | Where it goes                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| What a function, type or field means                                                                                                                           | Its name and type. Rename, or introduce a named type, until the comment is unnecessary.         |
| Why the code is this way: an external quirk, a security or privacy assumption, a domain rule, a contract two modules must keep in sync, a rejected alternative | An entry in the area's ADR in [`docs/adr/`](../adr/), naming the file and symbol it applies to. |
| A workaround or shortcut you know is wrong                                                                                                                     | A GitHub issue that describes the fix ([issue tracker](../agents/issue-tracker.md)).            |
| The story of a change                                                                                                                                          | The commit message.                                                                             |
| A system boundary or invariant                                                                                                                                 | [Architecture](../../ARCHITECTURE.md).                                                          |

## Allowed comments

Only comments a tool reads, and one exception for the restore scripts:

- `SAFETY:` before a type assertion, which `anti-slop/require-safety-comment-for-type-assertion` requires.
- TypeScript directives (`@ts-expect-error`, `@ts-ignore`, `@ts-nocheck`), `eslint-disable` and `oxlint-disable` directives, `/// <reference>`, `@vitest-environment`, `@__PURE__`.
- Outside TypeScript and JavaScript: `# language: pt` in Gherkin, `# shellcheck` directives, and the version comment after a pinned GitHub Action SHA.
- The instructions and safety notes in `apps/backup/sql/`, because a person runs those files by hand against production.
- The Healthchecks.io line at the top of `apps/backup/workflow/daily-backup.yml`, which `apps/backup/tests/typical/workflows.test.ts` reads.

## The ratchet

`.comment-baseline.json` allows the comments that existed when the ban started. It only shrinks.

- Delete a baselined comment, then run `node scripts/update-comment-baseline.mjs` in the same change. Lint fails until you do.
- Never add an entry to the baseline. A new comment fails lint by design.
- To clean up an area, run `/delete-comment <path>`.
