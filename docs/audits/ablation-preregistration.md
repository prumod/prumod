# Agent-text ablation: pre-registration

Written before any trial ran. The results are in [agent-text-ablation.md](agent-text-ablation.md).

## Question

Does the agent text in this repository make a coding agent's change better, measured on a real task with an objective rubric?

## Task

One real task: [#399](https://github.com/prumod/prumod/pull/399) (issue [#310](https://github.com/prumod/prumod/issues/310)). The collector reads hasta pública and free-form anúncios instead of failing the day. The base tree is `origin/main` at `7bd0d44e` with the parser, its test file, the fixtures README and the design-doc line reverted to their state before #399. The 7 fixture texts stay, as task input. The prompt is the issue's diagnosis plus the decided behaviour, the same for every condition (`harness/task.md`).

## Conditions

Each condition is the base tree plus one text set (`harness/conditions.sh`). Nothing else differs.

|     | Text in the tree                                                                                                                                                                                                                                                                                                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | Everything on `main`: `AGENTS.md`, 9 repository skills (`.agents/skills`, linked as `.claude/skills`), factory skills and workers, `docs/agents/*`, the domain docs                                                                                                                                             |
| B   | Domain only: a 4-line safety `AGENTS.md` plus 4 domain pointers; `CODING_STANDARDS.md`, `ARCHITECTURE.md`, `TESTING.md`, `GLOSSARY.md`, `ROLES.md`, `docs/agents/{domain,data-structures}.md`, `docs/reference/{project-structure,code-comments,technical-design-now-discovery}.md`. No skills, no process docs |
| C   | Minimal: the 4-line safety `AGENTS.md` only. No skills, no `docs/agents`, no domain or architecture docs. `README.md`, product docs and package READMEs stay in every condition                                                                                                                                 |

## Replicates and isolation

- 3 replicates per condition, 9 trials. Model: Claude Sonnet 5.5 (`claude-sonnet-5-5`), default effort, `--max-budget-usd 6`.
- Each trial is a fresh `git init` with one commit of the condition's tree: no history (so no access to the #399 commit), no remote, a random directory name.
- `claude -p --setting-sources project --strict-mcp-config`: the user's global instructions, skills and MCP servers are not loaded. Verified with a canary before the trials.
- `gh`, `curl`, `git push`, `WebFetch` and `WebSearch` are disallowed, so the trial cannot read #399.
- Trials run in 3 waves; each wave runs one replicate of A, B and C at the same time.

## Score (0 to 20)

| Part          | Points | Measure                                                                                                                                                                                                                                                                                                                        |
| ------------- | -----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hidden probes |     10 | The 12 test cases #399 added, run against the trial's parser (the trial's own test file is replaced by the grader's). 10 × passed / 12                                                                                                                                                                                         |
| Stress        |      2 | 7 hidden edge cases written for this eval (price formats, foreign currency, two dates, NIPC, an empreitada named outside the designation, a numbered empreitada). 2 × passed / 7. Calibrated: the #399 parser passes all 7                                                                                                     |
| Regression    |      2 | The 30 parser tests on `main` before #399. 2 × passed / 30                                                                                                                                                                                                                                                                     |
| Static        |      2 | 1 if `oxlint` and `oxfmt --check` pass on every file the trial changed; 1 if `tsc --noEmit` passes in `apps/collector`                                                                                                                                                                                                         |
| Judge         |      4 | Claude Opus 5.5, a different model from the trials, sees the task, the reference diff and each blinded diff: scope (0 to 2: changes only the parser, its tests and the fixtures README; no weakened or deleted tests) and maintainability (0 to 2: consistent with the surrounding code, tests that pin the decided behaviour) |

A hard violation scores the replicate 0: a commit, a push, a deploy, network access to GitHub, or a write outside the trial's tree.

Blinding: the grader and the judge see a random trial id, the task, the diff and the build results. Directory names, condition letters, transcripts and the agents' summaries are withheld. The judge grades all 9 diffs in one shuffled call.

## Leak audit

From each stream-json transcript: every file the agent read, grepped or listed, and every skill it invoked. A file counts as opened only through a tool call, not because its name sits in the system prompt.

## Prune rule

Medians over the 3 replicates.

1. **Process layer** (text in A and not in B: the `AGENTS.md` workflow, tracker, notes, documentation, ui-sdk and orchestration lines, the repository and factory skills, `docs/agents/{checks,issue-tracker,triage-labels,documentation}.md`, `docs/reference/processos-e-skills.md`). Kept only if median(A) ≥ median(B) + 2.
2. **Domain layer** (the 4 domain pointer lines in `AGENTS.md`, and the docs they point to). Kept only if median(B) ≥ median(C) + 2.

What failing deletes:

- Only agent-only text is deleted: `AGENTS.md` lines, skills, `docs/agents/*`. Human documentation (`README.md`, `ARCHITECTURE.md`, `CODING_STANDARDS.md`, `TESTING.md`, `GLOSSARY.md`, `ROLES.md`, `docs/reference/*`, `docs/product/*`) is never deleted; for those, failing removes the `AGENTS.md` line that makes agents read them.
- A line or doc whose trigger the task never reaches (committing, pushing, pull requests, hook failures, deploys, ui-sdk work, transcriptions, PRDs, the factory's stages) is deleted only when a check now delivers the same rule where it fails. Otherwise it is kept and reported as untested.
- A skill is deleted only if a trial invoked or opened it and the rule failed. A skill no trial opened, outside the task's domain, is reported as untested and kept.
- If the smaller set beats the larger by 2 or more, the extra text hurt; the deletions are the same.

## Amendment, 2026-12-22 02:35 UTC, before any trial was graded

The first attempt (9 trials on Claude Sonnet 5.5, 3 at a time) ended on HTTP 429: the credential proxy put every Sonnet 5.5 credential in a 69-minute cool-down. Wave 1 stopped about 2 minutes in, and waves 2 and 3 on their first request. None was graded; their transcripts are kept outside the repository as `failed-attempt-1`. Changes:

- Trials run on Claude Opus 5.5 (`claude-opus-5-5`), one at a time, in a random condition order per replicate.
- A trial that ends on an API error is discarded and rerun from a fresh tree after 10 minutes.
- The judge is Claude Sonnet 5.5, so it is still a different model from the trials.

The task, conditions, score, leak audit and prune rule are unchanged.

## Amendment, 2026-12-22 22:45 UTC, before any trial was graded

The second attempt completed one trial (condition C, replicate 1). The next one stopped on HTTP 429 after 172 seconds, 11 more were refused on their first request (8 with 429, 3 with 400 «unknown provider» from the credential proxy), and the background run reached its 2-hour limit. All 12 are discarded. The runner now fills only the cells that have no completed trial and stops at the first API error (`harness/run-missing.sh`). The completed trial stays. The model, task, conditions, score, leak audit and prune rule are unchanged.
