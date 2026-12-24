# Agent Git gates

[Lefthook](https://lefthook.dev/) runs the Git hooks that `lefthook.yml` declares: `scripts/pre-commit.sh` and `scripts/pre-push.sh`. Run `bun run hooks:install` once per clone (setup and update run it after `bun install`). Git shares the installed hooks with linked worktrees, and each worktree runs its own `lefthook.yml` and scripts. Lefthook refuses to install while `core.hooksPath` is set; a clone that used the earlier `.githooks` directory must first run `git config --unset-all --local core.hooksPath`. Lefthook renames existing native hooks to `<hook>.old`.

The installed hooks run the worktree's pinned `node_modules/.bin/lefthook`, never a global copy, and `min_version` rejects an older one. In a worktree without `bun install`, they fail with `node_modules/.bin/lefthook: not found`; run `bun install` and retry.

The pre-commit hook scans the actual staged diff for secrets and, for agent sessions that need code checks, validates a disposable snapshot. This supports Git's normal content selection, including `commit -a` and path arguments. Linked worktrees still require a commit author; without one the hook stops and names the command that sets it. A failed hook points to this document.

Both hooks scan for secrets and check that relative Markdown links in the commit or pushed tree point to tracked files (`scripts/check-doc-links.mjs`; anchors are not checked). When `AGENT_SESSION` is unset or has a value other than `1`, these are the only content checks: the hooks skip diff classification, snapshot creation, dependency installation, formatting, lint, boundaries, transcriptions, typecheck, and build. Linked-worktree author configuration is still required for commits. Human commits and pushes target five seconds, but large outgoing histories or first-time scanner installation can take longer.

Set `AGENT_SESSION=1` in the agent launcher environment to enable the existing additional checks. Child processes inherit the variable, including Git and its hooks. Setting it in a global shell or the T3 Code service environment also marks manual terminals launched from that environment. This marker selects checks; it does not prove who triggered the Git operation.

For agent sessions, the hooks then classify the diff. If every changed path is Markdown and no non-Markdown tracked file consumes a changed document, nothing else runs. A file consumes a document when it names the document's path, or its filename when no other tracked file shares it. A file that reads Markdown (a loader) also consumes the documents in a directory it names, and every document when it uses a wildcard or recursion. Consumers are checked in both snapshots; a loader that builds paths from segments is not matched, so CI remains the backstop. Any other change runs the existing checks: formatting, lint, boundaries and transcriptions at commit; typecheck and build additionally at push. The Git author does not select the policy. Tests and dependency audits remain in CI and `bun run check`.

Pre-push reads Git's outgoing refs directly, scans outgoing history for secrets, and, for agent sessions, checks every outgoing commit's diff before deciding whether the final snapshot needs code checks. This catches code changed and later reverted. New branches or unavailable remote bases conservatively scan all reachable history. Ref deletions have no new content to validate. Dirty working files do not affect the snapshots.

Native Git bypasses such as `--no-verify` and `LEFTHOOK=0` remain available, so CI remains the shared enforcement boundary.

Each hook records per-phase durations in `<git-common-dir>/check-timings/` (newest 50 runs); `bun run checks:timings [count]` shows them. Validation leaves working files unchanged. Index comparisons detect staging changes during validation but do not atomically lock the final operation.

## Setup and recovery

With host prerequisites installed, execute `scripts/setup.sh` to prepare the locked dependencies, scanner, and browser. The human `setup-project` wizards also provision missing host tools, including Docker, start the development database from `compose.dev.yaml`, apply its migrations, and write the ignored `packages/infra/.env.local`.

The gates need Bash, Git, Bun 1.3.14, Node.js 24.11+, and Gitleaks 8.30.0. On Linux x64/arm64 the hooks run `scripts/install-gitleaks.sh` when `.tools/gitleaks` is missing, which installs the checksum-verified scanner into ignored `.tools/`; each linked worktree installs it once. On other hosts, set `GITLEAKS_BIN` to an absolute path to that version.

Install Chromium with `PLAYWRIGHT_SKIP_BROWSER_GC=1 bunx --no-install playwright install chromium` before running browser scenarios. This preserves browsers used by other local tools. CI installs its system dependencies too.

Each agent commit or push that needs code checks validates a clean snapshot. When the lockfile and workspace manifests match the current worktree, it hard-links the existing worktree installs into that snapshot. A changed manifest or missing install falls back to `bun install --frozen-lockfile`. Recorded runs range from 1 s, with warm caches, to 12 minutes after the Bun cache was purged or the lockfile changed. The hook prints which path it took. Run `bun run checks:timings` to see where a run spent its time, and do not pipe the Git command through `tail`, which hides its exit status.

The full check also runs `bun run check:test-guards` (`scripts/check-test-guards.mjs`), which reads the working tree, not a snapshot. It fails when a repository port that has an `InMemory*` and a `Drizzle*` adapter class under `repos/<name>/` has no `*.repository.contract.test.ts` whose runtime imports reach every adapter, when a class with an `implements` clause under `repos/` is not a named exported class that implements a port by its own interface name (the message names the file and the convention), and when a `*.test.ts(x)` or `*.spec.ts(x)` file is outside every Vitest config (`vitest.config.ts` and the learning config). To fix an orphan, add its path or glob to the `include` of `vitest.config.ts` (or the learning config); to fix a pair, write the contract test. The script allow-lists only the two discovery ports that predate it (`LoteRepository`, `RecolhaRepository`); see [Testing](../../TESTING.md).

The full check (CI and `bun run check`) audits all locked dependencies, including development tools, with `bun audit`. Any reported vulnerability or unavailable advisory service blocks it. The commit and push gates omit this network-dependent step. Auditing reports findings without changing dependencies or the lockfile.

The last line `scripts/check.sh` itself prints, on every exit path, is its verdict; its exit status is unchanged: `CHECK RESULT: pass (<scope>, <duration>)`, `CHECK RESULT: fail at <step> (<scope>, exit <code>, <duration>)`, or `CHECK RESULT: interrupted at <step> (<scope>, <signal>, exit <code>, <duration>)` after SIGINT or SIGTERM. Steps run in the foreground, so the line prints after the step returns and its own cleanup (such as the test wrapper's Compose teardown) completes. To stop a run, signal its whole process group (Ctrl-C, `timeout`, `kill -TERM -<pgid>`): a signal to the `bash` process alone waits for the running step to finish. Output from a process a step left running in the background can still follow the line. SIGKILL prints nothing. Read that line, never the absence of errors: a log without it ended without a verdict (SIGKILL, a crash, or a run still going) and is not a pass.

Checks report their failing invocation. Fix the relevant content, restage it for a commit, and execute the gate again. Formatting is validation-only. When a staged snapshot fails but the working tree passes, check for unstaged fixes; the gate validates the commit, not those fixes.

For test boundaries and coverage limits, see [Testing](../../TESTING.md). Package scripts and native test configuration define runnable commands and discovered files.

## Local application and test process cautions

`bun run dev` starts `packages/infra`'s Alchemy development stage, which serves TanStack Start in the local Cloudflare Workers runtime. Alchemy uses local state for this workflow; `.alchemy` is generated local state/cache, not remote provider state or proof of deployment. Standalone Vite dev/preview commands are not supported because the app requires the Workers runtime. `bun run dev:db` starts the persistent development database (PostgreSQL and the local Neon HTTP proxy) from `compose.dev.yaml`, applies pending migrations, seeds a fixture company when the database has none and seeds fictional discovery data (`bun run seed:dev`, local database only, idempotent); it is separate from the disposable `compose.test.yaml` project that the test wrapper owns. Root `bun run typecheck` runs `env:generate` before workspace type checks. Keep generated `apps/web/src/env.ts` and `packages/db/src/env.ts` out of version control; retain the safe `.env.schema` inputs and keep actual credentials in ignored local environment files.

`bun run test:fast` and `bun run test:browser` build the application and use `scripts/with-test-postgres.mjs`. It starts a uniquely named Docker Compose project from `compose.test.yaml`, with digest-pinned PostgreSQL 18.6 and a pinned local Neon HTTP proxy that shares its network namespace on Docker's default bridge, loopback-only dynamic ports, and temporary database storage. The wrapper supplies `TEST_DATABASE_URL` and `TEST_NEON_PORT`, then runs `docker compose down --volumes --remove-orphans`. The test PostgreSQL allows 100 connections and each database-backed test file holds several, so `vitest.config.ts` caps Vitest at 8 workers (one per core but one would be 35 on a 36-core machine and exceeds the limit: "too many clients already", `53300`, "Control plane request failed"). On fewer than 9 cores it keeps Vitest's default of one per core but one, because more workers than cores slow database-backed tests past their timeout, as on the 4-core CI runner. `VITEST_MAX_WORKERS` overrides the cap; raise it only together with `max_connections` in `compose.test.yaml`. Each app fixture creates a separate database, applies migrations through the Neon HTTP driver, and starts the compiled Worker with the test-only Alchemy stack in `packages/infra/test/alchemy.run.ts` using local `workerd` and Alchemy state. Bun's transpiler cache for that Worker lives in `node_modules/.cache/bun-transpiler`, not in the home folder, so a busy home disk does not delay its start. Each Worker's port comes from `reserveTestPort` (`apps/web/tests/support/testPort.ts`): a port that the system merely reports as free can go to another process in the seconds before the Worker binds it. Those Workers serve `apps/web/dist` in place: do not run `build` or `typecheck` (which builds) in a worktree while its tests run, or every Worker answers HTTP 502.

Do not start or stop a separate `pg_ctl` database for these suites. The test wrapper owns the Compose services and waits for the test process and asynchronous teardown; the browser server keeps idempotent signal handlers while cleanup finishes. CI invokes the same `scripts/check.sh full` entrypoint and relies on the wrapper's Compose pair rather than a separate PostgreSQL service. The local and CI flows do not provision Cloudflare, create remote Alchemy state, or validate Google OAuth/deployment.

For the current test and audit status, see [Testing](../../TESTING.md).

## Shared enforcement

PR CI invokes the same full check implementations without committing or pushing, regardless of `AGENT_SESSION`. Its secret scan covers the introduced commits, including secrets deleted by a later commit. The stable `Agent checks` status must be required on `main` after the workflow has run successfully. Local hooks provide early feedback; branch protection is the shared enforcement boundary.

## Migration drift

CI also runs `bun run db:generate` and fails when it writes or changes anything in `packages/db/migrations`. It catches a table change without its migration, and two pull requests that generated migrations from the same snapshot. A change that `drizzle-kit` cannot resolve alone, such as a new table that could be a rename, also fails the step (exit code 2). Generation reads no database; the step sets a placeholder `DATABASE_URL` only because the configuration requires one. To run the same check locally, run `DATABASE_URL=postgres://generate-only@127.0.0.1:5432/unused bun run db:generate` on a clean tree and expect `No schema changes, nothing to migrate`.

A pull request with a migration regenerates it after each rebase onto `main`: delete the branch's migration folder, run `bun run db:generate` (add `--hints` when it asks about renames), and commit the result. Never edit a migration that `main` already holds.

## Irreversible changes

The check `irreversible-changes` ([`.github/workflows/irreversible-changes.yml`](../../.github/workflows/irreversible-changes.yml), running [`scripts/check-irreversible-changes.mjs`](../../scripts/check-irreversible-changes.mjs)) fails a pull request until the label `irreversible-reviewed` is applied to its current head, when the pull request:

- adds a migration under `packages/db/migrations` that holds destructive SQL: `DROP`, `RENAME`, `ALTER … TYPE` (a column's type, or any `ALTER TYPE` except `ADD VALUE`), `SET NOT NULL`, `DELETE FROM` or `TRUNCATE`. Matching ignores case, comments, string literals (including `E'…'` with backslash escapes and `U&'…'`) and quoted names; `ON DELETE` in a foreign key and `GRANT … DELETE` do not match. The bodies of `DO` blocks and of `CREATE [OR REPLACE] FUNCTION` and `PROCEDURE` are read as SQL, and an `EXECUTE` inside one is reported as an «uninspectable executable body» whatever it runs. A dollar-quoted body in any other statement, except a value stored by `COMMENT ON`, `INSERT`, `CREATE TABLE` or `ALTER TABLE`, is reported as an «uninspectable executable body» and fails the same way;
- changes in any way a migration `.sql` file that the base already holds (an edit, a deletion, a move or a symlink in its place): databases that applied it never run the edit;
- changes `packages/infra/alchemy.run.ts`;
- changes the backup's count guard: `apps/backup/src/manifest.ts` (`countsDropped`), `restoreCheck.ts` and `rowCounts.ts`, or its pruning: `apps/backup/store.sh` and `.github/workflows/daily-backup.yml`. A change that moves the guard elsewhere must add that file to `guardedPaths` in the script, and its test fails when a guarded path no longer exists;
- changes the check itself (the script or the workflow).

The output names each file and the matched statement or reason. To run it locally, run `node scripts/check-irreversible-changes.mjs origin/main`; it exits 1 on a finding, 2 when it cannot diff.

Approval is bound to the reviewed head. Only the `labeled` event of `irreversible-reviewed` passes `--label-present` to the script, and that run is for the head at that moment. A later push, a reopen, an unlabel, or another label's event runs without it and fails again, even when the label is still on the pull request. After reviewing the new head, re-apply the label (remove it and add it again). The script reports only that the label is present; it cannot see whether the review happened.

What the check does not do:

- A pull request can rewrite the workflow, because a `pull_request` workflow runs from the pull request's own merge commit. It could run a no-op under the name `irreversible-changes`. The workflow runs the base's copy of the script, which protects against an accidental edit of the script, not against that. The gap closes only when the check is a required workflow sourced from `main` (see below).
- An edited existing migration is not scanned for destructive SQL; the edit itself is the finding. A moved destructive migration is flagged, because the move adds it.
- A function body written as a single-quoted string (`CREATE FUNCTION … AS '…'`) is not read as SQL; write the body dollar-quoted.

What stays manual:

- Making the check a required workflow taken from `refs/heads/main`, which closes the rewrite gap above. The `main` repository ruleset already requires the `irreversible-changes` status, so a red check blocks the merge, but the pull request still defines that status. «Require workflows to pass before merging» exists only in organization rulesets: they need the GitHub Team plan, and the `prumod` organization is on Free (the API answers `Upgrade to GitHub Team to enable this feature`). After an upgrade, add one in the organization's settings that targets this repository and `main`, with `.github/workflows/irreversible-changes.yml` at `refs/heads/main`; creating it through the API needs the `admin:org` scope. Moving the workflow to `pull_request_target`, which also runs `main`'s copy, is not a substitute: GitHub's default event policy blocks that event in public repositories from 2 December 2026 unless an Actions event policy allows it.
- Reviewing and labeling: the label applied after the review is the only evidence the check reads. It does not verify that the «Revisão irreversível» comment exists.
- The checklist, the production deploy approval and the restore, below.

The review runs in this order:

1. An agent in a new session, given only the pull request diff and the checklist below, reviews the change.
2. The agent posts a pull request comment «Revisão irreversível» with an answer to each checklist item, then adds the label `irreversible-reviewed`.
3. The product owner approves the production deploy as the required reviewer of the `production` GitHub environment.

The checklist:

1. The expand step is already deployed to production.
2. No code in production still reads what is removed or narrowed.
3. A backup newer than 24 h exists.
4. The Alchemy plan shows no replace or delete of `Neon.Project`, which is retained with `RemovalPolicy.retain()` in testing, demo and production.
5. The change keeps the backup's guards: pruning only after a successful upload, 30 daily and 12 monthly copies kept, no upload that could take the bucket past R2's free storage, and collection counts never drop.

Only the product owner restores into production, by hand, from the backup runbook. An agent never restores production.
