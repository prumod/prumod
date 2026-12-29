---
name: verify-prumod
description: Launch, check, drive, and collect proof from the real Prumod web application (TanStack Start + Cloudflare Worker + PostgreSQL 18 / local Neon proxy). Use when verifying UI, auth, API, discovery, company profile, or assistant behavior end to end.
activation: model
---

# Verify Prumod

This skill drives the compiled Prumod web app (`apps/web`) against an isolated disposable PostgreSQL 18 + local Neon HTTP proxy stack (`compose.test.yaml`). Each run allocates its own Docker Compose project, database, free `127.0.0.1` port, scratch state directory, and persistent evidence directory, so concurrent verification runs never interfere with each other or with `compose.dev.yaml` (`54320`/`54321`).

Read [features/README.md](./features/README.md) before driving a feature.

## Launch

Build the Worker once, then launch an isolated instance with a chosen `<run-id>` (letters, digits, `-`, `_`):

```bash
chmod +x .agents/skills/verify-prumod/helpers/verify.mjs
bun run build
node .agents/skills/verify-prumod/helpers/verify.mjs launch <run-id>
```

Pass `--build` to run `bun run build` automatically, or `--stage=demo` / `--stage=testing` / `--stage=development` to exercise stage-specific flags (`READ_ONLY`, guest sign-in, scripted demo assistant).

`launch` is ready only when all of these succeed:

1. `compose.test.yaml` containers (`postgres`, `neon`) are healthy under project `prumod-verify-<run-id>`.
2. The local Neon HTTP proxy answers `SELECT 1 AS ready`.
3. `apps/web/tests/support/createTestTemplate.ts` builds `prumod_test_template` with every migration applied.
4. `helpers/serve.ts` starts the compiled Worker via `createTestApplication`, clones `prumod_verify_<run-id>`, creates role logins, and seeds `Prumod de teste` (Leiria, 50 km radius).
5. `GET /healthz` returns HTTP `200` with `{"status":"ready"}` and `GET /` returns HTTP `200`.

`launch` prints JSON containing `origin`, `port`, `serverPid`, `composeProject`, `testDatabaseUrl`, `databaseName`, `stateDir`, `logFile`, and `evidenceDir`.

## Doctor

Run this read-only check before driving or whenever behavior looks wrong:

```bash
node .agents/skills/verify-prumod/helpers/verify.mjs doctor <run-id>
```

It verifies:

- `server-process`: the exact PID recorded in `state.json` is alive.
- `compose-services`: both `postgres` and `neon` containers are running in the run's Compose project.
- `healthz`: `GET <origin>/healthz` returns `200` and `{"status":"ready"}`.
- `root-page`: `GET <origin>/` returns `200`.
- `git-sha`: the running instance matches the checkout's `git rev-parse --short HEAD`.

Exit code is `0` only when every check passes.

## Drive

- **Browser UI (primary surface):** use Playwright (`@playwright/test`) or the Playwright-BDD suites against `<origin>`. Prefer ARIA roles, accessible names, and Portuguese labels (`Entrar com Google`, `Perfil da empresa`, `Limpar filtros`, `Confirmar`, `Cancelar`) over CSS selectors or DOM positions.
- **Auth in `APP_ENV=test`:** `apps/web/tests/support/testAuth.ts` (`signInWithFakeGoogle` + `addSessionCookies`) signs identities in through the real sign-in route using the test-only Google ID-token secret. Issuer, audience, and expiry checks still run.
- **Read-only / stage endpoints:** `curl -sf <origin>/healthz`, `curl -sf <origin>/privacy`, `curl -sf <origin>/terms`, and `GET <origin>/api/analytics-config`.
- **Existing automated acceptance suite:** to run the maintained Playwright-BDD scenarios against a fresh stack managed by `playwright.config.ts`:
  ```bash
  bun run test:browser
  ```
- **Isolate:** never drive another run's URL or `compose.dev.yaml` unless explicitly verifying the user's dev server. Two `verify.mjs` runs with different `<run-id>` values run safely side by side.

## Evidence

Store proof artifacts in `evidenceDir` (printed by `launch` and `doctor`; defaults to `~/.local/state/prumod-verify/<run-id>`). This directory sits outside `stateDir` and survives cleanup.

Proof standards:

- Exercise the real user path (HTTP routes, public sign-in flow, browser clicks), not internal setters or test-only state mutation endpoints.
- Capture both the action and the resulting state (ARIA snapshot or screenshot plus HTTP status/body for API checks).
- Verify side effects alongside visible UI (for example, PostgreSQL rows queried read-only via `testDatabaseUrl` / `databaseName` after a mutation).
- Record `<run-id>`, feature ID, entry point, and command with every proof artifact.
- Report any skipped entry point or missing seed precondition in the feature's `Gotchas` instead of weakening the check.

## Cleanup

Always tear down the instance you launched — including after failed attempts:

```bash
node .agents/skills/verify-prumod/helpers/verify.mjs cleanup <run-id>
```

Cleanup sends `SIGTERM` only to the exact `serverPid` process group recorded in `state.json` (never by process name), tears down only `composeProject` (`down --volumes --remove-orphans`), and deletes `stateDir`. It never deletes `evidenceDir`, and prints `evidenceExists: true` to confirm proof survived.

## Helpers

| Helper               | Purpose                                                                        | Invocation                                                                           |
| -------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `helpers/verify.mjs` | Launch, inspect (`doctor`), and clean up isolated verification runs            | `node .agents/skills/verify-prumod/helpers/verify.mjs <launch\|doctor\|cleanup> ...` |
| `helpers/serve.ts`   | Internal runner spawned by `verify.mjs launch` to call `createTestApplication` | Spawned automatically; do not call directly                                          |

## Known host blocker

If `launch` fails with `all predefined address pools have been fully subnetted`, Docker has hit its default bridge-network pool limit (for example, from orphaned `prumod-test-*` or `cairn-test-*` networks with 0 attached containers). Do not blindly prune host networks; remove only known-orphaned networks with approval or free a subnet pool, then re-run `launch`.
