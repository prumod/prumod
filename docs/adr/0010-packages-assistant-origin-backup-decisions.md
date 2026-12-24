# Packages, assistant origin and backup: decisions recorded in code

## Status

Accepted

## Context

These decisions were written as code comments until comments were banned ([ADR 0012](0012-no-code-comments.md)). Each entry keeps the reason a reader cannot get from the code, and names where it applies.

## Decisions

### Assistant origin

#### A stage signs in only as its own database login

Each stage has its own Ed25519 key and database login, which inherits `cairn_assistant` and nothing else. The config refuses any other login, so the testing handler cannot run on the production login, and one stage's login is never the other's. The stage table must match the one of the assistant origin's infrastructure in `packages/infra`; the app must not import it.

Applies to: `apps/assistant/src/config/loadConfig.ts` (`stages`, `loadDatabaseUrl`, `AssistantConfig`), `apps/assistant/tests/typical/assistantLogin.test.ts`

#### The database URL is judged the way the Neon driver reads it

`@neondatabase/serverless@1.2.0` (function `di`) cuts the protocol off the raw text and reparses the rest as an http URL. The check does the same, so it judges the host, login and database the driver really uses, and refuses text that does not begin with its protocol. The driver reads `-` as no host and cannot connect without a database name, so startup refuses both. It decodes the percent-encoded login, so the check does too. It passes the query string on unchecked, where `?user=` or `?options=` could name another login, so only `sslmode` and `channel_binding` are allowed.

Applies to: `apps/assistant/src/config/loadConfig.ts` (`driverView`, `isReadableByDriver`, `driverQueryParameters`, `loginOf`)

#### Configuration errors and keys never leak or widen

The URL parser's error carries the whole URL, password included, so the message names only the variable. The public key text must be exactly one `PUBLIC KEY` block, because `createPublicKey` also derives a public key from a private one and reads only the first block.

Applies to: `apps/assistant/src/config/loadConfig.ts` (`parsedUrl`, `singlePublicKeyPem`)

#### An assertion's numbers must be finite

`JSON.parse` reads `1e309` as `Infinity`, so the schema refuses it instead of comparing the clock against it.

Applies to: `apps/assistant/src/assertion/verifyAssertion.test.ts`

#### A request is verified before anything else happens

The request with no assertion header is refused before its body is read. Otherwise the body is read whole, its declared length must equal the bytes read, and the assertion, which binds the body's digest, is verified. Bun gives a GET no body bytes, so a GET that declares a `transfer-encoding` is refused. Bun caps the body at 64 KiB and answers 413 before the handler runs. Only then are the session, approved access and ownership checked. A refusal never says why, a failed database read answers a bare 500, and `development: false` keeps Bun from showing a stack.

Applies to: `apps/assistant/src/http/createHandler.ts` (`createHandler`, `bodyAsDeclared`), `apps/assistant/src/server.ts` (`maxRequestBodyBytes`, `development`)

#### Every answer is no-store

A shared cache would otherwise replay one person's conversation to whoever asks for the same path next. This includes refusals.

Applies to: `apps/assistant/src/http/createHandler.ts` (`noStore`)

#### Session, access and ownership are read in one SELECT

All three see one snapshot. The neon-http driver has no interactive transactions, and one statement needs none. A dead session or a person without approved access is `unauthorized`; a missing, foreign or other-company conversation is `notFound`.

Applies to: `apps/assistant/src/database/assistantReads.ts` (`readOwnedConversation`)

#### The assistant declares only the columns it may read

The assistant has `SELECT` on those columns of two web-owned tables and on nothing else (migration `20261210110055_assistant_role`). The web app owns the full definitions in `apps/web/src/shared/modules/access/` and `apps/web/src/pages/discovery/modules/assistant/`; an app does not import another app's source. `session` and `user` come from `@prumod/db/schema/auth`.

Applies to: `apps/assistant/src/database/tables.ts`

#### Assistant tests use the wrapper's template database

The test template gives the program roles the password `local-test-only` (`apps/web/tests/support/createTestTemplate.ts`). `DROP DATABASE … WITH (FORCE)` ends the pools' connections, so the root pool's error is not a failure.

Applies to: `apps/assistant/tests/support/disposableDatabase.ts` (`rolePassword`, `createDisposableDatabase`), `apps/backup/tests/support/disposableDatabase.ts` (`rolePassword`)

### Backup

#### Secrets never reach a command line or a message

A client tool gets the connection as libpq environment variables, never as arguments, because other users of the machine can read a command line (`ps`, `/proc/<pid>/cmdline`). A failure names the tool and its standard error, never its arguments or environment. The tool's environment is the process's without its `PG*` variables, so a variable in the operator's shell cannot change the database the URL names. Messages may name a supported parameter key, never a value, and `cairn_backup`'s URL is never printed.

Applies to: `apps/backup/src/connection.ts` (`parseConnection`), `apps/backup/src/pgTool.ts` (`runTool`), `apps/backup/src/cli.ts` (`requireEnv`, `exitWithError`), `apps/backup/src/dump.ts` (`DumpOptions.databaseUrl`)

#### Only URLs that libpq accepts are accepted

The URL parser reads `postgres:name` as a URL with path `name`, but libpq accepts only the `//` form.

Applies to: `apps/backup/src/connection.ts` (`parseConnection`)

#### The dump and its counts come from one snapshot

The manifest then describes the rows in the dump even while programs write. Ending the client rolls back a transaction that `pg_dump` failed inside. `pg` does not accept concurrent queries on one client, so the tables are counted one after another. `pg_dump`'s major version must be at least the server's.

Applies to: `apps/backup/src/dump.ts` (`dumpDatabase`, `DumpOptions.pgDump`), `apps/backup/src/rowCounts.ts` (`countRows`)

#### A database over 400 MB fails the run

Neon Free holds 0.5 GB, so this is the alert that writes may soon fail; the owner decides what to do (design «Backup»).

Applies to: `apps/backup/src/storage.ts` (`storageLimitBytes`)

#### The backup holds the whole database, and its role reads every table

A full dump needs no list of tables and no migrations to restore. `cairn_backup` writes nothing. There are no default privileges: a migration that adds a table grants it to `cairn_backup` explicitly. A table without its grant makes `pg_dump` fail, and the grants test names it first. The `drizzle` schema holds the journal of the test fixtures and of `dev:db`; a deployed database may not have it, so its grant is conditional.

Applies to: `packages/db/migrations/20261224003230_backup_reads_every_table`, `apps/backup/src/dump.ts` (`dumpDatabase`), `apps/collector/tests/typical/grants.test.ts`

#### A backup is stored only after it was restored

The dump is restored into a new, empty database, and its checksum and every table's row count must match the manifest. Nothing deletes rows of the seven collection tables, so a count below the previous backup's is a fault. The other tables may shrink: a session ends, a person deletes a comment. The scratch database is dropped in every case.

Applies to: `apps/backup/src/restoreCheck.ts` (`restoreCheck`), `apps/backup/src/manifest.ts` (`collectionTables`, `countsDropped`, `countsDiffering`)

#### A failed restore's message is withheld

The dump holds personal data and the job's log is public. `pg_restore` can quote a row in its message, so the error says only that it is withheld.

Applies to: `apps/backup/src/pgTool.ts` (`withholdMessage`), `apps/backup/src/restoreCheck.ts`

#### The production restore is tested as the runbook runs it

The dump is restored into a scratch database, exported to CSV and inserted into production by `insert-missing-rows.sql`, which opens its own transaction, so it runs without `psql -1` ([runbook](../how-to/restaurar-a-copia-de-seguranca.md)). `entidade_designacao` is inserted before `lote` and nothing references it, so its missing row is inserted before a `lote` clash stops the script.

Applies to: `apps/backup/tests/typical/restoreMissingRows.test.ts`

#### Workflow tests run the YAML's own shell

The steps that pick the commit and check the PostgreSQL version have no `${{ }}` expressions, so the test runs the text of the YAML. Keep them that way.

Applies to: `apps/backup/tests/typical/workflows.test.ts`

### Semantic alint plugin

#### Credentials come only from the environment

Rule options never carry them, and provider errors name only the provider, model and error kind, never credentials or raw provider text. Each provider reads its environment when a rule first selects it, so a rule set that uses one provider needs only its variables.

Applies to: `packages/alint-plugin-semantic/src/config.ts` (`semanticRuleOptions`), `providers/compose.ts` (`createBuiltInProviders`), `providers/errors.ts` (`SemanticProviderError`)

#### A rule is asked as a question where yes means violation

A provider answers the question text it receives, so the bare rule would make yes mean "satisfied". A 0.5 tie becomes `violation` with confidence 0.5. Providers never add explanations, lines or fixes they did not return, and they give no location, so whole-file diagnostics are file-level.

Applies to: `packages/alint-plugin-semantic/src/providers/decision.ts` (`violationQuestion`, `resultFromProbability`), `src/types.ts` (`SemanticVerdict`), `src/rules/whole-file.ts` (`createWholeFileRule`)

#### A new provider never changes the rules

Adding a provider means one `ProviderDefinition` and one `ProviderId`.

Applies to: `packages/alint-plugin-semantic/src/providers/types.ts` (`ProviderDefinition`)

#### A failed model list fetch is not kept

TypeSafe's model list is fetched once and shared; after a failure the next evaluation fetches again.

Applies to: `packages/alint-plugin-semantic/src/providers/typesafe.ts` (`createTypeSafeProvider`)

#### The resilient resolver keeps no answers

Alint's own cache reuses answers. An abort rejects with `cancelled`, as the decision provider does; any other failure rejects with its cause.

Applies to: `packages/alint-plugin-semantic/src/runtime/resilient-resolver.ts` (`createResilientResolver`, `evaluateInSlot`)

### Auth

#### Guests are the only way in without Google

Local development offers both guests and a read-only stage only `user`; elsewhere none. Their e-mails are on the reserved `.invalid` domain (RFC 2606), so no real Google account matches. The endpoint is server-only and refuses other roles. The session stores no IP address or user agent, because a guest is not tracked. With `onlyGuests`, any other session, such as one opened with Google before the stage became read-only, reads as none, over HTTP and through `auth.api.getSession`. The Google client is optional only in these two cases. Two first sign-ins at once both miss the guest, so the loser of the unique e-mail insert reads the winner's person.

Applies to: `packages/auth/src/guestSignIn.ts` (`guestIdentities`, `guestSignIn`), `packages/auth/src/index.ts` (`AuthEnv`)

#### The test stage replaces only Google's signature check

A test cannot reach Google's JWKS. With `GOOGLE_TEST_ID_TOKEN_SECRET`, which production never sets, tokens are HMAC-signed; issuer, audience and expiry are still checked.

Applies to: `packages/auth/src/index.ts` (`verifyTestGoogleIdToken`)

#### Sign-in failures return to the app, and the cookie plugin is last

A failed or cancelled sign-in returns to the app's root, not Better Auth's JSON error route. The cookie plugin stays last so it sees the cookies other plugins set.

Applies to: `packages/auth/src/index.ts` (`onAPIError`, `plugins`)

### Database

#### Removing people is a one-off step the owner approves

The script counts by default and deletes only with `--delete`, with the stage owner's URL (`cairn_web` cannot), in one batch ([how-to](../how-to/run-company-profile.md#remove-the-people-from-testing)). Rows with `ON DELETE CASCADE` go with their person; a manual lote category keeps its value with no author.

Applies to: `packages/db/scripts/deleteAccounts.ts`, `packages/db/src/deleteAccounts.ts` (`deleteAccounts`)

#### Role logins are created by SQL as the owner

The migration `20261202170543_database_roles` creates the program roles without a login, and each managed stage gives them one, never through the Neon API, which would make them `neon_superuser`. The deploy runs the script after the migrations; it prints no URL or password, and Alchemy masks them as redacted values. An empty password means the stage has no such login (demo has no collector and no assistant role).

Applies to: `packages/db/src/roleLogins.ts` (`loginRoles`), `packages/db/scripts/giveRoleLogins.ts`

#### Assistant logins are per stage and created by the deploy

A role is cluster-wide, so a login on `cairn_assistant` would be shared by every stage. The migration creates only that role, and each stage creates its own member of it. The password is checked first, so a refused one leaves no half-made role, and running it again changes nothing.

Applies to: `packages/db/src/roleLogins.ts` (`assistantLoginRoles`, `giveAssistantLogin`)

#### Role passwords are restricted so they need no quoting

`ALTER ROLE` takes no bind parameters. Letters, digits and hyphens, 32 to 128 of them, give far more than the 60 bits of entropy Neon asks of a role created by SQL.

Applies to: `packages/db/src/roleLogins.ts` (`strongPassword`)

#### Only the local Neon proxy is rerouted

The disposable local proxy terminates HTTP on loopback. Hosted routing, including authenticated requests, is left to the driver.

Applies to: `packages/db/src/index.ts` (`neonConfig.fetchEndpoint`)

#### Collection data is written by the collector and never removed

It is public (design #233): the collector writes it and the web app reads it. Code generates the uuid keys; the defaults are a fallback. Foreign keys `RESTRICT` and no repository deletes, so a collection never removes a concurso, anúncio or lote. A recolha's state is derived, never stored; `closedAt` is set when a run sees the feed on a later day; `lastError` is a short reason code, never anúncio content.

Applies to: `packages/db/src/schema/concursos.ts`, `packages/db/src/schema/recolha.ts` (`recolhaTable`, `recolhaItemTable`)

#### What the collection columns and their nulls mean

`nipc` is nine digits with spaces and «PT» stripped, null when missing or malformed; `nipcFlag` also covers a failed mod-11 check (design #209). `texto` is the current anúncio's text without section 28 (design #182). `publicationDate` is the earliest known anúncio's date, in Lisbon. A null `deadline` is «Prazo de entrega não indicado no anúncio». `identificacao` is the IdIncm for «dr» and, with `fonte`, the idempotency key. `link` is null for an anúncio known only from an alteração's header. `isCurrent` marks the chain head, which no anúncio alters. `numero` is the k of «LOT-000k», 1 for the implicit lote. `placeId` is null exactly for the two ⚠ kinds, and `pointApproximate` means the concelho's point stands in for an unknown freguesia («≈»). `valorCents` is «Preço base s/IVA», null for «Valor não indicado no anúncio». A null `categoriaCpv` is «Por classificar».

Applies to: `packages/db/src/schema/concursos.ts` (`entidadeAdjudicanteTable`, `concursoTable`, `anuncioTable`, `loteTable`)

### Infrastructure

#### The stage name alone decides what a stage is

No GitHub variable can make production read-only or let a guest into it. A read-only stage has no Google sign-in, no bootstrap administrator, no writes and no live model, so it never holds a real person's data. The `collector` flag gives the hourly collector its login; `fictionalData` writes the fictional company and discovery data on every deploy. Read-only stages never get the Google client or administrator, whatever the environment holds; the application refuses to start with them. Production requires them; local development may leave them unset and sign in as a guest.

Applies to: `packages/infra/src/deployment.ts` (`cloudStages`), `packages/infra/alchemy.run.ts` (`googleClient`, `READ_ONLY`), `packages/infra/test/alchemy.run.ts`

#### Cloud stages own their database and secrets

Each provisions its own Neon project, applying migrations on deploy, and its auth secret, so neither passes through a developer's machine; local development reads them from the environment. The Worker signs in as `cairn_web`, never as the owner. A project is retained: a destroy, removal or replacement forgets it in Alchemy's state but never deletes the database. Alchemy asks for 24 h of history, but Neon Free caps it at 6 h and rejects the request otherwise. `workersDev` is false, so cloud stages are reachable only through their custom domain.

Applies to: `packages/infra/alchemy.run.ts` (`database`), `packages/infra/src/deployment.ts` (`deploymentConfig`)

#### Bad deploy inputs stop the deploy before anything changes

Alchemy evaluates the whole stack before it plans, and `Config.Redacted` accepts an empty string, so secrets and settings are checked before any resource is declared. The company seed is insert-only, so a wrong coordinate could only be repaired by hand. The assistant's daily limit must be 1 to 1000 and its signing key a PKCS8 PEM, or the Worker would refuse every request. Messages never quote a value. The collector and assistant passwords become part of SQL and a URL; the assistant one is optional, chosen once by the owner and also given to the PC's listener, and without it the login is left alone.

Applies to: `packages/infra/alchemy.run.ts` (`database`), `packages/infra/src/deployment.ts` (`companySeedEnvironment`, `assistantSettings`, `assistantOriginSettings`, `assistantLoginPassword`, `collectorPassword`)

#### The deploy seeds after migrating, and the Worker deploys after the seeds

The migrations create the roles, then logins are given, then the company is created unless one exists, on every deploy so a lost row comes back. Demo also upserts fictional discovery data with dates counted from today; the seed writes to a non-local database only when it is named `prumod_demo` (`apps/web` `seedLocalDiscovery.server.ts` repeats the name) and refuses one with a real person or a concurso it did not write. Only demo names its database, and only when its project is created. The demo company is invented, in Leiria, so the fictional data around Leiria falls inside its radius. The command hashes are listed in the output only to order the Worker after them.

Applies to: `packages/infra/alchemy.run.ts` (`database`), `packages/infra/src/deployment.ts` (`fictionalDatabaseName`, `fictionalCompany`)

#### The assistant's model and origin exist only on non-read-only stages

Those stages get the Workers AI binding, and use Anthropic once its API key is set (owner decision, 2026-12-03); unset Anthropic inputs are left out. Demo uses the scripted runtime. The assistant origin on the owner's PC (#394) takes the stage's hostname and audience from the table the tunnel stack and listener use; unset Access token or signing key secrets are left out, and the Worker then reads the origin as not configured.

Applies to: `packages/infra/alchemy.run.ts` (`assistant`, `AssistantWorkerEnv`), `packages/infra/src/deployment.ts` (`assistantOriginSettings`)

#### Each stage has its own rate-limit namespace ids

Bindings with the same namespace id share their counters across every Worker of the Cloudflare account, so each stage has its own range, and each cap its own id and binding. Local Workers run alone and share one range. `rateLimitStageOf` treats any other name as local, because `deploymentConfig` has already checked the stage name. See [Request rate limits](../reference/rate-limits.md).

Applies to: `packages/infra/src/rateLimits.ts` (`firstNamespaceIds`, `rateLimitSettings`, `rateLimitStageOf`), `packages/infra/src/rateLimitBindings.ts` (`rateLimitBindings`)

#### Deployment config is resolved before the Worker is declared

Alchemy does not resolve Effect-valued `domain` or `workersDev` props before it reads them to build the Worker's URL.

Applies to: `packages/infra/alchemy.run.ts` (`web`)

#### Cloud stage state is shared through the Cloudflare state store

CI deploys then share one state; other stages keep local state. Production's local state must be copied before a production deploy uses the store. Run `scripts/copy-production-state.ts` from the checkout that owns the state (`cd <owner checkout>/packages/infra && ALCHEMY_PROFILE=<profile> bun <this file> [--apply]`); without `--apply` it only lists records, and it never touches testing.

Applies to: `packages/infra/alchemy.run.ts` (`stateStore`), `packages/infra/scripts/copy-production-state.ts`

#### The assistant origin tunnel is its own stack

It has one fixed infrastructure stage, `assistant-origin`, apart from the Worker stages (`--stage assistant-origin --config assistantOrigin.run.ts`). One tunnel serves one hostname per Worker stage, and the stages share nothing else. The tunnel creates no DNS records, so each hostname is its own proxied CNAME to `<tunnel id>.cfargotunnel.com`; Cloudflare requires a catch-all ingress rule. Only the stage's Worker is accepted by its Access application.

Applies to: `packages/infra/assistantOrigin.run.ts` (`infrastructureStage`, `dnsRecord`, `accessFor`), `packages/infra/src/assistantOrigin.ts` (`ingressRules`)

#### The test stack serves the built app in workerd

Not a Node or Vite dev server. workerd entrypoints must expose only handlers, but Start exports shared chunk symbols, so a small entry file re-exports the handler. It is written only when it differs: several Workers watch it, and rewriting it makes each rebuild and drop requests (#425).

Applies to: `packages/infra/test/alchemy.run.ts`

### Places (CAOP)

#### The catalogue has one node per autonomous region

CAOP codes their places by island; the catalogue keeps one distrito-level node each, «RAA» and «RAM». A Continente concelho goes under the distrito of its code's first two digits (R1 of the Now technical design), and a freguesia under its concelho. A place id is its CAOP code (2, 4 or 6 digits, so they never collide), «RAA» or «RAM», the parent id plus `:todo` or `:porIdentificar`, or `pais:todo`. Children come with the special leaves first, then by code. The catalogue instance is shared, so it is frozen.

Applies to: `packages/shared/scripts/caop/catalogueData.ts` (`regionCodes`, `buildCatalogueData`), `packages/shared/scripts/caop/outline.ts` (`ConcelhoOutline`), `packages/shared/src/places/places.ts` (`PlaceId`, `PlaceCatalogue`)

#### Only concelhos and freguesias have points

«Todo o concelho» and «Freguesia por identificar» use the concelho's point. A distrito, «Todo o distrito» and «Todo o país» have none.

Applies to: `packages/shared/src/places/places.ts` (`pointOf`)

#### A representative point is the pole of inaccessibility of the largest near part

The centroid can fall outside a concave shape. CAOP2025 counts the Ilhas Selvagens, 270 km from Madeira, in Funchal (Sé), where the largest islet outweighs the part on Madeira, so only parts within 100 km of the parent's point compete, or all when none is.

Applies to: `packages/shared/scripts/caop/geometry.ts` (`representativePoint`), `packages/shared/scripts/importCaop.ts` (`ANCHOR_REACH_METRES`)

#### GeoPackage geometries are read by the spec

A GeoPackage header ([spec](https://www.geopackage.org/spec/#gpb_format)), then ISO or plain WKB. ISO WKB adds 1000 for Z, 2000 for M and 3000 for both; EWKB sets high flag bits.

Applies to: `packages/shared/scripts/caop/geometry.ts` (`parseGeoPackageGeometry`, `readHeader`)

#### The projections need no datum shift

EPSG 3763 is ETRS89 / Portugal TM06 (Continente); 5014 is PTRA08 UTM 25N (Flores and Corvo), 5015 UTM 26N (central and eastern Açores), 5016 UTM 28N (Madeira and Porto Santo). ETRS89 and PTRA08 differ from WGS84 by less than a metre.

Applies to: `packages/shared/scripts/caop/geometry.ts` (`projections`, `toWgs84`)

#### The outline is quantized after simplification

Simplification works on absolute coordinates. 250 000 integer steps are about 1e-4 degrees over the 25 degrees the archipelago spans.

Applies to: `packages/shared/scripts/caop/outline.ts` (`outlineOf`, `QUANTIZATION`)

#### The import is reproducible from pinned DGT downloads

The CAOP2025 edition comes from [DGT's public downloads](https://www.dgterritorio.gov.pt/cartografia/cartografia-tematica/caop) (CC BY 4.0). Each zip's SHA-256 is pinned as served on 2026-12-02 and other bytes are refused. The output is the same on every run, with one place per line so a change is a one-line diff. Run `bun run import:caop`; see [the package README](../../packages/shared/README.md).

Applies to: `packages/shared/scripts/importCaop.ts`, `packages/shared/scripts/caop/sources.ts` (`caopDownloads`), `packages/shared/scripts/caop/catalogueData.ts` (`serializeCatalogueData`)

#### The CC BY 4.0 notice goes wherever the data is shown

DGT's licence requires the credit, and saying what Prumod changed, wherever the data or derived work appears.

Applies to: `packages/shared/src/places/internal/caopData.ts` (`Attribution`)

#### The outline loads separately from the catalogue

It is its own module and chunk, so a page with a map loads it when the map first opens.

Applies to: `packages/shared/src/places/outline.ts` (`loadCaop2025Outline`)

#### Freguesia names match across the ways anúncios write them

«União das freguesias de», «União de freguesias do», «Freguesia de» and variants are stripped (prumod/prumod#146). CAOP names some freguesias «A - B», so the name as written is tried first; a second key drops a trailing « - <concelho>».

Applies to: `packages/shared/src/places/internal/normalizeName.ts` (`freguesiaPrefix`, `freguesiaKeys`)

### Categorias, domain model and recolha

#### A CPV gives a categoria by the longest prefix, never by a guess

Annex I is that of Lei n.º 41/2015 as replaced by Lei n.º 25/2018 ([source](https://diariodarepublica.pt/dr/detalhe/lei/41-2015-67377968), original pages 3528–3547); names match the IMPIC alvará lookup. The prefix table is provisional, approved in [#170](https://github.com/prumod/prumod/issues/170) (user, 2026-11-05), in the issue's order. An unmatched CPV is «Por classificar» (PRD rule 13). A `porClassificar` row is deliberate: a generic code must not fall through to a shorter prefix. The collector hashes the table to know when to recompute. Subcategoria numbers restart in each categoria.

Applies to: `packages/shared/src/categorias/categorias.ts` (`cpvPrefixTable`, `categoriaOfCpv`), `categorias/internal/annexI.ts`, `categorias/internal/cpvPrefixRows.ts`, `categorias/internal/types.ts`

#### A watched list never changes

`with` returns a list with other items and the same baseline, and `committed` one whose baseline is its items, so a repository writes only what changed.

Applies to: `packages/shared/src/model/internal/watchedList.ts` (`WatchedList`)

#### An in-memory double records every call

Each method of an `InMemory*Spy` calls `record` first, so a test can ask which calls it got, in order.

Applies to: `packages/shared/src/model/internal/spy.ts` (`Spy`)

#### A date with no run is «ainda não correu» until it passes

Then it is «falhou» (design «Lote listing», rule 11).

Applies to: `packages/shared/src/recolha/recolha.ts` (`recolhaState`)
