# Tooling, scripts and CI: decisions recorded in code

## Status

Accepted

## Context

These decisions were written as code comments until comments were banned ([ADR 0012](0012-no-code-comments.md)). Each entry keeps the reason a reader cannot get from the code, and names where it applies.

## Decisions

### Module roots are public and everything below them is private

A file at a module root is public and every subfolder is private. A web module lives in `shared/modules/<m>/` when two or more pages use it, and in `pages/<page>/modules/<m>/` when only one does, so the shared root excludes `shared/modules`. The public entry of a web module is `<m>.ts` (isomorphic) and `<m>.server.ts` (server-only). See [Project structure](../reference/project-structure.md).

Applies to: `.dependency-cruiser.cjs` (`roots`, `webModuleRoot`), `scripts/prove-boundaries.mjs` (`roots`: one concrete folder for each module root, with the same rule name, so the two lists stay in sync)

### Controllers, routes and view models are the only extra public entries

Only compiled RPC entries may bridge client code to server-only code, so they are public like the root files. A page's view models are public to app code and tests, because they hold the text the page draws. Server-only code is marked by its file name (`*.server.ts`, plus the Worker entry), not by its folder.

Applies to: `.dependency-cruiser.cjs` (`serverRoutes`, `featureController`, `pageViewModel`, `serverSource`)

### An abstraction sits next to its adapters and its file name names the pattern

An abstraction lives in `repos/<name>/` or `infra/outgoing/<name>/`, and its lower-case file name ends in its pattern (`lote.repository.ts`). `domain/exceptions/` holds only exceptions that several domain files share. The collector's use cases and domain stay free of infra: only the composition file and `main.ts` pick the database and Diário da República adapters. Each app is a unit of deployment, so no app imports another.

Applies to: `.dependency-cruiser.cjs` (`ownAbstraction`, `ownDomain`, `collectorUseCase`, `collectorAbstraction`, rule `apps-are-independent`)

### The boundary check allows one type cycle and parses with swc

TanStack Router's generated route tree imports the router back as a type, so only value cycles fail. TypeScript 7 has no JavaScript API, so dependency-cruiser parses TypeScript with swc.

Applies to: `.dependency-cruiser.cjs` (rule `no-circular`, `options.parser`)

### Adapter names are matched by prefix and by pattern suffix

The suffix list holds every adapter pattern word, so a new adapter cannot escape the composition-root rule by its prefix. A library class is exempt only by the package that exports it and its imported name, because a package path could re-export one of this repository's adapters under its own name. A factory adapter, such as `NeonWriteBatches`, may create a class of its own file in its methods, because it creates one object per unit of work at run time.

Applies to: `tools/oxlint/pattern-naming/rules/composition-root-only.ts` (`ADAPTER_SUFFIX`, `LIBRARY_CLASSES`, `enclosingAdapterMethodClass`)

### Custom lint rules have a written source, and their fixtures hold one violation

The `pattern-naming` rules enforce the decisions of [#339](https://github.com/prumod/prumod/issues/339) and [#341](https://github.com/prumod/prumod/issues/341). Each failing fixture has exactly one violation, so a rule that stops catching it cannot hide behind another.

Applies to: `tools/oxlint/pattern-naming/index.ts`, `tools/oxlint/pattern-naming/patternNaming.test.ts`

### Array rules act only on local evidence that a value is an array

Unknown receivers and iterator pipelines are deliberately excluded, so lazy iterator helpers stay allowed. `no-reduce-accumulator-copy` covers the non-spread copies and is paired with `oxc/no-accumulating-spread` for spreads.

Applies to: `tools/oxlint/anti-slop/shared/array-method.ts` (`isKnownArrayExpression`), `tools/oxlint/anti-slop/rules/no-array-filter-map.ts`, `tools/oxlint/anti-slop/rules/no-reduce-accumulator-copy.ts`

### Test runs are capped at 8 Vitest workers

Each database-backed file holds several connections to the test PostgreSQL, which allows 100. Vitest's default of one worker per core but one can exceed that, so the cap is 8. Below 8 cores the default stays, because more workers than cores slows tests past their timeout. `VITEST_MAX_WORKERS` overrides.

Applies to: `vitest.config.ts` (`maxWorkers`)

### Browser test runs share nothing across worktrees

One disposable database and one free port are chosen per run, and Playwright workers inherit them through the environment, because they load the config again. The server and the steps open the same database. `@backend` scenarios run in Vitest, so the browser suite excludes them. The server keeps its idempotent signal handler until teardown ends, because Playwright signals the process group and the wrapper also forwards the signal.

Applies to: `playwright.config.ts`, `scripts/start-browser-test-server.ts`

### The test database wrapper waits for the Neon proxy and clones one template

The Neon proxy may accept connections before its backend is ready, so failed probes are ignored until the deadline. Every disposable database clones one template instead of running the migrations again. With no feature files, the browser suite only lists tests, which loads Playwright's config without a browser.

Applies to: `scripts/with-test-postgres.mjs` (`waitForNeon`), `scripts/run-tests.mjs`

### Test guards fail closed on repository conventions

Every repository port with both an `InMemory*` and a `Drizzle*` adapter has one `*.repository.contract.test.ts` whose runtime imports reach every adapter. Under `repos/<name>/`, a class with `implements` must be a named exported class declaration that implements a port by its own name, imported without an alias from the `*.repository.ts` file. Anything else is reported, never skipped. Ports are told apart by file plus name, and only relative specifiers resolve. Every test file must be listed by Vitest, through one of its configs; there is no second list of globs. Playwright runs only specs generated into the untracked `.features-gen`, so it claims no source file. The guards read the working tree, so unstaged new files count. See [Testing](../../TESTING.md).

The allow-list of ports without a contract test only shrinks: remove an entry in the pull request that adds the test, and never add one for a new port.

Applies to: `scripts/check-test-guards.mjs` (`contractReport`, `orphanProblems`, `withoutContractTest`)

### The docs-only shortcut treats a document that code reads as code

A non-Markdown file consumes a changed document when it names its path, or its filename when no other tracked file shares it. A loader also consumes the documents of a directory it names, and every document when it uses a wildcard or recursion. Both sides of the diff are checked, because a deleted document can have consumers. The Git output buffer is 256 MiB because tracked files such as the `.tldraw` export exceed the default.

Applies to: `scripts/check-scope.mjs` (`consumes`)

### Checks run at the earliest hook that fits their cost

Commit runs the seconds-long checks, push adds the compile checks, and the full scope (CI and `bun run check`) runs everything. Tests run only in the full scope, because CI repeats them for every pull request. Link checks run in the hooks on the commit or staged tree, so the snapshot check, which has no Git data, runs them only in full. Boundary proofs run only in CI because the rules change rarely, and the audit needs the network. `check.sh` prints a verdict line on every exit path: a log without it did not finish and is not a pass.

Applies to: `scripts/check.sh` (`verdict`, scopes), `scripts/pre-push.sh` (every outgoing commit is inspected, so a later revert cannot hide code changes)

### Git gates keep their timing runs and author identity across worktrees

Timing runs are stored in the shared Git directory, so every worktree reports to one place; the newest 50 are kept. The shared T3 host runs every agent under one Git identity and does not record who started a thread, so each linked worktree names its author once, with the collaborator's GitHub noreply address. Pushes and pull requests still use the host's login.

Applies to: `scripts/git-checks.sh`, `scripts/pre-commit.sh`, `scripts/use-github-identity.sh`

### The secret scan fetches its scanner and checks the range first

A new linked worktree has no `.tools/`, so the pinned scanner is installed once. Gitleaks can exit successfully after Git rejects an unavailable scan base, so the range is checked with `git rev-list` first.

Applies to: `scripts/check-secrets.sh`

### Setup scripts assume the wizard ran and keep the wizard library untouched

`setup.sh` expects prerequisites from the human setup wizard. The wizard scripts are generated by the `/wizard` skill: the library above the «STAGES» marker is not edited by hand. `setup-project.sh` overrides `stage` for Portuguese text instead of editing the library. Its `write_env` writes through a symlink and keeps the file's mode, while `setup-discord-mcp.sh` refuses unsafe targets. The `shellcheck` SC1087 disable is a false positive: the template uses `$e` followed by bracketed text, not an array access. Readline needs colour codes wrapped in `\001..\002` to place the cursor. The Discord bot authorization uses `scope=bot` and a permission bitset.

Applies to: `scripts/setup.sh`, `scripts/setup-project.sh`, `scripts/setup-discord-mcp.sh`

### Project setup works without a new session or manual steps

The Docker daemon answers root before the user is in the `docker` group, and a new group applies only to new sessions, so an ACL on the socket gives access at once. Docker Desktop integrated in WSL already answers; otherwise the engine is local. The PATH is written to the shell profiles. On Windows no administrator terminal is needed, checks use Git Bash (not WSL's `bash.exe`) with forward-slash paths, and exit code 3010 (reboot needed) does not fail the Docker install.

Applies to: `scripts/setup-project.sh`, `scripts/setup-project.ps1`

### Assistant origin scripts never print tokens

Service tokens come from the environment or from Alchemy's local state of the tunnel stack. They are held in shell variables and sent to `curl` through a config on stdin, so they never appear in the process list. A stage passes only if its token gets the listener's own refusal (401 with `{"error":"unauthorized"}`), because Access also answers 401 to an invalid token. No token, and another stage's token, get 403.

Applies to: `scripts/assistant-origin-outcome-check.sh`

### The assistant origin listener follows the deployed revision in its own checkout

Each stage has its own checkout, which the systemd user unit `assistant-origin-<stage>.service` runs from, so a work checkout is never touched. The revision stamp is written only after the listener restarted, so a fresh clone or a failed install never reads as synced. Running it again on the same revision changes nothing, so a timer can run it often.

Applies to: `scripts/assistant-origin-sync.sh`

### The irreversible-changes check approves only the labelled head

Exit 0 means nothing irreversible or the label is present, 1 means findings, 2 means the check could not run, never a pass. The script only knows the label is there, so the workflow passes `--label-present` only on the `labeled` event of `irreversible-reviewed`. A push, a reopen or another label never approves. The workflow runs the base's copy of the script, so an accidental edit does not decide its own result. The guarded files are the database and backup safety files, including the check and its workflow. See [Irreversible changes](../agents/checks.md#irreversible-changes).

Applies to: `scripts/check-irreversible-changes.mjs` (`main`, `guardedPaths`), `.github/workflows/irreversible-changes.yml`

### The styling test is not a Tailwind source

The test names the classes it forbids. Tailwind reads every source file for class names, so without the `@source not` line it would generate those classes into the built CSS.

Applies to: `apps/web/src/style.css`, `apps/web/src/style.test.ts`

### Destructive SQL is found by a scanner that fails closed

Patterns run on statements with comments, string literals and quoted names blanked, so data does not match. Only `DELETE FROM` counts as deleting rows, not `ON DELETE` or `GRANT ... DELETE`, and `ALTER TYPE ... ADD VALUE` only adds an enum value. `code`, `masked` and the input have the same length, so an index is the same place in all three. PostgreSQL block comments nest, and a doubled quote does not close a quoted run. A dollar-quoted body is read as SQL when the statement runs it and masked when it only stores it; any other body, and dynamic `EXECUTE`, is flagged.

Applies to: `scripts/check-irreversible-changes.mjs` (`destructive`, `scan`)

### Scheduled jobs run the deployed commit, and only if it is on main

The recolha runs hourly at minute 25 UTC and reads the Diário da República's Parte L. It runs the revision that each environment's `/healthz` names, not `main`: a collector ahead of its database stops with `schemaBehind` and a day is lost. The GitHub deployment's sha is not that revision, because `deploy.yml` runs on `workflow_run`. A commit that only a fork or a pull request holds is refused before its code runs.

Applies to: `.github/workflows/collect.yml`, `.github/workflows/collect-environment.yml`

### Recolha secrets live in a separate GitHub environment

The environments `collector-testing` and `collector-production` hold the job's secrets, because the production deploy environment requires a reviewer that an hourly job cannot wait for, and a job there would record a deployment. `COLLECTOR_DATABASE_URL` is the pooled URL of `cairn_collector` (never the owner's), with the password the deploy gives it through `CAIRN_COLLECTOR_PASSWORD`. `HEALTHCHECKS_PING_URL` is optional. Jobs stay off until `COLLECTOR_TESTING_ENABLED` or `COLLECTOR_PRODUCTION_ENABLED` is `true`.

Applies to: `.github/workflows/collect.yml`, `.github/workflows/collect-environment.yml`

### Each deploy stage reads only the inputs it uses

Testing is read-only: no Google sign-in, bootstrap administrator or assistant. Demo is read-only with fictional data that the deploy writes after the migrations, and stays off until `DEMO_DEPLOY_ENABLED` is `true` ([how-to](../how-to/run-company-profile.md)). The company is created once by the insert-only seed. Production's assistant uses Workers AI until `ANTHROPIC_API_KEY` is set.

Applies to: `.github/workflows/deploy.yml`, `.github/workflows/deploy-demo.yml`, `.github/workflows/deploy-production.yml`

### The transcription loop runs as a sensor, an actuator and a pull request

The push and pull request use `AGENT_PR_TOKEN`, a fine-grained token of the trusted contributor, because pull requests opened with `GITHUB_TOKEN` do not trigger the required checks. Only merged pull requests labelled `transcription` or `agent-incorporate-transcription` start it, the latter so the next pending source is picked up. A manual run uses the chosen branch, so a test transcription stays off `main`. The full history is needed to order sources by the commit that added them, and one loop pull request is open at a time. The product README's links are the record of incorporated sources. Claude Code uses a long-lived OAuth token, counted against the subscription.

Applies to: `.github/workflows/agent-incorporate-transcription.yml`, `scripts/transcriptions-pending.mjs` (`markerDoc`, `pendingTranscriptions`)

### CI and backup use the PostgreSQL 18 client

`pg_dump` refuses a server of a newer major version, and the production server's version is not pinned here. `ubuntu-24.04` ships PostgreSQL 16 and its `pg_wrapper` picks it, so the 18 binaries go first on `PATH`.

Applies to: `.github/workflows/checks.yml`, `.github/workflows/daily-backup.yml`

### The daily backup runs in this repository and leaves it only encrypted

This repository is public, so its logs and artifacts are too. The dump holds personal data: it is never an artifact, it leaves the job only encrypted with `age`, and no step prints a row. The private key is the owner's and is stored neither in GitHub nor in R2. `ubuntu-24.04` installs `age` 1.1.1, which refuses post-quantum recipients (`age1pq1…`), so the key is a classic one.

The settings live in the GitHub environment `backup-production`, which only `main` can use, because the `production` environment needs a reviewer and a daily job cannot wait for one. `BACKUP_DATABASE_URL` is `cairn_backup`'s direct (not pooled) Neon URL. `HEALTHCHECKS_PING_URL` is optional, with period 24 h and grace 2 h. The restore scratch server uses trust authentication, so it holds no credential. See [the runbook](../how-to/restaurar-a-copia-de-seguranca.md).

Applies to: `.github/workflows/daily-backup.yml`

### A backup counts only when its dump and manifest are in the bucket

The bucket holds `daily/<YYYY-MM-DD>/` and `monthly/<YYYY-MM>/`, each with `database.dump.age` and `manifest.json`. The manifest goes up last, after the uploaded dump was read back and compared, so a folder without both files is not a backup and does not count when old copies are deleted. A complete copy is never overwritten: a second run on the same day keeps the first copy, because a damaged upload over it would leave the old manifest beside a bad dump. Copies are deleted only after the new one is stored. R2 does not accept every checksum that newer AWS clients add on their own, so they add one only when it is required.

Applies to: `apps/backup/store.sh` (`upload`, `store_once`, `prune`)

### The backups never cost money

The owner does not want to pay, and R2 is free up to 10 GB. Cloudflare has no hard spending limit for R2, so the upload fails before the bucket could pass 9 GB. The new dump counts twice, for the day and the month. The bucket uses the Standard class, the only one with free storage.

Applies to: `apps/backup/store.sh` (`assert_free`)

### The production restore only adds missing rows

The restore never updates, deletes or truncates, so `ON CONFLICT DO NOTHING` keeps every production row and the `RESTRICT` references of `lote_categoria_manual` stay valid. It runs in its own transaction, without `psql -1`. Staging tables have no constraints, so each loads in one `COPY`. Inserts follow foreign-key order, one statement per table, so `anuncio`'s self-reference resolves in any row order. A dumped row that clashes on another unique key is not in production under its key, so the restore stops and rolls back. The export runs with `psql` in the folder that receives the files ([runbook](../how-to/restaurar-a-copia-de-seguranca.md)).

Applies to: `apps/backup/sql/insert-missing-rows.sql`, `apps/backup/sql/export-collection.sql`

### The local database matches the test database and binds only to loopback

The image pins stay in sync with `compose.test.yaml`. Credentials and ports are mirrored in the `dev:db` script and in the `.env.local` that the setup scripts write. The healthcheck probes over TCP, because during first initialisation PostgreSQL listens only on a socket and the Neon proxy creates its control-plane table once at startup.

Applies to: `compose.dev.yaml`

### One stylesheet without Tailwind's preflight

Utilities win over base rules by layer order. The colour tokens are `initial-visual`'s, unchanged: light on `:root`, dark under the system setting or `data-color-scheme="dark"`. The theme toggle's icon is chosen by CSS, so it is right before scripts run.

Applies to: `apps/web/src/style.css`

### Learning tests run only on demand and skip when a tool is missing

They describe real systems, so they are not part of `bun run check`, `bun run test` or the hooks (`bun run test:learning`). The PostgreSQL container is removed on exit, and the script waits past the temporary server the image starts during `initdb`. The OpenCode test (#272) sends one trivial prompt on a free model, with a token generated per run so the reply cannot be guessed. It skips unless the pinned version is installed, because the findings hold for that version only.

Applies to: `apps/web/tests/learning/run.sh`, `apps/web/tests/learning/opencode/mcp-tool.learning.sh`
