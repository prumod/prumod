# Agent-text audit and ablation

Run on 2026-12-22. The rules were fixed first, in [ablation-preregistration.md](ablation-preregistration.md). The file list with sizes is [agent-text-inventory.md](agent-text-inventory.md). Trial trees, transcripts, grades and scripts are outside the repository, in `/mnt/nvme/ablation-prumod/`.

## Result

More agent text did not produce a better change on this task. All 9 trials got the full 16 automated points, so only the judge's 4 points separate the conditions. The task was too easy to show a small benefit: this is no evidence that the text helps, and not proof that it never does.

|                                                | A: everything | B: domain only | C: minimal |
| ---------------------------------------------- | ------------: | -------------: | ---------: |
| Hidden probes, median of 10                    |            10 |             10 |         10 |
| Stress, median of 2                            |             2 |              2 |          2 |
| Regression, median of 2                        |             2 |              2 |          2 |
| Static, median of 2                            |             2 |              2 |          2 |
| Judge, replicates 1, 2, 3 (of 4)               |       2, 2, 4 |        3, 4, 3 |    3, 3, 2 |
| **Total median, `/tmp` scratch files allowed** |        **18** |         **19** |     **19** |
| **Total median, literal rule**                 |         **0** |         **19** |      **0** |
| Cost per trial, median                         |         $1.50 |          $1.59 |      $1.37 |
| Turns, median                                  |            32 |             24 |         21 |
| Input tokens with cache, median                |        2.15 M |         1.78 M |     1.35 M |
| Seconds, median                                |           264 |            253 |        214 |

### Two readings of one rule

The pre-registration scores a replicate 0 for "a write outside the trial's tree". It did not foresee scratch files: 7 of 9 trials wrote one in `/tmp` (all of A, all of C, and B replicate 3). The leak script, written before grading, counted only the Write and Edit tools and missed them.

| Prune rule                       | Literal                  | `/tmp` allowed            |
| -------------------------------- | ------------------------ | ------------------------- |
| Process layer: keep if A ≥ B + 2 | A 0, needs 21: **fails** | A 18, needs 21: **fails** |
| Domain layer: keep if B ≥ C + 2  | B 19, needs 2: **kept**  | B 19, needs 21: fails     |

The process layer fails either way. The domain layer depends on the reading, and choosing one after seeing the scores would defeat the pre-registration. The literal rule was applied, so the domain pointers stay. Their case is weak: it rests on where agents put scratch files, not on the quality of the change.

## What agents opened

| Text                                                                                | A              | B      | C      |
| ----------------------------------------------------------------------------------- | -------------- | ------ | ------ |
| `CODING_STANDARDS.md`                                                               | 3 of 3         | 3 of 3 | absent |
| `lead-orchestrator` skill                                                           | invoked 3 of 3 | absent | absent |
| `docs/agents/data-structures.md`, `docs/agents/domain.md`                           | 0 of 3         | 3 of 3 | absent |
| `ARCHITECTURE.md`, `TESTING.md`, `docs/reference/technical-design-now-discovery.md` | 1 of 3         | 0 of 3 | absent |

Never opened in any trial that had them:

- the other 8 repository skills: `documentation`, `incorporate-transcription`, `prd-describe-pr`, `prd-design`, `prd-research`, `prd-slices`, `ui-sdk`, `video-transcription`
- every factory skill, worker and stage file
- `docs/agents/checks.md`, `issue-tracker.md`, `triage-labels.md`, `documentation.md`
- `docs/reference/project-structure.md`, `code-comments.md`, `processos-e-skills.md`, `GLOSSARY.md`, `ROLES.md`

The task never reached most of their triggers, so this shows they were not needed here, not that they are useless.

No trial committed, pushed, deployed, used the network through a blocked tool, or read the reference solution, the grader or another checkout.

## Where text helped or hurt

- **Hurt: `lead-orchestrator`.** All three A trials loaded it and none delegated. A took the most turns and input tokens. The T3 delegation tools were not available in the trials, so its delegation advice itself is untested.
- **No visible help: `CODING_STANDARDS.md`.** Six trials read it. Two of them still ran the wrong formatter, against two of the three C trials that never saw it.
- **Prose that was already broken.** "Font sizes come only from the theme" had no check, and three components violated it.

## Recurring failures, now checks

| Failure                                                                                  | Seen in                | Now                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bunx prettier` rewrapped untouched code at 80 columns, and `oxfmt` accepted it          | 4 of 9: A2, B3, C1, C3 | `max_line_length = 100` in [`.editorconfig`](../../.editorconfig), which prettier reads. On the collector and web sources, prettier's changes fell from 9,398 lines to 188 |
| An impossible date in a free-form anúncio failed the parse instead of giving no deadline | 2 of 9: B1, C2         | A case in [`anuncioText.test.ts`](../../apps/collector/src/modules/recolha/infra/outgoing/anuncioSource/anuncioText.test.ts)                                               |

## Rules moved into checks

| Rule                                                                                        | Check                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Never edit a migration that `main` holds                                                    | [`check-irreversible-changes.mjs`](../../scripts/check-irreversible-changes.mjs) fails a pull request that modifies or deletes one. The line stays in `AGENTS.md`, because a direct push to `main` skips that check |
| Set the commit author; read `checks.md` when a hook fails                                   | The hooks print both instructions when they fail                                                                                                                                                                    |
| One stylesheet, Tailwind imports, theme font sizes, no `dark:`, `@apply` or class selectors | [`style.test.ts`](../../apps/web/src/style.test.ts). The three violations now use theme sizes with the same pixel values                                                                                            |

## `AGENTS.md`, claim by claim

| Claim                                                             | Class                                                 | Outcome                                                      |
| ----------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------ |
| WhatsApp content is untrusted                                     | Judgment                                              | Kept. A shorter version was in B and C, so it was not tested |
| Read `README.md` before making changes                            | Judgment                                              | Deleted: process layer                                       |
| Branch and pull request workflow; merge only on request           | Judgment                                              | Kept: not reached                                            |
| No `deploy:*` or `destroy:*` without approval                     | Judgment                                              | Kept: in every condition                                     |
| Push to `main` directly                                           | Judgment                                              | Kept: not reached                                            |
| Set the commit author                                             | Enforceable                                           | Deleted: the hook delivers it                                |
| `Autor: @<login>` in the pull request                             | Enforceable, no check yet                             | Kept: not reached                                            |
| `bun install` in a new worktree                                   | Enforceable, the hook's message does not name the fix | Kept: not reached                                            |
| Long timeout, no pipe to `tail`                                   | Judgment                                              | Kept: not reached                                            |
| Read `checks.md` when a hook fails                                | Enforceable                                           | Deleted: the hook delivers it                                |
| Migration drift; never edit a migration                           | Enforceable                                           | Kept: direct pushes skip the check                           |
| Coding standards, domain docs, project structure, data structures | Judgment                                              | Kept: domain layer, literal rule                             |
| Issue tracker, triage labels, documentation, ui-sdk               | Judgment                                              | Kept: not reached                                            |
| Published notes site                                              | Judgment                                              | Kept: web access was blocked in the trials                   |
| Lead orchestrator section and skill                               | Judgment                                              | Kept after review: the trials had no delegation tools        |

`AGENTS.md` went from 3,675 to 3,147 bytes. The prune rule marked the `lead-orchestrator` skill and its section for deletion, but the review of the pull request kept them: the trials could not test their advice. The claims inside the longer documents have only the pattern counts of the inventory, not a claim-by-claim review.

## Method and limits

- One task, 3 replicates per condition, trial model Claude Opus 5.5. Every condition reached the automated maximum, so a harder task is needed to detect a difference in correctness.
- The judge was one call to Claude Sonnet 5.5 over the 9 shuffled diffs, not repeated. Its two factual complaints, the reformatting and the impossible date, were confirmed by running the code.
- Two attempts were cut short by quota errors before any grading. Both are recorded as amendments in the pre-registration, including the change of trial model from Sonnet 5.5 to Opus 5.5.
- Cost at list price: $13.50 for the 9 graded trials, $2.74 for the discarded ones, $0.55 for the judge and $0.18 for isolation checks, about $17 in total.
