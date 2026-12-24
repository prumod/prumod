# Run the company profile locally

This guide runs the full-stack app through the local Alchemy development stack and Cloudflare Workers runtime. It does not deploy the app to Cloudflare. Local development needs a Neon-compatible HTTP database URL and a private `BETTER_AUTH_SECRET`. Do not reuse testing/production credentials or data.

## Configure local values

On a new machine, the `setup-project` wizard (see the README) already does this: it starts the local development database from `compose.dev.yaml`, applies the migrations, and writes `packages/infra/.env.local` with `DATABASE_URL` (the local Neon HTTP proxy) and a generated `BETTER_AUTH_SECRET`. Follow the steps below to configure a machine by hand or to use a different database.

Install the locked workspace dependencies and tools from the repository root:

```sh
bun run setup
bun run env:generate
```

Provide these variables through your local environment or an ignored local environment file consumed by Varlock:

```dotenv
DATABASE_URL=postgres://... # Neon serverless HTTP connection URL
BETTER_AUTH_SECRET=...     # at least 32 random characters; the dev stack requires it
NODE_ENV=development
```

The local Alchemy stack supplies the app origin from its Worker URL. Do not commit `.env` files or generated `env.ts` files. The committed `.env.schema` files are safe templates, not credential stores.

People sign in with Google. On the local `dev` stage the Google OAuth client is optional: without `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `packages/infra/.env.local`, Google sign-in is unavailable and a developer signs in with «Entrar como convidado» as an administrator or an approved person ([Entrar no desenvolvimento local](configurar-o-projeto.md#entrar-no-desenvolvimento-local)). The administrator-or-person guest exists only when `APP_ENV=development` on a loopback origin. Production requires both Google values and refuses every guest. The read-only stages `testing` and `demo` have no Google sign-in and offer only the read-only guest ([What each cloud stage is](#what-each-cloud-stage-is)). Set `BOOTSTRAP_ADMIN_EMAIL` to the Google address of the first administrator; it is optional on the local `dev` stage, required on production and never read on `testing` or `demo`. That person becomes the administrator at their first sign-in, only while no administrator exists. Everyone else starts pending and waits for an administrator to approve them on the home page.

The installation needs one row in the `company` table. Without it, `/healthz` answers 503 `{"status":"notReady","reason":"company"}`. `bun run dev:db` creates it for the wizard's database; for another database, run `bun run seed:company` after the migrations (see below).

## Apply migrations and start the app

Use a development database that you control. Apply the committed Drizzle migrations, then start the local Worker stack:

```sh
bun run db:migrate
bun run dev
```

With the wizard's database, run `bun run dev:db` instead of `bun run db:migrate`. It starts the Compose services if they are stopped, applies pending migrations and seeds the company «Cairn local» in Leiria (through the Neon HTTP proxy, `db.localtest.me:54321`) when the database has none, then seeds the fictional discovery data (`bun run seed:dev`: entidades, concursos, anúncios, lotes and recolhas around Leiria, with dates counted from today; running it again refreshes the same rows and the command refuses any `DATABASE_URL` that is not local, except from the demo deploy: see [How the fictional seed refuses testing and production](#how-the-fictional-seed-refuses-testing-and-production)), so run it again after you pull new migrations. `db:migrate` talks the PostgreSQL protocol, so it cannot use the Neon HTTP proxy URL that `.env.local` holds; `dev:db` passes the direct PostgreSQL URL (`127.0.0.1:54320`).

### Seed the company

After the migrations, create the installation's company from the repository root. The script (`apps/web/scripts/seedCompany.ts`) reads these variables from the environment; `DATABASE_URL` is the Neon HTTP URL that the app uses (for the wizard's database, the value in `packages/infra/.env.local`):

```sh
DATABASE_URL=... COMPANY_NAME=... COMPANY_MORADA=... COMPANY_LOCATION_LABEL=... \
  COMPANY_LATITUDE=... COMPANY_LONGITUDE=... bun run seed:company
```

The seed is insert-only and idempotent. It inserts the company, with the default radius of 50 km and an empty alvará, only when the installation has none. It never updates an existing company, so a second run with other values changes nothing. It also gives every `user_access` row without a company the installation's company. Every cloud deploy runs it (see [Cloud stages](#cloud-stages)).

Open `http://localhost:3001`. The root `bun run dev` command starts `packages/infra`'s Alchemy development stage and the TanStack Start app in the local Workers runtime. Standalone Vite dev/preview is not supported; use the Worker stack. The app's database client uses Neon HTTP; a plain PostgreSQL URL is not a substitute for the HTTP endpoint expected by the app.

## Run local tests

Tests use a separate disposable environment. Docker Compose starts a temporary PostgreSQL 18.6 container and the pinned local Neon HTTP proxy; the test fixture builds the app, runs it in `workerd`, creates isolated test databases, and cleans up its containers. Browser tests use Chromium and run the sign-in and approval scenarios from `features/access/`.

```sh
bun run test:fast
bun run test:browser
```

For test boundaries and the current verification status, see [Testing](../../TESTING.md).

## Cloud stages

The `testing`, `demo` and `production` stages are provisioned by Alchemy, not by hand. Each stage gets its own `Neon.Project` named `database` in `aws-eu-central-1` (Frankfurt). `Neon.Project` applies `packages/db/migrations/` on every deploy; on the first deploy, Alchemy takes over drizzle-kit's migration history. The project has Alchemy's `RemovalPolicy.retain()`: `destroy:testing`, `destroy:demo`, `destroy:production`, a removed declaration or a replacement only drops the project from Alchemy's state and never deletes the Neon database. Delete a stage's database by hand in the Neon console, and only on purpose.

### What each cloud stage is

`cloudStages` in `packages/infra/src/deployment.ts` decides each stage's settings from the stage name alone. No GitHub variable or secret reaches them, so no misconfigured environment can make production read-only or let a guest into it.

| Stage        | Domain              | Read-only | Collector | Fictional data |
| ------------ | ------------------- | --------- | --------- | -------------- |
| `testing`    | `testing.prumod.eu` | yes       | yes       | no             |
| `demo`       | `demo.prumod.eu`    | yes       | no        | yes            |
| `production` | `prumod.eu`         | no        | yes       | no             |

Guests on the read-only stages can change their view without changing stored data.

- **No Google, no administrator.** `alchemy.run.ts` gives the Worker empty `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `BOOTSTRAP_ADMIN_EMAIL`, whatever the GitHub environment holds, and binds `READ_ONLY=true`. The Worker's `readConfig` (`apps/web/src/config.server.ts`) refuses to start read-only with any of those three set, and refuses `READ_ONLY=true` when `DEPLOYMENT_STAGE=production`.
- **One read-only guest.** The sign-in page offers only «Entrar como convidado (só leitura)». It signs in as `convidado@prumod.invalid` with approved access, not the administrator. The server refuses the administrator guest (404), as production refuses every guest. The sign-in writes the guest's person, session and access rows; nothing else is written.
- **Every write refused.** `approvedContext` in `apps/web/src/shared/modules/access/infra/incoming/http/context.server.ts` answers 403 `{"error":"Esta instalação é só de leitura."}` to every server function that passes `write: true`, before it reads the session: the company profile, a lote's categoria, approving or revoking access, comments, citations and assistant writes. Demo accepts `sendMessage` as a read-only POST.
- **Assistant.** Testing hides the assistant. Demo uses the shared assistant panel. The Worker answers each request with the [scripted runtime](../decisions/2026-12-16-demo-scripted-runtime.md) used by automated tests. It can read fictional concursos and change the visitor's view. Each request uses the current view. Only the current tab keeps the transcript. Reloading clears it. Neither stage binds Workers AI or an assistant origin. The server refuses assistant writes on both stages.
- **Pages read only.** The discovery page hides «Comentar», «Citar excerto» and the categoria editor; the company profile shows its fields disabled, without «Guardar perfil»; the access table offers no «Aprovar» or «Revogar». They show those controls only after the server has said the stage is not read-only (`useStageOptions`).

Production keeps Google sign-in, the bootstrap administrator, the writes and the assistant. Local development keeps both guests (administrator and person) and the writes; it does not offer the read-only guest.

A session created on testing by a Google sign-in before it became read-only reads as no session there: a read-only stage accepts only the read-only guest's sessions (`guestSignIn` in `packages/auth`). [Remove the people from testing](#remove-the-people-from-testing) deletes those sessions with the people. The guest's sessions store no IP address and no user agent.

### How the fictional seed refuses testing and production

The demo deploy runs `bun run seed:dev` (the `Command.Exec` `fictional-discovery-seed`, only declared when the stage has fictional data) after the migrations, on every deploy, with the demo project's owner URL, whose database the deploy names `prumod_demo` (`fictionalDatabaseName` in `deployment.ts`; testing and production keep Neon's default database). It writes the same entidades, concursos, anúncios, lotes and recolhas as `bun run dev:db`, upserted by ids derived from their names, with deadlines counted from today, so each deploy refreshes them. The deploy also seeds the fictional company «Cairn (demonstração)» in Leiria (`fictionalCompany` in `deployment.ts`) instead of reading `COMPANY_*` variables.

`apps/web/src/shared/modules/discovery/infra/outgoing/seed/seedLocalDiscovery.server.ts` enforces where the data may go, in two steps:

1. Before it connects (`seedTargetOf`): a host of the local development database (`db.localtest.me`, `127.0.0.1`, `localhost`) is accepted. Any other URL is accepted only when its database name is exactly `prumod_demo`, a name only the demo stage's project has, set by the deploy from the stage name.
2. Before it writes, for the demo target (`assertOnlyFictionalData`): the database must hold no person whose e-mail is outside the guests' reserved `@prumod.invalid` domain and no concurso whose id is not one the seed writes. Testing holds collected concursos and production also real people, so a run against either writes nothing and fails. `features/discovery/fictional-data.feature` holds both refusals.

A freshly migrated, still empty testing or production database passes the second check, but the first refuses it: its database is not named `prumod_demo`. Creating demo's project with that name replaces a demo project that already exists under Neon's default name.

### Stage inputs

After the migrations, the deploy also runs the company seed (`bun run seed:company`, the `Command.Exec` `company-seed`) with the owner's URL and, on testing and production, the GitHub environment variables `COMPANY_NAME`, `COMPANY_MORADA`, `COMPANY_LOCATION_LABEL`, `COMPANY_LATITUDE` and `COMPANY_LONGITUDE` (degrees, WGS84); demo uses the fictional company above. It runs on every deploy and creates the company only when the stage has none; the Worker deploys only after it succeeds. A missing or empty variable, or a coordinate out of range, stops the deploy before anything changes. The seed never updates a company: to correct the location of a stage that already has one, edit the `company` row by hand, with the product owner. Changing the variables afterwards changes nothing.

After the migrations, the deploy runs `packages/db/scripts/giveRoleLogins.ts` as the owner (the `Command.Exec` `database-role-logins`): it gives the roles `cairn_web` and `cairn_collector` a login by SQL, never through the Neon API (which would make them members of `neon_superuser`). `cairn_web`'s password is generated by Alchemy and kept in its state; `cairn_collector`'s is the environment secret `CAIRN_COLLECTOR_PASSWORD` on testing and production. Demo has no collector, reads no such secret, and leaves `cairn_collector` without a login. The Worker receives `cairn_web`'s pooled URL as a secret `DATABASE_URL`, so it reaches only the tables the migrations grant that role, and a generated `BETTER_AUTH_SECRET` that Alchemy keeps in its state. Do not create a Neon database or copy a `DATABASE_URL` for these stages. `bun run db:migrate` is only for the local `dev` database.

Neon Free caps history retention at `21600` seconds (6 hours). `packages/infra/alchemy.run.ts` sets `historyRetentionSeconds: 21600` because Alchemy's default of 86400 seconds (24 hours) is rejected by Neon Free and the project create request fails. A failed request can leave an orphan Neon project outside Alchemy's local state; inspect the Neon console or API and delete that project manually. On 2026-10-22, both deployed environments had their own Neon project in `aws-eu-central-1`, on the Neon organization Free plan ($0/month), with `21600`-second history retention. Free-plan eligibility was verified for both projects.

The infra `.env.schema` marks imported `DATABASE_URL` and `BETTER_AUTH_SECRET` as optional, so loading infra configuration for cloud stages does not need either value. The `dev` stack still reads both through `Config.Redacted` and fails if either is missing.

Alchemy reads the Worker `domain` and `workersDev` props before resolving Effect-valued props. `alchemy.run.ts` therefore resolves `deploymentConfig` inside the stack Effect and passes plain values. Passing Effect values for these props makes deployment fail with `Cloudflare zone not found for undefined`.

### Configure the testing pipeline

1. Bootstrap the Cloudflare state store once from `packages/infra` with `alchemy provider cloudflare bootstrap`. The store is named `alchemy-state-store`. Its state is encrypted. Its token and encryption key are held in the account's Secrets Store. Preserve the existing testing state when switching stores; an empty store can propose duplicate resources.
2. Create the GitHub environment `testing`. Allow deployments only from `main`.
3. Add the environment secrets `CLOUDFLARE_API_TOKEN`, `NEON_API_KEY` and `CAIRN_COLLECTOR_PASSWORD` (see [Configure the collector](#configure-the-collector)). Add the environment variables `CLOUDFLARE_ACCOUNT_ID`, `COMPANY_NAME`, `COMPANY_MORADA`, `COMPANY_LOCATION_LABEL`, `COMPANY_LATITUDE` and `COMPANY_LONGITUDE` (the company's verified values; check the coordinates on a map before the first deploy, because the seed is insert-only). Testing is read-only: the deploy no longer reads the secrets `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CAIRN_ASSISTANT_PASSWORD`, `ASSISTANT_ORIGIN_CLIENT_ID`, `ASSISTANT_ORIGIN_CLIENT_SECRET` and `ASSISTANT_ORIGIN_PRIVATE_KEY`, nor the variables `BOOTSTRAP_ADMIN_EMAIL` and `ASSISTANT_DAILY_REQUESTS`, of the environment `testing`. The operator may delete them; leaving them changes nothing.
4. Create the CI Cloudflare API token as an account API token with two policies. The account policy grants **Workers Editor**, **Workers Scripts Write** and **Secrets Store Write**. The `prumod.eu` zone policy grants **DNS Write**. Workers Editor alone cannot detach a Worker custom domain, so the deploy fails with `Unauthorized: Authentication error` whenever the hostname changes. Keep all values private.
5. Testing has no Google sign-in, so its Google OAuth Web client and its redirect URI `https://testing.prumod.eu/api/auth/callback/google` are unused; the operator may delete that client in Google Cloud Console. Registrar nameserver and DNSSEC DS changes remain manual at Spaceship.

Do not supply `DATABASE_URL` or `BETTER_AUTH_SECRET` to CI. Alchemy owns the testing database, `cairn_web`'s password and the generated auth secret. Use the testing project's scoped `NEON_API_KEY` for routine updates. Creating a Neon project requires an appropriate organization key. Do not print credentials or state contents in logs or reports.

### Operate the testing pipeline

1. Push the intended commit to `main` through the repository contribution workflow. This starts `Agent checks` in `.github/workflows/checks.yml`.
2. After `Agent checks` succeeds on `main`, inspect `Deploy testing` in `.github/workflows/deploy.yml`. It starts automatically, with no manual step, in the GitHub environment `testing`.
3. Inspect the deployment result. The workflow supplies the deployed commit SHA and runs `bun run --cwd packages/infra deploy:testing`.
4. Inspect the health check result. The workflow polls `https://testing.prumod.eu/healthz` until `revision` equals the deployed commit SHA.

A successful check run alone does not establish a successful deployment. Confirm the `Deploy testing` run result and the `/healthz` revision for the same commit.

### Configure the demo pipeline

Demo deploys like testing: `Deploy demo` (`.github/workflows/deploy-demo.yml`) starts after `Agent checks` succeeds on `main`, runs `bun run --cwd packages/infra deploy:demo` in the GitHub environment `demo`, and polls `https://demo.prumod.eu/healthz` until `revision` equals the deployed commit. The job is skipped until the operator has done the steps below and set the repository variable `DEMO_DEPLOY_ENABLED` to `true`.

1. In GitHub, create the environment `demo`. Allow deployments only from `main`.
2. Add the environment secrets `CLOUDFLARE_API_TOKEN` and `NEON_API_KEY`, and the environment variable `CLOUDFLARE_ACCOUNT_ID`. The token needs the same policies as testing's ([Configure the testing pipeline](#configure-the-testing-pipeline), step 4), including **DNS Write** on the `prumod.eu` zone for `demo.prumod.eu`. The first deploy creates the demo's Neon project, so `NEON_API_KEY` must be an organization key for that run; check first that the Neon organization's plan allows one more project. Demo needs no Google, company, collector or assistant input.
3. In GitHub, open **Settings → Secrets and variables → Actions → Variables** and set the repository variable `DEMO_DEPLOY_ENABLED` to `true`.
4. Run `Deploy demo` (or wait for the next push to `main`) and confirm that `https://demo.prumod.eu/healthz` answers `ready` with the deployed revision. Open `https://demo.prumod.eu`, choose «Entrar como convidado (só leitura)», and check that the discovery page lists the fictional concursos around Leiria. In «Assistente», choose «Concursos até 30 km» and verify that the reply gives results within 30 km. Reload the page and check that the conversation is empty.

Demo keeps its Alchemy state in the same Cloudflare state store as testing and production.

### Remove the people from testing

Testing holds the people who signed in with Google before it became read-only. Removing them is a one-off step that only the owner approves; no deploy does it. `packages/db/scripts/deleteAccounts.ts` counts and deletes the rows of `context_item`, `conversation` (with its messages and runs), `user`, `session`, `account`, `verification` and `user_access`; deleting a person also deletes their assistant preferences and usage (foreign keys with `ON DELETE CASCADE`). A manual lote category keeps its value with no author.

1. Deploy the revision that makes testing read-only, and confirm on `https://testing.prumod.eu` that the sign-in page offers only «Entrar como convidado (só leitura)», so nobody can sign in with Google while you run the script.
2. In the Neon console, open testing's project, choose **Connect**, keep the owner role (`neondb_owner`) and connection pooling on, and copy the URL. Do not paste it into an issue, a chat or a log.
3. From the repository root, at that revision, run the dry run. It deletes nothing and prints one JSON line of counts (`accounts_before`):

   ```sh
   DATABASE_URL='<owner URL>' bun packages/db/scripts/deleteAccounts.ts
   ```

4. With the owner's approval of those counts, run it again with `--delete`. It deletes the rows in one batch, so a failure deletes nothing, then prints `accounts_after`, where `user`, `session`, `account`, `verification` and `user_access` must be `0`:

   ```sh
   DATABASE_URL='<owner URL>' bun packages/db/scripts/deleteAccounts.ts --delete
   ```

The next guest sign-in creates the read-only guest's rows again. Never run the script against production.

### Configure the assistant

Production binds Cloudflare Workers AI as `AI`, and the assistant uses `@cf/openai/gpt-oss-120b` on it. This needs no secret. By the owner's decision of 2026-12-03, production uses Workers AI until the owner sets an Anthropic API key. Testing and demo bind no model and ignore all of these inputs. These inputs are optional; an unset or empty one is left out:

- `ANTHROPIC_API_KEY`: secret of the GitHub environment `production`. When set, the next production deploy switches the assistant to Anthropic. Leave it unset until the owner chooses to switch.
- `ANTHROPIC_MODEL`: variable of the environment `production`; default `claude-haiku-5-5`.
- `ASSISTANT_DAILY_REQUESTS`: variable of the environment `production`; the requests per person per day, a whole number from 1 to 1000 (default 20). Another value stops the deploy before anything changes.

When the switch to Anthropic happens, update the privacy page (`apps/web/src/pages/privacy/privacy.page.tsx`) in the same pull request: it names the provider that receives the assistant's requests.

### Configure the collector

The hourly collector (`.github/workflows/collect.yml`) runs in its own GitHub environment and signs in as `cairn_collector`. The deploy gives that role its login with the password in `CAIRN_COLLECTOR_PASSWORD`; you store the same password once in the collector's URL. Do these steps for `testing` first, then for `production` with the names in brackets.

1. On your own machine, generate a password: `openssl rand -hex 32`. It must be 32 to 128 letters, digits or hyphens; the deploy refuses any other value without printing it. Do not paste it into an issue, a chat or a log.
2. In GitHub, open **Settings → Environments → `testing`** (`production`) and add the environment secret `CAIRN_COLLECTOR_PASSWORD` with that password. A deploy where it is missing, empty or not 32 to 128 letters, digits or hyphens fails before it declares any resource, and its message never shows the value.
3. Deploy the stage, and confirm that `/healthz` answers `ready` with the deployed revision.
4. In the Neon console, open the stage's project, choose **Connect**, turn on connection pooling, and copy the host (it ends in `-pooler.eu-central-1.aws.neon.tech`) and the database name (`neondb`).
5. In GitHub, create the environment `collector-testing` (`collector-production`) with no required reviewer and no branch restriction. Add the secret `COLLECTOR_DATABASE_URL` with the value `postgresql://cairn_collector:<password>@<pooled host>/neondb?sslmode=require`. Then add the repository secret `HEALTHCHECKS_PING_URL` (**Settings → Secrets and variables → Actions → Secrets**, not an environment secret) with the project's ping URL, `https://hc-ping.com/<ping key>`. Add it once for the repository, not per environment. It is required: without it a run collects and then fails. [Monitor the scheduled jobs](monitor-scheduled-jobs.md) explains the setup.
6. Set the repository variable `COLLECTOR_TESTING_ENABLED` (`COLLECTOR_PRODUCTION_ENABLED`) to `true`. The next hourly run collects; read its log for a `collection_failed` line.

To change the password, repeat steps 1, 2, 3 and 5. Until the deploy runs, the collector keeps signing in with the old password.

A run fails with `collection_failed` reason `anuncioUnreadable` while its date has an anúncio the recolha could not read or store: usually the Diário changed its PDF format, or the anúncio has `Procedimento com lotes? Sim` and no lote that the parser finds (reason `noLotes`; the collector never invents a lote). The date reads «falhou» on the discovery page. An agent adapts the parser ([#310](https://github.com/prumod/prumod/issues/310)).

### Replay the unread anúncios

Before the complete recolha ([#269](https://github.com/prumod/prumod/issues/269)), the collector stored every alteração and every anúncio with several or unknown places as «por ler». After the deploy that carries #269, replay them once per stage. The replay runs on your machine, not in the hourly workflow, and nothing locks the two against each other, so pause the hourly collector first. Do these steps for `testing` first, then for `production` with the names in brackets.

1. In GitHub, open **Settings → Secrets and variables → Actions → Variables** and set `COLLECTOR_TESTING_ENABLED` (`COLLECTOR_PRODUCTION_ENABLED`) to `false`. Open the **Actions** tab, choose the workflow **Collect anúncios** and confirm that no run is in progress; if one is, wait for it to end.
2. Deploy the stage and confirm that `/healthz` answers `ready` with the deployed revision.
3. Check out that revision and run `bun install`. Run `DATABASE_URL=<the collector's URL> bun run --cwd apps/collector replay`, with the same value as the secret `COLLECTOR_DATABASE_URL` ([Configure the collector](#configure-the-collector)). The replay reads each «por ler» item again from its stored link, oldest first, and merges it as the hourly run does. Run it again until its last log line is `{"event":"replay_done","replayed":N}` with exit code 0: that means no item is left «por ler». A run that stopped halfway is safe to repeat: it counts again every date that it left half-counted.
4. Set the variable back to `true`.

What a failure line means (exit code 1):

- `collection_failed` with reason `anuncioUnavailable`: the Diário did not deliver a PDF this time. Run the replay again.
- Reason `anuncioUnreadable`: some item is still «por ler». The `last_error` of its `recolha_item` says why, and no log line quotes the anúncio. `noLotes`, `invalidPrice` and the other parser reasons mean the parser must read the anúncio first (an agent adapts it, [#310](https://github.com/prumod/prumod/issues/310)). `selfAlteration` and `alteracaoCycle` mean the anúncio names itself, or a loop of anúncios, as the one it alters: its text is wrong and nothing can merge it. `bridgesConcursos` means the anúncio alters one anúncio that the recolha keeps in one concurso, and is itself in another: the recolha never deletes a concurso, so it leaves the item «por ler», and it still stores every other item. Nothing is deleted or invented. Open a ticket with the two concursos' ids (`SELECT concurso_id FROM anuncio WHERE identificacao IN (…)`) so an agent can decide how to join them; the replay fails until then.

The date that reads «falhou» on the discovery page before the replay is only the date the hourly run is on, and only when it already holds an old «por ler» item. The replay keeps a past date's last outcome and refreshes only its count of empreitadas, so a past date that failed stays «falhou».

### Configure observability inputs

Alchemy sets `DEPLOYMENT_STAGE` to its selected stage. The hosted stages (`testing`, `demo`, `production`) set `APP_ENV=production`; only `DEPLOYMENT_STAGE=production` enables PostHog. Do not override the stage binding to test capture on testing. The development and acceptance stacks disable browser capture. The production stack requires a non-empty `POSTHOG_PROJECT_TOKEN`; the browser accepts only a `phc_` token and `https://eu.i.posthog.com`. Obtain the project's public write-only token from the intended EU project; no token value or external project ID is prescribed by this guide. Account/project provisioning and query credentials are separate from this binding.

The Worker declaration explicitly enables invocation logs, application logs, and traces, with log and trace head sampling set to `1`. These settings do not establish free-tier usage. On 2026-10-28, testing ran merged revision `ee24e21ea46428d32d18e15006f5b011050f2b23`; `/healthz` returned `ready` with that revision, and `/api/analytics-config` returned `null`, as intended for testing. A native Cloudflare REST query found events and traces for testing health requests. A pre-merge production replay showed masked page text, but does not verify the merged build. Production was still on revision `5ff1cf43fbaaff790a1d959631947424c73a27fb`; the production deployment of the merged revision remains pending.

The Vite server maps were generated and included in the testing Worker upload as `application/source-map`. Live remapping to original-source frames remains unverified. Cloudflare trace querying was verified for testing health events; linking an application request ID to a platform trace is unverified. See [Architecture](../../ARCHITECTURE.md#observability) for privacy controls, [Testing](../../TESTING.md#merged-and-hosted-verification-2026-10-28) for the evidence summary, and [Investigate an application failure](investigate-application-failure.md) for query steps that do not print credentials.

### Production follow-up

Production uses the Cloudflare state store after a one-time copy of its local state. Run `packages/infra/scripts/copy-production-state.ts` once, from the checkout that owns the local state, before the first production deploy. Then run `Deploy production` (`.github/workflows/deploy-production.yml`) manually from `main`. It runs in the GitHub environment `production`, which needs an approval gate and the secrets and variables listed in the workflow.

The Worker entry and compatibility-flag change in `packages/infra/alchemy.run.ts` applies to every stage, so the first production deploy ships it too. Plan production first and confirm the Worker change is intended there.

Before the copy, locate the checkout that owns the production local state. Back up `packages/infra/.alchemy` privately and preserve the production inputs. Production also requires `POSTHOG_PROJECT_TOKEN`. Confirm the stage and intended revision with the state owner before planning or deploying. Stop if the plan proposes unexpected resource creation or deletion.

### State and recovery

Testing and demo use the encrypted Cloudflare state store `alchemy-state-store`. Local development and the `dev` stage keep local state under `packages/infra/.alchemy`. Production uses the Cloudflare store after the one-time copy. Its local state in the owner checkout stays as a backup. Local state contains plaintext credentials; `Redacted` masks logs but does not encrypt that state. Keep local state and backups private, with directories at mode `0700` and files at `0600`. Never commit them.

After a failed testing deployment, inspect the workflow failure privately before retrying the same revision. Confirm that it uses the testing environment and existing testing state. Do not clear state or use `--adopt` or `--force` to bypass a mismatch. A failed Neon project create can leave an orphan outside Alchemy state; reconcile it with the state owner before retrying. A rollback needs a compatible prior revision and an assessment of database migrations. `destroy:testing` is not a rollback: it deletes the Neon project and its data.

## Verification and deployment limits

Local development is supported only with Alchemy stage `dev`; it uses the local runtime, has no custom domain, leaves `workersDev` unset, sets `APP_ENV=development`, reads `DATABASE_URL` and `BETTER_AUTH_SECRET` from the environment, and uses revision `local`. The configured deployed stages are `testing` (`testing.prumod.eu`), `demo` (`demo.prumod.eu`) and `production` (`prumod.eu`); all three set `APP_ENV=production`, require a full 40-character lowercase hexadecimal `GIT_SHA`, and set `workersDev: false`. Their configuration uses only the corresponding custom domain and disables stable `workers.dev` URLs and per-version preview URLs.

Verified on 2026-10-22: testing (`https://testing.prumod.eu`) and production (`https://prumod.eu`) were deployed at revision `100ae4e3b91fe1b054c84793616d822a83707b97`. Each `GET /healthz` response reported that revision. Both stages used separate Neon Free projects in `aws-eu-central-1` with `21600`-second history retention, separate generated secrets, and separate Google OAuth clients.

Real Google sign-in and sign-out were verified in a browser on both stages. The bootstrap administrator saved the company profile, which persisted after reload. A second account saw the pending-access page, was approved by the administrator through `/access`, viewed the shared profile, and returned to the pending page after the administrator revoked access. A database read confirmed `approved=false` and zero sessions after sign-out.

Cloudflare Billable usage and Invoices showed “No invoices”; Cloudflare Workers and the `prumod.eu` zone were on Free plans. The Neon organization was on the Free plan ($0/month). No paid plan or payment method was used. Both hostnames resolved to Cloudflare IPs. The zone nameservers were `albert.ns.cloudflare.com` and `bonnie.ns.cloudflare.com`; a DS record was published at the parent and a resolver returned the AD flag, confirming DNSSEC validation.

On 2026-10-22, the Cloudflare Workers dashboard showed 708 production invocations in 24 hours, 0 errors, and 4 ms CPU time. Testing recorded 862 requests with a 4.9 ms median. The Workers Free CPU limit is 10 ms; p99 was not read. After about 7 minutes idle, `/healthz` (which runs `SELECT 1`) took 0.90 s, 0.67 s, and 0.24 s. Warm responses took 0.17–0.34 s. These are observed timings, not load-test results.

The current `/privacy` page also describes production analytics and masked replay; its deployment with this change is unverified. The legal pages do not identify the data controller or contact, state a retention period, or describe data-subject rights. A legal review remains outstanding.

The package scripts are `deploy:testing`, `deploy:demo`, `deploy:production`, `destroy:testing`, `destroy:demo`, and `destroy:production`; each fixes its stage, and there are no implicit `deploy` or `destroy` aliases. These script names are documented for identification, not as ready-to-run commands. They can change remote resources when run with valid Cloudflare or Neon authentication, including persistent Alchemy OAuth/token credentials; unsetting `CLOUDFLARE_API_KEY` and `CLOUDFLARE_ACCOUNT_ID` alone does not prevent that. Any deploy or destroy requires separate explicit approval for that operation and stage, plus verified isolated credentials and other inputs. For reference, the scripts are run with working directory `packages/infra`.

The local development stack and tests do not exercise these external services; the live checks above provide that evidence for the recorded revision. The sign-in they verified was deleted afterwards. Still unverified: a Neon update through Alchemy using a project-scoped key, p99 CPU time, legal review, and shared (non-local) Alchemy state. The current Alchemy state remains local and is not shared between machines.
